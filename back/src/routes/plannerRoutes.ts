import { Router, type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'
import { loadAppConfig } from '@/config/env'
import { createRequireAuth } from '@/middleware/authMiddleware'
import {
  createPlannerBlock,
  deletePlannerBlock,
  getPlannerOverview,
  linkPlannerBlockItem,
  unlinkPlannerBlockItem,
  updatePlannerBlock
} from '@/services/plannerService'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  DeletePlannerBlockResult,
  PlannerBoardFiltersMap,
  PlannerFocusBlockItem,
  PlannerOverviewResponse,
  Scope10RouterOptions,
  UnlinkPlannerBlockResult
} from '@/types/realtimeAndAdmin'
import { requireAuthenticatedUser } from '@/utils/accessControl'
import { AppError } from '@/utils/appError'

const blockIdParamSchema = z.object({
  blockId: z.string().uuid('El identificador del bloque de enfoque no es válido.')
})

const boardFiltersSchema = z.record(z.string().uuid(), z.enum(['all', 'assigned', 'none']))

const plannerOverviewQuerySchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  boardFilters: z.string().max(10000).optional()
})

const parseBoardFiltersParam = (raw: string | undefined): PlannerBoardFiltersMap | undefined => {
  if (!raw || raw.trim().length === 0) {
    return undefined
  }
  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(raw)
  } catch {
    throw new AppError({
      statusCode: 400,
      code: 'INVALID_BOARD_FILTERS',
      message: 'El parámetro boardFilters debe ser un JSON válido.'
    })
  }
  return boardFiltersSchema.parse(parsedJson)
}

const createPlannerBlockBodySchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'El título del bloque es obligatorio.')
      .max(180, 'El título del bloque no puede superar 180 caracteres.'),
    startAt: z.string().datetime('La fecha de inicio no es válida.'),
    endAt: z.string().datetime('La fecha de fin no es válida.'),
    notes: z.string().max(20000).nullable().optional(),
    cardIds: z.array(z.string().uuid()).max(50).optional(),
    inboxItemIds: z.array(z.string().uuid()).max(50).optional()
  })
  .strict()

const updatePlannerBlockBodySchema = z
  .object({
    title: z.string().trim().min(1).max(180).optional(),
    startAt: z.string().datetime().optional(),
    endAt: z.string().datetime().optional(),
    notes: z.string().max(20000).nullable().optional()
  })
  .strict()

const linkPlannerBlockBodySchema = z
  .object({
    cardId: z.string().uuid().optional(),
    inboxItemId: z.string().uuid().optional()
  })
  .strict()
  .refine(data => Boolean(data.cardId) !== Boolean(data.inboxItemId), {
    message: 'Debes enviar exactamente cardId o inboxItemId.'
  })

const unlinkPlannerBlockSchema = z
  .object({
    linkId: z.string().uuid().optional(),
    cardId: z.string().uuid().optional(),
    inboxItemId: z.string().uuid().optional()
  })
  .strict()
  .refine(data => Boolean(data.linkId || data.cardId || data.inboxItemId), {
    message: 'Debes indicar linkId, cardId o inboxItemId para desvincular.'
  })

export const createPlannerRouter = (options?: Scope10RouterOptions): Router => {
  const router = Router()
  const config = options?.config ?? loadAppConfig()
  const deps = { config, pool: options?.pool }
  const requireAuth = createRequireAuth({ pool: options?.pool })

  router.get('/', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = requireAuthenticatedUser(req)
      const parsedQuery = plannerOverviewQuerySchema.parse(req.query)
      const boardFilters = parseBoardFiltersParam(parsedQuery.boardFilters)
      const data = await getPlannerOverview(
        user,
        {
          from: parsedQuery.from,
          to: parsedQuery.to,
          boardFilters
        },
        deps
      )
      const payload: ApiSuccessResponse<PlannerOverviewResponse> = { ok: true, data }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.post('/blocks', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = requireAuthenticatedUser(req)
      const body = createPlannerBlockBodySchema.parse(req.body)
      const data = await createPlannerBlock(user, body, deps)
      const payload: ApiSuccessResponse<PlannerFocusBlockItem> = { ok: true, data }
      res.status(201).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.patch(
    '/blocks/:blockId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user = requireAuthenticatedUser(req)
        const { blockId } = blockIdParamSchema.parse(req.params)
        const body = updatePlannerBlockBodySchema.parse(req.body)
        const data = await updatePlannerBlock(blockId, user, body, deps)
        const payload: ApiSuccessResponse<PlannerFocusBlockItem> = { ok: true, data }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.delete(
    '/blocks/:blockId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user = requireAuthenticatedUser(req)
        const { blockId } = blockIdParamSchema.parse(req.params)
        const data = await deletePlannerBlock(blockId, user, deps)
        const payload: ApiSuccessResponse<DeletePlannerBlockResult> = { ok: true, data }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post(
    '/blocks/:blockId/links',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user = requireAuthenticatedUser(req)
        const { blockId } = blockIdParamSchema.parse(req.params)
        const body = linkPlannerBlockBodySchema.parse(req.body)
        const data = await linkPlannerBlockItem(blockId, user, body, deps)
        const payload: ApiSuccessResponse<PlannerFocusBlockItem> = { ok: true, data }
        res.status(201).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.delete(
    '/blocks/:blockId/links',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user = requireAuthenticatedUser(req)
        const { blockId } = blockIdParamSchema.parse(req.params)
        const mergedInput = {
          ...(typeof req.query === 'object' && req.query !== null ? req.query : {}),
          ...(typeof req.body === 'object' && req.body !== null ? req.body : {})
        }
        const body = unlinkPlannerBlockSchema.parse(mergedInput)
        const data = await unlinkPlannerBlockItem(blockId, user, body, deps)
        const payload: ApiSuccessResponse<UnlinkPlannerBlockResult> = { ok: true, data }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  return router
}
