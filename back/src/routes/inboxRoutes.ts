import { Router, type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'
import { loadAppConfig } from '@/config/env'
import { createRequireAuth } from '@/middleware/authMiddleware'
import {
  createInboxItem,
  deleteInboxItem,
  listInboxItems,
  moveInboxItemToBoard,
  updateInboxItem
} from '@/services/inboxService'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  DeleteInboxItemResult,
  InboxItemSummary,
  InboxListResponse,
  MoveInboxToBoardResult,
  Scope10RouterOptions
} from '@/types/realtimeAndAdmin'
import { requireAuthenticatedUser } from '@/utils/accessControl'

const itemIdParamSchema = z.object({
  itemId: z.string().uuid('El identificador del elemento de Inbox no es válido.')
})

const createInboxItemBodySchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'El título del elemento es obligatorio.')
      .max(255, 'El título no puede superar 255 caracteres.'),
    description: z.string().max(50000).nullable().optional(),
    dueDate: z.string().datetime().nullable().optional()
  })
  .strict()

const updateInboxItemBodySchema = z
  .object({
    title: z.string().trim().min(1).max(255).optional(),
    description: z.string().max(50000).nullable().optional(),
    dueDate: z.string().datetime().nullable().optional(),
    isDone: z.boolean().optional(),
    position: z.number().finite().min(0).optional()
  })
  .strict()

const moveInboxToBoardBodySchema = z
  .object({
    targetListId: z.string().uuid('El identificador de la lista de destino no es válido.'),
    position: z.number().finite().min(0).optional()
  })
  .strict()

export const createInboxRouter = (options?: Scope10RouterOptions): Router => {
  const router = Router()
  const config = options?.config ?? loadAppConfig()
  const deps = { config, pool: options?.pool }
  const requireAuth = createRequireAuth({ pool: options?.pool })

  router.get('/', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = requireAuthenticatedUser(req)
      const data = await listInboxItems(user, deps)
      const payload: ApiSuccessResponse<InboxListResponse> = { ok: true, data }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.post('/', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = requireAuthenticatedUser(req)
      const body = createInboxItemBodySchema.parse(req.body)
      const data = await createInboxItem(user, body, deps)
      const payload: ApiSuccessResponse<InboxItemSummary> = { ok: true, data }
      res.status(201).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.patch('/:itemId', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = requireAuthenticatedUser(req)
      const { itemId } = itemIdParamSchema.parse(req.params)
      const body = updateInboxItemBodySchema.parse(req.body)
      const data = await updateInboxItem(itemId, user, body, deps)
      const payload: ApiSuccessResponse<InboxItemSummary> = { ok: true, data }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.delete(
    '/:itemId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user = requireAuthenticatedUser(req)
        const { itemId } = itemIdParamSchema.parse(req.params)
        const data = await deleteInboxItem(itemId, user, deps)
        const payload: ApiSuccessResponse<DeleteInboxItemResult> = { ok: true, data }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post(
    '/:itemId/move-to-board',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user = requireAuthenticatedUser(req)
        const { itemId } = itemIdParamSchema.parse(req.params)
        const body = moveInboxToBoardBodySchema.parse(req.body)
        const data = await moveInboxItemToBoard(itemId, user, body, deps)
        const payload: ApiSuccessResponse<MoveInboxToBoardResult> = { ok: true, data }
        res.status(201).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  return router
}
