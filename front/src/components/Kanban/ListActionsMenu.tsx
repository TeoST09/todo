import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  FiArchive,
  FiArrowLeft,
  FiArrowRight,
  FiChevronRight,
  FiCopy,
  FiDroplet,
  FiEye,
  FiMoreHorizontal,
  FiMove,
  FiPlus,
  FiSliders,
  FiX,
  FiZap
} from 'react-icons/fi'
import { toast } from 'react-toastify'
import { Btn } from '@/components/General/Btn'
import { PlanBadge } from '@/components/General/PlanBadge'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import {
  archiveAllListCards,
  archiveKanbanList,
  copyKanbanList,
  fetchKanbanBoard,
  moveAllListCards,
  moveKanbanList,
  sortKanbanListCards,
  toggleKanbanListWatch,
  updateKanbanList
} from '@/store/slices/kanbanSlice'
import type {
  BoardOptionSummary,
  ListActionsMenuProps,
  ListActionsPopoverProps,
  ListActionsSubpanel,
  ListOptionSummary,
  ListSortBy,
  PremiumListColorKey,
  SortDirection
} from '@/types/kanban'
import { computeOrderedPosition } from '@/utils/kanbanOrdering'
import { isPlanAtLeast, premiumListColorOptions } from '@/utils/kanbanPalette'

const ListActionsPopover = ({
  list,
  workspaces,
  customFields,
  workspacePlanTier,
  isPinned,
  canWrite,
  onClose,
  onAddCard,
  onTogglePin,
  onOpenAutomation,
  onRequestUpgrade,
  onArchivedWithUndo
}: ListActionsPopoverProps) => {
  const dispatch = useAppDispatch()
  const { t } = useTranslate()

  const boardLists = useAppSelector(state => state.kanban.lists)
  const activeBoard = useAppSelector(state => state.kanban.board)
  const activeWorkspace = useAppSelector(state => state.kanban.workspace)

  const boardListOptions: ListOptionSummary[] = useMemo(
    () =>
      boardLists.map(item => ({
        id: item.id,
        title: item.title,
        position: item.position
      })),
    [boardLists]
  )

  const otherLists: ListOptionSummary[] = useMemo(
    () => boardListOptions.filter(item => item.id !== list.id),
    [boardListOptions, list.id]
  )

  const currentListPosition = useMemo(() => {
    const idx = boardListOptions.findIndex(item => item.id === list.id)
    return idx === -1 ? 1 : idx + 1
  }, [boardListOptions, list.id])

  const [subpanel, setSubpanel] = useState<ListActionsSubpanel>('root')
  const [copyTitle, setCopyTitle] = useState(list.title)
  const [targetBoardId, setTargetBoardId] = useState(list.boardId)
  const [targetPosition, setTargetPosition] = useState(currentListPosition)
  const [targetListId, setTargetListId] = useState(otherLists[0]?.id ?? '')
  const [wipValue, setWipValue] = useState(list.wipLimit ? String(list.wipLimit) : '')
  const [submitting, setSubmitting] = useState(false)

  const hasPremiumColors = isPlanAtLeast(workspacePlanTier, 'premium')

  const availableBoards: BoardOptionSummary[] = useMemo(() => {
    const mapped = workspaces.flatMap(workspace =>
      workspace.boards
        .filter(board => !board.isClosed)
        .map(board => ({
          id: board.id,
          title: board.title,
          workspaceName: workspace.name
        }))
    )

    if (activeBoard && !mapped.some(board => board.id === activeBoard.id)) {
      mapped.unshift({
        id: activeBoard.id,
        title: activeBoard.title,
        workspaceName: activeWorkspace?.name ?? ''
      })
    }

    return mapped
  }, [activeBoard, activeWorkspace?.name, workspaces])

  const sortableCustomFields = useMemo(
    () => customFields.filter(field => field.fieldType === 'number' || field.fieldType === 'date'),
    [customFields]
  )

  const positionSlotsCount =
    targetBoardId === list.boardId ? Math.max(1, boardListOptions.length) : 1
  const positionSlots = useMemo(
    () => Array.from({ length: positionSlotsCount }, (_, idx) => idx + 1),
    [positionSlotsCount]
  )

  const handleCopyList = async () => {
    setSubmitting(true)
    const result = await dispatch(
      copyKanbanList({
        listId: list.id,
        title: copyTitle.trim() || list.title,
        targetBoardId
      })
    )
    setSubmitting(false)
    if (copyKanbanList.fulfilled.match(result)) {
      toast.success(t('kanban.toast.listCopied'))
      if (targetBoardId === list.boardId) {
        void dispatch(fetchKanbanBoard({ boardId: list.boardId, background: true }))
      }
      onClose()
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleMoveList = async () => {
    setSubmitting(true)
    const nextPosition =
      targetBoardId === list.boardId
        ? computeOrderedPosition(otherLists, targetPosition - 1)
        : targetPosition * 500
    const result = await dispatch(
      moveKanbanList({
        listId: list.id,
        targetBoardId,
        position: nextPosition
      })
    )
    setSubmitting(false)
    if (moveKanbanList.fulfilled.match(result)) {
      toast.success(t('kanban.toast.listMoved'))
      onClose()
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleSaveWip = async (nextWip: number | null) => {
    setSubmitting(true)
    const result = await dispatch(
      updateKanbanList({
        listId: list.id,
        wipLimit: nextWip
      })
    )
    setSubmitting(false)
    if (updateKanbanList.fulfilled.match(result)) {
      toast.success(t('kanban.toast.listUpdated'))
      onClose()
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleSelectColor = async (colorKey: PremiumListColorKey | null) => {
    if (colorKey !== null && !hasPremiumColors) {
      onRequestUpgrade(t('kanban.listMenu.changeColor'), 'premium')
      onClose()
      return
    }
    setSubmitting(true)
    const result = await dispatch(
      updateKanbanList({
        listId: list.id,
        colorKey
      })
    )
    setSubmitting(false)
    if (updateKanbanList.fulfilled.match(result)) {
      toast.success(t('kanban.toast.listUpdated'))
      onClose()
    } else if (result.payload?.code === 'PLAN_UPGRADE_REQUIRED') {
      onRequestUpgrade(t('kanban.listMenu.changeColor'), result.payload.requiredPlan ?? 'premium')
      onClose()
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleSort = async (
    sortBy: ListSortBy,
    direction: SortDirection,
    customFieldId?: string
  ) => {
    setSubmitting(true)
    const result = await dispatch(
      sortKanbanListCards({
        listId: list.id,
        sortBy,
        direction,
        customFieldId
      })
    )
    setSubmitting(false)
    if (sortKanbanListCards.fulfilled.match(result)) {
      toast.success(t('kanban.toast.listSorted'))
      onClose()
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleMoveAllCards = async () => {
    if (!targetListId) {
      return
    }
    setSubmitting(true)
    const result = await dispatch(
      moveAllListCards({
        sourceListId: list.id,
        targetListId
      })
    )
    setSubmitting(false)
    if (moveAllListCards.fulfilled.match(result)) {
      toast.success(t('kanban.toast.cardsMoved'))
      onClose()
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleArchiveAllCards = async () => {
    setSubmitting(true)
    const result = await dispatch(archiveAllListCards(list.id))
    setSubmitting(false)
    if (archiveAllListCards.fulfilled.match(result)) {
      toast.success(t('kanban.toast.cardsArchived'))
      onClose()
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleArchiveList = async () => {
    setSubmitting(true)
    const result = await dispatch(archiveKanbanList(list.id))
    setSubmitting(false)
    if (archiveKanbanList.fulfilled.match(result)) {
      onClose()
      onArchivedWithUndo(result.payload.activityId, t('kanban.undo.listArchived'))
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleToggleWatch = async () => {
    const result = await dispatch(
      toggleKanbanListWatch({ listId: list.id, isWatching: list.isWatching })
    )
    if (toggleKanbanListWatch.fulfilled.match(result)) {
      onClose()
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const titleBySubpanel: Record<ListActionsSubpanel, string> = {
    root: t('kanban.listMenu.title'),
    copy: t('kanban.listMenu.copyList'),
    move: t('kanban.listMenu.moveList'),
    wip: t('kanban.listMenu.wipLimit'),
    color: t('kanban.listMenu.changeColor'),
    sort: t('kanban.listMenu.sortBy'),
    automation: t('kanban.listMenu.automation'),
    moveAll: t('kanban.listMenu.moveAllCards')
  }

  return (
    <div className="tk-list-menu__popover" role="menu">
      <div className="tk-list-menu__head">
        {subpanel !== 'root' ? (
          <button
            type="button"
            className="tk-list__icon-btn"
            aria-label={t('kanban.listMenu.back')}
            onClick={() => setSubpanel('root')}
          >
            <FiArrowLeft aria-hidden="true" />
          </button>
        ) : (
          <span aria-hidden="true" />
        )}
        <span className="tk-list-menu__title">{titleBySubpanel[subpanel]}</span>
        <button
          type="button"
          className="tk-list__icon-btn"
          aria-label={t('common.close')}
          onClick={onClose}
        >
          <FiX aria-hidden="true" />
        </button>
      </div>

      {subpanel === 'root' && (
        <div className="tk-list-menu__list">
          {canWrite && (
            <button
              type="button"
              role="menuitem"
              className="tk-list-menu__item"
              onClick={() => {
                onClose()
                onAddCard()
              }}
            >
              <span className="tk-list-menu__item-label">
                <FiPlus aria-hidden="true" />
                <span>{t('kanban.listMenu.addCard')}</span>
              </span>
            </button>
          )}

          {canWrite && (
            <button
              type="button"
              role="menuitem"
              className="tk-list-menu__item"
              onClick={() => setSubpanel('copy')}
            >
              <span className="tk-list-menu__item-label">
                <FiCopy aria-hidden="true" />
                <span>{t('kanban.listMenu.copyList')}</span>
              </span>
              <FiChevronRight aria-hidden="true" />
            </button>
          )}

          {canWrite && (
            <button
              type="button"
              role="menuitem"
              className="tk-list-menu__item"
              onClick={() => {
                setTargetBoardId(list.boardId)
                setTargetPosition(currentListPosition)
                setSubpanel('move')
              }}
            >
              <span className="tk-list-menu__item-label">
                <FiMove aria-hidden="true" />
                <span>{t('kanban.listMenu.moveList')}</span>
              </span>
              <FiChevronRight aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            className="tk-list-menu__item"
            onClick={() => {
              onTogglePin()
              onClose()
            }}
          >
            <span className="tk-list-menu__item-label">
              <FiArrowRight aria-hidden="true" />
              <span>
                {isPinned ? t('kanban.listMenu.unpinList') : t('kanban.listMenu.pinList')}
              </span>
            </span>
          </button>

          {canWrite && (
            <button
              type="button"
              role="menuitem"
              className="tk-list-menu__item"
              onClick={() => setSubpanel('wip')}
            >
              <span className="tk-list-menu__item-label">
                <FiSliders aria-hidden="true" />
                <span>{t('kanban.listMenu.wipLimit')}</span>
              </span>
              <FiChevronRight aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            className="tk-list-menu__item"
            onClick={() => void handleToggleWatch()}
          >
            <span className="tk-list-menu__item-label">
              <FiEye aria-hidden="true" />
              <span>
                {list.isWatching ? t('kanban.listMenu.unwatch') : t('kanban.listMenu.watch')}
              </span>
            </span>
          </button>

          {canWrite && (
            <button
              type="button"
              role="menuitem"
              className="tk-list-menu__item"
              onClick={() => setSubpanel('color')}
            >
              <span className="tk-list-menu__item-label">
                <FiDroplet aria-hidden="true" />
                <span>{t('kanban.listMenu.changeColor')}</span>
              </span>
              {!hasPremiumColors ? (
                <PlanBadge tier="premium" />
              ) : (
                <FiChevronRight aria-hidden="true" />
              )}
            </button>
          )}

          {canWrite && (
            <button
              type="button"
              role="menuitem"
              className="tk-list-menu__item"
              onClick={() => setSubpanel('automation')}
            >
              <span className="tk-list-menu__item-label">
                <FiZap aria-hidden="true" />
                <span>{t('kanban.listMenu.automation')}</span>
              </span>
              <FiChevronRight aria-hidden="true" />
            </button>
          )}

          {canWrite && (
            <>
              <div className="tk-list-menu__divider" />
              <button
                type="button"
                role="menuitem"
                className="tk-list-menu__item"
                onClick={() => setSubpanel('sort')}
              >
                <span>{t('kanban.listMenu.sortBy')}</span>
                <FiChevronRight aria-hidden="true" />
              </button>

              <button
                type="button"
                role="menuitem"
                className="tk-list-menu__item"
                onClick={() => setSubpanel('moveAll')}
              >
                <span>{t('kanban.listMenu.moveAllCards')}</span>
                <FiChevronRight aria-hidden="true" />
              </button>

              <button
                type="button"
                role="menuitem"
                className="tk-list-menu__item"
                disabled={submitting || list.cards.length === 0}
                onClick={() => void handleArchiveAllCards()}
              >
                <span>{t('kanban.listMenu.archiveAllCards')}</span>
              </button>

              <div className="tk-list-menu__divider" />

              <button
                type="button"
                role="menuitem"
                className="tk-list-menu__item tk-list-menu__item--danger"
                disabled={submitting}
                onClick={() => void handleArchiveList()}
              >
                <span className="tk-list-menu__item-label">
                  <FiArchive aria-hidden="true" />
                  <span>{t('kanban.listMenu.archiveList')}</span>
                </span>
              </button>
            </>
          )}
        </div>
      )}

      {subpanel === 'copy' && (
        <div className="tk-list-menu__panel">
          <label className="tk-list-menu__field-label" htmlFor={`copy-title-${list.id}`}>
            {t('kanban.listMenu.copyTitleLabel')}
          </label>
          <input
            id={`copy-title-${list.id}`}
            type="text"
            className="tk-list-menu__input"
            value={copyTitle}
            onChange={event => setCopyTitle(event.target.value)}
          />
          {availableBoards.length > 0 && (
            <>
              <label className="tk-list-menu__field-label" htmlFor={`copy-board-${list.id}`}>
                {t('kanban.listMenu.targetBoardLabel')}
              </label>
              <select
                id={`copy-board-${list.id}`}
                className="tk-list-menu__select"
                value={targetBoardId}
                onChange={event => setTargetBoardId(event.target.value)}
              >
                {availableBoards.map(board => (
                  <option key={board.id} value={board.id}>
                    {board.workspaceName ? `${board.title} (${board.workspaceName})` : board.title}
                  </option>
                ))}
              </select>
            </>
          )}
          <Btn
            variant="primary"
            size="sm"
            loading={submitting}
            onClick={() => void handleCopyList()}
          >
            {t('kanban.listMenu.copyList')}
          </Btn>
        </div>
      )}

      {subpanel === 'move' && (
        <div className="tk-list-menu__panel">
          <label className="tk-list-menu__field-label" htmlFor={`move-board-${list.id}`}>
            {t('kanban.listMenu.targetBoardLabel')}
          </label>
          <select
            id={`move-board-${list.id}`}
            className="tk-list-menu__select"
            value={targetBoardId}
            onChange={event => {
              const nextBoardId = event.target.value
              setTargetBoardId(nextBoardId)
              setTargetPosition(nextBoardId === list.boardId ? currentListPosition : 1)
            }}
          >
            {availableBoards.map(board => (
              <option key={board.id} value={board.id}>
                {board.workspaceName ? `${board.title} (${board.workspaceName})` : board.title}
              </option>
            ))}
          </select>

          <label className="tk-list-menu__field-label" htmlFor={`move-position-${list.id}`}>
            {t('kanban.listMenu.positionLabel')}
          </label>
          <select
            id={`move-position-${list.id}`}
            className="tk-list-menu__select"
            value={targetPosition}
            onChange={event => setTargetPosition(Number(event.target.value))}
          >
            {positionSlots.map(slotNumber => (
              <option key={slotNumber} value={slotNumber}>
                {slotNumber}
              </option>
            ))}
          </select>

          <Btn
            variant="primary"
            size="sm"
            loading={submitting}
            onClick={() => void handleMoveList()}
          >
            {t('kanban.listMenu.moveList')}
          </Btn>
        </div>
      )}

      {subpanel === 'wip' && (
        <div className="tk-list-menu__panel">
          <label className="tk-list-menu__field-label" htmlFor={`wip-input-${list.id}`}>
            {t('kanban.listMenu.wipInputLabel')}
          </label>
          <input
            id={`wip-input-${list.id}`}
            type="number"
            min={1}
            max={10000}
            className="tk-list-menu__input"
            value={wipValue}
            onChange={event => setWipValue(event.target.value)}
          />
          <div className="tk-board-drawer__item-row">
            <Btn
              variant="primary"
              size="sm"
              loading={submitting}
              onClick={() => {
                const parsed = Number.parseInt(wipValue, 10)
                if (Number.isFinite(parsed) && parsed >= 1) {
                  void handleSaveWip(parsed)
                }
              }}
            >
              {t('common.save')}
            </Btn>
            {list.wipLimit !== null && (
              <Btn
                variant="secondary"
                size="sm"
                loading={submitting}
                onClick={() => void handleSaveWip(null)}
              >
                {t('kanban.listMenu.wipRemove')}
              </Btn>
            )}
          </div>
        </div>
      )}

      {subpanel === 'color' && (
        <div className="tk-list-menu__panel">
          {!hasPremiumColors && <PlanBadge tier="premium" />}
          <div className="tk-color-grid">
            {premiumListColorOptions.map(option => (
              <button
                key={option.key}
                type="button"
                className={[
                  'tk-color-swatch',
                  option.swatchClass,
                  list.colorKey === option.key ? 'tk-color-swatch--selected' : ''
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-label={t(option.labelKey)}
                title={t(option.labelKey)}
                onClick={() => void handleSelectColor(option.key)}
              />
            ))}
          </div>
          <Btn
            variant="secondary"
            size="sm"
            disabled={submitting}
            onClick={() => void handleSelectColor(null)}
          >
            {t('kanban.listMenu.removeColor')}
          </Btn>
        </div>
      )}

      {subpanel === 'sort' && (
        <div className="tk-list-menu__list">
          <button
            type="button"
            className="tk-list-menu__item"
            onClick={() => void handleSort('created_at', 'desc')}
          >
            <span>{t('kanban.listMenu.sortCreatedDesc')}</span>
          </button>
          <button
            type="button"
            className="tk-list-menu__item"
            onClick={() => void handleSort('created_at', 'asc')}
          >
            <span>{t('kanban.listMenu.sortCreatedAsc')}</span>
          </button>
          <button
            type="button"
            className="tk-list-menu__item"
            onClick={() => void handleSort('title', 'asc')}
          >
            <span>{t('kanban.listMenu.sortTitleAsc')}</span>
          </button>
          <button
            type="button"
            className="tk-list-menu__item"
            onClick={() => void handleSort('due_date', 'asc')}
          >
            <span>{t('kanban.listMenu.sortDueAsc')}</span>
          </button>
          <button
            type="button"
            className="tk-list-menu__item"
            onClick={() => void handleSort('votes', 'desc')}
          >
            <span>{t('kanban.listMenu.sortVotesDesc')}</span>
          </button>
          {sortableCustomFields.map(field => (
            <button
              key={field.id}
              type="button"
              className="tk-list-menu__item"
              onClick={() => void handleSort('custom_field', 'asc', field.id)}
            >
              <span>{t('kanban.listMenu.sortCustomField', { name: field.name })}</span>
            </button>
          ))}
        </div>
      )}

      {subpanel === 'automation' && (
        <div className="tk-list-menu__list">
          {[
            t('kanban.listMenu.autoWhenAdded'),
            t('kanban.listMenu.autoDailySort'),
            t('kanban.listMenu.autoMondaySort'),
            t('kanban.listMenu.autoCreateRule')
          ].map(preset => (
            <button
              key={preset}
              type="button"
              className="tk-list-menu__item"
              onClick={() => {
                onClose()
                onOpenAutomation(`${list.title}: ${preset}`)
              }}
            >
              <span>{preset}</span>
            </button>
          ))}
        </div>
      )}

      {subpanel === 'moveAll' && (
        <div className="tk-list-menu__panel">
          {otherLists.length === 0 ? (
            <span className="tk-board-drawer__meta-text">{t('kanban.listMenu.noTargetLists')}</span>
          ) : (
            <>
              <label className="tk-list-menu__field-label" htmlFor={`move-all-${list.id}`}>
                {t('kanban.listMenu.targetListLabel')}
              </label>
              <select
                id={`move-all-${list.id}`}
                className="tk-list-menu__select"
                value={targetListId}
                onChange={event => setTargetListId(event.target.value)}
              >
                {otherLists.map(target => (
                  <option key={target.id} value={target.id}>
                    {target.title}
                  </option>
                ))}
              </select>
              <Btn
                variant="primary"
                size="sm"
                loading={submitting}
                onClick={() => void handleMoveAllCards()}
              >
                {t('kanban.listMenu.moveAllCards')}
              </Btn>
            </>
          )}
        </div>
      )}
    </div>
  )
}

const ListActionsMenuInner = ({
  list,
  workspaces,
  customFields,
  workspacePlanTier,
  isPinned,
  canWrite,
  onAddCard,
  onTogglePin,
  onOpenAutomation,
  onRequestUpgrade,
  onArchivedWithUndo
}: ListActionsMenuProps) => {
  const { t } = useTranslate()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)

  const closeMenu = useCallback(() => {
    setOpen(false)
  }, [])

  useEffect(() => {
    if (!open) {
      return
    }

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  return (
    <div ref={containerRef} className="tk-list-menu">
      <button
        type="button"
        className="tk-list__icon-btn"
        aria-label={t('kanban.list.actionsAria', { title: list.title })}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen(prev => !prev)}
      >
        <FiMoreHorizontal aria-hidden="true" />
      </button>

      {open && (
        <ListActionsPopover
          list={list}
          workspaces={workspaces}
          customFields={customFields}
          workspacePlanTier={workspacePlanTier}
          isPinned={isPinned}
          canWrite={canWrite}
          onClose={closeMenu}
          onAddCard={onAddCard}
          onTogglePin={onTogglePin}
          onOpenAutomation={onOpenAutomation}
          onRequestUpgrade={onRequestUpgrade}
          onArchivedWithUndo={onArchivedWithUndo}
        />
      )}
    </div>
  )
}

export const ListActionsMenu = memo(ListActionsMenuInner)
