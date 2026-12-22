import type { StoredCardDraftsMap } from '@/types/cardDetail'
import type {
  BoardActivityWindow,
  BoardDueFilter,
  BoardListPrefKey,
  BoardPanelPreferences,
  BoardViewTab,
  KanbanBoardFilterState,
  PaneWidthStep,
  StoredBoardPanelsMap,
  StoredUserBoardIdMap
} from '@/types/kanban'
import type { StoredOnboardingDismissed } from '@/types/offlineAndOnboarding'
import type { LocalStorageUiKey } from '@/types/ui'
import type { StoredActiveViewsMap, StoredBoardFiltersMap } from '@/types/viewsAndSearch'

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
  'boardPanels',
  'recentBoards',
  'drafts',
  'offlineBoards',
  'onboardingDismissed'
]

const defaultBoardPanelPreferences: BoardPanelPreferences = {
  showInbox: false,
  showPlanner: false,
  showBoard: true,
  pinnedSwitcher: false,
  inboxStep: 28,
  plannerStep: 28
}

const validPaneSteps: PaneWidthStep[] = [20, 24, 28, 32, 36, 40, 44]
const validBoardViews: BoardViewTab[] = [
  'kanban',
  'timeline',
  'calendar',
  'table',
  'dashboard',
  'map'
]
const validDueFilters: BoardDueFilter[] = ['all', 'overdue', 'today', 'week', 'none']
const validActivityWindows: BoardActivityWindow[] = ['all', '24h', '7d', '30d']
const defaultBoardFilters: KanbanBoardFilterState = {
  query: '',
  labelId: null,
  memberId: null,
  dueFilter: 'all',
  activityWindow: 'all',
  onlyMine: false,
  onlyTemplates: false
}
const maxCardDraftEntries = 25
const maxCardDraftLength = 50000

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

const resolveUserScopeKey = (userId?: string | null): string => userId ?? 'guest'

export const readBoardListIdsPref = (
  key: BoardListPrefKey,
  userId: string | null | undefined,
  boardId: string
): string[] => {
  const scopeUser = resolveUserScopeKey(userId)
  const stored = readUiStorage<StoredUserBoardIdMap | null>(key, null)
  if (!stored || stored.userId !== scopeUser || !stored.byBoard) {
    return []
  }
  const ids = stored.byBoard[boardId]
  return Array.isArray(ids) ? ids : []
}

export const writeBoardListIdsPref = (
  key: BoardListPrefKey,
  userId: string | null | undefined,
  boardId: string,
  listIds: string[]
): string[] => {
  const scopeUser = resolveUserScopeKey(userId)
  const stored = readUiStorage<StoredUserBoardIdMap | null>(key, null)
  const currentByBoard =
    stored && stored.userId === scopeUser && stored.byBoard ? stored.byBoard : {}
  const uniqueIds = Array.from(new Set(listIds))
  const nextPayload: StoredUserBoardIdMap = {
    userId: scopeUser,
    byBoard: {
      ...currentByBoard,
      [boardId]: uniqueIds
    }
  }
  writeUiStorage(key, nextPayload)
  return uniqueIds
}

const sanitizePaneStep = (value: unknown, fallback: PaneWidthStep): PaneWidthStep => {
  if (typeof value === 'number' && validPaneSteps.includes(value as PaneWidthStep)) {
    return value as PaneWidthStep
  }
  return fallback
}

export const getDefaultBoardPanelPreferences = (): BoardPanelPreferences => ({
  ...defaultBoardPanelPreferences
})

export const readBoardPanelsPref = (
  userId: string | null | undefined,
  boardId: string
): BoardPanelPreferences => {
  const scopeUser = resolveUserScopeKey(userId)
  const stored = readUiStorage<StoredBoardPanelsMap | null>('boardPanels', null)
  if (!stored || stored.userId !== scopeUser || !stored.byBoard || !stored.byBoard[boardId]) {
    return getDefaultBoardPanelPreferences()
  }
  const entry = stored.byBoard[boardId]
  const showInbox = Boolean(entry.showInbox)
  const showPlanner = Boolean(entry.showPlanner)
  const showBoard = entry.showBoard === undefined ? true : Boolean(entry.showBoard)

  return {
    showInbox,
    showPlanner,
    showBoard: showInbox || showPlanner ? showBoard : true,
    pinnedSwitcher: Boolean(entry.pinnedSwitcher),
    inboxStep: sanitizePaneStep(entry.inboxStep, defaultBoardPanelPreferences.inboxStep),
    plannerStep: sanitizePaneStep(entry.plannerStep, defaultBoardPanelPreferences.plannerStep)
  }
}

export const writeBoardPanelsPref = (
  userId: string | null | undefined,
  boardId: string,
  prefs: BoardPanelPreferences
): BoardPanelPreferences => {
  const scopeUser = resolveUserScopeKey(userId)
  const stored = readUiStorage<StoredBoardPanelsMap | null>('boardPanels', null)
  const currentByBoard =
    stored && stored.userId === scopeUser && stored.byBoard ? stored.byBoard : {}
  const nextPayload: StoredBoardPanelsMap = {
    userId: scopeUser,
    byBoard: {
      ...currentByBoard,
      [boardId]: prefs
    }
  }
  writeUiStorage('boardPanels', nextPayload)
  return prefs
}

const resolveDraftOrder = (byCard: Record<string, string>, storedOrder?: string[]): string[] => {
  const validKeys = Object.keys(byCard)
  if (!Array.isArray(storedOrder)) {
    return validKeys
  }
  const seen = new Set<string>()
  const ordered: string[] = []
  for (const id of storedOrder) {
    if (id in byCard && !seen.has(id)) {
      seen.add(id)
      ordered.push(id)
    }
  }
  for (const id of validKeys) {
    if (!seen.has(id)) {
      ordered.push(id)
    }
  }
  return ordered
}

export const readCardDescriptionDraft = (
  userId: string | null | undefined,
  cardId: string
): string | null => {
  const scopeUser = resolveUserScopeKey(userId)
  const stored = readUiStorage<StoredCardDraftsMap | null>('drafts', null)
  if (!stored || stored.userId !== scopeUser || !stored.byCard) {
    return null
  }
  const entry = stored.byCard[cardId]
  if (typeof entry !== 'string') {
    return null
  }
  const currentOrder = resolveDraftOrder(stored.byCard, stored.order)
  if (currentOrder[currentOrder.length - 1] !== cardId) {
    const nextOrder = [...currentOrder.filter(id => id !== cardId), cardId]
    writeUiStorage('drafts', {
      userId: scopeUser,
      byCard: stored.byCard,
      order: nextOrder
    })
  }
  return entry
}

export const writeCardDescriptionDraft = (
  userId: string | null | undefined,
  cardId: string,
  content: string,
  persistedDescription?: string | null
): void => {
  const normalized = content.slice(0, maxCardDraftLength)
  const persisted = persistedDescription !== undefined ? (persistedDescription ?? '') : null
  if (normalized.trim().length === 0 || (persisted !== null && normalized === persisted)) {
    clearCardDescriptionDraft(userId, cardId)
    return
  }

  const scopeUser = resolveUserScopeKey(userId)
  const stored = readUiStorage<StoredCardDraftsMap | null>('drafts', null)
  const currentByCard = stored && stored.userId === scopeUser && stored.byCard ? stored.byCard : {}
  const currentOrder = resolveDraftOrder(
    currentByCard,
    stored && stored.userId === scopeUser ? stored.order : undefined
  )
  const nextOrder = [...currentOrder.filter(id => id !== cardId), cardId]
  const nextByCard: Record<string, string> = {
    ...currentByCard,
    [cardId]: normalized
  }

  while (nextOrder.length > maxCardDraftEntries) {
    const evictedId = nextOrder.shift()
    if (evictedId) {
      delete nextByCard[evictedId]
    }
  }

  const nextPayload: StoredCardDraftsMap = {
    userId: scopeUser,
    byCard: nextByCard,
    order: nextOrder
  }
  writeUiStorage('drafts', nextPayload)
}

export const clearCardDescriptionDraft = (
  userId: string | null | undefined,
  cardId: string
): void => {
  const scopeUser = resolveUserScopeKey(userId)
  const stored = readUiStorage<StoredCardDraftsMap | null>('drafts', null)
  if (!stored || stored.userId !== scopeUser || !stored.byCard || !(cardId in stored.byCard)) {
    return
  }
  const nextByCard: Record<string, string> = { ...stored.byCard }
  delete nextByCard[cardId]
  const nextOrder = resolveDraftOrder(nextByCard, stored.order).filter(id => id !== cardId)
  writeUiStorage('drafts', {
    userId: scopeUser,
    byCard: nextByCard,
    order: nextOrder
  })
}

export const getDefaultBoardFilters = (): KanbanBoardFilterState => ({
  ...defaultBoardFilters
})

export const readBoardFiltersPref = (
  userId: string | null | undefined,
  boardId: string
): KanbanBoardFilterState => {
  const scopeUser = resolveUserScopeKey(userId)
  const stored = readUiStorage<StoredBoardFiltersMap | null>('boardFilters', null)
  const entry =
    stored && stored.userId === scopeUser && stored.byBoard ? stored.byBoard[boardId] : null
  if (!entry) {
    return getDefaultBoardFilters()
  }

  return {
    query: typeof entry.query === 'string' ? entry.query : '',
    labelId: typeof entry.labelId === 'string' && entry.labelId ? entry.labelId : null,
    memberId: typeof entry.memberId === 'string' && entry.memberId ? entry.memberId : null,
    dueFilter: validDueFilters.includes(entry.dueFilter) ? entry.dueFilter : 'all',
    activityWindow: validActivityWindows.includes(entry.activityWindow)
      ? entry.activityWindow
      : 'all',
    onlyMine: Boolean(entry.onlyMine),
    onlyTemplates: Boolean(entry.onlyTemplates)
  }
}

export const writeBoardFiltersPref = (
  userId: string | null | undefined,
  boardId: string,
  filters: KanbanBoardFilterState
): KanbanBoardFilterState => {
  const scopeUser = resolveUserScopeKey(userId)
  const stored = readUiStorage<StoredBoardFiltersMap | null>('boardFilters', null)
  const currentByBoard =
    stored && stored.userId === scopeUser && stored.byBoard ? stored.byBoard : {}
  const nextPayload: StoredBoardFiltersMap = {
    userId: scopeUser,
    byBoard: {
      ...currentByBoard,
      [boardId]: filters
    }
  }
  writeUiStorage('boardFilters', nextPayload)
  return filters
}

export const readBoardActiveViewPref = (
  userId: string | null | undefined,
  boardId: string
): BoardViewTab => {
  const scopeUser = resolveUserScopeKey(userId)
  const stored = readUiStorage<StoredActiveViewsMap | null>('activeView', null)
  const entry =
    stored && stored.userId === scopeUser && stored.byBoard ? stored.byBoard[boardId] : null
  if (entry && validBoardViews.includes(entry)) {
    return entry
  }
  return 'kanban'
}

export const writeBoardActiveViewPref = (
  userId: string | null | undefined,
  boardId: string,
  view: BoardViewTab
): BoardViewTab => {
  const scopeUser = resolveUserScopeKey(userId)
  const stored = readUiStorage<StoredActiveViewsMap | null>('activeView', null)
  const currentByBoard =
    stored && stored.userId === scopeUser && stored.byBoard ? stored.byBoard : {}
  const nextPayload: StoredActiveViewsMap = {
    userId: scopeUser,
    byBoard: {
      ...currentByBoard,
      [boardId]: view
    }
  }
  writeUiStorage('activeView', nextPayload)
  return view
}

export const readOnboardingDismissedPref = (userId: string | null | undefined): boolean => {
  if (!userId) {
    return false
  }
  const stored = readUiStorage<StoredOnboardingDismissed | null>('onboardingDismissed', null)
  return Boolean(stored && stored.userId === userId && stored.dismissed === true)
}

export const writeOnboardingDismissedPref = (
  userId: string | null | undefined,
  dismissed: boolean
): boolean => {
  if (!userId) {
    return false
  }
  const payload: StoredOnboardingDismissed = {
    userId,
    dismissed
  }
  return writeUiStorage('onboardingDismissed', payload)
}
