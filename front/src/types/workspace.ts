import type { ReactNode } from 'react'
import type { CatalogMetaResponse, ChangelogEntry, PlanLimitsItem } from '@/types/catalog'
import type { TemplateCategory, TemplateSummaryItem } from '@/types/template'
import type { PlanTier } from '@/types/ui'

export type WorkspaceVisibility = 'private' | 'public'

export type WorkspaceBoardCreationPolicy = 'any_member' | 'admins_only'

export type WorkspaceRole = 'owner' | 'admin' | 'member' | 'guest'

export type WorkspaceInvitationRole = 'admin' | 'member' | 'guest'

export type BoardVisibility = 'private' | 'workspace' | 'public'

export type BoardRole = 'admin' | 'member' | 'observer'

export type DbBoardBackgroundType = 'solid' | 'gradient' | 'pattern' | 'image'

export type ApiBoardBackgroundType =
  'solid' | 'color' | 'gradient' | 'pattern' | 'gallery' | 'image'

export type ListColorKey =
  | 'default'
  | 'slate'
  | 'blue'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'violet'
  | 'teal'
  | 'orange'
  | 'pink'

export interface WorkspaceBoardSummary {
  id: string
  workspaceId: string
  collectionId: string | null
  title: string
  description: string | null
  visibility: BoardVisibility
  backgroundType: DbBoardBackgroundType
  backgroundValue: string
  isClosed: boolean
  isTemplate: boolean
  isStarred: boolean
  updatedAt: string
}

export interface WorkspaceCollectionItem {
  id: string
  workspaceId: string
  name: string
  color: string
  createdBy: string | null
  createdAt: string
  boardIds: string[]
}

export interface WorkspaceCollectionsResponse {
  collections: WorkspaceCollectionItem[]
  readOnly: boolean
  requiredPlan: PlanTier | null
}

export interface WorkspaceListItem {
  id: string
  name: string
  slug: string
  description: string | null
  visibility: WorkspaceVisibility
  whoCanCreateBoards: WorkspaceBoardCreationPolicy
  planTier: PlanTier
  previousPlanTier: PlanTier | null
  ownerId: string
  userRole: WorkspaceRole
  membersCount: number
  openBoardsCount: number
  collections: WorkspaceCollectionItem[]
  boards: WorkspaceBoardSummary[]
  createdAt: string
  updatedAt: string
}

export interface WorkspaceMemberItem {
  userId: string
  email: string
  username: string
  fullName: string
  avatarUrl: string | null
  role: WorkspaceRole
  joinedAt: string
}

export interface WorkspaceInvitationItem {
  id: string
  workspaceId: string
  email: string | null
  role: WorkspaceInvitationRole
  invitedBy: string
  expiresAt: string
  createdAt: string
}

export interface CreateWorkspaceInvitationResult {
  invitation: WorkspaceInvitationItem
  inviteToken: string
  inviteUrl: string
  emailSent: boolean
}

export interface AcceptWorkspaceInvitationResult {
  workspaceId: string
  workspaceName: string
  role: WorkspaceInvitationRole
  joinedAt: string
}

export interface QuotaAccessResult {
  allowed: boolean
  limit: number | null
  current: number
  requested: number
  remaining: number | null
  requiredPlan: PlanTier | null
  reason: string
}

export interface WorkspaceQuotaSummary {
  planTier: PlanTier
  limits: PlanLimitsItem
  openBoardsCount: number
  membersCount: number
  pendingInvitationsCount: number
  collaboratorsCount: number
  boardsQuota: QuotaAccessResult
  collaboratorsQuota: QuotaAccessResult
}

export interface WorkspaceDetailResponse {
  id: string
  name: string
  slug: string
  description: string | null
  visibility: WorkspaceVisibility
  whoCanCreateBoards: WorkspaceBoardCreationPolicy
  planTier: PlanTier
  previousPlanTier: PlanTier | null
  ownerId: string
  userRole: WorkspaceRole | null
  canManageWorkspace: boolean
  canCreateBoards: boolean
  members: WorkspaceMemberItem[]
  pendingInvitations: WorkspaceInvitationItem[]
  collections: WorkspaceCollectionItem[]
  collectionsReadOnly: boolean
  boards: WorkspaceBoardSummary[]
  quota: WorkspaceQuotaSummary
  createdAt: string
  updatedAt: string
}

export interface CreateWorkspaceInput {
  name: string
  description?: string | null
  visibility?: WorkspaceVisibility
  whoCanCreateBoards?: WorkspaceBoardCreationPolicy
}

export interface UpdateWorkspaceInput {
  workspaceId: string
  name?: string
  description?: string | null
  visibility?: WorkspaceVisibility
  whoCanCreateBoards?: WorkspaceBoardCreationPolicy
}

export interface CreateWorkspaceInvitationInput {
  workspaceId: string
  email?: string | null
  role?: WorkspaceInvitationRole
}

export interface RevokeWorkspaceInvitationInput {
  workspaceId: string
  invitationId: string
}

export interface UpdateWorkspaceMemberRoleInput {
  workspaceId: string
  memberUserId: string
  role: WorkspaceInvitationRole
}

export interface RemoveWorkspaceMemberInput {
  workspaceId: string
  memberUserId: string
}

export interface CreateCollectionInput {
  workspaceId: string
  name: string
  color?: string
}

export interface UpdateCollectionInput {
  workspaceId: string
  collectionId: string
  name?: string
  color?: string
}

export interface DeleteCollectionInput {
  workspaceId: string
  collectionId: string
}

export interface AssignBoardCollectionInput {
  workspaceId: string
  collectionId: string
  boardId: string
  assigned: boolean
}

export interface BoardSettings {
  allowCommentsScope: 'disabled' | 'members' | 'workspace' | 'observers'
  allowMembersScope: 'admins_only' | 'all_members'
  allowInvitationsScope: 'admins_only' | 'all_members'
  showCardCovers: boolean
  votingEnabled: boolean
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

export interface BoardDetailResponse {
  id: string
  workspaceId: string
  workspaceName: string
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
  createdBy: string | null
  createdAt: string
  updatedAt: string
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

export interface ToggleBoardStarInput {
  boardId: string
  isStarred: boolean
}

export interface RecentBoardInput {
  id: string
  workspaceId: string
  title: string
  backgroundType: DbBoardBackgroundType
  backgroundValue: string
}

export interface RecentBoardEntry {
  boardId: string
  workspaceId: string
  title: string
  backgroundType: DbBoardBackgroundType
  backgroundValue: string
  visitedAt: string
}

export interface StoredRecentBoards {
  userId: string
  items: RecentBoardEntry[]
}

export type CreateModalTab = 'board' | 'workspace'

export type HelpCenterTab = 'guides' | 'onboarding'

export type WorkspaceInviteMode = 'email' | 'link'

export type WorkspaceRouteParams = {
  workspaceId: string
}

export type BoardRouteParams = {
  boardId: string
}

export interface WorkspacesListApiData {
  workspaces: WorkspaceListItem[]
}

export interface WorkspaceDetailApiData {
  workspace: WorkspaceDetailResponse
}

export interface DeleteWorkspaceApiData {
  deleted: true
  workspaceId: string
}

export interface BoardDetailApiData {
  board: BoardDetailResponse
}

export interface ToggleBoardStarResult {
  boardId: string
  isStarred: boolean
}

export interface ClosedBoardsApiData {
  boards: ClosedBoardItem[]
}

export interface WorkspaceCollectionApiData {
  collection: WorkspaceCollectionItem
}

export interface DeleteCollectionApiData {
  deleted: true
  collectionId: string
}

export interface AssignBoardCollectionApiData {
  collectionId: string
  boardId: string
  assigned: boolean
}

export interface RevokeWorkspaceInvitationApiData {
  revoked: true
  invitationId: string
}

export interface UpdateWorkspaceMemberRoleResult {
  workspaceId: string
  member: WorkspaceMemberItem
}

export interface WorkspaceMemberApiData {
  member: WorkspaceMemberItem
}

export interface RemoveWorkspaceMemberApiData {
  removed: true
  memberUserId: string
}

export interface OpenCreateModalPayload {
  tab: CreateModalTab
  workspaceId?: string | null
}

export interface WorkspaceSliceState {
  workspaces: WorkspaceListItem[]
  workspacesLoaded: boolean
  workspacesLoading: boolean
  workspaceDetails: Record<string, WorkspaceDetailResponse>
  workspaceDetailLoading: boolean
  closedBoards: ClosedBoardItem[]
  closedBoardsLoaded: boolean
  closedBoardsLoading: boolean
  catalogMeta: CatalogMetaResponse | null
  catalogLoaded: boolean
  catalogLoading: boolean
  templates: TemplateSummaryItem[]
  templateCategories: TemplateCategory[]
  templatesLoaded: boolean
  templatesLoading: boolean
  activeBoard: BoardDetailResponse | null
  activeBoardLoading: boolean
  activeBoardError: string | null
  submitting: boolean
  error: string | null
  mobileSidebarOpen: boolean
  createModalOpen: boolean
  createModalTab: CreateModalTab
  createModalWorkspaceId: string | null
}

export interface AppShellProps {
  children?: ReactNode
}

export interface TopBarProps {
  onOpenCreate: (tab: CreateModalTab, workspaceId?: string) => void
  onOpenQuickSwitcher: () => void
  onOpenShortcuts: () => void
  onOpenHelpCenter: (initialTab?: HelpCenterTab) => void
  onOpenOnboardingTour?: () => void
  onOpenChangelog: () => void
  onRequestLogout: () => void
  unreadNotificationsCount?: number
}

export interface SidebarProps {
  onOpenCreate: (tab: CreateModalTab, workspaceId?: string) => void
}

export interface CreateMenuModalProps {
  open: boolean
  initialTab: CreateModalTab
  initialWorkspaceId: string | null
  onClose: () => void
  onBoardCreated: (boardId: string) => void
  onWorkspaceCreated: (workspaceId: string) => void
}

export interface QuickBoardSwitcherModalProps {
  open: boolean
  onClose: () => void
  onSelectBoard: (boardId: string) => void
}

export interface ShortcutsModalProps {
  open: boolean
  onClose: () => void
}

export interface HelpCenterModalProps {
  open: boolean
  initialTab: HelpCenterTab
  onClose: () => void
  onStartOnboardingTour?: () => void
}

export interface ChangelogModalProps {
  open: boolean
  entries: ChangelogEntry[]
  loading: boolean
  onClose: () => void
}

export interface BoardCardProps {
  board: WorkspaceBoardSummary
  workspaceName?: string
  onToggleStar: (board: WorkspaceBoardSummary) => void
  onOpenBoard: (board: WorkspaceBoardSummary) => void
}

export interface ClosedBoardsModalProps {
  open: boolean
  workspaceId?: string
  onClose: () => void
}

export interface BoardCollectionsBarProps {
  workspace: WorkspaceListItem
  activeCollectionId: string | null
  onSelectCollection: (collectionId: string | null) => void
  onOpenUpgradeNotice: (workspaceName: string) => void
}
