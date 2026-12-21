import { Router, type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'
import { loadAppConfig } from '@/config/env'
import { createRequireAuth, requireAdmin } from '@/middleware/authMiddleware'
import {
  changeAdminWorkspacePlan,
  deleteAdminWorkspace,
  getAdminPlatformStats,
  listAdminAuditLogs,
  listAdminBoards,
  listAdminUsers,
  listAdminWorkspaces,
  updateAdminBoard,
  updateAdminUser
} from '@/services/adminService'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  AdminAuditLogsListResponse,
  AdminBoardsListResponse,
  AdminChangeWorkspacePlanResult,
  AdminDeleteWorkspaceResult,
  AdminPlatformStatsResponse,
  AdminUpdateBoardResult,
  AdminUpdateUserResult,
  AdminUsersListResponse,
  AdminWorkspacesListResponse,
  Scope10RouterOptions
} from '@/types/realtimeAndAdmin'
import { requireAuthenticatedUser } from '@/utils/accessControl'

const booleanQueryParamSchema = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .transform(value => value === true || value === 'true' || value === '1')

const userIdParamSchema = z.object({
  userId: z.string().uuid('El identificador de usuario no es válido.')
})

const workspaceIdParamSchema = z.object({
  workspaceId: z.string().uuid('El identificador del espacio de trabajo no es válido.')
})

const boardIdParamSchema = z.object({
  boardId: z.string().uuid('El identificador del tablero no es válido.')
})

const adminUsersQuerySchema = z.object({
  q: z.string().trim().max(160).optional(),
  role: z.enum(['user', 'admin']).optional(),
  isActive: booleanQueryParamSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).max(10000).optional()
})

const adminUpdateUserBodySchema = z
  .object({
    role: z.enum(['user', 'admin']).optional(),
    isActive: z.boolean().optional()
  })
  .strict()
  .refine(data => data.role !== undefined || data.isActive !== undefined, {
    message: 'Debes enviar al menos un campo para actualizar el usuario.'
  })

const adminWorkspacesQuerySchema = z.object({
  q: z.string().trim().max(160).optional(),
  planTier: z.enum(['free', 'standard', 'premium', 'enterprise']).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).max(10000).optional()
})

const adminChangePlanBodySchema = z
  .object({
    planTier: z.enum(['free', 'standard', 'premium', 'enterprise']),
    reason: z.string().trim().max(500).optional()
  })
  .strict()

const adminBoardsQuerySchema = z.object({
  q: z.string().trim().max(160).optional(),
  workspaceId: z.string().uuid().optional(),
  status: z.enum(['open', 'closed', 'all']).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).max(10000).optional()
})

const adminUpdateBoardBodySchema = z
  .object({
    isClosed: z.boolean().optional(),
    visibility: z.enum(['private', 'workspace', 'public']).optional(),
    title: z.string().trim().min(1).max(180).optional()
  })
  .strict()
  .refine(
    data =>
      data.isClosed !== undefined || data.visibility !== undefined || data.title !== undefined,
    {
      message: 'Debes enviar al menos un campo para actualizar el tablero.'
    }
  )

const adminAuditLogsQuerySchema = z.object({
  actionType: z.string().trim().max(80).optional(),
  adminUserId: z.string().uuid().optional(),
  targetType: z.string().trim().max(60).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).max(10000).optional()
})

export const createAdminRouter = (options?: Scope10RouterOptions): Router => {
  const router = Router()
  const config = options?.config ?? loadAppConfig()
  const deps = { config, pool: options?.pool }
  const requireAuth = createRequireAuth({ pool: options?.pool })

  router.use(requireAuth, requireAdmin)

  router.get('/stats', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const adminUser = requireAuthenticatedUser(req)
      const data = await getAdminPlatformStats(adminUser, deps)
      const payload: ApiSuccessResponse<AdminPlatformStatsResponse> = { ok: true, data }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.get('/users', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const adminUser = requireAuthenticatedUser(req)
      const query = adminUsersQuerySchema.parse(req.query)
      const data = await listAdminUsers(adminUser, query, deps)
      const payload: ApiSuccessResponse<AdminUsersListResponse> = { ok: true, data }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.patch('/users/:userId', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const adminUser = requireAuthenticatedUser(req)
      const { userId } = userIdParamSchema.parse(req.params)
      const body = adminUpdateUserBodySchema.parse(req.body)
      const data = await updateAdminUser(userId, adminUser, body, deps)
      const payload: ApiSuccessResponse<AdminUpdateUserResult> = { ok: true, data }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.get('/workspaces', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const adminUser = requireAuthenticatedUser(req)
      const query = adminWorkspacesQuerySchema.parse(req.query)
      const data = await listAdminWorkspaces(adminUser, query, deps)
      const payload: ApiSuccessResponse<AdminWorkspacesListResponse> = { ok: true, data }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.patch(
    '/workspaces/:workspaceId/plan',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const adminUser = requireAuthenticatedUser(req)
        const { workspaceId } = workspaceIdParamSchema.parse(req.params)
        const body = adminChangePlanBodySchema.parse(req.body)
        const data = await changeAdminWorkspacePlan(workspaceId, adminUser, body, deps)
        const payload: ApiSuccessResponse<AdminChangeWorkspacePlanResult> = { ok: true, data }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.delete(
    '/workspaces/:workspaceId',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const adminUser = requireAuthenticatedUser(req)
        const { workspaceId } = workspaceIdParamSchema.parse(req.params)
        const data = await deleteAdminWorkspace(workspaceId, adminUser, deps)
        const payload: ApiSuccessResponse<AdminDeleteWorkspaceResult> = { ok: true, data }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.get('/boards', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const adminUser = requireAuthenticatedUser(req)
      const query = adminBoardsQuerySchema.parse(req.query)
      const data = await listAdminBoards(adminUser, query, deps)
      const payload: ApiSuccessResponse<AdminBoardsListResponse> = { ok: true, data }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.patch('/boards/:boardId', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const adminUser = requireAuthenticatedUser(req)
      const { boardId } = boardIdParamSchema.parse(req.params)
      const body = adminUpdateBoardBodySchema.parse(req.body)
      const data = await updateAdminBoard(boardId, adminUser, body, deps)
      const payload: ApiSuccessResponse<AdminUpdateBoardResult> = { ok: true, data }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  router.get('/audit-logs', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const adminUser = requireAuthenticatedUser(req)
      const query = adminAuditLogsQuerySchema.parse(req.query)
      const data = await listAdminAuditLogs(adminUser, query, deps)
      const payload: ApiSuccessResponse<AdminAuditLogsListResponse> = { ok: true, data }
      res.status(200).json(payload)
    } catch (err) {
      next(err)
    }
  })

  return router
}
