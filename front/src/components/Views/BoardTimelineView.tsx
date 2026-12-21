import { memo, useMemo } from 'react'
import { FiCheckCircle, FiClock } from 'react-icons/fi'
import { Badge } from '@/components/General/Badge'
import { EmptyState } from '@/components/General/EmptyState'
import { useAppSelector, useTranslate } from '@/store/hooks'
import type {
  BoardTimelineViewProps,
  TimelineBarGeometry,
  TimelineViewItem
} from '@/types/viewsAndSearch'
import { resolveLabelColorClass } from '@/utils/kanbanPalette'
import { groupTimelineItemsByMonth } from '@/utils/viewsAndSearchHelpers'

const getInitials = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) {
    return '?'
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase()
  }
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

const computeBarGeometry = (
  item: TimelineViewItem,
  minMs: number,
  totalSpanMs: number
): TimelineBarGeometry => {
  const startRaw = item.startDate ?? item.dueDate
  const endRaw = item.dueDate ?? item.startDate
  const startMs = startRaw ? new Date(startRaw).getTime() : minMs
  const endMs = endRaw ? new Date(endRaw).getTime() : startMs
  const safeSpan = Math.max(totalSpanMs, 1)
  const rawX = ((Math.min(startMs, endMs) - minMs) / safeSpan) * 100
  const rawEnd = ((Math.max(startMs, endMs) - minMs) / safeSpan) * 100
  const x = Math.max(0, Math.min(92, rawX))
  const width = Math.max(8, Math.min(100 - x, rawEnd - x || 10))
  return { x, width }
}

export const BoardTimelineView = memo(
  ({ data, filteredCardIds, onOpenCard }: BoardTimelineViewProps) => {
    const { t } = useTranslate()
    const language = useAppSelector(state => state.ui.language)

    const visibleItems = useMemo(
      () =>
        filteredCardIds ? data.items.filter(item => filteredCardIds.has(item.cardId)) : data.items,
      [data.items, filteredCardIds]
    )

    const { groups, unscheduled } = useMemo(
      () => groupTimelineItemsByMonth(visibleItems, language),
      [language, visibleItems]
    )

    const dateFormatter = useMemo(
      () =>
        new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'es-ES', {
          month: 'short',
          day: 'numeric'
        }),
      [language]
    )

    const formatRange = (item: TimelineViewItem): string => {
      if (item.startDate && item.dueDate) {
        return `${dateFormatter.format(new Date(item.startDate))} — ${dateFormatter.format(
          new Date(item.dueDate)
        )}`
      }
      if (item.dueDate) {
        return dateFormatter.format(new Date(item.dueDate))
      }
      if (item.startDate) {
        return dateFormatter.format(new Date(item.startDate))
      }
      return t('views.timeline.noDate')
    }

    if (visibleItems.length === 0) {
      return (
        <div className="tk-view-surface">
          <EmptyState
            icon={<FiClock />}
            title={t('views.timeline.emptyTitle')}
            description={t('views.timeline.emptyDescription')}
          />
        </div>
      )
    }

    return (
      <div className="tk-view-surface tk-timeline-view">
        {groups.map(group => {
          const timestamps = group.items.flatMap(item => {
            const dates: number[] = []
            if (item.startDate) {
              dates.push(new Date(item.startDate).getTime())
            }
            if (item.dueDate) {
              dates.push(new Date(item.dueDate).getTime())
            }
            return dates.filter(ms => !Number.isNaN(ms))
          })
          const minMs = timestamps.length > 0 ? Math.min(...timestamps) : 0
          const maxMs = timestamps.length > 0 ? Math.max(...timestamps) : 1
          const totalSpanMs = Math.max(maxMs - minMs, 24 * 60 * 60 * 1000)

          return (
            <section key={group.key} className="tk-timeline-group">
              <header className="tk-timeline-group__header">
                <h3 className="tk-timeline-group__title">{group.label}</h3>
                <Badge tone="neutral" size="sm">
                  {group.items.length}
                </Badge>
              </header>

              <div className="tk-timeline-group__rows">
                {group.items.map(item => {
                  const bar = computeBarGeometry(item, minMs, totalSpanMs)
                  return (
                    <button
                      key={item.cardId}
                      type="button"
                      className="tk-timeline-row"
                      onClick={() => onOpenCard(item.cardId)}
                    >
                      <div className="tk-timeline-row__meta">
                        <span className="tk-timeline-row__title">{item.title}</span>
                        <div className="tk-timeline-row__badges">
                          <Badge tone="neutral" size="sm">
                            {item.listTitle}
                          </Badge>
                          {item.isDone && (
                            <Badge tone="success" size="sm">
                              <FiCheckCircle aria-hidden="true" />
                              <span>{t('views.statusDone')}</span>
                            </Badge>
                          )}
                          {item.labels.map(label => (
                            <span
                              key={label.id}
                              className={`tk-label-chip ${resolveLabelColorClass(label.colorKey)}`}
                            >
                              {label.name || label.colorKey}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="tk-timeline-row__track">
                        <span className="tk-timeline-row__dates">{formatRange(item)}</span>
                        <svg
                          className="tk-timeline-bar"
                          viewBox="0 0 100 12"
                          preserveAspectRatio="none"
                          aria-hidden="true"
                        >
                          <rect
                            x="0"
                            y="3"
                            width="100"
                            height="6"
                            rx="3"
                            className="tk-timeline-bar__bg"
                          />
                          <rect
                            x={bar.x}
                            y="2"
                            width={bar.width}
                            height="8"
                            rx="4"
                            className={
                              item.isDone
                                ? 'tk-timeline-bar__fill tk-timeline-bar__fill--done'
                                : 'tk-timeline-bar__fill'
                            }
                          />
                        </svg>
                      </div>

                      {item.members.length > 0 && (
                        <div className="tk-timeline-row__members">
                          {item.members.slice(0, 3).map(member => (
                            <span
                              key={member.userId}
                              className="tk-view-avatar"
                              title={member.fullName || member.username}
                            >
                              {getInitials(member.fullName || member.username)}
                            </span>
                          ))}
                        </div>
                      )}
                    </button>
                  )
                })}
              </div>
            </section>
          )
        })}

        {unscheduled.length > 0 && (
          <section className="tk-timeline-group tk-timeline-group--unscheduled">
            <header className="tk-timeline-group__header">
              <h3 className="tk-timeline-group__title">{t('views.timeline.unscheduledTitle')}</h3>
              <Badge tone="neutral" size="sm">
                {unscheduled.length}
              </Badge>
            </header>
            <div className="tk-timeline-unscheduled-list">
              {unscheduled.map(item => (
                <button
                  key={item.cardId}
                  type="button"
                  className="tk-timeline-unscheduled-item"
                  onClick={() => onOpenCard(item.cardId)}
                >
                  <span className="tk-timeline-row__title">{item.title}</span>
                  <Badge tone="neutral" size="sm">
                    {item.listTitle}
                  </Badge>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    )
  }
)
