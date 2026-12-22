import type {
  BoardActivityItem,
  BoardFullCardItem,
  BoardFullListItem,
  CardCoverSize,
  CardCoverType,
  CardMemberSummary,
  CardStickerItem,
  CardSummaryItem,
  CardType,
  CopyCardCounts,
  CustomFieldDefinitionItem,
  CustomFieldValueItem,
  StickerItem
} from '@/types/kanban'
import type { PlanTier } from '@/types/ui'
import type {
  BoardLabelItem,
  BoardMemberItem,
  BoardRole,
  WorkspaceListItem
} from '@/types/workspace'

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

export interface CardMirrorItem {
  id: string
  sourceCardId: string
  targetBoardId: string
  targetListId: string
  position: number
  createdBy: string | null
  createdAt: string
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

export interface CardDetailApiData {
  card: CardDetailResponse
}

export interface UpdateCardPayload {
  cardId: string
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

export interface CardLabelTogglePayload {
  cardId: string
  labelId: string
  assigned: boolean
  label?: BoardLabelItem
}

export interface CardLabelToggleResult {
  cardId: string
  labelId: string
  assigned: boolean
  label?: BoardLabelItem
}

export interface CardMemberTogglePayload {
  cardId: string
  memberUserId: string
  assigned: boolean
}

export interface AssignCardMemberApiData {
  cardId: string
  member: CardMemberSummary
}

export interface RemoveCardMemberApiData {
  cardId: string
  memberUserId: string
  removed: true
}

export interface CardMemberToggleResult {
  cardId: string
  memberUserId: string
  assigned: boolean
  member?: CardMemberSummary
}

export interface CardVoteTogglePayload {
  cardId: string
  hasVoted: boolean
}

export interface CardVoteApiData {
  cardId: string
  hasVoted: boolean
  votesCount: number
}

export interface CardWatchTogglePayload {
  cardId: string
  isWatched: boolean
}

export interface CardWatchApiData {
  cardId: string
  isWatched: boolean
}

export interface CardMuteTogglePayload {
  cardId: string
  isMuted: boolean
}

export interface CardMuteApiData {
  cardId: string
  isMuted: boolean
}

export interface CardTemplateTogglePayload {
  cardId: string
  isTemplate: boolean
}

export interface CopyCardDetailPayload {
  cardId: string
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

export interface CopyCardDetailResult {
  card: CardSummaryItem
  copiedCounts: CopyCardCounts
}

export interface CreateCardMirrorPayload {
  cardId: string
  targetBoardId?: string
  targetListId: string
  position?: number
}

export interface CreateCardMirrorApiData {
  mirror: CardMirrorItem
}

export interface DeleteCardMirrorApiData {
  mirrorId: string
  deleted: true
}

export interface CreateChecklistPayload {
  cardId: string
  title: string
}

export interface ChecklistApiData {
  checklist: ChecklistWithItems
}

export interface UpdateChecklistPayload {
  checklistId: string
  title: string
}

export interface ChecklistSummaryApiData {
  checklist: ChecklistSummary
}

export interface DeleteChecklistApiData {
  checklistId: string
  deleted: true
}

export interface CreateChecklistItemPayload {
  checklistId: string
  title: string
  assigneeId?: string | null
  dueDate?: string | null
}

export interface UpdateChecklistItemPayload {
  checklistId: string
  itemId: string
  title?: string
  isCompleted?: boolean
  assigneeId?: string | null
  dueDate?: string | null
}

export interface DeleteChecklistItemPayload {
  checklistId: string
  itemId: string
}

export interface ReorderChecklistItemsPayload {
  checklistId: string
  itemIds: string[]
}

export interface ChecklistItemApiData {
  item: ChecklistItemRecord
}

export interface ChecklistItemsApiData {
  items: ChecklistItemRecord[]
}

export interface DeleteChecklistItemApiData {
  itemId: string
  deleted: true
}

export interface DeleteChecklistItemResult extends DeleteChecklistItemApiData {
  checklistId: string
}

export interface ReorderChecklistItemsResult extends ChecklistItemsApiData {
  checklistId: string
}

export interface ChecklistItemMetaPatch {
  assigneeId?: string | null
  dueDate?: string | null
}

export interface CreateChecklistItemBody {
  title: string
  assigneeId?: string | null
  dueDate?: string | null
}

export interface CreateCommentBody {
  body: string
}

export interface UploadAttachmentPayload {
  cardId: string
  file: File
}

export interface UpdateAttachmentCoverPayload {
  attachmentId: string
  isCover: boolean
}

export interface AttachmentApiData {
  attachment: AttachmentItem
}

export interface DeleteAttachmentApiData {
  attachmentId: string
  deleted: true
}

export interface CreateCommentPayload {
  cardId: string
  body: string
}

export interface CreateCommentApiData {
  comment: CommentItem
  mentions: CommentMentionSummary[]
}

export interface UpdateCommentPayload {
  commentId: string
  body: string
}

export interface CommentApiData {
  comment: CommentItem
}

export interface DeleteCommentApiData {
  commentId: string
  deleted: true
}

export interface ToggleCommentReactionPayload {
  commentId: string
  emoji: string
  reactedByMe: boolean
  userId: string
}

export interface ToggleCommentReactionResult {
  commentId: string
  emoji: string
  added: boolean
  userId: string
}

export interface CustomFieldValuePatch {
  valueText?: string | null
  valueNumber?: number | null
  valueDate?: string | null
  valueBoolean?: boolean | null
}

export interface UpsertCustomFieldValuePayload extends CustomFieldValuePatch {
  cardId: string
  fieldId: string
}

export interface CustomFieldValueApiData {
  value: CustomFieldValueItem
}

export interface ApplyCardStickerPayload {
  cardId: string
  stickerId: string
  posX?: number
  posY?: number
  rotation?: number
  zIndex?: number
}

export interface RemoveCardStickerPayload {
  cardId: string
  cardStickerId: string
}

export interface CardStickerApiData {
  sticker: CardStickerItem
}

export interface DeleteCardStickerApiData {
  cardStickerId: string
  deleted: true
}

export interface DeleteCardStickerResult extends DeleteCardStickerApiData {
  cardId: string
}

export interface UploadCustomStickerPayload {
  name: string
  category?: string
  workspaceId?: string | null
  file: File
}

export interface StickerApiData {
  sticker: StickerItem
}

export interface CardConflictState {
  message: string
  latestCard: CardDetailResponse | null
}

export interface CardDetailSliceState {
  card: CardDetailResponse | null
  loading: boolean
  error: string | null
  saving: boolean
  conflict: CardConflictState | null
  activeRequestId: string | null
}

export interface FetchCardDetailInput {
  cardId: string
  fallbackCard?: BoardFullCardItem | null
  fallbackLabels?: BoardLabelItem[]
  isPublicReadOnly?: boolean
  background?: boolean
}

export interface StoredCardDraftsMap {
  userId: string
  byCard: Record<string, string>
  order?: string[]
}

export type MarkdownInlineNode =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'italic'; value: string }
  | { type: 'code'; value: string }
  | { type: 'link'; label: string; href: string }

export type MarkdownBlockNode =
  | { type: 'heading'; level: 1 | 2 | 3; children: MarkdownInlineNode[] }
  | { type: 'paragraph'; children: MarkdownInlineNode[] }
  | { type: 'list'; items: MarkdownInlineNode[][] }
  | { type: 'quote'; children: MarkdownInlineNode[] }
  | { type: 'codeBlock'; content: string }

export type MarkdownFormatAction = 'bold' | 'italic' | 'code' | 'list' | 'link' | 'heading'

export interface MarkdownGuideItem {
  syntax: string
  labelKey: string
}

export type CardAddPopoverTab =
  | 'labels'
  | 'dates'
  | 'checklist'
  | 'members'
  | 'attachments'
  | 'customFields'
  | 'location'
  | 'cover'
  | 'stickers'

export type CardActionsModalMode = 'copy' | 'move' | 'mirror'

export type CardTargetPosition = 'top' | 'bottom'

export type QuickEditPopoverSection = 'root' | 'labels' | 'members' | 'move' | 'dates'

export type CardDueStatus = 'none' | 'completed' | 'overdue' | 'soon' | 'upcoming'

export type CardActivityPanelTab = 'comments' | 'activity'

export interface DueReminderOption {
  minutes: number | null
  labelKey: string
}

export interface LocationCityPreset {
  id: string
  name: string
  lat: number
  lng: number
}

export interface StickerPositionPreset {
  id: string
  labelKey: string
  posX: number
  posY: number
  rotation: number
}

export interface CommentReactionOption {
  emoji: string
  labelKey: string
}

export interface UndoStackEntry {
  id: string
  activityId?: string
  type: 'move_card' | 'archive_card' | 'toggle_card_done' | 'archive_list'
  cardId?: string
  listId?: string
  previousListId?: string
  previousPosition?: number
  targetListId?: string
  targetPosition?: number
  previousIsDone?: boolean
  nextIsDone?: boolean
  label: string
}

export interface RepeatableCardAction {
  type: 'assign_label' | 'assign_member' | 'move_card' | 'toggle_done'
  labelId?: string
  memberUserId?: string
  targetListId?: string
  isDone?: boolean
  description: string
}

export interface ConfettiBurstProps {
  active: boolean
  reduceMotion: boolean
}

export interface CardDescriptionEditorProps {
  cardId: string
  userId: string | null
  description: string | null
  canWrite: boolean
  saving: boolean
  version: number
  onSaveDescription: (nextDescription: string | null) => Promise<boolean>
}

export interface CardChecklistsSectionProps {
  cardId: string
  checklists: ChecklistWithItems[]
  boardMembers: BoardMemberItem[]
  canWrite: boolean
  autoFocusNewChecklist?: boolean
  onChecklistAdded?: () => void
}

export interface CardAttachmentsSectionProps {
  cardId: string
  attachments: AttachmentItem[]
  workspacePlanTier: PlanTier
  canWrite: boolean
  openPickerSignal?: number
  onCoverChanged: (attachmentId: string, isCover: boolean) => void
}

export interface CardCustomFieldsSectionProps {
  cardId: string
  definitions: CustomFieldDefinitionItem[]
  values: CustomFieldValueItem[]
  customFieldsReadOnly: boolean
  workspacePlanTier: PlanTier
  canWrite: boolean
  onRequestUpgrade: (featureName: string, requiredPlan: PlanTier) => void
}

export interface CardCommentsActivitySectionProps {
  cardId: string
  boardId: string
  comments: CommentItem[]
  activityItems: BoardActivityItem[]
  boardMembers: BoardMemberItem[]
  currentUserId: string | null
  canComment: boolean
  canManageBoard: boolean
  highlightedCommentId: string | null
}

export interface CardAddPopoversProps {
  card: CardDetailResponse
  activeTab: CardAddPopoverTab | null
  boardLabels: BoardLabelItem[]
  boardMembers: BoardMemberItem[]
  stickers: StickerItem[]
  workspaceId: string
  workspacePlanTier: PlanTier
  canWrite: boolean
  onClose: () => void
  onRequestUpgrade: (featureName: string, requiredPlan: PlanTier) => void
  onTriggerConfetti: () => void
  onRecordRepeatable?: (action: RepeatableCardAction) => void
}

export interface CardActionsModalProps {
  open: boolean
  mode: CardActionsModalMode
  card: CardDetailResponse
  lists: BoardFullListItem[]
  workspaces: WorkspaceListItem[]
  workspacePlanTier: PlanTier
  onClose: () => void
  onRequestUpgrade: (featureName: string, requiredPlan: PlanTier) => void
  onCardMoved?: (targetBoardId: string, targetListId: string, activityId: string) => void
  onCardCopied?: (newCardId: string) => void
}

export type QuickEditFocusTarget = 'title' | 'labels' | 'dates' | 'members' | 'root'

export interface QuickCardActionsPopoverProps {
  card: BoardFullCardItem
  boardLabels: BoardLabelItem[]
  boardMembers: BoardMemberItem[]
  lists: BoardFullListItem[]
  canWrite: boolean
  initialFocus?: QuickEditFocusTarget
  onClose: () => void
  onOpenFullCard: (card: BoardFullCardItem) => void
  onCardArchived: (card: BoardFullCardItem, activityId: string) => void
  onCardMoved: (card: BoardFullCardItem, targetListId: string, activityId: string) => void
  onRecordRepeatable: (action: RepeatableCardAction) => void
}

export interface CardDetailModalProps {
  open: boolean
  cardId: string | null
  boardId: string
  isPublicRoute: boolean
  offlineReadOnly?: boolean
  lists: BoardFullListItem[]
  boardLabels: BoardLabelItem[]
  boardMembers: BoardMemberItem[]
  customFields: CustomFieldDefinitionItem[]
  stickers: StickerItem[]
  activityItems: BoardActivityItem[]
  workspaces: WorkspaceListItem[]
  workspaceId: string
  workspacePlanTier: PlanTier
  initialAddTab?: CardAddPopoverTab | null
  addTabSignal?: number
  focusTitleSignal?: number
  onClose: () => void
  onOpenAutomation: (presetLabel?: string) => void
  onRequestUpgrade: (featureName: string, requiredPlan: PlanTier) => void
  onRecordUndo: (entry: UndoStackEntry) => void
  onRecordRepeatable: (action: RepeatableCardAction) => void
  onNavigateToCard: (nextCardId: string) => void
}
