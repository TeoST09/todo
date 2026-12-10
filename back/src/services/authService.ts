import crypto from 'node:crypto'
import type { Response } from 'express'
import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise'
import { loadAppConfig } from '@/config/env'
import { getPool } from '@/db/pool'
import { sessionCookieName } from '@/middleware/authMiddleware'
import { sendPasswordResetEmail } from '@/services/emailService'
import type {
  AuthProvidersResponse,
  AuthServiceDependencies,
  AuthSessionResult,
  DbTextSize,
  ForgotPasswordInput,
  GoogleAuthInput,
  LoginInput,
  PasswordResetTokenRow,
  RegisterInput,
  ResetPasswordInput,
  SessionRequestMeta,
  UserLanguage,
  UserProfile,
  UserRow,
  UserTextSize
} from '@/types/auth'
import type { AppConfig } from '@/types/config'
import { AppError } from '@/utils/appError'
import { verifyGoogleIdToken } from '@/utils/googleAuth'
import {
  buildSlugBase,
  generateOpaqueToken,
  hashPassword,
  hashTokenSha256,
  normalizeEmail,
  normalizeUsername,
  parseDeviceLabel,
  sanitizeClientIp,
  sanitizeUserAgent,
  validatePasswordStrength,
  verifyPassword
} from '@/utils/security'

const sessionDurationDays = 30
const passwordResetDurationMinutes = 30
const defaultOnboardingGradient = 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 52%, #0284c7 100%)'

export const defaultNotificationEventTypes: string[] = [
  'card_assigned',
  'card_comment',
  'card_due_soon',
  'mention',
  'board_invitation',
  'workspace_invitation'
]

const dbToApiTextSizeMap: Record<DbTextSize, UserTextSize> = {
  sm: 'small',
  md: 'normal',
  lg: 'large'
}

const apiToDbTextSizeMap: Record<UserTextSize, DbTextSize> = {
  small: 'sm',
  normal: 'md',
  large: 'lg'
}

export const toIsoDateString = (value: Date | string): string => {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

export const mapDbTextSizeToApi = (dbSize: DbTextSize): UserTextSize =>
  dbToApiTextSizeMap[dbSize] ?? 'normal'

export const mapApiTextSizeToDb = (apiSize: UserTextSize): DbTextSize =>
  apiToDbTextSizeMap[apiSize] ?? 'md'

export const mapUserRowToProfile = (row: UserRow): UserProfile => {
  const language: UserLanguage = row.language === 'en' ? 'en' : 'es'

  return {
    id: row.id,
    email: row.email,
    username: row.username,
    fullName: row.full_name,
    avatarUrl: row.avatar_url,
    bio: row.bio,
    timezone: row.timezone,
    language,
    role: row.role,
    isActive: row.is_active === 1,
    theme: row.theme,
    cardDensity: row.card_density,
    textSize: mapDbTextSizeToApi(row.text_size),
    reduceMotion: row.reduce_motion === 1,
    keyboardShortcutsEnabled: row.keyboard_shortcuts_enabled === 1,
    onboardingCompleted: row.onboarding_completed === 1,
    hasPassword: row.password_hash !== null && row.password_hash.length > 0,
    googleLinked: row.google_id !== null && row.google_id.length > 0,
    createdAt: toIsoDateString(row.created_at),
    updatedAt: toIsoDateString(row.updated_at)
  }
}

export const getAuthProviders = (customConfig?: AppConfig): AuthProvidersResponse => {
  const config = customConfig ?? loadAppConfig()
  return {
    emailPassword: true,
    googleEnabled: config.googleClientId.trim().length > 0
  }
}

export const setSessionCookie = (
  res: Response,
  accessToken: string,
  expiresAtIso: string,
  config: AppConfig
): void => {
  res.cookie(sessionCookieName, accessToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.appEnv === 'prod',
    path: '/',
    expires: new Date(expiresAtIso)
  })
}

export const clearSessionCookie = (res: Response, config: AppConfig): void => {
  res.clearCookie(sessionCookieName, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.appEnv === 'prod',
    path: '/'
  })
}

const createSessionRecord = async (
  executor: Pool | PoolConnection,
  userId: string,
  meta: SessionRequestMeta
): Promise<{ sessionId: string; accessToken: string; expiresAt: string }> => {
  const sessionId = crypto.randomUUID()
  const accessToken = generateOpaqueToken(32)
  const tokenHash = hashTokenSha256(accessToken)
  const deviceLabel = parseDeviceLabel(meta.userAgent)
  const userAgent = sanitizeUserAgent(meta.userAgent)
  const ipAddress = sanitizeClientIp(meta.ipAddress)
  const expiresAtDate = new Date(Date.now() + sessionDurationDays * 24 * 60 * 60 * 1000)

  await executor.execute(
    `INSERT INTO user_sessions (
       id, user_id, token_hash, device_label, user_agent, ip_address, expires_at, last_seen_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
    [sessionId, userId, tokenHash, deviceLabel, userAgent, ipAddress, expiresAtDate]
  )

  return {
    sessionId,
    accessToken,
    expiresAt: expiresAtDate.toISOString()
  }
}

const createOnboardingWorkspaceAndBoard = async (
  conn: PoolConnection,
  userId: string,
  fullName: string
): Promise<void> => {
  const workspaceId = crypto.randomUUID()
  const shortSuffix = crypto.randomBytes(3).toString('hex')
  const workspaceSlug = `${buildSlugBase(fullName)}-${shortSuffix}`

  await conn.execute(
    `INSERT INTO workspaces (
       id, name, slug, description, visibility, who_can_create_boards, plan_tier, owner_id
     ) VALUES (?, ?, ?, ?, 'private', 'any_member', 'free', ?)`,
    [
      workspaceId,
      'Espacio personal',
      workspaceSlug,
      'Tu espacio de trabajo personal para organizar tableros, tareas y metas.',
      userId
    ]
  )

  await conn.execute(
    `INSERT INTO workspace_members (workspace_id, user_id, role)
     VALUES (?, ?, 'owner')`,
    [workspaceId, userId]
  )

  const boardId = crypto.randomUUID()
  await conn.execute(
    `INSERT INTO boards (
       id, workspace_id, title, description, visibility, background_type, background_value, created_by
     ) VALUES (?, ?, ?, ?, 'workspace', 'gradient', ?, ?)`,
    [
      boardId,
      workspaceId,
      'Primeros pasos',
      'Tablero de ejemplo para explorar listas, tarjetas y flujos de trabajo.',
      defaultOnboardingGradient,
      userId
    ]
  )

  await conn.execute(
    `INSERT INTO board_members (board_id, user_id, role)
     VALUES (?, ?, 'admin')`,
    [boardId, userId]
  )

  const todoListId = crypto.randomUUID()
  const doingListId = crypto.randomUUID()
  const doneListId = crypto.randomUUID()

  await conn.execute(
    `INSERT INTO lists (id, board_id, title, position, color_key)
     VALUES (?, ?, 'Por hacer', 1000, 'blue'),
            (?, ?, 'En progreso', 2000, 'amber'),
            (?, ?, 'Completado', 3000, 'emerald')`,
    [todoListId, boardId, doingListId, boardId, doneListId, boardId]
  )

  await conn.execute(
    `INSERT INTO cards (id, board_id, list_id, title, description, position, created_by)
     VALUES (?, ?, ?, ?, ?, 1000, ?),
            (?, ?, ?, ?, ?, 2000, ?),
            (?, ?, ?, ?, ?, 1000, ?)`,
    [
      crypto.randomUUID(),
      boardId,
      todoListId,
      'Organiza tus primeras tareas',
      'Crea tarjetas nuevas, agrega fechas de vencimiento y divide objetivos grandes en checklists.',
      userId,
      crypto.randomUUID(),
      boardId,
      todoListId,
      'Personaliza tu perfil y tema',
      'Desde la configuración de tu cuenta puedes ajustar idioma, tema claro u oscuro y notificaciones.',
      userId,
      crypto.randomUUID(),
      boardId,
      doingListId,
      'Arrastra esta tarjeta al completar',
      'Mueve tarjetas entre listas para visualizar el avance de tu trabajo en tiempo real.',
      userId
    ]
  )

  if (defaultNotificationEventTypes.length > 0) {
    const preferencePlaceholders = defaultNotificationEventTypes
      .map(() => "(?, ?, 1, 0, 'daily')")
      .join(', ')
    const preferenceParams: string[] = []
    for (const eventType of defaultNotificationEventTypes) {
      preferenceParams.push(userId, eventType)
    }

    await conn.execute(
      `INSERT INTO notification_preferences (user_id, event_type, in_app_enabled, desktop_enabled, email_frequency)
       VALUES ${preferencePlaceholders}`,
      preferenceParams
    )
  }
}

const ensureUniqueUsername = async (conn: PoolConnection, email: string): Promise<string> => {
  const emailLocalPart = email.split('@')[0] || 'usuario'
  const base = emailLocalPart
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '')
    .slice(0, 22)
  const sanitizedBase = base.length >= 3 ? base : `usr${base}`

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const candidate =
      attempt === 0
        ? sanitizedBase
        : `${sanitizedBase.slice(0, 23)}-${crypto.randomBytes(2).toString('hex')}`

    const [existing] = await conn.execute<RowDataPacket[]>(
      'SELECT id FROM users WHERE username = ? LIMIT 1',
      [candidate]
    )
    if (existing.length === 0) {
      return candidate
    }
  }

  return `user-${crypto.randomBytes(4).toString('hex')}`
}

const assertPasswordStrengthOrThrow = (password: string): void => {
  const strength = validatePasswordStrength(password)
  if (!strength.valid) {
    throw new AppError({
      statusCode: 400,
      code: 'WEAK_PASSWORD',
      message: 'La contraseña no cumple con los requisitos de seguridad.',
      details: strength.errors.map(message => ({
        field: 'password',
        message
      }))
    })
  }
}

export const registerUser = async (
  input: RegisterInput,
  meta: SessionRequestMeta,
  deps?: AuthServiceDependencies
): Promise<AuthSessionResult> => {
  assertPasswordStrengthOrThrow(input.password)

  const pool = deps?.pool ?? getPool()
  const email = normalizeEmail(input.email)
  const username = normalizeUsername(input.username)
  const fullName = input.fullName.trim()
  const language: UserLanguage = input.language === 'en' ? 'en' : 'es'
  const timezone = input.timezone?.trim() || 'UTC'

  const [existingRows] = await pool.execute<RowDataPacket[]>(
    'SELECT email, username FROM users WHERE email = ? OR username = ? LIMIT 2',
    [email, username]
  )

  for (const row of existingRows) {
    if (row['email'] === email) {
      throw new AppError({
        statusCode: 409,
        code: 'EMAIL_ALREADY_IN_USE',
        message: 'Ya existe una cuenta registrada con este correo electrónico.'
      })
    }
    if (row['username'] === username) {
      throw new AppError({
        statusCode: 409,
        code: 'USERNAME_ALREADY_IN_USE',
        message: 'El nombre de usuario seleccionado ya está en uso.'
      })
    }
  }

  const passwordHash = await hashPassword(input.password)
  const userId = crypto.randomUUID()
  const conn = await pool.getConnection()

  try {
    await conn.beginTransaction()

    await conn.execute(
      `INSERT INTO users (
         id, email, username, password_hash, full_name, timezone, language,
         role, is_active, onboarding_completed
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 'user', 1, 0)`,
      [userId, email, username, passwordHash, fullName, timezone, language]
    )

    await createOnboardingWorkspaceAndBoard(conn, userId, fullName)
    const session = await createSessionRecord(conn, userId, meta)

    const [createdRows] = await conn.execute<UserRow[]>(
      'SELECT * FROM users WHERE id = ? LIMIT 1',
      [userId]
    )
    await conn.commit()

    const createdUser = createdRows[0]
    if (!createdUser) {
      throw new AppError({
        statusCode: 500,
        code: 'ACCOUNT_CREATION_FAILED',
        message: 'No fue posible completar el registro de la cuenta.'
      })
    }

    return {
      user: mapUserRowToProfile(createdUser),
      accessToken: session.accessToken,
      sessionId: session.sessionId,
      expiresAt: session.expiresAt
    }
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}

export const loginUser = async (
  input: LoginInput,
  meta: SessionRequestMeta,
  deps?: AuthServiceDependencies
): Promise<AuthSessionResult> => {
  const pool = deps?.pool ?? getPool()
  const identifier = input.identifier.trim().toLowerCase()

  const [rows] = await pool.execute<UserRow[]>(
    'SELECT * FROM users WHERE email = ? OR username = ? LIMIT 1',
    [identifier, identifier]
  )

  const user = rows[0]
  const passwordValid = await verifyPassword(input.password, user?.password_hash)

  if (!user || !passwordValid) {
    throw new AppError({
      statusCode: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'Correo, usuario o contraseña incorrectos.'
    })
  }

  if (user.is_active !== 1) {
    throw new AppError({
      statusCode: 403,
      code: 'ACCOUNT_DISABLED',
      message: 'Tu cuenta se encuentra desactivada. Contacta al administrador.'
    })
  }

  const session = await createSessionRecord(pool, user.id, meta)
  return {
    user: mapUserRowToProfile(user),
    accessToken: session.accessToken,
    sessionId: session.sessionId,
    expiresAt: session.expiresAt
  }
}

export const loginWithGoogle = async (
  input: GoogleAuthInput,
  meta: SessionRequestMeta,
  deps?: AuthServiceDependencies
): Promise<AuthSessionResult> => {
  const config = deps?.config ?? loadAppConfig()
  if (!config.googleClientId || config.googleClientId.trim().length === 0) {
    throw new AppError({
      statusCode: 503,
      code: 'AUTH_PROVIDER_UNAVAILABLE',
      message: 'El inicio de sesión con Google no está disponible en este momento.'
    })
  }

  const verifyFn = deps?.verifyGoogleToken ?? verifyGoogleIdToken
  const identity = await verifyFn(input.idToken, {
    expectedClientId: config.googleClientId.trim()
  })

  const pool = deps?.pool ?? getPool()
  const conn = await pool.getConnection()

  try {
    await conn.beginTransaction()

    const [existingRows] = await conn.execute<UserRow[]>(
      'SELECT * FROM users WHERE google_id = ? OR email = ? LIMIT 1',
      [identity.googleId, identity.email]
    )

    let activeUserId: string
    const existingUser = existingRows[0]

    if (existingUser) {
      if (existingUser.is_active !== 1) {
        throw new AppError({
          statusCode: 403,
          code: 'ACCOUNT_DISABLED',
          message: 'Tu cuenta se encuentra desactivada. Contacta al administrador.'
        })
      }

      activeUserId = existingUser.id
      const shouldSetGoogleId = !existingUser.google_id
      const shouldSetAvatar = !existingUser.avatar_url && Boolean(identity.avatarUrl)

      if (shouldSetGoogleId || shouldSetAvatar) {
        await conn.execute(
          `UPDATE users
           SET google_id = COALESCE(google_id, ?),
               avatar_url = COALESCE(avatar_url, ?)
           WHERE id = ?`,
          [identity.googleId, identity.avatarUrl, activeUserId]
        )
      }
    } else {
      activeUserId = crypto.randomUUID()
      const generatedUsername = await ensureUniqueUsername(conn, identity.email)

      await conn.execute(
        `INSERT INTO users (
           id, email, username, password_hash, google_id, full_name, avatar_url,
           role, is_active, onboarding_completed
         ) VALUES (?, ?, ?, NULL, ?, ?, ?, 'user', 1, 0)`,
        [
          activeUserId,
          identity.email,
          generatedUsername,
          identity.googleId,
          identity.fullName,
          identity.avatarUrl
        ]
      )

      await createOnboardingWorkspaceAndBoard(conn, activeUserId, identity.fullName)
    }

    const session = await createSessionRecord(conn, activeUserId, meta)
    const [finalRows] = await conn.execute<UserRow[]>('SELECT * FROM users WHERE id = ? LIMIT 1', [
      activeUserId
    ])
    await conn.commit()

    const finalUser = finalRows[0]
    if (!finalUser) {
      throw new AppError({
        statusCode: 500,
        code: 'AUTH_SESSION_FAILED',
        message: 'No fue posible completar el inicio de sesión.'
      })
    }

    return {
      user: mapUserRowToProfile(finalUser),
      accessToken: session.accessToken,
      sessionId: session.sessionId,
      expiresAt: session.expiresAt
    }
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}

export const logoutSession = async (
  sessionId: string,
  userId: string,
  deps?: AuthServiceDependencies
): Promise<void> => {
  const pool = deps?.pool ?? getPool()
  await pool.execute(
    'UPDATE user_sessions SET revoked_at = UTC_TIMESTAMP(3) WHERE id = ? AND user_id = ? AND revoked_at IS NULL',
    [sessionId, userId]
  )
}

export const requestPasswordReset = async (
  input: ForgotPasswordInput,
  deps?: AuthServiceDependencies
): Promise<void> => {
  const pool = deps?.pool ?? getPool()
  const config = deps?.config ?? loadAppConfig()
  const email = normalizeEmail(input.email)

  const [rows] = await pool.execute<UserRow[]>(
    'SELECT id, email, full_name, is_active FROM users WHERE email = ? LIMIT 1',
    [email]
  )

  const user = rows[0]
  if (!user || user.is_active !== 1) {
    return
  }

  const rawToken = generateOpaqueToken(32)
  const tokenHash = hashTokenSha256(rawToken)
  const tokenId = crypto.randomUUID()
  const expiresAt = new Date(Date.now() + passwordResetDurationMinutes * 60 * 1000)

  await pool.execute(
    `UPDATE password_reset_tokens
     SET used_at = UTC_TIMESTAMP(3)
     WHERE user_id = ? AND used_at IS NULL`,
    [user.id]
  )

  await pool.execute(
    `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at)
     VALUES (?, ?, ?, ?)`,
    [tokenId, user.id, tokenHash, expiresAt]
  )

  const frontendBaseUrl = (config.corsOrigins[0] || '').replace(/\/+$/, '')
  const resetUrl = `${frontendBaseUrl}/reset-password?token=${encodeURIComponent(rawToken)}`
  const sendEmailFn =
    deps?.sendResetEmail ?? (params => sendPasswordResetEmail(params, { pool, config }))

  await sendEmailFn({
    to: user.email,
    fullName: user.full_name,
    resetUrl,
    expiresMinutes: passwordResetDurationMinutes
  })
}

export const resetPasswordWithToken = async (
  input: ResetPasswordInput,
  deps?: AuthServiceDependencies
): Promise<void> => {
  assertPasswordStrengthOrThrow(input.newPassword)

  const pool = deps?.pool ?? getPool()
  const tokenHash = hashTokenSha256(input.token.trim())
  const newPasswordHash = await hashPassword(input.newPassword)
  const conn = await pool.getConnection()

  try {
    await conn.beginTransaction()

    const [rows] = await conn.execute<PasswordResetTokenRow[]>(
      `SELECT t.id, t.user_id, t.expires_at, t.used_at, u.is_active
       FROM password_reset_tokens t
       INNER JOIN users u ON u.id = t.user_id
       WHERE t.token_hash = ?
         AND t.used_at IS NULL
         AND t.expires_at > UTC_TIMESTAMP(3)
       LIMIT 1
       FOR UPDATE`,
      [tokenHash]
    )

    const tokenRow = rows[0]
    if (!tokenRow || tokenRow.is_active !== 1) {
      throw new AppError({
        statusCode: 400,
        code: 'INVALID_RESET_TOKEN',
        message: 'El enlace de restablecimiento no es válido o ha expirado.'
      })
    }

    await conn.execute('UPDATE users SET password_hash = ? WHERE id = ?', [
      newPasswordHash,
      tokenRow.user_id
    ])

    await conn.execute('UPDATE password_reset_tokens SET used_at = UTC_TIMESTAMP(3) WHERE id = ?', [
      tokenRow.id
    ])

    await conn.execute(
      'UPDATE user_sessions SET revoked_at = UTC_TIMESTAMP(3) WHERE user_id = ? AND revoked_at IS NULL',
      [tokenRow.user_id]
    )

    await conn.commit()
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}
