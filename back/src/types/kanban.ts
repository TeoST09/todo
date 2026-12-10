import type { Pool, RowDataPacket } from 'mysql2/promise'
import type { BoardLabelItem, BoardRecordSummary } from '@/types/board'
import type { AppConfig } from '@/types/config'
import type { BoardRole, CustomFieldType } from '@/types/db'
import type { PlanTier } from '@/types/plan'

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

export type CardType = 'standard' | 'link' | 'template'

export type CardCoverType = 'none' | 'color' | 'attachment'

export type CardCoverSize = 'header' | 'full'

export type ListSortBy = 'created_at' | 'title' | 'due_date' | 'votes' | 'custom_field'

export type SortDirection = 'asc' | 'desc'

export interface KanbanServiceDependencies {
  pool?: Pool
  config?: AppConfig
}

export interface KanbanRouterOptions {
  pool?: Pool
  config?: AppConfig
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

export interface CreateListInput {
  title: string
  position?: number
  wipLimit?: number | null
  colorKey?: PremiumListColorKey | null
}

export interface UpdateListInput {
  title?: string
  wipLimit?: number | null
  colorKey?: PremiumListColorKey | null
}

export interface ReorderListItemInput {
  id: string
  position: number
}

export interface ReorderListsInput {
  listIds?: string[]
  items?: ReorderListItemInput[]
}

export interface CopyListInput {
  title?: string
  targetBoardId?: string
  position?: number
}

export interface CopyListResult {
  list: ListSummaryItem
  copiedCardsCount: number
}

export interface MoveListInput {
  targetBoardId?: string
  position?: number
}

export interface SortListCardsInput {
  sortBy: ListSortBy
  direction?: SortDirection
  customFieldId?: string
}

export interface SortListCardsResult {
  listId: string
  orderedCardIds: string[]
}

export interface MoveAllCardsInput {
  targetListId: string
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

export interface CreateLabelInput {
  name?: string
  colorKey: string
}

export interface UpdateLabelInput {
  name?: string
  colorKey?: string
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

export interface BoardFullWorkspaceSummary {
  id: string
  name: string
  slug: string
  planTier: PlanTier
  previousPlanTier: PlanTier | null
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

export interface CreateCardInput {
  title: string
  description?: string | null
  position?: number
  cardType?: CardType
  linkUrl?: string | null
  isSeparator?: boolean
  startDate?: string | null
  dueDate?: string | null
  dueReminderMinutes?: number | null
  coverType?: CardCoverType
  coverValue?: string | null
  coverSize?: CardCoverSize
  locationName?: string | null
  locationLat?: number | null
  locationLng?: number | null
}

export interface UpdateCardInput {
  title?: string
  description?: string | null
  cardType?: CardType
  linkUrl?: string | null
  isSeparator?: boolean
  isDone?: boolean
  startDate?: string | null
  dueDate?: string | null
  dueReminderMinutes?: number | null
  coverType?: CardCoverType
  coverValue?: string | null
  coverSize?: CardCoverSize
  locationName?: string | null
  locationLat?: number | null
  locationLng?: number | null
  expectedVersion?: number
}

export interface MoveCardInput {
  targetListId: string
  targetBoardId?: string
  position?: number
}

export interface MoveCardResult {
  card: CardSummaryItem
  activityId: string
}

export interface CopyCardInput {
  targetListId?: string
  newTitle?: string
  position?: number
  copyChecklists?: boolean
  copyMembers?: boolean
  copyAttachments?: boolean
  copyLabels?: boolean
  copyStickers?: boolean
  copyCustomFields?: boolean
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

export interface CreateCardMirrorInput {
  targetBoardId?: string
  targetListId: string
  position?: number
}

export interface CardMirrorItem {
  id: string
  sourceCardId: string
  targetBoardId: string
  targetListId: string
  position: number
  createdBy: string | null
  createdAt: string
}

export interface ArchiveCardResult {
  card: CardSummaryItem
  activityId: string
}

export interface ChecklistItemRecord {
  id: string
  checklistId: string
  title: string
  isCompleted: boolean
  position: number
  assigneeId: string | null
  assigneeUsername: string | null
  assigneeFullName: string | null
  assigneeAvatarUrl: string | null
  dueDate: string | null
  createdAt: string
  updatedAt: string
}

export interface ChecklistSummary {
  id: string
  cardId: string
  title: string
  position: number
  createdAt: string
}

export interface ChecklistWithItems extends ChecklistSummary {
  items: ChecklistItemRecord[]
}

export interface CreateChecklistInput {
  title: string
  position?: number
}

export interface UpdateChecklistInput {
  title?: string
  position?: number
}

export interface CreateChecklistItemInput {
  title: string
  position?: number
  assigneeId?: string | null
  dueDate?: string | null
}

export interface UpdateChecklistItemInput {
  title?: string
  isCompleted?: boolean
  position?: number
  assigneeId?: string | null
  dueDate?: string | null
}

export interface ReorderChecklistItemEntry {
  id: string
  position: number
}

export interface ReorderChecklistItemsInput {
  itemIds?: string[]
  items?: ReorderChecklistItemEntry[]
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

export interface AttachmentItem {
  id: string
  cardId: string
  uploadedBy: string | null
  fileName: string
  mimeType: string
  sizeBytes: number
  isCover: boolean
  downloadUrl: string
  createdAt: string
}

export interface UpdateAttachmentInput {
  isCover: boolean
}

export interface AttachmentUploadInput {
  originalName: string
  mimeType: string
  sizeBytes: number
  buffer?: Buffer
  tempFilePath?: string
}

export interface PreparedAttachmentCopy {
  id: string
  fileName: string
  mimeType: string
  sizeBytes: number
  storagePath: string
  isCover: number
}

export interface AttachmentDownloadInfo {
  id: string
  fileName: string
  mimeType: string
  filePath: string
}

export interface CommentReactionSummary {
  emoji: string
  count: number
  userIds: string[]
  reactedByMe: boolean
}

export interface CommentMentionSummary {
  userId: string
  username: string
  fullName: string
}

export interface CommentItem {
  id: string
  cardId: string
  userId: string
  username: string
  fullName: string
  avatarUrl: string | null
  body: string
  editedAt: string | null
  createdAt: string
  reactions: CommentReactionSummary[]
}

export interface CommentsQuery {
  limit?: number
  offset?: number
}

export interface CreateCommentInput {
  body: string
}

export interface UpdateCommentInput {
  body: string
}

export interface CreateCommentResult {
  comment: CommentItem
  mentions: CommentMentionSummary[]
}

export interface CreateCustomFieldInput {
  name: string
  fieldType: CustomFieldType
  options?: CustomFieldOptionItem[]
  showOnFront?: boolean
  position?: number
}

export interface UpdateCustomFieldInput {
  name?: string
  options?: CustomFieldOptionItem[]
  showOnFront?: boolean
  position?: number
}

export interface UpsertCustomFieldValueInput {
  valueText?: string | null
  valueNumber?: number | null
  valueDate?: string | null
  valueBoolean?: boolean | null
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

export interface StickersQuery {
  workspaceId?: string
  limit?: number
}

export interface CreateStickerInput {
  name: string
  category?: string
  workspaceId?: string | null
}

export interface ApplyCardStickerInput {
  stickerId: string
  posX?: number
  posY?: number
  rotation?: number
  zIndex?: number
}

export interface UpdateCardStickerInput {
  posX?: number
  posY?: number
  rotation?: number
  zIndex?: number
}

export interface SafeFileResolution {
  filePath: string
  contentType: string
}

export interface CardPermissions {
  effectiveRole: BoardRole
  readOnly: boolean
  canWrite: boolean
  canManageBoard: boolean
  canComment: boolean
}

export interface CardDetailResponse extends CardSummaryItem {
  members: CardMemberSummary[]
  labels: BoardLabelItem[]
  checklists: ChecklistWithItems[]
  attachments: AttachmentItem[]
  comments: CommentItem[]
  votesCount: number
  hasVoted: boolean
  customFieldValues: CustomFieldValueItem[]
  customFieldsReadOnly: boolean
  stickers: CardStickerItem[]
  mirrors: CardMirrorItem[]
  isWatched: boolean
  isMuted: boolean
  permissions: CardPermissions
}

export type UndoActionPayload =
  | {
      type: 'move_card'
      cardId: string
      previousBoardId: string
      previousListId: string
      previousPosition: number
    }
  | {
      type: 'archive_card'
      cardId: string
      boardId: string
    }
  | {
      type: 'archive_list'
      listId: string
      boardId: string
    }
  | {
      type: 'toggle_card_done'
      cardId: string
      boardId: string
      previousIsDone: boolean
      previousDoneAt: string | null
    }

export interface UndoActivityResult {
  activityId: string
  undoneAt: string
  undoType: UndoActionPayload['type']
  entityId: string
}

export interface ListRecordRow extends RowDataPacket {
  id: string
  board_id: string
  title: string
  position: number
  color_key: string
  wip_limit: number | null
  is_archived: number
  archived_at: Date | string | null
  created_at: Date | string
  updated_at: Date | string
}

export interface CardRecordRow extends RowDataPacket {
  id: string
  board_id: string
  list_id: string
  title: string
  description: string | null
  position: number
  card_type: CardType
  link_url: string | null
  is_separator: number
  is_done: number
  done_at: Date | string | null
  start_date: Date | string | null
  due_date: Date | string | null
  due_reminder_minutes: number | null
  cover_type: CardCoverType
  cover_value: string | null
  cover_size: CardCoverSize
  location_name: string | null
  location_lat: number | string | null
  location_lng: number | string | null
  is_archived: number
  archived_at: Date | string | null
  version: number
  created_by: string | null
  created_at: Date | string
  updated_at: Date | string
}

export interface CardMirrorJoinRow extends CardRecordRow {
  mirror_id: string
  mirror_target_board_id: string
  mirror_target_list_id: string
  mirror_position: number
}

export interface CardMirrorRow extends RowDataPacket {
  id: string
  source_card_id: string
  target_board_id: string
  target_list_id: string
  position: number
  created_by: string | null
  created_at: Date | string
}

export interface CardLabelRelationRow extends RowDataPacket {
  card_id: string
  label_id: string
}

export interface CardMemberJoinRow extends RowDataPacket {
  card_id: string
  user_id: string
  username: string
  full_name: string
  avatar_url: string | null
}

export interface CardStickerJoinRow extends RowDataPacket {
  id: string
  card_id: string
  sticker_id: string
  name: string
  asset_url: string
  is_animated: number
  pos_x: number | string
  pos_y: number | string
  rotation: number | string
  z_index: number
  created_at: Date | string
}

export interface CardStickerRecordRow extends RowDataPacket {
  id: string
  card_id: string
  sticker_id: string
  pos_x: number | string
  pos_y: number | string
  rotation: number | string
  z_index: number
  created_at: Date | string
}

export interface CustomFieldDefRecordRow extends RowDataPacket {
  id: string
  board_id: string
  name: string
  field_type: CustomFieldType
  options_json: string | CustomFieldOptionItem[] | null
  show_on_front: number
  position: number
  created_at: Date | string
}

export interface CustomFieldValJoinRow extends RowDataPacket {
  card_id: string
  field_id: string
  field_type: CustomFieldType
  value_text: string | null
  value_number: number | string | null
  value_date: Date | string | null
  value_boolean: number | null
  updated_at: Date | string
}

export interface CardCountGroupRow extends RowDataPacket {
  card_id: string
  total: number
}

export interface CardChecklistProgressRow extends RowDataPacket {
  card_id: string
  total_items: number
  completed_items: number
}

export interface WatcherEntityIdRow extends RowDataPacket {
  entity_id: string
}

export interface PublicBoardIdRow extends RowDataPacket {
  id: string
}

export interface MaxPositionRow extends RowDataPacket {
  max_position: number | null
}

export interface ListCardSortRow extends RowDataPacket {
  id: string
  title: string
  created_at: Date | string
  due_date: Date | string | null
  votes_count: number
  cf_number: number | string | null
  cf_date: Date | string | null
}

export interface LabelRecordRow extends RowDataPacket {
  id: string
  board_id: string
  name: string
  color_key: string
  created_at: Date | string
}

export interface CardAttachmentPathRow extends RowDataPacket {
  storage_path: string
}

export interface ChecklistRecordRow extends RowDataPacket {
  id: string
  card_id: string
  title: string
  position: number
  created_at: Date | string
}

export interface ChecklistItemJoinRow extends RowDataPacket {
  id: string
  checklist_id: string
  title: string
  is_completed: number
  position: number
  assignee_id: string | null
  assignee_username: string | null
  assignee_full_name: string | null
  assignee_avatar_url: string | null
  due_date: Date | string | null
  created_at: Date | string
  updated_at: Date | string
}

export interface ChecklistWithCardBoardRow extends RowDataPacket {
  id: string
  card_id: string
  board_id: string
  title: string
  position: number
  created_at: Date | string
}

export interface ChecklistItemWithCardBoardRow extends RowDataPacket {
  id: string
  checklist_id: string
  card_id: string
  board_id: string
  title: string
  is_completed: number
  position: number
  assignee_id: string | null
  due_date: Date | string | null
  created_at: Date | string
  updated_at: Date | string
}

export interface MyChecklistItemJoinRow extends RowDataPacket {
  id: string
  checklist_id: string
  checklist_title: string
  card_id: string
  card_title: string
  board_id: string
  board_title: string
  title: string
  is_completed: number
  due_date: Date | string | null
  updated_at: Date | string
}

export interface AttachmentRecordRow extends RowDataPacket {
  id: string
  card_id: string
  uploaded_by: string | null
  file_name: string
  mime_type: string
  size_bytes: number
  storage_path: string
  is_cover: number
  created_at: Date | string
}

export interface AttachmentWithBoardRow extends AttachmentRecordRow {
  board_id: string
}

export interface CommentJoinRow extends RowDataPacket {
  id: string
  card_id: string
  user_id: string
  username: string
  full_name: string
  avatar_url: string | null
  body: string
  edited_at: Date | string | null
  created_at: Date | string
}

export interface CommentWithBoardRow extends RowDataPacket {
  id: string
  card_id: string
  board_id: string
  user_id: string
  body: string
  edited_at: Date | string | null
  created_at: Date | string
}

export interface CommentReactionRow extends RowDataPacket {
  comment_id: string
  user_id: string
  emoji: string
}

export interface MentionUserRow extends RowDataPacket {
  user_id: string
  username: string
  full_name: string
}

export interface StickerRecordRow extends RowDataPacket {
  id: string
  workspace_id: string | null
  user_id: string | null
  name: string
  category: string
  asset_url: string
  is_animated: number
  is_system: number
  created_at: Date | string
}

export interface ActivityUndoRow extends RowDataPacket {
  id: string
  workspace_id: string
  board_id: string | null
  card_id: string | null
  actor_id: string | null
  action_type: string
  undo_payload_json: string | UndoActionPayload | null
  undone_at: Date | string | null
  created_at: Date | string
}

export interface BoardMemberEligibilityRow extends RowDataPacket {
  user_id: string
  username: string
  full_name: string
  avatar_url: string | null
  is_active: number
  has_board_membership: number
  has_workspace_membership: number
}
