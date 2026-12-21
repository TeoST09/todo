import { useCallback, useEffect, useMemo, useState } from 'react'
import { FiCalendar, FiLock, FiTable } from 'react-icons/fi'
import { useNavigate, useParams } from 'react-router-dom'
import { Btn } from '@/components/General/Btn'
import { Card } from '@/components/General/Card'
import { EmptyState } from '@/components/General/EmptyState'
import { Loader } from '@/components/General/Loader'
import { PlanBadge } from '@/components/General/PlanBadge'
import { BoardCalendarView } from '@/components/Views/BoardCalendarView'
import { BoardTableView } from '@/components/Views/BoardTableView'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import { clearWorkspaceViewState, fetchWorkspaceView } from '@/store/slices/viewsAndSearchSlice'
import { fetchWorkspaces } from '@/store/slices/workspaceSlice'
import type {
  CalendarDisplayMode,
  CalendarViewData,
  TableViewData,
  WorkspaceViewType
} from '@/types/viewsAndSearch'
import type { WorkspaceRouteParams } from '@/types/workspace'
import { isPlanAtLeast } from '@/utils/kanbanPalette'
import { getCalendarRangeParams } from '@/utils/viewsAndSearchHelpers'

const noopAsync = async () => undefined

export const WorkspaceViewsIndex = () => {
  const { workspaceId } = useParams<WorkspaceRouteParams>()
  const { t } = useTranslate()
  const dispatch = useAppDispatch()
  const navigate = useNavigate()

  const workspaces = useAppSelector(state => state.workspaces.workspaces)
  const workspacesLoaded = useAppSelector(state => state.workspaces.workspacesLoaded)
  const workspaceView = useAppSelector(state => state.viewsAndSearch.workspaceView)
  const workspaceViewLoading = useAppSelector(state => state.viewsAndSearch.workspaceViewLoading)
  const workspaceViewError = useAppSelector(state => state.viewsAndSearch.workspaceViewError)
  const workspaceViewUpgradeRequired = useAppSelector(
    state => state.viewsAndSearch.workspaceViewUpgradeRequired
  )

  const [viewType, setViewType] = useState<WorkspaceViewType>('table')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [calendarDate, setCalendarDate] = useState(() => new Date())
  const [calendarMode, setCalendarMode] = useState<CalendarDisplayMode>('month')

  const workspace = useMemo(
    () => workspaces.find(item => item.id === workspaceId) ?? null,
    [workspaceId, workspaces]
  )

  const hasPremiumAccess = workspace ? isPlanAtLeast(workspace.planTier, 'premium') : true
  const hadPremiumAccess =
    workspace?.previousPlanTier !== null &&
    workspace?.previousPlanTier !== undefined &&
    isPlanAtLeast(workspace.previousPlanTier, 'premium')
  const canQueryViews = hasPremiumAccess || hadPremiumAccess

  useEffect(() => {
    if (!workspacesLoaded) {
      void dispatch(fetchWorkspaces())
    }
  }, [dispatch, workspacesLoaded])

  useEffect(() => {
    if (!workspaceId || !canQueryViews) {
      return
    }
    const calendarRange =
      viewType === 'calendar' ? getCalendarRangeParams(calendarDate, calendarMode) : {}
    const from = fromDate ? new Date(`${fromDate}T00:00:00.000Z`).toISOString() : calendarRange.from
    const to = toDate ? new Date(`${toDate}T23:59:59.999Z`).toISOString() : calendarRange.to

    const request = dispatch(
      fetchWorkspaceView({
        workspaceId,
        viewType,
        from,
        to
      })
    )
    return () => {
      request.abort()
      dispatch(clearWorkspaceViewState())
    }
  }, [calendarDate, calendarMode, canQueryViews, dispatch, fromDate, toDate, viewType, workspaceId])

  const handleOpenCard = useCallback(
    (cardId: string, cardBoardId?: string) => {
      if (cardBoardId) {
        navigate(`/boards/${cardBoardId}/cards/${cardId}`)
        return
      }
      if (workspaceView?.viewType === 'calendar') {
        const calendarData = workspaceView.data as CalendarViewData
        const hit = calendarData.items.find(item => item.cardId === cardId)
        if (hit) {
          navigate(`/boards/${hit.boardId}/cards/${cardId}`)
        }
      }
    },
    [navigate, workspaceView]
  )

  const handleResetCalendarToday = useCallback(() => {
    setCalendarDate(new Date())
  }, [])

  const handleNavigateCalendarPeriod = useCallback(
    (direction: -1 | 1) => {
      setCalendarDate(prev => {
        const next = new Date(prev)
        if (calendarMode === 'week') {
          next.setDate(next.getDate() + direction * 7)
        } else {
          next.setMonth(next.getMonth() + direction)
        }
        return next
      })
    },
    [calendarMode]
  )

  const isUpgradeBlocked = Boolean(workspaceViewUpgradeRequired) || (workspace && !canQueryViews)
  const isReadOnlyAccess = workspaceView?.accessMode === 'read_only'

  return (
    <div className="tk-page tk-workspace-views-page">
      <header className="tk-view-page-header">
        <div>
          <h1 className="tk-view-page-header__title">
            {workspace
              ? t('workspaceViews.titleWithWorkspace', { name: workspace.name })
              : t('workspaceViews.title')}
          </h1>
          <p className="tk-view-page-header__subtitle">{t('workspaceViews.subtitle')}</p>
        </div>

        <div className="tk-view-page-header__actions">
          <PlanBadge tier={workspaceView?.requiredPlan ?? 'premium'} />
        </div>
      </header>

      <div className="tk-workspace-views-controls">
        <div className="tk-views-tabs" role="tablist" aria-label={t('workspaceViews.tabsAria')}>
          <button
            type="button"
            role="tab"
            aria-selected={viewType === 'table'}
            className={viewType === 'table' ? 'tk-views-tab tk-views-tab--active' : 'tk-views-tab'}
            onClick={() => setViewType('table')}
          >
            <FiTable aria-hidden="true" />
            <span>{t('kanban.view.table')}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={viewType === 'calendar'}
            className={
              viewType === 'calendar' ? 'tk-views-tab tk-views-tab--active' : 'tk-views-tab'
            }
            onClick={() => setViewType('calendar')}
          >
            <FiCalendar aria-hidden="true" />
            <span>{t('kanban.view.calendar')}</span>
          </button>
        </div>

        <div className="tk-workspace-views-dates">
          <label className="tk-view-field tk-view-field--inline">
            <span className="tk-view-field__label">{t('workspaceViews.fromDate')}</span>
            <input
              type="date"
              className="tk-board-filterbar__select"
              value={fromDate}
              onChange={event => setFromDate(event.target.value)}
            />
          </label>
          <label className="tk-view-field tk-view-field--inline">
            <span className="tk-view-field__label">{t('workspaceViews.toDate')}</span>
            <input
              type="date"
              className="tk-board-filterbar__select"
              value={toDate}
              onChange={event => setToDate(event.target.value)}
            />
          </label>
          {(fromDate || toDate) && (
            <Btn
              variant="ghost"
              size="sm"
              onClick={() => {
                setFromDate('')
                setToDate('')
              }}
            >
              {t('kanban.filter.clear')}
            </Btn>
          )}
        </div>
      </div>

      {isReadOnlyAccess && (
        <div className="tk-downgrade-banner" role="status">
          <PlanBadge tier="premium" />
          <span>{t('views.downgradeReadOnlyBanner')}</span>
        </div>
      )}

      {isUpgradeBlocked ? (
        <Card padding="lg">
          <EmptyState
            icon={<FiLock />}
            title={t('kanban.upgrade.title')}
            description={t('kanban.upgrade.description', {
              feature: t('workspaceViews.title'),
              plan: t(`plan.${workspaceViewUpgradeRequired ?? 'premium'}`)
            })}
            action={
              <Btn variant="secondary" onClick={() => navigate('/boards')}>
                {t('workspaceViews.backToBoards')}
              </Btn>
            }
          />
        </Card>
      ) : workspaceViewLoading ? (
        <Loader label={t('common.loading')} />
      ) : workspaceViewError ? (
        <Card padding="md">
          <p className="tk-view-error">{workspaceViewError}</p>
        </Card>
      ) : workspaceView?.viewType === 'table' ? (
        <BoardTableView
          data={workspaceView.data as TableViewData}
          filteredCardIds={null}
          showBoardColumn
          onOpenCard={handleOpenCard}
        />
      ) : workspaceView?.viewType === 'calendar' ? (
        <BoardCalendarView
          data={workspaceView.data as CalendarViewData}
          lists={[]}
          canWrite={false}
          accessMode="read_only"
          filteredCardIds={null}
          currentDate={calendarDate}
          displayMode={calendarMode}
          onChangeDisplayMode={setCalendarMode}
          onNavigatePeriod={handleNavigateCalendarPeriod}
          onResetToday={handleResetCalendarToday}
          onOpenCard={handleOpenCard}
          onCreateCardOnDate={noopAsync}
          onMoveCardDueDate={noopAsync}
        />
      ) : null}
    </div>
  )
}
