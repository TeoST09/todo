import type { Pool, RowDataPacket } from 'mysql2/promise'
import type { AppConfig } from '@/types/config'
import type { PlanTier } from '@/types/plan'

export type AutomationTriggerType =
  | 'card_added_to_list'
  | 'card_moved_to_list'
  | 'card_marked_done'
  | 'card_label_added'
  | 'card_due_soon'
  | 'schedule_daily_sort'
  | 'schedule_weekly_monday_sort'
  | 'card_button'
  | 'board_button'

export type AutomationEventTriggerType =
  | 'card_added_to_list'
  | 'card_moved_to_list'
  | 'card_marked_done'
  | 'card_label_added'
  | 'card_due_soon'

export type AutomationScheduleTriggerType = 'schedule_daily_sort' | 'schedule_weekly_monday_sort'

export type AutomationSortBy = 'created_at' | 'title' | 'due_date' | 'votes'

export type AutomationSortDirection = 'asc' | 'desc'

export interface AutomationTriggerConfig {
  listId?: string
  labelId?: string
  sortBy?: AutomationSortBy
  direction?: AutomationSortDirection
  withinHours?: number
  buttonLabel?: string
  buttonColor?: string
}

export type AutomationCondition =
  | {
      type: 'listIdEquals'
      listId: string
    }
  | {
      type: 'hasLabelId'
      labelId: string
    }
  | {
      type: 'titleContains'
      text: string
    }
  | {
      type: 'isDoneEquals'
      value: boolean
    }
  | {
      type: 'hasDueDate'
      value: boolean
    }

export type AutomationAction =
  | {
      type: 'move_card_to_list'
      listId: string
    }
  | {
      type: 'add_label'
      labelId: string
    }
  | {
      type: 'assign_member'
      userId: string
    }
  | {
      type: 'set_due_in_days'
      days: number
    }
  | {
      type: 'mark_done'
      value?: boolean
    }
  | {
      type: 'sort_list'
      listId?: string
      sortBy: AutomationSortBy
      direction?: AutomationSortDirection
    }
  | {
      type: 'add_checklist'
      title: string
      items?: string[]
    }
  | {
      type: 'notify_members'
      message: string
      userIds?: string[]
    }

export type AutomationRunStatus = 'success' | 'skipped' | 'failed' | 'quota_blocked'

export interface AutomationRuleItem {
  id: string
  boardId: string
  name: string
  triggerType: AutomationTriggerType
  triggerConfig: AutomationTriggerConfig
  conditions: AutomationCondition[]
  actions: AutomationAction[]
  isActive: boolean
  isPausedByQuota: boolean
  createdBy: string | null
  createdAt: string
  updatedAt: string
}

export interface AutomationRunItem {
  id: string
  ruleId: string
  workspaceId: string
  boardId: string
  cardId: string | null
  status: AutomationRunStatus
  details: Record<string, unknown> | null
  executedAt: string
}

export interface AutomationQuotaStatus {
  automationRunsThisMonth: number
  monthlyLimit: number | null
  remaining: number | null
  isUnlimited: boolean
  planTier: PlanTier
}

export interface BoardAutomationsResponse {
  rules: AutomationRuleItem[]
  quota: AutomationQuotaStatus
  recentRuns: AutomationRunItem[]
}

export interface CreateAutomationRuleInput {
  name: string
  triggerType: AutomationTriggerType
  triggerConfig?: AutomationTriggerConfig
  conditions?: AutomationCondition[]
  actions: AutomationAction[]
  isActive?: boolean
}

export interface UpdateAutomationRuleInput {
  name?: string
  triggerType?: AutomationTriggerType
  triggerConfig?: AutomationTriggerConfig
  conditions?: AutomationCondition[]
  actions?: AutomationAction[]
  isActive?: boolean
}

export interface RunAutomationInput {
  cardId?: string
}

export interface RunAutomationResult {
  ruleId: string
  runId: string
  status: AutomationRunStatus
  executedActions: string[]
  skippedReason?: string
}

export interface RunScheduledAutomationsInput {
  respectWeekday?: boolean
  nowUtc?: Date
  actorId?: string | null
}

export interface RunScheduledAutomationsResult {
  boardId: string
  executedCount: number
  skippedCount: number
  pausedByQuota: boolean
  results: RunAutomationResult[]
}

export interface BoardAutomationEvent {
  boardId: string
  workspaceId: string
  triggerType: AutomationEventTriggerType
  cardId: string
  listId?: string
  labelId?: string
  actorId?: string | null
  isAutomatedExecution?: boolean
}

export interface TriggerAutomationsSummary {
  executedCount: number
  skippedCount: number
  pausedByQuota: boolean
}

export interface AutomationServiceDependencies {
  pool?: Pool
  config?: AppConfig
}

export interface AutomationRouterOptions {
  pool?: Pool
  config?: AppConfig
}

export interface AutomationSchedulerHandle {
  stop: () => void
}

export interface AutomationRuleRow extends RowDataPacket {
  id: string
  board_id: string
  name: string
  trigger_type: AutomationTriggerType
  trigger_config_json: string | Record<string, unknown>
  conditions_json: string | unknown[] | null
  actions_json: string | unknown[]
  is_active: number
  is_paused_by_quota: number
  created_by: string | null
  created_at: Date | string
  updated_at: Date | string
}

export interface AutomationRunRow extends RowDataPacket {
  id: string
  rule_id: string
  workspace_id: string
  board_id: string
  card_id: string | null
  status: AutomationRunStatus
  details_json: string | Record<string, unknown> | null
  executed_at: Date | string
}

export interface AutomationCountRow extends RowDataPacket {
  total: number | string
}

export interface AutomationIdRow extends RowDataPacket {
  id: string
}

export interface AutomationUserIdRow extends RowDataPacket {
  user_id: string
}

export interface AutomationWorkspacePlanRow extends RowDataPacket {
  workspace_id: string
  board_title: string
  plan_tier: PlanTier
}

export interface AutomationCardSnapshotRow extends RowDataPacket {
  id: string
  board_id: string
  list_id: string
  title: string
  is_done: number
  due_date: Date | string | null
  is_archived: number
}

export interface AutomationCardLabelRow extends RowDataPacket {
  label_id: string
}

export interface AutomationSortCardRow extends RowDataPacket {
  id: string
  title: string
  created_at: Date | string
  due_date: Date | string | null
  votes_count: number | string
}

export interface AutomationBoardSummaryRow extends RowDataPacket {
  id: string
  workspace_id: string
}

export interface DeleteAutomationRuleResult {
  id: string
  deleted: true
}

export interface ReferencedBoardIds {
  listIds: string[]
  labelIds: string[]
}

export interface RecordAutomationRunParams {
  ruleId: string
  workspaceId: string
  boardId: string
  cardId: string | null
  status: AutomationRunStatus
  details: Record<string, unknown> | null
}

export interface AutomationNotificationPayload {
  actorId: string | null
  eventType: string
  entityType: string
  entityId: string
  title: string
  body: string
  linkPath: string
}

export interface PauseRulesQuotaParams {
  ruleId: string
  boardId: string
  boardTitle: string
  workspaceId: string
  cardId: string | null
  actorId: string | null
  monthlyLimit: number
  usedThisMonth: number
}

export interface ExecuteAutomationActionsParams {
  rule: AutomationRuleItem
  workspaceId: string
  boardId: string
  card: AutomationCardSnapshotRow | null
  cardLabelIds: Set<string>
  actorId: string | null
}

export interface LoadedAutomationCardSnapshot {
  card: AutomationCardSnapshotRow
  labelIds: Set<string>
}
