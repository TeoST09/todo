import { Router, type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'
import { loadAppConfig } from '@/config/env'
import { createRequireAuth } from '@/middleware/authMiddleware'
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  sendNotificationDigest
} from '@/services/notificationService'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  ListNotificationsResponse,
  MarkAllNotificationsReadResult,
  MarkNotificationReadResult,
  NotificationDigestResult,
  Scope10RouterOptions
} from '@/types/realtimeAndAdmin'
import { requireAuthenticatedUser } from '@/utils/accessControl'

const booleanQueryParamSchema = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .transform(value => value === true || value === 'true' || value === '1')

const listNotificationsQuerySchema = z.object({
  unreadOnly: booleanQueryParamSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).max(5000).optional()
})

const notificationIdParamSchema = z.object({
  notificationId: z.string().uuid('El identificador de la notificación no es válido.')
})

export const createNotificationRouter = (options?: Scope10RouterOptions): Router => {
  const router = Router()
  const config = options?.config ?? loadAppConfig()
  const deps = { config, pool: options?.pool }
  const requireAuth = createRequireAuth({ pool: options?.pool })

  router.get('/', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = requireAuthenticatedUser(req)
      const query = listNotificationsQuerySchema.parse(req.query)
      const data = await listNotifications(user, query, deps)
      const payload: ApiSuccessResponse<ListNotificationsResponse> = { ok: true, data }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.post('/read-all', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = requireAuthenticatedUser(req)
      const data = await markAllNotificationsRead(user, deps)
      const payload: ApiSuccessResponse<MarkAllNotificationsReadResult> = { ok: true, data }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.post(
    '/digest/send',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user = requireAuthenticatedUser(req)
        const data = await sendNotificationDigest(user, deps)
        const payload: ApiSuccessResponse<NotificationDigestResult> = { ok: true, data }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.patch(
    '/:notificationId/read',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user = requireAuthenticatedUser(req)
        const { notificationId } = notificationIdParamSchema.parse(req.params)
        const data = await markNotificationRead(notificationId, user, deps)
        const payload: ApiSuccessResponse<MarkNotificationReadResult> = { ok: true, data }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  return router
}
