import type { NextFunction, Request, RequestHandler, Response } from 'express'
import type { Pool } from 'mysql2/promise'
import { getPool } from '@/db/pool'
import type {
  AuthenticatedRequest,
  AuthMiddlewareOptions,
  AuthUser,
  SessionAuthRow
} from '@/types/auth'
import { AppError } from '@/utils/appError'
import { hashTokenSha256 } from '@/utils/security'

export const sessionCookieName = 'tk_session'
const lastSeenThrottleMs = 5 * 60 * 1000

export const extractSessionToken = (req: Request): string | null => {
  const authHeader = req.headers.authorization
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const bearerToken = authHeader.slice('Bearer '.length).trim()
    if (bearerToken.length > 0) {
      return bearerToken
    }
  }

  const cookies = req.cookies as Record<string, unknown> | undefined
  const cookieToken = cookies?.[sessionCookieName]
  if (typeof cookieToken === 'string' && cookieToken.trim().length > 0) {
    return cookieToken.trim()
  }

  return null
}

const mapRowToAuthUser = (row: SessionAuthRow): AuthUser => ({
  id: row.user_id,
  email: row.email,
  username: row.username,
  fullName: row.full_name,
  avatarUrl: row.avatar_url,
  role: row.role,
  isActive: row.is_active === 1,
  hasPassword: row.has_password === 1,
  googleLinked: row.google_linked === 1
})

const shouldTouchLastSeen = (lastSeenAt: Date | string): boolean => {
  const lastSeenMs = new Date(lastSeenAt).getTime()
  if (!Number.isFinite(lastSeenMs)) {
    return true
  }
  return Date.now() - lastSeenMs >= lastSeenThrottleMs
}

const resolveActiveSession = async (
  rawToken: string,
  pool: Pool
): Promise<{ authUser: AuthUser; sessionId: string } | null> => {
  const tokenHash = hashTokenSha256(rawToken)
  const [rows] = await pool.execute<SessionAuthRow[]>(
    `SELECT
       s.id AS session_id,
       s.last_seen_at AS session_last_seen_at,
       u.id AS user_id,
       u.email,
       u.username,
       u.full_name,
       u.avatar_url,
       u.role,
       u.is_active,
       (u.password_hash IS NOT NULL) AS has_password,
       (u.google_id IS NOT NULL) AS google_linked
     FROM user_sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?
       AND s.revoked_at IS NULL
       AND s.expires_at > UTC_TIMESTAMP(3)
       AND u.is_active = 1
     LIMIT 1`,
    [tokenHash]
  )

  const row = rows[0]
  if (!row) {
    return null
  }

  if (shouldTouchLastSeen(row.session_last_seen_at)) {
    void pool
      .execute(
        'UPDATE user_sessions SET last_seen_at = UTC_TIMESTAMP(3) WHERE id = ? AND last_seen_at <= DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 5 MINUTE)',
        [row.session_id]
      )
      .catch(() => undefined)
  }

  return {
    authUser: mapRowToAuthUser(row),
    sessionId: row.session_id
  }
}

export const createRequireAuth = (options?: AuthMiddlewareOptions): RequestHandler => {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const rawToken = extractSessionToken(req)
      if (!rawToken) {
        next(
          new AppError({
            statusCode: 401,
            code: 'UNAUTHORIZED',
            message: 'Debes iniciar sesión para acceder a este recurso.'
          })
        )
        return
      }

      const pool = options?.pool ?? getPool()
      const resolved = await resolveActiveSession(rawToken, pool)
      if (!resolved) {
        next(
          new AppError({
            statusCode: 401,
            code: 'INVALID_SESSION',
            message: 'Tu sesión no es válida o ha expirado. Inicia sesión nuevamente.'
          })
        )
        return
      }

      const authReq = req as AuthenticatedRequest
      authReq.authUser = resolved.authUser
      authReq.sessionId = resolved.sessionId
      authReq.sessionToken = rawToken
      next()
    } catch (err) {
      next(err)
    }
  }
}

export const createOptionalAuth = (options?: AuthMiddlewareOptions): RequestHandler => {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const rawToken = extractSessionToken(req)
      if (!rawToken) {
        next()
        return
      }

      const pool = options?.pool ?? getPool()
      const resolved = await resolveActiveSession(rawToken, pool)
      if (resolved) {
        const authReq = req as AuthenticatedRequest
        authReq.authUser = resolved.authUser
        authReq.sessionId = resolved.sessionId
        authReq.sessionToken = rawToken
      }
      next()
    } catch (err) {
      next(err)
    }
  }
}

export const requireAdmin: RequestHandler = (
  req: Request,
  _res: Response,
  next: NextFunction
): void => {
  const authReq = req as AuthenticatedRequest
  if (!authReq.authUser) {
    next(
      new AppError({
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Debes iniciar sesión para acceder a este recurso.'
      })
    )
    return
  }

  if (authReq.authUser.role !== 'admin') {
    next(
      new AppError({
        statusCode: 403,
        code: 'FORBIDDEN',
        message: 'No tienes permisos suficientes para realizar esta acción.'
      })
    )
    return
  }

  next()
}

export const requireAuth = createRequireAuth()

export const optionalAuth = createOptionalAuth()
