import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise'
import { loadAppConfig } from '@/config/env'
import { getPool } from '@/db/pool'
import {
  defaultNotificationEventTypes,
  mapApiTextSizeToDb,
  mapUserRowToProfile,
  toIsoDateString
} from '@/services/authService'
import { getPlanLimits } from '@/services/planService'
import type {
  AvatarUploadResult,
  ChangeEmailInput,
  ChangePasswordInput,
  DeleteAccountInput,
  ExportActivityRow,
  ExportAssignedCardRow,
  ExportCommentRow,
  ExportInboxRow,
  NotificationPreferenceItem,
  NotificationPreferenceRow,
  ProfileServiceDependencies,
  RevokeSessionsResult,
  UpdateProfileInput,
  UserDataExport,
  UserPlanSummaryResponse,
  UserProfile,
  UserProfileWithPreferences,
  UserRow,
  UserSessionRow,
  UserSessionSummary,
  WorkspaceCandidateMemberRow,
  WorkspaceCountRow,
  WorkspaceMembershipRow,
  WorkspaceOwnershipTransfer,
  WorkspaceStorageRow
} from '@/types/auth'
import { AppError } from '@/utils/appError'
import {
  hashPassword,
  normalizeEmail,
  normalizeUsername,
  validatePasswordStrength,
  verifyPassword
} from '@/utils/security'

export const maxAvatarSizeBytes = 5 * 1024 * 1024
export const allowedAvatarMimeTypes: string[] = ['image/jpeg', 'image/png', 'image/webp']
const safeAvatarFileRegex =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/i
const avatarUrlPrefix = '/api/uploads/avatars/'

const extensionByMimeType: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp'
}

const mimeTypeByExtension: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp'
}

const detectImageMimeByMagicBytes = (buffer: Buffer): string | null => {
  if (buffer.length < 12) {
    return null
  }

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg'
  }

  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png'
  }

  const riffHeader = buffer.subarray(0, 4).toString('ascii')
  const webpHeader = buffer.subarray(8, 12).toString('ascii')
  if (riffHeader === 'RIFF' && webpHeader === 'WEBP') {
    return 'image/webp'
  }

  return null
}

export const resolveSafeAvatarFile = (
  filename: string,
  uploadDir: string
): { filePath: string; contentType: string } | null => {
  const match = safeAvatarFileRegex.exec(filename)
  if (!match) {
    return null
  }

  const extension = match[1].toLowerCase()
  const contentType = mimeTypeByExtension[extension]
  if (!contentType) {
    return null
  }

  const avatarsRoot = path.resolve(uploadDir, 'avatars')
  const resolvedPath = path.resolve(avatarsRoot, filename)
  if (!resolvedPath.startsWith(`${avatarsRoot}${path.sep}`)) {
    return null
  }

  return {
    filePath: resolvedPath,
    contentType
  }
}

const deleteLocalAvatarBestEffort = async (
  avatarUrl: string | null,
  uploadDir: string
): Promise<void> => {
  if (!avatarUrl || !avatarUrl.startsWith(avatarUrlPrefix)) {
    return
  }

  const filename = avatarUrl.slice(avatarUrlPrefix.length)
  const resolved = resolveSafeAvatarFile(filename, uploadDir)
  if (!resolved) {
    return
  }

  await fs.unlink(resolved.filePath).catch(() => undefined)
}

const fetchUserRowOrThrow = async (
  userId: string,
  deps?: ProfileServiceDependencies
): Promise<UserRow> => {
  const pool = deps?.pool ?? getPool()
  const [rows] = await pool.execute<UserRow[]>('SELECT * FROM users WHERE id = ? LIMIT 1', [userId])
  const user = rows[0]
  if (!user) {
    throw new AppError({
      statusCode: 404,
      code: 'USER_NOT_FOUND',
      message: 'No se encontró el usuario solicitado.'
    })
  }
  return user
}

export const getNotificationPreferences = async (
  userId: string,
  deps?: ProfileServiceDependencies
): Promise<NotificationPreferenceItem[]> => {
  const pool = deps?.pool ?? getPool()
  const [rows] = await pool.execute<NotificationPreferenceRow[]>(
    `SELECT event_type, in_app_enabled, desktop_enabled, email_frequency
     FROM notification_preferences
     WHERE user_id = ?
     ORDER BY event_type ASC`,
    [userId]
  )

  const byEvent = new Map<string, NotificationPreferenceItem>()
  for (const eventType of defaultNotificationEventTypes) {
    byEvent.set(eventType, {
      eventType,
      inAppEnabled: true,
      desktopEnabled: false,
      emailFrequency: 'daily'
    })
  }

  for (const row of rows) {
    byEvent.set(row.event_type, {
      eventType: row.event_type,
      inAppEnabled: row.in_app_enabled === 1,
      desktopEnabled: row.desktop_enabled === 1,
      emailFrequency: row.email_frequency
    })
  }

  return Array.from(byEvent.values())
}

export const updateNotificationPreferences = async (
  userId: string,
  preferences: NotificationPreferenceItem[],
  deps?: ProfileServiceDependencies
): Promise<NotificationPreferenceItem[]> => {
  if (preferences.length === 0) {
    return getNotificationPreferences(userId, deps)
  }

  const pool = deps?.pool ?? getPool()
  const valuePlaceholders = preferences.map(() => '(?, ?, ?, ?, ?)').join(', ')
  const params: Array<string | number> = []

  for (const item of preferences) {
    params.push(
      userId,
      item.eventType,
      item.inAppEnabled ? 1 : 0,
      item.desktopEnabled ? 1 : 0,
      item.emailFrequency
    )
  }

  await pool.execute(
    `INSERT INTO notification_preferences (
       user_id, event_type, in_app_enabled, desktop_enabled, email_frequency
     ) VALUES ${valuePlaceholders}
     ON DUPLICATE KEY UPDATE
       in_app_enabled = VALUES(in_app_enabled),
       desktop_enabled = VALUES(desktop_enabled),
       email_frequency = VALUES(email_frequency)`,
    params
  )

  return getNotificationPreferences(userId, deps)
}

export const getCurrentUserProfile = async (
  userId: string,
  deps?: ProfileServiceDependencies
): Promise<UserProfileWithPreferences> => {
  const userRow = await fetchUserRowOrThrow(userId, deps)
  const notificationPreferences = await getNotificationPreferences(userId, deps)

  return {
    ...mapUserRowToProfile(userRow),
    notificationPreferences
  }
}

export const updateCurrentUserProfile = async (
  userId: string,
  input: UpdateProfileInput,
  deps?: ProfileServiceDependencies
): Promise<UserProfile> => {
  const pool = deps?.pool ?? getPool()
  const assignments: string[] = []
  const values: Array<string | number | null> = []

  if (input.fullName !== undefined) {
    assignments.push('full_name = ?')
    values.push(input.fullName.trim())
  }

  if (input.username !== undefined) {
    const normalizedUsername = normalizeUsername(input.username)
    const [conflicts] = await pool.execute<RowDataPacket[]>(
      'SELECT id FROM users WHERE username = ? AND id <> ? LIMIT 1',
      [normalizedUsername, userId]
    )
    if (conflicts.length > 0) {
      throw new AppError({
        statusCode: 409,
        code: 'USERNAME_ALREADY_IN_USE',
        message: 'El nombre de usuario seleccionado ya está en uso.'
      })
    }
    assignments.push('username = ?')
    values.push(normalizedUsername)
  }

  if (input.bio !== undefined) {
    assignments.push('bio = ?')
    values.push(input.bio === null ? null : input.bio.trim())
  }

  if (input.timezone !== undefined) {
    assignments.push('timezone = ?')
    values.push(input.timezone.trim())
  }

  if (input.language !== undefined) {
    assignments.push('language = ?')
    values.push(input.language)
  }

  if (input.theme !== undefined) {
    assignments.push('theme = ?')
    values.push(input.theme)
  }

  if (input.cardDensity !== undefined) {
    assignments.push('card_density = ?')
    values.push(input.cardDensity)
  }

  if (input.textSize !== undefined) {
    assignments.push('text_size = ?')
    values.push(mapApiTextSizeToDb(input.textSize))
  }

  if (input.reduceMotion !== undefined) {
    assignments.push('reduce_motion = ?')
    values.push(input.reduceMotion ? 1 : 0)
  }

  if (input.keyboardShortcutsEnabled !== undefined) {
    assignments.push('keyboard_shortcuts_enabled = ?')
    values.push(input.keyboardShortcutsEnabled ? 1 : 0)
  }

  if (input.onboardingCompleted !== undefined) {
    assignments.push('onboarding_completed = ?')
    values.push(input.onboardingCompleted ? 1 : 0)
  }

  if (assignments.length > 0) {
    values.push(userId)
    await pool.execute(`UPDATE users SET ${assignments.join(', ')} WHERE id = ?`, values)
  }

  const updatedRow = await fetchUserRowOrThrow(userId, deps)
  return mapUserRowToProfile(updatedRow)
}

export const saveUserAvatar = async (
  userId: string,
  fileBuffer: Buffer,
  declaredMimeType: string,
  deps?: ProfileServiceDependencies
): Promise<AvatarUploadResult> => {
  if (!fileBuffer || fileBuffer.length === 0) {
    throw new AppError({
      statusCode: 400,
      code: 'AVATAR_FILE_REQUIRED',
      message: 'Debes seleccionar una imagen para tu foto de perfil.'
    })
  }

  if (fileBuffer.length > maxAvatarSizeBytes) {
    throw new AppError({
      statusCode: 413,
      code: 'AVATAR_TOO_LARGE',
      message: 'La imagen supera el tamaño máximo permitido de 5 MB.'
    })
  }

  if (!allowedAvatarMimeTypes.includes(declaredMimeType)) {
    throw new AppError({
      statusCode: 400,
      code: 'INVALID_AVATAR_TYPE',
      message: 'Formato no permitido. Usa únicamente imágenes JPG, PNG o WebP.'
    })
  }

  const detectedMime = detectImageMimeByMagicBytes(fileBuffer)
  if (!detectedMime || detectedMime !== declaredMimeType) {
    throw new AppError({
      statusCode: 400,
      code: 'INVALID_AVATAR_CONTENT',
      message: 'El contenido del archivo no corresponde a una imagen válida.'
    })
  }

  const extension = extensionByMimeType[detectedMime]
  const pool = deps?.pool ?? getPool()
  const config = deps?.config ?? loadAppConfig()
  const currentUser = await fetchUserRowOrThrow(userId, deps)

  const avatarsDir = path.resolve(config.uploadDir, 'avatars')
  await fs.mkdir(avatarsDir, { recursive: true })

  const safeFileName = `${crypto.randomUUID()}.${extension}`
  const targetPath = path.resolve(avatarsDir, safeFileName)
  await fs.writeFile(targetPath, fileBuffer)

  const avatarUrl = `${avatarUrlPrefix}${safeFileName}`
  try {
    await pool.execute('UPDATE users SET avatar_url = ? WHERE id = ?', [avatarUrl, userId])
  } catch (err) {
    await fs.unlink(targetPath).catch(() => undefined)
    throw err
  }

  await deleteLocalAvatarBestEffort(currentUser.avatar_url, config.uploadDir)
  return { avatarUrl }
}

export const changeCurrentUserPassword = async (
  userId: string,
  currentSessionId: string,
  input: ChangePasswordInput,
  deps?: ProfileServiceDependencies
): Promise<void> => {
  const strength = validatePasswordStrength(input.newPassword)
  if (!strength.valid) {
    throw new AppError({
      statusCode: 400,
      code: 'WEAK_PASSWORD',
      message: 'La nueva contraseña no cumple con los requisitos de seguridad.',
      details: strength.errors.map(message => ({
        field: 'newPassword',
        message
      }))
    })
  }

  const pool = deps?.pool ?? getPool()
  const user = await fetchUserRowOrThrow(userId, deps)

  if (user.password_hash) {
    if (!input.currentPassword) {
      throw new AppError({
        statusCode: 400,
        code: 'CURRENT_PASSWORD_REQUIRED',
        message: 'Debes ingresar tu contraseña actual para confirmar el cambio.'
      })
    }

    const matches = await verifyPassword(input.currentPassword, user.password_hash)
    if (!matches) {
      throw new AppError({
        statusCode: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'La contraseña actual es incorrecta.'
      })
    }
  }

  const newHash = await hashPassword(input.newPassword)
  await pool.execute('UPDATE users SET password_hash = ? WHERE id = ?', [newHash, userId])
  await pool.execute(
    'UPDATE user_sessions SET revoked_at = UTC_TIMESTAMP(3) WHERE user_id = ? AND id <> ? AND revoked_at IS NULL',
    [userId, currentSessionId]
  )
}

export const changeCurrentUserEmail = async (
  userId: string,
  input: ChangeEmailInput,
  deps?: ProfileServiceDependencies
): Promise<UserProfile> => {
  const pool = deps?.pool ?? getPool()
  const user = await fetchUserRowOrThrow(userId, deps)
  const normalizedEmail = normalizeEmail(input.newEmail)

  if (user.password_hash) {
    if (!input.currentPassword) {
      throw new AppError({
        statusCode: 400,
        code: 'CURRENT_PASSWORD_REQUIRED',
        message: 'Debes confirmar tu contraseña actual para cambiar el correo electrónico.'
      })
    }

    const matches = await verifyPassword(input.currentPassword, user.password_hash)
    if (!matches) {
      throw new AppError({
        statusCode: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'La contraseña actual es incorrecta.'
      })
    }
  }

  const [existing] = await pool.execute<RowDataPacket[]>(
    'SELECT id FROM users WHERE email = ? AND id <> ? LIMIT 1',
    [normalizedEmail, userId]
  )
  if (existing.length > 0) {
    throw new AppError({
      statusCode: 409,
      code: 'EMAIL_ALREADY_IN_USE',
      message: 'Ya existe otra cuenta registrada con ese correo electrónico.'
    })
  }

  await pool.execute('UPDATE users SET email = ? WHERE id = ?', [normalizedEmail, userId])
  const updated = await fetchUserRowOrThrow(userId, deps)
  return mapUserRowToProfile(updated)
}

export const listUserSessions = async (
  userId: string,
  currentSessionId: string,
  deps?: ProfileServiceDependencies
): Promise<UserSessionSummary[]> => {
  const pool = deps?.pool ?? getPool()
  const [rows] = await pool.execute<UserSessionRow[]>(
    `SELECT id, user_id, device_label, user_agent, ip_address, expires_at, revoked_at, last_seen_at, created_at
     FROM user_sessions
     WHERE user_id = ?
       AND revoked_at IS NULL
       AND expires_at > UTC_TIMESTAMP(3)
     ORDER BY last_seen_at DESC`,
    [userId]
  )

  return rows.map(row => ({
    id: row.id,
    deviceLabel: row.device_label || 'Dispositivo desconocido',
    userAgent: row.user_agent,
    ipAddress: row.ip_address,
    isCurrent: row.id === currentSessionId,
    lastSeenAt: toIsoDateString(row.last_seen_at),
    expiresAt: toIsoDateString(row.expires_at),
    createdAt: toIsoDateString(row.created_at)
  }))
}

export const revokeUserSession = async (
  userId: string,
  targetSessionId: string,
  deps?: ProfileServiceDependencies
): Promise<void> => {
  const pool = deps?.pool ?? getPool()
  const [result] = await pool.execute<ResultSetHeader>(
    `UPDATE user_sessions
     SET revoked_at = UTC_TIMESTAMP(3)
     WHERE id = ? AND user_id = ? AND revoked_at IS NULL`,
    [targetSessionId, userId]
  )

  if (result.affectedRows === 0) {
    throw new AppError({
      statusCode: 404,
      code: 'SESSION_NOT_FOUND',
      message: 'La sesión solicitada no fue encontrada.'
    })
  }
}

export const revokeOtherUserSessions = async (
  userId: string,
  currentSessionId: string,
  deps?: ProfileServiceDependencies
): Promise<RevokeSessionsResult> => {
  const pool = deps?.pool ?? getPool()
  const [result] = await pool.execute<ResultSetHeader>(
    `UPDATE user_sessions
     SET revoked_at = UTC_TIMESTAMP(3)
     WHERE user_id = ? AND id <> ? AND revoked_at IS NULL`,
    [userId, currentSessionId]
  )

  return {
    revokedCount: result.affectedRows
  }
}

export const exportUserPersonalData = async (
  userId: string,
  currentSessionId: string,
  deps?: ProfileServiceDependencies
): Promise<UserDataExport> => {
  const pool = deps?.pool ?? getPool()
  const userRow = await fetchUserRowOrThrow(userId, deps)

  const [
    [workspaceRows],
    [assignedCardRows],
    [commentRows],
    [activityRows],
    [inboxRows],
    sessions
  ] = await Promise.all([
    pool.execute<WorkspaceMembershipRow[]>(
      `SELECT w.id, w.name, w.slug, w.description, w.visibility, w.plan_tier, w.owner_id, wm.role, w.created_at
       FROM workspace_members wm
       INNER JOIN workspaces w ON w.id = wm.workspace_id
       WHERE wm.user_id = ?
       ORDER BY w.created_at ASC`,
      [userId]
    ),
    pool.execute<ExportAssignedCardRow[]>(
      `SELECT c.id, c.board_id, c.list_id, c.title, c.description, c.is_done, c.due_date, cm.assigned_at
       FROM card_members cm
       INNER JOIN cards c ON c.id = cm.card_id
       WHERE cm.user_id = ?
       ORDER BY cm.assigned_at DESC
       LIMIT 2000`,
      [userId]
    ),
    pool.execute<ExportCommentRow[]>(
      `SELECT id, card_id, body, edited_at, created_at
       FROM comments
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 2000`,
      [userId]
    ),
    pool.execute<ExportActivityRow[]>(
      `SELECT id, workspace_id, board_id, card_id, action_type, summary, created_at
       FROM activity_logs
       WHERE actor_id = ?
       ORDER BY created_at DESC
       LIMIT 500`,
      [userId]
    ),
    pool.execute<ExportInboxRow[]>(
      `SELECT id, title, description, due_date, is_done, created_at
       FROM inbox_items
       WHERE user_id = ?
       ORDER BY position ASC, created_at DESC
       LIMIT 2000`,
      [userId]
    ),
    listUserSessions(userId, currentSessionId, deps)
  ])

  const workspaces = workspaceRows.map(row => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    visibility: row.visibility,
    planTier: row.plan_tier,
    role: row.role,
    createdAt: toIsoDateString(row.created_at)
  }))

  const ownedWorkspaces = workspaceRows
    .filter(row => row.owner_id === userId)
    .map(row => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description,
      visibility: row.visibility,
      planTier: row.plan_tier,
      role: row.role,
      createdAt: toIsoDateString(row.created_at)
    }))

  return {
    exportedAt: new Date().toISOString(),
    profile: mapUserRowToProfile(userRow),
    ownedWorkspaces,
    workspaces,
    assignedCards: assignedCardRows.map(row => ({
      id: row.id,
      boardId: row.board_id,
      listId: row.list_id,
      title: row.title,
      description: row.description,
      isDone: row.is_done === 1,
      dueDate: row.due_date ? toIsoDateString(row.due_date) : null,
      assignedAt: toIsoDateString(row.assigned_at)
    })),
    comments: commentRows.map(row => ({
      id: row.id,
      cardId: row.card_id,
      body: row.body,
      editedAt: row.edited_at ? toIsoDateString(row.edited_at) : null,
      createdAt: toIsoDateString(row.created_at)
    })),
    activity: activityRows.map(row => ({
      id: row.id,
      workspaceId: row.workspace_id,
      boardId: row.board_id,
      cardId: row.card_id,
      actionType: row.action_type,
      summary: row.summary,
      createdAt: toIsoDateString(row.created_at)
    })),
    inboxItems: inboxRows.map(row => ({
      id: row.id,
      title: row.title,
      description: row.description,
      dueDate: row.due_date ? toIsoDateString(row.due_date) : null,
      isDone: row.is_done === 1,
      createdAt: toIsoDateString(row.created_at)
    })),
    sessions
  }
}

export const deleteCurrentUserAccount = async (
  userId: string,
  input: DeleteAccountInput,
  deps?: ProfileServiceDependencies
): Promise<void> => {
  if (input.confirmation !== 'DELETE') {
    throw new AppError({
      statusCode: 400,
      code: 'CONFIRMATION_REQUIRED',
      message: 'Debes confirmar escribiendo DELETE para eliminar tu cuenta.'
    })
  }

  const pool = deps?.pool ?? getPool()
  const config = deps?.config ?? loadAppConfig()
  const user = await fetchUserRowOrThrow(userId, deps)

  if (user.password_hash) {
    if (!input.currentPassword) {
      throw new AppError({
        statusCode: 400,
        code: 'CURRENT_PASSWORD_REQUIRED',
        message: 'Debes ingresar tu contraseña actual para eliminar tu cuenta.'
      })
    }

    const matches = await verifyPassword(input.currentPassword, user.password_hash)
    if (!matches) {
      throw new AppError({
        statusCode: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'La contraseña actual es incorrecta.'
      })
    }
  }

  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()

    const [ownedWorkspaces] = await conn.execute<RowDataPacket[]>(
      'SELECT id FROM workspaces WHERE owner_id = ?',
      [userId]
    )

    // Transfiere espacios compartidos o elimina espacios individuales en lote para respetar fk_workspaces_owner
    if (ownedWorkspaces.length > 0) {
      const ownedWorkspaceIds = ownedWorkspaces.map(workspace => String(workspace['id']))
      const workspacePlaceholders = ownedWorkspaceIds.map(() => '?').join(', ')

      const [candidateRows] = await conn.execute<WorkspaceCandidateMemberRow[]>(
        `SELECT workspace_id, user_id
         FROM (
           SELECT
             workspace_id,
             user_id,
             ROW_NUMBER() OVER (
               PARTITION BY workspace_id
               ORDER BY FIELD(role, 'owner', 'admin', 'member'), joined_at ASC
             ) AS candidate_rank
           FROM workspace_members
           WHERE workspace_id IN (${workspacePlaceholders})
             AND user_id <> ?
             AND role IN ('owner', 'admin', 'member')
         ) ranked_candidates
         WHERE candidate_rank = 1`,
        [...ownedWorkspaceIds, userId]
      )

      const nextOwnerByWorkspace = new Map<string, string>()
      for (const candidate of candidateRows) {
        nextOwnerByWorkspace.set(candidate.workspace_id, candidate.user_id)
      }

      const transfers: WorkspaceOwnershipTransfer[] = []
      const orphanWorkspaceIds: string[] = []

      for (const workspaceId of ownedWorkspaceIds) {
        const nextOwnerId = nextOwnerByWorkspace.get(workspaceId)
        if (nextOwnerId) {
          transfers.push({ workspaceId, nextOwnerId })
        } else {
          orphanWorkspaceIds.push(workspaceId)
        }
      }

      if (transfers.length > 0) {
        const ownerCaseClauses = transfers.map(() => 'WHEN ? THEN ?').join(' ')
        const transferIdsPlaceholders = transfers.map(() => '?').join(', ')
        const ownerUpdateParams: string[] = []
        for (const transfer of transfers) {
          ownerUpdateParams.push(transfer.workspaceId, transfer.nextOwnerId)
        }
        for (const transfer of transfers) {
          ownerUpdateParams.push(transfer.workspaceId)
        }

        await conn.execute(
          `UPDATE workspaces
           SET owner_id = CASE id ${ownerCaseClauses} END
           WHERE id IN (${transferIdsPlaceholders})`,
          ownerUpdateParams
        )

        const memberPairClauses = transfers.map(() => '(?, ?)').join(', ')
        const memberPairParams: string[] = []
        for (const transfer of transfers) {
          memberPairParams.push(transfer.workspaceId, transfer.nextOwnerId)
        }

        await conn.execute(
          `UPDATE workspace_members
           SET role = 'owner'
           WHERE (workspace_id, user_id) IN (${memberPairClauses})`,
          memberPairParams
        )
      }

      if (orphanWorkspaceIds.length > 0) {
        const orphanPlaceholders = orphanWorkspaceIds.map(() => '?').join(', ')
        await conn.execute(
          `DELETE FROM workspaces WHERE id IN (${orphanPlaceholders})`,
          orphanWorkspaceIds
        )
      }
    }

    await conn.execute('DELETE FROM users WHERE id = ?', [userId])
    await conn.commit()
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }

  await deleteLocalAvatarBestEffort(user.avatar_url, config.uploadDir)
}

export const getUserPlanSummary = async (
  userId: string,
  deps?: ProfileServiceDependencies
): Promise<UserPlanSummaryResponse> => {
  const pool = deps?.pool ?? getPool()
  const [workspaceRows] = await pool.execute<WorkspaceMembershipRow[]>(
    `SELECT w.id, w.name, w.slug, w.description, w.visibility, w.plan_tier, w.owner_id, wm.role, w.created_at
     FROM workspace_members wm
     INNER JOIN workspaces w ON w.id = wm.workspace_id
     WHERE wm.user_id = ?
     ORDER BY w.created_at ASC`,
    [userId]
  )

  if (workspaceRows.length === 0) {
    return { workspaces: [] }
  }

  const workspaceIds = workspaceRows.map(row => row.id)
  const placeholders = workspaceIds.map(() => '?').join(', ')

  const [[boardCounts], [memberCounts], [storageRows], [automationCounts]] = await Promise.all([
    pool.execute<WorkspaceCountRow[]>(
      `SELECT workspace_id, COUNT(*) AS total_count
       FROM boards
       WHERE workspace_id IN (${placeholders})
         AND is_closed = 0
         AND is_template = 0
       GROUP BY workspace_id`,
      workspaceIds
    ),
    pool.execute<WorkspaceCountRow[]>(
      `SELECT workspace_id, COUNT(*) AS total_count
       FROM workspace_members
       WHERE workspace_id IN (${placeholders})
       GROUP BY workspace_id`,
      workspaceIds
    ),
    pool.execute<WorkspaceStorageRow[]>(
      `SELECT b.workspace_id, COALESCE(SUM(a.size_bytes), 0) AS total_bytes
       FROM attachments a
       INNER JOIN cards c ON c.id = a.card_id
       INNER JOIN boards b ON b.id = c.board_id
       WHERE b.workspace_id IN (${placeholders})
       GROUP BY b.workspace_id`,
      workspaceIds
    ),
    pool.execute<WorkspaceCountRow[]>(
      `SELECT workspace_id, COUNT(*) AS total_count
       FROM automation_runs
       WHERE workspace_id IN (${placeholders})
         AND executed_at >= DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-01 00:00:00')
       GROUP BY workspace_id`,
      workspaceIds
    )
  ])

  const boardsMap = new Map(boardCounts.map(row => [row.workspace_id, Number(row.total_count)]))
  const membersMap = new Map(memberCounts.map(row => [row.workspace_id, Number(row.total_count)]))
  const storageMap = new Map(storageRows.map(row => [row.workspace_id, Number(row.total_bytes)]))
  const automationsMap = new Map(
    automationCounts.map(row => [row.workspace_id, Number(row.total_count)])
  )

  return {
    workspaces: workspaceRows.map(ws => ({
      workspaceId: ws.id,
      workspaceName: ws.name,
      workspaceSlug: ws.slug,
      userRole: ws.role,
      planTier: ws.plan_tier,
      limits: getPlanLimits(ws.plan_tier),
      usage: {
        boardsUsed: boardsMap.get(ws.id) ?? 0,
        collaboratorsUsed: membersMap.get(ws.id) ?? 0,
        storageBytesUsed: storageMap.get(ws.id) ?? 0,
        automationRunsThisMonth: automationsMap.get(ws.id) ?? 0
      }
    }))
  }
}
