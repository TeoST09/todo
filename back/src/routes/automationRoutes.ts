import { Router, type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'
import { loadAppConfig } from '@/config/env'
import { createRequireAuth } from '@/middleware/authMiddleware'
import {
  createAutomationRule,
  deleteAutomationRule,
  listBoardAutomations,
  runAutomationRule,
  runScheduledBoardAutomations,
  updateAutomationRule
} from '@/services/automationService'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  AutomationRouterOptions,
  AutomationRuleItem,
  BoardAutomationsResponse,
  DeleteAutomationRuleResult,
  RunAutomationResult,
  RunScheduledAutomationsResult
} from '@/types/automation'
import { requireAuthenticatedUser } from '@/utils/accessControl'

const boardIdParamSchema = z.object({
  boardId: z.string().uuid('El identificador del tablero no es válido.')
})

const ruleIdParamSchema = z.object({
  ruleId: z.string().uuid('El identificador de la regla no es válido.')
})

const triggerTypeSchema = z.enum([
  'card_added_to_list',
  'card_moved_to_list',
  'card_marked_done',
  'card_label_added',
  'card_due_soon',
  'schedule_daily_sort',
  'schedule_weekly_monday_sort',
  'card_button',
  'board_button'
])

const sortBySchema = z.enum(['created_at', 'title', 'due_date', 'votes'])
const sortDirectionSchema = z.enum(['asc', 'desc'])

const triggerConfigSchema = z
  .object({
    listId: z.string().uuid().optional(),
    labelId: z.string().uuid().optional(),
    sortBy: sortBySchema.optional(),
    direction: sortDirectionSchema.optional(),
    withinHours: z.number().int().min(1).max(720).optional(),
    buttonLabel: z.string().trim().min(1).max(60).optional(),
    buttonColor: z.string().trim().min(1).max(32).optional()
  })
  .strict()

const automationConditionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('listIdEquals'),
    listId: z.string().uuid()
  }),
  z.object({
    type: z.literal('hasLabelId'),
    labelId: z.string().uuid()
  }),
  z.object({
    type: z.literal('titleContains'),
    text: z.string().trim().min(1).max(120)
  }),
  z.object({
    type: z.literal('isDoneEquals'),
    value: z.boolean()
  }),
  z.object({
    type: z.literal('hasDueDate'),
    value: z.boolean()
  })
])

const automationActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('move_card_to_list'),
    listId: z.string().uuid()
  }),
  z.object({
    type: z.literal('add_label'),
    labelId: z.string().uuid()
  }),
  z.object({
    type: z.literal('assign_member'),
    userId: z.string().uuid()
  }),
  z.object({
    type: z.literal('set_due_in_days'),
    days: z.number().int().min(0).max(3650)
  }),
  z.object({
    type: z.literal('mark_done'),
    value: z.boolean().optional()
  }),
  z.object({
    type: z.literal('sort_list'),
    listId: z.string().uuid().optional(),
    sortBy: sortBySchema,
    direction: sortDirectionSchema.optional()
  }),
  z.object({
    type: z.literal('add_checklist'),
    title: z.string().trim().min(1).max(180),
    items: z.array(z.string().trim().min(1).max(255)).max(50).optional()
  }),
  z.object({
    type: z.literal('notify_members'),
    message: z.string().trim().min(1).max(500),
    userIds: z.array(z.string().uuid()).max(50).optional()
  })
])

const createAutomationRuleBodySchema = z
  .object({
    name: z.string().trim().min(1, 'El nombre de la regla es obligatorio.').max(180),
    triggerType: triggerTypeSchema,
    triggerConfig: triggerConfigSchema.optional(),
    conditions: z.array(automationConditionSchema).max(20).optional(),
    actions: z
      .array(automationActionSchema)
      .min(1, 'La regla debe incluir al menos una acción.')
      .max(20),
    isActive: z.boolean().optional()
  })
  .strict()

const updateAutomationRuleBodySchema = z
  .object({
    name: z.string().trim().min(1).max(180).optional(),
    triggerType: triggerTypeSchema.optional(),
    triggerConfig: triggerConfigSchema.optional(),
    conditions: z.array(automationConditionSchema).max(20).optional(),
    actions: z.array(automationActionSchema).min(1).max(20).optional(),
    isActive: z.boolean().optional()
  })
  .strict()

const runAutomationBodySchema = z
  .object({
    cardId: z.string().uuid().optional()
  })
  .strict()

const runScheduledBodySchema = z
  .object({
    respectWeekday: z.boolean().optional()
  })
  .strict()

export const createAutomationRouter = (options?: AutomationRouterOptions): Router => {
  const router = Router()
  const config = options?.config ?? loadAppConfig()
  const deps = { config, pool: options?.pool }
  const requireAuth = createRequireAuth({ pool: options?.pool })

  router.get(
    '/boards/:boardId/automations',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user = requireAuthenticatedUser(req)
        const { boardId } = boardIdParamSchema.parse(req.params)
        const data = await listBoardAutomations(boardId, user, deps)
        const payload: ApiSuccessResponse<BoardAutomationsResponse> = { ok: true, data }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post(
    '/boards/:boardId/automations',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user = requireAuthenticatedUser(req)
        const { boardId } = boardIdParamSchema.parse(req.params)
        const body = createAutomationRuleBodySchema.parse(req.body)
        const data = await createAutomationRule(boardId, user, body, deps)
        const payload: ApiSuccessResponse<AutomationRuleItem> = { ok: true, data }
        res.status(201).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post(
    '/boards/:boardId/automations/run-scheduled',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user = requireAuthenticatedUser(req)
        const { boardId } = boardIdParamSchema.parse(req.params)
        const body = runScheduledBodySchema.parse(req.body ?? {})
        const data = await runScheduledBoardAutomations(boardId, user, body, deps)
        const payload: ApiSuccessResponse<RunScheduledAutomationsResult> = { ok: true, data }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.patch(
    '/automations/:ruleId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user = requireAuthenticatedUser(req)
        const { ruleId } = ruleIdParamSchema.parse(req.params)
        const body = updateAutomationRuleBodySchema.parse(req.body)
        const data = await updateAutomationRule(ruleId, user, body, deps)
        const payload: ApiSuccessResponse<AutomationRuleItem> = { ok: true, data }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.delete(
    '/automations/:ruleId',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user = requireAuthenticatedUser(req)
        const { ruleId } = ruleIdParamSchema.parse(req.params)
        const data = await deleteAutomationRule(ruleId, user, deps)
        const payload: ApiSuccessResponse<DeleteAutomationRuleResult> = { ok: true, data }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  router.post(
    '/automations/:ruleId/run',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user = requireAuthenticatedUser(req)
        const { ruleId } = ruleIdParamSchema.parse(req.params)
        const body = runAutomationBodySchema.parse(req.body ?? {})
        const data = await runAutomationRule(ruleId, user, body, deps)
        const payload: ApiSuccessResponse<RunAutomationResult> = { ok: true, data }
        res.status(200).json(payload)
      } catch (err) {
        next(err)
      }
    }
  )

  return router
}
