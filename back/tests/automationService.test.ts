import type { Pool, ResultSetHeader } from 'mysql2/promise'
import { describe, expect, it, vi } from 'vitest'
import {
  createAutomationRule,
  evaluateAutomationConditions,
  listBoardAutomations,
  runAutomationRule,
  runScheduledBoardAutomations,
  startAutomationScheduler,
  triggerBoardAutomations
} from '@/services/automationService'
import type { AuthUser } from '@/types/auth'
import type {
  AutomationCardSnapshotRow,
  AutomationRuleRow,
  AutomationRunRow,
  AutomationSortCardRow
} from '@/types/automation'
import type { BoardAccessRow } from '@/types/board'
import { AppError } from '@/utils/appError'

const userId = '11111111-1111-4111-8111-111111111111'
const adminUserId = '11111111-1111-4111-8111-222222222222'
const workspaceId = '22222222-2222-4222-8222-222222222222'
const boardId = '44444444-4444-4444-8444-444444444444'
const listTodoId = '66666666-6666-4666-8666-666666666661'
const listDoneId = '66666666-6666-4666-8666-666666666662'
const cardId = '77777777-7777-4777-8777-777777777771'
const labelId = '99999999-9999-4999-8999-999999999991'
const ruleId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'
const now = new Date('2026-12-10T12:00:00.000Z')

const authUser: AuthUser = {
  id: userId,
  email: 'sofia@ejemplo.com',
  username: 'sofiadev',
  fullName: 'Sofía Mendoza',
  avatarUrl: null,
  role: 'user',
  isActive: true,
  hasPassword: true,
  googleLinked: false
}

const buildBoardRow = (overrides?: Partial<BoardAccessRow>): BoardAccessRow =>
  ({
    id: boardId,
    workspace_id: workspaceId,
    collection_id: null,
    title: 'Tablero Automatizado',
    description: null,
    visibility: 'workspace',
    public_share_token: null,
    background_type: 'gradient',
    background_value: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
    is_closed: 0,
    closed_at: null,
    is_template: 0,
    template_category: null,
    template_visibility: null,
    allow_comments_scope: 'members',
    allow_members_scope: 'all_members',
    allow_invitations_scope: 'admins_only',
    show_card_covers: 1,
    voting_enabled: 0,
    created_by: userId,
    created_at: now,
    updated_at: now,
    workspace_name: 'Equipo Core',
    workspace_slug: 'equipo-core',
    workspace_visibility: 'private',
    workspace_who_can_create_boards: 'any_member',
    workspace_plan_tier: 'free',
    workspace_previous_plan_tier: null,
    board_role: 'admin',
    workspace_role: 'member',
    ...overrides
  }) as BoardAccessRow

const buildRuleRow = (overrides?: Partial<AutomationRuleRow>): AutomationRuleRow =>
  ({
    id: ruleId,
    board_id: boardId,
    name: 'Mover a Completado',
    trigger_type: 'card_button',
    trigger_config_json: JSON.stringify({ buttonLabel: 'Finalizar' }),
    conditions_json: JSON.stringify([]),
    actions_json: JSON.stringify([
      { type: 'move_card_to_list', listId: listDoneId },
      { type: 'add_label', labelId },
      { type: 'mark_done', value: true },
      { type: 'add_checklist', title: 'QA', items: ['Revisar pruebas', 'Verificar logs'] }
    ]),
    is_active: 1,
    is_paused_by_quota: 0,
    created_by: userId,
    created_at: now,
    updated_at: now,
    ...overrides
  }) as AutomationRuleRow

const buildCardSnapshot = (
  overrides?: Partial<AutomationCardSnapshotRow>
): AutomationCardSnapshotRow =>
  ({
    id: cardId,
    board_id: boardId,
    list_id: listTodoId,
    title: 'Urgente: corregir deploy',
    is_done: 0,
    due_date: new Date('2026-12-11T12:00:00.000Z'),
    is_archived: 0,
    ...overrides
  }) as AutomationCardSnapshotRow

const createMockPool = (
  handler: (sql: string, params?: unknown[]) => Promise<[unknown, unknown]> | [unknown, unknown]
) => {
  const executeMock = vi.fn(async (sql: string, params?: unknown[]) => handler(sql, params))
  const pool = {
    execute: executeMock
  } as unknown as Pool
  return { pool, executeMock }
}

describe('automationService', () => {
  it('evalúa correctamente condiciones deterministas con operador AND', () => {
    const card = buildCardSnapshot()
    const labels = new Set<string>([labelId])

    expect(
      evaluateAutomationConditions(
        [
          { type: 'listIdEquals', listId: listTodoId },
          { type: 'hasLabelId', labelId },
          { type: 'titleContains', text: 'urgente' },
          { type: 'isDoneEquals', value: false },
          { type: 'hasDueDate', value: true }
        ],
        card,
        labels
      )
    ).toBe(true)

    expect(
      evaluateAutomationConditions(
        [
          { type: 'listIdEquals', listId: listTodoId },
          { type: 'isDoneEquals', value: true }
        ],
        card,
        labels
      )
    ).toBe(false)
  })

  it('rechaza crear regla si una lista o etiqueta no pertenece al tablero', async () => {
    const { pool } = createMockPool(sql => {
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow()], []]
      }
      if (sql.includes('COUNT(*) AS total FROM automation_rules')) {
        return [[{ total: 0 }], []]
      }
      if (sql.includes('FROM lists')) {
        return [[], []]
      }
      return [[], []]
    })

    await expect(
      createAutomationRule(
        boardId,
        authUser,
        {
          name: 'Regla inválida',
          triggerType: 'card_added_to_list',
          triggerConfig: { listId: listTodoId },
          actions: [{ type: 'mark_done', value: true }]
        },
        { pool }
      )
    ).rejects.toMatchObject({
      statusCode: 400,
      code: 'AUTOMATION_LIST_BOARD_MISMATCH'
    })
  })

  it('ejecuta botón de tarjeta con acciones secuenciales e INSERT multi-fila para checklist', async () => {
    const { pool, executeMock } = createMockPool(sql => {
      if (sql.includes('FROM automation_rules')) {
        return [[buildRuleRow()], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow()], []]
      }
      if (sql.includes('FROM automation_runs')) {
        return [[{ total: 12 }], []]
      }
      if (sql.includes('FROM cards') && sql.includes('WHERE id = ? AND board_id = ?')) {
        return [[buildCardSnapshot()], []]
      }
      if (sql.includes('FROM card_labels')) {
        return [[], []]
      }
      if (sql.includes('FROM lists WHERE id = ?')) {
        return [[{ id: listDoneId }], []]
      }
      if (sql.includes('FROM labels WHERE id = ?')) {
        return [[{ id: labelId }], []]
      }
      if (sql.includes('MAX(position)')) {
        return [[{ total: 2000 }], []]
      }
      return [{ affectedRows: 1 } as ResultSetHeader, []]
    })

    const result = await runAutomationRule(ruleId, authUser, { cardId }, { pool })
    expect(result.status).toBe('success')
    expect(result.executedActions).toEqual([
      'move_card_to_list',
      'add_label',
      'mark_done',
      'add_checklist'
    ])

    const checklistItemsInsert = executeMock.mock.calls.find(([sql]) =>
      String(sql).includes('INSERT INTO checklist_items')
    )
    expect(checklistItemsInsert).toBeDefined()
    expect(String(checklistItemsInsert?.[0])).toContain('UTC_TIMESTAMP(3)')
    expect(String(checklistItemsInsert?.[0])).not.toContain('NOW(')
  })

  it('pausa reglas automáticamente y notifica admins al superar cuota Free de 250 ejecuciones', async () => {
    const { pool, executeMock } = createMockPool(sql => {
      if (sql.includes('FROM automation_rules')) {
        return [[buildRuleRow()], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow({ workspace_plan_tier: 'free' })], []]
      }
      if (sql.includes('COUNT(*) AS total') && sql.includes('FROM automation_runs')) {
        return [[{ total: 250 }], []]
      }
      if (sql.includes('UPDATE automation_rules')) {
        return [{ affectedRows: 2 } as ResultSetHeader, []]
      }
      if (sql.includes('FROM workspace_members')) {
        return [[{ user_id: adminUserId }], []]
      }
      if (sql.includes('FROM board_members')) {
        return [[{ user_id: userId }], []]
      }
      return [{ affectedRows: 1 } as ResultSetHeader, []]
    })

    let caughtError: unknown = null
    try {
      await runAutomationRule(ruleId, authUser, { cardId }, { pool })
    } catch (err) {
      caughtError = err
    }

    expect(caughtError).toBeInstanceOf(AppError)
    const appErr = caughtError as AppError
    expect(appErr.statusCode).toBe(403)
    expect(appErr.code).toBe('AUTOMATION_QUOTA_EXCEEDED')
    expect(appErr.requiredPlan).toBe('standard')

    const pauseUpdateCall = executeMock.mock.calls.find(([sql]) =>
      String(sql).includes('SET is_paused_by_quota = 1')
    )
    expect(pauseUpdateCall).toBeDefined()

    const notificationInsertCall = executeMock.mock.calls.find(([sql]) =>
      String(sql).includes('INSERT INTO notifications')
    )
    expect(notificationInsertCall).toBeDefined()
    expect(notificationInsertCall?.[1]).toContain('automation_paused_quota')
    expect(notificationInsertCall?.[1]).toContain(adminUserId)
    expect(notificationInsertCall?.[1]).toContain(userId)
  })

  it('evita recursión infinita cuando isAutomatedExecution es true y pausa silenciosamente en trigger automático', async () => {
    const { pool: guardPool, executeMock: guardExecute } = createMockPool(() => [[], []])
    const guardResult = await triggerBoardAutomations(
      {
        boardId,
        workspaceId,
        triggerType: 'card_moved_to_list',
        cardId,
        listId: listDoneId,
        isAutomatedExecution: true
      },
      { pool: guardPool }
    )
    expect(guardResult).toEqual({ executedCount: 0, skippedCount: 0, pausedByQuota: false })
    expect(guardExecute).not.toHaveBeenCalled()

    const { pool: quotaPool } = createMockPool(sql => {
      if (sql.includes('FROM automation_rules')) {
        return [
          [
            buildRuleRow({
              trigger_type: 'card_moved_to_list',
              trigger_config_json: JSON.stringify({ listId: listDoneId }),
              actions_json: JSON.stringify([{ type: 'mark_done', value: true }])
            })
          ],
          []
        ]
      }
      if (sql.includes('INNER JOIN workspaces w ON w.id = b.workspace_id')) {
        return [[{ workspace_id: workspaceId, board_title: 'Tablero', plan_tier: 'free' }], []]
      }
      if (sql.includes('FROM cards')) {
        return [[buildCardSnapshot({ list_id: listDoneId })], []]
      }
      if (sql.includes('FROM card_labels')) {
        return [[], []]
      }
      if (sql.includes('COUNT(*) AS total') && sql.includes('FROM automation_runs')) {
        return [[{ total: 250 }], []]
      }
      if (sql.includes('FROM workspace_members') || sql.includes('FROM board_members')) {
        return [[{ user_id: adminUserId }], []]
      }
      return [{ affectedRows: 1 } as ResultSetHeader, []]
    })

    const autoSummary = await triggerBoardAutomations(
      {
        boardId,
        workspaceId,
        triggerType: 'card_moved_to_list',
        cardId,
        listId: listDoneId
      },
      { pool: quotaPool }
    )
    expect(autoSummary.pausedByQuota).toBe(true)
    expect(autoSummary.executedCount).toBe(0)
  })

  it('lista reglas con cuota mensual y ejecuta reglas programadas de ordenamiento sin fuga de timers', async () => {
    const scheduledRule = buildRuleRow({
      trigger_type: 'schedule_daily_sort',
      trigger_config_json: JSON.stringify({
        listId: listTodoId,
        sortBy: 'title',
        direction: 'asc'
      }),
      actions_json: JSON.stringify([])
    })

    const sortCards: AutomationSortCardRow[] = [
      {
        id: 'c-2',
        title: 'Zeta',
        created_at: now,
        due_date: null,
        votes_count: 0
      } as AutomationSortCardRow,
      {
        id: 'c-1',
        title: 'Alfa',
        created_at: now,
        due_date: null,
        votes_count: 0
      } as AutomationSortCardRow
    ]

    const runRow: AutomationRunRow = {
      id: 'run-1',
      rule_id: ruleId,
      workspace_id: workspaceId,
      board_id: boardId,
      card_id: null,
      status: 'success',
      details_json: JSON.stringify({ executedActions: ['sort_list'] }),
      executed_at: now
    } as AutomationRunRow

    const { pool, executeMock } = createMockPool(sql => {
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow({ workspace_plan_tier: 'premium' })], []]
      }
      if (sql.includes('FROM automation_rules')) {
        return [[scheduledRule], []]
      }
      if (sql.includes('COUNT(*) AS total') && sql.includes('FROM automation_runs')) {
        return [[{ total: 5 }], []]
      }
      if (sql.includes('SELECT id, rule_id, workspace_id')) {
        return [[runRow], []]
      }
      if (sql.includes('FROM lists WHERE id = ?')) {
        return [[{ id: listTodoId }], []]
      }
      if (sql.includes('FROM cards c')) {
        return [sortCards, []]
      }
      return [{ affectedRows: 1 } as ResultSetHeader, []]
    })

    const listed = await listBoardAutomations(boardId, authUser, { pool })
    expect(listed.quota.isUnlimited).toBe(true)
    expect(listed.quota.automationRunsThisMonth).toBe(5)
    expect(listed.recentRuns).toHaveLength(1)

    const scheduledResult = await runScheduledBoardAutomations(boardId, authUser, {}, { pool })
    expect(scheduledResult.executedCount).toBe(1)
    expect(scheduledResult.results[0]?.executedActions).toEqual(['sort_list'])

    const sortUpdateCall = executeMock.mock.calls.find(([sql]) =>
      String(sql).includes('SET position = CASE id')
    )
    expect(sortUpdateCall).toBeDefined()
    expect(sortUpdateCall?.[1]?.[0]).toBe('c-1')

    const scheduler = startAutomationScheduler({ pool }, 60000)
    scheduler.stop()
  })

  it('inserta actor_id = null en notifications al ejecutar reglas desde startAutomationScheduler', async () => {
    vi.useFakeTimers()
    try {
      const notifyRule = buildRuleRow({
        trigger_type: 'schedule_daily_sort',
        trigger_config_json: JSON.stringify({
          listId: listTodoId,
          sortBy: 'title',
          direction: 'asc'
        }),
        actions_json: JSON.stringify([
          { type: 'notify_members', message: 'Ordenamiento diario completado' }
        ])
      })

      const { pool: notifyPool, executeMock: notifyExecute } = createMockPool(sql => {
        if (sql.includes('SELECT DISTINCT b.id, b.workspace_id')) {
          return [[{ id: boardId, workspace_id: workspaceId }], []]
        }
        if (sql.includes('FROM boards b')) {
          return [[buildBoardRow({ workspace_plan_tier: 'premium' })], []]
        }
        if (sql.includes('FROM automation_rules')) {
          return [[notifyRule], []]
        }
        if (sql.includes('COUNT(*) AS total') && sql.includes('FROM automation_runs')) {
          return [[{ total: 1 }], []]
        }
        if (sql.includes('FROM board_members')) {
          return [[{ user_id: adminUserId }], []]
        }
        return [{ affectedRows: 1 } as ResultSetHeader, []]
      })

      const notifyScheduler = startAutomationScheduler({ pool: notifyPool }, 1000)
      await vi.advanceTimersByTimeAsync(1000)
      notifyScheduler.stop()

      const notifyInsert = notifyExecute.mock.calls.find(([sql]) =>
        String(sql).includes('INSERT INTO notifications')
      )
      expect(notifyInsert).toBeDefined()
      expect(notifyInsert?.[1]?.[2]).toBeNull()
      expect(notifyInsert?.[1]?.[3]).toBe('automation_notification')

      const { pool: quotaPool, executeMock: quotaExecute } = createMockPool(sql => {
        if (sql.includes('SELECT DISTINCT b.id, b.workspace_id')) {
          return [[{ id: boardId, workspace_id: workspaceId }], []]
        }
        if (sql.includes('FROM boards b')) {
          return [[buildBoardRow({ workspace_plan_tier: 'free' })], []]
        }
        if (sql.includes('FROM automation_rules')) {
          return [[notifyRule], []]
        }
        if (sql.includes('COUNT(*) AS total') && sql.includes('FROM automation_runs')) {
          return [[{ total: 250 }], []]
        }
        if (sql.includes('UPDATE automation_rules')) {
          return [{ affectedRows: 1 } as ResultSetHeader, []]
        }
        if (sql.includes('FROM workspace_members')) {
          return [[{ user_id: adminUserId }], []]
        }
        if (sql.includes('FROM board_members')) {
          return [[], []]
        }
        return [{ affectedRows: 1 } as ResultSetHeader, []]
      })

      const quotaScheduler = startAutomationScheduler({ pool: quotaPool }, 1000)
      await vi.advanceTimersByTimeAsync(1000)
      quotaScheduler.stop()

      const quotaNotifyInsert = quotaExecute.mock.calls.find(([sql]) =>
        String(sql).includes('INSERT INTO notifications')
      )
      expect(quotaNotifyInsert).toBeDefined()
      expect(quotaNotifyInsert?.[1]?.[2]).toBeNull()
      expect(quotaNotifyInsert?.[1]?.[3]).toBe('automation_paused_quota')
    } finally {
      vi.useRealTimers()
    }
  })
})
