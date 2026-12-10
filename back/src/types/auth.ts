import type { Request } from 'express'
import type { Pool, RowDataPacket } from 'mysql2/promise'
import type { AppConfig } from '@/types/config'
import type { EmailFrequency, UserRole, WorkspaceRole } from '@/types/db'
import type { PlanLimits, PlanTier } from '@/types/plan'

export type UserTheme = 'light' | 'dark' | 'system'

export type UserCardDensity = 'comfortable' | 'compact'

export type UserTextSize = 'small' | 'normal' | 'large'

export type DbTextSize = 'sm' | 'md' | 'lg'

export type UserLanguage = 'es' | 'en'

export type OutboundEmailStatus = 'queued' | 'sent' | 'dev_captured' | 'failed'

export interface AuthUser {
  id: string
  email: string
  username: string
  fullName: string
  avatarUrl: string | null
  role: UserRole
  isActive: boolean
  hasPassword: boolean
  googleLinked: boolean
}

export interface UserProfile {
  id: string
  email: string
  username: string
  fullName: string
  avatarUrl: string | null
  bio: string | null
  timezone: string
  language: UserLanguage
  role: UserRole
  isActive: boolean
  theme: UserTheme
  cardDensity: UserCardDensity
  textSize: UserTextSize
  reduceMotion: boolean
  keyboardShortcutsEnabled: boolean
  onboardingCompleted: boolean
  hasPassword: boolean
  googleLinked: boolean
  createdAt: string
  updatedAt: string
}

export interface NotificationPreferenceItem {
  eventType: string
  inAppEnabled: boolean
  desktopEnabled: boolean
  emailFrequency: EmailFrequency
}

export interface UserProfileWithPreferences extends UserProfile {
  notificationPreferences: NotificationPreferenceItem[]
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

export interface AuthSessionResult {
  user: UserProfile
  accessToken: string
  sessionId: string
  expiresAt: string
}

export interface AuthProvidersResponse {
  emailPassword: boolean
  googleEnabled: boolean
}

export interface SessionRequestMeta {
  userAgent: string | null
  ipAddress: string | null
}

export interface RegisterInput {
  fullName: string
  username: string
  email: string
  password: string
  language?: UserLanguage
  timezone?: string
}

export interface LoginInput {
  identifier: string
  password: string
}

export interface GoogleAuthInput {
  idToken: string
}

export interface ForgotPasswordInput {
  email: string
}

export interface ResetPasswordInput {
  token: string
  newPassword: string
}

export interface ChangePasswordInput {
  currentPassword?: string
  newPassword: string
}

export interface UpdateProfileInput {
  fullName?: string
  username?: string
  bio?: string | null
  timezone?: string
  language?: UserLanguage
  theme?: UserTheme
  cardDensity?: UserCardDensity
  textSize?: UserTextSize
  reduceMotion?: boolean
  keyboardShortcutsEnabled?: boolean
  onboardingCompleted?: boolean
}

export interface ChangeEmailInput {
  newEmail: string
  currentPassword?: string
}

export interface DeleteAccountInput {
  confirmation: 'DELETE'
  currentPassword?: string
}

export interface AvatarUploadResult {
  avatarUrl: string
}

export interface RevokeSessionsResult {
  revokedCount: number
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
  limits: PlanLimits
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

export interface PasswordStrengthResult {
  valid: boolean
  errors: string[]
}

export interface GoogleJwkKey {
  kid: string
  kty: string
  alg?: string
  use?: string
  n: string
  e: string
}

export interface GoogleJwksDocument {
  keys: GoogleJwkKey[]
}

export interface GoogleJwtHeader {
  alg: string
  kid: string
  typ?: string
}

export interface GoogleIdTokenPayload {
  iss: string
  aud: string
  sub: string
  exp: number
  iat?: number
  email?: string
  email_verified?: boolean | string
  name?: string
  picture?: string
}

export interface ParsedGoogleJwt {
  header: GoogleJwtHeader
  payload: GoogleIdTokenPayload
  signingInput: string
  signature: Buffer
}

export interface VerifiedGoogleIdentity {
  googleId: string
  email: string
  emailVerified: boolean
  fullName: string
  avatarUrl: string | null
}

export interface VerifyGoogleIdTokenOptions {
  expectedClientId: string
  nowSeconds?: number
  jwksProvider?: () => Promise<GoogleJwksDocument>
}

export interface OutboundEmailInput {
  to: string
  subject: string
  htmlBody: string
  textBody: string
}

export interface OutboundEmailResult {
  id: string
  status: OutboundEmailStatus
}

export interface PasswordResetEmailParams {
  to: string
  fullName: string
  resetUrl: string
  expiresMinutes: number
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUser
  sessionId?: string
  sessionToken?: string
}

export interface AuthServiceDependencies {
  pool?: Pool
  config?: AppConfig
  verifyGoogleToken?: (
    idToken: string,
    options: VerifyGoogleIdTokenOptions
  ) => Promise<VerifiedGoogleIdentity>
  sendResetEmail?: (params: PasswordResetEmailParams) => Promise<OutboundEmailResult>
}

export interface ProfileServiceDependencies {
  pool?: Pool
  config?: AppConfig
}

export interface EmailServiceDependencies {
  pool?: Pool
  config?: AppConfig
}

export interface AuthMiddlewareOptions {
  pool?: Pool
}

export interface AuthRouterOptions {
  pool?: Pool
  config?: AppConfig
}

export interface ProfileRouterOptions {
  pool?: Pool
  config?: AppConfig
}

export interface UserRow extends RowDataPacket {
  id: string
  email: string
  username: string
  password_hash: string | null
  google_id: string | null
  full_name: string
  avatar_url: string | null
  bio: string | null
  timezone: string
  language: string
  role: UserRole
  is_active: number
  theme: UserTheme
  card_density: UserCardDensity
  text_size: DbTextSize
  reduce_motion: number
  keyboard_shortcuts_enabled: number
  onboarding_completed: number
  created_at: Date | string
  updated_at: Date | string
}

export interface SessionAuthRow extends RowDataPacket {
  session_id: string
  session_last_seen_at: Date | string
  user_id: string
  email: string
  username: string
  full_name: string
  avatar_url: string | null
  role: UserRole
  is_active: number
  has_password: number
  google_linked: number
}

export interface UserSessionRow extends RowDataPacket {
  id: string
  user_id: string
  device_label: string | null
  user_agent: string | null
  ip_address: string | null
  expires_at: Date | string
  revoked_at: Date | string | null
  last_seen_at: Date | string
  created_at: Date | string
}

export interface PasswordResetTokenRow extends RowDataPacket {
  id: string
  user_id: string
  expires_at: Date | string
  used_at: Date | string | null
  is_active: number
}

export interface NotificationPreferenceRow extends RowDataPacket {
  event_type: string
  in_app_enabled: number
  desktop_enabled: number
  email_frequency: EmailFrequency
}

export interface WorkspaceMembershipRow extends RowDataPacket {
  id: string
  name: string
  slug: string
  description: string | null
  visibility: string
  plan_tier: PlanTier
  owner_id: string
  role: WorkspaceRole
  created_at: Date | string
}

export interface WorkspaceCountRow extends RowDataPacket {
  workspace_id: string
  total_count: number
}

export interface WorkspaceStorageRow extends RowDataPacket {
  workspace_id: string
  total_bytes: number
}

export interface WorkspaceCandidateMemberRow extends RowDataPacket {
  workspace_id: string
  user_id: string
}

export interface WorkspaceOwnershipTransfer {
  workspaceId: string
  nextOwnerId: string
}

export interface ExportAssignedCardRow extends RowDataPacket {
  id: string
  board_id: string
  list_id: string
  title: string
  description: string | null
  is_done: number
  due_date: Date | string | null
  assigned_at: Date | string
}

export interface ExportCommentRow extends RowDataPacket {
  id: string
  card_id: string
  body: string
  edited_at: Date | string | null
  created_at: Date | string
}

export interface ExportActivityRow extends RowDataPacket {
  id: string
  workspace_id: string
  board_id: string | null
  card_id: string | null
  action_type: string
  summary: string
  created_at: Date | string
}

export interface ExportInboxRow extends RowDataPacket {
  id: string
  title: string
  description: string | null
  due_date: Date | string | null
  is_done: number
  created_at: Date | string
}
