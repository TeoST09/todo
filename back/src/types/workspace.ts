import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise'
import type { AppConfig } from '@/types/config'
import type { BoardVisibility, WorkspaceRole } from '@/types/db'
import type { PlanLimits, PlanTier, QuotaAccessResult } from '@/types/plan'

export type QueryExecutor = Pool | PoolConnection

export type SqlParamValue = string | number | boolean | Date | null

export type WorkspaceVisibility = 'private' | 'public'

export type WorkspaceBoardCreationPolicy = 'any_member' | 'admins_only'

export type WorkspaceInvitationRole = 'admin' | 'member' | 'guest'

export interface WorkspaceServiceDependencies {
  pool?: Pool
  config?: AppConfig
}

export interface WorkspaceRouterOptions {
  pool?: Pool
  config?: AppConfig
}

export interface WorkspaceAccessOptions {
  allowedRoles?: WorkspaceRole[]
  allowGlobalAdmin?: boolean
}

export interface WorkspaceAccessContext {
  workspace: {
    id: string
    name: string
    slug: string
    description: string | null
    visibility: WorkspaceVisibility
    whoCanCreateBoards: WorkspaceBoardCreationPolicy
    planTier: PlanTier
    previousPlanTier: PlanTier | null
    ownerId: string
    createdAt: string
    updatedAt: string
  }
  workspaceRole: WorkspaceRole | null
  isGlobalAdmin: boolean
  canManageWorkspace: boolean
  canCreateBoards: boolean
}

export interface WorkspaceBoardSummary {
  id: string
  workspaceId: string
  collectionId: string | null
  title: string
  description: string | null
  visibility: BoardVisibility
  backgroundType: 'solid' | 'gradient' | 'pattern' | 'image'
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

export interface WorkspaceQuotaSummary {
  planTier: PlanTier
  limits: PlanLimits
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
  name?: string
  description?: string | null
  visibility?: WorkspaceVisibility
  whoCanCreateBoards?: WorkspaceBoardCreationPolicy
}

export interface CreateWorkspaceInvitationInput {
  email?: string | null
  role?: WorkspaceInvitationRole
}

export interface CreateCollectionInput {
  name: string
  color?: string
}

export interface UpdateCollectionInput {
  name?: string
  color?: string
}

export interface AssignBoardCollectionInput {
  boardId: string
  assigned: boolean
}

export interface WorkspaceInvitationEmailParams {
  to: string
  workspaceName: string
  inviterName: string
  role: WorkspaceInvitationRole
  inviteUrl: string
  expiresDays: number
}

export interface ActivityLogInput {
  workspaceId: string
  boardId?: string | null
  cardId?: string | null
  actorId?: string | null
  actionType: string
  summary: string
  metadata?: Record<string, unknown> | null
  undoPayload?: Record<string, unknown> | null
}

export interface WorkspaceAccessRow extends RowDataPacket {
  id: string
  name: string
  slug: string
  description: string | null
  visibility: WorkspaceVisibility
  who_can_create_boards: WorkspaceBoardCreationPolicy
  plan_tier: PlanTier
  previous_plan_tier: PlanTier | null
  owner_id: string
  created_at: Date | string
  updated_at: Date | string
  member_role: WorkspaceRole | null
}

export interface WorkspaceCountResultRow extends RowDataPacket {
  total: number
}

export interface WorkspaceGroupedCountRow extends RowDataPacket {
  workspace_id: string
  total: number
}

export interface WorkspaceListRow extends RowDataPacket {
  id: string
  name: string
  slug: string
  description: string | null
  visibility: WorkspaceVisibility
  who_can_create_boards: WorkspaceBoardCreationPolicy
  plan_tier: PlanTier
  previous_plan_tier: PlanTier | null
  owner_id: string
  user_role: WorkspaceRole
  created_at: Date | string
  updated_at: Date | string
}

export interface WorkspaceBoardListRow extends RowDataPacket {
  id: string
  workspace_id: string
  collection_id: string | null
  title: string
  description: string | null
  visibility: BoardVisibility
  background_type: 'solid' | 'gradient' | 'pattern' | 'image'
  background_value: string
  is_closed: number
  is_template: number
  is_starred: number
  updated_at: Date | string
}

export interface WorkspaceMemberRow extends RowDataPacket {
  user_id: string
  email: string
  username: string
  full_name: string
  avatar_url: string | null
  role: WorkspaceRole
  joined_at: Date | string
}

export interface WorkspaceInvitationRow extends RowDataPacket {
  id: string
  workspace_id: string
  email: string
  role: WorkspaceInvitationRole
  invited_by: string
  expires_at: Date | string
  accepted_at: Date | string | null
  revoked_at: Date | string | null
  created_at: Date | string
}

export interface WorkspaceInvitationAcceptRow extends WorkspaceInvitationRow {
  workspace_name: string
  plan_tier: PlanTier
}

export interface BoardCollectionRow extends RowDataPacket {
  id: string
  workspace_id: string
  name: string
  color: string
  created_by: string | null
  created_at: Date | string
}

export interface CollectionBoardLinkRow extends RowDataPacket {
  id: string
  collection_id: string | null
}

export interface BoardBackgroundCleanupRow extends RowDataPacket {
  background_value: string
}
