import type { LocalStorageUiKey } from '@/types/ui'

const storagePrefix = 'tk_ui_'

const allowedUiKeys: LocalStorageUiKey[] = [
  'theme',
  'cardDensity',
  'textSize',
  'reduceMotion',
  'language',
  'collapsedLists',
  'pinnedLists',
  'activeView',
  'boardFilters',
  'recentBoards',
  'drafts'
]

const isAllowedUiKey = (key: string): key is LocalStorageUiKey => {
  return allowedUiKeys.includes(key as LocalStorageUiKey)
}

const buildStorageKey = (key: LocalStorageUiKey): string => `${storagePrefix}${key}`

const isStorageAvailable = (): boolean => {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
}

export const readUiStorage = <TValue>(key: LocalStorageUiKey, fallback: TValue): TValue => {
  if (!isAllowedUiKey(key) || !isStorageAvailable()) {
    return fallback
  }

  try {
    const rawValue = window.localStorage.getItem(buildStorageKey(key))
    if (rawValue === null) {
      return fallback
    }
    return JSON.parse(rawValue) as TValue
  } catch {
    return fallback
  }
}

export const writeUiStorage = <TValue>(key: LocalStorageUiKey, value: TValue): boolean => {
  if (!isAllowedUiKey(key) || !isStorageAvailable()) {
    return false
  }

  try {
    window.localStorage.setItem(buildStorageKey(key), JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export const removeUiStorage = (key: LocalStorageUiKey): void => {
  if (!isAllowedUiKey(key) || !isStorageAvailable()) {
    return
  }

  try {
    window.localStorage.removeItem(buildStorageKey(key))
  } catch {
    // Ignorar restricciones del navegador al limpiar almacenamiento local
  }
}

// Limpia exclusivamente las claves temporales y de interfaz del usuario al cerrar sesión
export const clearUserUiStorage = (): void => {
  if (!isStorageAvailable()) {
    return
  }

  for (const key of allowedUiKeys) {
    removeUiStorage(key)
  }
}

export const listAllowedUiKeys = (): LocalStorageUiKey[] => [...allowedUiKeys]
