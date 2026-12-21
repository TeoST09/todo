import { useEffect, useMemo, useState } from 'react'
import { FiExternalLink, FiFilter, FiRotateCcw } from 'react-icons/fi'
import { Link } from 'react-router-dom'
import { toast } from 'react-toastify'
import { Badge } from '@/components/General/Badge'
import { Btn } from '@/components/General/Btn'
import { Card } from '@/components/General/Card'
import { EmptyState } from '@/components/General/EmptyState'
import { Loader } from '@/components/General/Loader'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import { undoKanbanActivity } from '@/store/slices/kanbanSlice'
import { fetchGlobalActivity } from '@/store/slices/settingsAdminSlice'
import { fetchWorkspaces } from '@/store/slices/workspaceSlice'
import type {
  ActorSelectOption,
  BoardCatalogOption,
  GlobalActivityBoardMetaMap,
  GlobalActivityFilterState,
  GlobalActivityScope,
  WorkspaceSelectOption
} from '@/types/realtimeAdminSettings'
import { formatShortDate } from '@/utils/mixins'

const activityActionTypes = [
  'card.created',
  'card.moved',
  'card.commented',
  'card.marked_done',
  'card.marked_undone',
  'card.archived',
  'card.restored',
  'list.created',
  'list.archived',
  'board.updated',
  'automation.created'
]

const undoableActionTypes = [
  'card.moved',
  'card.archived',
  'list.archived',
  'card.marked_done',
  'card.marked_undone',
  'move_card',
  'archive_card',
  'archive_list',
  'toggle_card_done'
]

const defaultFilters: GlobalActivityFilterState = {
  scope: 'all',
  workspaceId: '',
  boardId: '',
  actorId: '',
  actionType: '',
  fromDate: '',
  toDate: '',
  onlyComments: false
}

export const SettingsActivity = () => {
  const dispatch = useAppDispatch()
  const { t, language } = useTranslate()

  const currentUser = useAppSelector(state => state.auth.user)
  const workspaces = useAppSelector(state => state.workspaces.workspaces)
  const workspacesLoaded = useAppSelector(state => state.workspaces.workspacesLoaded)
  const items = useAppSelector(state => state.settingsAdmin.globalActivityItems)
  const total = useAppSelector(state => state.settingsAdmin.globalActivityTotal)
  const loading = useAppSelector(state => state.settingsAdmin.globalActivityLoading)

  const [filters, setFilters] = useState<GlobalActivityFilterState>(defaultFilters)
  const [undoingId, setUndoingId] = useState<string | null>(null)

  useEffect(() => {
    if (!workspacesLoaded) {
      void dispatch(fetchWorkspaces())
    }
  }, [dispatch, workspacesLoaded])

  const workspaceOptions = useMemo<WorkspaceSelectOption[]>(
    () => workspaces.map(ws => ({ id: ws.id, name: ws.name })),
    [workspaces]
  )

  const boardCatalog = useMemo<BoardCatalogOption[]>(() => {
    const entries: BoardCatalogOption[] = []
    for (const ws of workspaces) {
      for (const board of ws.boards) {
        if (!board.isTemplate) {
          entries.push({
            boardId: board.id,
            boardTitle: board.title,
            workspaceId: ws.id,
            workspaceName: ws.name
          })
        }
      }
    }
    return entries
  }, [workspaces])

  const filteredBoardOptions = useMemo<BoardCatalogOption[]>(() => {
    if (!filters.workspaceId) {
      return boardCatalog
    }
    return boardCatalog.filter(item => item.workspaceId === filters.workspaceId)
  }, [boardCatalog, filters.workspaceId])

  const targetBoardIds = useMemo<string[]>(() => {
    if (filters.boardId) {
      return [filters.boardId]
    }
    return filteredBoardOptions.map(item => item.boardId)
  }, [filteredBoardOptions, filters.boardId])

  const boardMetaById = useMemo<GlobalActivityBoardMetaMap>(
    () =>
      boardCatalog.reduce<GlobalActivityBoardMetaMap>((acc, item) => {
        acc[item.boardId] = {
          boardTitle: item.boardTitle,
          workspaceName: item.workspaceName
        }
        return acc
      }, {}),
    [boardCatalog]
  )

  const actorOptions = useMemo<ActorSelectOption[]>(() => {
    const map = new Map<string, ActorSelectOption>()
    if (currentUser) {
      map.set(currentUser.id, { id: currentUser.id, fullName: currentUser.fullName })
    }
    for (const item of items) {
      if (item.actor?.id && !map.has(item.actor.id)) {
        map.set(item.actor.id, { id: item.actor.id, fullName: item.actor.fullName })
      }
    }
    return Array.from(map.values())
  }, [currentUser, items])

  useEffect(() => {
    if (targetBoardIds.length === 0) {
      return undefined
    }
    const effectiveActorId =
      filters.scope === 'mine' ? (currentUser?.id ?? undefined) : filters.actorId || undefined
    const fromIso = filters.fromDate ? `${filters.fromDate}T00:00:00.000Z` : undefined
    const toIso = filters.toDate ? `${filters.toDate}T23:59:59.999Z` : undefined

    const request = dispatch(
      fetchGlobalActivity({
        boardIds: targetBoardIds,
        boardMetaById,
        actorId: effectiveActorId,
        actionType: filters.actionType || undefined,
        from: fromIso,
        to: toIso,
        onlyComments: filters.onlyComments,
        limitPerBoard: 25
      })
    )

    return () => {
      request.abort()
    }
  }, [
    boardMetaById,
    currentUser?.id,
    dispatch,
    filters.actionType,
    filters.actorId,
    filters.fromDate,
    filters.onlyComments,
    filters.scope,
    filters.toDate,
    targetBoardIds
  ])

  const handleScopeChange = (nextScope: GlobalActivityScope) => {
    setFilters(prev => ({
      ...prev,
      scope: nextScope,
      actorId: nextScope === 'mine' ? (currentUser?.id ?? '') : ''
    }))
  }

  const handleUndo = async (activityId: string) => {
    setUndoingId(activityId)
    const result = await dispatch(undoKanbanActivity(activityId))
    setUndoingId(null)
    if (undoKanbanActivity.fulfilled.match(result)) {
      toast.success(t('kanban.undo.success'))
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const hasActiveFilters =
    filters.scope !== 'all' ||
    Boolean(filters.workspaceId) ||
    Boolean(filters.boardId) ||
    Boolean(filters.actorId) ||
    Boolean(filters.actionType) ||
    Boolean(filters.fromDate) ||
    Boolean(filters.toDate) ||
    filters.onlyComments

  return (
    <div className="tk-page tk-activity-page">
      <header className="tk-view-page-header">
        <div>
          <h1 className="tk-view-page-header__title">{t('activityPage.title')}</h1>
          <p className="tk-view-page-header__subtitle">{t('activityPage.subtitle')}</p>
        </div>
        <div className="tk-view-page-header__actions">
          <div
            className="tk-settings-segmented"
            role="group"
            aria-label={t('activityPage.scopeAria')}
          >
            <button
              type="button"
              className={[
                'tk-settings-segmented__btn',
                filters.scope === 'all' ? 'tk-settings-segmented__btn--active' : ''
              ]
                .filter(Boolean)
                .join(' ')}
              aria-pressed={filters.scope === 'all'}
              onClick={() => handleScopeChange('all')}
            >
              {t('activityPage.scopeAll')}
            </button>
            <button
              type="button"
              className={[
                'tk-settings-segmented__btn',
                filters.scope === 'mine' ? 'tk-settings-segmented__btn--active' : ''
              ]
                .filter(Boolean)
                .join(' ')}
              aria-pressed={filters.scope === 'mine'}
              onClick={() => handleScopeChange('mine')}
            >
              {t('activityPage.scopeMine')}
            </button>
          </div>
        </div>
      </header>

      <Card padding="md" className="tk-activity-filters-card">
        <div className="tk-activity-filters-grid">
          <div className="tk-view-field">
            <label htmlFor="activity-workspace" className="tk-view-field__label">
              {t('activityPage.workspaceLabel')}
            </label>
            <select
              id="activity-workspace"
              className="tk-settings-select"
              value={filters.workspaceId}
              onChange={event =>
                setFilters(prev => ({
                  ...prev,
                  workspaceId: event.target.value,
                  boardId: ''
                }))
              }
            >
              <option value="">{t('activityPage.allWorkspaces')}</option>
              {workspaceOptions.map(ws => (
                <option key={ws.id} value={ws.id}>
                  {ws.name}
                </option>
              ))}
            </select>
          </div>

          <div className="tk-view-field">
            <label htmlFor="activity-board" className="tk-view-field__label">
              {t('activityPage.boardLabel')}
            </label>
            <select
              id="activity-board"
              className="tk-settings-select"
              value={filters.boardId}
              onChange={event =>
                setFilters(prev => ({
                  ...prev,
                  boardId: event.target.value
                }))
              }
            >
              <option value="">{t('activityPage.allBoards')}</option>
              {filteredBoardOptions.map(board => (
                <option key={board.boardId} value={board.boardId}>
                  {board.boardTitle}
                </option>
              ))}
            </select>
          </div>

          <div className="tk-view-field">
            <label htmlFor="activity-actor" className="tk-view-field__label">
              {t('activityPage.actorLabel')}
            </label>
            <select
              id="activity-actor"
              className="tk-settings-select"
              aria-label={t('activity.filter.actorAria')}
              disabled={filters.scope === 'mine'}
              value={filters.scope === 'mine' ? (currentUser?.id ?? '') : filters.actorId}
              onChange={event =>
                setFilters(prev => ({
                  ...prev,
                  actorId: event.target.value
                }))
              }
            >
              <option value="">{t('activity.filter.allActors')}</option>
              {actorOptions.map(actor => (
                <option key={actor.id} value={actor.id}>
                  {actor.fullName}
                </option>
              ))}
            </select>
          </div>

          <div className="tk-view-field">
            <label htmlFor="activity-action" className="tk-view-field__label">
              {t('activityPage.actionLabel')}
            </label>
            <select
              id="activity-action"
              className="tk-settings-select"
              aria-label={t('activity.filter.actionAria')}
              value={filters.actionType}
              onChange={event =>
                setFilters(prev => ({
                  ...prev,
                  actionType: event.target.value
                }))
              }
            >
              <option value="">{t('activity.filter.allActions')}</option>
              {activityActionTypes.map(actionKey => (
                <option key={actionKey} value={actionKey}>
                  {t(`activity.actionType.${actionKey}`)}
                </option>
              ))}
            </select>
          </div>

          <div className="tk-view-field">
            <label htmlFor="activity-from-date" className="tk-view-field__label">
              {t('activityPage.fromDateLabel')}
            </label>
            <input
              id="activity-from-date"
              type="date"
              className="tk-settings-input"
              aria-label={t('activity.filter.fromDateAria')}
              value={filters.fromDate}
              onChange={event => setFilters(prev => ({ ...prev, fromDate: event.target.value }))}
            />
          </div>

          <div className="tk-view-field">
            <label htmlFor="activity-to-date" className="tk-view-field__label">
              {t('activityPage.toDateLabel')}
            </label>
            <input
              id="activity-to-date"
              type="date"
              className="tk-settings-input"
              aria-label={t('activity.filter.toDateAria')}
              value={filters.toDate}
              onChange={event => setFilters(prev => ({ ...prev, toDate: event.target.value }))}
            />
          </div>
        </div>

        <div className="tk-activity-filters-footer">
          <label className="tk-settings-checkbox-inline">
            <input
              type="checkbox"
              checked={filters.onlyComments}
              onChange={event =>
                setFilters(prev => ({ ...prev, onlyComments: event.target.checked }))
              }
            />
            <span>{t('activityPage.onlyComments')}</span>
          </label>

          <div className="tk-activity-filters-footer__meta">
            <span className="tk-settings-helper">
              {t('activityPage.resultsCount', { count: items.length, total })}
            </span>
            {hasActiveFilters && (
              <Btn
                type="button"
                variant="ghost"
                size="sm"
                leftIcon={<FiFilter />}
                onClick={() => setFilters(defaultFilters)}
              >
                {t('activity.filter.clear')}
              </Btn>
            )}
          </div>
        </div>
      </Card>

      {loading && items.length === 0 ? (
        <Card padding="lg">
          <Loader label={t('common.loading')} />
        </Card>
      ) : targetBoardIds.length === 0 || items.length === 0 ? (
        <Card padding="lg">
          <EmptyState
            title={t('activityPage.emptyTitle')}
            description={t('activityPage.emptyDescription')}
          />
        </Card>
      ) : (
        <ul className="tk-activity-timeline">
          {items.map(item => {
            const canUndoItem = undoableActionTypes.includes(item.actionType) && !item.undoneAt
            const actionLabelKey = `activity.actionType.${item.actionType}`
            const translatedAction = t(actionLabelKey)
            const displayAction =
              translatedAction === actionLabelKey ? item.actionType : translatedAction

            return (
              <li key={item.id} className="tk-activity-entry">
                <div className="tk-activity-entry__main">
                  <div className="tk-activity-entry__header">
                    <strong>{item.actor?.fullName ?? t('brand.name')}</strong>
                    <Badge tone="neutral" size="sm">
                      {displayAction}
                    </Badge>
                    {item.undoneAt && (
                      <Badge tone="warning" size="sm">
                        {t('kanban.undo.undoneBadge')}
                      </Badge>
                    )}
                    <span className="tk-settings-helper">
                      {item.workspaceName} · {item.boardTitle}
                    </span>
                  </div>

                  <p className="tk-activity-entry__summary">{item.summary}</p>

                  <span className="tk-settings-helper">
                    {formatShortDate(item.createdAt, language)}
                  </span>
                </div>

                <div className="tk-activity-entry__actions">
                  {canUndoItem && (
                    <Btn
                      type="button"
                      variant="ghost"
                      size="sm"
                      leftIcon={<FiRotateCcw />}
                      loading={undoingId === item.id}
                      onClick={() => void handleUndo(item.id)}
                    >
                      {t('kanban.undo.action')}
                    </Btn>
                  )}
                  {item.boardId && (
                    <Link
                      to={`/boards/${item.boardId}?activity=${item.id}`}
                      className="tk-btn tk-btn--secondary tk-btn--sm tk-activity-entry__link"
                    >
                      <span>{t('activityPage.openBoardActivity')}</span>
                      <FiExternalLink aria-hidden="true" />
                    </Link>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
