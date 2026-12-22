import type { PresenceUserSummary } from '@/types/realtimeAdminSettings'
import type { PlanTier } from '@/types/ui'
import type { TemplateCategory, TemplateSummaryItem } from '@/types/template'
import type {
  ApiBoardBackgroundType,
  BoardDetailResponse,
  BoardLabelItem,
  BoardMemberItem,
  BoardRole,
  BoardSettings,
  BoardVisibility,
  DbBoardBackgroundType,
  WorkspaceListItem
} from '@/types/workspace'

export type PremiumListColorKey =
  | 'green'
  | 'yellow'
  | 'orange'
  | 'red'
  | 'purple'
  | 'blue'
  | 'turquoise'
  | 'olive'
  | 'pink'
  | 'gray'

export type LabelColorKey =
  'emerald' | 'amber' | 'orange' | 'rose' | 'indigo' | 'sky' | 'violet' | 'slate'

export type CardType = 'standard' | 'link' | 'template'

export type CardCoverType = 'none' | 'color' | 'attachment'

export type CardCoverSize = 'header' | 'full'

export type CustomFieldType = 'text' | 'number' | 'date' | 'checkbox' | 'dropdown'

export type ListSortBy = 'created_at' | 'title' | 'due_date' | 'votes' | 'custom_field'

export type SortDirection = 'asc' | 'desc'

export type BoardViewTab = 'kanban' | 'timeline' | 'calendar' | 'table' | 'dashboard' | 'map'

export type BoardMenuSection =
  | 'root'
  | 'about'
  | 'activity'
  | 'archived'
  | 'settings'
  | 'background'
  | 'labels'
  | 'extras'
  | 'automation'
  | 'export'

export type BoardActivityTab = 'all' | 'comments'

export type BoardArchivedTab = 'cards' | 'lists'

export type ListActionsSubpanel =
  'root' | 'copy' | 'move' | 'wip' | 'color' | 'sort' | 'automation' | 'moveAll'

export type PaneWidthStep = 20 | 24 | 28 | 32 | 36 | 40 | 44

export type PaneStepDirection = -1 | 1

export type BoardListPrefKey = 'collapsedLists' | 'pinnedLists'

export type BoardPanelToggleKey = 'showInbox' | 'showPlanner' | 'showBoard'

export type ResizablePaneKey = 'inbox' | 'planner'

export type PresetBackgroundType = 'solid' | 'gradient' | 'pattern'

export type UndoActionType = 'move_card' | 'archive_card' | 'archive_list' | 'toggle_card_done'

export interface BoardPanelPreferences {
  showInbox: boolean
  showPlanner: boolean
  showBoard: boolean
  pinnedSwitcher: boolean
  inboxStep: PaneWidthStep
  plannerStep: PaneWidthStep
}

export interface StoredUserBoardIdMap {
  userId: string
  byBoard: Record<string, string[]>
}

export interface StoredBoardPanelsMap {
  userId: string
  byBoard: Record<string, BoardPanelPreferences>
}

export interface BoardRecordSummary {
  id: string
  workspaceId: string
  collectionId: string | null
  title: string
  description: string | null
  visibility: BoardVisibility
  publicShareToken: string | null
  backgroundType: DbBoardBackgroundType
  backgroundValue: string
  isClosed: boolean
  closedAt: string | null
  isTemplate: boolean
  templateCategory: TemplateCategory | null
  templateVisibility: BoardVisibility | null
  settings: BoardSettings
  createdBy: string | null
  createdAt: string
  updatedAt: string
}

export interface BoardFullWorkspaceSummary {
  id: string
  name: string
  slug: string
  planTier: PlanTier
  previousPlanTier: PlanTier | null
}

export interface ListSummaryItem {
  id: string
  boardId: string
  title: string
  position: number
  colorKey: string | null
  wipLimit: number | null
  isArchived: boolean
  archivedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface CardMemberSummary {
  userId: string
  username: string
  fullName: string
  avatarUrl: string | null
}

export interface CardStickerItem {
  id: string
  cardId: string
  stickerId: string
  name: string
  assetUrl: string
  isAnimated: boolean
  posX: number
  posY: number
  rotation: number
  zIndex: number
  createdAt: string
}

export interface CustomFieldOptionItem {
  id: string
  label: string
  color?: string | null
}

export interface CustomFieldDefinitionItem {
  id: string
  boardId: string
  name: string
  fieldType: CustomFieldType
  options: CustomFieldOptionItem[]
  showOnFront: boolean
  position: number
  createdAt: string
}

export interface CustomFieldValueItem {
  cardId: string
  fieldId: string
  fieldType: CustomFieldType
  valueText: string | null
  valueNumber: number | null
  valueDate: string | null
  valueBoolean: boolean | null
  updatedAt: string
}

export interface CardFrontCounters {
  commentsCount: number
  attachmentsCount: number
  votesCount: number
  checklistItemsTotal: number
  checklistItemsCompleted: number
}

export interface CardSummaryItem {
  id: string
  boardId: string
  listId: string
  title: string
  description: string | null
  position: number
  cardType: CardType
  linkUrl: string | null
  isSeparator: boolean
  isDone: boolean
  doneAt: string | null
  startDate: string | null
  dueDate: string | null
  dueReminderMinutes: number | null
  coverType: CardCoverType
  coverValue: string | null
  coverSize: CardCoverSize
  locationName: string | null
  locationLat: number | null
  locationLng: number | null
  isArchived: boolean
  archivedAt: string | null
  version: number
  createdBy: string | null
  createdAt: string
  updatedAt: string
}

export interface BoardFullCardItem extends CardSummaryItem {
  labelIds: string[]
  members: CardMemberSummary[]
  stickers: CardStickerItem[]
  customFieldValues: CustomFieldValueItem[]
  counters: CardFrontCounters
  isMirror: boolean
  mirrorId: string | null
  sourceBoardId: string | null
  sourceListId: string | null
  sourceCardArchived: boolean
}

export interface BoardFullListItem extends ListSummaryItem {
  isWatching: boolean
  cards: BoardFullCardItem[]
}

export interface BoardFullResponse {
  board: BoardRecordSummary
  workspace: BoardFullWorkspaceSummary
  effectiveRole: BoardRole
  readOnly: boolean
  canWrite: boolean
  canManageBoard: boolean
  customFieldsReadOnly: boolean
  lists: BoardFullListItem[]
  labels: BoardLabelItem[]
  customFields: CustomFieldDefinitionItem[]
}

export interface BoardActivityActor {
  id: string
  username: string
  fullName: string
  avatarUrl: string | null
}

export interface BoardActivityItem {
  id: string
  workspaceId: string
  boardId: string | null
  cardId: string | null
  actionType: string
  summary: string
  metadata: Record<string, unknown> | null
  actor: BoardActivityActor | null
  createdAt: string
  undoneAt?: string | null
}

export interface BoardActivityPagination {
  limit: number
  offset: number
  total: number
}

export interface BoardActivityResponse {
  items: BoardActivityItem[]
  pagination: BoardActivityPagination
}

export interface ArchivedListItem {
  id: string
  title: string
  position: number
  colorKey: string | null
  wipLimit: number | null
  archivedAt: string | null
}

export interface ArchivedCardItem {
  id: string
  listId: string
  listTitle: string
  title: string
  position: number
  dueDate: string | null
  isDone: boolean
  archivedAt: string | null
}

export interface BoardArchivedResponse {
  lists: ArchivedListItem[]
  cards: ArchivedCardItem[]
}

export interface BoardCustomFieldsResponse {
  fields: CustomFieldDefinitionItem[]
  readOnly: boolean
  requiredPlan: PlanTier | null
}

export interface StickerItem {
  id: string
  workspaceId: string | null
  userId: string | null
  name: string
  category: string
  assetUrl: string
  isAnimated: boolean
  isSystem: boolean
  createdAt: string
}

export interface RevokeShareLinkResult {
  boardId: string
  visibility: BoardVisibility
  publicShareToken: string | null
}

export interface BoardBackgroundUploadResult {
  boardId: string
  backgroundType: 'image'
  backgroundValue: string
}

export interface CopyBoardCounts {
  lists: number
  cards: number
  labels: number
  checklists: number
  customFields: number
  members: number
}

export interface CopyBoardResult {
  board: BoardDetailResponse
  copiedCounts: CopyBoardCounts
}

export interface CopyListResult {
  list: ListSummaryItem
  copiedCardsCount: number
}

export interface SortListCardsResult {
  listId: string
  orderedCardIds: string[]
}

export interface MoveAllCardsResult {
  sourceListId: string
  targetListId: string
  targetBoardId: string
  movedCount: number
}

export interface ArchiveAllCardsResult {
  listId: string
  archivedCount: number
}

export interface ArchiveListResult {
  list: ListSummaryItem
  activityId: string
}

export interface MoveCardResult {
  card: CardSummaryItem
  activityId: string
}

export interface CopyCardCounts {
  checklists: number
  checklistItems: number
  members: number
  attachments: number
  labels: number
  stickers: number
  customFields: number
}

export interface CopyCardResult {
  card: CardSummaryItem
  copiedCounts: CopyCardCounts
}

export interface ArchiveCardResult {
  card: CardSummaryItem
  activityId: string
}

export interface UndoActivityResult {
  activityId: string
  undoneAt: string
  undoType: UndoActionType
  entityId: string
}

export interface ListApiData {
  list: ListSummaryItem
}

export interface ListsApiData {
  lists: ListSummaryItem[]
}

export interface DeleteListApiData {
  listId: string
  deleted: true
}

export interface WatchListApiData {
  listId: string
  isWatching: boolean
}

export interface CardApiData {
  card: CardSummaryItem
}

export interface DeleteCardApiData {
  cardId: string
  deleted: true
}

export interface LabelApiData {
  label: BoardLabelItem
}

export interface LabelsApiData {
  labels: BoardLabelItem[]
}

export interface DeleteLabelApiData {
  labelId: string
  deleted: true
}

export interface CustomFieldApiData {
  field: CustomFieldDefinitionItem
}

export interface DeleteCustomFieldApiData {
  fieldId: string
  deleted: true
}

export interface StickersApiData {
  stickers: StickerItem[]
}

export interface BoardMembersApiData {
  members: BoardMemberItem[]
}

export interface BoardMemberApiData {
  member: BoardMemberItem
}

export interface RemoveBoardMemberApiData {
  removed: true
  memberUserId: string
}

export interface BoardWatchApiData {
  boardId: string
  isWatching: boolean
}

export interface BoardMuteApiData {
  boardId: string
  isMuted: boolean
}

export interface ConvertBoardTemplateApiData {
  template: TemplateSummaryItem
}

export interface FetchKanbanBoardInput {
  boardId?: string
  shareToken?: string
  background?: boolean
}

export interface FetchKanbanBoardResult {
  full: BoardFullResponse
  detail: BoardDetailResponse | null
  isPublicRoute: boolean
  isOfflineSnapshot: boolean
  offlineSavedAt: string | null
}

export interface CreateListPayload {
  boardId: string
  title: string
  wipLimit?: number | null
  colorKey?: PremiumListColorKey | null
}

export interface UpdateListPayload {
  listId: string
  title?: string
  wipLimit?: number | null
  colorKey?: PremiumListColorKey | null
}

export interface ReorderListsPayload {
  boardId: string
  listIds: string[]
}

export interface CopyListPayload {
  listId: string
  title?: string
  targetBoardId?: string
}

export interface MoveListPayload {
  listId: string
  targetBoardId?: string
  position?: number
}

export interface SortListCardsPayload {
  listId: string
  sortBy: ListSortBy
  direction?: SortDirection
  customFieldId?: string
}

export interface MoveAllCardsPayload {
  sourceListId: string
  targetListId: string
}

export interface ToggleListWatchPayload {
  listId: string
  isWatching: boolean
}

export interface CreateCardPayload {
  listId: string
  title: string
  cardType?: CardType
  linkUrl?: string | null
  position?: number
  dueDate?: string | null
}

export interface CreateCardFromTemplatePayload {
  templateCardId: string
  targetListId: string
  newTitle?: string
}

export interface MoveCardPayload {
  cardId: string
  sourceListId: string
  targetListId: string
  targetBoardId?: string
  targetIndex: number
  position: number
}

export interface CreateLabelPayload {
  boardId: string
  name: string
  colorKey: string
}

export interface UpdateLabelPayload {
  labelId: string
  name?: string
  colorKey?: string
}

export interface UpdateBoardPayload {
  boardId: string
  title?: string
  description?: string | null
  visibility?: BoardVisibility
  backgroundType?: ApiBoardBackgroundType
  backgroundValue?: string
  workspaceId?: string
  allowCommentsScope?: BoardSettings['allowCommentsScope']
  allowMembersScope?: BoardSettings['allowMembersScope']
  allowInvitationsScope?: BoardSettings['allowInvitationsScope']
  showCardCovers?: boolean
  votingEnabled?: boolean
}

export interface UploadBoardBackgroundPayload {
  boardId: string
  file: File
}

export interface CopyBoardPayload {
  boardId: string
  newTitle: string
  targetWorkspaceId?: string
  visibility?: BoardVisibility
  copyLists: boolean
  copyCards: boolean
  copyLabels: boolean
  copyChecklists: boolean
  copyCustomFields: boolean
  keepMembers: boolean
}

export interface ConvertBoardToTemplatePayload {
  boardId: string
  category: TemplateCategory
  visibility: BoardVisibility
}

export interface RevokeBoardShareLinkPayload {
  boardId: string
  disablePublic?: boolean
}

export interface ToggleBoardWatchPayload {
  boardId: string
  isWatching: boolean
}

export interface ToggleBoardMutePayload {
  boardId: string
  isMuted: boolean
}

export interface AddBoardMemberPayload {
  boardId: string
  userId: string
  role: BoardRole
}

export interface UpdateBoardMemberRolePayload {
  boardId: string
  memberUserId: string
  role: BoardRole
}

export interface RemoveBoardMemberPayload {
  boardId: string
  memberUserId: string
}

export interface FetchBoardActivityPayload {
  boardId: string
  onlyComments?: boolean
  actorId?: string
  actionType?: string
  from?: string
  to?: string
  limit?: number
  offset?: number
}

export interface CreateCustomFieldPayload {
  boardId: string
  name: string
  fieldType: CustomFieldType
  showOnFront?: boolean
  options?: CustomFieldOptionItem[]
}

export interface DeleteCustomFieldPayload {
  boardId: string
  fieldId: string
}

export interface PendingUndoAction {
  activityId: string
  label: string
}

export interface ListOrderEntry {
  id: string
  position: number
}

export interface PendingCardMoveRollback {
  cardId: string
  previousListId: string
  previousIndex: number
  previousPosition: number
}

export interface PendingListReorderRollback {
  previousOrder: ListOrderEntry[]
}

export interface ListOptionSummary {
  id: string
  title: string
  position: number
}

export interface BoardOptionSummary {
  id: string
  title: string
  workspaceName: string
}

export interface PositionedItem {
  position: number
}

export interface CardDropTargetInput {
  cardId: string
  sourceListId: string
  targetListId: string
  overType: 'list' | 'card'
  overCardId?: string
  sourceCards: BoardFullCardItem[]
  targetCards: BoardFullCardItem[]
}

export interface CardDropTargetResult {
  targetIndex: number
  position: number
}

export type BoardLabelMap = Record<string, BoardLabelItem>

export interface KanbanSliceState {
  board: BoardRecordSummary | null
  workspace: BoardFullWorkspaceSummary | null
  effectiveRole: BoardRole
  readOnly: boolean
  canWrite: boolean
  canManageBoard: boolean
  customFieldsReadOnly: boolean
  isPublicRoute: boolean
  isStarred: boolean
  isWatching: boolean
  isMuted: boolean
  members: BoardMemberItem[]
  admins: BoardMemberItem[]
  lists: BoardFullListItem[]
  labels: BoardLabelItem[]
  customFields: CustomFieldDefinitionItem[]
  stickers: StickerItem[]
  activityItems: BoardActivityItem[]
  activityTotal: number
  activityLoading: boolean
  activeActivityRequestId: string | null
  archivedLists: ArchivedListItem[]
  archivedCards: ArchivedCardItem[]
  archivedLoading: boolean
  activeArchivedRequestId: string | null
  activeBoardRequestId: string | null
  loading: boolean
  error: string | null
  submitting: boolean
  isOfflineSnapshot: boolean
  offlineSavedAt: string | null
  lastUndo: PendingUndoAction | null
  pendingCardMoveRollbacks: Record<string, PendingCardMoveRollback>
  pendingListReorderRollbacks: Record<string, PendingListReorderRollback>
}

export type BoardDueFilter = 'all' | 'overdue' | 'today' | 'week' | 'none'

export type BoardActivityWindow = 'all' | '24h' | '7d' | '30d'

export interface KanbanBoardFilterState {
  query: string
  labelId: string | null
  memberId: string | null
  dueFilter: BoardDueFilter
  activityWindow: BoardActivityWindow
  onlyMine: boolean
  onlyTemplates: boolean
}

export interface PremiumListColorOption {
  key: PremiumListColorKey
  labelKey: string
  swatchClass: string
  listClass: string
}

export interface LabelColorOption {
  key: LabelColorKey
  labelKey: string
  chipClass: string
  swatchClass: string
}

export interface BoardViewOption {
  id: BoardViewTab
  labelKey: string
  premium: boolean
}

export interface DragItemData {
  type: 'list' | 'card'
  listId: string
  cardId?: string
}

export interface BoardRouteParamsFull extends Record<string, string | undefined> {
  boardId?: string
  shareToken?: string
  cardId?: string
}

export interface BoardsShowProps {
  isPublicRoute?: boolean
}

export interface BoardHeaderProps {
  board: BoardRecordSummary
  workspace: BoardFullWorkspaceSummary
  isStarred: boolean
  canWrite: boolean
  canManageBoard: boolean
  readOnly: boolean
  isPublicRoute: boolean
  offlineReadOnly?: boolean
  activeView: BoardViewTab
  filterOpen: boolean
  activeFiltersCount: number
  menuOpen: boolean
  presenceUsers?: PresenceUserSummary[]
  onRenameBoard: (nextTitle: string) => Promise<void>
  onToggleStar: () => Promise<void>
  onChangeVisibility: (visibility: BoardVisibility) => Promise<void>
  onSelectView: (view: BoardViewTab) => void
  onOpenAutomation: () => void
  onToggleFilter: () => void
  onOpenShare: () => void
  onToggleMenu: () => void
  onRequestUpgrade: (featureName: string, requiredPlan: PlanTier) => void
}

export interface BoardMenuDrawerProps {
  open: boolean
  initialSection: BoardMenuSection
  automationPreset?: string | null
  highlightedActivityId?: string | null
  board: BoardRecordSummary
  workspace: BoardFullWorkspaceSummary
  workspaces: WorkspaceListItem[]
  admins: BoardMemberItem[]
  labels: BoardLabelItem[]
  customFields: CustomFieldDefinitionItem[]
  customFieldsReadOnly: boolean
  stickers: StickerItem[]
  isWatching: boolean
  isMuted: boolean
  canWrite: boolean
  canManageBoard: boolean
  readOnly: boolean
  offlineReadOnly?: boolean
  onClose: () => void
  onOpenCopyModal: () => void
  onOpenTemplateModal: () => void
  onOpenShareModal: () => void
  onRequestCloseBoard: () => void
  onRequestUpgrade: (featureName: string, requiredPlan: PlanTier) => void
}

export interface BoardShareModalProps {
  open: boolean
  board: BoardRecordSummary
  members: BoardMemberItem[]
  workspaceMembers: WorkspaceListItem | null
  canManageBoard: boolean
  onClose: () => void
}

export interface BoardCopyModalProps {
  open: boolean
  board: BoardRecordSummary
  workspaces: WorkspaceListItem[]
  onClose: () => void
  onCopied: (newBoardId: string) => void
}

export interface BoardTemplateModalProps {
  open: boolean
  board: BoardRecordSummary
  workspace: BoardFullWorkspaceSummary
  onClose: () => void
  onRequestUpgrade: (featureName: string, requiredPlan: PlanTier) => void
}

export interface KanbanCardPreviewProps {
  card: BoardFullCardItem
  labelsById: BoardLabelMap
  customFields?: CustomFieldDefinitionItem[]
  showCardCovers: boolean
  canWrite: boolean
  isOverlay?: boolean
  isFocused?: boolean
  reduceMotion?: boolean
  onSelectCard?: (card: BoardFullCardItem) => void
  onFocusCard?: (cardId: string | null) => void
  onQuickEditCard?: (card: BoardFullCardItem) => void
  onToggleCardDone?: (card: BoardFullCardItem) => void
}

export interface ListActionsMenuProps {
  list: BoardFullListItem
  workspaces: WorkspaceListItem[]
  customFields: CustomFieldDefinitionItem[]
  workspacePlanTier: PlanTier
  previousPlanTier: PlanTier | null
  isPinned: boolean
  canWrite: boolean
  onAddCard: () => void
  onTogglePin: () => void
  onOpenAutomation: (presetLabel: string) => void
  onRequestUpgrade: (featureName: string, requiredPlan: PlanTier) => void
  onArchivedWithUndo: (activityId: string, label: string) => void
}

export interface ListActionsPopoverProps {
  list: BoardFullListItem
  workspaces: WorkspaceListItem[]
  customFields: CustomFieldDefinitionItem[]
  workspacePlanTier: PlanTier
  isPinned: boolean
  canWrite: boolean
  onClose: () => void
  onAddCard: () => void
  onTogglePin: () => void
  onOpenAutomation: (presetLabel: string) => void
  onRequestUpgrade: (featureName: string, requiredPlan: PlanTier) => void
  onArchivedWithUndo: (activityId: string, label: string) => void
}

export interface ListTemplatePickerProps {
  disabled: boolean
  onSelectTemplate: (templateCardId: string, templateTitle: string) => void
}

export interface KanbanListColumnProps {
  list: BoardFullListItem
  visibleCards: BoardFullCardItem[]
  labelsById: BoardLabelMap
  customFields: CustomFieldDefinitionItem[]
  workspaces: WorkspaceListItem[]
  workspacePlanTier: PlanTier
  previousPlanTier: PlanTier | null
  showCardCovers: boolean
  isCollapsed: boolean
  isPinned: boolean
  canWrite: boolean
  hasActiveFilter?: boolean
  isOverlay?: boolean
  onToggleCollapse: (listId: string) => void
  onTogglePin: (listId: string) => void
  onOpenAutomation: (presetLabel: string) => void
  onRequestUpgrade: (featureName: string, requiredPlan: PlanTier) => void
  onArchivedWithUndo: (activityId: string, label: string) => void
  onSelectCard?: (card: BoardFullCardItem) => void
  focusedCardId?: string | null
  reduceMotion?: boolean
  openAddCardSignal?: number
  onFocusCard?: (cardId: string | null) => void
  onQuickEditCard?: (card: BoardFullCardItem) => void
  onToggleCardDone?: (card: BoardFullCardItem) => void
}

export interface BoardBottomBarProps {
  workspaceId: string | null
  panels: BoardPanelPreferences
  isPublicRoute: boolean
  onToggleSwitcherModal: () => void
  onTogglePinnedSwitcher: () => void
  onTogglePanel: (panel: BoardPanelToggleKey) => void
  onOpenWorkspaceViews: () => void
}

export interface PinnedBoardSwitcherProps {
  currentBoardId: string
  workspaces: WorkspaceListItem[]
  onSelectBoard: (boardId: string) => void
  onUnpin: () => void
}

export interface PendingDeleteTarget {
  type: 'card' | 'list'
  id: string
  name: string
}

export interface BoardSettingPatch extends Partial<BoardSettings> {
  workspaceId?: string
}

export interface UpgradeNoticeState {
  featureName: string
  requiredPlan: PlanTier
}

export interface ActiveDragEntity {
  type: 'list' | 'card'
  id: string
}

export interface PaneResizeDragState {
  pane: ResizablePaneKey
  startX: number
}

export interface SyncKanbanCardCountersPayload {
  cardId: string
  counters: CardFrontCounters
}

export interface FrontCustomFieldChip {
  id: string
  label: string
  value: string
}
