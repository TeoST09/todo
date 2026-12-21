import type { Pool, RowDataPacket } from 'mysql2/promise'
import type { Server as SocketIoServer } from 'socket.io'
import type { AuthUser } from '@/types/auth'
import type { AppConfig } from '@/types/config'
import type {
  BoardRole,
  BoardVisibility,
  EmailFrequency,
  UserRole,
  WorkspaceRole
} from '@/types/db'
import type { CardSummaryItem } from '@/types/kanban'
import type { PlanTier } from '@/types/plan'

export interface RealtimeServiceDependencies {
  config?: AppConfig
  pool?: Pool
}

export interface Scope10RouterOptions {
  config?: AppConfig
  pool?: Pool
}

export type RealtimeEntityKind =
  'board' | 'list' | 'card' | 'comment' | 'checklist' | 'notification'

export type RealtimeActionKind =
  'created' | 'updated' | 'moved' | 'deleted' | 'archived' | 'restored' | 'assigned' | 'commented'

export interface BoardChangedEventPayload {
  boardId: string
  entity: RealtimeEntityKind
  action: RealtimeActionKind
  entityId: string
  actorId: string | null
  timestamp: string
}

export interface PresenceUserSummary {
  userId: string
  username: string
  fullName: string
  avatarUrl: string | null
}

export interface SocketPresenceEntry extends PresenceUserSummary {
  socketId: string
  joinedAt: string
}

export interface BoardPresencePayload {
  boardId: string
  users: PresenceUserSummary[]
}

export interface CardEditingPeerEntry extends PresenceUserSummary {
  socketId: string
  startedAt: string
}

export interface CardEditingPeersPayload {
  boardId: string
  cardId: string
  editors: PresenceUserSummary[]
  hasConcurrentEditors: boolean
}

export interface BoardRoomEventPayload {
  boardId: string
}

export interface CardEditingEventPayload {
  boardId: string
  cardId: string
}

export interface SocketAckResponse {
  ok: boolean
  code?: string
  message?: string
  presence?: BoardPresencePayload
  editing?: CardEditingPeersPayload
}

export type SocketAckCallback = (response: SocketAckResponse) => void

export interface AuthenticatedSocketData {
  authUser: AuthUser
  sessionId: string
}

export interface SocketServerOptions {
  config?: AppConfig
  pool?: Pool
}

export interface SocketErrorPayload {
  code: string
  message: string
}

export interface NotificationRealtimePayload {
  id: string
  eventType: string
  entityType: string
  entityId: string
  title: string
  body: string | null
  linkPath: string | null
  desktopEnabled: boolean
  createdAt: string
}

export interface RealtimeHubInstance {
  io: SocketIoServer | null
  isActive: () => boolean
  emitBoardUpdate: (payload: BoardChangedEventPayload) => void
  emitUserNotification: (userId: string, payload: NotificationRealtimePayload) => void
  getBoardPresence: (boardId: string) => PresenceUserSummary[]
  getCardEditingPeers: (boardId: string, cardId: string) => PresenceUserSummary[]
  getTrackedSocketCounts: () => RealtimeTrackingCounts
  close: () => Promise<void>
}

export interface RealtimeTrackingCounts {
  boardsTracked: number
  socketsInBoards: number
  editingCardsTracked: number
  socketsEditing: number
}

export interface InboxItemRow extends RowDataPacket {
  id: string
  user_id: string
  title: string
  description: string | null
  due_date: Date | string | null
  is_done: number
  position: number
  created_at: Date | string
  updated_at: Date | string
}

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

export interface MoveInboxToBoardInput {
  targetListId: string
  position?: number
}

export interface MoveInboxToBoardResult {
  card: CardSummaryItem
  movedFromInboxItemId: string
}

export interface DeleteInboxItemResult {
  deleted: true
  itemId: string
}

export interface InboxTargetListRow extends RowDataPacket {
  id: string
  board_id: string
  is_archived: number
}

export interface NumericAggregateRow extends RowDataPacket {
  max_position?: number | string | null
  total_count?: number | string | null
  unread_count?: number | string | null
  active_admins?: number | string | null
}

export type PlannerBoardFilterMode = 'all' | 'assigned' | 'none'

export type PlannerBoardFiltersMap = Record<string, PlannerBoardFilterMode>

export interface PlannerQueryInput {
  from?: string
  to?: string
  boardFilters?: PlannerBoardFiltersMap
}

export interface PlannerFocusBlockRow extends RowDataPacket {
  id: string
  user_id: string
  title: string
  start_at: Date | string
  end_at: Date | string
  notes: string | null
  created_at: Date | string
  updated_at: Date | string
}

export interface PlannerBlockLinkRow extends RowDataPacket {
  id: string
  block_id: string
  card_id: string | null
  inbox_item_id: string | null
  created_at: Date | string
  card_title: string | null
  card_board_id: string | null
  card_board_title: string | null
  card_due_date: Date | string | null
  card_is_done: number | null
  inbox_title: string | null
  inbox_due_date: Date | string | null
  inbox_is_done: number | null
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

export interface PlannerDueCardRow extends RowDataPacket {
  id: string
  board_id: string
  board_title: string
  workspace_id: string
  workspace_owner_id: string
  list_id: string
  list_title: string
  title: string
  due_date: Date | string
  is_done: number
  is_assigned_to_me: number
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

export interface PlannerBlockLinkInput {
  cardId?: string
  inboxItemId?: string
}

export interface UnlinkPlannerBlockInput {
  linkId?: string
  cardId?: string
  inboxItemId?: string
}

export interface DeletePlannerBlockResult {
  deleted: true
  blockId: string
}

export interface UnlinkPlannerBlockResult {
  deleted: true
  block: PlannerFocusBlockItem
}

export interface PlannerCardLookupRow extends RowDataPacket {
  id: string
  board_id: string
}

export interface IdOnlyRow extends RowDataPacket {
  id: string
}

export type NotificationEventType =
  | 'mention'
  | 'card_assigned'
  | 'card_comment'
  | 'card_due_soon'
  | 'card_overdue'
  | 'watched_change'
  | 'board_invitation'
  | 'workspace_invitation'
  | 'checklist_item_assigned'

export type NotificationEntityType = 'board' | 'list' | 'card' | 'workspace' | 'checklist_item'

export interface NotificationRow extends RowDataPacket {
  id: string
  user_id: string
  actor_id: string | null
  event_type: string
  entity_type: string
  entity_id: string
  title: string
  body: string | null
  link_path: string | null
  is_read: number
  read_at: Date | string | null
  created_at: Date | string
  actor_full_name: string | null
  actor_username: string | null
  actor_avatar_url: string | null
}

export interface NotificationActorSummary {
  id: string
  username: string
  fullName: string
  avatarUrl: string | null
}

export interface NotificationItem {
  id: string
  userId: string
  actorId: string | null
  actor: NotificationActorSummary | null
  eventType: string
  entityType: string
  entityId: string
  title: string
  body: string | null
  linkPath: string | null
  isRead: boolean
  readAt: string | null
  createdAt: string
}

export interface ListNotificationsQuery {
  unreadOnly?: boolean
  limit?: number
  offset?: number
}

export interface ListNotificationsResponse {
  notifications: NotificationItem[]
  unreadCount: number
  limit: number
  offset: number
}

export interface MarkNotificationReadResult {
  notificationId: string
  isRead: true
}

export interface MarkAllNotificationsReadResult {
  updatedCount: number
}

export interface DispatchNotificationInput {
  eventType: NotificationEventType
  actorId: string | null
  recipientUserIds: string[]
  entityType: NotificationEntityType
  entityId: string
  boardId?: string | null
  cardId?: string | null
  title: string
  body?: string | null
  linkPath?: string | null
}

export interface DispatchNotificationResult {
  createdCount: number
  emailedCount: number
  realtimeCount: number
}

export interface MutedUserRow extends RowDataPacket {
  user_id: string
}

export interface RecipientPreferenceRow extends RowDataPacket {
  user_id: string
  email: string
  full_name: string
  in_app_enabled: number | null
  desktop_enabled: number | null
  email_frequency: EmailFrequency | 'immediate' | 'digest' | null
}

export interface WatchEntityRef {
  entityType: 'board' | 'list' | 'card'
  entityId: string
}

export interface NotificationEmailTemplateParams {
  recipientEmail: string
  recipientName: string
  title: string
  body: string | null
  linkPath: string | null
  appUrl: string
}

export interface NotificationDigestEmailParams {
  recipientEmail: string
  recipientName: string
  items: NotificationDigestRow[]
  appUrl: string
}

export interface PendingInAppNotificationEntry {
  userId: string
  payload: NotificationRealtimePayload
}

export interface NotifyWatchedEntitiesParams {
  entities: WatchEntityRef[]
  actorId: string | null
  entityType: NotificationEntityType
  entityId: string
  boardId: string
  cardId?: string | null
  title: string
  body?: string | null
  linkPath?: string | null
  excludeUserIds?: string[]
  eventType?: NotificationEventType
}

export interface WatcherUserRow extends RowDataPacket {
  user_id: string
}

export interface NotificationDigestResult {
  sent: boolean
  notificationCount: number
  emailId: string | null
}

export interface NotificationDigestRow extends RowDataPacket {
  id: string
  event_type: string
  entity_type: string
  entity_id: string
  title: string
  body: string | null
  link_path: string | null
  created_at: Date | string
}

export interface NotificationDigestUserRow extends RowDataPacket {
  id: string
  email: string
  full_name: string
  is_active: number
}

export interface DigestEligibilityRow extends RowDataPacket {
  event_type: string
  email_frequency: EmailFrequency | 'immediate' | 'digest'
}

export interface AdminUserStatsRow extends RowDataPacket {
  total_users: number | string
  active_users: number | string
  active_admins: number | string
}

export interface AdminWorkspacePlanCountRow extends RowDataPacket {
  plan_tier: PlanTier
  plan_count: number | string
}

export interface AdminBoardStatsRow extends RowDataPacket {
  total_boards: number | string
  open_boards: number | string
  closed_boards: number | string
}

export interface AdminCardStatsRow extends RowDataPacket {
  total_cards: number | string
  completed_cards: number | string
  archived_cards: number | string
}

export interface AdminAttachmentStatsRow extends RowDataPacket {
  total_attachments: number | string
  total_storage_bytes: number | string
}

export interface AdminCountValueRow extends RowDataPacket {
  total_value: number | string
}

export interface AdminUserStatsSummary {
  total: number
  active: number
  admins: number
}

export interface AdminWorkspaceStatsSummary {
  total: number
  byPlan: Record<PlanTier, number>
}

export interface AdminBoardStatsSummary {
  total: number
  open: number
  closed: number
}

export interface AdminCardStatsSummary {
  total: number
  completed: number
  archived: number
}

export interface AdminAttachmentStatsSummary {
  total: number
  storageBytes: number
}

export interface AdminPlatformStatsResponse {
  users: AdminUserStatsSummary
  workspaces: AdminWorkspaceStatsSummary
  boards: AdminBoardStatsSummary
  cards: AdminCardStatsSummary
  attachments: AdminAttachmentStatsSummary
  automationRunsThisMonth: number
  activeSessions: number
  generatedAt: string
}

export interface AdminUserRow extends RowDataPacket {
  id: string
  email: string
  username: string
  full_name: string
  avatar_url: string | null
  role: UserRole
  is_active: number
  created_at: Date | string
  updated_at: Date | string
}

export interface AdminUserItem {
  id: string
  email: string
  username: string
  fullName: string
  avatarUrl: string | null
  role: UserRole
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface AdminUsersQuery {
  q?: string
  role?: UserRole
  isActive?: boolean
  limit?: number
  offset?: number
}

export interface AdminUsersListResponse {
  users: AdminUserItem[]
  total: number
  limit: number
  offset: number
}

export interface AdminUpdateUserInput {
  role?: UserRole
  isActive?: boolean
}

export interface AdminUpdateUserResult {
  user: AdminUserItem
  revokedSessionsCount: number
}

export interface AdminWorkspaceRow extends RowDataPacket {
  id: string
  name: string
  slug: string
  description: string | null
  visibility: 'private' | 'public'
  plan_tier: PlanTier
  previous_plan_tier: PlanTier | null
  owner_id: string
  owner_email: string
  owner_full_name: string
  created_at: Date | string
  updated_at: Date | string
}

export interface AdminWorkspaceAggregateRow extends RowDataPacket {
  workspace_id: string
  item_count: number | string
}

export interface AdminWorkspaceItem {
  id: string
  name: string
  slug: string
  description: string | null
  visibility: 'private' | 'public'
  planTier: PlanTier
  previousPlanTier: PlanTier | null
  ownerId: string
  ownerEmail: string
  ownerFullName: string
  boardsCount: number
  membersCount: number
  createdAt: string
  updatedAt: string
}

export interface AdminWorkspacesQuery {
  q?: string
  planTier?: PlanTier
  limit?: number
  offset?: number
}

export interface AdminWorkspacesListResponse {
  workspaces: AdminWorkspaceItem[]
  total: number
  limit: number
  offset: number
}

export interface AdminChangeWorkspacePlanInput {
  planTier: PlanTier
  reason?: string
}

export interface AdminWorkspacePlanRow extends RowDataPacket {
  id: string
  name: string
  slug: string
  plan_tier: PlanTier
  previous_plan_tier: PlanTier | null
  owner_id: string
}

export interface AdminChangeWorkspacePlanResult {
  workspaceId: string
  name: string
  planTier: PlanTier
  previousPlanTier: PlanTier | null
  isDowngrade: boolean
}

export interface AdminDeleteWorkspaceResult {
  deleted: true
  workspaceId: string
}

export interface AdminBoardRow extends RowDataPacket {
  id: string
  workspace_id: string
  workspace_name: string
  workspace_plan_tier: PlanTier
  title: string
  description: string | null
  visibility: BoardVisibility
  is_closed: number
  closed_at: Date | string | null
  is_template: number
  created_by: string | null
  creator_full_name: string | null
  created_at: Date | string
  updated_at: Date | string
}

export interface AdminBoardAggregateRow extends RowDataPacket {
  board_id: string
  item_count: number | string
}

export interface AdminBoardItem {
  id: string
  workspaceId: string
  workspaceName: string
  workspacePlanTier: PlanTier
  title: string
  description: string | null
  visibility: BoardVisibility
  isClosed: boolean
  closedAt: string | null
  isTemplate: boolean
  createdBy: string | null
  creatorFullName: string | null
  listsCount: number
  cardsCount: number
  membersCount: number
  createdAt: string
  updatedAt: string
}

export interface AdminBoardsQuery {
  q?: string
  workspaceId?: string
  status?: 'open' | 'closed' | 'all'
  limit?: number
  offset?: number
}

export interface AdminBoardsListResponse {
  boards: AdminBoardItem[]
  total: number
  limit: number
  offset: number
}

export interface AdminUpdateBoardInput {
  isClosed?: boolean
  visibility?: BoardVisibility
  title?: string
}

export interface AdminBoardLockRow extends RowDataPacket {
  id: string
  workspace_id: string
  title: string
  visibility: BoardVisibility
  is_closed: number
  closed_at: Date | string | null
}

export interface AdminUpdateBoardResult {
  id: string
  workspaceId: string
  title: string
  visibility: BoardVisibility
  isClosed: boolean
  closedAt: string | null
}

export interface AdminAuditLogRow extends RowDataPacket {
  id: string
  admin_user_id: string | null
  admin_email: string | null
  admin_full_name: string | null
  action_type: string
  target_type: string
  target_id: string
  details_json: string | Record<string, unknown> | null
  created_at: Date | string
}

export interface AdminAuditLogInsertParams {
  adminUserId: string
  actionType: string
  targetType: string
  targetId: string
  details: Record<string, unknown> | null
}

export interface AdminAuditLogItem {
  id: string
  adminUserId: string | null
  adminEmail: string | null
  adminFullName: string | null
  actionType: string
  targetType: string
  targetId: string
  details: Record<string, unknown> | null
  createdAt: string
}

export interface AdminAuditLogsQuery {
  actionType?: string
  adminUserId?: string
  targetType?: string
  limit?: number
  offset?: number
}

export interface AdminAuditLogsListResponse {
  logs: AdminAuditLogItem[]
  total: number
  limit: number
  offset: number
}

export interface PlannerDateRange {
  from: Date
  to: Date
}

export interface PlannerBoardAccessRow extends RowDataPacket {
  id: string
  visibility: BoardVisibility
  is_closed: number
  board_role: BoardRole | null
  workspace_role: WorkspaceRole | null
}

export type TestSqlQueryResult = [unknown, unknown]

export type TestSqlQueryHandler = (
  sql: string,
  params?: unknown[]
) => Promise<TestSqlQueryResult> | TestSqlQueryResult

export interface TestJsonRequestOptions {
  token?: string
  body?: unknown
}

export interface TestJsonResponse<T> {
  status: number
  body: T
}

export interface TestSocketSessionUserInput {
  id: string
  email: string
  username: string
  fullName: string
}

export interface TestSocketIoClientConnection {
  ws: WebSocket
  connectAck: Record<string, unknown>
  messages: string[]
}

export type TestSocketMessagePredicate = (msg: string) => boolean

export interface TestSmtpMailEnvelope {
  to?: string
}
