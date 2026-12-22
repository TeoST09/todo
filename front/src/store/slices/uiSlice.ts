import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { UserProfile } from '@/types/auth'
import type {
  CardDensity,
  LanguageCode,
  ResolvedTheme,
  TextSize,
  ThemeMode,
  UiPreferences
} from '@/types/ui'
import { normalizeLanguage } from '@/utils/i18n'
import { clearUserUiStorage, readUiStorage, writeUiStorage } from '@/utils/storage'

const validThemes: ThemeMode[] = ['light', 'dark', 'system']
const validDensities: CardDensity[] = ['comfortable', 'compact']
const validTextSizes: TextSize[] = ['small', 'normal', 'large']

export const resolveThemeMode = (theme: ThemeMode): ResolvedTheme => {
  if (theme === 'light' || theme === 'dark') {
    return theme
  }

  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }

  return 'light'
}

const detectSystemReduceMotion = (): boolean => {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }
  return false
}

const detectOfflineStatus = (): boolean => {
  return typeof navigator !== 'undefined' && navigator.onLine === false
}

export const applyUiPreferencesToDocument = (preferences: UiPreferences): void => {
  if (typeof document === 'undefined') {
    return
  }

  const rootElement = document.documentElement
  rootElement.dataset.theme = preferences.resolvedTheme
  rootElement.dataset.density = preferences.cardDensity
  rootElement.dataset.textSize = preferences.textSize
  rootElement.dataset.reduceMotion = String(preferences.reduceMotion)
  rootElement.lang = preferences.language
}

const buildInitialUiState = (): UiPreferences => {
  const storedTheme = readUiStorage<string>('theme', 'system')
  const theme: ThemeMode = validThemes.includes(storedTheme as ThemeMode)
    ? (storedTheme as ThemeMode)
    : 'system'

  const storedDensity = readUiStorage<string>('cardDensity', 'comfortable')
  const cardDensity: CardDensity = validDensities.includes(storedDensity as CardDensity)
    ? (storedDensity as CardDensity)
    : 'comfortable'

  const storedTextSize = readUiStorage<string>('textSize', 'normal')
  const textSize: TextSize = validTextSizes.includes(storedTextSize as TextSize)
    ? (storedTextSize as TextSize)
    : 'normal'

  const storedReduceMotion = readUiStorage<boolean | null>('reduceMotion', null)
  const reduceMotion =
    typeof storedReduceMotion === 'boolean' ? storedReduceMotion : detectSystemReduceMotion()

  const storedLanguage = readUiStorage<string>('language', 'es')
  const language: LanguageCode = normalizeLanguage(storedLanguage)

  return {
    theme,
    resolvedTheme: resolveThemeMode(theme),
    cardDensity,
    textSize,
    reduceMotion,
    language,
    isOffline: detectOfflineStatus()
  }
}

const initialState: UiPreferences = buildInitialUiState()

const uiSlice = createSlice({
  name: 'ui',
  initialState,
  reducers: {
    setTheme: (state, action: PayloadAction<ThemeMode>) => {
      state.theme = action.payload
      state.resolvedTheme = resolveThemeMode(action.payload)
      writeUiStorage('theme', state.theme)
      applyUiPreferencesToDocument(state)
    },
    syncSystemTheme: state => {
      if (state.theme === 'system') {
        state.resolvedTheme = resolveThemeMode('system')
        applyUiPreferencesToDocument(state)
      }
    },
    setCardDensity: (state, action: PayloadAction<CardDensity>) => {
      state.cardDensity = action.payload
      writeUiStorage('cardDensity', state.cardDensity)
      applyUiPreferencesToDocument(state)
    },
    setTextSize: (state, action: PayloadAction<TextSize>) => {
      state.textSize = action.payload
      writeUiStorage('textSize', state.textSize)
      applyUiPreferencesToDocument(state)
    },
    setReduceMotion: (state, action: PayloadAction<boolean>) => {
      state.reduceMotion = action.payload
      writeUiStorage('reduceMotion', state.reduceMotion)
      applyUiPreferencesToDocument(state)
    },
    setLanguage: (state, action: PayloadAction<LanguageCode>) => {
      state.language = normalizeLanguage(action.payload)
      writeUiStorage('language', state.language)
      applyUiPreferencesToDocument(state)
    },
    setOfflineStatus: (state, action: PayloadAction<boolean>) => {
      state.isOffline = action.payload
    },
    hydrateUiFromProfile: (state, action: PayloadAction<UserProfile>) => {
      const profile = action.payload
      state.theme = validThemes.includes(profile.theme) ? profile.theme : 'system'
      state.resolvedTheme = resolveThemeMode(state.theme)
      state.cardDensity = validDensities.includes(profile.cardDensity)
        ? profile.cardDensity
        : 'comfortable'
      state.textSize = validTextSizes.includes(profile.textSize) ? profile.textSize : 'normal'
      state.reduceMotion = Boolean(profile.reduceMotion)
      state.language = normalizeLanguage(profile.language)

      writeUiStorage('theme', state.theme)
      writeUiStorage('cardDensity', state.cardDensity)
      writeUiStorage('textSize', state.textSize)
      writeUiStorage('reduceMotion', state.reduceMotion)
      writeUiStorage('language', state.language)
      applyUiPreferencesToDocument(state)
    },
    resetUiPreferences: state => {
      clearUserUiStorage()
      state.theme = 'system'
      state.resolvedTheme = resolveThemeMode('system')
      state.cardDensity = 'comfortable'
      state.textSize = 'normal'
      state.reduceMotion = detectSystemReduceMotion()
      applyUiPreferencesToDocument(state)
    }
  }
})

export const {
  setTheme,
  syncSystemTheme,
  setCardDensity,
  setTextSize,
  setReduceMotion,
  setLanguage,
  setOfflineStatus,
  hydrateUiFromProfile,
  resetUiPreferences
} = uiSlice.actions

export const uiReducer = uiSlice.reducer
