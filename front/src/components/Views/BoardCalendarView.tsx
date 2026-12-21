import { type DragEvent as ReactDragEvent, memo, useMemo, useRef, useState } from 'react'
import { FiCalendar, FiCheckSquare, FiChevronLeft, FiChevronRight, FiPlus } from 'react-icons/fi'
import { Badge } from '@/components/General/Badge'
import { Btn } from '@/components/General/Btn'
import { Input } from '@/components/General/Input'
import { Modal } from '@/components/General/Modal'
import { useAppSelector, useTranslate } from '@/store/hooks'
import type { BoardCalendarViewProps } from '@/types/viewsAndSearch'
import { resolveLabelColorClass } from '@/utils/kanbanPalette'
import { buildCalendarCells, toNoonIsoFromDateKey } from '@/utils/viewsAndSearchHelpers'

export const BoardCalendarView = memo(
  ({
    data,
    lists,
    canWrite,
    accessMode,
    filteredCardIds,
    currentDate,
    displayMode,
    onChangeDisplayMode,
    onNavigatePeriod,
    onResetToday,
    onOpenCard,
    onCreateCardOnDate,
    onMoveCardDueDate
  }: BoardCalendarViewProps) => {
    const { t } = useTranslate()
    const language = useAppSelector(state => state.ui.language)

    const [dragOverIsoDate, setDragOverIsoDate] = useState<string | null>(null)
    const draggingCardIdRef = useRef<string | null>(null)
    const [creatingIsoDate, setCreatingIsoDate] = useState<string | null>(null)
    const [newCardTitle, setNewCardTitle] = useState('')
    const [newCardListId, setNewCardListId] = useState(lists[0]?.id ?? '')
    const [submittingCreate, setSubmittingCreate] = useState(false)

    const canMutate = canWrite && accessMode !== 'read_only'

    const visibleItems = useMemo(
      () =>
        filteredCardIds ? data.items.filter(item => filteredCardIds.has(item.cardId)) : data.items,
      [data.items, filteredCardIds]
    )

    const cells = useMemo(
      () => buildCalendarCells(currentDate, displayMode, visibleItems),
      [currentDate, displayMode, visibleItems]
    )

    const periodTitle = useMemo(() => {
      const locale = language === 'en' ? 'en-US' : 'es-ES'
      const raw = new Intl.DateTimeFormat(locale, {
        month: 'long',
        year: 'numeric'
      }).format(currentDate)
      return raw.charAt(0).toUpperCase() + raw.slice(1)
    }, [currentDate, language])

    const weekdayHeaders = useMemo(() => {
      const locale = language === 'en' ? 'en-US' : 'es-ES'
      const formatter = new Intl.DateTimeFormat(locale, { weekday: 'short' })
      const monday = new Date(2026, 11, 21)
      return Array.from({ length: 7 }, (_, index) => {
        const day = new Date(monday)
        day.setDate(monday.getDate() + index)
        return formatter.format(day)
      })
    }, [language])

    const handleOpenQuickCreate = (isoDate: string) => {
      if (!canMutate || lists.length === 0) {
        return
      }
      setCreatingIsoDate(isoDate)
      setNewCardTitle('')
      setNewCardListId(lists[0]?.id ?? '')
    }

    const handleSubmitQuickCreate = async () => {
      if (!creatingIsoDate || !newCardTitle.trim() || !newCardListId) {
        return
      }
      setSubmittingCreate(true)
      try {
        await onCreateCardOnDate(
          newCardListId,
          newCardTitle.trim(),
          toNoonIsoFromDateKey(creatingIsoDate)
        )
        setCreatingIsoDate(null)
        setNewCardTitle('')
      } finally {
        setSubmittingCreate(false)
      }
    }

    const handleCardDragStart = (event: ReactDragEvent<HTMLButtonElement>, cardId: string) => {
      if (!canMutate) {
        return
      }
      draggingCardIdRef.current = cardId
      if (event.dataTransfer) {
        event.dataTransfer.setData('text/plain', cardId)
        event.dataTransfer.effectAllowed = 'move'
      }
    }

    const handleCellDrop = async (event: ReactDragEvent<HTMLDivElement>, targetIsoDate: string) => {
      event.preventDefault()
      setDragOverIsoDate(null)
      if (!canMutate) {
        return
      }
      const transferredId = event.dataTransfer?.getData('text/plain') || draggingCardIdRef.current
      draggingCardIdRef.current = null
      if (!transferredId) {
        return
      }
      await onMoveCardDueDate(transferredId, toNoonIsoFromDateKey(targetIsoDate))
    }

    return (
      <div className="tk-view-surface tk-calendar-view">
        <div className="tk-calendar-toolbar">
          <div className="tk-calendar-toolbar__nav">
            <Btn
              variant="secondary"
              size="sm"
              aria-label={t('views.calendar.prevPeriod')}
              onClick={() => onNavigatePeriod(-1)}
            >
              <FiChevronLeft aria-hidden="true" />
            </Btn>
            <Btn variant="secondary" size="sm" onClick={onResetToday}>
              {t('views.calendar.today')}
            </Btn>
            <Btn
              variant="secondary"
              size="sm"
              aria-label={t('views.calendar.nextPeriod')}
              onClick={() => onNavigatePeriod(1)}
            >
              <FiChevronRight aria-hidden="true" />
            </Btn>
            <h3 className="tk-calendar-toolbar__title">{periodTitle}</h3>
          </div>

          <div className="tk-calendar-toolbar__meta">
            <Badge tone="neutral" size="sm">
              <FiCalendar aria-hidden="true" />
              <span>{t('views.calendar.cardsCount', { count: data.cardsCount })}</span>
            </Badge>
            <Badge tone="info" size="sm">
              <FiCheckSquare aria-hidden="true" />
              <span>{t('views.calendar.checklistCount', { count: data.checklistItemsCount })}</span>
            </Badge>

            <div
              className="tk-calendar-toolbar__modes"
              role="group"
              aria-label={t('views.calendar.modeAria')}
            >
              <Btn
                variant={displayMode === 'month' ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => onChangeDisplayMode('month')}
              >
                {t('views.calendar.month')}
              </Btn>
              <Btn
                variant={displayMode === 'week' ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => onChangeDisplayMode('week')}
              >
                {t('views.calendar.week')}
              </Btn>
            </div>
          </div>
        </div>

        <div className="tk-calendar-weekdays" aria-hidden="true">
          {weekdayHeaders.map(dayName => (
            <div key={dayName} className="tk-calendar-weekdays__cell">
              {dayName}
            </div>
          ))}
        </div>

        <div
          className={[
            'tk-calendar-grid',
            displayMode === 'week' ? 'tk-calendar-grid--week' : 'tk-calendar-grid--month'
          ].join(' ')}
        >
          {cells.map(cell => (
            <div
              key={cell.isoDate}
              data-testid={`calendar-day-${cell.isoDate}`}
              className={[
                'tk-calendar-cell',
                !cell.inCurrentMonth ? 'tk-calendar-cell--muted' : '',
                cell.isToday ? 'tk-calendar-cell--today' : '',
                dragOverIsoDate === cell.isoDate ? 'tk-calendar-cell--drag-over' : ''
              ]
                .filter(Boolean)
                .join(' ')}
              onDragOver={event => {
                if (!canMutate) {
                  return
                }
                event.preventDefault()
                setDragOverIsoDate(cell.isoDate)
              }}
              onDragLeave={() => {
                if (dragOverIsoDate === cell.isoDate) {
                  setDragOverIsoDate(null)
                }
              }}
              onDrop={event => void handleCellDrop(event, cell.isoDate)}
            >
              <div className="tk-calendar-cell__header">
                <span className="tk-calendar-cell__day">{cell.dayNumber}</span>
                {canMutate && lists.length > 0 && (
                  <button
                    type="button"
                    className="tk-calendar-cell__add-btn"
                    aria-label={t('views.calendar.addCardOnDate', { date: cell.isoDate })}
                    onClick={() => handleOpenQuickCreate(cell.isoDate)}
                  >
                    <FiPlus aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="tk-calendar-cell__items">
                {cell.items.map(item => (
                  <button
                    key={`${item.itemType}-${item.id}`}
                    type="button"
                    draggable={canMutate && item.itemType === 'card'}
                    onDragStart={event => handleCardDragStart(event, item.cardId)}
                    onDragEnd={() => {
                      draggingCardIdRef.current = null
                      setDragOverIsoDate(null)
                    }}
                    className={[
                      'tk-calendar-item',
                      item.itemType === 'checklist_item' ? 'tk-calendar-item--checklist' : '',
                      item.isDone ? 'tk-calendar-item--done' : ''
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => onOpenCard(item.cardId)}
                  >
                    <span className="tk-calendar-item__title">
                      {item.itemType === 'checklist_item' && (
                        <FiCheckSquare className="tk-calendar-item__icon" aria-hidden="true" />
                      )}
                      <span>{item.title}</span>
                    </span>
                    {item.itemType === 'checklist_item' && item.checklistTitle && (
                      <span className="tk-calendar-item__sub">{item.checklistTitle}</span>
                    )}
                    {item.labels.length > 0 && (
                      <div className="tk-calendar-item__labels">
                        {item.labels.slice(0, 2).map(label => (
                          <span
                            key={label.id}
                            className={`tk-label-chip ${resolveLabelColorClass(label.colorKey)}`}
                          >
                            {label.name || label.colorKey}
                          </span>
                        ))}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        <Modal
          open={Boolean(creatingIsoDate)}
          onClose={() => setCreatingIsoDate(null)}
          title={t('views.calendar.createModalTitle')}
          description={creatingIsoDate ?? undefined}
          closeLabel={t('common.close')}
          size="sm"
        >
          <form
            className="tk-modal-stack"
            onSubmit={event => {
              event.preventDefault()
              void handleSubmitQuickCreate()
            }}
          >
            <Input
              id="calendar-quick-card-title"
              label={t('views.calendar.cardTitleLabel')}
              value={newCardTitle}
              onChange={event => setNewCardTitle(event.target.value)}
              placeholder={t('kanban.card.titlePlaceholder')}
              required
            />

            <label className="tk-view-field">
              <span className="tk-view-field__label">{t('views.table.colList')}</span>
              <select
                className="tk-board-filterbar__select"
                value={newCardListId}
                onChange={event => setNewCardListId(event.target.value)}
              >
                {lists.map(list => (
                  <option key={list.id} value={list.id}>
                    {list.title}
                  </option>
                ))}
              </select>
            </label>

            <div className="tk-view-modal-actions">
              <Btn type="button" variant="secondary" onClick={() => setCreatingIsoDate(null)}>
                {t('common.cancel')}
              </Btn>
              <Btn
                type="submit"
                variant="primary"
                loading={submittingCreate}
                disabled={!newCardTitle.trim() || !newCardListId}
              >
                {t('views.calendar.createSubmit')}
              </Btn>
            </div>
          </form>
        </Modal>
      </div>
    )
  }
)
