import type {
  BoardActivityWindow,
  BoardDueFilter,
  BoardFullCardItem,
  BoardFullListItem,
  BoardViewTab,
  CustomFieldOptionItem,
  CustomFieldType,
  KanbanBoardFilterState
} from '@/types/kanban'
import type { PlanTier } from '@/types/ui'
import type {
  BoardLabelItem,
  BoardMemberItem,
  BoardVisibility,
  DbBoardBackgroundType
} from '@/types/workspace'

export type DueFilterType = 'overdue' | 'today' | 'week' | 'none'

export type { BoardActivityWindow, BoardDueFilter }

export type BoardViewType = 'timeline' | 'calendar' | 'table' | 'dashboard' | 'map'

export type WorkspaceViewType = 'table' | 'calendar'

export type ViewAccessMode = 'full' | 'read_only'

export type CalendarDisplayMode = 'month' | 'week'

export type TableSortField = 'title' | 'list' | 'dueDate' | 'votes' | 'status'

export type TableSortDirection = 'asc' | 'desc'

export type MyCardsTab = 'cards' | 'checklist'

export interface ViewCardLabelBadge {
  id: string
  name: string
  colorKey: string
}

export interface ViewCardMemberBadge {
  userId: string
  username: string
  fullName: string
  avatarUrl: string | null
}

export interface GlobalSearchInput {
  q?: string
  workspaceId?: string
  boardId?: string
  labelName?: string
  memberId?: string
  dueFilter?: DueFilterType
  onlyMine?: boolean
  includeClosed?: boolean
  limit?: number
}

export interface GlobalSearchBoardHit {
  id: string
  workspaceId: string
  workspaceName: string
  title: string
  description: string | null
  visibility: BoardVisibility
  backgroundType: DbBoardBackgroundType
  backgroundValue: string
  isClosed: boolean
  updatedAt: string
}

export interface GlobalSearchCardHit {
  id: string
  boardId: string
  boardTitle: string
  workspaceId: string
  workspaceName: string
  listId: string
  listTitle: string
  title: string
  description: string | null
  isDone: boolean
  dueDate: string | null
  labels: ViewCardLabelBadge[]
  membersCount: number
  updatedAt: string
}

export interface GlobalSearchResponse {
  query: string
  boards: GlobalSearchBoardHit[]
  cards: GlobalSearchCardHit[]
}

export interface MyCardsInput {
  workspaceId?: string
  dueFilter?: DueFilterType
  onlyIncomplete?: boolean
  limit?: number
  offset?: number
}

export interface MyCardItem {
  id: string
  boardId: string
  boardTitle: string
  workspaceId: string
  workspaceName: string
  listId: string
  listTitle: string
  title: string
  description: string | null
  isDone: boolean
  startDate: string | null
  dueDate: string | null
  labels: ViewCardLabelBadge[]
  updatedAt: string
}

export interface MyCardsResponse {
  cards: MyCardItem[]
  total: number
  limit: number
  offset: number
}

export interface MyChecklistItemsQuery {
  includeCompleted?: boolean
  limit?: number
  offset?: number
}

export interface MyChecklistItem {
  id: string
  checklistId: string
  checklistTitle: string
  cardId: string
  cardTitle: string
  boardId: string
  boardTitle: string
  title: string
  isCompleted: boolean
  dueDate: string | null
  updatedAt: string
}

export interface MyChecklistItemsResponse {
  items: MyChecklistItem[]
}

export interface SavedSearchQuery {
  q?: string
  workspaceId?: string
  boardId?: string
  labelName?: string
  memberId?: string
  dueFilter?: DueFilterType
  onlyMine?: boolean
  includeClosed?: boolean
}

export interface SavedSearchItem {
  id: string
  name: string
  query: SavedSearchQuery
  createdAt: string
}

export interface CreateSavedSearchInput {
  name: string
  query: SavedSearchQuery
}

export interface DeleteSavedSearchResult {
  id: string
  deleted: true
}

export interface ViewDateRangeInput {
  from?: string
  to?: string
}

export interface ViewCustomFieldDefinition {
  id: string
  boardId: string
  name: string
  fieldType: CustomFieldType
  options: CustomFieldOptionItem[]
  showOnFront: boolean
  position: number
}

export interface ViewCustomFieldValue {
  fieldId: string
  fieldName: string
  fieldType: CustomFieldType
  valueText: string | null
  valueNumber: number | null
  valueDate: string | null
  valueBoolean: boolean | null
}

export interface TimelineViewItem {
  cardId: string
  boardId: string
  listId: string
  listTitle: string
  title: string
  startDate: string | null
  dueDate: string | null
  isDone: boolean
  labels: ViewCardLabelBadge[]
  members: ViewCardMemberBadge[]
}

export interface TimelineViewData {
  items: TimelineViewItem[]
}

export interface CalendarViewItem {
  itemType: 'card' | 'checklist_item'
  id: string
  cardId: string
  boardId: string
  boardTitle: string
  listId: string
  listTitle: string
  checklistId: string | null
  checklistTitle: string | null
  title: string
  startDate: string | null
  dueDate: string
  isDone: boolean
  assigneeId: string | null
  labels: ViewCardLabelBadge[]
  members: ViewCardMemberBadge[]
}

export interface CalendarViewData {
  items: CalendarViewItem[]
  cardsCount: number
  checklistItemsCount: number
}

export interface TableViewRowItem {
  cardId: string
  boardId: string
  boardTitle: string
  listId: string
  listTitle: string
  title: string
  isDone: boolean
  startDate: string | null
  dueDate: string | null
  votesCount: number
  labels: ViewCardLabelBadge[]
  members: ViewCardMemberBadge[]
  customFields: ViewCustomFieldValue[]
  updatedAt: string
}

export interface TableViewData {
  rows: TableViewRowItem[]
  customFieldDefinitions: ViewCustomFieldDefinition[]
}

export interface DashboardListStat {
  listId: string
  listTitle: string
  totalCards: number
  completedCards: number
}

export interface DashboardMemberStat {
  userId: string
  username: string
  fullName: string
  avatarUrl: string | null
  totalCards: number
  completedCards: number
}

export interface DashboardLabelStat {
  labelId: string
  name: string
  colorKey: string
  totalCards: number
}

export interface DashboardDueStatusStats {
  overdue: number
  dueSoon: number
  upcoming: number
  completed: number
  noDueDate: number
}

export interface DashboardViewData {
  totals: {
    totalCards: number
    completedCards: number
    activeCards: number
    listsCount: number
    membersCount: number
  }
  byList: DashboardListStat[]
  byMember: DashboardMemberStat[]
  byLabel: DashboardLabelStat[]
  byDueStatus: DashboardDueStatusStats
}

export interface MapViewItem {
  cardId: string
  boardId: string
  listId: string
  listTitle: string
  title: string
  locationName: string | null
  locationLat: number
  locationLng: number
  dueDate: string | null
  isDone: boolean
  labels: ViewCardLabelBadge[]
}

export interface MapViewData {
  items: MapViewItem[]
}

export type BoardViewPayloadData =
  TimelineViewData | CalendarViewData | TableViewData | DashboardViewData | MapViewData

export type WorkspaceViewPayloadData = TableViewData | CalendarViewData

export interface BoardViewResponse {
  viewType: BoardViewType
  boardId: string
  accessMode: ViewAccessMode
  requiredPlan: PlanTier | null
  data: BoardViewPayloadData
}

export interface WorkspaceViewResponse {
  viewType: WorkspaceViewType
  workspaceId: string
  accessMode: ViewAccessMode
  requiredPlan: PlanTier | null
  data: WorkspaceViewPayloadData
}

export interface FetchBoardViewInput {
  boardId: string
  viewType: BoardViewType
  from?: string
  to?: string
}

export interface FetchWorkspaceViewInput {
  workspaceId: string
  viewType: WorkspaceViewType
  from?: string
  to?: string
}

export interface StoredActiveViewsMap {
  userId: string
  byBoard: Record<string, BoardViewTab>
}

export interface StoredBoardFiltersMap {
  userId: string
  byBoard: Record<string, KanbanBoardFilterState>
}

export interface ViewsAndSearchSliceState {
  globalSearch: GlobalSearchResponse | null
  globalSearchLoading: boolean
  globalSearchError: string | null
  globalSearchRequestId: string | null
  savedSearches: SavedSearchItem[]
  savedSearchesLoading: boolean
  savedSearchesRequestId: string | null
  savedSearchSubmitting: boolean
  myCards: MyCardItem[]
  myCardsTotal: number
  myCardsLimit: number
  myCardsOffset: number
  myCardsLoading: boolean
  myCardsError: string | null
  myCardsRequestId: string | null
  myChecklistItems: MyChecklistItem[]
  myChecklistLoading: boolean
  myChecklistError: string | null
  myChecklistRequestId: string | null
  boardView: BoardViewResponse | null
  boardViewLoading: boolean
  boardViewError: string | null
  boardViewUpgradeRequired: PlanTier | null
  boardViewRequestId: string | null
  workspaceView: WorkspaceViewResponse | null
  workspaceViewLoading: boolean
  workspaceViewError: string | null
  workspaceViewUpgradeRequired: PlanTier | null
  workspaceViewRequestId: string | null
}

export interface BoardFilterBarProps {
  filters: KanbanBoardFilterState
  labels: BoardLabelItem[]
  members: BoardMemberItem[]
  activeFiltersCount: number
  canFilterMine: boolean
  onChangeFilters: (nextFilters: KanbanBoardFilterState) => void
  onClearFilters: () => void
}

export interface BoardTimelineViewProps {
  data: TimelineViewData
  filteredCardIds: Set<string> | null
  onOpenCard: (cardId: string) => void
}

export interface BoardCalendarViewProps {
  data: CalendarViewData
  lists: BoardFullListItem[]
  canWrite: boolean
  accessMode: ViewAccessMode
  filteredCardIds: Set<string> | null
  currentDate: Date
  displayMode: CalendarDisplayMode
  onChangeDisplayMode: (mode: CalendarDisplayMode) => void
  onNavigatePeriod: (direction: -1 | 1) => void
  onResetToday: () => void
  onOpenCard: (cardId: string) => void
  onCreateCardOnDate: (listId: string, title: string, dueDateIso: string) => Promise<void>
  onMoveCardDueDate: (cardId: string, nextDueDateIso: string) => Promise<void>
}

export interface BoardTableViewProps {
  data: TableViewData
  filteredCardIds: Set<string> | null
  onOpenCard: (cardId: string, boardId?: string) => void
  showBoardColumn?: boolean
}

export interface BoardDashboardViewProps {
  data: DashboardViewData
}

export interface BoardMapViewProps {
  data: MapViewData
  filteredCardIds: Set<string> | null
  onOpenCard: (cardId: string) => void
}

export interface TimelineGroup {
  key: string
  label: string
  items: TimelineViewItem[]
}

export interface TimelineBarGeometry {
  x: number
  width: number
}

export interface TimelineGroupedResult {
  groups: TimelineGroup[]
  unscheduled: TimelineViewItem[]
}

export interface CalendarDayCell {
  isoDate: string
  dayNumber: number
  inCurrentMonth: boolean
  isToday: boolean
  items: CalendarViewItem[]
}

export interface MapProjectedPin {
  item: MapViewItem
  xPercent: number
  yPercent: number
}

export interface DashboardStatusSlice {
  key: string
  label: string
  count: number
  colorClass: string
  strokeColor: string
}

export interface LocalBoardCardFilterContext {
  card: BoardFullCardItem
  filters: KanbanBoardFilterState
  currentUserId: string | null
  nowMs: number
}
