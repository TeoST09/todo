import { Router, type NextFunction, type Request, type Response } from 'express'
import multer from 'multer'
import { z } from 'zod'
import { loadAppConfig } from '@/config/env'
import { createRequireAuth } from '@/middleware/authMiddleware'
import { clearSessionCookie } from '@/services/authService'
import {
  allowedAvatarMimeTypes,
  changeCurrentUserEmail,
  changeCurrentUserPassword,
  deleteCurrentUserAccount,
  exportUserPersonalData,
  getCurrentUserProfile,
  getNotificationPreferences,
  getUserPlanSummary,
  listUserSessions,
  maxAvatarSizeBytes,
  revokeOtherUserSessions,
  revokeUserSession,
  saveUserAvatar,
  updateCurrentUserProfile,
  updateNotificationPreferences
} from '@/services/profileService'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  AuthenticatedRequest,
  AvatarUploadResult,
  NotificationPreferenceItem,
  ProfileRouterOptions,
  RevokeSessionsResult,
  UserDataExport,
  UserPlanSummaryResponse,
  UserProfile,
  UserProfileWithPreferences,
  UserSessionSummary
} from '@/types/auth'
import { AppError } from '@/utils/appError'

const usernameRegex = /^[a-zA-Z0-9][a-zA-Z0-9_-]{2,29}$/
const eventTypeRegex = /^[a-z0-9_]{2,80}$/

const updateProfileBodySchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'El nombre completo debe tener al menos 2 caracteres.')
      .max(160)
      .optional(),
    username: z
      .string()
      .trim()
      .regex(
        usernameRegex,
        'El nombre de usuario debe tener entre 3 y 30 caracteres alfanuméricos o guiones.'
      )
      .optional(),
    bio: z
      .string()
      .trim()
      .max(1000, 'La biografía no puede superar los 1000 caracteres.')
      .nullable()
      .optional(),
    timezone: z.string().trim().min(1).max(80).optional(),
    language: z.enum(['es', 'en']).optional(),
    theme: z.enum(['light', 'dark', 'system']).optional(),
    cardDensity: z.enum(['comfortable', 'compact']).optional(),
    textSize: z.enum(['small', 'normal', 'large']).optional(),
    reduceMotion: z.boolean().optional(),
    keyboardShortcutsEnabled: z.boolean().optional(),
    onboardingCompleted: z.boolean().optional()
  })
  .strict()

const changePasswordBodySchema = z.object({
  currentPassword: z.string().min(1).max(128).optional(),
  newPassword: z
    .string()
    .min(8, 'La nueva contraseña debe tener al menos 8 caracteres.')
    .max(128, 'La nueva contraseña no puede superar los 128 caracteres.')
})

const changeEmailBodySchema = z.object({
  newEmail: z.string().trim().email('Ingresa un correo electrónico válido.').max(255),
  currentPassword: z.string().min(1).max(128).optional()
})

const sessionIdParamSchema = z.object({
  sessionId: z.string().uuid('El identificador de sesión no es válido.')
})

const notificationPreferenceItemSchema = z.object({
  eventType: z
    .string()
    .trim()
    .regex(eventTypeRegex, 'El tipo de evento de notificación no es válido.'),
  inAppEnabled: z.boolean(),
  desktopEnabled: z.boolean(),
  emailFrequency: z.enum(['instant', 'hourly', 'daily', 'never'])
})

const updateNotificationPreferencesBodySchema = z.object({
  preferences: z
    .array(notificationPreferenceItemSchema)
    .min(1, 'Debes enviar al menos una preferencia de notificación.')
    .max(30)
})

const deleteAccountBodySchema = z.object({
  confirmation: z.literal('DELETE', {
    error: 'Debes confirmar escribiendo DELETE para eliminar tu cuenta.'
  }),
  currentPassword: z.string().min(1).max(128).optional()
})

const avatarUploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: maxAvatarSizeBytes,
    files: 1
  },
  fileFilter: (_req, file, callback) => {
    if (allowedAvatarMimeTypes.includes(file.mimetype)) {
      callback(null, true)
      return
    }
    callback(
      new AppError({
        statusCode: 400,
        code: 'INVALID_AVATAR_TYPE',
        message: 'Formato no permitido. Usa únicamente imágenes JPG, PNG o WebP.'
      })
    )
  }
}).single('avatar')

const runAvatarUpload = (req: Request, res: Response, next: NextFunction): void => {
  avatarUploadMiddleware(req, res, err => {
    if (!err) {
      next()
      return
    }

    if (err instanceof AppError) {
      next(err)
      return
    }

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(
          new AppError({
            statusCode: 413,
            code: 'AVATAR_TOO_LARGE',
            message: 'La imagen supera el tamaño máximo permitido de 5 MB.'
          })
        )
        return
      }
      next(
        new AppError({
          statusCode: 400,
          code: 'AVATAR_UPLOAD_ERROR',
          message: 'No fue posible procesar el archivo de imagen enviado.'
        })
      )
      return
    }

    next(err)
  })
}

const requireAuthenticatedContext = (req: Request): { userId: string; sessionId: string } => {
  const authReq = req as AuthenticatedRequest
  if (!authReq.authUser || !authReq.sessionId) {
    throw new AppError({
      statusCode: 401,
      code: 'UNAUTHORIZED',
      message: 'Debes iniciar sesión para continuar.'
    })
  }
  return {
    userId: authReq.authUser.id,
    sessionId: authReq.sessionId
  }
}

export const createProfileRouter = (options?: ProfileRouterOptions): Router => {
  const router = Router()
  const resolvedConfig = options?.config ?? loadAppConfig()
  const authMiddleware = createRequireAuth({ pool: options?.pool })
  const serviceDeps = {
    pool: options?.pool,
    config: resolvedConfig
  }

  router.use(authMiddleware)

  router.get('/', async (req: Request, res: Response) => {
    const { userId } = requireAuthenticatedContext(req)
    const profile = await getCurrentUserProfile(userId, serviceDeps)

    const payload: ApiSuccessResponse<UserProfileWithPreferences> = {
      ok: true,
      data: profile
    }
    res.status(200).json(payload)
  })

  router.patch('/', async (req: Request, res: Response) => {
    const { userId } = requireAuthenticatedContext(req)
    const body = updateProfileBodySchema.parse(req.body)
    const updatedProfile = await updateCurrentUserProfile(userId, body, serviceDeps)

    const payload: ApiSuccessResponse<UserProfile> = {
      ok: true,
      data: updatedProfile
    }
    res.status(200).json(payload)
  })

  router.post('/avatar', runAvatarUpload, async (req: Request, res: Response) => {
    const { userId } = requireAuthenticatedContext(req)
    if (!req.file) {
      throw new AppError({
        statusCode: 400,
        code: 'AVATAR_FILE_REQUIRED',
        message: 'Debes adjuntar una imagen en el campo avatar.'
      })
    }

    const result = await saveUserAvatar(userId, req.file.buffer, req.file.mimetype, serviceDeps)
    const payload: ApiSuccessResponse<AvatarUploadResult> = {
      ok: true,
      data: result
    }
    res.status(200).json(payload)
  })

  router.put('/password', async (req: Request, res: Response) => {
    const { userId, sessionId } = requireAuthenticatedContext(req)
    const body = changePasswordBodySchema.parse(req.body)
    await changeCurrentUserPassword(userId, sessionId, body, serviceDeps)

    const payload: ApiSuccessResponse<{ message: string }> = {
      ok: true,
      data: {
        message: 'Contraseña actualizada correctamente. Se cerraron tus otras sesiones activas.'
      }
    }
    res.status(200).json(payload)
  })

  router.put('/email', async (req: Request, res: Response) => {
    const { userId } = requireAuthenticatedContext(req)
    const body = changeEmailBodySchema.parse(req.body)
    const updatedProfile = await changeCurrentUserEmail(userId, body, serviceDeps)

    const payload: ApiSuccessResponse<UserProfile> = {
      ok: true,
      data: updatedProfile
    }
    res.status(200).json(payload)
  })

  router.get('/sessions', async (req: Request, res: Response) => {
    const { userId, sessionId } = requireAuthenticatedContext(req)
    const sessions = await listUserSessions(userId, sessionId, serviceDeps)

    const payload: ApiSuccessResponse<UserSessionSummary[]> = {
      ok: true,
      data: sessions
    }
    res.status(200).json(payload)
  })

  router.delete('/sessions/:sessionId', async (req: Request, res: Response) => {
    const { userId } = requireAuthenticatedContext(req)
    const params = sessionIdParamSchema.parse(req.params)
    await revokeUserSession(userId, params.sessionId, serviceDeps)

    const payload: ApiSuccessResponse<{ revoked: boolean }> = {
      ok: true,
      data: { revoked: true }
    }
    res.status(200).json(payload)
  })

  router.delete('/sessions', async (req: Request, res: Response) => {
    const { userId, sessionId } = requireAuthenticatedContext(req)
    const result = await revokeOtherUserSessions(userId, sessionId, serviceDeps)

    const payload: ApiSuccessResponse<RevokeSessionsResult> = {
      ok: true,
      data: result
    }
    res.status(200).json(payload)
  })

  router.get('/notifications/preferences', async (req: Request, res: Response) => {
    const { userId } = requireAuthenticatedContext(req)
    const preferences = await getNotificationPreferences(userId, serviceDeps)

    const payload: ApiSuccessResponse<NotificationPreferenceItem[]> = {
      ok: true,
      data: preferences
    }
    res.status(200).json(payload)
  })

  router.put('/notifications/preferences', async (req: Request, res: Response) => {
    const { userId } = requireAuthenticatedContext(req)
    const body = updateNotificationPreferencesBodySchema.parse(req.body)
    const updated = await updateNotificationPreferences(userId, body.preferences, serviceDeps)

    const payload: ApiSuccessResponse<NotificationPreferenceItem[]> = {
      ok: true,
      data: updated
    }
    res.status(200).json(payload)
  })

  router.get('/export', async (req: Request, res: Response) => {
    const { userId, sessionId } = requireAuthenticatedContext(req)
    const exported = await exportUserPersonalData(userId, sessionId, serviceDeps)

    const payload: ApiSuccessResponse<UserDataExport> = {
      ok: true,
      data: exported
    }
    res.status(200).json(payload)
  })

  router.delete('/', async (req: Request, res: Response) => {
    const { userId } = requireAuthenticatedContext(req)
    const body = deleteAccountBodySchema.parse(req.body)
    await deleteCurrentUserAccount(userId, body, serviceDeps)
    clearSessionCookie(res, resolvedConfig)

    const payload: ApiSuccessResponse<{ deleted: boolean }> = {
      ok: true,
      data: { deleted: true }
    }
    res.status(200).json(payload)
  })

  router.get('/plan', async (req: Request, res: Response) => {
    const { userId } = requireAuthenticatedContext(req)
    const planSummary = await getUserPlanSummary(userId, serviceDeps)

    const payload: ApiSuccessResponse<UserPlanSummaryResponse> = {
      ok: true,
      data: planSummary
    }
    res.status(200).json(payload)
  })

  return router
}
