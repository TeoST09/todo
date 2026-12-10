import { Router, type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'
import { loadAppConfig } from '@/config/env'
import { createRequireAuth } from '@/middleware/authMiddleware'
import {
  createSavedSearch,
  deleteSavedSearch,
  listMyCards,
  listSavedSearches,
  searchGlobal
} from '@/services/searchService'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  DeleteSavedSearchResult,
  GlobalSearchResponse,
  MyCardsResponse,
  SavedSearchItem,
  SearchRouterOptions
} from '@/types/searchAndViews'
import { requireAuthenticatedUser } from '@/utils/accessControl'

const dueFilterSchema = z.enum(['overdue', 'today', 'week', 'none'])

const booleanQueryParamSchema = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .transform(value => value === true || value === 'true' || value === '1')

const searchQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  workspaceId: z.string().uuid().optional(),
  boardId: z.string().uuid().optional(),
  labelName: z.string().trim().max(80).optional(),
  memberId: z.string().uuid().optional(),
  dueFilter: dueFilterSchema.optional(),
  onlyMine: booleanQueryParamSchema.optional(),
  includeClosed: booleanQueryParamSchema.optional(),
  limit: z.coerce.number().int().min(1).max(50).optional()
})

const myCardsQuerySchema = z.object({
  workspaceId: z.string().uuid().optional(),
  dueFilter: dueFilterSchema.optional(),
  onlyIncomplete: booleanQueryParamSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).max(10000).optional()
})

const savedSearchIdParamSchema = z.object({
  searchId: z.string().uuid('El identificador de la búsqueda guardada no es válido.')
})

const createSavedSearchBodySchema = z
  .object({
    name: z.string().trim().min(1, 'El nombre de la búsqueda es obligatorio.').max(120),
    query: z
      .object({
        q: z.string().trim().max(200).optional(),
        workspaceId: z.string().uuid().optional(),
        boardId: z.string().uuid().optional(),
        labelName: z.string().trim().max(80).optional(),
        memberId: z.string().uuid().optional(),
        dueFilter: dueFilterSchema.optional(),
        onlyMine: z.boolean().optional(),
        includeClosed: z.boolean().optional()
      })
      .strict()
  })
  .strict()

export const createSearchRouter = (options?: SearchRouterOptions): Router => {
  const router = Router()
  const config = options?.config ?? loadAppConfig()
  const deps = { config, pool: options?.pool }
  const requireAuth = createRequireAuth({ pool: options?.pool })

  router.get('/search', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = requireAuthenticatedUser(req)
      const query = searchQuerySchema.parse(req.query)
      const data = await searchGlobal(user, query, deps)
      const payload: ApiSuccessResponse<GlobalSearchResponse> = { ok: true, data }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.get('/me/cards', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = requireAuthenticatedUser(req)
      const query = myCardsQuerySchema.parse(req.query)
      const data = await listMyCards(user, query, deps)
      const payload: ApiSuccessResponse<MyCardsResponse> = { ok: true, data }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.get(
    '/me/saved-searches',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user = requireAuthenticatedUser(req)
        const data = await listSavedSearches(user, deps)
        const payload: ApiSuccessResponse<SavedSearchItem[]> = { ok: true, data }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post(
    '/me/saved-searches',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user = requireAuthenticatedUser(req)
        const body = createSavedSearchBodySchema.parse(req.body)
        const data = await createSavedSearch(user, body, deps)
        const payload: ApiSuccessResponse<SavedSearchItem> = { ok: true, data }
        res.status(201).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.delete(
    '/me/saved-searches/:searchId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user = requireAuthenticatedUser(req)
        const { searchId } = savedSearchIdParamSchema.parse(req.params)
        const data = await deleteSavedSearch(searchId, user, deps)
        const payload: ApiSuccessResponse<DeleteSavedSearchResult> = { ok: true, data }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  return router
}
