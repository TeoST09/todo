import type { AuthSliceState, UserProfile, UserRole } from '@/types/auth'
import type { BoardActivityItem, BoardActivityPagination } from '@/types/kanban'
import type { CardDensity, LanguageCode, PlanTier, TextSize, ThemeMode } from '@/types/ui'
import type { BoardVisibility, WorkspaceListItem, WorkspaceRole } from '@/types/workspace'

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

export interface BoardPresencePayload {
  boardId: string
  users: PresenceUserSummary[]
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

export interface SocketErrorPayload {
  code: string
  message: string
}

export interface SocketAckResponse {
  ok: boolean
  code?: string
  message?: string
  presence?: BoardPresencePayload
  editing?: CardEditingPeersPayload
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

export interface NotificationDigestResult {
  sent: boolean
  notificationCount: number
  emailId: string | null
}

export type NotificationFilterMode = 'all' | 'unread'

export interface BoardSocketEventHandlers {
  onConnect?: () => void
  onDisconnect?: () => void
  onBoardPresence?: (payload: BoardPresencePayload) => void
  onBoardChanged?: (payload: BoardChangedEventPayload) => void
  onCardEditingPeers?: (payload: CardEditingPeersPayload) => void
  onNotificationNew?: (payload: NotificationRealtimePayload) => void
  onSocketError?: (payload: SocketErrorPayload) => void
}

export interface BoardSocketSubscription {
  id: number
  handlers: BoardSocketEventHandlers
}

export interface MockedSocketFactory {
  mock?: unknown
}

export type BoardSocketUnsubscribe = () => void

export type SocketTestListener = (...args: unknown[]) => void

export interface AbortableRequestHandle {
  abort: () => void
}

export interface ClearCardEditingPeersPayload {
  boardId: string
  cardId: string
}

export interface RealtimeNotificationsSliceState {
  notifications: NotificationItem[]
  unreadCount: number
  filterMode: NotificationFilterMode
  loading: boolean
  loaded: boolean
  markingAll: boolean
  markingIds: string[]
  sendingDigest: boolean
  error: string | null
  activeNotificationsRequestId: string | null
  boardPresenceByBoardId: Record<string, PresenceUserSummary[]>
  cardEditorsByCardKey: Record<string, CardEditingPeersPayload>
  socketConnected: boolean
}

export interface RealtimeNotificationsThunkConfig {
  state: {
    auth: AuthSliceState
    realtimeNotifications: RealtimeNotificationsSliceState
  }
  rejectValue: string
}

export type EmailFrequency = 'instant' | 'hourly' | 'daily' | 'never'

export interface NotificationPreferenceItem {
  eventType: string
  inAppEnabled: boolean
  desktopEnabled: boolean
  emailFrequency: EmailFrequency
}

export interface UserProfileWithPreferences extends UserProfile {
  notificationPreferences: NotificationPreferenceItem[]
}

export interface UpdateProfilePayload {
  fullName?: string
  username?: string
  bio?: string | null
  timezone?: string
  language?: LanguageCode
  theme?: ThemeMode
  cardDensity?: CardDensity
  textSize?: TextSize
  reduceMotion?: boolean
  keyboardShortcutsEnabled?: boolean
  onboardingCompleted?: boolean
}

export interface ChangePasswordPayload {
  currentPassword?: string
  newPassword: string
}

export interface ChangeEmailPayload {
  newEmail: string
  currentPassword?: string
}

export interface DeleteAccountPayload {
  confirmation: 'DELETE'
  currentPassword?: string
}

export interface AvatarUploadResult {
  avatarUrl: string
}

export interface UserSessionSummary {
  id: string
  deviceLabel: string
  userAgent: string | null
  ipAddress: string | null
  isCurrent: boolean
  lastSeenAt: string
  expiresAt: string
  createdAt: string
}

export interface RevokeSessionsResult {
  revokedCount: number
}

export interface RevokeSessionResult {
  revoked: boolean
}

export interface DeleteAccountResult {
  deleted: boolean
}

export interface WorkspacePlanLimits {
  tier: PlanTier
  displayName: string
  maxBoardsPerWorkspace: number | null
  maxCollaboratorsPerWorkspace: number | null
  maxAttachmentSizeBytes: number
  maxAutomationRunsPerMonth: number | null
  plannerMode: 'read_only' | 'full'
  features: string[]
}

export interface WorkspacePlanUsage {
  boardsUsed: number
  collaboratorsUsed: number
  storageBytesUsed: number
  automationRunsThisMonth: number
}

export interface WorkspacePlanSummary {
  workspaceId: string
  workspaceName: string
  workspaceSlug: string
  userRole: WorkspaceRole
  planTier: PlanTier
  limits: WorkspacePlanLimits
  usage: WorkspacePlanUsage
}

export interface UserPlanSummaryResponse {
  workspaces: WorkspacePlanSummary[]
}

export interface ExportedWorkspaceItem {
  id: string
  name: string
  slug: string
  description: string | null
  visibility: string
  planTier: PlanTier
  role: WorkspaceRole
  createdAt: string
}

export interface ExportedAssignedCardItem {
  id: string
  boardId: string
  listId: string
  title: string
  description: string | null
  isDone: boolean
  dueDate: string | null
  assignedAt: string
}

export interface ExportedCommentItem {
  id: string
  cardId: string
  body: string
  editedAt: string | null
  createdAt: string
}

export interface ExportedActivityItem {
  id: string
  workspaceId: string
  boardId: string | null
  cardId: string | null
  actionType: string
  summary: string
  createdAt: string
}

export interface ExportedInboxItem {
  id: string
  title: string
  description: string | null
  dueDate: string | null
  isDone: boolean
  createdAt: string
}

export interface UserDataExport {
  exportedAt: string
  profile: UserProfile
  ownedWorkspaces: ExportedWorkspaceItem[]
  workspaces: ExportedWorkspaceItem[]
  assignedCards: ExportedAssignedCardItem[]
  comments: ExportedCommentItem[]
  activity: ExportedActivityItem[]
  inboxItems: ExportedInboxItem[]
  sessions: UserSessionSummary[]
}

export interface UpdateNotificationPreferencesPayload {
  preferences: NotificationPreferenceItem[]
}

export interface BoardActivityFilterState {
  actorId: string
  actionType: string
  fromDate: string
  toDate: string
}

export type GlobalActivityScope = 'all' | 'mine'

export interface GlobalActivityFilterState {
  scope: GlobalActivityScope
  workspaceId: string
  boardId: string
  actorId: string
  actionType: string
  fromDate: string
  toDate: string
  onlyComments: boolean
}

export interface GlobalActivityItem extends BoardActivityItem {
  boardTitle: string
  workspaceName: string
}

export interface GlobalActivityBoardMeta {
  boardTitle: string
  workspaceName: string
}

export type GlobalActivityBoardMetaMap = Record<string, GlobalActivityBoardMeta>

export interface FetchGlobalActivityQuery {
  boardIds: string[]
  boardMetaById: GlobalActivityBoardMetaMap
  actorId?: string
  actionType?: string
  from?: string
  to?: string
  onlyComments?: boolean
  limitPerBoard?: number
}

export interface FetchGlobalActivityResult {
  items: GlobalActivityItem[]
  total: number
}

export interface ActivityFilterOption {
  value: string
  labelKey: string
}

export type SettingsTabKey =
  | 'profile'
  | 'security'
  | 'appearance'
  | 'shortcuts'
  | 'notifications'
  | 'sessions'
  | 'account'
  | 'plan'

export interface SettingsTabDescriptor {
  key: SettingsTabKey
  labelKey: string
}

export interface ShortcutCatalogItem {
  keys: string
  descriptionKey: string
}

export interface ShortcutCatalogCategory {
  id: string
  titleKey: string
  items: ShortcutCatalogItem[]
}

export type AdminTabKey = 'stats' | 'users' | 'workspaces' | 'boards' | 'audit'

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

export interface AdminUpdateUserPayload {
  userId: string
  role?: UserRole
  isActive?: boolean
}

export interface AdminUpdateUserResult {
  user: AdminUserItem
  revokedSessionsCount: number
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

export interface AdminChangeWorkspacePlanPayload {
  workspaceId: string
  planTier: PlanTier
  reason?: string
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

export type AdminBoardStatusFilter = 'all' | 'open' | 'closed'

export interface AdminBoardsQuery {
  q?: string
  workspaceId?: string
  status?: AdminBoardStatusFilter
  limit?: number
  offset?: number
}

export interface AdminBoardsListResponse {
  boards: AdminBoardItem[]
  total: number
  limit: number
  offset: number
}

export interface AdminUpdateBoardPayload {
  boardId: string
  isClosed?: boolean
  visibility?: BoardVisibility
  title?: string
}

export interface AdminUpdateBoardResult {
  id: string
  workspaceId: string
  title: string
  visibility: BoardVisibility
  isClosed: boolean
  closedAt: string | null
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

export interface BoardActivityResponseEnvelope {
  items: BoardActivityItem[]
  pagination: BoardActivityPagination
}

export interface SettingsAdminSliceState {
  profile: UserProfileWithPreferences | null
  profileLoading: boolean
  profileSaving: boolean
  avatarUploading: boolean
  activeProfileRequestId: string | null
  notificationPreferences: NotificationPreferenceItem[]
  preferencesSaving: boolean
  sessions: UserSessionSummary[]
  sessionsLoading: boolean
  activeSessionsRequestId: string | null
  revokingSessionId: string | null
  revokingOtherSessions: boolean
  planSummary: UserPlanSummaryResponse | null
  planLoading: boolean
  activePlanRequestId: string | null
  exportingData: boolean
  deletingAccount: boolean
  globalActivityItems: GlobalActivityItem[]
  globalActivityTotal: number
  globalActivityLoading: boolean
  activeGlobalActivityRequestId: string | null
  adminStats: AdminPlatformStatsResponse | null
  adminStatsLoading: boolean
  activeAdminStatsRequestId: string | null
  adminUsers: AdminUserItem[]
  adminUsersTotal: number
  adminUsersLoading: boolean
  activeAdminUsersRequestId: string | null
  adminWorkspaces: AdminWorkspaceItem[]
  adminWorkspacesTotal: number
  adminWorkspacesLoading: boolean
  activeAdminWorkspacesRequestId: string | null
  adminBoards: AdminBoardItem[]
  adminBoardsTotal: number
  adminBoardsLoading: boolean
  activeAdminBoardsRequestId: string | null
  adminAuditLogs: AdminAuditLogItem[]
  adminAuditLogsTotal: number
  adminAuditLogsLoading: boolean
  activeAdminAuditLogsRequestId: string | null
  error: string | null
}

export interface SettingsAdminThunkConfig {
  state: {
    auth: AuthSliceState
    settingsAdmin: SettingsAdminSliceState
    workspaces: { workspaces: WorkspaceListItem[] }
  }
  rejectValue: string
}

export interface BoardPresenceAvatarsProps {
  boardId: string
  users?: PresenceUserSummary[]
}

export interface ProfileFormState {
  fullName: string
  username: string
  bio: string
  timezone: string
  language: LanguageCode
}

export interface PasswordFormState {
  currentPassword: string
  newPassword: string
  confirmPassword: string
}

export interface EmailFormState {
  newEmail: string
  currentPassword: string
}

export interface DeleteAccountModalState {
  open: boolean
  confirmation: string
  currentPassword: string
}

export interface NotificationEventDescriptor {
  eventType: NotificationEventType
  labelKey: string
  descriptionKey: string
}

export interface BoardCatalogOption {
  boardId: string
  boardTitle: string
  workspaceId: string
  workspaceName: string
}

export interface WorkspaceSelectOption {
  id: string
  name: string
}

export interface ActorSelectOption {
  id: string
  fullName: string
}

export type AdminUserRoleFilter = '' | UserRole

export type AdminUserActiveFilter = '' | 'true' | 'false'

export type AdminWorkspacePlanFilter = '' | PlanTier

export interface AdminUsersFilterState {
  q: string
  role: AdminUserRoleFilter
  isActive: AdminUserActiveFilter
  offset: number
}

export interface AdminWorkspacesFilterState {
  q: string
  planTier: AdminWorkspacePlanFilter
  offset: number
}

export interface AdminBoardsFilterState {
  q: string
  status: AdminBoardStatusFilter
  workspaceId: string
  offset: number
}

export interface AdminAuditFilterState {
  actionType: string
  adminUserId: string
  targetType: string
  offset: number
}

export interface AdminWorkspacePlanDraft {
  workspace: AdminWorkspaceItem
  targetPlan: PlanTier
  reason: string
}

export interface AdminBoardEditDraft {
  board: AdminBoardItem
  title: string
  visibility: BoardVisibility
}

export interface AdminTabDescriptor {
  key: AdminTabKey
  labelKey: string
}

export type DesktopNotificationPermissionState = 'default' | 'granted' | 'denied' | 'unsupported'
