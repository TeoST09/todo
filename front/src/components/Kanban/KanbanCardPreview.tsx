import { useSortable } from '@dnd-kit/sortable'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import {
  FiAlignLeft,
  FiCheck,
  FiCheckSquare,
  FiClock,
  FiCopy,
  FiEdit2,
  FiExternalLink,
  FiMapPin,
  FiMessageSquare,
  FiPaperclip,
  FiThumbsUp
} from 'react-icons/fi'
import { ConfettiBurst } from '@/components/Cards/ConfettiBurst'
import { Badge } from '@/components/General/Badge'
import { useTranslate } from '@/store/hooks'
import type {
  CustomFieldDefinitionItem,
  CustomFieldValueItem,
  DragItemData,
  FrontCustomFieldChip,
  KanbanCardPreviewProps
} from '@/types/kanban'
import type { LanguageCode } from '@/types/ui'
import type { BoardLabelItem } from '@/types/workspace'
import {
  formatShortCardDate,
  getSafeLinkHost,
  resolveCardDueStatus,
  resolveStickerPositionClasses
} from '@/utils/cardHelpers'
import { resolveCardCoverColorClass, resolveLabelColorClass } from '@/utils/kanbanPalette'
import { sanitizeSafeHref } from '@/utils/markdownRenderer'
import { getUserInitials } from '@/utils/mixins'

const formatFrontCustomFieldValue = (
  field: CustomFieldDefinitionItem,
  val: CustomFieldValueItem,
  language: LanguageCode,
  yesLabel: string,
  noLabel: string
): string | null => {
  if (field.fieldType === 'checkbox') {
    if (val.valueBoolean === null) {
      return null
    }
    return val.valueBoolean ? yesLabel : noLabel
  }
  if (field.fieldType === 'number') {
    return val.valueNumber !== null ? String(val.valueNumber) : null
  }
  if (field.fieldType === 'date') {
    return val.valueDate ? formatShortCardDate(val.valueDate, language) : null
  }
  return val.valueText?.trim() ? val.valueText : null
}

const KanbanCardPreviewInner = ({
  card,
  labelsById,
  customFields = [],
  showCardCovers,
  canWrite,
  isOverlay = false,
  isFocused = false,
  reduceMotion = false,
  onSelectCard,
  onFocusCard,
  onQuickEditCard,
  onToggleCardDone
}: KanbanCardPreviewProps) => {
  const { language, t } = useTranslate()
  const [confettiActive, setConfettiActive] = useState(false)
  const confettiTimerRef = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (confettiTimerRef.current !== null) {
        window.clearTimeout(confettiTimerRef.current)
      }
    },
    []
  )

  const dragData: DragItemData = useMemo(
    () => ({
      type: 'card',
      listId: card.listId,
      cardId: card.id
    }),
    [card.id, card.listId]
  )

  const { attributes, listeners, setNodeRef, isDragging, isOver } = useSortable({
    id: card.id,
    data: dragData,
    disabled: !canWrite || isOverlay
  })

  const cardLabels = useMemo(() => {
    if (card.labelIds.length === 0) {
      return []
    }
    return card.labelIds
      .map(id => labelsById[id])
      .filter((item): item is BoardLabelItem => Boolean(item))
  }, [card.labelIds, labelsById])

  const frontCustomFieldChips = useMemo(() => {
    if (customFields.length === 0 || card.customFieldValues.length === 0) {
      return []
    }
    const valueMap = new Map(card.customFieldValues.map(val => [val.fieldId, val]))
    const chips: FrontCustomFieldChip[] = []
    for (const def of customFields) {
      if (!def.showOnFront) {
        continue
      }
      const val = valueMap.get(def.id)
      if (!val) {
        continue
      }
      const formatted = formatFrontCustomFieldValue(
        def,
        val,
        language,
        t('common.yes'),
        t('common.no')
      )
      if (formatted) {
        chips.push({ id: def.id, label: def.name, value: formatted })
      }
    }
    return chips
  }, [card.customFieldValues, customFields, language, t])

  const dueStatus = resolveCardDueStatus(card.dueDate, card.isDone)
  const hasChecklist = card.counters.checklistItemsTotal > 0
  const checklistComplete =
    hasChecklist && card.counters.checklistItemsCompleted >= card.counters.checklistItemsTotal
  const hasDescription = Boolean(card.description && card.description.trim().length > 0)
  const hasCover = showCardCovers && card.coverType !== 'none' && Boolean(card.coverValue)
  const isFullCover = hasCover && card.coverSize === 'full'
  const safeLinkHref =
    card.cardType === 'link' && card.linkUrl ? sanitizeSafeHref(card.linkUrl) : null

  const handleToggleDoneClick = () => {
    if (!canWrite || !onToggleCardDone) {
      return
    }
    if (!card.isDone && !reduceMotion) {
      if (confettiTimerRef.current !== null) {
        window.clearTimeout(confettiTimerRef.current)
      }
      setConfettiActive(true)
      confettiTimerRef.current = window.setTimeout(() => {
        setConfettiActive(false)
        confettiTimerRef.current = null
      }, 900)
    }
    onToggleCardDone(card)
  }

  if (card.isSeparator) {
    return (
      <article
        ref={isOverlay ? undefined : setNodeRef}
        className={[
          'tk-card-preview',
          'tk-card-preview--separator',
          isFocused ? 'tk-card-preview--focused' : '',
          isDragging ? 'tk-card-preview--dragging' : '',
          isOver ? 'tk-card-preview--over' : '',
          isOverlay ? 'tk-drag-overlay-card' : ''
        ]
          .filter(Boolean)
          .join(' ')}
        onMouseEnter={() => onFocusCard?.(card.id)}
        onFocus={() => onFocusCard?.(card.id)}
        onClick={() => onSelectCard?.(card)}
        aria-label={t('kanban.card.dragAria', { title: card.title })}
        {...(isOverlay || !canWrite ? {} : attributes)}
        {...(isOverlay || !canWrite ? {} : listeners)}
      >
        <span className="tk-card-preview__separator-line" aria-hidden="true" />
        <span className="tk-card-preview__separator-title">{card.title}</span>
        <span className="tk-card-preview__separator-line" aria-hidden="true" />
      </article>
    )
  }

  const hasFooterMeta =
    Boolean(card.dueDate) ||
    hasDescription ||
    Boolean(card.locationName) ||
    hasChecklist ||
    card.counters.commentsCount > 0 ||
    card.counters.attachmentsCount > 0 ||
    card.counters.votesCount > 0 ||
    frontCustomFieldChips.length > 0 ||
    card.members.length > 0

  return (
    <article
      ref={isOverlay ? undefined : setNodeRef}
      className={[
        'tk-card-preview',
        isDragging ? 'tk-card-preview--dragging' : '',
        isOver ? 'tk-card-preview--over' : '',
        card.isDone ? 'tk-card-preview--done' : '',
        card.cardType === 'template' ? 'tk-card-preview--template' : '',
        isFocused ? 'tk-card-preview--focused' : '',
        isFullCover ? 'tk-card-preview--full-cover' : '',
        isFullCover && card.coverType === 'color'
          ? resolveCardCoverColorClass(card.coverValue)
          : '',
        isOverlay ? 'tk-drag-overlay-card' : ''
      ]
        .filter(Boolean)
        .join(' ')}
      onMouseEnter={() => onFocusCard?.(card.id)}
      onFocus={() => onFocusCard?.(card.id)}
      onClick={() => onSelectCard?.(card)}
      aria-label={t('kanban.card.dragAria', { title: card.title })}
      {...(isOverlay || !canWrite ? {} : attributes)}
      {...(isOverlay || !canWrite ? {} : listeners)}
    >
      {hasCover && !isFullCover && (
        <div
          className={[
            'tk-card-preview__cover',
            card.coverType === 'color' ? resolveCardCoverColorClass(card.coverValue) : ''
          ]
            .filter(Boolean)
            .join(' ')}
        >
          {card.coverType === 'attachment' && card.coverValue && (
            <img src={card.coverValue} alt="" className="tk-card-preview__cover-img" />
          )}
        </div>
      )}

      {isFullCover && card.coverType === 'attachment' && card.coverValue && (
        <img src={card.coverValue} alt="" className="tk-card-preview__full-cover-img" />
      )}

      {card.stickers.length > 0 && (
        <div className="tk-card-preview__stickers" aria-hidden="true">
          {card.stickers.map(sticker => (
            <img
              key={sticker.id}
              src={sticker.assetUrl}
              alt={sticker.name}
              className={`tk-card-sticker tk-card-sticker--preview ${resolveStickerPositionClasses(sticker)}`}
            />
          ))}
        </div>
      )}

      {canWrite && !isOverlay && onQuickEditCard && (
        <button
          type="button"
          className="tk-card-preview__quick-edit-btn"
          aria-label={t('card.quickEdit.triggerAria', { title: card.title })}
          title={t('card.quickEdit.title')}
          onPointerDown={event => event.stopPropagation()}
          onClick={event => {
            event.stopPropagation()
            onQuickEditCard(card)
          }}
        >
          <FiEdit2 aria-hidden="true" />
        </button>
      )}

      {cardLabels.length > 0 && (
        <div className="tk-card-preview__labels">
          {cardLabels.map(label => (
            <span
              key={label.id}
              className={`tk-label-chip ${resolveLabelColorClass(label.colorKey)}`}
            >
              {label.name || t(`kanban.labelColor.${label.colorKey}`)}
            </span>
          ))}
        </div>
      )}

      <div className="tk-card-preview__title-row">
        <span
          className="tk-card-done-wrap"
          onPointerDown={event => event.stopPropagation()}
          onClick={event => event.stopPropagation()}
        >
          <button
            type="button"
            className={[
              'tk-card-done-btn',
              'tk-card-done-btn--sm',
              card.isDone ? 'tk-card-done-btn--checked' : ''
            ]
              .filter(Boolean)
              .join(' ')}
            aria-pressed={card.isDone}
            aria-label={card.isDone ? t('card.done.unmarkAria') : t('card.done.markAria')}
            disabled={!canWrite || isOverlay}
            onClick={handleToggleDoneClick}
          >
            {card.isDone && <FiCheck aria-hidden="true" />}
          </button>
          <ConfettiBurst active={confettiActive} reduceMotion={reduceMotion} />
        </span>

        <span className="tk-card-preview__title">{card.title}</span>
      </div>

      {safeLinkHref && (
        <a
          href={safeLinkHref}
          target="_blank"
          rel="noopener noreferrer"
          className="tk-card-preview__link-domain"
          onPointerDown={event => event.stopPropagation()}
          onClick={event => event.stopPropagation()}
        >
          <FiExternalLink aria-hidden="true" />
          <span>{getSafeLinkHost(safeLinkHref)}</span>
        </a>
      )}

      {(card.cardType === 'template' || card.isMirror) && (
        <div className="tk-card-preview__labels">
          {card.cardType === 'template' && (
            <Badge tone="brand" size="sm">
              <FiCopy aria-hidden="true" />
              <span>{t('kanban.card.templateBadge')}</span>
            </Badge>
          )}
          {card.isMirror && (
            <Badge tone="info" size="sm">
              <span>{t('kanban.card.mirrorBadge')}</span>
            </Badge>
          )}
        </div>
      )}

      {frontCustomFieldChips.length > 0 && (
        <div className="tk-card-preview__custom-fields">
          {frontCustomFieldChips.map(chip => (
            <span key={chip.id} className="tk-card-preview__cf-chip">
              <strong>{chip.label}:</strong> {chip.value}
            </span>
          ))}
        </div>
      )}

      {hasFooterMeta && (
        <div className="tk-card-preview__meta">
          <div className="tk-card-preview__badges">
            {card.dueDate && (
              <span
                className={[
                  'tk-card-preview__meta-item',
                  dueStatus === 'overdue' ? 'tk-card-preview__meta-item--overdue' : '',
                  dueStatus === 'soon' ? 'tk-card-preview__meta-item--soon' : '',
                  dueStatus === 'completed' ? 'tk-card-preview__meta-item--complete' : ''
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <FiClock aria-hidden="true" />
                <span>{formatShortCardDate(card.dueDate, language)}</span>
              </span>
            )}

            {hasDescription && (
              <span
                className="tk-card-preview__meta-item"
                title={t('card.description.title')}
                aria-label={t('card.description.title')}
              >
                <FiAlignLeft aria-hidden="true" />
              </span>
            )}

            {card.locationName && (
              <span className="tk-card-preview__meta-item" title={card.locationName}>
                <FiMapPin aria-hidden="true" />
                <span>{card.locationName}</span>
              </span>
            )}

            {hasChecklist && (
              <span
                className={[
                  'tk-card-preview__meta-item',
                  checklistComplete ? 'tk-card-preview__meta-item--complete' : ''
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <FiCheckSquare aria-hidden="true" />
                <span>
                  {card.counters.checklistItemsCompleted}/{card.counters.checklistItemsTotal}
                </span>
              </span>
            )}

            {card.counters.commentsCount > 0 && (
              <span className="tk-card-preview__meta-item">
                <FiMessageSquare aria-hidden="true" />
                <span>{card.counters.commentsCount}</span>
              </span>
            )}

            {card.counters.attachmentsCount > 0 && (
              <span className="tk-card-preview__meta-item">
                <FiPaperclip aria-hidden="true" />
                <span>{card.counters.attachmentsCount}</span>
              </span>
            )}

            {card.counters.votesCount > 0 && (
              <span className="tk-card-preview__meta-item">
                <FiThumbsUp aria-hidden="true" />
                <span>{card.counters.votesCount}</span>
              </span>
            )}
          </div>

          {card.members.length > 0 && (
            <div className="tk-card-preview__members">
              {card.members.slice(0, 3).map(member => (
                <span
                  key={member.userId}
                  className="tk-card-preview__avatar"
                  title={member.fullName}
                >
                  {getUserInitials(member.fullName)}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </article>
  )
}

export const KanbanCardPreview = memo(KanbanCardPreviewInner)
