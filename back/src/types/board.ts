import type { Pool, RowDataPacket } from 'mysql2/promise'
import type { AppConfig } from '@/types/config'
import type {
  BoardRole,
  BoardVisibility,
  CustomFieldType,
  ListColorKey,
  TemplateCategory,
  WorkspaceRole
} from '@/types/db'
import type { PlanTier } from '@/types/plan'
import type { WorkspaceBoardCreationPolicy, WorkspaceVisibility } from '@/types/workspace'

export type DbBoardBackgroundType = 'solid' | 'gradient' | 'pattern' | 'image'

export type ApiBoardBackgroundType =
  'solid' | 'color' | 'gradient' | 'pattern' | 'gallery' | 'image'

export type BoardCommentsScope = 'disabled' | 'members' | 'workspace' | 'observers'

export type BoardMembersScope = 'admins_only' | 'all_members'

export type BoardInvitationsScope = 'admins_only' | 'all_members'

export interface BoardServiceDependencies {
  pool?: Pool
  config?: AppConfig
}

export interface BoardRouterOptions {
  pool?: Pool
  config?: AppConfig
}

export interface TemplateServiceDependencies {
  pool?: Pool
  config?: AppConfig
}

export interface TemplateRouterOptions {
  pool?: Pool
  config?: AppConfig
}

export interface BoardAccessOptions {
  shareToken?: string
  allowClosed?: boolean
  requireAdmin?: boolean
}

export interface BoardSettings {
  allowCommentsScope: BoardCommentsScope
  allowMembersScope: BoardMembersScope
  allowInvitationsScope: BoardInvitationsScope
  showCardCovers: boolean
  votingEnabled: boolean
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

export interface BoardAccessContext {
  board: BoardRecordSummary
  workspace: {
    id: string
    name: string
    slug: string
    visibility: WorkspaceVisibility
    whoCanCreateBoards: WorkspaceBoardCreationPolicy
    planTier: PlanTier
    previousPlanTier: PlanTier | null
  }
  boardRole: BoardRole | null
  workspaceRole: WorkspaceRole | null
  effectiveRole: BoardRole
  isGlobalAdmin: boolean
  readOnly: boolean
  canWrite: boolean
  canManageBoard: boolean
}

export interface BoardMemberItem {
  userId: string
  username: string
  fullName: string
  avatarUrl: string | null
  role: BoardRole
  joinedAt: string
}

export interface BoardLabelItem {
  id: string
  boardId: string
  name: string
  colorKey: string
  createdAt: string
}

export interface BoardDetailResponse extends BoardRecordSummary {
  workspaceName: string
  effectiveRole: BoardRole
  readOnly: boolean
  canWrite: boolean
  canManageBoard: boolean
  isStarred: boolean
  isWatching: boolean
  isMuted: boolean
  members: BoardMemberItem[]
  admins: BoardMemberItem[]
  labels: BoardLabelItem[]
}

export interface ClosedBoardItem {
  id: string
  workspaceId: string
  workspaceName: string
  title: string
  description: string | null
  visibility: BoardVisibility
  backgroundType: DbBoardBackgroundType
  backgroundValue: string
  closedAt: string | null
  updatedAt: string
}

export interface PublicBoardCardItem {
  id: string
  listId: string
  title: string
  description: string | null
  position: number
  isDone: boolean
  dueDate: string | null
  coverType: 'none' | 'color' | 'attachment'
  coverValue: string | null
  labelIds: string[]
}

export interface PublicBoardListItem {
  id: string
  title: string
  position: number
  colorKey: ListColorKey
  cards: PublicBoardCardItem[]
}

export interface PublicBoardResponse {
  id: string
  workspaceId: string
  workspaceName: string
  title: string
  description: string | null
  visibility: 'public'
  backgroundType: DbBoardBackgroundType
  backgroundValue: string
  showCardCovers: boolean
  effectiveRole: 'observer'
  readOnly: true
  canWrite: false
  canManageBoard: false
  labels: BoardLabelItem[]
  lists: PublicBoardListItem[]
  updatedAt: string
}

export interface CreateBoardInput {
  workspaceId: string
  title: string
  description?: string | null
  visibility?: BoardVisibility
  backgroundType?: ApiBoardBackgroundType
  backgroundValue?: string
  collectionId?: string | null
  createDefaultLists?: boolean
}

export interface UpdateBoardInput {
  title?: string
  description?: string | null
  visibility?: BoardVisibility
  collectionId?: string | null
  backgroundType?: ApiBoardBackgroundType
  backgroundValue?: string
  workspaceId?: string
  allowCommentsScope?: BoardCommentsScope
  allowMembersScope?: BoardMembersScope
  allowInvitationsScope?: BoardInvitationsScope
  showCardCovers?: boolean
  votingEnabled?: boolean
}

export interface RevokeShareLinkInput {
  disablePublic?: boolean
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

export interface CopyBoardInput {
  newTitle: string
  targetWorkspaceId?: string
  visibility?: BoardVisibility
  copyLists?: boolean
  copyCards?: boolean
  copyLabels?: boolean
  copyChecklists?: boolean
  copyCustomFields?: boolean
  keepMembers?: boolean
}

export interface CopyBoardResult {
  board: BoardDetailResponse
  copiedCounts: {
    lists: number
    cards: number
    labels: number
    checklists: number
    customFields: number
    members: number
  }
}

export interface AddBoardMemberInput {
  userId: string
  role?: BoardRole
}

export interface UpdateBoardMemberRoleInput {
  role: BoardRole
}

export interface BoardActivityQuery {
  limit?: number
  offset?: number
  onlyComments?: boolean
  actorId?: string
  actionType?: string
  from?: string
  to?: string
}

export interface BoardActivityItem {
  id: string
  workspaceId: string
  boardId: string | null
  cardId: string | null
  actionType: string
  summary: string
  metadata: Record<string, unknown> | null
  actor: {
    id: string
    username: string
    fullName: string
    avatarUrl: string | null
  } | null
  createdAt: string
}

export interface BoardActivityResponse {
  items: BoardActivityItem[]
  pagination: {
    limit: number
    offset: number
    total: number
  }
}

export interface ArchivedListItem {
  id: string
  title: string
  position: number
  colorKey: ListColorKey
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

export interface ClosedBoardsQuery {
  workspaceId?: string
  limit?: number
  offset?: number
}

export interface BoardArchivedQuery {
  limit?: number
  offset?: number
}

export interface BoardArchivedResponse {
  lists: ArchivedListItem[]
  cards: ArchivedCardItem[]
}

export interface ConvertBoardToTemplateInput {
  category: TemplateCategory
  visibility: BoardVisibility
}

export interface TemplateSummaryItem {
  id: string
  source: 'system' | 'board'
  slug: string | null
  workspaceId: string | null
  category: TemplateCategory
  visibility: BoardVisibility
  title: string
  description: string | null
  backgroundType: DbBoardBackgroundType
  backgroundValue: string
  listsCount: number
  cardsCount: number
}

export interface TemplateGalleryResponse {
  templates: TemplateSummaryItem[]
  categories: TemplateCategory[]
}

export interface TemplatePreviewChecklistItem {
  title: string
  isCompleted: boolean
}

export interface TemplatePreviewChecklist {
  title: string
  items: TemplatePreviewChecklistItem[]
}

export interface TemplatePreviewCard {
  id: string
  title: string
  description: string | null
  labels: string[]
  checklists: TemplatePreviewChecklist[]
}

export interface TemplatePreviewList {
  id: string
  title: string
  colorKey: ListColorKey
  cards: TemplatePreviewCard[]
}

export interface TemplatePreviewResponse {
  id: string
  source: 'system' | 'board'
  slug: string | null
  workspaceId: string | null
  category: TemplateCategory
  visibility: BoardVisibility
  title: string
  description: string | null
  backgroundType: DbBoardBackgroundType
  backgroundValue: string
  labels: Array<{ name: string; colorKey: string }>
  lists: TemplatePreviewList[]
}

export interface UseTemplateInput {
  workspaceId: string
  title?: string
  visibility?: BoardVisibility
}

export interface UseTemplateResult {
  board: BoardDetailResponse
  sourceTemplateId: string
  createdCounts: {
    lists: number
    cards: number
    labels: number
    checklists: number
  }
}

export interface TemplateListQuery {
  category?: TemplateCategory
  search?: string
  limit?: number
  offset?: number
}

export interface BoardAccessRow extends RowDataPacket {
  id: string
  workspace_id: string
  collection_id: string | null
  title: string
  description: string | null
  visibility: BoardVisibility
  public_share_token: string | null
  background_type: DbBoardBackgroundType
  background_value: string
  is_closed: number
  closed_at: Date | string | null
  is_template: number
  template_category: TemplateCategory | null
  template_visibility: BoardVisibility | null
  allow_comments_scope: BoardCommentsScope
  allow_members_scope: BoardMembersScope
  allow_invitations_scope: BoardInvitationsScope
  show_card_covers: number
  voting_enabled: number
  created_by: string | null
  created_at: Date | string
  updated_at: Date | string
  workspace_name: string
  workspace_slug: string
  workspace_visibility: WorkspaceVisibility
  workspace_who_can_create_boards: WorkspaceBoardCreationPolicy
  workspace_plan_tier: PlanTier
  workspace_previous_plan_tier: PlanTier | null
  board_role: BoardRole | null
  workspace_role: WorkspaceRole | null
}

export interface BoardMemberRow extends RowDataPacket {
  user_id: string
  username: string
  full_name: string
  avatar_url: string | null
  role: BoardRole
  joined_at: Date | string
}

export interface BoardLabelRow extends RowDataPacket {
  id: string
  board_id: string
  name: string
  color_key: string
  created_at: Date | string
}

export interface BoardFlagRow extends RowDataPacket {
  exists_flag: number
}

export interface PublicBoardHeaderRow extends RowDataPacket {
  id: string
  workspace_id: string
  workspace_name: string
  title: string
  description: string | null
  visibility: BoardVisibility
  background_type: DbBoardBackgroundType
  background_value: string
  show_card_covers: number
  updated_at: Date | string
}

export interface ClosedBoardRow extends RowDataPacket {
  id: string
  workspace_id: string
  workspace_name: string
  title: string
  description: string | null
  visibility: BoardVisibility
  background_type: DbBoardBackgroundType
  background_value: string
  closed_at: Date | string | null
  updated_at: Date | string
}

export interface BoardListRow extends RowDataPacket {
  id: string
  board_id: string
  title: string
  position: number
  color_key: ListColorKey
  wip_limit: number | null
  archived_at: Date | string | null
}

export interface BoardCardRow extends RowDataPacket {
  id: string
  board_id: string
  list_id: string
  title: string
  description: string | null
  position: number
  card_type: 'standard' | 'link' | 'template'
  link_url: string | null
  is_separator: number
  is_done: number
  start_date: Date | string | null
  due_date: Date | string | null
  due_reminder_minutes: number | null
  cover_type: 'none' | 'color' | 'attachment'
  cover_value: string | null
  cover_size: 'header' | 'full'
  location_name: string | null
  location_lat: number | null
  location_lng: number | null
  archived_at: Date | string | null
}

export interface ArchivedCardRow extends RowDataPacket {
  id: string
  list_id: string
  list_title: string
  title: string
  position: number
  due_date: Date | string | null
  is_done: number
  archived_at: Date | string | null
}

export interface CardLabelLinkRow extends RowDataPacket {
  card_id: string
  label_id: string
}

export interface BoardChecklistRow extends RowDataPacket {
  id: string
  card_id: string
  title: string
  position: number
}

export interface BoardChecklistItemRow extends RowDataPacket {
  id: string
  checklist_id: string
  title: string
  is_completed: number
  position: number
  assignee_id: string | null
  due_date: Date | string | null
}

export interface CustomFieldDefinitionRow extends RowDataPacket {
  id: string
  board_id: string
  name: string
  field_type: CustomFieldType
  options_json: unknown
  show_on_front: number
  position: number
}

export interface CustomFieldValueRow extends RowDataPacket {
  card_id: string
  field_id: string
  value_text: string | null
  value_number: number | null
  value_date: Date | string | null
  value_boolean: number | null
}

export interface ActivityLogRow extends RowDataPacket {
  id: string
  workspace_id: string
  board_id: string | null
  card_id: string | null
  actor_id: string | null
  action_type: string
  summary: string
  metadata_json: unknown
  created_at: Date | string
  actor_username: string | null
  actor_full_name: string | null
  actor_avatar_url: string | null
}

export interface TemplateBoardRow extends RowDataPacket {
  id: string
  workspace_id: string
  title: string
  description: string | null
  background_type: DbBoardBackgroundType
  background_value: string
  template_category: TemplateCategory | null
  template_visibility: BoardVisibility | null
  created_by: string | null
  is_workspace_member: number
}

export interface BoardGroupedCountRow extends RowDataPacket {
  board_id: string
  total: number
}

export interface BoardTargetUserRow extends RowDataPacket {
  id: string
  is_active: number
}

export interface BoardWorkspaceMemberRoleRow extends RowDataPacket {
  role: WorkspaceRole
}

export interface SampleBoardEnsureResult {
  board: BoardDetailResponse
  created: boolean
}

export interface SampleBoardIdRow extends RowDataPacket {
  id: string
}

export interface SampleWorkspaceRow extends RowDataPacket {
  id: string
  plan_tier: PlanTier
}

export interface SampleBoardStarterList {
  title: string
  colorKey: ListColorKey
  position: number
}

export interface SampleBoardStarterCard {
  listIndex: number
  title: string
  description: string
  position: number
}
