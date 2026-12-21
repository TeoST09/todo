import { useDroppable } from '@dnd-kit/core'
import {
  type DragEvent,
  type FormEvent,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useState
} from 'react'
import {
  FiCalendar,
  FiCheck,
  FiChevronLeft,
  FiChevronRight,
  FiClock,
  FiEdit2,
  FiFilter,
  FiLink2,
  FiPlus,
  FiTrash2,
  FiX
} from 'react-icons/fi'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'react-toastify'
import { Badge } from '@/components/General/Badge'
import { Btn } from '@/components/General/Btn'
import { Loader } from '@/components/General/Loader'
import { PlanBadge } from '@/components/General/PlanBadge'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import { updateCardDetail } from '@/store/slices/cardDetailSlice'
import {
  createPlannerBlock,
  deletePlannerBlock,
  fetchPlannerOverview,
  linkPlannerBlockItem,
  unlinkPlannerBlockItem,
  updatePlannerBlock,
  updatePlannerDueCardDoneLocal
} from '@/store/slices/inboxPlannerSlice'
import type {
  PlannerBoardFilterMode,
  PlannerBoardFiltersMap,
  PlannerBoardOption,
  PlannerDragPayload,
  PlannerDueCardItem,
  PlannerFocusBlockItem,
  PlannerPaneProps,
  PlannerRangeSummary,
  PlannerSlotCardOption,
  PlannerSlotDropZoneProps,
  PlannerViewMode
} from '@/types/inboxPlannerAutomation'

const plannerHours = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]

const formatDateIso = (date: Date): string => date.toISOString().slice(0, 10)

const addUtcDays = (dayIso: string, days: number): string => {
  const base = new Date(`${dayIso}T00:00:00.000Z`)
  base.setUTCDate(base.getUTCDate() + days)
  return formatDateIso(base)
}

const getMondayIso = (dayIso: string): string => {
  const date = new Date(`${dayIso}T00:00:00.000Z`)
  const day = date.getUTCDay()
  const diff = day === 0 ? -6 : 1 - day
  date.setUTCDate(date.getUTCDate() + diff)
  return formatDateIso(date)
}

const buildRangeForMode = (anchorIso: string, mode: PlannerViewMode): PlannerRangeSummary => {
  if (mode === 'day') {
    return {
      from: `${anchorIso}T00:00:00.000Z`,
      to: `${addUtcDays(anchorIso, 1)}T00:00:00.000Z`
    }
  }
  const monday = getMondayIso(anchorIso)
  return {
    from: `${monday}T00:00:00.000Z`,
    to: `${addUtcDays(monday, 7)}T00:00:00.000Z`
  }
}

const padHour = (hour: number): string => String(hour).padStart(2, '0')

const buildSlotIsoRange = (dayIso: string, startHour: number, endHour: number) => {
  const safeEndHour = Math.max(startHour + 1, Math.min(23, endHour))
  return {
    startAt: `${dayIso}T${padHour(startHour)}:00:00.000Z`,
    endAt: `${dayIso}T${padHour(safeEndHour)}:00:00.000Z`
  }
}

const parseBoardFiltersParam = (raw: string | null): PlannerBoardFiltersMap => {
  if (!raw) {
    return {}
  }
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {}
    }
    const clean: PlannerBoardFiltersMap = {}
    for (const [key, value] of Object.entries(parsed)) {
      if (value === 'all' || value === 'assigned' || value === 'none') {
        clean[key] = value
      }
    }
    return clean
  } catch {
    return {}
  }
}

const PlannerSlotDropZone = memo(
  ({
    dayIso,
    hour,
    isReadOnly,
    hasStagedItem,
    onScheduleSlotClick,
    onDropExternalItem
  }: PlannerSlotDropZoneProps) => {
    const { t } = useTranslate()
    const [dragOver, setDragOver] = useState(false)

    const { setNodeRef, isOver } = useDroppable({
      id: `planner-slot-${dayIso}-${hour}`,
      data: {
        type: 'planner-slot',
        dayIso,
        hour
      },
      disabled: isReadOnly
    })

    const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
      if (isReadOnly) {
        return
      }
      if (event.dataTransfer.types.includes('application/x-todokanban-planner')) {
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
        setDragOver(true)
      }
    }

    const handleDrop = (event: DragEvent<HTMLDivElement>) => {
      setDragOver(false)
      if (isReadOnly) {
        return
      }
      const raw = event.dataTransfer.getData('application/x-todokanban-planner')
      if (!raw) {
        return
      }
      event.preventDefault()
      try {
        const parsed = JSON.parse(raw) as PlannerDragPayload
        if (parsed && (parsed.kind === 'card' || parsed.kind === 'inbox') && parsed.id) {
          onDropExternalItem(parsed, dayIso, hour)
        }
      } catch {
        // Ignore malformed drop payload
      }
    }

    return (
      <div
        ref={setNodeRef}
        className={['tk-planner-slot', isOver || dragOver ? 'tk-planner-slot--over' : '']
          .filter(Boolean)
          .join(' ')}
        onDragOver={handleDragOver}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
      >
        <span className="tk-planner-slot__time">{`${padHour(hour)}:00`}</span>
        {!isReadOnly && (
          <button
            type="button"
            className="tk-planner-slot__action"
            aria-label={t('planner.scheduleAtHourAria', { hour: `${padHour(hour)}:00` })}
            onClick={() => onScheduleSlotClick(dayIso, hour)}
          >
            <FiPlus aria-hidden="true" />
            <span>{hasStagedItem ? t('planner.placeHere') : t('planner.scheduleHere')}</span>
          </button>
        )}
      </div>
    )
  }
)

export const PlannerPane = memo(
  ({
    paneWidthClass,
    activeBoardId,
    activeBoardTitle,
    activeBoardLists,
    workspaces,
    canWriteActiveBoard,
    stagedScheduleItem = null,
    onClearStagedScheduleItem,
    onClose,
    onRequestUpgrade,
    onCardUpdated
  }: PlannerPaneProps) => {
    const dispatch = useAppDispatch()
    const [searchParams, setSearchParams] = useSearchParams()
    const { t } = useTranslate()

    const overview = useAppSelector(state => state.inboxPlanner.plannerOverview)
    const loading = useAppSelector(state => state.inboxPlanner.plannerLoading)
    const submitting = useAppSelector(state => state.inboxPlanner.plannerSubmitting)
    const error = useAppSelector(state => state.inboxPlanner.plannerError)
    const inboxItems = useAppSelector(state => state.inboxPlanner.inboxItems)

    const todayIso = useMemo(() => formatDateIso(new Date()), [])
    const [viewMode, setViewMode] = useState<PlannerViewMode>('day')
    const [anchorDate, setAnchorDate] = useState(todayIso)
    const [selectedDayIso, setSelectedDayIso] = useState(todayIso)
    const [filtersOpen, setFiltersOpen] = useState(false)
    const [boardFilters, setBoardFilters] = useState<PlannerBoardFiltersMap>(() =>
      parseBoardFiltersParam(searchParams.get('plannerFilters'))
    )

    const [creatingBlock, setCreatingBlock] = useState(false)
    const [newBlockTitle, setNewBlockTitle] = useState('')
    const [newBlockDate, setNewBlockDate] = useState(todayIso)
    const [newBlockStartHour, setNewBlockStartHour] = useState(9)
    const [newBlockEndHour, setNewBlockEndHour] = useState(10)
    const [newBlockNotes, setNewBlockNotes] = useState('')
    const [newBlockTargetCardId, setNewBlockTargetCardId] = useState('')
    const [newBlockTargetInboxId, setNewBlockTargetInboxId] = useState('')

    const [editingBlockId, setEditingBlockId] = useState<string | null>(null)
    const [editBlockTitle, setEditBlockTitle] = useState('')
    const [editBlockStartTime, setEditBlockStartTime] = useState('09:00')
    const [editBlockEndTime, setEditBlockEndTime] = useState('10:00')
    const [editBlockNotes, setEditBlockNotes] = useState('')

    const [linkingBlockId, setLinkingBlockId] = useState<string | null>(null)
    const [linkChoiceValue, setLinkChoiceValue] = useState('')

    const range = useMemo(() => buildRangeForMode(anchorDate, viewMode), [anchorDate, viewMode])

    useEffect(() => {
      const request = dispatch(
        fetchPlannerOverview({
          from: range.from,
          to: range.to,
          boardFilters
        })
      )
      return () => {
        request.abort()
      }
    }, [boardFilters, dispatch, range.from, range.to])

    useEffect(() => {
      setSelectedDayIso(anchorDate)
    }, [anchorDate])

    const isReadOnly = Boolean(overview?.isReadOnly)

    const accessibleBoards = useMemo<PlannerBoardOption[]>(() => {
      const mapped: PlannerBoardOption[] = workspaces.flatMap(workspace =>
        workspace.boards
          .filter(board => !board.isClosed)
          .map(board => ({
            id: board.id,
            title: board.title,
            workspaceName: workspace.name
          }))
      )

      if (activeBoardId && !mapped.some(board => board.id === activeBoardId)) {
        mapped.unshift({
          id: activeBoardId,
          title: activeBoardTitle ?? t('kanban.pane.boardTitle'),
          workspaceName: ''
        })
      }

      return mapped
    }, [activeBoardId, activeBoardTitle, t, workspaces])

    const availableCardOptions = useMemo<PlannerSlotCardOption[]>(() => {
      const seen = new Set<string>()
      const result: PlannerSlotCardOption[] = []

      for (const list of activeBoardLists) {
        if (list.isArchived) {
          continue
        }
        for (const card of list.cards) {
          if (!card.isArchived && !seen.has(card.id)) {
            seen.add(card.id)
            result.push({
              id: card.id,
              title: card.title,
              boardTitle: activeBoardTitle ?? list.title
            })
          }
        }
      }

      for (const dueCard of overview?.dueCards ?? []) {
        if (!seen.has(dueCard.id)) {
          seen.add(dueCard.id)
          result.push({
            id: dueCard.id,
            title: dueCard.title,
            boardTitle: dueCard.boardTitle
          })
        }
      }

      return result
    }, [activeBoardLists, activeBoardTitle, overview?.dueCards])

    const weekDays = useMemo<string[]>(() => {
      if (viewMode === 'day') {
        return [anchorDate]
      }
      const monday = getMondayIso(anchorDate)
      return Array.from({ length: 7 }, (_, index) => addUtcDays(monday, index))
    }, [anchorDate, viewMode])

    const focusBlocks = useMemo(() => overview?.focusBlocks ?? [], [overview?.focusBlocks])
    const dueCards = useMemo(() => overview?.dueCards ?? [], [overview?.dueCards])

    const blocksForSelectedDay = useMemo(
      () => focusBlocks.filter(block => block.startAt.slice(0, 10) === selectedDayIso),
      [focusBlocks, selectedDayIso]
    )

    const handleBoardFilterChange = (boardId: string, mode: PlannerBoardFilterMode) => {
      const nextFilters: PlannerBoardFiltersMap = { ...boardFilters }
      if (mode === 'all') {
        delete nextFilters[boardId]
      } else {
        nextFilters[boardId] = mode
      }
      setBoardFilters(nextFilters)

      const nextParams = new URLSearchParams(searchParams)
      if (Object.keys(nextFilters).length === 0) {
        nextParams.delete('plannerFilters')
      } else {
        nextParams.set('plannerFilters', JSON.stringify(nextFilters))
      }
      setSearchParams(nextParams, { replace: true })
    }

    const handleNavigateRange = (direction: -1 | 1) => {
      const delta = viewMode === 'week' ? direction * 7 : direction
      setAnchorDate(prev => addUtcDays(prev, delta))
    }

    const handleScheduleExternalIntoSlot = useCallback(
      async (payload: PlannerDragPayload, dayIso: string, hour: number) => {
        if (isReadOnly) {
          return
        }
        const { startAt, endAt } = buildSlotIsoRange(dayIso, hour, hour + 1)
        const result = await dispatch(
          createPlannerBlock({
            title: payload.title,
            startAt,
            endAt,
            cardIds: payload.kind === 'card' ? [payload.id] : undefined,
            inboxItemIds: payload.kind === 'inbox' ? [payload.id] : undefined
          })
        )
        if (createPlannerBlock.fulfilled.match(result)) {
          toast.success(t('planner.toast.blockCreated'))
        } else {
          toast.error(result.payload?.message ?? t('errors.generic'))
        }
      },
      [dispatch, isReadOnly, t]
    )

    const handleSlotButtonClick = useCallback(
      (dayIso: string, hour: number) => {
        if (isReadOnly) {
          return
        }
        if (stagedScheduleItem) {
          void handleScheduleExternalIntoSlot(stagedScheduleItem, dayIso, hour).then(() => {
            onClearStagedScheduleItem?.()
          })
          return
        }
        setNewBlockDate(dayIso)
        setNewBlockStartHour(hour)
        setNewBlockEndHour(Math.min(23, hour + 1))
        setCreatingBlock(true)
      },
      [handleScheduleExternalIntoSlot, isReadOnly, onClearStagedScheduleItem, stagedScheduleItem]
    )

    const handleCreateBlockSubmit = async (event: FormEvent) => {
      event.preventDefault()
      if (isReadOnly) {
        return
      }
      const fallbackTitle = newBlockTargetCardId
        ? (availableCardOptions.find(card => card.id === newBlockTargetCardId)?.title ?? '')
        : newBlockTargetInboxId
          ? (inboxItems.find(item => item.id === newBlockTargetInboxId)?.title ?? '')
          : ''
      const resolvedTitle = newBlockTitle.trim() || fallbackTitle.trim()
      if (!resolvedTitle) {
        return
      }

      const { startAt, endAt } = buildSlotIsoRange(newBlockDate, newBlockStartHour, newBlockEndHour)
      const result = await dispatch(
        createPlannerBlock({
          title: resolvedTitle,
          startAt,
          endAt,
          notes: newBlockNotes.trim() ? newBlockNotes.trim() : null,
          cardIds: newBlockTargetCardId ? [newBlockTargetCardId] : undefined,
          inboxItemIds: newBlockTargetInboxId ? [newBlockTargetInboxId] : undefined
        })
      )

      if (createPlannerBlock.fulfilled.match(result)) {
        setCreatingBlock(false)
        setNewBlockTitle('')
        setNewBlockNotes('')
        setNewBlockTargetCardId('')
        setNewBlockTargetInboxId('')
        toast.success(t('planner.toast.blockCreated'))
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
    }

    const startEditingBlock = (block: PlannerFocusBlockItem) => {
      setEditingBlockId(block.id)
      setEditBlockTitle(block.title)
      setEditBlockStartTime(block.startAt.slice(11, 16))
      setEditBlockEndTime(block.endAt.slice(11, 16))
      setEditBlockNotes(block.notes ?? '')
    }

    const handleSaveBlockEdit = async (block: PlannerFocusBlockItem) => {
      const trimmed = editBlockTitle.trim()
      if (!trimmed) {
        return
      }
      const dayIso = block.startAt.slice(0, 10)
      const startAt = `${dayIso}T${editBlockStartTime}:00.000Z`
      const endAt = `${dayIso}T${editBlockEndTime}:00.000Z`
      const result = await dispatch(
        updatePlannerBlock({
          blockId: block.id,
          input: {
            title: trimmed,
            startAt,
            endAt,
            notes: editBlockNotes.trim() ? editBlockNotes.trim() : null
          }
        })
      )
      if (updatePlannerBlock.fulfilled.match(result)) {
        setEditingBlockId(null)
        toast.success(t('planner.toast.blockUpdated'))
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
    }

    const handleDeleteBlock = async (blockId: string) => {
      const result = await dispatch(deletePlannerBlock(blockId))
      if (deletePlannerBlock.fulfilled.match(result)) {
        if (editingBlockId === blockId) {
          setEditingBlockId(null)
        }
        toast.success(t('planner.toast.blockDeleted'))
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
    }

    const handleLinkToBlock = async (blockId: string) => {
      if (!linkChoiceValue) {
        return
      }
      const [kind, id] = linkChoiceValue.split(':')
      if (!id) {
        return
      }
      const result = await dispatch(
        linkPlannerBlockItem({
          blockId,
          input: kind === 'inbox' ? { inboxItemId: id } : { cardId: id }
        })
      )
      if (linkPlannerBlockItem.fulfilled.match(result)) {
        setLinkingBlockId(null)
        setLinkChoiceValue('')
        toast.success(t('planner.toast.itemLinked'))
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
    }

    const handleUnlinkFromBlock = async (blockId: string, linkId: string) => {
      const result = await dispatch(
        unlinkPlannerBlockItem({
          blockId,
          input: { linkId }
        })
      )
      if (unlinkPlannerBlockItem.fulfilled.match(result)) {
        toast.success(t('planner.toast.itemUnlinked'))
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
    }

    const handleToggleDueCardDone = async (card: PlannerDueCardItem) => {
      if (!canWriteActiveBoard && card.boardId === activeBoardId) {
        return
      }
      const nextDone = !card.isDone
      const result = await dispatch(
        updateCardDetail({
          cardId: card.id,
          isDone: nextDone
        })
      )
      if (updateCardDetail.fulfilled.match(result)) {
        dispatch(updatePlannerDueCardDoneLocal({ cardId: card.id, isDone: nextDone }))
        onCardUpdated?.(card.id, card.boardId)
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
    }

    return (
      <section
        className={['tk-dock-pane', paneWidthClass].join(' ')}
        aria-label={t('kanban.pane.plannerTitle')}
      >
        <div className="tk-dock-pane__header">
          <span className="tk-dock-pane__title">
            <FiCalendar aria-hidden="true" />
            <span>{t('kanban.pane.plannerTitle')}</span>
          </span>
          <div className="tk-planner-header-actions">
            <button
              type="button"
              className="tk-list__icon-btn"
              aria-label={t('planner.filtersButton')}
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen(prev => !prev)}
            >
              <FiFilter aria-hidden="true" />
            </button>
            <button
              type="button"
              className="tk-list__icon-btn"
              aria-label={t('common.close')}
              onClick={onClose}
            >
              <FiX aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="tk-dock-pane__body">
          <p className="tk-dock-pane__hint">{t('kanban.pane.plannerHint')}</p>

          {isReadOnly && (
            <div className="tk-planner-readonly-banner" role="status">
              <PlanBadge
                tier="standard"
                showUpgradeHint
                onUpgradeClick={() => onRequestUpgrade(t('kanban.pane.plannerTitle'), 'standard')}
              />
              <p className="tk-planner-readonly-banner__text">{t('planner.readOnlyBanner')}</p>
            </div>
          )}

          {stagedScheduleItem && !isReadOnly && (
            <div className="tk-planner-staged-banner" role="status">
              <span>{t('planner.stagedBanner', { title: stagedScheduleItem.title })}</span>
              <button
                type="button"
                className="tk-list__icon-btn"
                aria-label={t('common.cancel')}
                onClick={onClearStagedScheduleItem}
              >
                <FiX aria-hidden="true" />
              </button>
            </div>
          )}

          <div className="tk-planner-toolbar">
            <div
              className="tk-planner-toolbar__modes"
              role="tablist"
              aria-label={t('planner.viewModeAria')}
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'day'}
                className={[
                  'tk-planner-mode-btn',
                  viewMode === 'day' ? 'tk-planner-mode-btn--active' : ''
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => setViewMode('day')}
              >
                {t('planner.modeDay')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'week'}
                className={[
                  'tk-planner-mode-btn',
                  viewMode === 'week' ? 'tk-planner-mode-btn--active' : ''
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => setViewMode('week')}
              >
                {t('planner.modeWeek')}
              </button>
            </div>

            <div className="tk-planner-toolbar__nav">
              <button
                type="button"
                className="tk-list__icon-btn"
                aria-label={t('planner.prevPeriodAria')}
                onClick={() => handleNavigateRange(-1)}
              >
                <FiChevronLeft aria-hidden="true" />
              </button>
              <button
                type="button"
                className="tk-planner-mode-btn"
                onClick={() => setAnchorDate(todayIso)}
              >
                {t('planner.today')}
              </button>
              <button
                type="button"
                className="tk-list__icon-btn"
                aria-label={t('planner.nextPeriodAria')}
                onClick={() => handleNavigateRange(1)}
              >
                <FiChevronRight aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="tk-planner-range-label">
            <span>
              {viewMode === 'day'
                ? anchorDate
                : `${weekDays[0]} — ${weekDays[weekDays.length - 1]}`}
            </span>
            {!isReadOnly && (
              <Btn
                variant="secondary"
                size="sm"
                leftIcon={<FiPlus />}
                onClick={() => {
                  setNewBlockDate(selectedDayIso)
                  setCreatingBlock(prev => !prev)
                }}
              >
                {t('planner.newBlockBtn')}
              </Btn>
            )}
          </div>

          {filtersOpen && (
            <div className="tk-planner-filters">
              <strong className="tk-list-menu__field-label">
                {t('planner.boardFiltersTitle')}
              </strong>
              {accessibleBoards.map(board => (
                <div key={board.id} className="tk-planner-filters__row">
                  <span className="tk-planner-filters__board">{board.title}</span>
                  <select
                    className="tk-list-menu__select"
                    aria-label={t('planner.boardFilterSelectAria', { board: board.title })}
                    value={boardFilters[board.id] ?? 'all'}
                    onChange={event =>
                      handleBoardFilterChange(
                        board.id,
                        event.target.value as PlannerBoardFilterMode
                      )
                    }
                  >
                    <option value="all">{t('planner.filterAll')}</option>
                    <option value="assigned">{t('planner.filterAssigned')}</option>
                    <option value="none">{t('planner.filterNone')}</option>
                  </select>
                </div>
              ))}
            </div>
          )}

          {creatingBlock && !isReadOnly && (
            <form
              className="tk-planner-create-form"
              onSubmit={event => void handleCreateBlockSubmit(event)}
            >
              <input
                type="text"
                className="tk-dock-pane__input"
                aria-label={t('planner.blockTitleLabel')}
                placeholder={t('planner.blockTitlePlaceholder')}
                maxLength={180}
                value={newBlockTitle}
                onChange={event => setNewBlockTitle(event.target.value)}
              />
              <div className="tk-planner-create-form__row">
                <input
                  type="date"
                  className="tk-dock-pane__input"
                  aria-label={t('planner.blockDateLabel')}
                  value={newBlockDate}
                  onChange={event => setNewBlockDate(event.target.value)}
                />
                <select
                  className="tk-list-menu__select"
                  aria-label={t('planner.blockStartLabel')}
                  value={newBlockStartHour}
                  onChange={event => {
                    const nextStart = Number(event.target.value)
                    setNewBlockStartHour(nextStart)
                    if (newBlockEndHour <= nextStart) {
                      setNewBlockEndHour(Math.min(23, nextStart + 1))
                    }
                  }}
                >
                  {plannerHours.map(hour => (
                    <option key={hour} value={hour}>
                      {`${padHour(hour)}:00`}
                    </option>
                  ))}
                </select>
                <select
                  className="tk-list-menu__select"
                  aria-label={t('planner.blockEndLabel')}
                  value={newBlockEndHour}
                  onChange={event => setNewBlockEndHour(Number(event.target.value))}
                >
                  {plannerHours
                    .map(hour => hour + 1)
                    .filter(hour => hour > newBlockStartHour)
                    .map(hour => (
                      <option key={hour} value={hour}>
                        {`${padHour(hour)}:00`}
                      </option>
                    ))}
                </select>
              </div>

              {availableCardOptions.length > 0 && (
                <select
                  className="tk-list-menu__select"
                  aria-label={t('planner.linkCardOptionalLabel')}
                  value={newBlockTargetCardId}
                  onChange={event => {
                    setNewBlockTargetCardId(event.target.value)
                    if (event.target.value) {
                      setNewBlockTargetInboxId('')
                    }
                  }}
                >
                  <option value="">{t('planner.noCardOption')}</option>
                  {availableCardOptions.map(card => (
                    <option key={card.id} value={card.id}>
                      {card.title}
                    </option>
                  ))}
                </select>
              )}

              {inboxItems.length > 0 && (
                <select
                  className="tk-list-menu__select"
                  aria-label={t('planner.linkInboxOptionalLabel')}
                  value={newBlockTargetInboxId}
                  onChange={event => {
                    setNewBlockTargetInboxId(event.target.value)
                    if (event.target.value) {
                      setNewBlockTargetCardId('')
                    }
                  }}
                >
                  <option value="">{t('planner.noInboxOption')}</option>
                  {inboxItems.map(item => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </select>
              )}

              <textarea
                className="tk-inbox-form__textarea"
                rows={2}
                placeholder={t('planner.blockNotesPlaceholder')}
                aria-label={t('planner.blockNotesLabel')}
                value={newBlockNotes}
                onChange={event => setNewBlockNotes(event.target.value)}
              />

              <div className="tk-inbox-item__editor-actions">
                <Btn type="submit" variant="primary" size="sm" loading={submitting}>
                  {t('planner.createBlockSubmit')}
                </Btn>
                <Btn variant="ghost" size="sm" onClick={() => setCreatingBlock(false)}>
                  {t('common.cancel')}
                </Btn>
              </div>
            </form>
          )}

          {viewMode === 'week' && (
            <div
              className="tk-planner-week-strip"
              role="tablist"
              aria-label={t('planner.weekDaysAria')}
            >
              {weekDays.map(dayIso => {
                const dayBlockCount = focusBlocks.filter(
                  block => block.startAt.slice(0, 10) === dayIso
                ).length
                return (
                  <button
                    key={dayIso}
                    type="button"
                    role="tab"
                    aria-selected={selectedDayIso === dayIso}
                    className={[
                      'tk-planner-week-day',
                      selectedDayIso === dayIso ? 'tk-planner-week-day--active' : ''
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => setSelectedDayIso(dayIso)}
                  >
                    <span>{dayIso.slice(5)}</span>
                    <Badge tone="neutral" size="sm">
                      {dayBlockCount}
                    </Badge>
                  </button>
                )
              })}
            </div>
          )}

          {error && (
            <p className="tk-inbox-error" role="alert">
              {error}
            </p>
          )}

          {loading && !overview ? (
            <Loader size="sm" label={t('common.loading')} />
          ) : (
            <>
              <div className="tk-planner-section">
                <strong className="tk-list-menu__field-label">
                  {t('planner.focusBlocksHeading')}
                </strong>
                {blocksForSelectedDay.length === 0 ? (
                  <span className="tk-board-drawer__meta-text">{t('planner.noBlocksForDay')}</span>
                ) : (
                  <ul className="tk-dock-pane__items">
                    {blocksForSelectedDay.map(block => {
                      const isEditing = editingBlockId === block.id
                      const isLinking = linkingBlockId === block.id

                      return (
                        <li key={block.id} className="tk-planner-block">
                          {isEditing ? (
                            <div className="tk-inbox-item__editor">
                              <input
                                type="text"
                                className="tk-dock-pane__input"
                                aria-label={t('planner.blockTitleLabel')}
                                value={editBlockTitle}
                                onChange={event => setEditBlockTitle(event.target.value)}
                              />
                              <div className="tk-planner-create-form__row">
                                <input
                                  type="time"
                                  className="tk-dock-pane__input"
                                  aria-label={t('planner.blockStartLabel')}
                                  value={editBlockStartTime}
                                  onChange={event => setEditBlockStartTime(event.target.value)}
                                />
                                <input
                                  type="time"
                                  className="tk-dock-pane__input"
                                  aria-label={t('planner.blockEndLabel')}
                                  value={editBlockEndTime}
                                  onChange={event => setEditBlockEndTime(event.target.value)}
                                />
                              </div>
                              <textarea
                                className="tk-inbox-form__textarea"
                                rows={2}
                                aria-label={t('planner.blockNotesLabel')}
                                value={editBlockNotes}
                                onChange={event => setEditBlockNotes(event.target.value)}
                              />
                              <div className="tk-inbox-item__editor-actions">
                                <Btn
                                  variant="primary"
                                  size="sm"
                                  loading={submitting}
                                  onClick={() => void handleSaveBlockEdit(block)}
                                >
                                  {t('common.save')}
                                </Btn>
                                <Btn
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setEditingBlockId(null)}
                                >
                                  {t('common.cancel')}
                                </Btn>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="tk-planner-block__header">
                                <div className="tk-planner-block__heading">
                                  <span className="tk-planner-block__time">
                                    <FiClock aria-hidden="true" />
                                    <span>
                                      {`${block.startAt.slice(11, 16)} - ${block.endAt.slice(11, 16)}`}
                                    </span>
                                  </span>
                                  <strong className="tk-planner-block__title">{block.title}</strong>
                                </div>

                                {!isReadOnly && (
                                  <div className="tk-inbox-item__actions">
                                    <button
                                      type="button"
                                      className="tk-list__icon-btn"
                                      aria-label={t('planner.linkItemAria', { title: block.title })}
                                      onClick={() =>
                                        setLinkingBlockId(prev =>
                                          prev === block.id ? null : block.id
                                        )
                                      }
                                    >
                                      <FiLink2 aria-hidden="true" />
                                    </button>
                                    <button
                                      type="button"
                                      className="tk-list__icon-btn"
                                      aria-label={t('planner.editBlockAria', {
                                        title: block.title
                                      })}
                                      onClick={() => startEditingBlock(block)}
                                    >
                                      <FiEdit2 aria-hidden="true" />
                                    </button>
                                    <button
                                      type="button"
                                      className="tk-list__icon-btn"
                                      aria-label={t('common.delete')}
                                      onClick={() => void handleDeleteBlock(block.id)}
                                    >
                                      <FiTrash2 aria-hidden="true" />
                                    </button>
                                  </div>
                                )}
                              </div>

                              {block.notes && (
                                <p className="tk-planner-block__notes">{block.notes}</p>
                              )}

                              {block.links.length > 0 && (
                                <ul className="tk-planner-block__links">
                                  {block.links.map(link => (
                                    <li key={link.id} className="tk-planner-block__link-chip">
                                      <Badge
                                        tone={link.kind === 'card' ? 'brand' : 'info'}
                                        size="sm"
                                      >
                                        {link.kind === 'card'
                                          ? t('planner.kindCard')
                                          : t('planner.kindInbox')}
                                      </Badge>
                                      <span className="tk-planner-block__link-title">
                                        {link.title}
                                      </span>
                                      {!isReadOnly && (
                                        <button
                                          type="button"
                                          className="tk-list__icon-btn"
                                          aria-label={t('planner.unlinkItemAria', {
                                            title: link.title
                                          })}
                                          onClick={() =>
                                            void handleUnlinkFromBlock(block.id, link.id)
                                          }
                                        >
                                          <FiX aria-hidden="true" />
                                        </button>
                                      )}
                                    </li>
                                  ))}
                                </ul>
                              )}

                              {isLinking && !isReadOnly && (
                                <div className="tk-planner-block__linker">
                                  <select
                                    className="tk-list-menu__select"
                                    aria-label={t('planner.selectLinkItemLabel')}
                                    value={linkChoiceValue}
                                    onChange={event => setLinkChoiceValue(event.target.value)}
                                  >
                                    <option value="">{t('planner.selectLinkPlaceholder')}</option>
                                    {availableCardOptions.map(card => (
                                      <option key={`card:${card.id}`} value={`card:${card.id}`}>
                                        {`${t('planner.kindCard')}: ${card.title}`}
                                      </option>
                                    ))}
                                    {inboxItems.map(item => (
                                      <option key={`inbox:${item.id}`} value={`inbox:${item.id}`}>
                                        {`${t('planner.kindInbox')}: ${item.title}`}
                                      </option>
                                    ))}
                                  </select>
                                  <Btn
                                    variant="primary"
                                    size="sm"
                                    disabled={!linkChoiceValue}
                                    loading={submitting}
                                    onClick={() => void handleLinkToBlock(block.id)}
                                  >
                                    {t('planner.linkConfirmBtn')}
                                  </Btn>
                                </div>
                              )}
                            </>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>

              <div className="tk-planner-section">
                <strong className="tk-list-menu__field-label">
                  {t('planner.scheduleGridHeading')}
                </strong>
                <div className="tk-planner-slots">
                  {plannerHours.map(hour => (
                    <PlannerSlotDropZone
                      key={`${selectedDayIso}-${hour}`}
                      dayIso={selectedDayIso}
                      hour={hour}
                      isReadOnly={isReadOnly}
                      hasStagedItem={Boolean(stagedScheduleItem)}
                      onScheduleSlotClick={handleSlotButtonClick}
                      onDropExternalItem={handleScheduleExternalIntoSlot}
                    />
                  ))}
                </div>
              </div>

              <div className="tk-planner-section">
                <strong className="tk-list-menu__field-label">
                  {t('planner.dueCardsHeading')}
                </strong>
                {dueCards.length === 0 ? (
                  <span className="tk-board-drawer__meta-text">
                    {t('kanban.pane.plannerNoDue')}
                  </span>
                ) : (
                  <ul className="tk-dock-pane__items">
                    {dueCards.map(card => {
                      const dragPayload: PlannerDragPayload = {
                        kind: 'card',
                        id: card.id,
                        title: card.title,
                        boardId: card.boardId
                      }

                      return (
                        <li
                          key={card.id}
                          className={[
                            'tk-planner-due-card',
                            card.isDone ? 'tk-planner-due-card--done' : ''
                          ]
                            .filter(Boolean)
                            .join(' ')}
                          draggable={!isReadOnly}
                          onDragStart={event => {
                            event.dataTransfer.setData(
                              'application/x-todokanban-planner',
                              JSON.stringify(dragPayload)
                            )
                            event.dataTransfer.effectAllowed = 'copyMove'
                          }}
                        >
                          <button
                            type="button"
                            className={[
                              'tk-inbox-item__check',
                              card.isDone ? 'tk-inbox-item__check--active' : ''
                            ]
                              .filter(Boolean)
                              .join(' ')}
                            aria-pressed={card.isDone}
                            aria-label={t('planner.toggleDueCardAria', { title: card.title })}
                            onClick={() => void handleToggleDueCardDone(card)}
                          >
                            <FiCheck aria-hidden="true" />
                          </button>

                          <div className="tk-planner-due-card__body">
                            <span className="tk-inbox-item__title">{card.title}</span>
                            <span className="tk-planner-due-card__meta">
                              {`${card.boardTitle} · ${card.listTitle}`}
                            </span>
                          </div>

                          <Badge tone={card.isDone ? 'success' : 'neutral'} size="sm">
                            {card.dueDate.slice(0, 10)}
                          </Badge>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>
      </section>
    )
  }
)
