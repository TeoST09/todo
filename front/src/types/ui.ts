export type ThemeMode = 'light' | 'dark' | 'system'

export type ResolvedTheme = 'light' | 'dark'

export type CardDensity = 'comfortable' | 'compact'

export type TextSize = 'small' | 'normal' | 'large'

export type LanguageCode = 'es' | 'en'

export type PlanTier = 'free' | 'standard' | 'premium' | 'enterprise'

export type LocalStorageUiKey =
  | 'theme'
  | 'cardDensity'
  | 'textSize'
  | 'reduceMotion'
  | 'language'
  | 'collapsedLists'
  | 'pinnedLists'
  | 'activeView'
  | 'boardFilters'
  | 'boardPanels'
  | 'recentBoards'
  | 'drafts'
  | 'offlineBoards'
  | 'onboardingDismissed'

export interface UiPreferences {
  theme: ThemeMode
  resolvedTheme: ResolvedTheme
  cardDensity: CardDensity
  textSize: TextSize
  reduceMotion: boolean
  language: LanguageCode
  isOffline: boolean
}

export type TranslationParams = Record<string, string | number>

export type TranslationDictionary = Record<string, string>

export type PasswordRequirementKey = 'minLength' | 'uppercase' | 'lowercase' | 'number' | 'symbol'

export interface PasswordRequirementCheck {
  key: PasswordRequirementKey
  met: boolean
}

export interface PasswordStrengthEvaluation {
  valid: boolean
  score: number
  checks: PasswordRequirementCheck[]
}

export interface SegmentedOption<TValue extends string> {
  value: TValue
  label: string
}
