import { Router, type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'
import { loadAppConfig } from '@/config/env'
import { createRequireAuth } from '@/middleware/authMiddleware'
import { exportBoardData, importBoardToWorkspace } from '@/services/importExportService'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  BoardJsonExportPayload,
  ImportBoardResult,
  ImportExportRouterOptions
} from '@/types/searchAndViews'
import { requireAuthenticatedUser } from '@/utils/accessControl'

const boardIdParamSchema = z.object({
  boardId: z.string().uuid('El identificador del tablero no es válido.')
})

const workspaceIdParamSchema = z.object({
  workspaceId: z.string().uuid('El identificador del espacio de trabajo no es válido.')
})

const exportQuerySchema = z.object({
  format: z.enum(['json', 'csv']).default('json')
})

const boardVisibilitySchema = z.enum(['private', 'workspace', 'public'])
const backgroundTypeSchema = z.enum(['solid', 'gradient', 'pattern', 'image'])
const customFieldTypeSchema = z.enum(['text', 'number', 'date', 'checkbox', 'dropdown'])

const exportedChecklistItemSchema = z.object({
  title: z.string().trim().min(1).max(255),
  isCompleted: z.boolean().default(false),
  position: z.number().finite().min(0).default(1000),
  dueDate: z.string().max(40).nullable().default(null)
})

const exportedChecklistSchema = z.object({
  title: z.string().trim().min(1).max(180),
  position: z.number().finite().min(0).default(1000),
  items: z.array(exportedChecklistItemSchema).max(200).default([])
})

const exportedCustomFieldValueSchema = z.object({
  fieldName: z.string().trim().min(1).max(120),
  valueText: z.string().max(1000).nullable().default(null),
  valueNumber: z.number().finite().nullable().default(null),
  valueDate: z.string().max(40).nullable().default(null),
  valueBoolean: z.boolean().nullable().default(null)
})

const exportedCardSchema = z.object({
  title: z.string().trim().min(1).max(255),
  description: z.string().max(50000).nullable().default(null),
  position: z.number().finite().min(0).default(1000),
  isDone: z.boolean().default(false),
  startDate: z.string().max(40).nullable().default(null),
  dueDate: z.string().max(40).nullable().default(null),
  locationName: z.string().max(255).nullable().default(null),
  locationLat: z.number().min(-90).max(90).nullable().default(null),
  locationLng: z.number().min(-180).max(180).nullable().default(null),
  isArchived: z.boolean().default(false),
  labelNames: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  checklists: z.array(exportedChecklistSchema).max(30).default([]),
  customFields: z.array(exportedCustomFieldValueSchema).max(50).default([])
})

const exportedListSchema = z.object({
  title: z.string().trim().min(1).max(180),
  position: z.number().finite().min(0).default(1000),
  colorKey: z.string().trim().max(32).default('default'),
  wipLimit: z.number().int().min(1).max(10000).nullable().default(null),
  isArchived: z.boolean().default(false),
  cards: z.array(exportedCardSchema).max(500).default([])
})

const boardJsonImportDataSchema = z
  .object({
    schemaVersion: z.literal('1.0'),
    exportedAt: z
      .string()
      .max(40)
      .optional()
      .default(() => new Date().toISOString()),
    board: z.object({
      title: z.string().trim().min(1).max(180),
      description: z.string().max(10000).nullable().default(null),
      visibility: boardVisibilitySchema.default('workspace'),
      backgroundType: backgroundTypeSchema.default('gradient'),
      backgroundValue: z
        .string()
        .trim()
        .min(1)
        .max(500)
        .default('linear-gradient(135deg, #0f172a 0%, #1e3a8a 52%, #0284c7 100%)')
    }),
    labels: z
      .array(
        z.object({
          name: z.string().trim().max(80),
          colorKey: z.string().trim().min(1).max(32)
        })
      )
      .max(100)
      .default([]),
    customFieldDefinitions: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(120),
          fieldType: customFieldTypeSchema,
          options: z
            .array(
              z.object({
                id: z.string().trim().min(1).max(64),
                label: z.string().trim().min(1).max(80),
                color: z.string().trim().max(32).nullable().optional()
              })
            )
            .max(50)
            .nullable()
            .default(null),
          showOnFront: z.boolean().default(true),
          position: z.number().finite().min(0).default(1000)
        })
      )
      .max(50)
      .default([]),
    lists: z.array(exportedListSchema).max(50).default([])
  })
  .strict()

const importBoardBodySchema = z.discriminatedUnion('format', [
  z
    .object({
      format: z.literal('json'),
      title: z.string().trim().min(1).max(180).optional(),
      visibility: boardVisibilitySchema.optional(),
      data: boardJsonImportDataSchema
    })
    .strict(),
  z
    .object({
      format: z.literal('csv'),
      title: z.string().trim().min(1).max(180).optional(),
      visibility: boardVisibilitySchema.optional(),
      csvContent: z.string().min(1).max(1500000)
    })
    .strict()
])

export const createImportExportRouter = (options?: ImportExportRouterOptions): Router => {
  const router = Router()
  const config = options?.config ?? loadAppConfig()
  const deps = { config, pool: options?.pool }
  const requireAuth = createRequireAuth({ pool: options?.pool })

  router.get(
    '/boards/:boardId/export',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user = requireAuthenticatedUser(req)
        const { boardId } = boardIdParamSchema.parse(req.params)
        const { format } = exportQuerySchema.parse(req.query)
        const result = await exportBoardData(boardId, format, user, deps)

        res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`)
        res.setHeader('X-Content-Type-Options', 'nosniff')

        if (result.format === 'csv') {
          res.setHeader('Content-Type', result.contentType)
          res.status(200).send(result.csv ?? '')
          return
        }

        const payload: ApiSuccessResponse<BoardJsonExportPayload> = {
          ok: true,
          data: result.json as BoardJsonExportPayload
        }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post(
    '/workspaces/:workspaceId/boards/import',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user = requireAuthenticatedUser(req)
        const { workspaceId } = workspaceIdParamSchema.parse(req.params)
        const body = importBoardBodySchema.parse(req.body)
        const data = await importBoardToWorkspace(workspaceId, user, body, deps)
        const payload: ApiSuccessResponse<ImportBoardResult> = { ok: true, data }
        res.status(201).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  return router
}
