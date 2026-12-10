export type TemplateCategory =
  'project_management' | 'marketing' | 'sales' | 'software_development' | 'education' | 'personal'

export type BoardVisibility = 'private' | 'workspace' | 'public'

export type WorkspaceRole = 'owner' | 'admin' | 'member' | 'guest'

export type BoardRole = 'admin' | 'member' | 'observer'

export type UserRole = 'user' | 'admin'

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

export type CustomFieldType = 'text' | 'number' | 'date' | 'checkbox' | 'dropdown'

export type NotificationChannel = 'in_app' | 'desktop' | 'email'

export type EmailFrequency = 'instant' | 'hourly' | 'daily' | 'never'

export interface MigrationDefinition {
  id: string
  name: string
  statements: string[]
}

export interface AppliedMigrationRow {
  id: string
  name: string
  applied_at: string
}

export interface MigrationRunResult {
  applied: string[]
  skipped: string[]
}

export interface SeedSummary {
  adminUserCreated: boolean
  stickersInserted: number
  changelogInserted: number
  templatesInserted: number
}

export interface TemplateSeedCard {
  title: string
  description: string
  labels?: string[]
  checklist?: string[]
}

export interface TemplateSeedList {
  title: string
  colorKey: ListColorKey
  cards: TemplateSeedCard[]
}

export interface TemplateSeedItem {
  slug: string
  category: TemplateCategory
  title: string
  description: string
  backgroundType: 'solid' | 'gradient' | 'pattern'
  backgroundValue: string
  lists: TemplateSeedList[]
}

export interface StickerSeedItem {
  id: string
  name: string
  category: string
  assetUrl: string
  isAnimated: boolean
}

export interface BackgroundSeedItem {
  id: string
  name: string
  type: 'solid' | 'gradient' | 'pattern'
  value: string
  textTone: 'light' | 'dark'
}

export interface BackgroundSeedCatalog {
  solids: BackgroundSeedItem[]
  gradients: BackgroundSeedItem[]
  patterns: BackgroundSeedItem[]
}

export interface ChangelogSeedItem {
  versionTag: string
  titleEs: string
  titleEn: string
  summaryEs: string
  summaryEn: string
  publishedAt: string
}

export interface StaticCatalogBundle {
  templates: TemplateSeedItem[]
  stickers: StickerSeedItem[]
  backgrounds: BackgroundSeedCatalog
  changelog: ChangelogSeedItem[]
}

export interface ResolvedSeedPassword {
  password: string
  wasGenerated: boolean
}

export interface SeedAdminResult {
  adminId: string
  created: boolean
}
