import type {
  FeatureAccessOptions,
  PlanAccessResult,
  PlanFeatureKey,
  PlanLimits,
  PlanTier,
  QuotaAccessResult,
  QuotaResourceKey
} from '@/types/plan'

const bytesPerMegabyte = 1024 * 1024

const freeFeatures: PlanFeatureKey[] = ['boards', 'plannerReadOnly']

const standardFeatures: PlanFeatureKey[] = [
  ...freeFeatures,
  'plannerEdit',
  'customFields',
  'mirrorCards',
  'advancedChecklists'
]

const premiumFeatures: PlanFeatureKey[] = [
  ...standardFeatures,
  'timelineView',
  'calendarView',
  'tableView',
  'dashboardView',
  'mapView',
  'listColors',
  'boardCollections',
  'workspaceTemplates',
  'multiBoardViews'
]

const enterpriseFeatures: PlanFeatureKey[] = [
  ...premiumFeatures,
  'organizationAdmin',
  'auditExports'
]

const planTierOrder: PlanTier[] = ['free', 'standard', 'premium', 'enterprise']

const planLimitsByTier: Record<PlanTier, PlanLimits> = {
  free: {
    tier: 'free',
    displayName: 'Free',
    maxBoardsPerWorkspace: 10,
    maxCollaboratorsPerWorkspace: 10,
    maxAttachmentSizeBytes: 10 * bytesPerMegabyte,
    maxAutomationRunsPerMonth: 250,
    plannerMode: 'read_only',
    features: freeFeatures
  },
  standard: {
    tier: 'standard',
    displayName: 'Standard',
    maxBoardsPerWorkspace: null,
    maxCollaboratorsPerWorkspace: null,
    maxAttachmentSizeBytes: 250 * bytesPerMegabyte,
    maxAutomationRunsPerMonth: 1000,
    plannerMode: 'editable',
    features: standardFeatures
  },
  premium: {
    tier: 'premium',
    displayName: 'Premium',
    maxBoardsPerWorkspace: null,
    maxCollaboratorsPerWorkspace: null,
    maxAttachmentSizeBytes: 250 * bytesPerMegabyte,
    maxAutomationRunsPerMonth: null,
    plannerMode: 'editable',
    features: premiumFeatures
  },
  enterprise: {
    tier: 'enterprise',
    displayName: 'Enterprise',
    maxBoardsPerWorkspace: null,
    maxCollaboratorsPerWorkspace: null,
    maxAttachmentSizeBytes: 250 * bytesPerMegabyte,
    maxAutomationRunsPerMonth: null,
    plannerMode: 'editable',
    features: enterpriseFeatures
  }
}

const findMinimumPlanForFeature = (featureKey: PlanFeatureKey): PlanTier => {
  for (const tier of planTierOrder) {
    if (planLimitsByTier[tier].features.includes(featureKey)) {
      return tier
    }
  }
  return 'enterprise'
}

const extractResourceLimit = (limits: PlanLimits, resource: QuotaResourceKey): number | null => {
  if (resource === 'boards') {
    return limits.maxBoardsPerWorkspace
  }
  if (resource === 'collaborators') {
    return limits.maxCollaboratorsPerWorkspace
  }
  if (resource === 'attachmentSizeBytes') {
    return limits.maxAttachmentSizeBytes
  }
  return limits.maxAutomationRunsPerMonth
}

const findRequiredPlanForQuota = (
  resource: QuotaResourceKey,
  projectedUsage: number
): PlanTier | null => {
  for (const tier of planTierOrder) {
    const candidateLimit = extractResourceLimit(planLimitsByTier[tier], resource)
    if (candidateLimit === null || projectedUsage <= candidateLimit) {
      return tier
    }
  }
  return null
}

export const getPlanLimits = (planTier: PlanTier): PlanLimits => {
  const limits = planLimitsByTier[planTier]
  return {
    ...limits,
    features: [...limits.features]
  }
}

export const getAllPlanLimits = (): PlanLimits[] => planTierOrder.map(tier => getPlanLimits(tier))

export const evaluateFeatureAccess = (
  planTier: PlanTier,
  featureKey: PlanFeatureKey,
  options?: FeatureAccessOptions
): PlanAccessResult => {
  const limits = planLimitsByTier[planTier]
  const requiredPlan = findMinimumPlanForFeature(featureKey)

  if (limits.features.includes(featureKey)) {
    return {
      allowed: true,
      readOnly: false,
      requiredPlan,
      reason: 'Funcionalidad disponible en el plan actual.'
    }
  }

  const previousTier = options?.previousPlanTier ?? null
  const hadPreviousAccess =
    previousTier !== null && planLimitsByTier[previousTier].features.includes(featureKey)

  const isPlannerReadOnlyOnFree = featureKey === 'plannerEdit' && planTier === 'free'
  const shouldFallbackToReadOnly =
    Boolean(options?.hasExistingData) || hadPreviousAccess || isPlannerReadOnlyOnFree

  if (shouldFallbackToReadOnly) {
    return {
      allowed: false,
      readOnly: true,
      requiredPlan,
      reason:
        'Disponible en modo solo lectura para preservar tu información. Actualiza tu plan para editar.'
    }
  }

  return {
    allowed: false,
    readOnly: false,
    requiredPlan,
    reason: 'Esta funcionalidad requiere actualizar el plan del espacio de trabajo.'
  }
}

export const evaluateQuotaAccess = (
  planTier: PlanTier,
  resource: QuotaResourceKey,
  currentUsage: number,
  requestedDelta = 0
): QuotaAccessResult => {
  const safeCurrent = Math.max(0, currentUsage)
  const safeRequested = Math.max(0, requestedDelta)
  const projected = safeCurrent + safeRequested
  const limit = extractResourceLimit(planLimitsByTier[planTier], resource)

  if (limit === null) {
    return {
      allowed: true,
      limit: null,
      current: safeCurrent,
      requested: safeRequested,
      remaining: null,
      requiredPlan: null,
      reason: 'Cuota ilimitada en el plan actual.'
    }
  }

  const remaining = Math.max(0, limit - safeCurrent)

  if (projected <= limit) {
    return {
      allowed: true,
      limit,
      current: safeCurrent,
      requested: safeRequested,
      remaining,
      requiredPlan: null,
      reason: 'Dentro del límite del plan actual.'
    }
  }

  const requiredPlan = findRequiredPlanForQuota(resource, projected)
  const reason = requiredPlan
    ? 'Se alcanzó el límite del plan actual. Actualiza tu plan para ampliar la capacidad.'
    : 'El valor solicitado supera el límite máximo permitido por la plataforma.'

  return {
    allowed: false,
    limit,
    current: safeCurrent,
    requested: safeRequested,
    remaining,
    requiredPlan,
    reason
  }
}
