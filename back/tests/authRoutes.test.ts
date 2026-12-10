import fs from 'node:fs/promises'
import http from 'node:http'
import type { Socket } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { PassThrough } from 'node:stream'
import type { Express, Request, Response } from 'express'
import type { Pool, PoolConnection, ResultSetHeader } from 'mysql2/promise'
import { describe, expect, it, vi } from 'vitest'
import { createApp } from '@/app'
import { parseEnvConfig } from '@/config/env'
import { createRequireAuth, requireAdmin } from '@/middleware/authMiddleware'
import {
  deleteCurrentUserAccount,
  exportUserPersonalData,
  saveUserAvatar,
  updateNotificationPreferences
} from '@/services/profileService'
import type { ApiErrorResponse, ApiSuccessResponse } from '@/types/api'
import type {
  AuthenticatedRequest,
  AuthProvidersResponse,
  AuthSessionResult,
  SessionAuthRow,
  UserProfileWithPreferences,
  UserRow
} from '@/types/auth'
import { AppError } from '@/utils/appError'
import { hashPassword } from '@/utils/security'

const createTestConfig = (googleClientId = '') =>
  parseEnvConfig({
    APP_ENV: 'dev',
    PORT: '4000',
    CORS_ORIGIN: 'http://localhost:5173',
    DB_HOST: '127.0.0.1',
    DB_USER: 'root',
    DB_NAME: 'todokanban',
    JWT_SECRET: 'dev-secret-key-for-unit-tests-1234',
    GOOGLE_CLIENT_ID: googleClientId
  })

const buildMockUserRow = (overrides?: Partial<UserRow>): UserRow =>
  ({
    id: '11111111-1111-4111-8111-111111111111',
    email: 'carlos@ejemplo.com',
    username: 'carlosdev',
    password_hash: '$2b$12$dummyhashvalueforunitestingonly0000000000000000000000',
    google_id: null,
    full_name: 'Carlos Ramírez',
    avatar_url: null,
    bio: 'Desarrollador de producto',
    timezone: 'America/Bogota',
    language: 'es',
    role: 'user',
    is_active: 1,
    theme: 'dark',
    card_density: 'comfortable',
    text_size: 'md',
    reduce_motion: 0,
    keyboard_shortcuts_enabled: 1,
    onboarding_completed: 0,
    created_at: new Date('2026-01-01T10:00:00.000Z'),
    updated_at: new Date('2026-01-02T10:00:00.000Z'),
    ...overrides
  }) as UserRow

const buildMockSessionAuthRow = (overrides?: Partial<SessionAuthRow>): SessionAuthRow =>
  ({
    session_id: '22222222-2222-4222-8222-222222222222',
    session_last_seen_at: new Date(),
    user_id: '11111111-1111-4111-8111-111111111111',
    email: 'carlos@ejemplo.com',
    username: 'carlosdev',
    full_name: 'Carlos Ramírez',
    avatar_url: null,
    role: 'user',
    is_active: 1,
    has_password: 1,
    google_linked: 0,
    ...overrides
  }) as SessionAuthRow

const injectRequest = async (
  app: Express,
  options: {
    method: string
    url: string
    headers?: Record<string, string>
    body?: unknown
  }
): Promise<{
  status: number
  headers: http.OutgoingHttpHeaders
  text: string
  json: <TBody>() => TBody
}> => {
  const reqSocket = new PassThrough() as unknown as Socket
  Object.defineProperty(reqSocket, 'remoteAddress', { value: '127.0.0.1' })

  const resSocket = new PassThrough() as unknown as Socket
  resSocket.resume()

  const req = new http.IncomingMessage(reqSocket)
  req.method = options.method
  req.url = options.url

  const normalizedHeaders: Record<string, string> = {}
  for (const [key, value] of Object.entries(options.headers ?? {})) {
    normalizedHeaders[key.toLowerCase()] = value
  }

  let bodyBuffer: Buffer | null = null
  if (options.body !== undefined) {
    bodyBuffer = Buffer.from(JSON.stringify(options.body), 'utf8')
    if (!normalizedHeaders['content-type']) {
      normalizedHeaders['content-type'] = 'application/json'
    }
    normalizedHeaders['content-length'] = String(bodyBuffer.byteLength)
  }

  req.headers = normalizedHeaders

  const res = new http.ServerResponse(req)
  res.assignSocket(resSocket)
  const chunks: Buffer[] = []

  const originalWrite = res.write.bind(res)
  const originalEnd = res.end.bind(res)

  const completed = new Promise<void>((resolve, reject) => {
    res.on('finish', () => resolve())
    res.on('error', err => reject(err))

    res.write = ((chunk: unknown, ...rest: unknown[]) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8'))
      }
      return (originalWrite as (...args: unknown[]) => boolean)(chunk, ...rest)
    }) as typeof res.write

    res.end = ((chunk?: unknown, ...rest: unknown[]) => {
      if (chunk && typeof chunk !== 'function') {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8'))
      }
      const result = (originalEnd as (...args: unknown[]) => http.ServerResponse)(chunk, ...rest)
      resolve()
      return result
    }) as typeof res.end
  })

  app(req as unknown as Request, res as unknown as Response)

  if (bodyBuffer) {
    req.push(bodyBuffer)
  }
  req.push(null)

  await completed

  const text = Buffer.concat(chunks).toString('utf8')
  return {
    status: res.statusCode,
    headers: res.getHeaders(),
    text,
    json: <TBody>() => JSON.parse(text) as TBody
  }
}

describe('auth middlewares and routes', () => {
  it('requireAuth y requireAdmin protegen rutas segun sesion y rol', async () => {
    const executeMock = vi
      .fn()
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([[buildMockSessionAuthRow({ role: 'user' })]])

    const mockPool = { execute: executeMock } as unknown as Pool
    const middleware = createRequireAuth({ pool: mockPool })

    const noTokenReq = { headers: {}, cookies: {} } as unknown as Request
    const nextNoToken = vi.fn()
    await middleware(noTokenReq, {} as Response, nextNoToken)
    expect(nextNoToken.mock.calls[0][0]).toMatchObject({ statusCode: 401, code: 'UNAUTHORIZED' })

    const badTokenReq = {
      headers: { authorization: 'Bearer invalid-token' },
      cookies: {}
    } as unknown as Request
    const nextBadToken = vi.fn()
    await middleware(badTokenReq, {} as Response, nextBadToken)
    expect(nextBadToken.mock.calls[0][0]).toMatchObject({
      statusCode: 401,
      code: 'INVALID_SESSION'
    })

    const validReq = {
      headers: { authorization: 'Bearer valid-session-token' },
      cookies: {}
    } as unknown as AuthenticatedRequest
    const nextValid = vi.fn()
    await middleware(validReq, {} as Response, nextValid)
    expect(nextValid).toHaveBeenCalledWith()
    expect(validReq.authUser?.id).toBe('11111111-1111-4111-8111-111111111111')
    expect(validReq.sessionId).toBe('22222222-2222-4222-8222-222222222222')

    const nextAdminDenied = vi.fn()
    requireAdmin(validReq, {} as Response, nextAdminDenied)
    expect(nextAdminDenied.mock.calls[0][0]).toBeInstanceOf(AppError)
    expect(nextAdminDenied.mock.calls[0][0]).toMatchObject({ statusCode: 403, code: 'FORBIDDEN' })

    validReq.authUser = { ...validReq.authUser!, role: 'admin' }
    const nextAdminAllowed = vi.fn()
    requireAdmin(validReq, {} as Response, nextAdminAllowed)
    expect(nextAdminAllowed).toHaveBeenCalledWith()
  })

  it('expone GET /api/auth/providers y responde 503 neutro en POST /api/auth/google sin client id', async () => {
    const mockPool = { execute: vi.fn() } as unknown as Pool
    const app = createApp(createTestConfig(''), mockPool)

    const providersRes = await injectRequest(app, {
      method: 'GET',
      url: '/api/auth/providers'
    })
    expect(providersRes.status).toBe(200)
    expect(providersRes.json<ApiSuccessResponse<AuthProvidersResponse>>()).toEqual({
      ok: true,
      data: {
        emailPassword: true,
        googleEnabled: false
      }
    })

    const googleRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/google',
      body: { idToken: 'a'.repeat(40) }
    })
    expect(googleRes.status).toBe(503)
    const googleBody = googleRes.json<ApiErrorResponse>()
    expect(googleBody.ok).toBe(false)
    expect(googleBody.error.code).toBe('AUTH_PROVIDER_UNAVAILABLE')
    expect(JSON.stringify(googleBody)).not.toMatch(/mysql|express|node|firebase|aws/i)
  })

  it('valida payloads Zod en registro y crea cuenta + onboarding + cookie httpOnly', async () => {
    const createdUser = buildMockUserRow({
      email: 'nueva@ejemplo.com',
      username: 'nuevadev',
      full_name: 'Nueva Usuaria',
      onboarding_completed: 0
    })

    const connExecute = vi.fn().mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT * FROM users WHERE id = ?')) {
        return [[createdUser]]
      }
      return [{ affectedRows: 1 } as ResultSetHeader]
    })

    const mockConn = {
      beginTransaction: vi.fn().mockResolvedValue(undefined),
      commit: vi.fn().mockResolvedValue(undefined),
      rollback: vi.fn().mockResolvedValue(undefined),
      release: vi.fn(),
      execute: connExecute
    } as unknown as PoolConnection

    const mockPool = {
      execute: vi.fn().mockResolvedValue([[]]),
      getConnection: vi.fn().mockResolvedValue(mockConn)
    } as unknown as Pool

    const app = createApp(createTestConfig(), mockPool)

    const invalidRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/register',
      body: {
        fullName: 'A',
        username: 'a',
        email: 'correo-invalido',
        password: '123'
      }
    })
    expect(invalidRes.status).toBe(400)
    expect(invalidRes.json<ApiErrorResponse>().error.code).toBe('VALIDATION_ERROR')

    const validRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/register',
      body: {
        fullName: 'Nueva Usuaria',
        username: 'NuevaDev',
        email: 'NUEVA@Ejemplo.com',
        password: 'Password#2026'
      }
    })
    expect(validRes.status).toBe(201)

    const setCookieHeader = String(validRes.headers['set-cookie'] ?? '')
    expect(setCookieHeader).toContain('tk_session=')
    expect(setCookieHeader.toLowerCase()).toContain('httponly')

    const registerBody = validRes.json<ApiSuccessResponse<AuthSessionResult>>()
    expect(registerBody.ok).toBe(true)
    expect(registerBody.data.user.email).toBe('nueva@ejemplo.com')
    expect(registerBody.data.user.onboardingCompleted).toBe(false)
    expect(registerBody.data.accessToken.length).toBeGreaterThan(20)
    expect(JSON.stringify(registerBody)).not.toContain('password_hash')

    const executedSqls = connExecute.mock.calls.map(call => String(call[0]))
    expect(executedSqls.some(sql => sql.includes('INSERT INTO workspaces'))).toBe(true)
    expect(executedSqls.some(sql => sql.includes('INSERT INTO boards'))).toBe(true)
    expect(executedSqls.some(sql => sql.includes('INSERT INTO user_sessions'))).toBe(true)
  })

  it('valida login por credenciales y bloquea cuentas desactivadas', async () => {
    const validHash = await hashPassword('Acceso#2026!')
    const disabledUser = buildMockUserRow({
      email: 'suspendido@ejemplo.com',
      password_hash: validHash,
      is_active: 0
    })
    const activeUser = buildMockUserRow({
      email: 'activo@ejemplo.com',
      password_hash: validHash,
      is_active: 1
    })

    const poolExecute = vi.fn().mockImplementation(async (sql: string, params: unknown[]) => {
      if (sql.includes('SELECT * FROM users WHERE email = ? OR username = ?')) {
        if (params[0] === 'suspendido@ejemplo.com') {
          return [[disabledUser]]
        }
        if (params[0] === 'activo@ejemplo.com') {
          return [[activeUser]]
        }
        return [[]]
      }
      return [{ affectedRows: 1 } as ResultSetHeader]
    })

    const app = createApp(createTestConfig(), { execute: poolExecute } as unknown as Pool)

    const wrongPassRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/login',
      body: { identifier: 'activo@ejemplo.com', password: 'Incorrecta#2026!' }
    })
    expect(wrongPassRes.status).toBe(401)

    const disabledRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/login',
      body: { identifier: 'suspendido@ejemplo.com', password: 'Acceso#2026!' }
    })
    expect(disabledRes.status).toBe(403)
    expect(disabledRes.json<ApiErrorResponse>().error.code).toBe('ACCOUNT_DISABLED')

    const okRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/login',
      body: { identifier: 'activo@ejemplo.com', password: 'Acceso#2026!' }
    })
    expect(okRes.status).toBe(200)
    expect(
      okRes.json<ApiSuccessResponse<AuthSessionResult>>().data.accessToken.length
    ).toBeGreaterThan(20)
  })

  it('responde 200 neutro en forgot-password y captura correo en outbound_emails sin SMTP', async () => {
    const activeUser = buildMockUserRow()
    const poolExecute = vi.fn().mockImplementation(async (sql: string, params: unknown[]) => {
      if (sql.includes('SELECT id, email, full_name, is_active FROM users')) {
        if (params[0] === 'inexistente@ejemplo.com') {
          return [[]]
        }
        return [[activeUser]]
      }
      return [{ affectedRows: 1 } as ResultSetHeader]
    })

    const app = createApp(createTestConfig(), { execute: poolExecute } as unknown as Pool)

    const unknownRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/forgot-password',
      body: { email: 'inexistente@ejemplo.com' }
    })
    const knownRes = await injectRequest(app, {
      method: 'POST',
      url: '/api/auth/forgot-password',
      body: { email: 'carlos@ejemplo.com' }
    })

    expect(unknownRes.status).toBe(200)
    expect(knownRes.status).toBe(200)
    expect(unknownRes.json()).toEqual(knownRes.json())

    const executedSqls = poolExecute.mock.calls.map(call => String(call[0]))
    expect(executedSqls.some(sql => sql.includes('INSERT INTO password_reset_tokens'))).toBe(true)
    expect(executedSqls.some(sql => sql.includes('INSERT INTO outbound_emails'))).toBe(true)
  })

  it('aplica anti-IDOR en DELETE /api/me/sessions/:sessionId y valida perfil/avatar', async () => {
    const targetOtherUserSessionId = '33333333-3333-4333-8333-333333333333'
    const ownSessionId = '44444444-4444-4444-8444-444444444444'
    const realHash = await hashPassword('Actual#2026!')
    const userRow = buildMockUserRow({ password_hash: realHash })

    const poolExecute = vi.fn().mockImplementation(async (sql: string, params: unknown[]) => {
      if (sql.includes('FROM user_sessions s') && sql.includes('INNER JOIN users u')) {
        return [[buildMockSessionAuthRow()]]
      }
      if (sql.includes('SELECT * FROM users WHERE id = ?')) {
        return [[userRow]]
      }
      if (sql.includes('FROM notification_preferences')) {
        return [[]]
      }
      if (sql.includes('UPDATE user_sessions') && sql.includes('WHERE id = ? AND user_id = ?')) {
        if (params[0] === targetOtherUserSessionId) {
          return [{ affectedRows: 0 } as ResultSetHeader]
        }
        return [{ affectedRows: 1 } as ResultSetHeader]
      }
      return [{ affectedRows: 1 } as ResultSetHeader]
    })

    const app = createApp(createTestConfig(), { execute: poolExecute } as unknown as Pool)
    const authHeaders = {
      authorization: 'Bearer test-active-token'
    }

    const meRes = await injectRequest(app, {
      method: 'GET',
      url: '/api/me',
      headers: authHeaders
    })
    expect(meRes.status).toBe(200)
    const meBody = meRes.json<ApiSuccessResponse<UserProfileWithPreferences>>()
    expect(meBody.data.textSize).toBe('normal')
    expect(meBody.data.notificationPreferences.length).toBeGreaterThanOrEqual(6)
    expect(JSON.stringify(meBody)).not.toContain('password_hash')

    const badPatchRes = await injectRequest(app, {
      method: 'PATCH',
      url: '/api/me',
      headers: authHeaders,
      body: { role: 'admin' }
    })
    expect(badPatchRes.status).toBe(400)

    const idorRes = await injectRequest(app, {
      method: 'DELETE',
      url: `/api/me/sessions/${targetOtherUserSessionId}`,
      headers: authHeaders
    })
    expect(idorRes.status).toBe(404)
    expect(idorRes.json<ApiErrorResponse>().error.code).toBe('SESSION_NOT_FOUND')

    const invalidUuidRes = await injectRequest(app, {
      method: 'DELETE',
      url: '/api/me/sessions/not-a-uuid',
      headers: authHeaders
    })
    expect(invalidUuidRes.status).toBe(400)

    const ownRevokeRes = await injectRequest(app, {
      method: 'DELETE',
      url: `/api/me/sessions/${ownSessionId}`,
      headers: authHeaders
    })
    expect(ownRevokeRes.status).toBe(200)

    const deleteWithoutConfirm = await injectRequest(app, {
      method: 'DELETE',
      url: '/api/me',
      headers: authHeaders,
      body: { confirmation: 'NOPE' }
    })
    expect(deleteWithoutConfirm.status).toBe(400)

    const traversalRes = await injectRequest(app, {
      method: 'GET',
      url: '/api/uploads/avatars/..%2F..%2F.env'
    })
    expect(traversalRes.status).toBe(404)
  })

  it('usa UTC_TIMESTAMP(3) con guarda anti-concurrencia en requireAuth y rate limit estricto en endpoints sensibles', async () => {
    const staleDate = new Date(Date.now() - 10 * 60 * 1000)
    const executeMock = vi
      .fn()
      .mockResolvedValueOnce([[buildMockSessionAuthRow({ session_last_seen_at: staleDate })]])
      .mockResolvedValueOnce([{ affectedRows: 1 } as ResultSetHeader])

    const middleware = createRequireAuth({ pool: { execute: executeMock } as unknown as Pool })
    const validReq = {
      headers: { authorization: 'Bearer stale-session-token' },
      cookies: {}
    } as unknown as AuthenticatedRequest
    const nextFn = vi.fn()
    await middleware(validReq, {} as Response, nextFn)
    expect(nextFn).toHaveBeenCalledWith()

    const selectSql = String(executeMock.mock.calls[0]?.[0] ?? '')
    const updateSql = String(executeMock.mock.calls[1]?.[0] ?? '')
    expect(selectSql).toContain('UTC_TIMESTAMP(3)')
    expect(selectSql).not.toContain('NOW(3)')
    expect(updateSql).toContain('UTC_TIMESTAMP(3)')
    expect(updateSql).toContain('DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 5 MINUTE)')

    const app = createApp(createTestConfig(), {
      execute: vi.fn().mockResolvedValue([[buildMockSessionAuthRow()]])
    } as unknown as Pool)
    const authHeaders = { authorization: 'Bearer strict-limit-token' }

    const passRes = await injectRequest(app, {
      method: 'PUT',
      url: '/api/me/password',
      headers: authHeaders,
      body: { newPassword: 'short' }
    })
    const emailRes = await injectRequest(app, {
      method: 'PUT',
      url: '/api/me/email',
      headers: authHeaders,
      body: { newEmail: 'invalid' }
    })
    const deleteRes = await injectRequest(app, {
      method: 'DELETE',
      url: '/api/me',
      headers: authHeaders,
      body: { confirmation: 'NOPE' }
    })

    expect(String(passRes.headers['ratelimit-limit'])).toBe('25')
    expect(String(emailRes.headers['ratelimit-limit'])).toBe('25')
    expect(String(deleteRes.headers['ratelimit-limit'])).toBe('25')
  })

  it('agrupa SQL en lote en preferencias/eliminacion, limita export y limpia avatar huerfano si falla BD', async () => {
    const prefPoolExecute = vi.fn().mockResolvedValue([[]])
    await updateNotificationPreferences(
      '11111111-1111-4111-8111-111111111111',
      [
        {
          eventType: 'card_assigned',
          inAppEnabled: true,
          desktopEnabled: false,
          emailFrequency: 'daily'
        },
        {
          eventType: 'comment_mention',
          inAppEnabled: true,
          desktopEnabled: true,
          emailFrequency: 'instant'
        }
      ],
      { pool: { execute: prefPoolExecute } as unknown as Pool }
    )
    const upsertSql = String(prefPoolExecute.mock.calls[0]?.[0] ?? '')
    expect(upsertSql).toContain('INSERT INTO notification_preferences')
    expect(upsertSql).toContain('(?, ?, ?, ?, ?), (?, ?, ?, ?, ?)')
    expect(upsertSql).toContain('ON DUPLICATE KEY UPDATE')

    const exportPoolExecute = vi.fn().mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT * FROM users WHERE id = ?')) {
        return [[buildMockUserRow()]]
      }
      return [[]]
    })
    await exportUserPersonalData(
      '11111111-1111-4111-8111-111111111111',
      '22222222-2222-4222-8222-222222222222',
      { pool: { execute: exportPoolExecute } as unknown as Pool }
    )
    const exportSqls = exportPoolExecute.mock.calls.map(call => String(call[0]))
    expect(
      exportSqls.some(sql => sql.includes('FROM card_members') && sql.includes('LIMIT 2000'))
    ).toBe(true)
    expect(
      exportSqls.some(sql => sql.includes('FROM comments') && sql.includes('LIMIT 2000'))
    ).toBe(true)
    expect(
      exportSqls.some(sql => sql.includes('FROM inbox_items') && sql.includes('LIMIT 2000'))
    ).toBe(true)

    const validPasswordHash = await hashPassword('Cuenta#2026!')
    const connExecute = vi.fn().mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT id FROM workspaces WHERE owner_id = ?')) {
        return [[{ id: 'ws-transfer' }, { id: 'ws-orphan' }]]
      }
      if (sql.includes('ROW_NUMBER() OVER')) {
        return [[{ workspace_id: 'ws-transfer', user_id: 'next-owner-id' }]]
      }
      return [{ affectedRows: 1 } as ResultSetHeader]
    })
    const mockConn = {
      beginTransaction: vi.fn().mockResolvedValue(undefined),
      commit: vi.fn().mockResolvedValue(undefined),
      rollback: vi.fn().mockResolvedValue(undefined),
      release: vi.fn(),
      execute: connExecute
    } as unknown as PoolConnection
    const deletePool = {
      execute: vi
        .fn()
        .mockResolvedValue([[buildMockUserRow({ password_hash: validPasswordHash })]]),
      getConnection: vi.fn().mockResolvedValue(mockConn)
    } as unknown as Pool

    await deleteCurrentUserAccount(
      '11111111-1111-4111-8111-111111111111',
      { confirmation: 'DELETE', currentPassword: 'Cuenta#2026!' },
      { pool: deletePool, config: createTestConfig() }
    )
    const deleteSqls = connExecute.mock.calls.map(call => String(call[0]))
    expect(deleteSqls.filter(sql => sql.includes('ROW_NUMBER() OVER'))).toHaveLength(1)
    expect(deleteSqls.some(sql => sql.includes('DELETE FROM workspaces WHERE id IN'))).toBe(true)

    const tempUploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tk-avatar-test-'))
    try {
      const pngMagicBuffer = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d
      ])
      const failingAvatarPool = {
        execute: vi
          .fn()
          .mockResolvedValueOnce([[buildMockUserRow()]])
          .mockRejectedValueOnce(new Error('DB write error'))
      } as unknown as Pool
      const tempConfig = { ...createTestConfig(), uploadDir: tempUploadDir }

      await expect(
        saveUserAvatar('11111111-1111-4111-8111-111111111111', pngMagicBuffer, 'image/png', {
          pool: failingAvatarPool,
          config: tempConfig
        })
      ).rejects.toThrow('DB write error')

      const remainingFiles = await fs.readdir(path.join(tempUploadDir, 'avatars'))
      expect(remainingFiles).toHaveLength(0)
    } finally {
      await fs.rm(tempUploadDir, { recursive: true, force: true })
    }
  })
})
