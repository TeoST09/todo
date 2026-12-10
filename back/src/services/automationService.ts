import crypto from 'node:crypto'
import type { ResultSetHeader } from 'mysql2/promise'
import { getPool } from '@/db/pool'
import { toIsoDateString } from '@/services/authService'
import { buildInPlaceholders } from '@/services/listService'
import { evaluateQuotaAccess, getPlanLimits } from '@/services/planService'
import type { AuthUser } from '@/types/auth'
import type {
  AutomationAction,
  AutomationBoardSummaryRow,
  AutomationCardLabelRow,
  AutomationCardSnapshotRow,
  AutomationCondition,
  AutomationCountRow,
  AutomationIdRow,
  AutomationNotificationPayload,
  AutomationQuotaStatus,
  AutomationRuleItem,
  AutomationRuleRow,
  AutomationRunItem,
  AutomationRunRow,
  AutomationSchedulerHandle,
  AutomationServiceDependencies,
  AutomationSortBy,
  AutomationSortDirection,
  AutomationSortCardRow,
  AutomationTriggerConfig,
  AutomationTriggerType,
  AutomationUserIdRow,
  AutomationWorkspacePlanRow,
  BoardAutomationEvent,
  BoardAutomationsResponse,
  CreateAutomationRuleInput,
  DeleteAutomationRuleResult,
  ExecuteAutomationActionsParams,
  LoadedAutomationCardSnapshot,
  PauseRulesQuotaParams,
  RecordAutomationRunParams,
  ReferencedBoardIds,
  RunAutomationInput,
  RunAutomationResult,
  RunScheduledAutomationsInput,
  RunScheduledAutomationsResult,
  TriggerAutomationsSummary,
  UpdateAutomationRuleInput
} from '@/types/automation'
import type { PlanTier } from '@/types/plan'
import type { QueryExecutor, SqlParamValue } from '@/types/workspace'
import { assertBoardAccess, assertBoardWriteAccess } from '@/utils/accessControl'
import { recordActivityLog } from '@/utils/activityLogger'
import { AppError } from '@/utils/appError'

const maxRulesPerBoard = 100
const maxRecentRuns = 50
const maxSortCardsPerRun = 500
const maxChecklistItemsPerAction = 50
const maxNotifyRecipients = 50
const defaultPositionStep = 1000
const defaultDueSoonHours = 24
const defaultSchedulerIntervalMs = 60 * 60 * 1000
const millisecondsPerDay = 24 * 60 * 60 * 1000
const millisecondsPerHour = 60 * 60 * 1000
const systemSchedulerUserId = '00000000-0000-4000-8000-000000000000'

const parseJsonObject = (raw: string | Record<string, unknown> | null): Record<string, unknown> => {
  if (!raw) {
    return {}
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as unknown
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>
      }
      return {}
    } catch {
      return {}
    }
  }
  return raw
}

const parseJsonArray = <TItem>(raw: string | unknown[] | null): TItem[] => {
  if (!raw) {
    return []
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as unknown
      return Array.isArray(parsed) ? (parsed as TItem[]) : []
    } catch {
      return []
    }
  }
  return Array.isArray(raw) ? (raw as TItem[]) : []
}

const mapRuleRow = (row: AutomationRuleRow): AutomationRuleItem => ({
  id: row.id,
  boardId: row.board_id,
  name: row.name,
  triggerType: row.trigger_type,
  triggerConfig: parseJsonObject(row.trigger_config_json) as AutomationTriggerConfig,
  conditions: parseJsonArray<AutomationCondition>(row.conditions_json),
  actions: parseJsonArray<AutomationAction>(row.actions_json),
  isActive: row.is_active === 1,
  isPausedByQuota: row.is_paused_by_quota === 1,
  createdBy: row.created_by,
  createdAt: toIsoDateString(row.created_at),
  updatedAt: toIsoDateString(row.updated_at)
})

const mapRunRow = (row: AutomationRunRow): AutomationRunItem => ({
  id: row.id,
  ruleId: row.rule_id,
  workspaceId: row.workspace_id,
  boardId: row.board_id,
  cardId: row.card_id,
  status: row.status,
  details: row.details_json ? parseJsonObject(row.details_json) : null,
  executedAt: toIsoDateString(row.executed_at)
})

const countWorkspaceMonthlyAutomationRuns = async (
  workspaceId: string,
  executor: QueryExecutor
): Promise<number> => {
  const [rows] = await executor.execute<AutomationCountRow[]>(
    `SELECT COUNT(*) AS total
     FROM automation_runs
     WHERE workspace_id = ?
       AND status <> 'quota_blocked'
       AND executed_at >= DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-01 00:00:00')
     LIMIT 1`,
    [workspaceId]
  )
  return Number(rows[0]?.total ?? 0)
}

const buildQuotaStatus = (planTier: PlanTier, usedThisMonth: number): AutomationQuotaStatus => {
  const limits = getPlanLimits(planTier)
  const monthlyLimit = limits.maxAutomationRunsPerMonth
  const remaining = monthlyLimit === null ? null : Math.max(0, monthlyLimit - usedThisMonth)
  return {
    automationRunsThisMonth: usedThisMonth,
    monthlyLimit,
    remaining,
    isUnlimited: monthlyLimit === null,
    planTier
  }
}

const collectReferencedBoardIds = (
  triggerConfig: AutomationTriggerConfig,
  conditions: AutomationCondition[],
  actions: AutomationAction[]
): ReferencedBoardIds => {
  const listIdSet = new Set<string>()
  const labelIdSet = new Set<string>()

  if (triggerConfig.listId) {
    listIdSet.add(triggerConfig.listId)
  }
  if (triggerConfig.labelId) {
    labelIdSet.add(triggerConfig.labelId)
  }

  for (const condition of conditions) {
    if (condition.type === 'listIdEquals') {
      listIdSet.add(condition.listId)
    } else if (condition.type === 'hasLabelId') {
      labelIdSet.add(condition.labelId)
    }
  }

  for (const action of actions) {
    if (action.type === 'move_card_to_list') {
      listIdSet.add(action.listId)
    } else if (action.type === 'sort_list' && action.listId) {
      listIdSet.add(action.listId)
    } else if (action.type === 'add_label') {
      labelIdSet.add(action.labelId)
    }
  }

  return {
    listIds: Array.from(listIdSet),
    labelIds: Array.from(labelIdSet)
  }
}

const assertRuleReferencesBelongToBoard = async (
  boardId: string,
  triggerType: AutomationTriggerType,
  triggerConfig: AutomationTriggerConfig,
  conditions: AutomationCondition[],
  actions: AutomationAction[],
  executor: QueryExecutor
): Promise<void> => {
  if (
    (triggerType === 'schedule_daily_sort' || triggerType === 'schedule_weekly_monday_sort') &&
    (!triggerConfig.listId || !triggerConfig.sortBy)
  ) {
    throw new AppError({
      statusCode: 400,
      code: 'INVALID_SCHEDULE_TRIGGER',
      message: 'Las reglas programadas de ordenamiento requieren especificar lista y criterio.'
    })
  }

  const { listIds, labelIds } = collectReferencedBoardIds(triggerConfig, conditions, actions)

  if (listIds.length > 0) {
    const [listRows] = await executor.execute<AutomationIdRow[]>(
      `SELECT id
       FROM lists
       WHERE board_id = ? AND id IN (${buildInPlaceholders(listIds.length)})
       LIMIT ${listIds.length}`,
      [boardId, ...listIds]
    )
    if (listRows.length !== listIds.length) {
      throw new AppError({
        statusCode: 400,
        code: 'AUTOMATION_LIST_BOARD_MISMATCH',
        message: 'Una o más listas configuradas en la regla no pertenecen a este tablero.'
      })
    }
  }

  if (labelIds.length > 0) {
    const [labelRows] = await executor.execute<AutomationIdRow[]>(
      `SELECT id
       FROM labels
       WHERE board_id = ? AND id IN (${buildInPlaceholders(labelIds.length)})
       LIMIT ${labelIds.length}`,
      [boardId, ...labelIds]
    )
    if (labelRows.length !== labelIds.length) {
      throw new AppError({
        statusCode: 400,
        code: 'AUTOMATION_LABEL_BOARD_MISMATCH',
        message: 'Una o más etiquetas configuradas en la regla no pertenecen a este tablero.'
      })
    }
  }
}

const getRuleRowOrThrow = async (
  ruleId: string,
  executor: QueryExecutor
): Promise<AutomationRuleRow> => {
  const [rows] = await executor.execute<AutomationRuleRow[]>(
    `SELECT id, board_id, name, trigger_type, trigger_config_json, conditions_json,
            actions_json, is_active, is_paused_by_quota, created_by, created_at, updated_at
     FROM automation_rules
     WHERE id = ?
     LIMIT 1`,
    [ruleId]
  )
  const row = rows[0]
  if (!row) {
    throw new AppError({
      statusCode: 404,
      code: 'AUTOMATION_RULE_NOT_FOUND',
      message: 'La regla de automatización solicitada no existe.'
    })
  }
  return row
}

const recordAutomationRun = async (
  params: RecordAutomationRunParams,
  executor: QueryExecutor
): Promise<string> => {
  const runId = crypto.randomUUID()
  await executor.execute(
    `INSERT INTO automation_runs (
       id, rule_id, workspace_id, board_id, card_id, status, details_json, executed_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
    [
      runId,
      params.ruleId,
      params.workspaceId,
      params.boardId,
      params.cardId,
      params.status,
      params.details ? JSON.stringify(params.details) : null
    ]
  )
  return runId
}

const insertBulkNotifications = async (
  recipients: string[],
  payload: AutomationNotificationPayload,
  executor: QueryExecutor
): Promise<void> => {
  const uniqueRecipients = Array.from(new Set(recipients)).slice(0, maxNotifyRecipients)
  if (uniqueRecipients.length === 0) {
    return
  }

  const placeholders: string[] = []
  const values: SqlParamValue[] = []
  for (const userId of uniqueRecipients) {
    placeholders.push('(?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, UTC_TIMESTAMP(3))')
    values.push(
      crypto.randomUUID(),
      userId,
      payload.actorId,
      payload.eventType,
      payload.entityType,
      payload.entityId,
      payload.title.slice(0, 255),
      payload.body,
      payload.linkPath.slice(0, 500)
    )
  }

  await executor.execute(
    `INSERT INTO notifications (
       id, user_id, actor_id, event_type, entity_type, entity_id,
       title, body, link_path, is_read, read_at, created_at
     ) VALUES ${placeholders.join(', ')}`,
    values
  )
}

const pauseRulesAndNotifyQuotaExceeded = async (
  params: PauseRulesQuotaParams,
  executor: QueryExecutor
): Promise<string> => {
  const [updateResult] = await executor.execute<ResultSetHeader>(
    `UPDATE automation_rules
     SET is_paused_by_quota = 1, updated_at = UTC_TIMESTAMP(3)
     WHERE board_id = ? AND is_active = 1 AND is_paused_by_quota = 0`,
    [params.boardId]
  )

  const runId = await recordAutomationRun(
    {
      ruleId: params.ruleId,
      workspaceId: params.workspaceId,
      boardId: params.boardId,
      cardId: params.cardId,
      status: 'quota_blocked',
      details: {
        reason: 'monthly_quota_exceeded',
        usedThisMonth: params.usedThisMonth,
        monthlyLimit: params.monthlyLimit
      }
    },
    executor
  )

  if ((updateResult.affectedRows ?? 0) > 0) {
    const [wsAdmins] = await executor.execute<AutomationUserIdRow[]>(
      `SELECT user_id
       FROM workspace_members
       WHERE workspace_id = ? AND role IN ('owner', 'admin')
       LIMIT ${maxNotifyRecipients}`,
      [params.workspaceId]
    )
    const [boardAdmins] = await executor.execute<AutomationUserIdRow[]>(
      `SELECT user_id
       FROM board_members
       WHERE board_id = ? AND role = 'admin'
       LIMIT ${maxNotifyRecipients}`,
      [params.boardId]
    )

    const adminIds = [
      ...(Array.isArray(wsAdmins) ? wsAdmins.map(row => row.user_id) : []),
      ...(Array.isArray(boardAdmins) ? boardAdmins.map(row => row.user_id) : [])
    ]

    await insertBulkNotifications(
      adminIds,
      {
        actorId: params.actorId,
        eventType: 'automation_paused_quota',
        entityType: 'board',
        entityId: params.boardId,
        title: `Automatizaciones pausadas en "${params.boardTitle}"`,
        body: `Se alcanzó la cuota mensual de ${params.monthlyLimit} ejecuciones. Actualiza el plan para reactivarlas.`,
        linkPath: `/boards/${params.boardId}/automations`
      },
      executor
    )
  }

  return runId
}

export const evaluateAutomationConditions = (
  conditions: AutomationCondition[],
  card: AutomationCardSnapshotRow | null,
  cardLabelIds: Set<string>
): boolean => {
  if (conditions.length === 0) {
    return true
  }
  if (!card) {
    return false
  }

  for (const condition of conditions) {
    if (condition.type === 'listIdEquals' && card.list_id !== condition.listId) {
      return false
    }
    if (condition.type === 'hasLabelId' && !cardLabelIds.has(condition.labelId)) {
      return false
    }
    if (
      condition.type === 'titleContains' &&
      !card.title.toLowerCase().includes(condition.text.toLowerCase())
    ) {
      return false
    }
    if (condition.type === 'isDoneEquals' && (card.is_done === 1) !== condition.value) {
      return false
    }
    if (condition.type === 'hasDueDate' && (card.due_date !== null) !== condition.value) {
      return false
    }
  }

  return true
}

const sortListCardsInternal = async (
  boardId: string,
  listId: string,
  sortBy: AutomationSortBy,
  direction: AutomationSortDirection,
  executor: QueryExecutor
): Promise<number> => {
  const [listRows] = await executor.execute<AutomationIdRow[]>(
    'SELECT id FROM lists WHERE id = ? AND board_id = ? AND is_archived = 0 LIMIT 1',
    [listId, boardId]
  )
  if (!listRows[0]) {
    return 0
  }

  const queryParams: SqlParamValue[] = []
  let votesJoin = ''
  let votesSelect = '0 AS votes_count'

  if (sortBy === 'votes') {
    votesSelect = 'COALESCE(v.votes_count, 0) AS votes_count'
    votesJoin = `LEFT JOIN (
       SELECT cv.card_id, COUNT(*) AS votes_count
       FROM card_votes cv
       INNER JOIN cards cvc ON cvc.id = cv.card_id
       WHERE cvc.list_id = ? AND cvc.is_archived = 0
       GROUP BY cv.card_id
     ) v ON v.card_id = c.id`
    queryParams.push(listId)
  }
  queryParams.push(listId)

  const [cardRows] = await executor.execute<AutomationSortCardRow[]>(
    `SELECT c.id, c.title, c.created_at, c.due_date, ${votesSelect}
     FROM cards c
     ${votesJoin}
     WHERE c.list_id = ? AND c.is_archived = 0
     LIMIT ${maxSortCardsPerRun}`,
    queryParams
  )

  if (!Array.isArray(cardRows) || cardRows.length === 0) {
    return 0
  }

  const multiplier = direction === 'desc' ? -1 : 1
  const compareNullableTimes = (a: Date | string | null, b: Date | string | null): number => {
    const timeA = a ? new Date(a).getTime() : null
    const timeB = b ? new Date(b).getTime() : null
    if (timeA === null && timeB === null) {
      return 0
    }
    if (timeA === null) {
      return 1
    }
    if (timeB === null) {
      return -1
    }
    return (timeA - timeB) * multiplier
  }

  const sorted = [...cardRows].sort((a, b) => {
    if (sortBy === 'title') {
      return a.title.localeCompare(b.title, 'es', { sensitivity: 'base' }) * multiplier
    }
    if (sortBy === 'created_at') {
      return compareNullableTimes(a.created_at, b.created_at)
    }
    if (sortBy === 'due_date') {
      return compareNullableTimes(a.due_date, b.due_date)
    }
    return (Number(a.votes_count) - Number(b.votes_count)) * multiplier
  })

  const orderedIds = sorted.map(row => row.id)
  const caseSegments: string[] = []
  const updateParams: SqlParamValue[] = []

  orderedIds.forEach((cardId, idx) => {
    caseSegments.push('WHEN ? THEN ?')
    updateParams.push(cardId, (idx + 1) * defaultPositionStep)
  })
  updateParams.push(listId, ...orderedIds)

  await executor.execute(
    `UPDATE cards
     SET position = CASE id ${caseSegments.join(' ')} END,
         updated_at = UTC_TIMESTAMP(3)
     WHERE list_id = ? AND is_archived = 0 AND id IN (${buildInPlaceholders(orderedIds.length)})`,
    updateParams
  )

  return orderedIds.length
}

const executeAutomationActions = async (
  params: ExecuteAutomationActionsParams,
  executor: QueryExecutor
): Promise<string[]> => {
  const executedActions: string[] = []
  const { rule, boardId, workspaceId, card, cardLabelIds, actorId } = params

  for (const action of rule.actions) {
    if (action.type === 'move_card_to_list') {
      if (!card) {
        continue
      }
      const [listRows] = await executor.execute<AutomationIdRow[]>(
        'SELECT id FROM lists WHERE id = ? AND board_id = ? AND is_archived = 0 LIMIT 1',
        [action.listId, boardId]
      )
      if (!listRows[0]) {
        continue
      }
      const [posRows] = await executor.execute<AutomationCountRow[]>(
        'SELECT COALESCE(MAX(position), 0) AS total FROM cards WHERE list_id = ? AND is_archived = 0 LIMIT 1',
        [action.listId]
      )
      const nextPosition = Number(posRows[0]?.total ?? 0) + defaultPositionStep
      await executor.execute(
        `UPDATE cards
         SET list_id = ?, position = ?, version = version + 1, updated_at = UTC_TIMESTAMP(3)
         WHERE id = ? AND board_id = ?`,
        [action.listId, nextPosition, card.id, boardId]
      )
      card.list_id = action.listId
      executedActions.push('move_card_to_list')
      continue
    }

    if (action.type === 'add_label') {
      if (!card) {
        continue
      }
      const [labelRows] = await executor.execute<AutomationIdRow[]>(
        'SELECT id FROM labels WHERE id = ? AND board_id = ? LIMIT 1',
        [action.labelId, boardId]
      )
      if (!labelRows[0]) {
        continue
      }
      await executor.execute('INSERT IGNORE INTO card_labels (card_id, label_id) VALUES (?, ?)', [
        card.id,
        action.labelId
      ])
      cardLabelIds.add(action.labelId)
      executedActions.push('add_label')
      continue
    }

    if (action.type === 'assign_member') {
      if (!card) {
        continue
      }
      const [memberRows] = await executor.execute<AutomationUserIdRow[]>(
        `SELECT u.id AS user_id
         FROM users u
         LEFT JOIN board_members bm ON bm.user_id = u.id AND bm.board_id = ?
         LEFT JOIN workspace_members wm ON wm.user_id = u.id AND wm.workspace_id = ?
         WHERE u.id = ? AND (bm.user_id IS NOT NULL OR wm.user_id IS NOT NULL)
         LIMIT 1`,
        [boardId, workspaceId, action.userId]
      )
      if (!memberRows[0]) {
        continue
      }
      await executor.execute(
        'INSERT IGNORE INTO card_members (card_id, user_id, assigned_at) VALUES (?, ?, UTC_TIMESTAMP(3))',
        [card.id, action.userId]
      )
      executedActions.push('assign_member')
      continue
    }

    if (action.type === 'set_due_in_days') {
      if (!card) {
        continue
      }
      const dueDate = new Date(Date.now() + action.days * millisecondsPerDay)
      await executor.execute(
        `UPDATE cards
         SET due_date = ?, version = version + 1, updated_at = UTC_TIMESTAMP(3)
         WHERE id = ? AND board_id = ?`,
        [dueDate, card.id, boardId]
      )
      card.due_date = dueDate
      executedActions.push('set_due_in_days')
      continue
    }

    if (action.type === 'mark_done') {
      if (!card) {
        continue
      }
      const doneFlag = action.value ?? true
      await executor.execute(
        `UPDATE cards
         SET is_done = ?, done_at = ${doneFlag ? 'UTC_TIMESTAMP(3)' : 'NULL'},
             version = version + 1, updated_at = UTC_TIMESTAMP(3)
         WHERE id = ? AND board_id = ?`,
        [doneFlag ? 1 : 0, card.id, boardId]
      )
      card.is_done = doneFlag ? 1 : 0
      executedActions.push('mark_done')
      continue
    }

    if (action.type === 'sort_list') {
      const targetListId = action.listId ?? rule.triggerConfig.listId ?? card?.list_id
      if (!targetListId) {
        continue
      }
      await sortListCardsInternal(
        boardId,
        targetListId,
        action.sortBy,
        action.direction ?? 'asc',
        executor
      )
      executedActions.push('sort_list')
      continue
    }

    if (action.type === 'add_checklist') {
      if (!card) {
        continue
      }
      const checklistId = crypto.randomUUID()
      const [posRows] = await executor.execute<AutomationCountRow[]>(
        'SELECT COALESCE(MAX(position), 0) AS total FROM checklists WHERE card_id = ? LIMIT 1',
        [card.id]
      )
      const checklistPosition = Number(posRows[0]?.total ?? 0) + defaultPositionStep
      await executor.execute(
        `INSERT INTO checklists (id, card_id, title, position, created_at)
         VALUES (?, ?, ?, ?, UTC_TIMESTAMP(3))`,
        [checklistId, card.id, action.title.trim().slice(0, 180), checklistPosition]
      )

      const cleanItems = (action.items ?? [])
        .map(item => item.trim())
        .filter(item => item.length > 0)
        .slice(0, maxChecklistItemsPerAction)

      if (cleanItems.length > 0) {
        const placeholders: string[] = []
        const itemParams: SqlParamValue[] = []
        cleanItems.forEach((itemTitle, idx) => {
          placeholders.push('(?, ?, ?, 0, ?, NULL, NULL, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))')
          itemParams.push(
            crypto.randomUUID(),
            checklistId,
            itemTitle.slice(0, 255),
            (idx + 1) * defaultPositionStep
          )
        })
        await executor.execute(
          `INSERT INTO checklist_items (
             id, checklist_id, title, is_completed, position, assignee_id, due_date, created_at, updated_at
           ) VALUES ${placeholders.join(', ')}`,
          itemParams
        )
      }
      executedActions.push('add_checklist')
      continue
    }

    if (action.type === 'notify_members') {
      let recipients: string[] = []
      if (action.userIds && action.userIds.length > 0) {
        const candidateIds = Array.from(new Set(action.userIds)).slice(0, maxNotifyRecipients)
        const [validRows] = await executor.execute<AutomationUserIdRow[]>(
          `SELECT u.id AS user_id
           FROM users u
           LEFT JOIN board_members bm ON bm.user_id = u.id AND bm.board_id = ?
           LEFT JOIN workspace_members wm ON wm.user_id = u.id AND wm.workspace_id = ?
           WHERE u.id IN (${buildInPlaceholders(candidateIds.length)})
             AND (bm.user_id IS NOT NULL OR wm.user_id IS NOT NULL)
           LIMIT ${candidateIds.length}`,
          [boardId, workspaceId, ...candidateIds]
        )
        recipients = Array.isArray(validRows) ? validRows.map(row => row.user_id) : []
      } else if (card) {
        const [cardMemberRows] = await executor.execute<AutomationUserIdRow[]>(
          `SELECT user_id FROM card_members WHERE card_id = ? LIMIT ${maxNotifyRecipients}`,
          [card.id]
        )
        recipients = Array.isArray(cardMemberRows) ? cardMemberRows.map(row => row.user_id) : []
      }

      if (recipients.length === 0) {
        const [boardMemberRows] = await executor.execute<AutomationUserIdRow[]>(
          `SELECT user_id FROM board_members WHERE board_id = ? LIMIT ${maxNotifyRecipients}`,
          [boardId]
        )
        recipients = Array.isArray(boardMemberRows) ? boardMemberRows.map(row => row.user_id) : []
      }

      await insertBulkNotifications(
        recipients,
        {
          actorId,
          eventType: 'automation_notification',
          entityType: card ? 'card' : 'board',
          entityId: card ? card.id : boardId,
          title: `Automatización: ${rule.name}`,
          body: action.message,
          linkPath: card ? `/boards/${boardId}/cards/${card.id}` : `/boards/${boardId}`
        },
        executor
      )
      executedActions.push('notify_members')
    }
  }

  return executedActions
}

const loadCardSnapshot = async (
  cardId: string,
  boardId: string,
  executor: QueryExecutor
): Promise<LoadedAutomationCardSnapshot | null> => {
  const [cardRows] = await executor.execute<AutomationCardSnapshotRow[]>(
    `SELECT id, board_id, list_id, title, is_done, due_date, is_archived
     FROM cards
     WHERE id = ? AND board_id = ?
     LIMIT 1`,
    [cardId, boardId]
  )
  const card = Array.isArray(cardRows) ? cardRows[0] : undefined
  if (!card) {
    return null
  }

  const [labelRows] = await executor.execute<AutomationCardLabelRow[]>(
    'SELECT label_id FROM card_labels WHERE card_id = ? LIMIT 100',
    [cardId]
  )
  const labelIds = new Set(Array.isArray(labelRows) ? labelRows.map(row => row.label_id) : [])
  return { card, labelIds }
}

const matchesEventTriggerConfig = (
  rule: AutomationRuleItem,
  event: BoardAutomationEvent,
  card: AutomationCardSnapshotRow
): boolean => {
  if (
    (event.triggerType === 'card_added_to_list' || event.triggerType === 'card_moved_to_list') &&
    rule.triggerConfig.listId
  ) {
    const activeListId = event.listId ?? card.list_id
    return activeListId === rule.triggerConfig.listId
  }

  if (event.triggerType === 'card_label_added' && rule.triggerConfig.labelId) {
    return event.labelId === rule.triggerConfig.labelId
  }

  if (event.triggerType === 'card_due_soon') {
    if (!card.due_date || card.is_done === 1) {
      return false
    }
    const withinHours = rule.triggerConfig.withinHours ?? defaultDueSoonHours
    const diffMs = new Date(card.due_date).getTime() - Date.now()
    return diffMs >= 0 && diffMs <= withinHours * millisecondsPerHour
  }

  return true
}

export const listBoardAutomations = async (
  boardId: string,
  user: AuthUser,
  deps?: AutomationServiceDependencies
): Promise<BoardAutomationsResponse> => {
  const pool = deps?.pool ?? getPool()
  const access = await assertBoardAccess(boardId, user, undefined, pool)

  const [ruleRows] = await pool.execute<AutomationRuleRow[]>(
    `SELECT id, board_id, name, trigger_type, trigger_config_json, conditions_json,
            actions_json, is_active, is_paused_by_quota, created_by, created_at, updated_at
     FROM automation_rules
     WHERE board_id = ?
     ORDER BY created_at DESC
     LIMIT ${maxRulesPerBoard}`,
    [boardId]
  )

  const usedThisMonth = await countWorkspaceMonthlyAutomationRuns(access.workspace.id, pool)

  const [runRows] = await pool.execute<AutomationRunRow[]>(
    `SELECT id, rule_id, workspace_id, board_id, card_id, status, details_json, executed_at
     FROM automation_runs
     WHERE board_id = ?
     ORDER BY executed_at DESC
     LIMIT ${maxRecentRuns}`,
    [boardId]
  )

  return {
    rules: ruleRows.map(mapRuleRow),
    quota: buildQuotaStatus(access.workspace.planTier, usedThisMonth),
    recentRuns: runRows.map(mapRunRow)
  }
}

export const createAutomationRule = async (
  boardId: string,
  user: AuthUser,
  input: CreateAutomationRuleInput,
  deps?: AutomationServiceDependencies
): Promise<AutomationRuleItem> => {
  const pool = deps?.pool ?? getPool()
  const access = await assertBoardWriteAccess(boardId, user, undefined, pool)

  const [countRows] = await pool.execute<AutomationCountRow[]>(
    'SELECT COUNT(*) AS total FROM automation_rules WHERE board_id = ? LIMIT 1',
    [boardId]
  )
  if (Number(countRows[0]?.total ?? 0) >= maxRulesPerBoard) {
    throw new AppError({
      statusCode: 400,
      code: 'AUTOMATION_RULES_LIMIT_REACHED',
      message: `Cada tablero puede tener como máximo ${maxRulesPerBoard} reglas de automatización.`
    })
  }

  const triggerConfig = input.triggerConfig ?? {}
  const conditions = input.conditions ?? []
  await assertRuleReferencesBelongToBoard(
    boardId,
    input.triggerType,
    triggerConfig,
    conditions,
    input.actions,
    pool
  )

  const ruleId = crypto.randomUUID()
  const isActive = input.isActive ?? true

  await pool.execute(
    `INSERT INTO automation_rules (
       id, board_id, name, trigger_type, trigger_config_json, conditions_json,
       actions_json, is_active, is_paused_by_quota, created_by, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [
      ruleId,
      boardId,
      input.name.trim(),
      input.triggerType,
      JSON.stringify(triggerConfig),
      JSON.stringify(conditions),
      JSON.stringify(input.actions),
      isActive ? 1 : 0,
      user.id
    ]
  )

  await recordActivityLog(
    {
      workspaceId: access.workspace.id,
      boardId,
      actorId: user.id,
      actionType: 'automation.created',
      summary: `${user.fullName} creó la regla de automatización "${input.name.trim()}".`,
      metadata: { ruleId, triggerType: input.triggerType }
    },
    pool
  )

  const created = await getRuleRowOrThrow(ruleId, pool)
  return mapRuleRow(created)
}

export const updateAutomationRule = async (
  ruleId: string,
  user: AuthUser,
  input: UpdateAutomationRuleInput,
  deps?: AutomationServiceDependencies
): Promise<AutomationRuleItem> => {
  const pool = deps?.pool ?? getPool()
  const existingRow = await getRuleRowOrThrow(ruleId, pool)
  const access = await assertBoardWriteAccess(existingRow.board_id, user, undefined, pool)
  const existing = mapRuleRow(existingRow)

  const nextTriggerType = input.triggerType ?? existing.triggerType
  const nextTriggerConfig = input.triggerConfig ?? existing.triggerConfig
  const nextConditions = input.conditions ?? existing.conditions
  const nextActions = input.actions ?? existing.actions

  await assertRuleReferencesBelongToBoard(
    existingRow.board_id,
    nextTriggerType,
    nextTriggerConfig,
    nextConditions,
    nextActions,
    pool
  )

  const setClauses: string[] = []
  const params: SqlParamValue[] = []

  if (input.name !== undefined) {
    setClauses.push('name = ?')
    params.push(input.name.trim())
  }
  if (input.triggerType !== undefined) {
    setClauses.push('trigger_type = ?')
    params.push(input.triggerType)
  }
  if (input.triggerConfig !== undefined) {
    setClauses.push('trigger_config_json = ?')
    params.push(JSON.stringify(input.triggerConfig))
  }
  if (input.conditions !== undefined) {
    setClauses.push('conditions_json = ?')
    params.push(JSON.stringify(input.conditions))
  }
  if (input.actions !== undefined) {
    setClauses.push('actions_json = ?')
    params.push(JSON.stringify(input.actions))
  }
  if (input.isActive !== undefined) {
    setClauses.push('is_active = ?')
    params.push(input.isActive ? 1 : 0)
    if (input.isActive && existing.isPausedByQuota) {
      const usedThisMonth = await countWorkspaceMonthlyAutomationRuns(access.workspace.id, pool)
      const quota = evaluateQuotaAccess(
        access.workspace.planTier,
        'automationRunsPerMonth',
        usedThisMonth,
        1
      )
      if (quota.allowed) {
        setClauses.push('is_paused_by_quota = 0')
      }
    }
  }

  if (setClauses.length === 0) {
    return existing
  }

  setClauses.push('updated_at = UTC_TIMESTAMP(3)')
  params.push(ruleId)

  await pool.execute(`UPDATE automation_rules SET ${setClauses.join(', ')} WHERE id = ?`, params)

  const updated = await getRuleRowOrThrow(ruleId, pool)
  return mapRuleRow(updated)
}

export const deleteAutomationRule = async (
  ruleId: string,
  user: AuthUser,
  deps?: AutomationServiceDependencies
): Promise<DeleteAutomationRuleResult> => {
  const pool = deps?.pool ?? getPool()
  const existingRow = await getRuleRowOrThrow(ruleId, pool)
  const access = await assertBoardWriteAccess(existingRow.board_id, user, undefined, pool)

  await pool.execute('DELETE FROM automation_rules WHERE id = ?', [ruleId])

  await recordActivityLog(
    {
      workspaceId: access.workspace.id,
      boardId: existingRow.board_id,
      actorId: user.id,
      actionType: 'automation.deleted',
      summary: `${user.fullName} eliminó la regla de automatización "${existingRow.name}".`,
      metadata: { ruleId }
    },
    pool
  )

  return { id: ruleId, deleted: true }
}

export const runAutomationRule = async (
  ruleId: string,
  user: AuthUser,
  input?: RunAutomationInput,
  deps?: AutomationServiceDependencies
): Promise<RunAutomationResult> => {
  const pool = deps?.pool ?? getPool()
  const ruleRow = await getRuleRowOrThrow(ruleId, pool)
  const access = await assertBoardWriteAccess(ruleRow.board_id, user, undefined, pool)
  const rule = mapRuleRow(ruleRow)

  if (!rule.isActive) {
    throw new AppError({
      statusCode: 409,
      code: 'AUTOMATION_RULE_INACTIVE',
      message: 'La regla de automatización está desactivada.'
    })
  }

  const usedThisMonth = await countWorkspaceMonthlyAutomationRuns(access.workspace.id, pool)
  const quota = evaluateQuotaAccess(
    access.workspace.planTier,
    'automationRunsPerMonth',
    usedThisMonth,
    1
  )

  if (!quota.allowed) {
    await pauseRulesAndNotifyQuotaExceeded(
      {
        ruleId: rule.id,
        boardId: access.board.id,
        boardTitle: access.board.title,
        workspaceId: access.workspace.id,
        cardId: input?.cardId ?? null,
        actorId: user.id,
        monthlyLimit: quota.limit ?? 0,
        usedThisMonth
      },
      pool
    )
    throw new AppError({
      statusCode: 403,
      code: 'AUTOMATION_QUOTA_EXCEEDED',
      message: 'Se alcanzó el límite mensual de ejecuciones de automatización del plan actual.',
      requiredPlan: quota.requiredPlan ?? 'standard'
    })
  }

  let cardSnapshot: AutomationCardSnapshotRow | null = null
  let cardLabelIds = new Set<string>()
  if (input?.cardId) {
    const loaded = await loadCardSnapshot(input.cardId, rule.boardId, pool)
    if (!loaded) {
      throw new AppError({
        statusCode: 404,
        code: 'CARD_NOT_FOUND',
        message: 'La tarjeta indicada no pertenece a este tablero.'
      })
    }
    cardSnapshot = loaded.card
    cardLabelIds = loaded.labelIds
  }

  if (rule.triggerType === 'card_button' && !cardSnapshot) {
    throw new AppError({
      statusCode: 400,
      code: 'CARD_ID_REQUIRED',
      message: 'Los botones de tarjeta requieren indicar la tarjeta objetivo.'
    })
  }

  const conditionsPassed = evaluateAutomationConditions(rule.conditions, cardSnapshot, cardLabelIds)
  if (!conditionsPassed) {
    const runId = await recordAutomationRun(
      {
        ruleId: rule.id,
        workspaceId: access.workspace.id,
        boardId: access.board.id,
        cardId: cardSnapshot?.id ?? null,
        status: 'skipped',
        details: { reason: 'conditions_not_met' }
      },
      pool
    )
    return {
      ruleId: rule.id,
      runId,
      status: 'skipped',
      executedActions: [],
      skippedReason: 'Las condiciones de la regla no se cumplieron.'
    }
  }

  const executedActions = await executeAutomationActions(
    {
      rule,
      workspaceId: access.workspace.id,
      boardId: access.board.id,
      card: cardSnapshot,
      cardLabelIds,
      actorId: user.id
    },
    pool
  )

  const runId = await recordAutomationRun(
    {
      ruleId: rule.id,
      workspaceId: access.workspace.id,
      boardId: access.board.id,
      cardId: cardSnapshot?.id ?? null,
      status: 'success',
      details: { executedActions, mode: 'manual' }
    },
    pool
  )

  return {
    ruleId: rule.id,
    runId,
    status: 'success',
    executedActions
  }
}

export const runScheduledBoardAutomations = async (
  boardId: string,
  user: AuthUser,
  input?: RunScheduledAutomationsInput,
  deps?: AutomationServiceDependencies
): Promise<RunScheduledAutomationsResult> => {
  const pool = deps?.pool ?? getPool()
  const access = await assertBoardWriteAccess(boardId, user, undefined, pool)

  const [ruleRows] = await pool.execute<AutomationRuleRow[]>(
    `SELECT id, board_id, name, trigger_type, trigger_config_json, conditions_json,
            actions_json, is_active, is_paused_by_quota, created_by, created_at, updated_at
     FROM automation_rules
     WHERE board_id = ?
       AND is_active = 1
       AND is_paused_by_quota = 0
       AND trigger_type IN ('schedule_daily_sort', 'schedule_weekly_monday_sort')
     ORDER BY created_at ASC
     LIMIT ${maxRulesPerBoard}`,
    [boardId]
  )

  const referenceDate = input?.nowUtc ?? new Date()
  const isMondayUtc = referenceDate.getUTCDay() === 1
  const respectWeekday = input?.respectWeekday ?? false
  const resolvedActorId =
    input?.actorId !== undefined
      ? input.actorId
      : user.id === systemSchedulerUserId
        ? null
        : user.id

  let usedThisMonth = await countWorkspaceMonthlyAutomationRuns(access.workspace.id, pool)
  let executedCount = 0
  let skippedCount = 0
  let pausedByQuota = false
  const results: RunAutomationResult[] = []

  for (const row of ruleRows) {
    const rule = mapRuleRow(row)

    if (respectWeekday && rule.triggerType === 'schedule_weekly_monday_sort' && !isMondayUtc) {
      skippedCount += 1
      continue
    }

    const quota = evaluateQuotaAccess(
      access.workspace.planTier,
      'automationRunsPerMonth',
      usedThisMonth,
      1
    )

    if (!quota.allowed) {
      const blockedRunId = await pauseRulesAndNotifyQuotaExceeded(
        {
          ruleId: rule.id,
          boardId: access.board.id,
          boardTitle: access.board.title,
          workspaceId: access.workspace.id,
          cardId: null,
          actorId: resolvedActorId,
          monthlyLimit: quota.limit ?? 0,
          usedThisMonth
        },
        pool
      )
      pausedByQuota = true
      results.push({
        ruleId: rule.id,
        runId: blockedRunId,
        status: 'quota_blocked',
        executedActions: []
      })
      break
    }

    const effectiveActions: AutomationAction[] =
      rule.actions.length > 0
        ? rule.actions
        : rule.triggerConfig.listId && rule.triggerConfig.sortBy
          ? [
              {
                type: 'sort_list',
                listId: rule.triggerConfig.listId,
                sortBy: rule.triggerConfig.sortBy,
                direction: rule.triggerConfig.direction ?? 'asc'
              }
            ]
          : []

    const executedActions = await executeAutomationActions(
      {
        rule: { ...rule, actions: effectiveActions },
        workspaceId: access.workspace.id,
        boardId: access.board.id,
        card: null,
        cardLabelIds: new Set<string>(),
        actorId: resolvedActorId
      },
      pool
    )

    const runId = await recordAutomationRun(
      {
        ruleId: rule.id,
        workspaceId: access.workspace.id,
        boardId: access.board.id,
        cardId: null,
        status: 'success',
        details: { executedActions, mode: 'scheduled' }
      },
      pool
    )

    usedThisMonth += 1
    executedCount += 1
    results.push({
      ruleId: rule.id,
      runId,
      status: 'success',
      executedActions
    })
  }

  return {
    boardId,
    executedCount,
    skippedCount,
    pausedByQuota,
    results
  }
}

export const triggerBoardAutomations = async (
  event: BoardAutomationEvent,
  deps?: AutomationServiceDependencies
): Promise<TriggerAutomationsSummary> => {
  if (event.isAutomatedExecution) {
    return { executedCount: 0, skippedCount: 0, pausedByQuota: false }
  }

  try {
    const pool = deps?.pool ?? getPool()

    const [ruleRows] = await pool.execute<AutomationRuleRow[]>(
      `SELECT id, board_id, name, trigger_type, trigger_config_json, conditions_json,
              actions_json, is_active, is_paused_by_quota, created_by, created_at, updated_at
       FROM automation_rules
       WHERE board_id = ?
         AND trigger_type = ?
         AND is_active = 1
         AND is_paused_by_quota = 0
       ORDER BY created_at ASC
       LIMIT 50`,
      [event.boardId, event.triggerType]
    )

    if (!Array.isArray(ruleRows) || ruleRows.length === 0) {
      return { executedCount: 0, skippedCount: 0, pausedByQuota: false }
    }

    const [planRows] = await pool.execute<AutomationWorkspacePlanRow[]>(
      `SELECT b.workspace_id, b.title AS board_title, w.plan_tier
       FROM boards b
       INNER JOIN workspaces w ON w.id = b.workspace_id
       WHERE b.id = ?
       LIMIT 1`,
      [event.boardId]
    )
    const boardPlan = Array.isArray(planRows) ? planRows[0] : undefined
    if (!boardPlan) {
      return { executedCount: 0, skippedCount: 0, pausedByQuota: false }
    }

    const loadedCard = await loadCardSnapshot(event.cardId, event.boardId, pool)
    if (!loadedCard) {
      return { executedCount: 0, skippedCount: 0, pausedByQuota: false }
    }

    let usedThisMonth = await countWorkspaceMonthlyAutomationRuns(boardPlan.workspace_id, pool)
    let executedCount = 0
    let skippedCount = 0
    let pausedByQuota = false

    for (const row of ruleRows) {
      const rule = mapRuleRow(row)

      if (!matchesEventTriggerConfig(rule, event, loadedCard.card)) {
        skippedCount += 1
        continue
      }

      const conditionsPassed = evaluateAutomationConditions(
        rule.conditions,
        loadedCard.card,
        loadedCard.labelIds
      )
      if (!conditionsPassed) {
        skippedCount += 1
        continue
      }

      const quota = evaluateQuotaAccess(
        boardPlan.plan_tier,
        'automationRunsPerMonth',
        usedThisMonth,
        1
      )

      if (!quota.allowed) {
        await pauseRulesAndNotifyQuotaExceeded(
          {
            ruleId: rule.id,
            boardId: event.boardId,
            boardTitle: boardPlan.board_title,
            workspaceId: boardPlan.workspace_id,
            cardId: loadedCard.card.id,
            actorId: event.actorId ?? null,
            monthlyLimit: quota.limit ?? 0,
            usedThisMonth
          },
          pool
        )
        pausedByQuota = true
        break
      }

      try {
        const executedActions = await executeAutomationActions(
          {
            rule,
            workspaceId: boardPlan.workspace_id,
            boardId: event.boardId,
            card: loadedCard.card,
            cardLabelIds: loadedCard.labelIds,
            actorId: event.actorId ?? null
          },
          pool
        )

        await recordAutomationRun(
          {
            ruleId: rule.id,
            workspaceId: boardPlan.workspace_id,
            boardId: event.boardId,
            cardId: loadedCard.card.id,
            status: 'success',
            details: { executedActions, triggerType: event.triggerType }
          },
          pool
        )
        usedThisMonth += 1
        executedCount += 1
      } catch {
        await recordAutomationRun(
          {
            ruleId: rule.id,
            workspaceId: boardPlan.workspace_id,
            boardId: event.boardId,
            cardId: loadedCard.card.id,
            status: 'failed',
            details: { triggerType: event.triggerType }
          },
          pool
        )
        usedThisMonth += 1
      }
    }

    return { executedCount, skippedCount, pausedByQuota }
  } catch {
    return { executedCount: 0, skippedCount: 0, pausedByQuota: false }
  }
}

export const startAutomationScheduler = (
  deps?: AutomationServiceDependencies,
  intervalMs = defaultSchedulerIntervalMs
): AutomationSchedulerHandle => {
  const timer = setInterval(() => {
    void (async () => {
      try {
        const pool = deps?.pool ?? getPool()
        const [boards] = await pool.execute<AutomationBoardSummaryRow[]>(
          `SELECT DISTINCT b.id, b.workspace_id
           FROM automation_rules ar
           INNER JOIN boards b ON b.id = ar.board_id
           WHERE b.is_closed = 0
             AND ar.is_active = 1
             AND ar.is_paused_by_quota = 0
             AND ar.trigger_type IN ('schedule_daily_sort', 'schedule_weekly_monday_sort')
           LIMIT 100`
        )
        const systemActor: AuthUser = {
          id: systemSchedulerUserId,
          email: 'scheduler@local.invalid',
          username: 'scheduler',
          fullName: 'Programador automático',
          avatarUrl: null,
          role: 'admin',
          isActive: true,
          hasPassword: false,
          googleLinked: false
        }
        for (const board of boards) {
          await runScheduledBoardAutomations(
            board.id,
            systemActor,
            { respectWeekday: true, nowUtc: new Date(), actorId: null },
            deps
          )
        }
      } catch {
        // Silencia errores transitorios del ciclo programado
      }
    })()
  }, intervalMs)

  if (typeof timer.unref === 'function') {
    timer.unref()
  }

  return {
    stop: () => {
      clearInterval(timer)
    }
  }
}
