import { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import { loadAppConfig } from '@/config/env'
import { createRequireAuth } from '@/middleware/authMiddleware'
import {
  clearSessionCookie,
  getAuthProviders,
  loginUser,
  loginWithGoogle,
  logoutSession,
  registerUser,
  requestPasswordReset,
  resetPasswordWithToken,
  setSessionCookie
} from '@/services/authService'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  AuthenticatedRequest,
  AuthProvidersResponse,
  AuthRouterOptions,
  AuthSessionResult,
  SessionRequestMeta
} from '@/types/auth'
import { AppError } from '@/utils/appError'

const usernameRegex = /^[a-zA-Z0-9][a-zA-Z0-9_-]{2,29}$/

const registerBodySchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'El nombre completo debe tener al menos 2 caracteres.')
    .max(160, 'El nombre completo no puede superar los 160 caracteres.'),
  username: z
    .string()
    .trim()
    .regex(
      usernameRegex,
      'El nombre de usuario debe tener entre 3 y 30 caracteres alfanuméricos o guiones.'
    ),
  email: z.string().trim().email('Ingresa un correo electrónico válido.').max(255),
  password: z
    .string()
    .min(8, 'La contraseña debe tener al menos 8 caracteres.')
    .max(128, 'La contraseña no puede superar los 128 caracteres.'),
  language: z.enum(['es', 'en']).optional(),
  timezone: z.string().trim().min(1).max(80).optional()
})

const loginBodySchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, 'Ingresa tu correo electrónico o nombre de usuario.')
    .max(255),
  password: z.string().min(1, 'Ingresa tu contraseña.').max(128)
})

const googleAuthBodySchema = z.object({
  idToken: z.string().trim().min(20, 'El token de Google es obligatorio.')
})

const forgotPasswordBodySchema = z.object({
  email: z.string().trim().email('Ingresa un correo electrónico válido.').max(255)
})

const resetPasswordBodySchema = z.object({
  token: z.string().trim().min(16, 'El token de restablecimiento es inválido.').max(255),
  newPassword: z
    .string()
    .min(8, 'La nueva contraseña debe tener al menos 8 caracteres.')
    .max(128, 'La nueva contraseña no puede superar los 128 caracteres.')
})

const extractRequestMeta = (req: Request): SessionRequestMeta => {
  const userAgentHeader = req.headers['user-agent']
  return {
    userAgent: typeof userAgentHeader === 'string' ? userAgentHeader : null,
    ipAddress: req.ip || req.socket?.remoteAddress || null
  }
}

export const createAuthRouter = (options?: AuthRouterOptions): Router => {
  const router = Router()
  const resolvedConfig = options?.config ?? loadAppConfig()
  const authMiddleware = createRequireAuth({ pool: options?.pool })

  router.get('/providers', (_req: Request, res: Response) => {
    const payload: ApiSuccessResponse<AuthProvidersResponse> = {
      ok: true,
      data: getAuthProviders(resolvedConfig)
    }
    res.status(200).json(payload)
  })

  router.post('/register', async (req: Request, res: Response) => {
    const body = registerBodySchema.parse(req.body)
    const result = await registerUser(body, extractRequestMeta(req), {
      pool: options?.pool,
      config: resolvedConfig
    })

    setSessionCookie(res, result.accessToken, result.expiresAt, resolvedConfig)

    const payload: ApiSuccessResponse<AuthSessionResult> = {
      ok: true,
      data: result
    }
    res.status(201).json(payload)
  })

  router.post('/login', async (req: Request, res: Response) => {
    const body = loginBodySchema.parse(req.body)
    const result = await loginUser(body, extractRequestMeta(req), {
      pool: options?.pool,
      config: resolvedConfig
    })

    setSessionCookie(res, result.accessToken, result.expiresAt, resolvedConfig)

    const payload: ApiSuccessResponse<AuthSessionResult> = {
      ok: true,
      data: result
    }
    res.status(200).json(payload)
  })

  router.post('/google', async (req: Request, res: Response) => {
    const body = googleAuthBodySchema.parse(req.body)
    const result = await loginWithGoogle(body, extractRequestMeta(req), {
      pool: options?.pool,
      config: resolvedConfig
    })

    setSessionCookie(res, result.accessToken, result.expiresAt, resolvedConfig)

    const payload: ApiSuccessResponse<AuthSessionResult> = {
      ok: true,
      data: result
    }
    res.status(200).json(payload)
  })

  router.post('/logout', authMiddleware, async (req: Request, res: Response) => {
    const authReq = req as AuthenticatedRequest
    if (!authReq.authUser || !authReq.sessionId) {
      throw new AppError({
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Debes iniciar sesión para cerrar la sesión actual.'
      })
    }

    await logoutSession(authReq.sessionId, authReq.authUser.id, {
      pool: options?.pool,
      config: resolvedConfig
    })

    clearSessionCookie(res, resolvedConfig)

    const payload: ApiSuccessResponse<{ loggedOut: boolean }> = {
      ok: true,
      data: { loggedOut: true }
    }
    res.status(200).json(payload)
  })

  router.post('/forgot-password', async (req: Request, res: Response) => {
    const body = forgotPasswordBodySchema.parse(req.body)
    await requestPasswordReset(body, {
      pool: options?.pool,
      config: resolvedConfig
    })

    const payload: ApiSuccessResponse<{ message: string }> = {
      ok: true,
      data: {
        message:
          'Si el correo electrónico corresponde a una cuenta activa, recibirás instrucciones para restablecer tu contraseña.'
      }
    }
    res.status(200).json(payload)
  })

  router.post('/reset-password', async (req: Request, res: Response) => {
    const body = resetPasswordBodySchema.parse(req.body)
    await resetPasswordWithToken(body, {
      pool: options?.pool,
      config: resolvedConfig
    })

    const payload: ApiSuccessResponse<{ message: string }> = {
      ok: true,
      data: {
        message:
          'Tu contraseña se restableció correctamente. Inicia sesión con tus nuevas credenciales.'
      }
    }
    res.status(200).json(payload)
  })

  return router
}
