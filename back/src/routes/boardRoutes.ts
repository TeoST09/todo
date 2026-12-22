import { Router, type NextFunction, type Request, type Response } from 'express'
import multer from 'multer'
import { z } from 'zod'
import { loadAppConfig } from '@/config/env'
import { createOptionalAuth, createRequireAuth } from '@/middleware/authMiddleware'
import {
  addBoardMember,
  allowedBackgroundMimeTypes,
  closeBoard,
  copyBoard,
  createBoard,
  ensureSampleBoardForUser,
  getBoardActivity,
  getBoardArchivedItems,
  getBoardDetail,
  getPublicBoardByShareToken,
  listBoardMembers,
  listClosedBoards,
  maxBoardBackgroundSizeBytes,
  muteBoard,
  removeBoardMember,
  reopenBoard,
  revokeBoardShareLink,
  starBoard,
  unmuteBoard,
  unstarBoard,
  unwatchBoard,
  updateBoard,
  updateBoardMemberRole,
  uploadBoardBackground,
  watchBoard
} from '@/services/boardService'
import { convertBoardToTemplate } from '@/services/templateService'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  BoardActivityResponse,
  BoardArchivedResponse,
  BoardBackgroundUploadResult,
  BoardDetailResponse,
  BoardMemberItem,
  BoardRouterOptions,
  ClosedBoardItem,
  CopyBoardResult,
  PublicBoardResponse,
  RevokeShareLinkResult,
  SampleBoardEnsureResult,
  TemplateSummaryItem
} from '@/types/board'
import { requireAuthenticatedUser } from '@/utils/accessControl'
import { AppError } from '@/utils/appError'

const boardIdParamSchema = z.object({
  boardId: z.string().uuid('El identificador del tablero no es válido.')
})

const boardMemberParamSchema = z.object({
  boardId: z.string().uuid('El identificador del tablero no es válido.'),
  memberUserId: z.string().uuid('El identificador del miembro no es válido.')
})

const shareTokenParamSchema = z.object({
  shareToken: z.string().trim().min(8, 'El enlace público no es válido.').max(120)
})

const closedBoardsQuerySchema = z.object({
  workspaceId: z.string().uuid('El identificador del espacio de trabajo no es válido.').optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).max(10000).optional()
})

const archivedItemsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional(),
  offset: z.coerce.number().int().min(0).max(10000).optional()
})

const backgroundTypeSchema = z.enum(['solid', 'color', 'gradient', 'pattern', 'gallery', 'image'])

const createBoardBodySchema = z.object({
  workspaceId: z.string().uuid('El identificador del espacio de trabajo no es válido.'),
  title: z
    .string()
    .trim()
    .min(1, 'El título del tablero es obligatorio.')
    .max(180, 'El título del tablero no puede superar 180 caracteres.'),
  description: z.string().trim().max(4000).nullable().optional(),
  visibility: z.enum(['private', 'workspace', 'public']).optional(),
  backgroundType: backgroundTypeSchema.optional(),
  backgroundValue: z.string().trim().min(1).max(500).optional(),
  collectionId: z
    .string()
    .uuid('El identificador de la colección no es válido.')
    .nullable()
    .optional(),
  createDefaultLists: z.boolean().optional()
})

const updateBoardBodySchema = z
  .object({
    title: z.string().trim().min(1).max(180).optional(),
    description: z.string().trim().max(4000).nullable().optional(),
    visibility: z.enum(['private', 'workspace', 'public']).optional(),
    collectionId: z.string().uuid().nullable().optional(),
    backgroundType: backgroundTypeSchema.optional(),
    backgroundValue: z.string().trim().min(1).max(500).optional(),
    workspaceId: z.string().uuid().optional(),
    allowCommentsScope: z.enum(['disabled', 'members', 'workspace', 'observers']).optional(),
    allowMembersScope: z.enum(['admins_only', 'all_members']).optional(),
    allowInvitationsScope: z.enum(['admins_only', 'all_members']).optional(),
    showCardCovers: z.boolean().optional(),
    votingEnabled: z.boolean().optional()
  })
  .strict()

const revokeShareLinkBodySchema = z.object({
  disablePublic: z.boolean().optional()
})

const copyBoardBodySchema = z.object({
  newTitle: z
    .string()
    .trim()
    .min(1, 'El título del nuevo tablero es obligatorio.')
    .max(180, 'El título del tablero no puede superar 180 caracteres.'),
  targetWorkspaceId: z.string().uuid().optional(),
  visibility: z.enum(['private', 'workspace', 'public']).optional(),
  copyLists: z.boolean().optional(),
  copyCards: z.boolean().optional(),
  copyLabels: z.boolean().optional(),
  copyChecklists: z.boolean().optional(),
  copyCustomFields: z.boolean().optional(),
  keepMembers: z.boolean().optional()
})

const addBoardMemberBodySchema = z.object({
  userId: z.string().uuid('El identificador de usuario no es válido.'),
  role: z.enum(['admin', 'member', 'observer']).optional()
})

const updateBoardMemberRoleBodySchema = z.object({
  role: z.enum(['admin', 'member', 'observer'])
})

const activityQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).max(10000).optional(),
  onlyComments: z
    .enum(['true', 'false'])
    .transform(val => val === 'true')
    .optional(),
  actorId: z.string().uuid().optional(),
  actionType: z.string().trim().min(1).max(80).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional()
})

const convertToTemplateBodySchema = z.object({
  category: z.enum([
    'project_management',
    'marketing',
    'sales',
    'software_development',
    'education',
    'personal'
  ]),
  visibility: z.enum(['private', 'workspace', 'public'])
})

const backgroundUploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: maxBoardBackgroundSizeBytes,
    files: 1
  },
  fileFilter: (_req, file, callback) => {
    if (!allowedBackgroundMimeTypes.includes(file.mimetype)) {
      callback(
        new AppError({
          statusCode: 400,
          code: 'INVALID_BACKGROUND_TYPE',
          message: 'Formato no permitido. Usa únicamente imágenes JPG, PNG o WebP.'
        })
      )
      return
    }
    callback(null, true)
  }
}).single('background')

const handleBackgroundUpload = (req: Request, res: Response, next: NextFunction): void => {
  backgroundUploadMiddleware(req, res, err => {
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
            code: 'BACKGROUND_TOO_LARGE',
            message: 'La imagen de fondo supera el tamaño máximo permitido de 8 MB.'
          })
        )
        return
      }

      next(
        new AppError({
          statusCode: 400,
          code: 'BACKGROUND_UPLOAD_ERROR',
          message: 'No se pudo procesar el archivo enviado.'
        })
      )
      return
    }

    next(err)
  })
}

export const createBoardRouter = (options?: BoardRouterOptions): Router => {
  const router = Router()
  const config = options?.config ?? loadAppConfig()
  const deps = { config, pool: options?.pool }
  const requireAuthMiddleware = createRequireAuth({ pool: options?.pool })
  const optionalAuthMiddleware = createOptionalAuth({ pool: options?.pool })

  router.get(
    '/public/:shareToken',
    optionalAuthMiddleware,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { shareToken } = shareTokenParamSchema.parse(req.params)
        const board = await getPublicBoardByShareToken(shareToken, deps)
        const payload: ApiSuccessResponse<{ board: PublicBoardResponse }> = {
          ok: true,
          data: { board }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.use(requireAuthMiddleware)

  router.get('/closed', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const query = closedBoardsQuerySchema.parse(req.query)
      const boards = await listClosedBoards(authUser, query, deps)
      const payload: ApiSuccessResponse<{ boards: ClosedBoardItem[] }> = {
        ok: true,
        data: { boards }
      }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.post('/', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const input = createBoardBodySchema.parse(req.body)
      const board = await createBoard(authUser, input, deps)
      const payload: ApiSuccessResponse<{ board: BoardDetailResponse }> = {
        ok: true,
        data: { board }
      }
      res.status(201).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.post('/sample-board', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const result = await ensureSampleBoardForUser(authUser, deps)
      const payload: ApiSuccessResponse<SampleBoardEnsureResult> = {
        ok: true,
        data: result
      }
      res.status(result.created ? 201 : 200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.get('/:boardId', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const { boardId } = boardIdParamSchema.parse(req.params)
      const board = await getBoardDetail(boardId, authUser, deps)
      const payload: ApiSuccessResponse<{ board: BoardDetailResponse }> = {
        ok: true,
        data: { board }
      }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.patch('/:boardId', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const { boardId } = boardIdParamSchema.parse(req.params)
      const input = updateBoardBodySchema.parse(req.body)
      const board = await updateBoard(boardId, authUser, input, deps)
      const payload: ApiSuccessResponse<{ board: BoardDetailResponse }> = {
        ok: true,
        data: { board }
      }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.post(
    '/:boardId/share-link/revoke',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { boardId } = boardIdParamSchema.parse(req.params)
        const input = revokeShareLinkBodySchema.parse(req.body ?? {})
        const result = await revokeBoardShareLink(boardId, authUser, input, deps)
        const payload: ApiSuccessResponse<RevokeShareLinkResult> = {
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
    '/:boardId/background',
    handleBackgroundUpload,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { boardId } = boardIdParamSchema.parse(req.params)
        const file = req.file
        if (!file) {
          throw new AppError({
            statusCode: 400,
            code: 'BACKGROUND_FILE_REQUIRED',
            message: 'Debes seleccionar una imagen para el fondo del tablero.'
          })
        }

        const result = await uploadBoardBackground(
          boardId,
          authUser,
          file.buffer,
          file.mimetype,
          deps
        )
        const payload: ApiSuccessResponse<BoardBackgroundUploadResult> = {
          ok: true,
          data: result
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post('/:boardId/star', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const { boardId } = boardIdParamSchema.parse(req.params)
      const result = await starBoard(boardId, authUser, deps)
      const payload: ApiSuccessResponse<{ boardId: string; isStarred: true }> = {
        ok: true,
        data: result
      }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.delete('/:boardId/star', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const { boardId } = boardIdParamSchema.parse(req.params)
      const result = await unstarBoard(boardId, authUser, deps)
      const payload: ApiSuccessResponse<{ boardId: string; isStarred: false }> = {
        ok: true,
        data: result
      }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.post('/:boardId/watch', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const { boardId } = boardIdParamSchema.parse(req.params)
      const result = await watchBoard(boardId, authUser, deps)
      const payload: ApiSuccessResponse<{ boardId: string; isWatching: true }> = {
        ok: true,
        data: result
      }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.delete('/:boardId/watch', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const { boardId } = boardIdParamSchema.parse(req.params)
      const result = await unwatchBoard(boardId, authUser, deps)
      const payload: ApiSuccessResponse<{ boardId: string; isWatching: false }> = {
        ok: true,
        data: result
      }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.post('/:boardId/mute', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const { boardId } = boardIdParamSchema.parse(req.params)
      const result = await muteBoard(boardId, authUser, deps)
      const payload: ApiSuccessResponse<{ boardId: string; isMuted: true }> = {
        ok: true,
        data: result
      }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.delete('/:boardId/mute', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const { boardId } = boardIdParamSchema.parse(req.params)
      const result = await unmuteBoard(boardId, authUser, deps)
      const payload: ApiSuccessResponse<{ boardId: string; isMuted: false }> = {
        ok: true,
        data: result
      }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.post('/:boardId/close', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const { boardId } = boardIdParamSchema.parse(req.params)
      const board = await closeBoard(boardId, authUser, deps)
      const payload: ApiSuccessResponse<{ board: BoardDetailResponse }> = {
        ok: true,
        data: { board }
      }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.post('/:boardId/reopen', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const { boardId } = boardIdParamSchema.parse(req.params)
      const board = await reopenBoard(boardId, authUser, deps)
      const payload: ApiSuccessResponse<{ board: BoardDetailResponse }> = {
        ok: true,
        data: { board }
      }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.post('/:boardId/copy', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const { boardId } = boardIdParamSchema.parse(req.params)
      const input = copyBoardBodySchema.parse(req.body)
      const result = await copyBoard(boardId, authUser, input, deps)
      const payload: ApiSuccessResponse<CopyBoardResult> = {
        ok: true,
        data: result
      }
      res.status(201).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.get('/:boardId/members', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const { boardId } = boardIdParamSchema.parse(req.params)
      const members = await listBoardMembers(boardId, authUser, deps)
      const payload: ApiSuccessResponse<{ members: BoardMemberItem[] }> = {
        ok: true,
        data: { members }
      }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.post('/:boardId/members', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const { boardId } = boardIdParamSchema.parse(req.params)
      const input = addBoardMemberBodySchema.parse(req.body)
      const member = await addBoardMember(boardId, authUser, input, deps)
      const payload: ApiSuccessResponse<{ member: BoardMemberItem }> = {
        ok: true,
        data: { member }
      }
      res.status(201).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.patch(
    '/:boardId/members/:memberUserId',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { boardId, memberUserId } = boardMemberParamSchema.parse(req.params)
        const input = updateBoardMemberRoleBodySchema.parse(req.body)
        const member = await updateBoardMemberRole(boardId, memberUserId, input, authUser, deps)
        const payload: ApiSuccessResponse<{ member: BoardMemberItem }> = {
          ok: true,
          data: { member }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.delete(
    '/:boardId/members/:memberUserId',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { boardId, memberUserId } = boardMemberParamSchema.parse(req.params)
        await removeBoardMember(boardId, memberUserId, authUser, deps)
        const payload: ApiSuccessResponse<{ removed: true; memberUserId: string }> = {
          ok: true,
          data: { removed: true, memberUserId }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.get('/:boardId/activity', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const { boardId } = boardIdParamSchema.parse(req.params)
      const query = activityQuerySchema.parse(req.query)
      const activity = await getBoardActivity(boardId, authUser, query, deps)
      const payload: ApiSuccessResponse<BoardActivityResponse> = {
        ok: true,
        data: activity
      }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.get('/:boardId/archived', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const { boardId } = boardIdParamSchema.parse(req.params)
      const query = archivedItemsQuerySchema.parse(req.query)
      const archived = await getBoardArchivedItems(boardId, authUser, query, deps)
      const payload: ApiSuccessResponse<BoardArchivedResponse> = {
        ok: true,
        data: archived
      }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.post(
    '/:boardId/convert-to-template',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { boardId } = boardIdParamSchema.parse(req.params)
        const input = convertToTemplateBodySchema.parse(req.body)
        const template = await convertBoardToTemplate(boardId, authUser, input, deps)
        const payload: ApiSuccessResponse<{ template: TemplateSummaryItem }> = {
          ok: true,
          data: { template }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  return router
}
