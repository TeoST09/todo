import type { Pool, RowDataPacket } from 'mysql2/promise'
import type { BoardRecordSummary, DbBoardBackgroundType } from '@/types/board'
import type { AppConfig } from '@/types/config'
import type { BoardVisibility, CustomFieldType } from '@/types/db'
import type { CustomFieldOptionItem } from '@/types/kanban'
import type { PlanTier } from '@/types/plan'
import type { SqlParamValue } from '@/types/workspace'

export type DueFilterType = 'overdue' | 'today' | 'week' | 'none'

export interface SearchRouterOptions {
  pool?: Pool
  config?: AppConfig
}

export interface ViewsRouterOptions {
  pool?: Pool
  config?: AppConfig
}

export interface ImportExportRouterOptions {
  pool?: Pool
  config?: AppConfig
}

export interface SearchServiceDependencies {
  pool?: Pool
  config?: AppConfig
}

export interface ViewsServiceDependencies {
  pool?: Pool
  config?: AppConfig
}

export interface ImportExportServiceDependencies {
  pool?: Pool
  config?: AppConfig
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

export type BoardViewType = 'timeline' | 'calendar' | 'table' | 'dashboard' | 'map'

export type WorkspaceViewType = 'table' | 'calendar'

export type ViewAccessMode = 'full' | 'read_only'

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

export interface BoardViewResponse<TData = BoardViewPayloadData> {
  viewType: BoardViewType
  boardId: string
  accessMode: ViewAccessMode
  requiredPlan: PlanTier | null
  data: TData
}

export interface WorkspaceViewResponse<TData = WorkspaceViewPayloadData> {
  viewType: WorkspaceViewType
  workspaceId: string
  accessMode: ViewAccessMode
  requiredPlan: PlanTier | null
  data: TData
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

export interface BoardExportResult {
  format: BoardExportFormat
  filename: string
  contentType: string
  json?: BoardJsonExportPayload
  csv?: string
}

export interface ImportBoardInput {
  format: BoardExportFormat
  title?: string
  visibility?: BoardVisibility
  data?: BoardJsonExportPayload
  csvContent?: string
}

export interface ImportBoardResult {
  board: BoardRecordSummary
  listsCreated: number
  cardsCreated: number
  labelsCreated: number
  checklistsCreated: number
  checklistItemsCreated: number
}

export interface SearchBoardRow extends RowDataPacket {
  id: string
  workspace_id: string
  workspace_name: string
  title: string
  description: string | null
  visibility: BoardVisibility
  background_type: DbBoardBackgroundType
  background_value: string
  is_closed: number
  updated_at: Date | string
}

export interface SearchCardRow extends RowDataPacket {
  id: string
  board_id: string
  board_title: string
  workspace_id: string
  workspace_name: string
  list_id: string
  list_title: string
  title: string
  description: string | null
  is_done: number
  start_date: Date | string | null
  due_date: Date | string | null
  updated_at: Date | string
}

export interface CardLabelJoinRow extends RowDataPacket {
  card_id: string
  label_id: string
  name: string
  color_key: string
}

export interface CardMembersCountRow extends RowDataPacket {
  card_id: string
  members_count: number | string
}

export interface CardVotesCountRow extends RowDataPacket {
  card_id: string
  votes_count: number | string
}

export interface CardMemberJoinRow extends RowDataPacket {
  card_id: string
  user_id: string
  username: string
  full_name: string
  avatar_url: string | null
}

export interface SavedSearchRow extends RowDataPacket {
  id: string
  user_id: string
  name: string
  query_json: string | Record<string, unknown>
  created_at: Date | string
}

export interface CountResultRow extends RowDataPacket {
  total: number | string
}

export interface AccessibleBoardIdRow extends RowDataPacket {
  id: string
}

export interface ViewCardRow extends RowDataPacket {
  id: string
  board_id: string
  board_title: string
  list_id: string
  list_title: string
  title: string
  is_done: number
  start_date: Date | string | null
  due_date: Date | string | null
  location_name: string | null
  location_lat: number | string | null
  location_lng: number | string | null
  updated_at: Date | string
}

export interface CalendarChecklistItemRow extends RowDataPacket {
  id: string
  checklist_id: string
  checklist_title: string
  card_id: string
  board_id: string
  board_title: string
  list_id: string
  list_title: string
  title: string
  is_completed: number
  assignee_id: string | null
  due_date: Date | string
}

export interface ViewCustomFieldDefRow extends RowDataPacket {
  id: string
  board_id: string
  name: string
  field_type: CustomFieldType
  options_json: string | CustomFieldOptionItem[] | null
  show_on_front: number
  position: number
}

export interface ViewCustomFieldValRow extends RowDataPacket {
  card_id: string
  field_id: string
  field_name: string
  field_type: CustomFieldType
  value_text: string | null
  value_number: number | string | null
  value_date: Date | string | null
  value_boolean: number | null
}

export interface DashboardListStatRow extends RowDataPacket {
  list_id: string
  list_title: string
  total_cards: number | string
  completed_cards: number | string
}

export interface DashboardMemberStatRow extends RowDataPacket {
  user_id: string
  username: string
  full_name: string
  avatar_url: string | null
  total_cards: number | string
  completed_cards: number | string
}

export interface DashboardLabelStatRow extends RowDataPacket {
  label_id: string
  name: string
  color_key: string
  total_cards: number | string
}

export interface DashboardDueSummaryRow extends RowDataPacket {
  total_cards: number | string
  completed_cards: number | string
  overdue_cards: number | string
  due_soon_cards: number | string
  upcoming_cards: number | string
  no_due_date_cards: number | string
}

export interface ExportLabelRow extends RowDataPacket {
  id: string
  name: string
  color_key: string
}

export interface ExportListRow extends RowDataPacket {
  id: string
  title: string
  position: number
  color_key: string
  wip_limit: number | null
  is_archived: number
}

export interface ExportCardRow extends RowDataPacket {
  id: string
  list_id: string
  title: string
  description: string | null
  position: number
  is_done: number
  start_date: Date | string | null
  due_date: Date | string | null
  location_name: string | null
  location_lat: number | string | null
  location_lng: number | string | null
  is_archived: number
}

export interface ExportChecklistRow extends RowDataPacket {
  id: string
  card_id: string
  title: string
  position: number
}

export interface ExportChecklistItemRow extends RowDataPacket {
  id: string
  checklist_id: string
  title: string
  is_completed: number
  position: number
  due_date: Date | string | null
}

export interface ParsedCsvCardRow {
  listTitle: string
  cardTitle: string
  description: string | null
  dueDate: string | null
  startDate: string | null
  isDone: boolean
  labelNames: string[]
  isArchived: boolean
}

export interface SqlFilterClause {
  sql: string
  params: SqlParamValue[]
}

export interface ResolvedPremiumViewAccess {
  accessMode: ViewAccessMode
  requiredPlan: PlanTier | null
}

export interface BoardCustomFieldsBundle {
  definitions: ViewCustomFieldDefinition[]
  valuesByCard: Map<string, ViewCustomFieldValue[]>
}

export interface ImportLabelRowToInsert {
  id: string
  name: string
  colorKey: string
}

export interface ImportCustomFieldDefRowToInsert {
  id: string
  name: string
  fieldType: string
  optionsJson: string | null
  showOnFront: number
  position: number
}

export interface ImportListRowToInsert {
  id: string
  title: string
  position: number
  colorKey: string
  wipLimit: number | null
  isArchived: number
}

export interface ImportCardRowToInsert {
  id: string
  listId: string
  title: string
  description: string | null
  position: number
  isDone: number
  startDate: Date | null
  dueDate: Date | null
  locationName: string | null
  locationLat: number | null
  locationLng: number | null
  isArchived: number
}

export interface ImportCardLabelLink {
  cardId: string
  labelId: string
}

export interface ImportChecklistRowToInsert {
  id: string
  cardId: string
  title: string
  position: number
}

export interface ImportChecklistItemRowToInsert {
  id: string
  checklistId: string
  title: string
  isCompleted: number
  position: number
  dueDate: Date | null
}

export interface ImportCustomFieldValueRowToInsert {
  cardId: string
  fieldId: string
  valueText: string | null
  valueNumber: number | null
  valueDate: Date | null
  valueBoolean: number | null
}
