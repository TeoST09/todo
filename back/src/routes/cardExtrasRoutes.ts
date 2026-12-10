import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { Router, type NextFunction, type Request, type Response } from 'express'
import multer from 'multer'
import { z } from 'zod'
import { loadAppConfig } from '@/config/env'
import { createRequireAuth } from '@/middleware/authMiddleware'
import {
  addCommentReaction,
  allowedAttachmentMimeTypes,
  allowedStickerMimeTypes,
  applyStickerToCard,
  createBoardCustomField,
  createCardComment,
  createChecklist,
  createChecklistItem,
  deleteAttachment,
  deleteBoardCustomField,
  deleteCardComment,
  deleteChecklist,
  deleteChecklistItem,
  getAttachmentForDownload,
  getMyChecklistItems,
  listBoardCustomFields,
  listCardComments,
  listStickers,
  maxAttachmentHardLimitBytes,
  maxStickerSizeBytes,
  preValidateAttachmentUpload,
  removeCardSticker,
  removeCommentReaction,
  reorderChecklistItems,
  undoActivity,
  updateAttachment,
  updateBoardCustomField,
  updateCardComment,
  updateCardSticker,
  updateChecklist,
  updateChecklistItem,
  uploadCardAttachment,
  uploadCustomSticker,
  upsertCardCustomFieldValue
} from '@/services/cardExtrasService'
import { safeUnlinkFile } from '@/services/listService'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  AttachmentItem,
  BoardCustomFieldsResponse,
  CardStickerItem,
  ChecklistItemRecord,
  ChecklistSummary,
  ChecklistWithItems,
  CommentItem,
  CreateCommentResult,
  CustomFieldDefinitionItem,
  CustomFieldValueItem,
  KanbanRouterOptions,
  MyChecklistItem,
  StickerItem,
  UndoActivityResult
} from '@/types/kanban'
import { requireAuthenticatedUser } from '@/utils/accessControl'
import { AppError } from '@/utils/appError'

const boardIdParamSchema = z.object({
  boardId: z.string().uuid('El identificador del tablero no es válido.')
})

const cardIdParamSchema = z.object({
  cardId: z.string().uuid('El identificador de la tarjeta no es válido.')
})

const checklistIdParamSchema = z.object({
  checklistId: z.string().uuid('El identificador de la checklist no es válido.')
})

const itemIdParamSchema = z.object({
  itemId: z.string().uuid('El identificador del ítem no es válido.')
})

const attachmentIdParamSchema = z.object({
  attachmentId: z.string().uuid('El identificador del adjunto no es válido.')
})

const commentIdParamSchema = z.object({
  commentId: z.string().uuid('El identificador del comentario no es válido.')
})

const commentReactionParamSchema = z.object({
  commentId: z.string().uuid('El identificador del comentario no es válido.'),
  emoji: z.string().trim().min(1).max(32)
})

const fieldIdParamSchema = z.object({
  fieldId: z.string().uuid('El identificador del campo personalizado no es válido.')
})

const cardFieldParamSchema = z.object({
  cardId: z.string().uuid('El identificador de la tarjeta no es válido.'),
  fieldId: z.string().uuid('El identificador del campo personalizado no es válido.')
})

const cardStickerParamSchema = z.object({
  cardId: z.string().uuid('El identificador de la tarjeta no es válido.'),
  cardStickerId: z.string().uuid('El identificador del sticker aplicado no es válido.')
})

const activityIdParamSchema = z.object({
  activityId: z.string().uuid('El identificador de actividad no es válido.')
})

const createChecklistBodySchema = z.object({
  title: z.string().trim().min(1, 'El título de la checklist es obligatorio.').max(180),
  position: z.number().finite().min(0).optional()
})

const updateChecklistBodySchema = z
  .object({
    title: z.string().trim().min(1).max(180).optional(),
    position: z.number().finite().min(0).optional()
  })
  .strict()

const createChecklistItemBodySchema = z.object({
  title: z.string().trim().min(1, 'El título del ítem es obligatorio.').max(255),
  position: z.number().finite().min(0).optional(),
  assigneeId: z.string().uuid().nullable().optional(),
  dueDate: z.string().datetime().nullable().optional()
})

const updateChecklistItemBodySchema = z
  .object({
    title: z.string().trim().min(1).max(255).optional(),
    isCompleted: z.boolean().optional(),
    position: z.number().finite().min(0).optional(),
    assigneeId: z.string().uuid().nullable().optional(),
    dueDate: z.string().datetime().nullable().optional()
  })
  .strict()

const reorderChecklistItemsBodySchema = z.object({
  itemIds: z.array(z.string().uuid()).min(1).max(500).optional(),
  items: z
    .array(
      z.object({
        id: z.string().uuid(),
        position: z.number().finite().min(0)
      })
    )
    .min(1)
    .max(500)
    .optional()
})

const myChecklistItemsQuerySchema = z.object({
  includeCompleted: z
    .enum(['true', 'false'])
    .transform(value => value === 'true')
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).max(10000).optional()
})

const updateAttachmentBodySchema = z.object({
  isCover: z.boolean()
})

const commentsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).max(10000).optional()
})

const commentBodySchema = z.object({
  body: z.string().trim().min(1, 'El comentario no puede estar vacío.').max(10000)
})

const reactionBodySchema = z.object({
  emoji: z.string().trim().min(1, 'El emoji es obligatorio.').max(32)
})

const customFieldOptionSchema = z.object({
  id: z.string().trim().max(64).default(''),
  label: z.string().trim().min(1).max(80),
  color: z.string().trim().max(32).nullable().optional()
})

const createCustomFieldBodySchema = z.object({
  name: z.string().trim().min(1, 'El nombre del campo es obligatorio.').max(120),
  fieldType: z.enum(['text', 'number', 'date', 'checkbox', 'dropdown']),
  options: z.array(customFieldOptionSchema).max(50).optional(),
  showOnFront: z.boolean().optional(),
  position: z.number().finite().min(0).optional()
})

const updateCustomFieldBodySchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    options: z.array(customFieldOptionSchema).min(1).max(50).optional(),
    showOnFront: z.boolean().optional(),
    position: z.number().finite().min(0).optional()
  })
  .strict()

const upsertCustomFieldValueBodySchema = z
  .object({
    valueText: z.string().max(1000).nullable().optional(),
    valueNumber: z.number().finite().nullable().optional(),
    valueDate: z.string().datetime().nullable().optional(),
    valueBoolean: z.boolean().nullable().optional()
  })
  .strict()

const stickersQuerySchema = z.object({
  workspaceId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional()
})

const createStickerBodySchema = z.object({
  name: z.string().trim().min(1, 'El nombre del sticker es obligatorio.').max(120),
  category: z.string().trim().min(1).max(64).optional(),
  workspaceId: z.string().uuid().nullable().optional()
})

const applyCardStickerBodySchema = z.object({
  stickerId: z.string().trim().min(1).max(64),
  posX: z.number().min(0).max(100).optional(),
  posY: z.number().min(0).max(100).optional(),
  rotation: z.number().min(-360).max(360).optional(),
  zIndex: z.number().int().min(0).max(1000).optional()
})

const updateCardStickerBodySchema = z
  .object({
    posX: z.number().min(0).max(100).optional(),
    posY: z.number().min(0).max(100).optional(),
    rotation: z.number().min(-360).max(360).optional(),
    zIndex: z.number().int().min(0).max(1000).optional()
  })
  .strict()

const sanitizeDownloadHeaderFileName = (rawName: string): string =>
  rawName.replace(/["\\\r\n]/g, '_').slice(0, 200) || 'adjunto'

export const createCardExtrasRouter = (options?: KanbanRouterOptions): Router => {
  const router = Router()
  const config = options?.config ?? loadAppConfig()
  const deps = { config, pool: options?.pool }
  const requireAuth = createRequireAuth({ pool: options?.pool })

  const attachmentsUploadDir = path.resolve(config.uploadDir, 'attachments')
  const attachmentUpload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, callback) => {
        void fs
          .mkdir(attachmentsUploadDir, { recursive: true })
          .then(() => callback(null, attachmentsUploadDir))
          .catch((err: unknown) =>
            callback(err instanceof Error ? err : new Error('No se pudo preparar la carga.'), '')
          )
      },
      filename: (_req, _file, callback) => {
        callback(null, `tmp-${crypto.randomUUID()}.upload`)
      }
    }),
    limits: {
      fileSize: maxAttachmentHardLimitBytes,
      files: 1
    },
    fileFilter: (_req, file, callback) => {
      if (!allowedAttachmentMimeTypes.includes(file.mimetype)) {
        callback(
          new AppError({
            statusCode: 400,
            code: 'INVALID_ATTACHMENT_TYPE',
            message: 'Tipo de archivo no permitido para adjuntos.'
          })
        )
        return
      }
      callback(null, true)
    }
  }).single('file')

  const preValidateAttachmentUploadMiddleware = async (
    req: Request,
    _res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const { cardId } = cardIdParamSchema.parse(req.params)
      const rawContentLength = req.headers['content-length']
      const parsedContentLength =
        typeof rawContentLength === 'string' && /^\d+$/.test(rawContentLength.trim())
          ? Number(rawContentLength.trim())
          : null
      await preValidateAttachmentUpload(cardId, authUser, parsedContentLength, deps)
      next()
    } catch (err) {
      next(err)
    }
  }

  const handleAttachmentUpload = (req: Request, res: Response, next: NextFunction): void => {
    attachmentUpload(req, res, err => {
      if (!err) {
        next()
        return
      }
      if (req.file?.path) {
        void safeUnlinkFile(req.file.path)
      }
      if (err instanceof AppError) {
        next(err)
        return
      }
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        next(
          new AppError({
            statusCode: 413,
            code: 'ATTACHMENT_TOO_LARGE',
            message: 'El archivo adjunto supera el tamaño máximo permitido por la plataforma.'
          })
        )
        return
      }
      next(
        new AppError({
          statusCode: 400,
          code: 'ATTACHMENT_UPLOAD_ERROR',
          message: 'No se pudo procesar el archivo adjunto enviado.'
        })
      )
    })
  }

  const stickerUpload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maxStickerSizeBytes,
      files: 1
    },
    fileFilter: (_req, file, callback) => {
      if (!allowedStickerMimeTypes.includes(file.mimetype)) {
        callback(
          new AppError({
            statusCode: 400,
            code: 'INVALID_STICKER_TYPE',
            message: 'Solo se permiten stickers en formato PNG, WebP o GIF.'
          })
        )
        return
      }
      callback(null, true)
    }
  }).single('sticker')

  const handleStickerUpload = (req: Request, res: Response, next: NextFunction): void => {
    stickerUpload(req, res, err => {
      if (!err) {
        next()
        return
      }
      if (err instanceof AppError) {
        next(err)
        return
      }
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        next(
          new AppError({
            statusCode: 413,
            code: 'STICKER_TOO_LARGE',
            message: 'El sticker supera el tamaño máximo permitido de 2 MB.'
          })
        )
        return
      }
      next(
        new AppError({
          statusCode: 400,
          code: 'STICKER_UPLOAD_ERROR',
          message: 'No se pudo procesar el sticker enviado.'
        })
      )
    })
  }

  router.get(
    '/me/checklist-items',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const query = myChecklistItemsQuerySchema.parse(req.query)
        const items = await getMyChecklistItems(authUser, query, deps)
        const payload: ApiSuccessResponse<{ items: MyChecklistItem[] }> = {
          ok: true,
          data: { items }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post(
    '/cards/:cardId/checklists',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId } = cardIdParamSchema.parse(req.params)
        const input = createChecklistBodySchema.parse(req.body)
        const checklist = await createChecklist(cardId, authUser, input, deps)
        const payload: ApiSuccessResponse<{ checklist: ChecklistWithItems }> = {
          ok: true,
          data: { checklist }
        }
        res.status(201).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.patch(
    '/checklists/:checklistId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { checklistId } = checklistIdParamSchema.parse(req.params)
        const input = updateChecklistBodySchema.parse(req.body)
        const checklist = await updateChecklist(checklistId, authUser, input, deps)
        const payload: ApiSuccessResponse<{ checklist: ChecklistSummary }> = {
          ok: true,
          data: { checklist }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.delete(
    '/checklists/:checklistId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { checklistId } = checklistIdParamSchema.parse(req.params)
        const result = await deleteChecklist(checklistId, authUser, deps)
        const payload: ApiSuccessResponse<{ checklistId: string; deleted: true }> = {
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
    '/checklists/:checklistId/items',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { checklistId } = checklistIdParamSchema.parse(req.params)
        const input = createChecklistItemBodySchema.parse(req.body)
        const item = await createChecklistItem(checklistId, authUser, input, deps)
        const payload: ApiSuccessResponse<{ item: ChecklistItemRecord }> = {
          ok: true,
          data: { item }
        }
        res.status(201).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.patch(
    '/checklists/:checklistId/items/reorder',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { checklistId } = checklistIdParamSchema.parse(req.params)
        const input = reorderChecklistItemsBodySchema.parse(req.body)
        const items = await reorderChecklistItems(checklistId, authUser, input, deps)
        const payload: ApiSuccessResponse<{ items: ChecklistItemRecord[] }> = {
          ok: true,
          data: { items }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  const handleUpdateChecklistItem = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const { itemId } = itemIdParamSchema.parse(req.params)
      const expectedChecklistId =
        req.params.checklistId !== undefined
          ? checklistIdParamSchema.parse({ checklistId: req.params.checklistId }).checklistId
          : undefined
      const input = updateChecklistItemBodySchema.parse(req.body)
      const item = await updateChecklistItem(itemId, authUser, input, deps, expectedChecklistId)
      const payload: ApiSuccessResponse<{ item: ChecklistItemRecord }> = {
        ok: true,
        data: { item }
      }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  }

  const handleDeleteChecklistItem = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const { itemId } = itemIdParamSchema.parse(req.params)
      const expectedChecklistId =
        req.params.checklistId !== undefined
          ? checklistIdParamSchema.parse({ checklistId: req.params.checklistId }).checklistId
          : undefined
      const result = await deleteChecklistItem(itemId, authUser, deps, expectedChecklistId)
      const payload: ApiSuccessResponse<{ itemId: string; deleted: true }> = {
        ok: true,
        data: result
      }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  }

  router.patch('/checklist-items/:itemId', requireAuth, handleUpdateChecklistItem)
  router.patch('/checklists/:checklistId/items/:itemId', requireAuth, handleUpdateChecklistItem)
  router.delete('/checklist-items/:itemId', requireAuth, handleDeleteChecklistItem)
  router.delete('/checklists/:checklistId/items/:itemId', requireAuth, handleDeleteChecklistItem)

  router.post(
    '/cards/:cardId/attachments',
    requireAuth,
    preValidateAttachmentUploadMiddleware,
    handleAttachmentUpload,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId } = cardIdParamSchema.parse(req.params)
        const file = req.file
        if (!file) {
          throw new AppError({
            statusCode: 400,
            code: 'ATTACHMENT_FILE_REQUIRED',
            message: 'Debes seleccionar un archivo para adjuntar.'
          })
        }

        const attachment = await uploadCardAttachment(
          cardId,
          authUser,
          {
            originalName: file.originalname,
            mimeType: file.mimetype,
            sizeBytes: file.size,
            tempFilePath: file.path,
            buffer: file.buffer
          },
          deps
        )
        const payload: ApiSuccessResponse<{ attachment: AttachmentItem }> = {
          ok: true,
          data: { attachment }
        }
        res.status(201).json(payload)
      } catch (err) {
        if (req.file?.path) {
          await safeUnlinkFile(req.file.path)
        }
        next(err)
      }
    }
  )

  router.get(
    '/attachments/:attachmentId/download',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { attachmentId } = attachmentIdParamSchema.parse(req.params)
        const downloadInfo = await getAttachmentForDownload(attachmentId, authUser, deps)
        const safeName = sanitizeDownloadHeaderFileName(downloadInfo.fileName)
        res.setHeader('Content-Type', downloadInfo.mimeType)
        res.setHeader('X-Content-Type-Options', 'nosniff')
        res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`)
        res.setHeader('Cache-Control', 'private, no-store')
        res.sendFile(downloadInfo.filePath)
      } catch (err) {
        next(err)
      }
    }
  )

  router.patch(
    '/attachments/:attachmentId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { attachmentId } = attachmentIdParamSchema.parse(req.params)
        const input = updateAttachmentBodySchema.parse(req.body)
        const attachment = await updateAttachment(attachmentId, authUser, input, deps)
        const payload: ApiSuccessResponse<{ attachment: AttachmentItem }> = {
          ok: true,
          data: { attachment }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.delete(
    '/attachments/:attachmentId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { attachmentId } = attachmentIdParamSchema.parse(req.params)
        const result = await deleteAttachment(attachmentId, authUser, deps)
        const payload: ApiSuccessResponse<{ attachmentId: string; deleted: true }> = {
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
    '/cards/:cardId/comments',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId } = cardIdParamSchema.parse(req.params)
        const query = commentsQuerySchema.parse(req.query)
        const comments = await listCardComments(cardId, authUser, query, deps)
        const payload: ApiSuccessResponse<{ comments: CommentItem[] }> = {
          ok: true,
          data: { comments }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post(
    '/cards/:cardId/comments',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId } = cardIdParamSchema.parse(req.params)
        const input = commentBodySchema.parse(req.body)
        const result = await createCardComment(cardId, authUser, input, deps)
        const payload: ApiSuccessResponse<CreateCommentResult> = { ok: true, data: result }
        res.status(201).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.patch(
    '/comments/:commentId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { commentId } = commentIdParamSchema.parse(req.params)
        const input = commentBodySchema.parse(req.body)
        const comment = await updateCardComment(commentId, authUser, input, deps)
        const payload: ApiSuccessResponse<{ comment: CommentItem }> = {
          ok: true,
          data: { comment }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.delete(
    '/comments/:commentId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { commentId } = commentIdParamSchema.parse(req.params)
        const result = await deleteCardComment(commentId, authUser, deps)
        const payload: ApiSuccessResponse<{ commentId: string; deleted: true }> = {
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
    '/comments/:commentId/reactions',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { commentId } = commentIdParamSchema.parse(req.params)
        const { emoji } = reactionBodySchema.parse(req.body)
        const result = await addCommentReaction(commentId, authUser, emoji, deps)
        const payload: ApiSuccessResponse<{ commentId: string; emoji: string; added: true }> = {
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
    '/comments/:commentId/reactions/:emoji',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { commentId, emoji } = commentReactionParamSchema.parse(req.params)
        const result = await removeCommentReaction(commentId, authUser, emoji, deps)
        const payload: ApiSuccessResponse<{ commentId: string; emoji: string; removed: true }> = {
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
    '/boards/:boardId/custom-fields',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { boardId } = boardIdParamSchema.parse(req.params)
        const result = await listBoardCustomFields(boardId, authUser, deps)
        const payload: ApiSuccessResponse<BoardCustomFieldsResponse> = {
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
    '/boards/:boardId/custom-fields',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { boardId } = boardIdParamSchema.parse(req.params)
        const input = createCustomFieldBodySchema.parse(req.body)
        const field = await createBoardCustomField(boardId, authUser, input, deps)
        const payload: ApiSuccessResponse<{ field: CustomFieldDefinitionItem }> = {
          ok: true,
          data: { field }
        }
        res.status(201).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  const handleUpdateCustomField = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const { fieldId } = fieldIdParamSchema.parse(req.params)
      const expectedBoardId =
        req.params.boardId !== undefined
          ? boardIdParamSchema.parse({ boardId: req.params.boardId }).boardId
          : undefined
      const input = updateCustomFieldBodySchema.parse(req.body)
      const field = await updateBoardCustomField(fieldId, authUser, input, deps, expectedBoardId)
      const payload: ApiSuccessResponse<{ field: CustomFieldDefinitionItem }> = {
        ok: true,
        data: { field }
      }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  }

  const handleDeleteCustomField = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const { fieldId } = fieldIdParamSchema.parse(req.params)
      const expectedBoardId =
        req.params.boardId !== undefined
          ? boardIdParamSchema.parse({ boardId: req.params.boardId }).boardId
          : undefined
      const result = await deleteBoardCustomField(fieldId, authUser, deps, expectedBoardId)
      const payload: ApiSuccessResponse<{ fieldId: string; deleted: true }> = {
        ok: true,
        data: result
      }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  }

  router.patch('/custom-fields/:fieldId', requireAuth, handleUpdateCustomField)
  router.patch('/boards/:boardId/custom-fields/:fieldId', requireAuth, handleUpdateCustomField)
  router.delete('/custom-fields/:fieldId', requireAuth, handleDeleteCustomField)
  router.delete('/boards/:boardId/custom-fields/:fieldId', requireAuth, handleDeleteCustomField)

  router.put(
    '/cards/:cardId/custom-fields/:fieldId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId, fieldId } = cardFieldParamSchema.parse(req.params)
        const input = upsertCustomFieldValueBodySchema.parse(req.body)
        const value = await upsertCardCustomFieldValue(cardId, fieldId, authUser, input, deps)
        const payload: ApiSuccessResponse<{ value: CustomFieldValueItem }> = {
          ok: true,
          data: { value }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.get('/stickers', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const query = stickersQuerySchema.parse(req.query)
      const stickers = await listStickers(authUser, query, deps)
      const payload: ApiSuccessResponse<{ stickers: StickerItem[] }> = {
        ok: true,
        data: { stickers }
      }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.post(
    '/stickers',
    requireAuth,
    handleStickerUpload,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const input = createStickerBodySchema.parse(req.body)
        const file = req.file
        if (!file) {
          throw new AppError({
            statusCode: 400,
            code: 'STICKER_FILE_REQUIRED',
            message: 'Debes seleccionar una imagen PNG, WebP o GIF para el sticker.'
          })
        }
        const sticker = await uploadCustomSticker(authUser, input, file.buffer, file.mimetype, deps)
        const payload: ApiSuccessResponse<{ sticker: StickerItem }> = {
          ok: true,
          data: { sticker }
        }
        res.status(201).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post(
    '/cards/:cardId/stickers',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId } = cardIdParamSchema.parse(req.params)
        const input = applyCardStickerBodySchema.parse(req.body)
        const sticker = await applyStickerToCard(cardId, authUser, input, deps)
        const payload: ApiSuccessResponse<{ sticker: CardStickerItem }> = {
          ok: true,
          data: { sticker }
        }
        res.status(201).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.patch(
    '/cards/:cardId/stickers/:cardStickerId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId, cardStickerId } = cardStickerParamSchema.parse(req.params)
        const input = updateCardStickerBodySchema.parse(req.body)
        const sticker = await updateCardSticker(cardId, cardStickerId, authUser, input, deps)
        const payload: ApiSuccessResponse<{ sticker: CardStickerItem }> = {
          ok: true,
          data: { sticker }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.delete(
    '/cards/:cardId/stickers/:cardStickerId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { cardId, cardStickerId } = cardStickerParamSchema.parse(req.params)
        const result = await removeCardSticker(cardId, cardStickerId, authUser, deps)
        const payload: ApiSuccessResponse<{ cardStickerId: string; deleted: true }> = {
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
    '/activity/:activityId/undo',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { activityId } = activityIdParamSchema.parse(req.params)
        const result = await undoActivity(activityId, authUser, deps)
        const payload: ApiSuccessResponse<UndoActivityResult> = { ok: true, data: result }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  return router
}
