import { Router, type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'
import { loadAppConfig } from '@/config/env'
import { createOptionalAuth, createRequireAuth } from '@/middleware/authMiddleware'
import { getTemplatePreview, listTemplates, useTemplate } from '@/services/templateService'
import type { ApiSuccessResponse } from '@/types/api'
import type { AuthenticatedRequest } from '@/types/auth'
import type {
  TemplateGalleryResponse,
  TemplatePreviewResponse,
  TemplateRouterOptions,
  UseTemplateResult
} from '@/types/board'
import { requireAuthenticatedUser } from '@/utils/accessControl'

const templateIdParamSchema = z.object({
  templateId: z.string().trim().min(2, 'El identificador de plantilla no es válido.').max(120)
})

const templateListQuerySchema = z.object({
  category: z
    .enum([
      'project_management',
      'marketing',
      'sales',
      'software_development',
      'education',
      'personal'
    ])
    .optional(),
  search: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).max(10000).optional()
})

const useTemplateBodySchema = z.object({
  workspaceId: z.string().uuid('El identificador del espacio de trabajo no es válido.'),
  title: z.string().trim().min(1).max(180).optional(),
  visibility: z.enum(['private', 'workspace', 'public']).optional()
})

export const createTemplateRouter = (options?: TemplateRouterOptions): Router => {
  const router = Router()
  const config = options?.config ?? loadAppConfig()
  const deps = { config, pool: options?.pool }
  const optionalAuthMiddleware = createOptionalAuth({ pool: options?.pool })
  const requireAuthMiddleware = createRequireAuth({ pool: options?.pool })

  router.get(
    '/',
    optionalAuthMiddleware,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authReq = req as Partial<AuthenticatedRequest>
        const query = templateListQuerySchema.parse(req.query)
        const result = await listTemplates(authReq.authUser ?? null, query, deps)
        const payload: ApiSuccessResponse<TemplateGalleryResponse> = {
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
    '/:templateId',
    optionalAuthMiddleware,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authReq = req as Partial<AuthenticatedRequest>
        const { templateId } = templateIdParamSchema.parse(req.params)
        const template = await getTemplatePreview(templateId, authReq.authUser ?? null, deps)
        const payload: ApiSuccessResponse<{ template: TemplatePreviewResponse }> = {
          ok: true,
          data: { template }
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post(
    '/:templateId/use',
    requireAuthMiddleware,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authUser = requireAuthenticatedUser(req)
        const { templateId } = templateIdParamSchema.parse(req.params)
        const input = useTemplateBodySchema.parse(req.body)
        const result = await useTemplate(templateId, authUser, input, deps)
        const payload: ApiSuccessResponse<UseTemplateResult> = {
          ok: true,
          data: result
        }
        res.status(201).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  return router
}
