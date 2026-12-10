import type {
  BoardViewOption,
  LabelColorKey,
  LabelColorOption,
  PaneStepDirection,
  PaneWidthStep,
  PremiumListColorKey,
  PremiumListColorOption
} from '@/types/kanban'
import type { PlanTier } from '@/types/ui'

export const premiumListColorOptions: PremiumListColorOption[] = [
  {
    key: 'green',
    labelKey: 'kanban.listColor.green',
    swatchClass: 'tk-color-swatch--list-green',
    listClass: 'tk-list--color-green'
  },
  {
    key: 'yellow',
    labelKey: 'kanban.listColor.yellow',
    swatchClass: 'tk-color-swatch--list-yellow',
    listClass: 'tk-list--color-yellow'
  },
  {
    key: 'orange',
    labelKey: 'kanban.listColor.orange',
    swatchClass: 'tk-color-swatch--list-orange',
    listClass: 'tk-list--color-orange'
  },
  {
    key: 'red',
    labelKey: 'kanban.listColor.red',
    swatchClass: 'tk-color-swatch--list-red',
    listClass: 'tk-list--color-red'
  },
  {
    key: 'purple',
    labelKey: 'kanban.listColor.purple',
    swatchClass: 'tk-color-swatch--list-purple',
    listClass: 'tk-list--color-purple'
  },
  {
    key: 'blue',
    labelKey: 'kanban.listColor.blue',
    swatchClass: 'tk-color-swatch--list-blue',
    listClass: 'tk-list--color-blue'
  },
  {
    key: 'turquoise',
    labelKey: 'kanban.listColor.turquoise',
    swatchClass: 'tk-color-swatch--list-turquoise',
    listClass: 'tk-list--color-turquoise'
  },
  {
    key: 'olive',
    labelKey: 'kanban.listColor.olive',
    swatchClass: 'tk-color-swatch--list-olive',
    listClass: 'tk-list--color-olive'
  },
  {
    key: 'pink',
    labelKey: 'kanban.listColor.pink',
    swatchClass: 'tk-color-swatch--list-pink',
    listClass: 'tk-list--color-pink'
  },
  {
    key: 'gray',
    labelKey: 'kanban.listColor.gray',
    swatchClass: 'tk-color-swatch--list-gray',
    listClass: 'tk-list--color-gray'
  }
]

export const labelColorOptions: LabelColorOption[] = [
  {
    key: 'emerald',
    labelKey: 'kanban.labelColor.emerald',
    chipClass: 'tk-label-chip--emerald',
    swatchClass: 'tk-color-swatch--label-emerald'
  },
  {
    key: 'amber',
    labelKey: 'kanban.labelColor.amber',
    chipClass: 'tk-label-chip--amber',
    swatchClass: 'tk-color-swatch--label-amber'
  },
  {
    key: 'orange',
    labelKey: 'kanban.labelColor.orange',
    chipClass: 'tk-label-chip--orange',
    swatchClass: 'tk-color-swatch--label-orange'
  },
  {
    key: 'rose',
    labelKey: 'kanban.labelColor.rose',
    chipClass: 'tk-label-chip--rose',
    swatchClass: 'tk-color-swatch--label-rose'
  },
  {
    key: 'indigo',
    labelKey: 'kanban.labelColor.indigo',
    chipClass: 'tk-label-chip--indigo',
    swatchClass: 'tk-color-swatch--label-indigo'
  },
  {
    key: 'sky',
    labelKey: 'kanban.labelColor.sky',
    chipClass: 'tk-label-chip--sky',
    swatchClass: 'tk-color-swatch--label-sky'
  },
  {
    key: 'violet',
    labelKey: 'kanban.labelColor.violet',
    chipClass: 'tk-label-chip--violet',
    swatchClass: 'tk-color-swatch--label-violet'
  },
  {
    key: 'slate',
    labelKey: 'kanban.labelColor.slate',
    chipClass: 'tk-label-chip--slate',
    swatchClass: 'tk-color-swatch--label-slate'
  }
]

export const boardViewOptions: BoardViewOption[] = [
  { id: 'kanban', labelKey: 'kanban.view.kanban', premium: false },
  { id: 'timeline', labelKey: 'kanban.view.timeline', premium: true },
  { id: 'calendar', labelKey: 'kanban.view.calendar', premium: true },
  { id: 'table', labelKey: 'kanban.view.table', premium: true },
  { id: 'dashboard', labelKey: 'kanban.view.dashboard', premium: true },
  { id: 'map', labelKey: 'kanban.view.map', premium: true }
]

export const paneWidthSteps: PaneWidthStep[] = [20, 24, 28, 32, 36, 40, 44]

const listColorAliasMap: Record<string, PremiumListColorKey> = {
  green: 'green',
  emerald: 'green',
  yellow: 'yellow',
  amber: 'yellow',
  orange: 'orange',
  red: 'red',
  rose: 'red',
  purple: 'purple',
  violet: 'purple',
  indigo: 'purple',
  blue: 'blue',
  turquoise: 'turquoise',
  teal: 'turquoise',
  cyan: 'turquoise',
  olive: 'olive',
  pink: 'pink',
  gray: 'gray',
  slate: 'gray'
}

const labelColorAliasMap: Record<string, LabelColorKey> = {
  emerald: 'emerald',
  green: 'emerald',
  amber: 'amber',
  yellow: 'amber',
  orange: 'orange',
  rose: 'rose',
  red: 'rose',
  indigo: 'indigo',
  sky: 'sky',
  blue: 'sky',
  violet: 'violet',
  purple: 'violet',
  slate: 'slate',
  gray: 'slate'
}

export const resolveListColorClass = (colorKey?: string | null): string => {
  if (!colorKey || colorKey === 'default') {
    return ''
  }
  const normalized = listColorAliasMap[colorKey.trim().toLowerCase()]
  return normalized ? `tk-list--color-${normalized}` : ''
}

export const resolveLabelColorClass = (colorKey?: string | null): string => {
  const normalized = labelColorAliasMap[(colorKey ?? 'indigo').trim().toLowerCase()] ?? 'indigo'
  return `tk-label-chip--${normalized}`
}

export const resolveCardCoverColorClass = (coverValue?: string | null): string => {
  const normalized = labelColorAliasMap[(coverValue ?? 'indigo').trim().toLowerCase()] ?? 'indigo'
  return `tk-card-cover--${normalized}`
}

export const isPlanAtLeast = (currentTier: PlanTier, requiredTier: PlanTier): boolean => {
  const order: Record<PlanTier, number> = {
    free: 0,
    standard: 1,
    premium: 2,
    enterprise: 3
  }
  return order[currentTier] >= order[requiredTier]
}

export const extractHttpUrlFromText = (rawText: string): string | null => {
  const trimmed = rawText.trim()
  if (!/^https?:\/\/[^\s]+$/i.test(trimmed)) {
    return null
  }
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null
  } catch {
    return null
  }
}

export const stepPaneWidth = (current: PaneWidthStep, delta: PaneStepDirection): PaneWidthStep => {
  const currentIndex = paneWidthSteps.indexOf(current)
  const safeIndex = currentIndex === -1 ? 2 : currentIndex
  const nextIndex = Math.min(paneWidthSteps.length - 1, Math.max(0, safeIndex + delta))
  return paneWidthSteps[nextIndex]
}
