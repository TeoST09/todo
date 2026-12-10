import { Router, type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'
import { loadAppConfig } from '@/config/env'
import { createOptionalAuth, createRequireAuth } from '@/middleware/authMiddleware'
import {
  archiveAllCardsInList,
  archiveList,
  copyList,
  createBoardLabel,
  createList,
  deleteBoardLabel,
  deleteListPermanently,
  getBoardFull,
  getPublicBoardFullByShareToken,
  listBoardLabels,
  moveAllCardsInList,
  moveList,
  reorderLists,
  restoreList,
  sortListCards,
  unwatchList,
  updateBoardLabel,
  updateList,
  watchList
} from '@/services/listService'
import type { ApiSuccessResponse } from '@/types/api'
import type { BoardLabelItem } from '@/types/board'
import type {
  ArchiveAllCardsResult,
  ArchiveListResult,
  BoardFullResponse,
  CopyListResult,
  KanbanRouterOptions,
  ListSummaryItem,
  MoveAllCardsResult,
  SortListCardsResult
} from '@/types/kanban'
import { requireAuthenticatedUser } from '@/utils/accessControl'

const boardIdParamSchema = z.object({
  boardId: z.string().uuid('El identificador del tablero no es válido.')
})

const listIdParamSchema = z.object({
  listId: z.string().uuid('El identificador de la lista no es válido.')
})

const labelIdParamSchema = z.object({
  labelId: z.string().uuid('El identificador de la etiqueta no es válido.')
})

const shareTokenParamSchema = z.object({
  shareToken: z.string().trim().min(8, 'El enlace público no es válido.').max(120)
})

const premiumColorSchema = z.enum([
  'green',
  'yellow',
  'orange',
  'red',
  'purple',
  'blue',
  'turquoise',
  'olive',
  'pink',
  'gray'
])

const createListBodySchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'El título de la lista es obligatorio.')
    .max(180, 'El título de la lista no puede superar 180 caracteres.'),
  position: z.number().finite().min(0).optional(),
  wipLimit: z.number().int().min(1).max(10000).nullable().optional(),
  colorKey: premiumColorSchema.nullable().optional()
})

const updateListBodySchema = z
  .object({
    title: z.string().trim().min(1).max(180).optional(),
    wipLimit: z.number().int().min(1).max(10000).nullable().optional(),
    colorKey: premiumColorSchema.nullable().optional()
  })
  .strict()

const reorderListsBodySchema = z.object({
  listIds: z.array(z.string().uuid()).min(1).max(200).optional(),
  items: z
    .array(
      z.object({
        id: z.string().uuid(),
        position: z.number().finite().min(0)
      })
    )
    .min(1)
    .max(200)
    .optional()
})

const copyListBodySchema = z.object({
  title: z.string().trim().min(1).max(180).optional(),
  targetBoardId: z.string().uuid().optional(),
  position: z.number().finite().min(0).optional()
})

const moveListBodySchema = z.object({
  targetBoardId: z.string().uuid().optional(),
  position: z.number().finite().min(0).optional()
})

const sortListBodySchema = z.object({
  sortBy: z.enum(['created_at', 'title', 'due_date', 'votes', 'custom_field']),
  direction: z.enum(['asc', 'desc']).optional(),
  customFieldId: z.string().uuid().optional()
})

const moveAllCardsBodySchema = z.object({
  targetListId: z.string().uuid('El identificador de la lista de destino no es válido.')
})

const createLabelBodySchema = z.object({
  name: z.string().trim().max(80).optional(),
  colorKey: z.string().trim().min(1, 'El color de la etiqueta es obligatorio.').max(32)
})

const updateLabelBodySchema = z
  .object({
    name: z.string().trim().max(80).optional(),
    colorKey: z.string().trim().min(1).max(32).optional()
  })
  .strict()

export const createListRouter = (options?: KanbanRouterOptions): Router => {
  const router = Router()
  const config = options?.config ?? loadAppConfig()
  const deps = { config, pool: options?.pool }
  const requireAuth = createRequireAuth({ pool: options?.pool })
  const optionalAuth = createOptionalAuth({ pool: options?.pool })

  router.get(
    '/boards/public/:shareToken/full',
    optionalAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { shareToken } = shareTokenParamSchema.parse(req.params)
        const data = await getPublicBoardFullByShareToken(shareToken, deps)
        const payload: ApiSuccessResponse<BoardFullResponse> = { ok: true, data }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.get(
    '/boards/:boardId/full',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { boardId } = boardIdParamSchema.parse(req.params)
        const data = await getBoardFull(boardId, authUser, undefined, deps)
        const payload: ApiSuccessResponse<BoardFullResponse> = { ok: true, data }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post(
    '/boards/:boardId/lists',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { boardId } = boardIdParamSchema.parse(req.params)
        const input = createListBodySchema.parse(req.body)
        const list = await createList(boardId, authUser, input, deps)
        const payload: ApiSuccessResponse<{ list: ListSummaryItem }> = {
          ok: true,
          data: { list }
        }
        res.status(201).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.patch(
    '/boards/:boardId/lists/reorder',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { boardId } = boardIdParamSchema.parse(req.params)
        const input = reorderListsBodySchema.parse(req.body)
        const lists = await reorderLists(boardId, authUser, input, deps)
        const payload: ApiSuccessResponse<{ lists: ListSummaryItem[] }> = {
          ok: true,
          data: { lists }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.patch(
    '/lists/:listId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { listId } = listIdParamSchema.parse(req.params)
        const input = updateListBodySchema.parse(req.body)
        const list = await updateList(listId, authUser, input, deps)
        const payload: ApiSuccessResponse<{ list: ListSummaryItem }> = {
          ok: true,
          data: { list }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post(
    '/lists/:listId/copy',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { listId } = listIdParamSchema.parse(req.params)
        const input = copyListBodySchema.parse(req.body ?? {})
        const result = await copyList(listId, authUser, input, deps)
        const payload: ApiSuccessResponse<CopyListResult> = { ok: true, data: result }
        res.status(201).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post(
    '/lists/:listId/move',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { listId } = listIdParamSchema.parse(req.params)
        const input = moveListBodySchema.parse(req.body ?? {})
        const list = await moveList(listId, authUser, input, deps)
        const payload: ApiSuccessResponse<{ list: ListSummaryItem }> = {
          ok: true,
          data: { list }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post(
    '/lists/:listId/sort',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { listId } = listIdParamSchema.parse(req.params)
        const input = sortListBodySchema.parse(req.body)
        const result = await sortListCards(listId, authUser, input, deps)
        const payload: ApiSuccessResponse<SortListCardsResult> = { ok: true, data: result }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post(
    '/lists/:listId/cards/move-all',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { listId } = listIdParamSchema.parse(req.params)
        const input = moveAllCardsBodySchema.parse(req.body)
        const result = await moveAllCardsInList(listId, authUser, input, deps)
        const payload: ApiSuccessResponse<MoveAllCardsResult> = { ok: true, data: result }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post(
    '/lists/:listId/cards/archive-all',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { listId } = listIdParamSchema.parse(req.params)
        const result = await archiveAllCardsInList(listId, authUser, deps)
        const payload: ApiSuccessResponse<ArchiveAllCardsResult> = { ok: true, data: result }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post(
    '/lists/:listId/archive',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { listId } = listIdParamSchema.parse(req.params)
        const result = await archiveList(listId, authUser, deps)
        const payload: ApiSuccessResponse<ArchiveListResult> = { ok: true, data: result }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post(
    '/lists/:listId/restore',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { listId } = listIdParamSchema.parse(req.params)
        const list = await restoreList(listId, authUser, deps)
        const payload: ApiSuccessResponse<{ list: ListSummaryItem }> = {
          ok: true,
          data: { list }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.delete(
    '/lists/:listId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { listId } = listIdParamSchema.parse(req.params)
        const result = await deleteListPermanently(listId, authUser, deps)
        const payload: ApiSuccessResponse<{ listId: string; deleted: true }> = {
          ok: true,
          data: result
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post(
    '/lists/:listId/watch',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { listId } = listIdParamSchema.parse(req.params)
        const result = await watchList(listId, authUser, deps)
        const payload: ApiSuccessResponse<{ listId: string; isWatching: true }> = {
          ok: true,
          data: result
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.delete(
    '/lists/:listId/watch',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { listId } = listIdParamSchema.parse(req.params)
        const result = await unwatchList(listId, authUser, deps)
        const payload: ApiSuccessResponse<{ listId: string; isWatching: false }> = {
          ok: true,
          data: result
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.get(
    '/boards/:boardId/labels',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { boardId } = boardIdParamSchema.parse(req.params)
        const labels = await listBoardLabels(boardId, authUser, deps)
        const payload: ApiSuccessResponse<{ labels: BoardLabelItem[] }> = {
          ok: true,
          data: { labels }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post(
    '/boards/:boardId/labels',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { boardId } = boardIdParamSchema.parse(req.params)
        const input = createLabelBodySchema.parse(req.body)
        const label = await createBoardLabel(boardId, authUser, input, deps)
        const payload: ApiSuccessResponse<{ label: BoardLabelItem }> = {
          ok: true,
          data: { label }
        }
        res.status(201).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.patch(
    '/labels/:labelId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { labelId } = labelIdParamSchema.parse(req.params)
        const input = updateLabelBodySchema.parse(req.body)
        const label = await updateBoardLabel(labelId, authUser, input, deps)
        const payload: ApiSuccessResponse<{ label: BoardLabelItem }> = {
          ok: true,
          data: { label }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.delete(
    '/labels/:labelId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { labelId } = labelIdParamSchema.parse(req.params)
        const result = await deleteBoardLabel(labelId, authUser, deps)
        const payload: ApiSuccessResponse<{ labelId: string; deleted: true }> = {
          ok: true,
          data: result
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  return router
}
