import {
  closestCorners,
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors
} from '@dnd-kit/core'
import {
  arrayMove,
  horizontalListSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates
} from '@dnd-kit/sortable'
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import {
  FiArrowLeft,
  FiPlus,
  FiRepeat,
  FiRotateCcw,
  FiRotateCw,
  FiTrello,
  FiWifiOff,
  FiX,
  FiZap
} from 'react-icons/fi'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'react-toastify'
import { CardDetailModal } from '@/components/Cards/CardDetailModal'
import { QuickCardActionsPopover } from '@/components/Cards/QuickCardActionsPopover'
import { Btn } from '@/components/General/Btn'
import { Card } from '@/components/General/Card'
import { ConfirmDialog } from '@/components/General/ConfirmDialog'
import { EmptyState } from '@/components/General/EmptyState'
import { Loader } from '@/components/General/Loader'
import { Modal } from '@/components/General/Modal'
import { PlanBadge } from '@/components/General/PlanBadge'
import { BoardBottomBar } from '@/components/Kanban/BoardBottomBar'
import { BoardCopyModal } from '@/components/Kanban/BoardCopyModal'
import { BoardHeader } from '@/components/Kanban/BoardHeader'
import { BoardMenuDrawer } from '@/components/Kanban/BoardMenuDrawer'
import { BoardShareModal } from '@/components/Kanban/BoardShareModal'
import { BoardTemplateModal } from '@/components/Kanban/BoardTemplateModal'
import { KanbanCardPreview } from '@/components/Kanban/KanbanCardPreview'
import { KanbanListColumn } from '@/components/Kanban/KanbanListColumn'
import { PinnedBoardSwitcher } from '@/components/Kanban/PinnedBoardSwitcher'
import { QuickBoardSwitcherModal } from '@/components/Layout/QuickBoardSwitcherModal'
import { InboxPane } from '@/components/Planner/InboxPane'
import { PlannerPane } from '@/components/Planner/PlannerPane'
import { BoardCalendarView } from '@/components/Views/BoardCalendarView'
import { BoardDashboardView } from '@/components/Views/BoardDashboardView'
import { BoardFilterBar } from '@/components/Views/BoardFilterBar'
import { BoardMapView } from '@/components/Views/BoardMapView'
import { BoardTableView } from '@/components/Views/BoardTableView'
import { BoardTimelineView } from '@/components/Views/BoardTimelineView'
import {
  connectBoardSocket,
  joinBoardRoom,
  leaveBoardRoom,
  subscribeBoardSocket
} from '@/realtime/boardSocketClient'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import { fetchBoardAutomations, runAutomationRule } from '@/store/slices/automationSlice'
import {
  applyCardSummaryPatch,
  fetchCardDetail,
  toggleCardLabel,
  toggleCardMember,
  toggleCardVote,
  toggleCardWatch,
  updateCardDetail
} from '@/store/slices/cardDetailSlice'
import { createPlannerBlock } from '@/store/slices/inboxPlannerSlice'
import {
  archiveKanbanCard,
  clearKanbanState,
  closeKanbanBoard,
  createKanbanCard,
  createKanbanList,
  fetchKanbanBoard,
  moveKanbanCard,
  reorderKanbanLists,
  toggleKanbanBoardStar,
  undoKanbanActivity,
  updateKanbanBoard
} from '@/store/slices/kanbanSlice'
import {
  clearBoardPresence,
  setBoardPresence,
  setCardEditingPeers
} from '@/store/slices/realtimeNotificationsSlice'
import { clearBoardViewState, fetchBoardView } from '@/store/slices/viewsAndSearchSlice'
import { setOfflineStatus } from '@/store/slices/uiSlice'
import { fetchWorkspaces } from '@/store/slices/workspaceSlice'
import type {
  CardAddPopoverTab,
  QuickEditFocusTarget,
  RepeatableCardAction,
  UndoStackEntry
} from '@/types/cardDetail'
import type {
  InboxItemSummary,
  PlannerDragPayload,
  PlannerSlotDropData
} from '@/types/inboxPlannerAutomation'
import type {
  ActiveDragEntity,
  BoardFullCardItem,
  BoardFullListItem,
  BoardLabelMap,
  BoardMenuSection,
  BoardPanelPreferences,
  BoardPanelToggleKey,
  BoardRouteParamsFull,
  BoardsShowProps,
  BoardViewTab,
  DragItemData,
  KanbanBoardFilterState,
  PaneResizeDragState,
  PaneStepDirection,
  ResizablePaneKey,
  UpgradeNoticeState
} from '@/types/kanban'
import type { AbortableRequestHandle } from '@/types/realtimeAdminSettings'
import type { PlanTier } from '@/types/ui'
import type {
  CalendarDisplayMode,
  CalendarViewData,
  DashboardViewData,
  MapViewData,
  TableViewData,
  TimelineViewData
} from '@/types/viewsAndSearch'
import type { BoardVisibility } from '@/types/workspace'
import { recordRecentBoardVisit, resolveBoardBackground } from '@/utils/backgrounds'
import { resolveCardDropTarget } from '@/utils/kanbanOrdering'
import { isPlanAtLeast, stepPaneWidth } from '@/utils/kanbanPalette'
import {
  getDefaultBoardFilters,
  getDefaultBoardPanelPreferences,
  readBoardActiveViewPref,
  readBoardFiltersPref,
  readBoardListIdsPref,
  readBoardPanelsPref,
  writeBoardActiveViewPref,
  writeBoardFiltersPref,
  writeBoardListIdsPref,
  writeBoardPanelsPref
} from '@/utils/storage'
import {
  buildLocalBoardViewData,
  countActiveBoardFilters,
  getCalendarRangeParams,
  matchesBoardCardFilters
} from '@/utils/viewsAndSearchHelpers'

const noop = () => undefined

const isEditableElement = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) {
    return false
  }
  const tag = target.tagName.toLowerCase()
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable
}

export const BoardsShow = ({ isPublicRoute = false }: BoardsShowProps) => {
  const { boardId, shareToken, cardId } = useParams<BoardRouteParamsFull>()
  const [searchParams] = useSearchParams()
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const { t } = useTranslate()

  const highlightedActivityId = searchParams.get('activity')

  const user = useAppSelector(state => state.auth.user)
  const language = useAppSelector(state => state.ui.language)
  const reduceMotion = useAppSelector(state => state.ui.reduceMotion)
  const isOffline = useAppSelector(state => state.ui.isOffline)
  const workspaces = useAppSelector(state => state.workspaces.workspaces)

  const board = useAppSelector(state => state.kanban.board)
  const workspace = useAppSelector(state => state.kanban.workspace)
  const lists = useAppSelector(state => state.kanban.lists)
  const labels = useAppSelector(state => state.kanban.labels)
  const customFields = useAppSelector(state => state.kanban.customFields)
  const customFieldsReadOnly = useAppSelector(state => state.kanban.customFieldsReadOnly)
  const stickers = useAppSelector(state => state.kanban.stickers)
  const activityItems = useAppSelector(state => state.kanban.activityItems)
  const members = useAppSelector(state => state.kanban.members)
  const admins = useAppSelector(state => state.kanban.admins)
  const isStarred = useAppSelector(state => state.kanban.isStarred)
  const isWatching = useAppSelector(state => state.kanban.isWatching)
  const isMuted = useAppSelector(state => state.kanban.isMuted)
  const readOnly = useAppSelector(state => state.kanban.readOnly)
  const canWrite = useAppSelector(state => state.kanban.canWrite)
  const canManageBoard = useAppSelector(state => state.kanban.canManageBoard)
  const isOfflineSnapshot = useAppSelector(state => state.kanban.isOfflineSnapshot)
  const offlineSavedAt = useAppSelector(state => state.kanban.offlineSavedAt)
  const loading = useAppSelector(state => state.kanban.loading)
  const error = useAppSelector(state => state.kanban.error)
  const openCardId = useAppSelector(state => state.cardDetail.card?.id ?? null)
  const openCardHasVoted = useAppSelector(state => state.cardDetail.card?.hasVoted ?? false)
  const openCardIsWatched = useAppSelector(state => state.cardDetail.card?.isWatched ?? false)
  const boardView = useAppSelector(state => state.viewsAndSearch.boardView)
  const boardViewLoading = useAppSelector(state => state.viewsAndSearch.boardViewLoading)
  const boardViewError = useAppSelector(state => state.viewsAndSearch.boardViewError)
  const boardViewUpgradeRequired = useAppSelector(
    state => state.viewsAndSearch.boardViewUpgradeRequired
  )
  const plannerIsReadOnly = useAppSelector(
    state => state.inboxPlanner.plannerOverview?.isReadOnly ?? false
  )
  const automationRules = useAppSelector(state => state.automation.rules)
  const runningRuleId = useAppSelector(state => state.automation.runningRuleId)

  const effectivePublicRoute = isPublicRoute || Boolean(shareToken)
  const boardScopeId = board?.id ?? boardId ?? shareToken ?? 'public'
  const effectiveOfflineReadOnly = isOffline || isOfflineSnapshot
  const effectiveCanWrite = Boolean(
    board &&
    canWrite &&
    !readOnly &&
    !board.isClosed &&
    !effectivePublicRoute &&
    !effectiveOfflineReadOnly
  )
  const effectiveReadOnly = readOnly || effectiveOfflineReadOnly
  const effectiveCanManageBoard = canManageBoard && !effectiveOfflineReadOnly

  const [activeView, setActiveView] = useState<BoardViewTab>('kanban')
  const [calendarDate, setCalendarDate] = useState(() => new Date())
  const [calendarDisplayMode, setCalendarDisplayMode] = useState<CalendarDisplayMode>('month')
  const [calendarRefreshKey, setCalendarRefreshKey] = useState(0)
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuSection, setMenuSection] = useState<BoardMenuSection>('root')
  const [automationPreset, setAutomationPreset] = useState<string | null>(null)
  const [filterOpen, setFilterOpen] = useState(false)
  const [filters, setFilters] = useState<KanbanBoardFilterState>(getDefaultBoardFilters)
  const [shareOpen, setShareOpen] = useState(false)
  const [copyOpen, setCopyOpen] = useState(false)
  const [templateOpen, setTemplateOpen] = useState(false)
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false)
  const [closingBoard, setClosingBoard] = useState(false)
  const [switcherModalOpen, setSwitcherModalOpen] = useState(false)
  const [upgradeNotice, setUpgradeNotice] = useState<UpgradeNoticeState | null>(null)

  const [collapsedListIds, setCollapsedListIds] = useState<string[]>([])
  const [pinnedListIds, setPinnedListIds] = useState<string[]>([])
  const [panels, setPanels] = useState<BoardPanelPreferences>(getDefaultBoardPanelPreferences())

  const [addingList, setAddingList] = useState(false)
  const [newListTitle, setNewListTitle] = useState('')
  const [creatingList, setCreatingList] = useState(false)
  const [activeDrag, setActiveDrag] = useState<ActiveDragEntity | null>(null)
  const [stagedScheduleItem, setStagedScheduleItem] = useState<PlannerDragPayload | null>(null)

  const [focusedCardId, setFocusedCardId] = useState<string | null>(null)
  const [quickEditCardId, setQuickEditCardId] = useState<string | null>(null)
  const [quickEditFocus, setQuickEditFocus] = useState<QuickEditFocusTarget>('root')
  const [modalInitialAddTab, setModalInitialAddTab] = useState<CardAddPopoverTab | null>(null)
  const [modalAddTabSignal, setModalAddTabSignal] = useState(0)
  const [modalFocusTitleSignal, setModalFocusTitleSignal] = useState(0)
  const [addCardSignal, setAddCardSignal] = useState(0)
  const [undoStack, setUndoStack] = useState<UndoStackEntry[]>([])
  const [redoStack, setRedoStack] = useState<UndoStackEntry[]>([])
  const [lastRepeatableAction, setLastRepeatableAction] = useState<RepeatableCardAction | null>(
    null
  )

  const dragResizeRef = useRef<PaneResizeDragState | null>(null)
  const resizeCleanupRef = useRef<(() => void) | null>(null)
  const openCardIdRef = useRef<string | null>(openCardId)
  openCardIdRef.current = openCardId
  const boardRefreshTimerRef = useRef<number | null>(null)
  const backgroundBoardRequestRef = useRef<AbortableRequestHandle | null>(null)
  const backgroundCardRequestRef = useRef<AbortableRequestHandle | null>(null)
  const isOfflineRef = useRef(isOffline)
  isOfflineRef.current = isOffline
  const isOfflineSnapshotRef = useRef(isOfflineSnapshot)
  isOfflineSnapshotRef.current = isOfflineSnapshot
  const effectivePublicRouteRef = useRef(effectivePublicRoute)
  effectivePublicRouteRef.current = effectivePublicRoute
  const activeBoardIdRef = useRef<string | undefined>(board?.id ?? boardId)
  activeBoardIdRef.current = board?.id ?? boardId

  const triggerBackgroundBoardRefresh = useCallback(
    (targetBoardId: string) => {
      backgroundBoardRequestRef.current?.abort()
      backgroundBoardRequestRef.current = dispatch(
        fetchKanbanBoard({ boardId: targetBoardId, background: true })
      )
    },
    [dispatch]
  )

  useEffect(
    () => () => {
      resizeCleanupRef.current?.()
    },
    []
  )

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  useEffect(() => {
    const syncOfflineFlag = () => {
      dispatch(setOfflineStatus(typeof navigator !== 'undefined' && navigator.onLine === false))
    }

    const handleOnline = () => {
      dispatch(setOfflineStatus(false))
      const targetBoardId = activeBoardIdRef.current
      if (
        !effectivePublicRouteRef.current &&
        targetBoardId &&
        (isOfflineSnapshotRef.current || isOfflineRef.current)
      ) {
        triggerBackgroundBoardRefresh(targetBoardId)
      }
    }

    const handleOffline = () => {
      dispatch(setOfflineStatus(true))
    }

    syncOfflineFlag()
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [dispatch, triggerBackgroundBoardRefresh])

  useEffect(() => {
    const request = dispatch(fetchKanbanBoard(effectivePublicRoute ? { shareToken } : { boardId }))
    return () => {
      request.abort()
      backgroundBoardRequestRef.current?.abort()
      backgroundBoardRequestRef.current = null
      backgroundCardRequestRef.current?.abort()
      backgroundCardRequestRef.current = null
      dispatch(clearKanbanState())
    }
  }, [boardId, dispatch, effectivePublicRoute, shareToken])

  useEffect(() => {
    if (effectivePublicRoute || !board?.id) {
      return undefined
    }
    const request = dispatch(fetchBoardAutomations(board.id))
    return () => {
      request.abort()
    }
  }, [board?.id, dispatch, effectivePublicRoute])

  useEffect(() => {
    if (!highlightedActivityId || effectivePublicRoute || !board?.id) {
      return
    }
    setMenuSection('activity')
    setMenuOpen(true)
  }, [board?.id, effectivePublicRoute, highlightedActivityId])

  useEffect(() => {
    if (effectivePublicRoute || !board?.id || !user?.id) {
      return undefined
    }

    const activeBoardId = board.id
    const currentUserId = user.id

    connectBoardSocket()
    const unsubscribe = subscribeBoardSocket({
      onBoardPresence: payload => {
        if (payload.boardId === activeBoardId) {
          dispatch(setBoardPresence(payload))
        }
      },
      onCardEditingPeers: payload => {
        if (payload.boardId === activeBoardId) {
          dispatch(setCardEditingPeers(payload))
        }
      },
      onBoardChanged: payload => {
        if (payload.boardId !== activeBoardId) {
          return
        }
        if (payload.actorId && payload.actorId === currentUserId) {
          return
        }

        if (boardRefreshTimerRef.current !== null) {
          window.clearTimeout(boardRefreshTimerRef.current)
        }

        boardRefreshTimerRef.current = window.setTimeout(() => {
          boardRefreshTimerRef.current = null
          triggerBackgroundBoardRefresh(activeBoardId)
          const currentOpenCardId = openCardIdRef.current
          if (
            currentOpenCardId &&
            (payload.entity === 'card' ||
              payload.entity === 'comment' ||
              payload.entity === 'checklist') &&
            (payload.entity !== 'card' || payload.entityId === currentOpenCardId)
          ) {
            backgroundCardRequestRef.current?.abort()
            backgroundCardRequestRef.current = dispatch(
              fetchCardDetail({ cardId: currentOpenCardId, background: true })
            )
          }
        }, 200)
      }
    })

    joinBoardRoom(activeBoardId)

    return () => {
      if (boardRefreshTimerRef.current !== null) {
        window.clearTimeout(boardRefreshTimerRef.current)
        boardRefreshTimerRef.current = null
      }
      backgroundBoardRequestRef.current?.abort()
      backgroundBoardRequestRef.current = null
      backgroundCardRequestRef.current?.abort()
      backgroundCardRequestRef.current = null
      unsubscribe()
      leaveBoardRoom(activeBoardId)
      dispatch(clearBoardPresence(activeBoardId))
    }
  }, [board?.id, dispatch, effectivePublicRoute, triggerBackgroundBoardRefresh, user?.id])

  const workspacePlanTier = workspace?.planTier ?? null
  const workspacePreviousPlanTier = workspace?.previousPlanTier ?? null

  useEffect(() => {
    if (!board?.id) {
      return
    }
    setCollapsedListIds(readBoardListIdsPref('collapsedLists', user?.id, board.id))
    setPinnedListIds(readBoardListIdsPref('pinnedLists', user?.id, board.id))
    setPanels(readBoardPanelsPref(user?.id, board.id))
    setFilters(readBoardFiltersPref(user?.id, board.id))

    if (effectivePublicRoute) {
      setActiveView('kanban')
      return
    }

    const savedView = readBoardActiveViewPref(user?.id, board.id)
    const canOpenSavedPremium =
      workspacePlanTier !== null &&
      (isPlanAtLeast(workspacePlanTier, 'premium') ||
        (workspacePreviousPlanTier !== null && isPlanAtLeast(workspacePreviousPlanTier, 'premium')))
    if (savedView !== 'kanban' && !canOpenSavedPremium) {
      setActiveView('kanban')
      writeBoardActiveViewPref(user?.id, board.id, 'kanban')
    } else {
      setActiveView(savedView)
    }
  }, [board?.id, effectivePublicRoute, user?.id, workspacePlanTier, workspacePreviousPlanTier])

  useEffect(
    () => () => {
      dispatch(clearBoardViewState())
    },
    [activeView, board?.id, dispatch, effectivePublicRoute]
  )

  useEffect(() => {
    if (!board?.id || activeView === 'kanban' || effectivePublicRoute) {
      dispatch(clearBoardViewState())
      return
    }
    if (calendarRefreshKey < 0) {
      return
    }
    const range =
      activeView === 'calendar' ? getCalendarRangeParams(calendarDate, calendarDisplayMode) : {}
    const request = dispatch(
      fetchBoardView({
        boardId: board.id,
        viewType: activeView,
        from: range.from,
        to: range.to
      })
    )
    return () => {
      request.abort()
    }
  }, [
    activeView,
    board?.id,
    calendarDate,
    calendarDisplayMode,
    calendarRefreshKey,
    dispatch,
    effectivePublicRoute
  ])

  useEffect(() => {
    if (board && user?.id && !effectivePublicRoute) {
      recordRecentBoardVisit(user.id, board)
    }
  }, [board, effectivePublicRoute, user?.id])

  const handleUndoActivity = useCallback(
    async (activityId: string) => {
      const result = await dispatch(undoKanbanActivity(activityId))
      if (undoKanbanActivity.fulfilled.match(result)) {
        toast.success(t('kanban.undo.success'))
        if (board?.id) {
          triggerBackgroundBoardRefresh(board.id)
        }
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
    },
    [board?.id, dispatch, t, triggerBackgroundBoardRefresh]
  )

  const showUndoToast = useCallback(
    (activityId: string, label: string) => {
      toast.info(
        <div className="tk-undo-toast">
          <span>{label}</span>
          <button
            type="button"
            className="tk-undo-toast__btn"
            onClick={() => void handleUndoActivity(activityId)}
          >
            {t('kanban.undo.button')}
          </button>
        </div>,
        { autoClose: 7000 }
      )
    },
    [handleUndoActivity, t]
  )

  const findBoardCardById = useCallback(
    (targetId: string | null): BoardFullCardItem | null => {
      if (!targetId) {
        return null
      }
      for (const list of lists) {
        const match = list.cards.find(card => card.id === targetId)
        if (match) {
          return match
        }
      }
      return null
    },
    [lists]
  )

  const focusedCardIdRef = useRef<string | null>(focusedCardId)
  focusedCardIdRef.current = focusedCardId
  const findBoardCardByIdRef = useRef(findBoardCardById)
  findBoardCardByIdRef.current = findBoardCardById

  const firstActiveIndex = useMemo(
    () => lists.findIndex(item => !collapsedListIds.includes(item.id)),
    [collapsedListIds, lists]
  )

  const focusedListId = useMemo(() => {
    if (!focusedCardId) {
      return null
    }
    for (const list of lists) {
      if (list.cards.some(card => card.id === focusedCardId)) {
        return list.id
      }
    }
    return null
  }, [focusedCardId, lists])

  const handleOpenCardUrl = useCallback(
    (targetCardId: string) => {
      if (effectivePublicRoute && shareToken) {
        navigate(`/boards/public/${shareToken}/cards/${targetCardId}`)
        return
      }
      const resolvedBoardId = board?.id ?? boardId
      if (resolvedBoardId) {
        navigate(`/boards/${resolvedBoardId}/cards/${targetCardId}`)
      }
    },
    [board?.id, boardId, effectivePublicRoute, navigate, shareToken]
  )

  const handleSelectCard = useCallback(
    (card: BoardFullCardItem) => {
      setFocusedCardId(card.id)
      setModalInitialAddTab(null)
      handleOpenCardUrl(card.id)
    },
    [handleOpenCardUrl]
  )

  const handleCloseCardModal = useCallback(() => {
    setModalInitialAddTab(null)
    if (effectivePublicRoute && shareToken) {
      navigate(`/boards/public/${shareToken}`)
      return
    }
    const resolvedBoardId = board?.id ?? boardId
    if (resolvedBoardId) {
      navigate(`/boards/${resolvedBoardId}`)
    }
  }, [board?.id, boardId, effectivePublicRoute, navigate, shareToken])

  const handleRecordUndo = useCallback(
    (entry: UndoStackEntry) => {
      setUndoStack(prev => [entry, ...prev].slice(0, 25))
      setRedoStack([])
      if (entry.activityId) {
        showUndoToast(entry.activityId, entry.label)
      }
    },
    [showUndoToast]
  )

  const handleRecordRepeatable = useCallback((action: RepeatableCardAction) => {
    setLastRepeatableAction(action)
  }, [])

  const handleUndoLatest = useCallback(async () => {
    if (effectiveOfflineReadOnly || !effectiveCanWrite) {
      return
    }
    const entry = undoStack[0]
    if (!entry) {
      return
    }
    if (entry.activityId) {
      const result = await dispatch(undoKanbanActivity(entry.activityId))
      if (undoKanbanActivity.fulfilled.match(result)) {
        setUndoStack(prev => prev.slice(1))
        setRedoStack(prev => [entry, ...prev].slice(0, 25))
        toast.success(t('kanban.undo.success'))
        if (board?.id) {
          triggerBackgroundBoardRefresh(board.id)
        }
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
      return
    }

    if (entry.type === 'toggle_card_done' && entry.cardId && entry.previousIsDone !== undefined) {
      const result = await dispatch(
        updateCardDetail({
          cardId: entry.cardId,
          isDone: entry.previousIsDone
        })
      )
      if (updateCardDetail.fulfilled.match(result)) {
        setUndoStack(prev => prev.slice(1))
        setRedoStack(prev => [entry, ...prev].slice(0, 25))
        toast.success(t('kanban.undo.success'))
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
    }
  }, [
    board?.id,
    dispatch,
    effectiveCanWrite,
    effectiveOfflineReadOnly,
    t,
    triggerBackgroundBoardRefresh,
    undoStack
  ])

  const handleRedoLatest = useCallback(async () => {
    if (effectiveOfflineReadOnly || !effectiveCanWrite) {
      return
    }
    const entry = redoStack[0]
    if (!entry) {
      return
    }

    if (entry.type === 'toggle_card_done' && entry.cardId && entry.nextIsDone !== undefined) {
      const result = await dispatch(
        updateCardDetail({
          cardId: entry.cardId,
          isDone: entry.nextIsDone
        })
      )
      if (updateCardDetail.fulfilled.match(result)) {
        setRedoStack(prev => prev.slice(1))
        setUndoStack(prev => [entry, ...prev].slice(0, 25))
        toast.success(t('card.redo.success'))
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
      return
    }

    if (entry.type === 'archive_card' && entry.cardId) {
      const result = await dispatch(archiveKanbanCard(entry.cardId))
      if (archiveKanbanCard.fulfilled.match(result)) {
        setRedoStack(prev => prev.slice(1))
        setUndoStack(prev =>
          [{ ...entry, activityId: result.payload.activityId }, ...prev].slice(0, 25)
        )
        toast.success(t('card.redo.success'))
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
      return
    }

    if (entry.type === 'move_card' && entry.cardId && entry.targetListId) {
      const targetList = lists.find(list => list.id === entry.targetListId)
      const currentCard = findBoardCardById(entry.cardId)
      const result = await dispatch(
        moveKanbanCard({
          cardId: entry.cardId,
          sourceListId: currentCard?.listId ?? entry.previousListId ?? entry.targetListId,
          targetListId: entry.targetListId,
          targetIndex: targetList?.cards.length ?? 0,
          position:
            entry.targetPosition ??
            (targetList?.cards[targetList.cards.length - 1]?.position ?? 0) + 1000
        })
      )
      if (moveKanbanCard.fulfilled.match(result)) {
        setRedoStack(prev => prev.slice(1))
        setUndoStack(prev =>
          [{ ...entry, activityId: result.payload.activityId }, ...prev].slice(0, 25)
        )
        toast.success(t('card.redo.success'))
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
    }
  }, [
    dispatch,
    effectiveCanWrite,
    effectiveOfflineReadOnly,
    findBoardCardById,
    lists,
    redoStack,
    t
  ])

  const handleToggleCardDoneFront = useCallback(
    (card: BoardFullCardItem) => {
      const previousIsDone = card.isDone
      const nextIsDone = !card.isDone
      void dispatch(
        updateCardDetail({
          cardId: card.id,
          isDone: nextIsDone,
          expectedVersion: card.version
        })
      ).then(result => {
        if (updateCardDetail.fulfilled.match(result)) {
          handleRecordUndo({
            id: `done-${card.id}-${Date.now()}`,
            type: 'toggle_card_done',
            cardId: card.id,
            previousIsDone,
            nextIsDone,
            label: nextIsDone ? t('card.done.markedToast') : t('card.done.unmarkedToast')
          })
          handleRecordRepeatable({
            type: 'toggle_done',
            isDone: nextIsDone,
            description: nextIsDone ? t('card.repeat.markDone') : t('card.repeat.unmarkDone')
          })
        } else {
          toast.error(result.payload?.message ?? t('errors.generic'))
        }
      })
    },
    [dispatch, handleRecordRepeatable, handleRecordUndo, t]
  )

  const handleRepeatLastAction = useCallback(async () => {
    if (effectiveOfflineReadOnly || !effectiveCanWrite || !lastRepeatableAction) {
      return
    }
    const targetCardId = cardId ?? focusedCardIdRef.current
    const targetCard = findBoardCardByIdRef.current(targetCardId)
    if (!targetCard) {
      toast.info(t('card.repeat.selectCardHint'))
      return
    }

    if (lastRepeatableAction.type === 'assign_label' && lastRepeatableAction.labelId) {
      const labelObj = labels.find(item => item.id === lastRepeatableAction.labelId)
      const isAlreadyAssigned = targetCard.labelIds.includes(lastRepeatableAction.labelId)
      if (isAlreadyAssigned) {
        toast.info(t('card.repeat.alreadyApplied'))
        return
      }
      const result = await dispatch(
        toggleCardLabel({
          cardId: targetCard.id,
          labelId: lastRepeatableAction.labelId,
          assigned: false,
          label: labelObj
        })
      )
      if (toggleCardLabel.fulfilled.match(result)) {
        toast.success(t('card.repeat.applied'))
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
      return
    }

    if (lastRepeatableAction.type === 'assign_member' && lastRepeatableAction.memberUserId) {
      const isAlreadyMember = targetCard.members.some(
        m => m.userId === lastRepeatableAction.memberUserId
      )
      if (isAlreadyMember) {
        toast.info(t('card.repeat.alreadyApplied'))
        return
      }
      const result = await dispatch(
        toggleCardMember({
          cardId: targetCard.id,
          memberUserId: lastRepeatableAction.memberUserId,
          assigned: false
        })
      )
      if (toggleCardMember.fulfilled.match(result)) {
        toast.success(t('card.repeat.applied'))
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
      return
    }

    if (lastRepeatableAction.type === 'move_card' && lastRepeatableAction.targetListId) {
      const targetList = lists.find(item => item.id === lastRepeatableAction.targetListId)
      if (!targetList || targetList.id === targetCard.listId) {
        toast.info(t('card.repeat.alreadyApplied'))
        return
      }
      const nextPos = (targetList.cards[targetList.cards.length - 1]?.position ?? 0) + 1000
      const result = await dispatch(
        moveKanbanCard({
          cardId: targetCard.id,
          sourceListId: targetCard.listId,
          targetListId: targetList.id,
          targetIndex: targetList.cards.length,
          position: nextPos
        })
      )
      if (moveKanbanCard.fulfilled.match(result)) {
        handleRecordUndo({
          id: `move-${targetCard.id}-${Date.now()}`,
          activityId: result.payload.activityId,
          type: 'move_card',
          cardId: targetCard.id,
          previousListId: targetCard.listId,
          previousPosition: targetCard.position,
          targetListId: targetList.id,
          targetPosition: nextPos,
          label: t('kanban.undo.cardMoved')
        })
        toast.success(t('card.repeat.applied'))
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
      return
    }

    if (lastRepeatableAction.type === 'toggle_done' && lastRepeatableAction.isDone !== undefined) {
      const result = await dispatch(
        updateCardDetail({
          cardId: targetCard.id,
          isDone: lastRepeatableAction.isDone,
          expectedVersion: targetCard.version
        })
      )
      if (updateCardDetail.fulfilled.match(result)) {
        handleRecordUndo({
          id: `done-${targetCard.id}-${Date.now()}`,
          type: 'toggle_card_done',
          cardId: targetCard.id,
          previousIsDone: targetCard.isDone,
          nextIsDone: lastRepeatableAction.isDone,
          label: lastRepeatableAction.isDone
            ? t('card.done.markedToast')
            : t('card.done.unmarkedToast')
        })
        toast.success(t('card.repeat.applied'))
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
    }
  }, [
    cardId,
    dispatch,
    effectiveCanWrite,
    effectiveOfflineReadOnly,
    handleRecordUndo,
    labels,
    lastRepeatableAction,
    lists,
    t
  ])

  const handleOpenQuickEdit = useCallback(
    (card: BoardFullCardItem, focus: QuickEditFocusTarget = 'root') => {
      setFocusedCardId(card.id)
      setQuickEditFocus(focus)
      setQuickEditCardId(card.id)
    },
    []
  )

  const handleCloseQuickEdit = useCallback(() => {
    setQuickEditCardId(null)
  }, [])

  // Atajos de teclado del tablero y tarjeta respetando preferencias del usuario
  useEffect(() => {
    if (effectivePublicRoute || user?.keyboardShortcutsEnabled === false) {
      return
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return
      }
      if (isEditableElement(event.target)) {
        return
      }

      const key = event.key.toLowerCase()
      const activeTargetId = cardId ?? focusedCardIdRef.current
      const activeCard = findBoardCardByIdRef.current(activeTargetId)
      const boardWritable = canWrite && !readOnly && !board?.isClosed && !effectiveOfflineReadOnly

      if (key === 'z' && !effectiveOfflineReadOnly && boardWritable) {
        event.preventDefault()
        if (event.shiftKey) {
          void handleRedoLatest()
        } else {
          void handleUndoLatest()
        }
        return
      }

      if (key === 'r' && lastRepeatableAction && !effectiveOfflineReadOnly && boardWritable) {
        event.preventDefault()
        void handleRepeatLastAction()
        return
      }

      if (key === 'n' && !cardId && !quickEditCardId && boardWritable) {
        event.preventDefault()
        setAddCardSignal(prev => prev + 1)
        return
      }

      if (key === 'e' && !cardId && activeCard && boardWritable) {
        event.preventDefault()
        handleOpenQuickEdit(activeCard, 'root')
        return
      }

      if (
        key === 'enter' &&
        !cardId &&
        !quickEditCardId &&
        activeCard &&
        !(event.target instanceof HTMLElement && event.target.closest('button, a, [role="button"]'))
      ) {
        event.preventDefault()
        handleSelectCard(activeCard)
        return
      }

      if (key === 't' && activeCard && boardWritable) {
        event.preventDefault()
        if (cardId) {
          setModalFocusTitleSignal(prev => prev + 1)
        } else {
          handleOpenQuickEdit(activeCard, 'title')
        }
        return
      }

      if (key === 'l') {
        event.preventDefault()
        if (cardId && boardWritable) {
          setModalInitialAddTab('labels')
          setModalAddTabSignal(prev => prev + 1)
        } else if (activeCard && boardWritable) {
          handleOpenQuickEdit(activeCard, 'labels')
        } else {
          setMenuSection('root')
          setMenuOpen(prev => !prev)
        }
        return
      }

      if (key === 'd' && activeCard && boardWritable) {
        event.preventDefault()
        if (cardId) {
          setModalInitialAddTab('dates')
          setModalAddTabSignal(prev => prev + 1)
        } else {
          handleOpenQuickEdit(activeCard, 'dates')
        }
        return
      }

      if (key === 'v' && activeCard && !effectiveOfflineReadOnly) {
        event.preventDefault()
        if (cardId && boardWritable) {
          setModalInitialAddTab('attachments')
          setModalAddTabSignal(prev => prev + 1)
        } else {
          const currentlyVoted = openCardId === activeCard.id ? openCardHasVoted : false
          void dispatch(toggleCardVote({ cardId: activeCard.id, hasVoted: currentlyVoted }))
        }
        return
      }

      if (key === 'c' && activeCard && boardWritable) {
        event.preventDefault()
        void dispatch(archiveKanbanCard(activeCard.id)).then(result => {
          if (archiveKanbanCard.fulfilled.match(result)) {
            if (cardId === activeCard.id) {
              dispatch(applyCardSummaryPatch(result.payload.card))
            }
            handleRecordUndo({
              id: `archive-${activeCard.id}-${Date.now()}`,
              activityId: result.payload.activityId,
              type: 'archive_card',
              cardId: activeCard.id,
              label: t('kanban.undo.cardArchived')
            })
          }
        })
        return
      }

      if (key === 's' && activeCard && !effectiveOfflineReadOnly) {
        event.preventDefault()
        const currentlyWatched = openCardId === activeCard.id ? openCardIsWatched : false
        void dispatch(toggleCardWatch({ cardId: activeCard.id, isWatched: currentlyWatched })).then(
          result => {
            if (toggleCardWatch.fulfilled.match(result)) {
              toast.info(
                result.payload.isWatched ? t('card.watch.enabled') : t('card.watch.disabled')
              )
            }
          }
        )
        return
      }

      if (event.key === '-' && activeCard && boardWritable) {
        event.preventDefault()
        setModalInitialAddTab('checklist')
        setModalAddTabSignal(prev => prev + 1)
        if (!cardId) {
          handleOpenCardUrl(activeCard.id)
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [
    board?.isClosed,
    canWrite,
    cardId,
    dispatch,
    effectivePublicRoute,
    handleOpenCardUrl,
    handleOpenQuickEdit,
    handleRecordUndo,
    handleRedoLatest,
    handleRepeatLastAction,
    handleSelectCard,
    handleUndoLatest,
    effectiveOfflineReadOnly,
    lastRepeatableAction,
    openCardHasVoted,
    openCardId,
    openCardIsWatched,
    quickEditCardId,
    readOnly,
    t,
    user?.keyboardShortcutsEnabled
  ])

  const handleRenameBoard = useCallback(
    async (nextTitle: string) => {
      if (!board) {
        return
      }
      const result = await dispatch(updateKanbanBoard({ boardId: board.id, title: nextTitle }))
      if (updateKanbanBoard.fulfilled.match(result)) {
        toast.success(t('kanban.toast.boardUpdated'))
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
    },
    [board, dispatch, t]
  )

  const handleToggleStar = useCallback(async () => {
    if (!board || effectiveOfflineReadOnly) {
      return
    }
    const result = await dispatch(toggleKanbanBoardStar({ boardId: board.id, isStarred }))
    if (toggleKanbanBoardStar.rejected.match(result)) {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }, [board, dispatch, effectiveOfflineReadOnly, isStarred, t])

  const handleChangeVisibility = useCallback(
    async (visibility: BoardVisibility) => {
      if (!board) {
        return
      }
      const result = await dispatch(updateKanbanBoard({ boardId: board.id, visibility }))
      if (updateKanbanBoard.fulfilled.match(result)) {
        toast.success(t('kanban.toast.boardUpdated'))
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
    },
    [board, dispatch, t]
  )

  const handleToggleCollapseList = useCallback(
    (listId: string) => {
      setCollapsedListIds(prev => {
        const exists = prev.includes(listId)
        const next = exists ? prev.filter(id => id !== listId) : [...prev, listId]
        return writeBoardListIdsPref('collapsedLists', user?.id, boardScopeId, next)
      })
    },
    [boardScopeId, user?.id]
  )

  const handleTogglePinList = useCallback(
    (listId: string) => {
      setPinnedListIds(prev => {
        const exists = prev.includes(listId)
        const next = exists ? prev.filter(id => id !== listId) : [...prev, listId]
        return writeBoardListIdsPref('pinnedLists', user?.id, boardScopeId, next)
      })
    },
    [boardScopeId, user?.id]
  )

  const updatePanels = useCallback(
    (updater: (prev: BoardPanelPreferences) => BoardPanelPreferences) => {
      setPanels(prev => {
        const next = updater(prev)
        return writeBoardPanelsPref(user?.id, boardScopeId, next)
      })
    },
    [boardScopeId, user?.id]
  )

  const handleTogglePanel = useCallback(
    (panelKey: BoardPanelToggleKey) => {
      updatePanels(prev => {
        const next = { ...prev, [panelKey]: !prev[panelKey] }
        if (!next.showInbox && !next.showPlanner && !next.showBoard) {
          next.showBoard = true
        }
        return next
      })
    },
    [updatePanels]
  )

  const handleResizeKeyDown = (
    pane: ResizablePaneKey,
    event: ReactKeyboardEvent<HTMLDivElement>
  ) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      updatePanels(prev =>
        pane === 'inbox'
          ? { ...prev, inboxStep: stepPaneWidth(prev.inboxStep, -1) }
          : { ...prev, plannerStep: stepPaneWidth(prev.plannerStep, -1) }
      )
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      updatePanels(prev =>
        pane === 'inbox'
          ? { ...prev, inboxStep: stepPaneWidth(prev.inboxStep, 1) }
          : { ...prev, plannerStep: stepPaneWidth(prev.plannerStep, 1) }
      )
    }
  }

  const handleResizePointerDown = (
    pane: ResizablePaneKey,
    event: ReactPointerEvent<HTMLDivElement>
  ) => {
    resizeCleanupRef.current?.()
    dragResizeRef.current = { pane, startX: event.clientX }

    const handleMove = (moveEvent: PointerEvent) => {
      const active = dragResizeRef.current
      if (!active) {
        return
      }
      const delta = moveEvent.clientX - active.startX
      if (Math.abs(delta) < 36) {
        return
      }
      const direction: PaneStepDirection = delta > 0 ? 1 : -1
      dragResizeRef.current = { pane: active.pane, startX: moveEvent.clientX }
      updatePanels(prev =>
        active.pane === 'inbox'
          ? { ...prev, inboxStep: stepPaneWidth(prev.inboxStep, direction) }
          : { ...prev, plannerStep: stepPaneWidth(prev.plannerStep, direction) }
      )
    }

    const cleanup = () => {
      dragResizeRef.current = null
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', cleanup)
      window.removeEventListener('pointercancel', cleanup)
      if (resizeCleanupRef.current === cleanup) {
        resizeCleanupRef.current = null
      }
    }

    resizeCleanupRef.current = cleanup
    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', cleanup)
    window.addEventListener('pointercancel', cleanup)
  }

  const handleOpenAutomation = useCallback((presetLabel?: string) => {
    setAutomationPreset(presetLabel ?? null)
    setMenuSection('automation')
    setMenuOpen(true)
  }, [])

  const handleOpenHeaderAutomation = useCallback(() => {
    setAutomationPreset(null)
    setMenuSection('automation')
    setMenuOpen(true)
  }, [])

  const handleToggleFilter = useCallback(() => {
    setFilterOpen(prev => !prev)
  }, [])

  const handleOpenShare = useCallback(() => {
    setShareOpen(true)
  }, [])

  const handleToggleMenu = useCallback(() => {
    setMenuSection('root')
    setMenuOpen(prev => !prev)
  }, [])

  const handleRequestUpgrade = useCallback((featureName: string, requiredPlan: PlanTier) => {
    setUpgradeNotice({ featureName, requiredPlan })
  }, [])

  const handleCreateList = async () => {
    if (!board) {
      return
    }
    const trimmed = newListTitle.trim()
    if (!trimmed) {
      return
    }
    setCreatingList(true)
    const result = await dispatch(createKanbanList({ boardId: board.id, title: trimmed }))
    setCreatingList(false)
    if (createKanbanList.fulfilled.match(result)) {
      setNewListTitle('')
      setAddingList(false)
      toast.success(t('kanban.toast.listCreated'))
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleConfirmCloseBoard = async () => {
    if (!board) {
      return
    }
    setClosingBoard(true)
    const result = await dispatch(closeKanbanBoard(board.id))
    setClosingBoard(false)
    setCloseConfirmOpen(false)
    if (closeKanbanBoard.fulfilled.match(result)) {
      toast.success(t('kanban.close.success'))
      void dispatch(fetchWorkspaces())
      navigate('/boards')
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as DragItemData | undefined
    if (!data) {
      return
    }
    setActiveDrag({
      type: data.type,
      id: String(event.active.id)
    })
  }

  const handleDragEnd = async (event: DragEndEvent) => {
    setActiveDrag(null)
    if (!board || !canWrite || readOnly || isOffline || isOfflineSnapshot || !event.over) {
      return
    }

    const activeData = event.active.data.current as DragItemData | undefined
    const rawOverData = event.over.data.current as Record<string, unknown> | undefined
    if (!activeData || !rawOverData) {
      return
    }

    if (
      activeData.type === 'card' &&
      activeData.cardId &&
      rawOverData.type === 'planner-slot' &&
      typeof rawOverData.dayIso === 'string' &&
      typeof rawOverData.hour === 'number'
    ) {
      const slotDrop: PlannerSlotDropData = {
        type: 'planner-slot',
        dayIso: rawOverData.dayIso,
        hour: rawOverData.hour
      }
      if (plannerIsReadOnly) {
        handleRequestUpgrade(t('kanban.pane.plannerTitle'), 'standard')
        return
      }
      const draggedCard = lists
        .flatMap(list => list.cards)
        .find(card => card.id === activeData.cardId)
      if (!draggedCard) {
        return
      }
      const startHour = String(slotDrop.hour).padStart(2, '0')
      const endHour = String(Math.min(23, slotDrop.hour + 1)).padStart(2, '0')
      const blockResult = await dispatch(
        createPlannerBlock({
          title: draggedCard.title,
          startAt: `${slotDrop.dayIso}T${startHour}:00:00.000Z`,
          endAt: `${slotDrop.dayIso}T${endHour}:00:00.000Z`,
          cardIds: [draggedCard.id]
        })
      )
      if (createPlannerBlock.fulfilled.match(blockResult)) {
        toast.success(t('planner.toast.blockCreated'))
      } else {
        toast.error(blockResult.payload?.message ?? t('errors.generic'))
      }
      return
    }

    const overData = rawOverData as unknown as DragItemData

    if (activeData.type === 'list') {
      const activeListId = activeData.listId
      const targetListId = overData.listId
      if (activeListId === targetListId) {
        return
      }
      const oldIndex = lists.findIndex(list => list.id === activeListId)
      const newIndex = lists.findIndex(list => list.id === targetListId)
      if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) {
        return
      }
      const nextOrder = arrayMove(lists, oldIndex, newIndex).map(list => list.id)
      const result = await dispatch(reorderKanbanLists({ boardId: board.id, listIds: nextOrder }))
      if (reorderKanbanLists.rejected.match(result)) {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
      return
    }

    if (activeData.type === 'card' && activeData.cardId) {
      const cardId = activeData.cardId
      const sourceListId = activeData.listId
      const targetListId = overData.listId
      const sourceList = lists.find(list => list.id === sourceListId)
      const targetList = lists.find(list => list.id === targetListId)
      if (!sourceList || !targetList) {
        return
      }

      const dropTarget = resolveCardDropTarget({
        cardId,
        sourceListId,
        targetListId,
        overType: overData.type,
        overCardId: overData.cardId,
        sourceCards: sourceList.cards,
        targetCards: targetList.cards
      })
      if (!dropTarget) {
        return
      }

      const result = await dispatch(
        moveKanbanCard({
          cardId,
          sourceListId,
          targetListId,
          targetIndex: dropTarget.targetIndex,
          position: dropTarget.position
        })
      )
      if (moveKanbanCard.fulfilled.match(result)) {
        handleRecordUndo({
          id: `move-${cardId}-${Date.now()}`,
          activityId: result.payload.activityId,
          type: 'move_card',
          cardId,
          previousListId: sourceListId,
          targetListId,
          targetPosition: dropTarget.position,
          label: t('kanban.undo.cardMoved')
        })
        handleRecordRepeatable({
          type: 'move_card',
          targetListId,
          description: t('card.repeat.moveCard', { list: targetList.title })
        })
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
    }
  }

  const activeFiltersCount = useMemo(() => countActiveBoardFilters(filters), [filters])

  const boardButtonRules = useMemo(
    () =>
      automationRules.filter(
        rule => rule.triggerType === 'board_button' && rule.isActive && !rule.isPausedByQuota
      ),
    [automationRules]
  )

  const loadedBoardId = board?.id

  const handleRunBoardButtonRule = useCallback(
    async (ruleId: string) => {
      if (!loadedBoardId) {
        return
      }
      const result = await dispatch(runAutomationRule({ ruleId }))
      if (runAutomationRule.fulfilled.match(result)) {
        if (result.payload.status === 'success') {
          toast.success(t('automation.toast.ruleExecuted'))
        } else if (result.payload.status === 'quota_blocked') {
          toast.error(t('automation.toast.quotaBlocked'))
        } else {
          toast.info(result.payload.skippedReason ?? t('automation.toast.ruleSkipped'))
        }
        triggerBackgroundBoardRefresh(loadedBoardId)
        void dispatch(fetchBoardAutomations(loadedBoardId))
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
    },
    [dispatch, loadedBoardId, t, triggerBackgroundBoardRefresh]
  )

  const handleMovedFromInbox = useCallback(
    (targetBoardId: string) => {
      if (loadedBoardId && targetBoardId === loadedBoardId) {
        triggerBackgroundBoardRefresh(loadedBoardId)
      }
    },
    [loadedBoardId, triggerBackgroundBoardRefresh]
  )

  const handlePlannerCardUpdated = useCallback(
    (_updatedCardId: string, updatedBoardId: string) => {
      if (loadedBoardId && updatedBoardId === loadedBoardId) {
        triggerBackgroundBoardRefresh(loadedBoardId)
      }
    },
    [loadedBoardId, triggerBackgroundBoardRefresh]
  )

  const handleCloseInboxPane = useCallback(() => {
    handleTogglePanel('showInbox')
  }, [handleTogglePanel])

  const handleClosePlannerPane = useCallback(() => {
    handleTogglePanel('showPlanner')
  }, [handleTogglePanel])

  const handleClearStagedScheduleItem = useCallback(() => {
    setStagedScheduleItem(null)
  }, [])

  const handleScheduleInboxToPlanner = useCallback(
    (item: InboxItemSummary) => {
      setStagedScheduleItem({
        kind: 'inbox',
        id: item.id,
        title: item.title
      })
      updatePanels(prev => ({ ...prev, showPlanner: true }))
    },
    [updatePanels]
  )

  const labelsById: BoardLabelMap = useMemo(
    () =>
      labels.reduce<BoardLabelMap>((acc, label) => {
        acc[label.id] = label
        return acc
      }, {}),
    [labels]
  )

  const filteredCardsByListId = useMemo(() => {
    if (activeFiltersCount === 0) {
      return null
    }
    const nowMs = Date.now()
    const currentUserId = user?.id ?? null
    const map = new Map<string, BoardFullCardItem[]>()

    for (const list of lists) {
      const visible = list.cards.filter(card =>
        matchesBoardCardFilters({
          card,
          filters,
          currentUserId,
          nowMs
        })
      )
      map.set(list.id, visible)
    }

    return map
  }, [activeFiltersCount, filters, lists, user?.id])

  const filteredCardIds = useMemo(() => {
    if (!filteredCardsByListId) {
      return null
    }
    const ids = new Set<string>()
    for (const listCards of filteredCardsByListId.values()) {
      for (const card of listCards) {
        ids.add(card.id)
      }
    }
    return ids
  }, [filteredCardsByListId])

  const listIds = useMemo(() => lists.map(list => list.id), [lists])

  const activeDragList: BoardFullListItem | null = useMemo(() => {
    if (activeDrag?.type !== 'list') {
      return null
    }
    return lists.find(list => list.id === activeDrag.id) ?? null
  }, [activeDrag, lists])

  const activeDragCard: BoardFullCardItem | null = useMemo(() => {
    if (activeDrag?.type !== 'card') {
      return null
    }
    for (const list of lists) {
      const found = list.cards.find(card => card.id === activeDrag.id)
      if (found) {
        return found
      }
    }
    return null
  }, [activeDrag, lists])

  const handleSelectView = useCallback(
    (nextView: BoardViewTab) => {
      setActiveView(nextView)
      if (!effectivePublicRoute && board?.id) {
        writeBoardActiveViewPref(user?.id, board.id, nextView)
      }
    },
    [board?.id, effectivePublicRoute, user?.id]
  )

  const handleChangeFilters = useCallback(
    (nextFilters: KanbanBoardFilterState) => {
      setFilters(nextFilters)
      if (board?.id) {
        writeBoardFiltersPref(user?.id, board.id, nextFilters)
      }
    },
    [board?.id, user?.id]
  )

  const handleClearFilters = useCallback(() => {
    const reset = getDefaultBoardFilters()
    setFilters(reset)
    if (board?.id) {
      writeBoardFiltersPref(user?.id, board.id, reset)
    }
  }, [board?.id, user?.id])

  const handleNavigateCalendarPeriod = useCallback(
    (direction: -1 | 1) => {
      setCalendarDate(prev => {
        const next = new Date(prev)
        if (calendarDisplayMode === 'week') {
          next.setDate(next.getDate() + direction * 7)
        } else {
          next.setMonth(next.getMonth() + direction)
        }
        return next
      })
    },
    [calendarDisplayMode]
  )

  const handleResetCalendarToday = useCallback(() => {
    setCalendarDate(new Date())
  }, [])

  const refreshActiveCalendarView = useCallback(() => {
    if (effectivePublicRoute || activeView !== 'calendar' || !board?.id) {
      return
    }
    setCalendarRefreshKey(prev => prev + 1)
  }, [activeView, board?.id, effectivePublicRoute])

  const handleCalendarCreateCard = useCallback(
    async (listId: string, title: string, dueDateIso: string) => {
      if (!effectiveCanWrite) {
        return
      }
      const result = await dispatch(
        createKanbanCard({
          listId,
          title,
          dueDate: dueDateIso
        })
      )
      if (createKanbanCard.fulfilled.match(result)) {
        toast.success(t('kanban.toast.cardCreated'))
        refreshActiveCalendarView()
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
    },
    [dispatch, effectiveCanWrite, refreshActiveCalendarView, t]
  )

  const handleCalendarMoveDueDate = useCallback(
    async (cardIdToMove: string, nextDueDateIso: string) => {
      if (!effectiveCanWrite) {
        return
      }
      const result = await dispatch(
        updateCardDetail({
          cardId: cardIdToMove,
          dueDate: nextDueDateIso
        })
      )
      if (updateCardDetail.fulfilled.match(result)) {
        refreshActiveCalendarView()
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
    },
    [dispatch, effectiveCanWrite, refreshActiveCalendarView, t]
  )

  const resolvedViewData = useMemo(() => {
    if (activeView === 'kanban' || !board) {
      return null
    }
    if (
      !effectivePublicRoute &&
      boardView &&
      boardView.viewType === activeView &&
      boardView.boardId === board.id
    ) {
      return boardView.data
    }
    if (effectivePublicRoute) {
      return buildLocalBoardViewData(
        activeView,
        board.id,
        board.title,
        lists,
        labels,
        customFields,
        members
      )
    }
    return null
  }, [activeView, board, boardView, customFields, effectivePublicRoute, labels, lists, members])

  if (loading) {
    return (
      <div className="tk-page-loader">
        <Loader label={t('common.loading')} />
      </div>
    )
  }

  if (error || !board || !workspace) {
    return (
      <div className="tk-page">
        <Card padding="lg">
          <EmptyState
            icon={<FiTrello />}
            title={t('boards.showNotFoundTitle')}
            description={error ?? t('errors.generic')}
            action={
              !effectivePublicRoute ? (
                <Btn
                  variant="secondary"
                  leftIcon={<FiArrowLeft />}
                  onClick={() => navigate('/boards')}
                >
                  {t('boards.showBackToBoards')}
                </Btn>
              ) : undefined
            }
          />
        </Card>
      </div>
    )
  }

  const bg = resolveBoardBackground(board.backgroundType, board.backgroundValue)

  const resolvedViewAccessMode =
    effectivePublicRoute || !effectiveCanWrite
      ? 'read_only'
      : (boardView?.accessMode ??
        (isPlanAtLeast(workspace.planTier, 'premium') ? 'full' : 'read_only'))
  const isDowngradeReadOnly =
    !effectivePublicRoute &&
    !boardViewUpgradeRequired &&
    (boardView?.accessMode === 'read_only' ||
      (!isPlanAtLeast(workspace.planTier, 'premium') &&
        workspace.previousPlanTier !== null &&
        workspace.previousPlanTier !== undefined &&
        isPlanAtLeast(workspace.previousPlanTier, 'premium')))
  const visiblePaneCount =
    Number(panels.showInbox) + Number(panels.showPlanner) + Number(panels.showBoard)

  return (
    <div
      className={[
        'tk-board-shell',
        bg.className,
        effectivePublicRoute ? 'tk-board-shell--public' : ''
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {bg.imageUrl && <img src={bg.imageUrl} alt="" className="tk-board-shell__bg-img" />}
      <div className="tk-board-shell__scrim" aria-hidden="true" />

      <div className="tk-board-shell__inner">
        <BoardHeader
          board={board}
          workspace={workspace}
          isStarred={isStarred}
          canWrite={effectiveCanWrite}
          canManageBoard={effectiveCanManageBoard}
          readOnly={effectiveReadOnly}
          isPublicRoute={effectivePublicRoute}
          offlineReadOnly={effectiveOfflineReadOnly}
          activeView={activeView}
          filterOpen={filterOpen}
          activeFiltersCount={activeFiltersCount}
          menuOpen={menuOpen}
          onRenameBoard={handleRenameBoard}
          onToggleStar={handleToggleStar}
          onChangeVisibility={handleChangeVisibility}
          onSelectView={handleSelectView}
          onOpenAutomation={handleOpenHeaderAutomation}
          onToggleFilter={handleToggleFilter}
          onOpenShare={handleOpenShare}
          onToggleMenu={handleToggleMenu}
          onRequestUpgrade={handleRequestUpgrade}
        />

        {effectiveOfflineReadOnly && (
          <div className="tk-offline-board-banner" role="status" aria-live="polite">
            <FiWifiOff aria-hidden="true" />
            <span>
              {offlineSavedAt
                ? t('offline.boardBannerWithDate', {
                    date: new Date(offlineSavedAt).toLocaleString(language)
                  })
                : t('offline.boardBanner')}
            </span>
          </div>
        )}

        {!effectivePublicRoute && effectiveCanWrite && boardButtonRules.length > 0 && (
          <div
            className="tk-board-automation-bar"
            role="region"
            aria-label={t('automation.boardButtonsTitle')}
          >
            <span className="tk-board-automation-bar__label">
              <FiZap aria-hidden="true" />
              <span>{t('automation.boardButtonsTitle')}</span>
            </span>
            <div className="tk-board-automation-bar__buttons">
              {boardButtonRules.map(rule => (
                <Btn
                  key={rule.id}
                  variant="secondary"
                  size="sm"
                  leftIcon={<FiZap />}
                  loading={runningRuleId === rule.id}
                  disabled={Boolean(runningRuleId)}
                  className={`tk-auto-btn--${rule.triggerConfig.buttonColor ?? 'indigo'}`}
                  onClick={() => void handleRunBoardButtonRule(rule.id)}
                >
                  {rule.triggerConfig.buttonLabel?.trim() || rule.name}
                </Btn>
              ))}
            </div>
          </div>
        )}

        {filterOpen && (
          <BoardFilterBar
            filters={filters}
            labels={labels}
            members={members}
            activeFiltersCount={activeFiltersCount}
            canFilterMine={Boolean(user?.id) && !effectivePublicRoute}
            onChangeFilters={handleChangeFilters}
            onClearFilters={handleClearFilters}
          />
        )}

        {!effectivePublicRoute &&
          !effectiveOfflineReadOnly &&
          effectiveCanWrite &&
          (undoStack.length > 0 || redoStack.length > 0 || lastRepeatableAction) && (
            <div
              className="tk-board-shortcuts-bar"
              role="region"
              aria-label={t('card.shortcuts.barAria')}
            >
              {undoStack.length > 0 && (
                <Btn
                  variant="ghost"
                  size="sm"
                  leftIcon={<FiRotateCcw />}
                  onClick={() => void handleUndoLatest()}
                >
                  {t('card.shortcuts.undoBtn')}
                </Btn>
              )}
              {redoStack.length > 0 && (
                <Btn
                  variant="ghost"
                  size="sm"
                  leftIcon={<FiRotateCw />}
                  onClick={() => void handleRedoLatest()}
                >
                  {t('card.shortcuts.redoBtn')}
                </Btn>
              )}
              {lastRepeatableAction && (
                <Btn
                  variant="secondary"
                  size="sm"
                  leftIcon={<FiRepeat />}
                  onClick={() => void handleRepeatLastAction()}
                >
                  {t('card.shortcuts.repeatBtn', { action: lastRepeatableAction.description })}
                </Btn>
              )}
            </div>
          )}

        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={handleDragStart}
          onDragEnd={event => void handleDragEnd(event)}
        >
          <div className="tk-board-stage">
            {panels.pinnedSwitcher && !effectivePublicRoute && (
              <PinnedBoardSwitcher
                currentBoardId={board.id}
                workspaces={workspaces}
                onSelectBoard={nextBoardId => navigate(`/boards/${nextBoardId}`)}
                onUnpin={() => updatePanels(prev => ({ ...prev, pinnedSwitcher: false }))}
              />
            )}

            {panels.showInbox && (
              <>
                <InboxPane
                  paneWidthClass={
                    visiblePaneCount === 1
                      ? 'tk-pane-step--full'
                      : `tk-pane-step--${panels.inboxStep}`
                  }
                  activeBoardId={board.id}
                  activeBoardTitle={board.title}
                  activeBoardLists={lists}
                  workspaces={workspaces}
                  canWriteActiveBoard={effectiveCanWrite}
                  onClose={handleCloseInboxPane}
                  onMovedToBoard={handleMovedFromInbox}
                  onScheduleToPlanner={handleScheduleInboxToPlanner}
                />

                {(panels.showPlanner || panels.showBoard) && (
                  <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label={t('kanban.pane.resizeAria', { pane: t('kanban.pane.inboxTitle') })}
                    aria-valuenow={panels.inboxStep}
                    aria-valuemin={20}
                    aria-valuemax={44}
                    tabIndex={0}
                    className="tk-pane-divider"
                    onPointerDown={event => handleResizePointerDown('inbox', event)}
                    onKeyDown={event => handleResizeKeyDown('inbox', event)}
                  >
                    <span className="tk-pane-divider__grip" aria-hidden="true" />
                  </div>
                )}
              </>
            )}

            {panels.showPlanner && (
              <>
                <PlannerPane
                  paneWidthClass={
                    visiblePaneCount === 1
                      ? 'tk-pane-step--full'
                      : `tk-pane-step--${panels.plannerStep}`
                  }
                  activeBoardId={board.id}
                  activeBoardTitle={board.title}
                  activeBoardLists={lists}
                  workspaces={workspaces}
                  canWriteActiveBoard={effectiveCanWrite}
                  stagedScheduleItem={stagedScheduleItem}
                  onClearStagedScheduleItem={handleClearStagedScheduleItem}
                  onClose={handleClosePlannerPane}
                  onRequestUpgrade={handleRequestUpgrade}
                  onCardUpdated={handlePlannerCardUpdated}
                />

                {panels.showBoard && (
                  <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label={t('kanban.pane.resizeAria', {
                      pane: t('kanban.pane.plannerTitle')
                    })}
                    aria-valuenow={panels.plannerStep}
                    aria-valuemin={20}
                    aria-valuemax={44}
                    tabIndex={0}
                    className="tk-pane-divider"
                    onPointerDown={event => handleResizePointerDown('planner', event)}
                    onKeyDown={event => handleResizeKeyDown('planner', event)}
                  >
                    <span className="tk-pane-divider__grip" aria-hidden="true" />
                  </div>
                )}
              </>
            )}

            {panels.showBoard && (
              <div className="tk-board-main-pane">
                {activeView !== 'kanban' ? (
                  <div className="tk-board-premium-view-shell">
                    {isDowngradeReadOnly && (
                      <div className="tk-downgrade-banner" role="status">
                        <PlanBadge tier="premium" />
                        <span>{t('views.downgradeReadOnlyBanner')}</span>
                      </div>
                    )}

                    {boardViewUpgradeRequired ? (
                      <div className="tk-page">
                        <Card padding="lg">
                          <EmptyState
                            icon={<FiTrello />}
                            title={t('kanban.upgrade.title')}
                            description={t('kanban.upgrade.description', {
                              feature: t(`kanban.view.${activeView}`),
                              plan: t(`plan.${boardViewUpgradeRequired}`)
                            })}
                            action={
                              <div className="tk-view-modal-actions">
                                <PlanBadge tier={boardViewUpgradeRequired} />
                                <Btn variant="secondary" onClick={() => handleSelectView('kanban')}>
                                  {t('kanban.view.kanban')}
                                </Btn>
                              </div>
                            }
                          />
                        </Card>
                      </div>
                    ) : boardViewLoading && !resolvedViewData ? (
                      <div className="tk-page">
                        <Loader label={t('common.loading')} />
                      </div>
                    ) : boardViewError && !resolvedViewData ? (
                      <div className="tk-page">
                        <Card padding="lg">
                          <EmptyState
                            icon={<FiTrello />}
                            title={t(`kanban.view.${activeView}`)}
                            description={boardViewError}
                            action={
                              <Btn variant="secondary" onClick={() => handleSelectView('kanban')}>
                                {t('kanban.view.kanban')}
                              </Btn>
                            }
                          />
                        </Card>
                      </div>
                    ) : activeView === 'timeline' && resolvedViewData ? (
                      <BoardTimelineView
                        data={resolvedViewData as TimelineViewData}
                        filteredCardIds={filteredCardIds}
                        onOpenCard={handleOpenCardUrl}
                      />
                    ) : activeView === 'calendar' && resolvedViewData ? (
                      <BoardCalendarView
                        data={resolvedViewData as CalendarViewData}
                        lists={lists}
                        canWrite={effectiveCanWrite}
                        accessMode={resolvedViewAccessMode}
                        filteredCardIds={filteredCardIds}
                        currentDate={calendarDate}
                        displayMode={calendarDisplayMode}
                        onChangeDisplayMode={setCalendarDisplayMode}
                        onNavigatePeriod={handleNavigateCalendarPeriod}
                        onResetToday={handleResetCalendarToday}
                        onOpenCard={handleOpenCardUrl}
                        onCreateCardOnDate={handleCalendarCreateCard}
                        onMoveCardDueDate={handleCalendarMoveDueDate}
                      />
                    ) : activeView === 'table' && resolvedViewData ? (
                      <BoardTableView
                        data={resolvedViewData as TableViewData}
                        filteredCardIds={filteredCardIds}
                        onOpenCard={handleOpenCardUrl}
                      />
                    ) : activeView === 'dashboard' && resolvedViewData ? (
                      <BoardDashboardView data={resolvedViewData as DashboardViewData} />
                    ) : activeView === 'map' && resolvedViewData ? (
                      <BoardMapView
                        data={resolvedViewData as MapViewData}
                        filteredCardIds={filteredCardIds}
                        onOpenCard={handleOpenCardUrl}
                      />
                    ) : null}
                  </div>
                ) : (
                  <>
                    <SortableContext items={listIds} strategy={horizontalListSortingStrategy}>
                      <div className="tk-kanban-canvas">
                        {lists.map((list, listIndex) => (
                          <KanbanListColumn
                            key={list.id}
                            list={list}
                            visibleCards={
                              filteredCardsByListId
                                ? (filteredCardsByListId.get(list.id) ?? list.cards)
                                : list.cards
                            }
                            labelsById={labelsById}
                            customFields={customFields}
                            workspaces={workspaces}
                            workspacePlanTier={workspace.planTier}
                            previousPlanTier={workspace.previousPlanTier}
                            showCardCovers={board.settings.showCardCovers}
                            isCollapsed={collapsedListIds.includes(list.id)}
                            isPinned={pinnedListIds.includes(list.id)}
                            canWrite={effectiveCanWrite}
                            hasActiveFilter={activeFiltersCount > 0}
                            focusedCardId={list.id === focusedListId ? focusedCardId : null}
                            reduceMotion={reduceMotion}
                            openAddCardSignal={listIndex === firstActiveIndex ? addCardSignal : 0}
                            onToggleCollapse={handleToggleCollapseList}
                            onTogglePin={handleTogglePinList}
                            onOpenAutomation={handleOpenAutomation}
                            onRequestUpgrade={handleRequestUpgrade}
                            onArchivedWithUndo={showUndoToast}
                            onSelectCard={handleSelectCard}
                            onFocusCard={setFocusedCardId}
                            onQuickEditCard={handleOpenQuickEdit}
                            onToggleCardDone={handleToggleCardDoneFront}
                          />
                        ))}

                        {effectiveCanWrite &&
                          (addingList ? (
                            <div className="tk-add-list-box">
                              <input
                                type="text"
                                className="tk-add-list-box__input"
                                placeholder={t('kanban.list.newListPlaceholder')}
                                maxLength={180}
                                autoFocus
                                value={newListTitle}
                                onChange={event => setNewListTitle(event.target.value)}
                                onKeyDown={event => {
                                  if (event.key === 'Enter') {
                                    event.preventDefault()
                                    void handleCreateList()
                                  } else if (event.key === 'Escape') {
                                    setAddingList(false)
                                    setNewListTitle('')
                                  }
                                }}
                              />
                              <div className="tk-list__composer-actions">
                                <Btn
                                  variant="primary"
                                  size="sm"
                                  loading={creatingList}
                                  onClick={() => void handleCreateList()}
                                >
                                  {t('kanban.list.createSubmit')}
                                </Btn>
                                <button
                                  type="button"
                                  className="tk-list__icon-btn"
                                  aria-label={t('common.cancel')}
                                  onClick={() => {
                                    setAddingList(false)
                                    setNewListTitle('')
                                  }}
                                >
                                  <FiX aria-hidden="true" />
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="tk-add-list-box__trigger"
                              onClick={() => setAddingList(true)}
                            >
                              <FiPlus aria-hidden="true" />
                              <span>{t('kanban.list.addList')}</span>
                            </button>
                          ))}
                      </div>
                    </SortableContext>

                    <DragOverlay>
                      {activeDragCard ? (
                        <KanbanCardPreview
                          card={activeDragCard}
                          labelsById={labelsById}
                          showCardCovers={board.settings.showCardCovers}
                          canWrite={false}
                          isOverlay
                        />
                      ) : activeDragList ? (
                        <KanbanListColumn
                          list={activeDragList}
                          visibleCards={activeDragList.cards}
                          labelsById={labelsById}
                          customFields={customFields}
                          workspaces={workspaces}
                          workspacePlanTier={workspace.planTier}
                          previousPlanTier={workspace.previousPlanTier}
                          showCardCovers={board.settings.showCardCovers}
                          isCollapsed={false}
                          isPinned={false}
                          canWrite={false}
                          isOverlay
                          onToggleCollapse={noop}
                          onTogglePin={noop}
                          onOpenAutomation={noop}
                          onRequestUpgrade={noop}
                          onArchivedWithUndo={noop}
                        />
                      ) : null}
                    </DragOverlay>
                  </>
                )}
              </div>
            )}

            {!effectivePublicRoute && (
              <BoardMenuDrawer
                open={menuOpen}
                initialSection={menuSection}
                automationPreset={automationPreset}
                highlightedActivityId={highlightedActivityId}
                board={board}
                workspace={workspace}
                workspaces={workspaces}
                admins={admins}
                labels={labels}
                customFields={customFields}
                customFieldsReadOnly={customFieldsReadOnly}
                stickers={stickers}
                isWatching={isWatching}
                isMuted={isMuted}
                canWrite={effectiveCanWrite}
                canManageBoard={effectiveCanManageBoard}
                readOnly={effectiveReadOnly}
                offlineReadOnly={effectiveOfflineReadOnly}
                onClose={() => setMenuOpen(false)}
                onOpenCopyModal={() => setCopyOpen(true)}
                onOpenTemplateModal={() => setTemplateOpen(true)}
                onOpenShareModal={() => setShareOpen(true)}
                onRequestCloseBoard={() => setCloseConfirmOpen(true)}
                onRequestUpgrade={handleRequestUpgrade}
              />
            )}
          </div>
        </DndContext>

        <BoardBottomBar
          workspaceId={workspace.id}
          panels={panels}
          isPublicRoute={effectivePublicRoute}
          onToggleSwitcherModal={() => setSwitcherModalOpen(true)}
          onTogglePinnedSwitcher={() =>
            updatePanels(prev => ({ ...prev, pinnedSwitcher: !prev.pinnedSwitcher }))
          }
          onTogglePanel={handleTogglePanel}
          onOpenWorkspaceViews={() => navigate(`/workspaces/${workspace.id}/views`)}
        />
      </div>

      {!effectivePublicRoute && (
        <>
          <BoardShareModal
            open={shareOpen}
            board={board}
            members={members}
            workspaceMembers={workspaces.find(ws => ws.id === board.workspaceId) ?? null}
            canManageBoard={effectiveCanManageBoard}
            onClose={() => setShareOpen(false)}
          />

          <BoardCopyModal
            open={copyOpen}
            board={board}
            workspaces={workspaces}
            onClose={() => setCopyOpen(false)}
            onCopied={newBoardId => navigate(`/boards/${newBoardId}`)}
          />

          <BoardTemplateModal
            open={templateOpen}
            board={board}
            workspace={workspace}
            onClose={() => setTemplateOpen(false)}
            onRequestUpgrade={handleRequestUpgrade}
          />

          <QuickBoardSwitcherModal
            open={switcherModalOpen}
            onClose={() => setSwitcherModalOpen(false)}
            onSelectBoard={nextBoardId => {
              setSwitcherModalOpen(false)
              navigate(`/boards/${nextBoardId}`)
            }}
          />

          <ConfirmDialog
            open={closeConfirmOpen}
            title={t('kanban.close.title')}
            description={t('kanban.close.description')}
            confirmLabel={t('kanban.close.confirm')}
            cancelLabel={t('common.cancel')}
            closeLabel={t('common.close')}
            tone="danger"
            loading={closingBoard}
            onConfirm={() => void handleConfirmCloseBoard()}
            onCancel={() => setCloseConfirmOpen(false)}
          />
        </>
      )}

      {quickEditCardId && findBoardCardById(quickEditCardId) && (
        <QuickCardActionsPopover
          card={findBoardCardById(quickEditCardId) as BoardFullCardItem}
          boardLabels={labels}
          boardMembers={members}
          lists={lists}
          canWrite={effectiveCanWrite}
          initialFocus={quickEditFocus}
          onClose={handleCloseQuickEdit}
          onOpenFullCard={handleSelectCard}
          onCardArchived={(archivedCard, activityId) => {
            handleRecordUndo({
              id: `archive-${archivedCard.id}-${Date.now()}`,
              activityId,
              type: 'archive_card',
              cardId: archivedCard.id,
              label: t('kanban.undo.cardArchived')
            })
          }}
          onCardMoved={(movedCard, targetListId, activityId) => {
            handleRecordUndo({
              id: `move-${movedCard.id}-${Date.now()}`,
              activityId,
              type: 'move_card',
              cardId: movedCard.id,
              previousListId: movedCard.listId,
              previousPosition: movedCard.position,
              targetListId,
              label: t('kanban.undo.cardMoved')
            })
          }}
          onRecordRepeatable={handleRecordRepeatable}
        />
      )}

      <CardDetailModal
        open={Boolean(cardId)}
        cardId={cardId ?? null}
        boardId={board.id}
        isPublicRoute={effectivePublicRoute}
        offlineReadOnly={effectiveOfflineReadOnly}
        lists={lists}
        boardLabels={labels}
        boardMembers={members}
        customFields={customFields}
        stickers={stickers}
        activityItems={activityItems}
        workspaces={workspaces}
        workspaceId={workspace.id}
        workspacePlanTier={workspace.planTier}
        initialAddTab={modalInitialAddTab}
        addTabSignal={modalAddTabSignal}
        focusTitleSignal={modalFocusTitleSignal}
        onClose={handleCloseCardModal}
        onOpenAutomation={handleOpenAutomation}
        onRequestUpgrade={handleRequestUpgrade}
        onRecordUndo={handleRecordUndo}
        onRecordRepeatable={handleRecordRepeatable}
        onNavigateToCard={handleOpenCardUrl}
      />

      <Modal
        open={Boolean(upgradeNotice)}
        onClose={() => setUpgradeNotice(null)}
        title={t('kanban.upgrade.title')}
        closeLabel={t('common.close')}
        size="sm"
      >
        <div className="tk-modal-stack">
          {upgradeNotice && (
            <>
              <PlanBadge tier={upgradeNotice.requiredPlan} />
              <p className="tk-dock-pane__hint">
                {t('kanban.upgrade.description', {
                  feature: upgradeNotice.featureName,
                  plan: t(`plan.${upgradeNotice.requiredPlan}`)
                })}
              </p>
              <div className="tk-board-drawer__item-row">
                <Btn variant="secondary" onClick={() => setUpgradeNotice(null)}>
                  {t('common.close')}
                </Btn>
              </div>
            </>
          )}
        </div>
      </Modal>
    </div>
  )
}
