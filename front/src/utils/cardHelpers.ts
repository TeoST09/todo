import type {
  CardDueStatus,
  CommentReactionOption,
  DueReminderOption,
  LocationCityPreset,
  StickerPositionPreset
} from '@/types/cardDetail'
import type { CardStickerItem } from '@/types/kanban'
import type { LanguageCode, PlanTier } from '@/types/ui'

export const dueReminderOptions: DueReminderOption[] = [
  { minutes: null, labelKey: 'card.dates.reminderNone' },
  { minutes: 0, labelKey: 'card.dates.reminderAtDue' },
  { minutes: 5, labelKey: 'card.dates.reminder5m' },
  { minutes: 15, labelKey: 'card.dates.reminder15m' },
  { minutes: 60, labelKey: 'card.dates.reminder1h' },
  { minutes: 120, labelKey: 'card.dates.reminder2h' },
  { minutes: 1440, labelKey: 'card.dates.reminder1d' },
  { minutes: 2880, labelKey: 'card.dates.reminder2d' }
]

export const locationCityPresets: LocationCityPreset[] = [
  { id: 'bogota', name: 'Bogotá, Colombia', lat: 4.711, lng: -74.0721 },
  { id: 'medellin', name: 'Medellín, Colombia', lat: 6.2442, lng: -75.5812 },
  { id: 'cdmx', name: 'Ciudad de México, México', lat: 19.4326, lng: -99.1332 },
  { id: 'madrid', name: 'Madrid, España', lat: 40.4168, lng: -3.7038 },
  { id: 'buenos-aires', name: 'Buenos Aires, Argentina', lat: -34.6037, lng: -58.3816 },
  { id: 'santiago', name: 'Santiago, Chile', lat: -33.4489, lng: -70.6693 }
]

export const stickerPositionPresets: StickerPositionPreset[] = [
  { id: 'top-right', labelKey: 'card.stickers.posTopRight', posX: 84, posY: 16, rotation: 8 },
  { id: 'top-left', labelKey: 'card.stickers.posTopLeft', posX: 16, posY: 16, rotation: -8 },
  {
    id: 'bottom-right',
    labelKey: 'card.stickers.posBottomRight',
    posX: 84,
    posY: 82,
    rotation: -6
  },
  { id: 'bottom-left', labelKey: 'card.stickers.posBottomLeft', posX: 16, posY: 82, rotation: 6 },
  { id: 'center', labelKey: 'card.stickers.posCenter', posX: 50, posY: 50, rotation: 0 }
]

// Datos de reacciones permitidas exclusivamente dentro de comentarios de usuarios
export const allowedCommentReactions: CommentReactionOption[] = [
  { emoji: '👍', labelKey: 'card.reaction.thumbsUp' },
  { emoji: '❤️', labelKey: 'card.reaction.heart' },
  { emoji: '🎉', labelKey: 'card.reaction.celebrate' },
  { emoji: '👀', labelKey: 'card.reaction.eyes' },
  { emoji: '🚀', labelKey: 'card.reaction.rocket' }
]

export const resolveCardDueStatus = (
  dueDate: string | null,
  isDone: boolean,
  nowMs = Date.now()
): CardDueStatus => {
  if (!dueDate) {
    return 'none'
  }
  if (isDone) {
    return 'completed'
  }
  const dueMs = new Date(dueDate).getTime()
  if (Number.isNaN(dueMs)) {
    return 'upcoming'
  }
  if (dueMs < nowMs) {
    return 'overdue'
  }
  const twentyFourHoursMs = 24 * 60 * 60 * 1000
  if (dueMs - nowMs <= twentyFourHoursMs) {
    return 'soon'
  }
  return 'upcoming'
}

export const resolveStickerPositionClasses = (sticker: CardStickerItem): string => {
  const horiz = sticker.posX < 34 ? 'left' : sticker.posX > 66 ? 'right' : 'center'
  const vert = sticker.posY < 34 ? 'top' : sticker.posY > 66 ? 'bottom' : 'middle'
  const rot = sticker.rotation < -5 ? 'neg' : sticker.rotation > 5 ? 'pos' : 'zero'
  return `tk-card-sticker--${vert}-${horiz} tk-card-sticker--rot-${rot}`
}

export const resolveAttachmentLimitMb = (planTier: PlanTier): number => {
  return planTier === 'free' ? 10 : 250
}

export const formatFileSize = (sizeBytes: number): string => {
  if (sizeBytes < 1024) {
    return `${sizeBytes} B`
  }
  if (sizeBytes < 1024 * 1024) {
    return `${(sizeBytes / 1024).toFixed(1)} KB`
  }
  return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`
}

export const formatShortCardDate = (isoDate: string, language: LanguageCode): string => {
  try {
    return new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short' }).format(
      new Date(isoDate)
    )
  } catch {
    return isoDate.slice(0, 10)
  }
}

export const toDateInputValue = (isoDate: string | null): string => {
  if (!isoDate) {
    return ''
  }
  const parsed = new Date(isoDate)
  if (Number.isNaN(parsed.getTime())) {
    return ''
  }
  return parsed.toISOString().slice(0, 10)
}

export const toIsoFromDateInput = (dateValue: string): string | null => {
  const trimmed = dateValue.trim()
  if (!trimmed) {
    return null
  }
  const parsed = new Date(`${trimmed}T17:00:00.000Z`)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}

export const isSystemReducedMotionPreferred = (): boolean => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export const getSafeLinkHost = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
