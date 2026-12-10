import { Router, type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'
import { loadAppConfig } from '@/config/env'
import { createRequireAuth } from '@/middleware/authMiddleware'
import { getBoardPremiumView, getWorkspacePremiumView } from '@/services/viewsService'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  BoardViewResponse,
  ViewsRouterOptions,
  WorkspaceViewResponse
} from '@/types/searchAndViews'
import { requireAuthenticatedUser } from '@/utils/accessControl'

const boardViewParamsSchema = z.object({
  boardId: z.string().uuid('El identificador del tablero no es válido.'),
  viewType: z.enum(['timeline', 'calendar', 'table', 'dashboard', 'map'])
})

const workspaceViewParamsSchema = z.object({
  workspaceId: z.string().uuid('El identificador del espacio de trabajo no es válido.'),
  viewType: z.enum(['table', 'calendar'])
})

const dateRangeQuerySchema = z.object({
  from: z.string().trim().min(4).max(40).optional(),
  to: z.string().trim().min(4).max(40).optional()
})

export const createViewsRouter = (options?: ViewsRouterOptions): Router => {
  const router = Router()
  const config = options?.config ?? loadAppConfig()
  const deps = { config, pool: options?.pool }
  const requireAuth = createRequireAuth({ pool: options?.pool })

  router.get(
    '/boards/:boardId/views/:viewType',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user = requireAuthenticatedUser(req)
        const { boardId, viewType } = boardViewParamsSchema.parse(req.params)
        const range = dateRangeQuerySchema.parse(req.query)
        const data = await getBoardPremiumView(boardId, viewType, user, range, deps)
        const payload: ApiSuccessResponse<BoardViewResponse> = { ok: true, data }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.get(
    '/workspaces/:workspaceId/views/:viewType',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user = requireAuthenticatedUser(req)
        const { workspaceId, viewType } = workspaceViewParamsSchema.parse(req.params)
        const range = dateRangeQuerySchema.parse(req.query)
        const data = await getWorkspacePremiumView(workspaceId, viewType, user, range, deps)
        const payload: ApiSuccessResponse<WorkspaceViewResponse> = { ok: true, data }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  return router
}
