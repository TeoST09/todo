import { Router, type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'
import { loadAppConfig } from '@/config/env'
import { createRequireAuth } from '@/middleware/authMiddleware'
import {
  archiveCard,
  assignLabelToCard,
  assignMemberToCard,
  convertCardToTemplate,
  copyCard,
  createCard,
  createCardMirror,
  deleteCardMirror,
  deleteCardPermanently,
  getCardDetail,
  moveCard,
  muteCard,
  removeLabelFromCard,
  removeMemberFromCard,
  restoreCard,
  revertCardFromTemplate,
  unmuteCard,
  unvoteCard,
  unwatchCard,
  updateCard,
  voteCard,
  watchCard
} from '@/services/cardService'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  ArchiveCardResult,
  CardDetailResponse,
  CardMemberSummary,
  CardMirrorItem,
  CardSummaryItem,
  CopyCardResult,
  KanbanRouterOptions,
  MoveCardResult
} from '@/types/kanban'
import { requireAuthenticatedUser } from '@/utils/accessControl'

const listIdParamSchema = z.object({
  listId: z.string().uuid('El identificador de la lista no es válido.')
})

const cardIdParamSchema = z.object({
  cardId: z.string().uuid('El identificador de la tarjeta no es válido.')
})

const mirrorIdParamSchema = z.object({
  mirrorId: z.string().uuid('El identificador de la tarjeta espejo no es válido.')
})

const cardLabelParamSchema = z.object({
  cardId: z.string().uuid('El identificador de la tarjeta no es válido.'),
  labelId: z.string().uuid('El identificador de la etiqueta no es válido.')
})

const cardMemberParamSchema = z.object({
  cardId: z.string().uuid('El identificador de la tarjeta no es válido.'),
  memberUserId: z.string().uuid('El identificador del miembro no es válido.')
})

const createCardBodySchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'El título de la tarjeta es obligatorio.')
    .max(255, 'El título de la tarjeta no puede superar 255 caracteres.'),
  description: z.string().max(100000).nullable().optional(),
  position: z.number().finite().min(0).optional(),
  cardType: z.enum(['standard', 'link', 'template']).optional(),
  linkUrl: z.string().trim().max(1000).nullable().optional(),
  isSeparator: z.boolean().optional(),
  startDate: z.string().datetime().nullable().optional(),
  dueDate: z.string().datetime().nullable().optional(),
  dueReminderMinutes: z.number().int().min(0).max(43200).nullable().optional(),
  coverType: z.enum(['none', 'color', 'attachment']).optional(),
  coverValue: z.string().trim().max(500).nullable().optional(),
  coverSize: z.enum(['header', 'full']).optional(),
  locationName: z.string().trim().max(255).nullable().optional(),
  locationLat: z.number().min(-90).max(90).nullable().optional(),
  locationLng: z.number().min(-180).max(180).nullable().optional()
})

const updateCardBodySchema = z
  .object({
    title: z.string().trim().min(1).max(255).optional(),
    description: z.string().max(100000).nullable().optional(),
    cardType: z.enum(['standard', 'link', 'template']).optional(),
    linkUrl: z.string().trim().max(1000).nullable().optional(),
    isSeparator: z.boolean().optional(),
    isDone: z.boolean().optional(),
    startDate: z.string().datetime().nullable().optional(),
    dueDate: z.string().datetime().nullable().optional(),
    dueReminderMinutes: z.number().int().min(0).max(43200).nullable().optional(),
    coverType: z.enum(['none', 'color', 'attachment']).optional(),
    coverValue: z.string().trim().max(500).nullable().optional(),
    coverSize: z.enum(['header', 'full']).optional(),
    locationName: z.string().trim().max(255).nullable().optional(),
    locationLat: z.number().min(-90).max(90).nullable().optional(),
    locationLng: z.number().min(-180).max(180).nullable().optional(),
    expectedVersion: z.number().int().min(1).optional()
  })
  .strict()

const moveCardBodySchema = z.object({
  targetListId: z.string().uuid('El identificador de la lista de destino no es válido.'),
  targetBoardId: z.string().uuid().optional(),
  position: z.number().finite().min(0).optional()
})

const copyCardBodySchema = z.object({
  targetListId: z.string().uuid().optional(),
  newTitle: z.string().trim().min(1).max(255).optional(),
  position: z.number().finite().min(0).optional(),
  copyChecklists: z.boolean().optional(),
  copyMembers: z.boolean().optional(),
  copyAttachments: z.boolean().optional(),
  copyLabels: z.boolean().optional(),
  copyStickers: z.boolean().optional(),
  copyCustomFields: z.boolean().optional()
})

const createMirrorBodySchema = z.object({
  targetBoardId: z.string().uuid().optional(),
  targetListId: z.string().uuid('El identificador de la lista de destino no es válido.'),
  position: z.number().finite().min(0).optional()
})

export const createCardRouter = (options?: KanbanRouterOptions): Router => {
  const router = Router()
  const config = options?.config ?? loadAppConfig()
  const deps = { config, pool: options?.pool }
  const requireAuth = createRequireAuth({ pool: options?.pool })

  router.post(
    '/lists/:listId/cards',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { listId } = listIdParamSchema.parse(req.params)
        const input = createCardBodySchema.parse(req.body)
        const card = await createCard(listId, authUser, input, deps)
        const payload: ApiSuccessResponse<{ card: CardSummaryItem }> = {
          ok: true,
          data: { card }
        }
        res.status(201).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.get(
    '/cards/:cardId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId } = cardIdParamSchema.parse(req.params)
        const card = await getCardDetail(cardId, authUser, deps)
        const payload: ApiSuccessResponse<{ card: CardDetailResponse }> = {
          ok: true,
          data: { card }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.patch(
    '/cards/:cardId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId } = cardIdParamSchema.parse(req.params)
        const input = updateCardBodySchema.parse(req.body)
        const card = await updateCard(cardId, authUser, input, deps)
        const payload: ApiSuccessResponse<{ card: CardSummaryItem }> = {
          ok: true,
          data: { card }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post(
    '/cards/:cardId/move',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId } = cardIdParamSchema.parse(req.params)
        const input = moveCardBodySchema.parse(req.body)
        const result = await moveCard(cardId, authUser, input, deps)
        const payload: ApiSuccessResponse<MoveCardResult> = { ok: true, data: result }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post(
    '/cards/:cardId/copy',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId } = cardIdParamSchema.parse(req.params)
        const input = copyCardBodySchema.parse(req.body ?? {})
        const result = await copyCard(cardId, authUser, input, deps)
        const payload: ApiSuccessResponse<CopyCardResult> = { ok: true, data: result }
        res.status(201).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post(
    '/cards/:cardId/template',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId } = cardIdParamSchema.parse(req.params)
        const card = await convertCardToTemplate(cardId, authUser, deps)
        const payload: ApiSuccessResponse<{ card: CardSummaryItem }> = {
          ok: true,
          data: { card }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.delete(
    '/cards/:cardId/template',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId } = cardIdParamSchema.parse(req.params)
        const card = await revertCardFromTemplate(cardId, authUser, deps)
        const payload: ApiSuccessResponse<{ card: CardSummaryItem }> = {
          ok: true,
          data: { card }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post(
    '/cards/:cardId/mirror',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId } = cardIdParamSchema.parse(req.params)
        const input = createMirrorBodySchema.parse(req.body)
        const mirror = await createCardMirror(cardId, authUser, input, deps)
        const payload: ApiSuccessResponse<{ mirror: CardMirrorItem }> = {
          ok: true,
          data: { mirror }
        }
        res.status(201).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.delete(
    '/card-mirrors/:mirrorId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { mirrorId } = mirrorIdParamSchema.parse(req.params)
        const result = await deleteCardMirror(mirrorId, authUser, deps)
        const payload: ApiSuccessResponse<{ mirrorId: string; deleted: true }> = {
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
    '/cards/:cardId/archive',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId } = cardIdParamSchema.parse(req.params)
        const result = await archiveCard(cardId, authUser, deps)
        const payload: ApiSuccessResponse<ArchiveCardResult> = { ok: true, data: result }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post(
    '/cards/:cardId/restore',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId } = cardIdParamSchema.parse(req.params)
        const card = await restoreCard(cardId, authUser, deps)
        const payload: ApiSuccessResponse<{ card: CardSummaryItem }> = {
          ok: true,
          data: { card }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.delete(
    '/cards/:cardId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId } = cardIdParamSchema.parse(req.params)
        const result = await deleteCardPermanently(cardId, authUser, deps)
        const payload: ApiSuccessResponse<{ cardId: string; deleted: true }> = {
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
    '/cards/:cardId/labels/:labelId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId, labelId } = cardLabelParamSchema.parse(req.params)
        const result = await assignLabelToCard(cardId, labelId, authUser, deps)
        const payload: ApiSuccessResponse<{ cardId: string; labelId: string; assigned: true }> = {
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
    '/cards/:cardId/labels/:labelId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId, labelId } = cardLabelParamSchema.parse(req.params)
        const result = await removeLabelFromCard(cardId, labelId, authUser, deps)
        const payload: ApiSuccessResponse<{ cardId: string; labelId: string; assigned: false }> = {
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
    '/cards/:cardId/members/:memberUserId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId, memberUserId } = cardMemberParamSchema.parse(req.params)
        const result = await assignMemberToCard(cardId, memberUserId, authUser, deps)
        const payload: ApiSuccessResponse<{ cardId: string; member: CardMemberSummary }> = {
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
    '/cards/:cardId/members/:memberUserId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId, memberUserId } = cardMemberParamSchema.parse(req.params)
        const result = await removeMemberFromCard(cardId, memberUserId, authUser, deps)
        const payload: ApiSuccessResponse<{
          cardId: string
          memberUserId: string
          removed: true
        }> = {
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
    '/cards/:cardId/vote',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId } = cardIdParamSchema.parse(req.params)
        const result = await voteCard(cardId, authUser, deps)
        const payload: ApiSuccessResponse<{
          cardId: string
          hasVoted: true
          votesCount: number
        }> = {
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
    '/cards/:cardId/vote',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId } = cardIdParamSchema.parse(req.params)
        const result = await unvoteCard(cardId, authUser, deps)
        const payload: ApiSuccessResponse<{
          cardId: string
          hasVoted: false
          votesCount: number
        }> = {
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
    '/cards/:cardId/watch',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId } = cardIdParamSchema.parse(req.params)
        const result = await watchCard(cardId, authUser, deps)
        const payload: ApiSuccessResponse<{ cardId: string; isWatched: true }> = {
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
    '/cards/:cardId/watch',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId } = cardIdParamSchema.parse(req.params)
        const result = await unwatchCard(cardId, authUser, deps)
        const payload: ApiSuccessResponse<{ cardId: string; isWatched: false }> = {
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
    '/cards/:cardId/mute',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId } = cardIdParamSchema.parse(req.params)
        const result = await muteCard(cardId, authUser, deps)
        const payload: ApiSuccessResponse<{ cardId: string; isMuted: true }> = {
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
    '/cards/:cardId/mute',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId } = cardIdParamSchema.parse(req.params)
        const result = await unmuteCard(cardId, authUser, deps)
        const payload: ApiSuccessResponse<{ cardId: string; isMuted: false }> = {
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
