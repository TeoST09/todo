import { useSortable } from '@dnd-kit/sortable'
import { memo, useMemo } from 'react'
import {
  FiCheckCircle,
  FiCheckSquare,
  FiClock,
  FiCopy,
  FiExternalLink,
  FiMessageSquare,
  FiPaperclip,
  FiThumbsUp
} from 'react-icons/fi'
import { Badge } from '@/components/General/Badge'
import { useTranslate } from '@/store/hooks'
import type { DragItemData, KanbanCardPreviewProps } from '@/types/kanban'
import type { LanguageCode } from '@/types/ui'
import type { BoardLabelItem } from '@/types/workspace'
import { resolveCardCoverColorClass, resolveLabelColorClass } from '@/utils/kanbanPalette'
import { getUserInitials } from '@/utils/mixins'

const formatShortDueDate = (isoDate: string, language: LanguageCode): string => {
  try {
    return new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short' }).format(
      new Date(isoDate)
    )
  } catch {
    return isoDate.slice(0, 10)
  }
}

const getLinkHost = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

const KanbanCardPreviewInner = ({
  card,
  labelsById,
  showCardCovers,
  canWrite,
  isOverlay = false,
  onSelectCard
}: KanbanCardPreviewProps) => {
  const { language, t } = useTranslate()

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

  const isOverdue = Boolean(
    card.dueDate && !card.isDone && new Date(card.dueDate).getTime() < Date.now()
  )
  const hasChecklist = card.counters.checklistItemsTotal > 0
  const checklistComplete =
    hasChecklist && card.counters.checklistItemsCompleted >= card.counters.checklistItemsTotal

  const hasCover = showCardCovers && card.coverType !== 'none' && Boolean(card.coverValue)

  return (
    <article
      ref={isOverlay ? undefined : setNodeRef}
      className={[
        'tk-card-preview',
        isDragging ? 'tk-card-preview--dragging' : '',
        isOver ? 'tk-card-preview--over' : '',
        card.isDone ? 'tk-card-preview--done' : '',
        card.cardType === 'template' ? 'tk-card-preview--template' : '',
        isOverlay ? 'tk-drag-overlay-card' : ''
      ]
        .filter(Boolean)
        .join(' ')}
      onClick={() => onSelectCard?.(card)}
      aria-label={t('kanban.card.dragAria', { title: card.title })}
      {...(isOverlay || !canWrite ? {} : attributes)}
      {...(isOverlay || !canWrite ? {} : listeners)}
    >
      {hasCover && (
        <div
          className={[
            'tk-card-preview__cover',
            card.coverSize === 'full' ? 'tk-card-preview__cover--full' : '',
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
        {card.isDone && (
          <FiCheckCircle
            className="tk-card-preview__done-icon"
            aria-label={t('kanban.card.doneBadge')}
          />
        )}
        <span className="tk-card-preview__title">{card.title}</span>
      </div>

      {card.cardType === 'link' && card.linkUrl && (
        <span className="tk-card-preview__link-domain">
          <FiExternalLink aria-hidden="true" />
          <span>{getLinkHost(card.linkUrl)}</span>
        </span>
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

      {(card.dueDate ||
        hasChecklist ||
        card.counters.commentsCount > 0 ||
        card.counters.attachmentsCount > 0 ||
        card.counters.votesCount > 0 ||
        card.members.length > 0) && (
        <div className="tk-card-preview__meta">
          <div className="tk-card-preview__badges">
            {card.dueDate && (
              <span
                className={[
                  'tk-card-preview__meta-item',
                  isOverdue ? 'tk-card-preview__meta-item--overdue' : '',
                  card.isDone ? 'tk-card-preview__meta-item--complete' : ''
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <FiClock aria-hidden="true" />
                <span>{formatShortDueDate(card.dueDate, language)}</span>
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
