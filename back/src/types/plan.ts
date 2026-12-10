export type PlanTier = 'free' | 'standard' | 'premium' | 'enterprise'

export type PlannerMode = 'read_only' | 'editable'

export type PlanFeatureKey =
  | 'boards'
  | 'plannerReadOnly'
  | 'plannerEdit'
  | 'customFields'
  | 'mirrorCards'
  | 'advancedChecklists'
  | 'timelineView'
  | 'calendarView'
  | 'tableView'
  | 'dashboardView'
  | 'mapView'
  | 'listColors'
  | 'boardCollections'
  | 'workspaceTemplates'
  | 'multiBoardViews'
  | 'organizationAdmin'
  | 'auditExports'

export type QuotaResourceKey =
  'boards' | 'collaborators' | 'attachmentSizeBytes' | 'automationRunsPerMonth'

export interface PlanLimits {
  tier: PlanTier
  displayName: string
  maxBoardsPerWorkspace: number | null
  maxCollaboratorsPerWorkspace: number | null
  maxAttachmentSizeBytes: number
  maxAutomationRunsPerMonth: number | null
  plannerMode: PlannerMode
  features: PlanFeatureKey[]
}

export interface FeatureAccessOptions {
  hasExistingData?: boolean
  previousPlanTier?: PlanTier | null
}

export interface PlanAccessResult {
  allowed: boolean
  readOnly: boolean
  requiredPlan: PlanTier
  reason: string
}

export interface WorkspaceUsageMetrics {
  boardsCount: number
  collaboratorsCount: number
  automationRunsThisMonth: number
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
