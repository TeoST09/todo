import type { PlanTier } from '@/types/ui'

export type BackgroundPresetType = 'solid' | 'gradient' | 'pattern'

export interface BackgroundPresetItem {
  id: string
  name: string
  type: BackgroundPresetType
  value: string
  textTone: 'light' | 'dark'
}

export interface BackgroundCatalog {
  solids: BackgroundPresetItem[]
  gradients: BackgroundPresetItem[]
  patterns: BackgroundPresetItem[]
}

export interface StickerCatalogItem {
  id: string
  name: string
  category: string
  assetUrl: string
  isAnimated: boolean
}

export interface ChangelogEntry {
  versionTag: string
  titleEs: string
  titleEn: string
  summaryEs: string
  summaryEn: string
  publishedAt: string
}

export interface PlanLimitsItem {
  tier: PlanTier
  displayName: string
  maxBoardsPerWorkspace: number | null
  maxCollaboratorsPerWorkspace: number | null
  maxAttachmentSizeBytes: number
  maxAutomationRunsPerMonth: number | null
  plannerMode: 'read_only' | 'editable'
  features: string[]
}

export interface CatalogMetaResponse {
  backgrounds: BackgroundCatalog
  stickers: StickerCatalogItem[]
  changelog: ChangelogEntry[]
  templateCategoriesCount: number
  templatesCount: number
  plans: PlanLimitsItem[]
}

export interface BoardBackgroundResolution {
  className: string
  textTone: 'light' | 'dark'
  imageUrl: string | null
}

export interface CollectionColorOption {
  key: string
  labelKey: string
  dotClass: string
}

export interface KeyboardShortcutItem {
  keys: string[]
  descriptionKey: string
}

export interface HelpGuideTopic {
  id: string
  titleKey: string
  summaryKey: string
  stepsKeys: string[]
}

export interface OnboardingStepItem {
  id: string
  titleKey: string
  descriptionKey: string
  actionPath: string
  actionLabelKey: string
}

export interface BackgroundPresetMatcher {
  id: string
  tokens: string[]
}
