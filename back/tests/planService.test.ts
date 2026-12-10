import { describe, expect, it } from 'vitest'
import {
  evaluateFeatureAccess,
  evaluateQuotaAccess,
  getAllPlanLimits,
  getPlanLimits
} from '@/services/planService'

const bytesPerMb = 1024 * 1024

describe('planService', () => {
  it('define las cuotas exactas para free, standard, premium y enterprise', () => {
    const free = getPlanLimits('free')
    expect(free.maxBoardsPerWorkspace).toBe(10)
    expect(free.maxCollaboratorsPerWorkspace).toBe(10)
    expect(free.maxAttachmentSizeBytes).toBe(10 * bytesPerMb)
    expect(free.maxAutomationRunsPerMonth).toBe(250)
    expect(free.plannerMode).toBe('read_only')

    const standard = getPlanLimits('standard')
    expect(standard.maxBoardsPerWorkspace).toBeNull()
    expect(standard.maxCollaboratorsPerWorkspace).toBeNull()
    expect(standard.maxAttachmentSizeBytes).toBe(250 * bytesPerMb)
    expect(standard.maxAutomationRunsPerMonth).toBe(1000)
    expect(standard.plannerMode).toBe('editable')
    expect(standard.features).toContain('customFields')
    expect(standard.features).toContain('mirrorCards')

    const premium = getPlanLimits('premium')
    expect(premium.maxAutomationRunsPerMonth).toBeNull()
    expect(premium.features).toContain('timelineView')
    expect(premium.features).toContain('calendarView')
    expect(premium.features).toContain('tableView')
    expect(premium.features).toContain('dashboardView')
    expect(premium.features).toContain('mapView')
    expect(premium.features).toContain('listColors')
    expect(premium.features).toContain('boardCollections')
    expect(premium.features).toContain('workspaceTemplates')
    expect(premium.features).toContain('multiBoardViews')

    const enterprise = getPlanLimits('enterprise')
    expect(enterprise.features).toContain('organizationAdmin')
    expect(getAllPlanLimits()).toHaveLength(4)
  })

  it('evalua permisos por plan y degradacion a solo lectura al bajar de plan', () => {
    const allowedInStandard = evaluateFeatureAccess('standard', 'customFields')
    expect(allowedInStandard.allowed).toBe(true)
    expect(allowedInStandard.readOnly).toBe(false)

    const blockedInFree = evaluateFeatureAccess('free', 'customFields')
    expect(blockedInFree.allowed).toBe(false)
    expect(blockedInFree.readOnly).toBe(false)
    expect(blockedInFree.requiredPlan).toBe('standard')

    const downgradedWithData = evaluateFeatureAccess('free', 'customFields', {
      hasExistingData: true
    })
    expect(downgradedWithData.allowed).toBe(false)
    expect(downgradedWithData.readOnly).toBe(true)
    expect(downgradedWithData.requiredPlan).toBe('standard')

    const downgradedFromPremium = evaluateFeatureAccess('standard', 'boardCollections', {
      previousPlanTier: 'premium'
    })
    expect(downgradedFromPremium.allowed).toBe(false)
    expect(downgradedFromPremium.readOnly).toBe(true)
    expect(downgradedFromPremium.requiredPlan).toBe('premium')

    const plannerInFree = evaluateFeatureAccess('free', 'plannerEdit')
    expect(plannerInFree.allowed).toBe(false)
    expect(plannerInFree.readOnly).toBe(true)
    expect(plannerInFree.requiredPlan).toBe('standard')
  })

  it('evalua cuotas de tableros, colaboradores, adjuntos y automatizaciones', () => {
    const tenthBoard = evaluateQuotaAccess('free', 'boards', 9, 1)
    expect(tenthBoard.allowed).toBe(true)
    expect(tenthBoard.remaining).toBe(1)

    const eleventhBoard = evaluateQuotaAccess('free', 'boards', 10, 1)
    expect(eleventhBoard.allowed).toBe(false)
    expect(eleventhBoard.remaining).toBe(0)
    expect(eleventhBoard.requiredPlan).toBe('standard')

    const standardBoard = evaluateQuotaAccess('standard', 'boards', 120, 1)
    expect(standardBoard.allowed).toBe(true)
    expect(standardBoard.limit).toBeNull()

    const overFreeAttachment = evaluateQuotaAccess(
      'free',
      'attachmentSizeBytes',
      0,
      11 * bytesPerMb
    )
    expect(overFreeAttachment.allowed).toBe(false)
    expect(overFreeAttachment.requiredPlan).toBe('standard')

    const overMaxAttachment = evaluateQuotaAccess(
      'enterprise',
      'attachmentSizeBytes',
      0,
      300 * bytesPerMb
    )
    expect(overMaxAttachment.allowed).toBe(false)
    expect(overMaxAttachment.requiredPlan).toBeNull()

    const overStandardAutomations = evaluateQuotaAccess(
      'standard',
      'automationRunsPerMonth',
      1000,
      1
    )
    expect(overStandardAutomations.allowed).toBe(false)
    expect(overStandardAutomations.requiredPlan).toBe('premium')

    const premiumAutomations = evaluateQuotaAccess('premium', 'automationRunsPerMonth', 50000, 1)
    expect(premiumAutomations.allowed).toBe(true)
  })
})
