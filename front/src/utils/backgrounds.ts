import type {
  BackgroundCatalog,
  BackgroundPresetItem,
  BackgroundPresetMatcher,
  BoardBackgroundResolution,
  CollectionColorOption,
  HelpGuideTopic,
  KeyboardShortcutItem,
  OnboardingStepItem
} from '@/types/catalog'
import type { OnboardingTourStepItem } from '@/types/offlineAndOnboarding'
import type {
  DbBoardBackgroundType,
  RecentBoardEntry,
  RecentBoardInput,
  StoredRecentBoards,
  WorkspaceBoardSummary
} from '@/types/workspace'
import { frontendConfig } from '@/utils/env'
import { readUiStorage, writeUiStorage } from '@/utils/storage'

const maxRecentBoards = 6

export const fallbackBackgroundCatalog: BackgroundCatalog = {
  solids: [
    {
      id: 'solid-midnight',
      name: 'Medianoche',
      type: 'solid',
      value: '#0f172a',
      textTone: 'light'
    },
    {
      id: 'solid-cobalt',
      name: 'Cobalto',
      type: 'solid',
      value: '#1d4ed8',
      textTone: 'light'
    },
    {
      id: 'solid-emerald',
      name: 'Esmeralda',
      type: 'solid',
      value: '#047857',
      textTone: 'light'
    },
    {
      id: 'solid-plum',
      name: 'Ciruela',
      type: 'solid',
      value: '#6d28d9',
      textTone: 'light'
    },
    {
      id: 'solid-terracotta',
      name: 'Terracota',
      type: 'solid',
      value: '#c2410c',
      textTone: 'light'
    },
    {
      id: 'solid-cloud',
      name: 'Nube clara',
      type: 'solid',
      value: '#f1f5f9',
      textTone: 'dark'
    }
  ],
  gradients: [
    {
      id: 'grad-ocean',
      name: 'Océano profundo',
      type: 'gradient',
      value: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 52%, #0284c7 100%)',
      textTone: 'light'
    },
    {
      id: 'grad-aurora',
      name: 'Aurora nórdica',
      type: 'gradient',
      value: 'linear-gradient(135deg, #064e3b 0%, #0d9488 55%, #38bdf8 100%)',
      textTone: 'light'
    },
    {
      id: 'grad-nebula',
      name: 'Nebulosa violeta',
      type: 'gradient',
      value: 'linear-gradient(135deg, #312e81 0%, #6d28d9 52%, #db2777 100%)',
      textTone: 'light'
    },
    {
      id: 'grad-sunset',
      name: 'Atardecer cálido',
      type: 'gradient',
      value: 'linear-gradient(135deg, #9a3412 0%, #ea580c 52%, #f59e0b 100%)',
      textTone: 'light'
    },
    {
      id: 'grad-slate-mist',
      name: 'Niebla ejecutiva',
      type: 'gradient',
      value: 'linear-gradient(135deg, #e2e8f0 0%, #f8fafc 55%, #dbeafe 100%)',
      textTone: 'dark'
    }
  ],
  patterns: [
    {
      id: 'pat-grid-blueprint',
      name: 'Plano arquitectónico',
      type: 'pattern',
      value:
        'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.16) 1px, transparent 0), linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
      textTone: 'light'
    },
    {
      id: 'pat-waves-minimal',
      name: 'Ondas minimalistas',
      type: 'pattern',
      value:
        'repeating-linear-gradient(120deg, rgba(255,255,255,0.06) 0px, rgba(255,255,255,0.06) 24px, transparent 24px, transparent 48px), linear-gradient(135deg, #1e3a8a 0%, #0369a1 100%)',
      textTone: 'light'
    },
    {
      id: 'pat-dots-paper',
      name: 'Papel punteado',
      type: 'pattern',
      value:
        'radial-gradient(circle at 1px 1px, rgba(15,23,42,0.12) 1px, transparent 0), linear-gradient(180deg, #f8fafc 0%, #eef2ff 100%)',
      textTone: 'dark'
    }
  ]
}

export const collectionColorOptions: CollectionColorOption[] = [
  { key: 'indigo', labelKey: 'collections.color.indigo', dotClass: 'tk-collection-dot--indigo' },
  { key: 'blue', labelKey: 'collections.color.blue', dotClass: 'tk-collection-dot--blue' },
  { key: 'emerald', labelKey: 'collections.color.emerald', dotClass: 'tk-collection-dot--emerald' },
  { key: 'amber', labelKey: 'collections.color.amber', dotClass: 'tk-collection-dot--amber' },
  { key: 'rose', labelKey: 'collections.color.rose', dotClass: 'tk-collection-dot--rose' },
  { key: 'violet', labelKey: 'collections.color.violet', dotClass: 'tk-collection-dot--violet' },
  { key: 'teal', labelKey: 'collections.color.teal', dotClass: 'tk-collection-dot--teal' },
  { key: 'orange', labelKey: 'collections.color.orange', dotClass: 'tk-collection-dot--orange' }
]

export const keyboardShortcutsList: KeyboardShortcutItem[] = [
  { keys: ['/'], descriptionKey: 'shortcuts.focusSearch' },
  { keys: ['B'], descriptionKey: 'shortcuts.quickBoardSwitcher' },
  { keys: ['?'], descriptionKey: 'shortcuts.openShortcuts' },
  { keys: ['Esc'], descriptionKey: 'shortcuts.closeDialogs' }
]

export const helpGuideTopics: HelpGuideTopic[] = [
  {
    id: 'workspaces',
    titleKey: 'help.topic.workspaces.title',
    summaryKey: 'help.topic.workspaces.summary',
    stepsKeys: [
      'help.topic.workspaces.step1',
      'help.topic.workspaces.step2',
      'help.topic.workspaces.step3'
    ]
  },
  {
    id: 'boards',
    titleKey: 'help.topic.boards.title',
    summaryKey: 'help.topic.boards.summary',
    stepsKeys: ['help.topic.boards.step1', 'help.topic.boards.step2', 'help.topic.boards.step3']
  },
  {
    id: 'kanban',
    titleKey: 'help.topic.kanban.title',
    summaryKey: 'help.topic.kanban.summary',
    stepsKeys: ['help.topic.kanban.step1', 'help.topic.kanban.step2', 'help.topic.kanban.step3']
  },
  {
    id: 'views',
    titleKey: 'help.topic.views.title',
    summaryKey: 'help.topic.views.summary',
    stepsKeys: ['help.topic.views.step1', 'help.topic.views.step2', 'help.topic.views.step3']
  },
  {
    id: 'inboxPlanner',
    titleKey: 'help.topic.inboxPlanner.title',
    summaryKey: 'help.topic.inboxPlanner.summary',
    stepsKeys: [
      'help.topic.inboxPlanner.step1',
      'help.topic.inboxPlanner.step2',
      'help.topic.inboxPlanner.step3'
    ]
  },
  {
    id: 'automation',
    titleKey: 'help.topic.automation.title',
    summaryKey: 'help.topic.automation.summary',
    stepsKeys: [
      'help.topic.automation.step1',
      'help.topic.automation.step2',
      'help.topic.automation.step3'
    ]
  },
  {
    id: 'importExport',
    titleKey: 'help.topic.importExport.title',
    summaryKey: 'help.topic.importExport.summary',
    stepsKeys: [
      'help.topic.importExport.step1',
      'help.topic.importExport.step2',
      'help.topic.importExport.step3'
    ]
  },
  {
    id: 'offline',
    titleKey: 'help.topic.offline.title',
    summaryKey: 'help.topic.offline.summary',
    stepsKeys: ['help.topic.offline.step1', 'help.topic.offline.step2', 'help.topic.offline.step3']
  },
  {
    id: 'shortcuts',
    titleKey: 'help.topic.shortcuts.title',
    summaryKey: 'help.topic.shortcuts.summary',
    stepsKeys: [
      'help.topic.shortcuts.step1',
      'help.topic.shortcuts.step2',
      'help.topic.shortcuts.step3'
    ]
  },
  {
    id: 'templates',
    titleKey: 'help.topic.templates.title',
    summaryKey: 'help.topic.templates.summary',
    stepsKeys: [
      'help.topic.templates.step1',
      'help.topic.templates.step2',
      'help.topic.templates.step3'
    ]
  },
  {
    id: 'plans',
    titleKey: 'help.topic.plans.title',
    summaryKey: 'help.topic.plans.summary',
    stepsKeys: ['help.topic.plans.step1', 'help.topic.plans.step2', 'help.topic.plans.step3']
  }
]

export const onboardingTourSteps: OnboardingTourStepItem[] = [
  {
    id: 'tour-workspaces',
    titleKey: 'onboarding.tour.step1.title',
    descriptionKey: 'onboarding.tour.step1.description',
    badgeKey: 'onboarding.tour.step1.badge',
    highlightsKeys: [
      'onboarding.tour.step1.point1',
      'onboarding.tour.step1.point2',
      'onboarding.tour.step1.point3'
    ]
  },
  {
    id: 'tour-kanban-views',
    titleKey: 'onboarding.tour.step2.title',
    descriptionKey: 'onboarding.tour.step2.description',
    badgeKey: 'onboarding.tour.step2.badge',
    highlightsKeys: [
      'onboarding.tour.step2.point1',
      'onboarding.tour.step2.point2',
      'onboarding.tour.step2.point3'
    ]
  },
  {
    id: 'tour-planner-offline',
    titleKey: 'onboarding.tour.step3.title',
    descriptionKey: 'onboarding.tour.step3.description',
    badgeKey: 'onboarding.tour.step3.badge',
    highlightsKeys: [
      'onboarding.tour.step3.point1',
      'onboarding.tour.step3.point2',
      'onboarding.tour.step3.point3'
    ]
  },
  {
    id: 'tour-sample-shortcuts',
    titleKey: 'onboarding.tour.step4.title',
    descriptionKey: 'onboarding.tour.step4.description',
    badgeKey: 'onboarding.tour.step4.badge',
    highlightsKeys: [
      'onboarding.tour.step4.point1',
      'onboarding.tour.step4.point2',
      'onboarding.tour.step4.point3'
    ]
  }
]

export const onboardingStepsList: OnboardingStepItem[] = [
  {
    id: 'step-workspace',
    titleKey: 'onboarding.step1.title',
    descriptionKey: 'onboarding.step1.description',
    actionPath: '/boards',
    actionLabelKey: 'onboarding.step1.action'
  },
  {
    id: 'step-templates',
    titleKey: 'onboarding.step2.title',
    descriptionKey: 'onboarding.step2.description',
    actionPath: '/templates',
    actionLabelKey: 'onboarding.step2.action'
  },
  {
    id: 'step-shortcuts',
    titleKey: 'onboarding.step3.title',
    descriptionKey: 'onboarding.step3.description',
    actionPath: '/',
    actionLabelKey: 'onboarding.step3.action'
  }
]

const darkTextPresetIds = new Set(['solid-cloud', 'grad-slate-mist', 'pat-dots-paper'])

const presetMatchers: BackgroundPresetMatcher[] = [
  { id: 'solid-midnight', tokens: ['solid-midnight', '#0f172a'] },
  { id: 'solid-cobalt', tokens: ['solid-cobalt', '#1d4ed8', '#2563eb'] },
  { id: 'solid-emerald', tokens: ['solid-emerald', '#047857', '#059669'] },
  { id: 'solid-plum', tokens: ['solid-plum', '#6d28d9', '#7c3aed'] },
  { id: 'solid-terracotta', tokens: ['solid-terracotta', '#c2410c', '#ea580c'] },
  { id: 'solid-cloud', tokens: ['solid-cloud', '#f1f5f9', '#f8fafc'] },
  { id: 'pat-grid-blueprint', tokens: ['pat-grid-blueprint', 'rgba(255,255,255,0.16)'] },
  { id: 'pat-waves-minimal', tokens: ['pat-waves-minimal', 'repeating-linear-gradient'] },
  { id: 'pat-dots-paper', tokens: ['pat-dots-paper', 'rgba(15,23,42,0.12)'] },
  { id: 'grad-aurora', tokens: ['grad-aurora', '#064e3b', '#0d9488'] },
  { id: 'grad-nebula', tokens: ['grad-nebula', '#312e81', '#db2777'] },
  { id: 'grad-sunset', tokens: ['grad-sunset', '#9a3412', '#f59e0b'] },
  { id: 'grad-slate-mist', tokens: ['grad-slate-mist', '#e2e8f0', '#dbeafe'] },
  { id: 'grad-ocean', tokens: ['grad-ocean', '#1e3a8a', '#0284c7'] }
]

const buildBackgroundImageUrl = (rawValue: string): string => {
  if (/^https?:\/\//i.test(rawValue)) {
    return rawValue
  }
  const normalizedApiBase = frontendConfig.apiUrl.replace(/\/api\/?$/, '')
  if (rawValue.startsWith('/api/')) {
    return `${normalizedApiBase}${rawValue}`
  }
  return rawValue
}

// Mapea tipo y valor de fondo a clases CSS predefinidas (sin estilos inline)
export const resolveBoardBackground = (
  backgroundType: DbBoardBackgroundType,
  backgroundValue: string
): BoardBackgroundResolution => {
  const normalizedValue = (backgroundValue ?? '').trim().toLowerCase()

  if (backgroundType === 'image' && normalizedValue.length > 0) {
    return {
      className: 'tk-board-bg--image tk-board-bg--light-text',
      textTone: 'light',
      imageUrl: buildBackgroundImageUrl(backgroundValue.trim())
    }
  }

  for (const matcher of presetMatchers) {
    if (matcher.tokens.some(token => normalizedValue.includes(token))) {
      const textTone = darkTextPresetIds.has(matcher.id) ? 'dark' : 'light'
      return {
        className: `tk-board-bg--${matcher.id} tk-board-bg--${textTone}-text`,
        textTone,
        imageUrl: null
      }
    }
  }

  return {
    className: 'tk-board-bg--grad-ocean tk-board-bg--light-text',
    textTone: 'light',
    imageUrl: null
  }
}

export const resolvePresetClassName = (preset: BackgroundPresetItem): string => {
  const textTone = preset.textTone === 'dark' ? 'dark' : 'light'
  return `tk-board-bg--${preset.id} tk-board-bg--${textTone}-text`
}

export const resolveCollectionColorClass = (colorKey?: string | null): string => {
  const normalized = (colorKey ?? 'indigo').trim().toLowerCase()
  const match = collectionColorOptions.find(option => option.key === normalized)
  return match ? match.dotClass : 'tk-collection-dot--indigo'
}

export const sortBoardsStarredFirst = (
  boards: WorkspaceBoardSummary[]
): WorkspaceBoardSummary[] => {
  return [...boards].sort((left, right) => {
    if (left.isStarred !== right.isStarred) {
      return left.isStarred ? -1 : 1
    }
    return left.title.localeCompare(right.title, 'es', { sensitivity: 'base' })
  })
}

export const readRecentBoardsForUser = (userId?: string | null): RecentBoardEntry[] => {
  if (!userId) {
    return []
  }

  const stored = readUiStorage<StoredRecentBoards | RecentBoardEntry[] | null>('recentBoards', null)
  if (!stored || Array.isArray(stored) || stored.userId !== userId) {
    return []
  }

  return Array.isArray(stored.items) ? stored.items : []
}

export const recordRecentBoardVisit = (
  userId: string,
  board: RecentBoardInput
): RecentBoardEntry[] => {
  const existing = readRecentBoardsForUser(userId)
  const nextEntry: RecentBoardEntry = {
    boardId: board.id,
    workspaceId: board.workspaceId,
    title: board.title,
    backgroundType: board.backgroundType,
    backgroundValue: board.backgroundValue,
    visitedAt: new Date().toISOString()
  }

  const nextItems = [nextEntry, ...existing.filter(item => item.boardId !== board.id)].slice(
    0,
    maxRecentBoards
  )

  const payload: StoredRecentBoards = {
    userId,
    items: nextItems
  }
  writeUiStorage('recentBoards', payload)
  return nextItems
}
