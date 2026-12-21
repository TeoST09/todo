import type { ApiSuccessEnvelope } from '@/types/auth'
import type {
  BoardFullListItem,
  BoardLabelMap,
  BoardRecordSummary,
  CardSummaryItem,
  CustomFieldOptionItem,
  CustomFieldType
} from '@/types/kanban'
import type { PlanTier } from '@/types/ui'
import type {
  BoardLabelItem,
  BoardMemberItem,
  BoardVisibility,
  DbBoardBackgroundType,
  WorkspaceListItem
} from '@/types/workspace'

export interface InboxItemSummary {
  id: string
  userId: string
  title: string
  description: string | null
  dueDate: string | null
  isDone: boolean
  position: number
  createdAt: string
  updatedAt: string
}

export interface InboxListResponse {
  items: InboxItemSummary[]
}

export interface CreateInboxItemInput {
  title: string
  description?: string | null
  dueDate?: string | null
}

export interface UpdateInboxItemInput {
  title?: string
  description?: string | null
  dueDate?: string | null
  isDone?: boolean
  position?: number
}

export interface UpdateInboxItemPayload {
  itemId: string
  input: UpdateInboxItemInput
}

export interface MoveInboxToBoardInput {
  targetListId: string
  position?: number
}

export interface MoveInboxToBoardPayload {
  itemId: string
  input: MoveInboxToBoardInput
}

export interface MoveInboxToBoardResult {
  card: CardSummaryItem
  movedFromInboxItemId: string
}

export interface DeleteInboxItemResult {
  deleted: true
  itemId: string
}

export type PlannerBoardFilterMode = 'all' | 'assigned' | 'none'

export type PlannerBoardFiltersMap = Record<string, PlannerBoardFilterMode>

export type PlannerViewMode = 'day' | 'week'

export interface PlannerQueryInput {
  from?: string
  to?: string
  boardFilters?: PlannerBoardFiltersMap
}

export interface PlannerBlockLinkSummary {
  id: string
  blockId: string
  kind: 'card' | 'inbox'
  cardId: string | null
  inboxItemId: string | null
  title: string
  boardId: string | null
  boardTitle: string | null
  dueDate: string | null
  isDone: boolean
  createdAt: string
}

export interface PlannerFocusBlockItem {
  id: string
  userId: string
  title: string
  startAt: string
  endAt: string
  notes: string | null
  links: PlannerBlockLinkSummary[]
  createdAt: string
  updatedAt: string
}

export interface PlannerDueCardItem {
  id: string
  boardId: string
  boardTitle: string
  workspaceId: string
  listId: string
  listTitle: string
  title: string
  dueDate: string
  isDone: boolean
  assignedToMe: boolean
}

export interface PlannerRangeSummary {
  from: string
  to: string
}

export interface PlannerOverviewResponse {
  isReadOnly: boolean
  range: PlannerRangeSummary
  focusBlocks: PlannerFocusBlockItem[]
  dueCards: PlannerDueCardItem[]
}

export interface CreatePlannerBlockInput {
  title: string
  startAt: string
  endAt: string
  notes?: string | null
  cardIds?: string[]
  inboxItemIds?: string[]
}

export interface UpdatePlannerBlockInput {
  title?: string
  startAt?: string
  endAt?: string
  notes?: string | null
}

export interface UpdatePlannerBlockPayload {
  blockId: string
  input: UpdatePlannerBlockInput
}

export interface PlannerBlockLinkInput {
  cardId?: string
  inboxItemId?: string
}

export interface LinkPlannerBlockPayload {
  blockId: string
  input: PlannerBlockLinkInput
}

export interface UnlinkPlannerBlockInput {
  linkId?: string
  cardId?: string
  inboxItemId?: string
}

export interface UnlinkPlannerBlockPayload {
  blockId: string
  input: UnlinkPlannerBlockInput
}

export interface DeletePlannerBlockResult {
  deleted: true
  blockId: string
}

export interface UnlinkPlannerBlockResult {
  deleted: true
  block: PlannerFocusBlockItem
}

export interface PlannerDragPayload {
  kind: 'card' | 'inbox'
  id: string
  title: string
  boardId?: string
}

export interface PlannerBoardOption {
  id: string
  title: string
  workspaceName: string
}

export interface PlannerListOption {
  id: string
  title: string
}

export interface PlannerScheduleTargetSlot {
  dayIso: string
  hour: number
}

export interface PlannerSlotCardOption {
  id: string
  title: string
  boardTitle: string
}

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

export type AutomationConditionType = AutomationCondition['type']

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

export type AutomationActionType = AutomationAction['type']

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

export interface CreateAutomationRulePayload {
  boardId: string
  input: CreateAutomationRuleInput
}

export interface UpdateAutomationRuleInput {
  name?: string
  triggerType?: AutomationTriggerType
  triggerConfig?: AutomationTriggerConfig
  conditions?: AutomationCondition[]
  actions?: AutomationAction[]
  isActive?: boolean
}

export interface UpdateAutomationRulePayload {
  ruleId: string
  input: UpdateAutomationRuleInput
}

export interface RunAutomationInput {
  cardId?: string
}

export interface RunAutomationRulePayload {
  ruleId: string
  input?: RunAutomationInput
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
}

export interface RunScheduledAutomationsPayload {
  boardId: string
  input?: RunScheduledAutomationsInput
}

export interface RunScheduledAutomationsResult {
  boardId: string
  executedCount: number
  skippedCount: number
  pausedByQuota: boolean
  results: RunAutomationResult[]
}

export interface DeleteAutomationRuleResult {
  deleted: true
  ruleId: string
}

export type BoardExportFormat = 'json' | 'csv'

export interface ExportedBoardLabel {
  name: string
  colorKey: string
}

export interface ExportedBoardCustomFieldDefinition {
  name: string
  fieldType: CustomFieldType
  options: CustomFieldOptionItem[] | null
  showOnFront: boolean
  position: number
}

export interface ExportedBoardCustomFieldValue {
  fieldName: string
  valueText: string | null
  valueNumber: number | null
  valueDate: string | null
  valueBoolean: boolean | null
}

export interface ExportedBoardChecklistItem {
  title: string
  isCompleted: boolean
  position: number
  dueDate: string | null
}

export interface ExportedBoardChecklist {
  title: string
  position: number
  items: ExportedBoardChecklistItem[]
}

export interface ExportedBoardCard {
  title: string
  description: string | null
  position: number
  isDone: boolean
  startDate: string | null
  dueDate: string | null
  locationName: string | null
  locationLat: number | null
  locationLng: number | null
  isArchived: boolean
  labelNames: string[]
  checklists: ExportedBoardChecklist[]
  customFields: ExportedBoardCustomFieldValue[]
}

export interface ExportedBoardList {
  title: string
  position: number
  colorKey: string
  wipLimit: number | null
  isArchived: boolean
  cards: ExportedBoardCard[]
}

export interface BoardJsonExportPayload {
  schemaVersion: '1.0'
  exportedAt: string
  board: {
    title: string
    description: string | null
    visibility: BoardVisibility
    backgroundType: DbBoardBackgroundType
    backgroundValue: string
  }
  labels: ExportedBoardLabel[]
  customFieldDefinitions: ExportedBoardCustomFieldDefinition[]
  lists: ExportedBoardList[]
}

export interface ImportBoardJsonInput {
  format: 'json'
  title?: string
  visibility?: BoardVisibility
  data: BoardJsonExportPayload
}

export interface ImportBoardCsvInput {
  format: 'csv'
  title?: string
  visibility?: BoardVisibility
  csvContent: string
}

export type ImportBoardInput = ImportBoardJsonInput | ImportBoardCsvInput

export interface ImportBoardPayload {
  workspaceId: string
  input: ImportBoardInput
}

export interface ImportBoardResult {
  board: BoardRecordSummary
  listsCreated: number
  cardsCreated: number
  labelsCreated: number
  checklistsCreated: number
  checklistItemsCreated: number
}

export interface InboxPlannerSliceState {
  inboxItems: InboxItemSummary[]
  inboxLoading: boolean
  inboxSubmitting: boolean
  inboxError: string | null
  inboxRequestId: string | null
  plannerOverview: PlannerOverviewResponse | null
  plannerLoading: boolean
  plannerSubmitting: boolean
  plannerError: string | null
  plannerRequestId: string | null
}

export interface AutomationSliceState {
  boardId: string | null
  rules: AutomationRuleItem[]
  quota: AutomationQuotaStatus | null
  recentRuns: AutomationRunItem[]
  loading: boolean
  submitting: boolean
  runningRuleId: string | null
  error: string | null
  requestId: string | null
}

export interface InboxPaneProps {
  paneWidthClass: string
  activeBoardId: string | null
  activeBoardTitle: string | null
  activeBoardLists: BoardFullListItem[]
  workspaces: WorkspaceListItem[]
  canWriteActiveBoard: boolean
  onClose: () => void
  onMovedToBoard: (targetBoardId: string, card: CardSummaryItem) => void
  onScheduleToPlanner?: (item: InboxItemSummary) => void
}

export interface PlannerPaneProps {
  paneWidthClass: string
  activeBoardId: string | null
  activeBoardTitle: string | null
  activeBoardLists: BoardFullListItem[]
  workspaces: WorkspaceListItem[]
  canWriteActiveBoard: boolean
  stagedScheduleItem?: PlannerDragPayload | null
  onClearStagedScheduleItem?: () => void
  onClose: () => void
  onRequestUpgrade: (featureName: string, requiredPlan: PlanTier) => void
  onCardUpdated?: (cardId: string, boardId: string) => void
}

export interface BoardAutomationPanelProps {
  boardId: string
  lists: BoardFullListItem[]
  labels: BoardLabelItem[]
  labelsById: BoardLabelMap
  members: BoardMemberItem[]
  canWrite: boolean
  canManageBoard: boolean
  workspacePlanTier: PlanTier
  automationPreset: string | null
  onBoardMutated: () => void
  onRequestUpgrade: (featureName: string, requiredPlan: PlanTier) => void
}

export interface ImportBoardModalProps {
  open: boolean
  workspaces: WorkspaceListItem[]
  defaultWorkspaceId?: string | null
  onClose: () => void
  onImported: (result: ImportBoardResult) => void
}

export interface AutomationConditionDraft {
  id: string
  type: AutomationConditionType
  listId: string
  labelId: string
  text: string
  boolValue: boolean
}

export interface AutomationActionDraft {
  id: string
  type: AutomationActionType
  listId: string
  labelId: string
  userId: string
  days: number
  boolValue: boolean
  sortBy: AutomationSortBy
  sortDirection: AutomationSortDirection
  checklistTitle: string
  checklistItemsText: string
  notifyMessage: string
}

export interface PlannerSlotDropData {
  type: 'planner-slot'
  dayIso: string
  hour: number
}

export type AutomationButtonColorKey = 'indigo' | 'emerald' | 'amber' | 'rose' | 'sky'

export interface AutomationTriggerOption {
  value: AutomationTriggerType
  labelKey: string
}

export interface AutomationConditionOption {
  value: AutomationConditionType
  labelKey: string
}

export interface AutomationActionOption {
  value: AutomationActionType
  labelKey: string
}

export interface PlannerSlotDropZoneProps {
  dayIso: string
  hour: number
  isReadOnly: boolean
  hasStagedItem: boolean
  onScheduleSlotClick: (dayIso: string, hour: number) => void
  onDropExternalItem: (
    payload: PlannerDragPayload,
    dayIso: string,
    hour: number
  ) => Promise<void> | void
}

export interface UpdatePlannerDueCardDonePayload {
  cardId: string
  isDone: boolean
}

export interface FetchBoardAutomationsResult {
  boardId: string
  data: BoardAutomationsResponse
}

export type BoardJsonExportApiResponse =
  ApiSuccessEnvelope<BoardJsonExportPayload> | BoardJsonExportPayload

export interface BoardExportRequestConfig {
  params?: {
    format?: string
  }
}

export interface AutomationSortByOption {
  value: AutomationSortBy
  labelKey: string
}
