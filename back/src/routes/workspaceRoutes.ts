import { Router, type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'
import { loadAppConfig } from '@/config/env'
import { createRequireAuth } from '@/middleware/authMiddleware'
import {
  acceptWorkspaceInvitation,
  assignBoardToCollection,
  createWorkspace,
  createWorkspaceCollection,
  createWorkspaceInvitation,
  deleteWorkspace,
  deleteWorkspaceCollection,
  getWorkspaceDetail,
  listUserWorkspaces,
  listWorkspaceCollections,
  listWorkspaceMembers,
  removeWorkspaceMember,
  revokeWorkspaceInvitation,
  updateWorkspace,
  updateWorkspaceCollection,
  updateWorkspaceMemberRole
} from '@/services/workspaceService'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  AcceptWorkspaceInvitationResult,
  CreateWorkspaceInvitationResult,
  WorkspaceCollectionItem,
  WorkspaceCollectionsResponse,
  WorkspaceDetailResponse,
  WorkspaceListItem,
  WorkspaceMemberItem,
  WorkspaceRouterOptions
} from '@/types/workspace'
import { requireAuthenticatedUser } from '@/utils/accessControl'

const workspaceIdParamSchema = z.object({
  workspaceId: z.string().uuid('El identificador del espacio de trabajo no es válido.')
})

const workspaceInvitationParamSchema = z.object({
  workspaceId: z.string().uuid('El identificador del espacio de trabajo no es válido.'),
  invitationId: z.string().uuid('El identificador de la invitación no es válido.')
})

const workspaceMemberParamSchema = z.object({
  workspaceId: z.string().uuid('El identificador del espacio de trabajo no es válido.'),
  memberUserId: z.string().uuid('El identificador del miembro no es válido.')
})

const workspaceCollectionParamSchema = z.object({
  workspaceId: z.string().uuid('El identificador del espacio de trabajo no es válido.'),
  collectionId: z.string().uuid('El identificador de la colección no es válido.')
})

const createWorkspaceBodySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'El nombre del espacio de trabajo debe tener al menos 2 caracteres.')
    .max(160, 'El nombre del espacio de trabajo no puede superar 160 caracteres.'),
  description: z.string().trim().max(2000).nullable().optional(),
  visibility: z.enum(['private', 'public']).optional(),
  whoCanCreateBoards: z.enum(['any_member', 'admins_only']).optional()
})

const updateWorkspaceBodySchema = z
  .object({
    name: z.string().trim().min(2).max(160).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    visibility: z.enum(['private', 'public']).optional(),
    whoCanCreateBoards: z.enum(['any_member', 'admins_only']).optional()
  })
  .strict()

const createInvitationBodySchema = z.object({
  email: z
    .string()
    .trim()
    .email('Ingresa un correo electrónico válido.')
    .max(255)
    .nullable()
    .optional(),
  role: z.enum(['admin', 'member', 'guest']).optional()
})

const acceptInvitationBodySchema = z.object({
  token: z.string().trim().min(16, 'El token de invitación no es válido.').max(256)
})

const updateMemberRoleBodySchema = z.object({
  role: z.enum(['admin', 'member', 'guest'])
})

const createCollectionBodySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'El nombre de la colección es obligatorio.')
    .max(120, 'El nombre de la colección no puede superar 120 caracteres.'),
  color: z.string().trim().min(1).max(32).optional()
})

const updateCollectionBodySchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    color: z.string().trim().min(1).max(32).optional()
  })
  .strict()

const assignBoardCollectionBodySchema = z.object({
  boardId: z.string().uuid('El identificador del tablero no es válido.'),
  assigned: z.boolean()
})

export const createWorkspaceRouter = (options?: WorkspaceRouterOptions): Router => {
  const router = Router()
  const config = options?.config ?? loadAppConfig()
  const deps = { config, pool: options?.pool }
  const requireAuthMiddleware = createRequireAuth({ pool: options?.pool })

  router.use(requireAuthMiddleware)

  router.get('/', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const workspaces = await listUserWorkspaces(authUser, deps)
      const payload: ApiSuccessResponse<{ workspaces: WorkspaceListItem[] }> = {
        ok: true,
        data: { workspaces }
      }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.post('/', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const input = createWorkspaceBodySchema.parse(req.body)
      const workspace = await createWorkspace(authUser, input, deps)
      const payload: ApiSuccessResponse<{ workspace: WorkspaceDetailResponse }> = {
        ok: true,
        data: { workspace }
      }
      res.status(201).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.post('/invitations/accept', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const body = acceptInvitationBodySchema.parse(req.body)
      const result = await acceptWorkspaceInvitation(body.token, authUser, deps)
      const payload: ApiSuccessResponse<AcceptWorkspaceInvitationResult> = {
        ok: true,
        data: result
      }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.get('/:workspaceId', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const { workspaceId } = workspaceIdParamSchema.parse(req.params)
      const workspace = await getWorkspaceDetail(workspaceId, authUser, deps)
      const payload: ApiSuccessResponse<{ workspace: WorkspaceDetailResponse }> = {
        ok: true,
        data: { workspace }
      }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.patch('/:workspaceId', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const { workspaceId } = workspaceIdParamSchema.parse(req.params)
      const input = updateWorkspaceBodySchema.parse(req.body)
      const workspace = await updateWorkspace(workspaceId, authUser, input, deps)
      const payload: ApiSuccessResponse<{ workspace: WorkspaceDetailResponse }> = {
        ok: true,
        data: { workspace }
      }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.delete('/:workspaceId', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const { workspaceId } = workspaceIdParamSchema.parse(req.params)
      await deleteWorkspace(workspaceId, authUser, deps)
      const payload: ApiSuccessResponse<{ deleted: true; workspaceId: string }> = {
        ok: true,
        data: { deleted: true, workspaceId }
      }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.get('/:workspaceId/members', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = requireAuthenticatedUser(req)
      const { workspaceId } = workspaceIdParamSchema.parse(req.params)
      const members = await listWorkspaceMembers(workspaceId, authUser, deps)
      const payload: ApiSuccessResponse<{ members: WorkspaceMemberItem[] }> = {
        ok: true,
        data: { members }
      }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.post(
    '/:workspaceId/invitations',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { workspaceId } = workspaceIdParamSchema.parse(req.params)
        const input = createInvitationBodySchema.parse(req.body ?? {})
        const result = await createWorkspaceInvitation(workspaceId, authUser, input, deps)
        const payload: ApiSuccessResponse<CreateWorkspaceInvitationResult> = {
          ok: true,
          data: result
        }
        res.status(201).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.delete(
    '/:workspaceId/invitations/:invitationId',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { workspaceId, invitationId } = workspaceInvitationParamSchema.parse(req.params)
        await revokeWorkspaceInvitation(workspaceId, invitationId, authUser, deps)
        const payload: ApiSuccessResponse<{ revoked: true; invitationId: string }> = {
          ok: true,
          data: { revoked: true, invitationId }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.patch(
    '/:workspaceId/members/:memberUserId',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { workspaceId, memberUserId } = workspaceMemberParamSchema.parse(req.params)
        const body = updateMemberRoleBodySchema.parse(req.body)
        const member = await updateWorkspaceMemberRole(
          workspaceId,
          memberUserId,
          body.role,
          authUser,
          deps
        )
        const payload: ApiSuccessResponse<{ member: WorkspaceMemberItem }> = {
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
    '/:workspaceId/members/:memberUserId',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { workspaceId, memberUserId } = workspaceMemberParamSchema.parse(req.params)
        await removeWorkspaceMember(workspaceId, memberUserId, authUser, deps)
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

  router.get(
    '/:workspaceId/collections',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { workspaceId } = workspaceIdParamSchema.parse(req.params)
        const result = await listWorkspaceCollections(workspaceId, authUser, deps)
        const payload: ApiSuccessResponse<WorkspaceCollectionsResponse> = {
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
    '/:workspaceId/collections',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { workspaceId } = workspaceIdParamSchema.parse(req.params)
        const input = createCollectionBodySchema.parse(req.body)
        const collection = await createWorkspaceCollection(workspaceId, authUser, input, deps)
        const payload: ApiSuccessResponse<{ collection: WorkspaceCollectionItem }> = {
          ok: true,
          data: { collection }
        }
        res.status(201).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.patch(
    '/:workspaceId/collections/:collectionId',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { workspaceId, collectionId } = workspaceCollectionParamSchema.parse(req.params)
        const input = updateCollectionBodySchema.parse(req.body)
        const collection = await updateWorkspaceCollection(
          workspaceId,
          collectionId,
          authUser,
          input,
          deps
        )
        const payload: ApiSuccessResponse<{ collection: WorkspaceCollectionItem }> = {
          ok: true,
          data: { collection }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.delete(
    '/:workspaceId/collections/:collectionId',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { workspaceId, collectionId } = workspaceCollectionParamSchema.parse(req.params)
        await deleteWorkspaceCollection(workspaceId, collectionId, authUser, deps)
        const payload: ApiSuccessResponse<{ deleted: true; collectionId: string }> = {
          ok: true,
          data: { deleted: true, collectionId }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.put(
    '/:workspaceId/collections/:collectionId/boards',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { workspaceId, collectionId } = workspaceCollectionParamSchema.parse(req.params)
        const input = assignBoardCollectionBodySchema.parse(req.body)
        const result = await assignBoardToCollection(
          workspaceId,
          collectionId,
          authUser,
          input,
          deps
        )
        const payload: ApiSuccessResponse<{
          collectionId: string
          boardId: string
          assigned: boolean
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

  return router
}
