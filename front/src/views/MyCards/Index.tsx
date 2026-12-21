import { useEffect, useMemo, useState } from 'react'
import { FiCheckCircle, FiCheckSquare, FiLayers } from 'react-icons/fi'
import { useNavigate } from 'react-router-dom'
import { Badge } from '@/components/General/Badge'
import { Btn } from '@/components/General/Btn'
import { Card } from '@/components/General/Card'
import { EmptyState } from '@/components/General/EmptyState'
import { Loader } from '@/components/General/Loader'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import { fetchMyCards, fetchMyChecklistItems } from '@/store/slices/viewsAndSearchSlice'
import { fetchWorkspaces } from '@/store/slices/workspaceSlice'
import type { DueFilterType, MyCardsTab } from '@/types/viewsAndSearch'
import { resolveLabelColorClass } from '@/utils/kanbanPalette'

const pageSize = 25

export const MyCardsIndex = () => {
  const { t } = useTranslate()
  const dispatch = useAppDispatch()
  const navigate = useNavigate()

  const workspaces = useAppSelector(state => state.workspaces.workspaces)
  const workspacesLoaded = useAppSelector(state => state.workspaces.workspacesLoaded)
  const language = useAppSelector(state => state.ui.language)

  const myCards = useAppSelector(state => state.viewsAndSearch.myCards)
  const myCardsTotal = useAppSelector(state => state.viewsAndSearch.myCardsTotal)
  const myCardsLoading = useAppSelector(state => state.viewsAndSearch.myCardsLoading)
  const myCardsError = useAppSelector(state => state.viewsAndSearch.myCardsError)

  const myChecklistItems = useAppSelector(state => state.viewsAndSearch.myChecklistItems)
  const myChecklistLoading = useAppSelector(state => state.viewsAndSearch.myChecklistLoading)
  const myChecklistError = useAppSelector(state => state.viewsAndSearch.myChecklistError)

  const [activeTab, setActiveTab] = useState<MyCardsTab>('cards')
  const [workspaceId, setWorkspaceId] = useState('')
  const [dueFilter, setDueFilter] = useState<DueFilterType | ''>('')
  const [onlyIncomplete, setOnlyIncomplete] = useState(true)
  const [offset, setOffset] = useState(0)
  const [includeCompletedChecklist, setIncludeCompletedChecklist] = useState(false)

  const dateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'es-ES', {
        month: 'short',
        day: 'numeric'
      }),
    [language]
  )

  useEffect(() => {
    if (!workspacesLoaded) {
      void dispatch(fetchWorkspaces())
    }
  }, [dispatch, workspacesLoaded])

  useEffect(() => {
    if (activeTab !== 'cards') {
      return
    }
    const request = dispatch(
      fetchMyCards({
        workspaceId: workspaceId || undefined,
        dueFilter: dueFilter || undefined,
        onlyIncomplete,
        limit: pageSize,
        offset
      })
    )
    return () => {
      request.abort()
    }
  }, [activeTab, dispatch, dueFilter, offset, onlyIncomplete, workspaceId])

  useEffect(() => {
    if (activeTab !== 'checklist') {
      return
    }
    const request = dispatch(
      fetchMyChecklistItems({
        includeCompleted: includeCompletedChecklist,
        limit: 50,
        offset: 0
      })
    )
    return () => {
      request.abort()
    }
  }, [activeTab, dispatch, includeCompletedChecklist])

  const hasNextPage = offset + pageSize < myCardsTotal
  const hasPrevPage = offset > 0

  return (
    <div className="tk-page tk-my-cards-page">
      <header className="tk-view-page-header">
        <div>
          <h1 className="tk-view-page-header__title">{t('myCards.title')}</h1>
          <p className="tk-view-page-header__subtitle">{t('myCards.subtitle')}</p>
        </div>
      </header>

      <div className="tk-views-tabs" role="tablist" aria-label={t('myCards.tabsAria')}>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'cards'}
          className={activeTab === 'cards' ? 'tk-views-tab tk-views-tab--active' : 'tk-views-tab'}
          onClick={() => setActiveTab('cards')}
        >
          <FiLayers aria-hidden="true" />
          <span>{t('myCards.tabCards')}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'checklist'}
          className={
            activeTab === 'checklist' ? 'tk-views-tab tk-views-tab--active' : 'tk-views-tab'
          }
          onClick={() => setActiveTab('checklist')}
        >
          <FiCheckSquare aria-hidden="true" />
          <span>{t('myCards.tabChecklist')}</span>
        </button>
      </div>

      {activeTab === 'cards' ? (
        <div className="tk-my-cards-panel">
          <Card padding="md" className="tk-my-cards-filters">
            <div className="tk-my-cards-filters__row">
              <label className="tk-view-field">
                <span className="tk-view-field__label">{t('search.workspaceLabel')}</span>
                <select
                  className="tk-board-filterbar__select"
                  value={workspaceId}
                  onChange={event => {
                    setWorkspaceId(event.target.value)
                    setOffset(0)
                  }}
                >
                  <option value="">{t('search.allWorkspaces')}</option>
                  {workspaces.map(ws => (
                    <option key={ws.id} value={ws.id}>
                      {ws.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="tk-view-field">
                <span className="tk-view-field__label">{t('search.dueLabel')}</span>
                <select
                  className="tk-board-filterbar__select"
                  value={dueFilter}
                  onChange={event => {
                    setDueFilter(event.target.value as DueFilterType | '')
                    setOffset(0)
                  }}
                >
                  <option value="">{t('kanban.filter.dueAll')}</option>
                  <option value="overdue">{t('kanban.filter.dueOverdue')}</option>
                  <option value="today">{t('kanban.filter.dueToday')}</option>
                  <option value="week">{t('kanban.filter.dueWeek')}</option>
                  <option value="none">{t('kanban.filter.dueNone')}</option>
                </select>
              </label>

              <label className="tk-board-filterbar__toggle">
                <input
                  type="checkbox"
                  checked={onlyIncomplete}
                  onChange={event => {
                    setOnlyIncomplete(event.target.checked)
                    setOffset(0)
                  }}
                />
                <span>{t('myCards.onlyIncomplete')}</span>
              </label>
            </div>
          </Card>

          {myCardsLoading && <Loader label={t('common.loading')} />}

          {myCardsError && (
            <Card padding="md">
              <p className="tk-view-error">{myCardsError}</p>
            </Card>
          )}

          {!myCardsLoading && !myCardsError && myCards.length === 0 && (
            <Card padding="lg">
              <EmptyState
                icon={<FiLayers />}
                title={t('myCards.cardsEmptyTitle')}
                description={t('myCards.cardsEmptyDescription')}
              />
            </Card>
          )}

          {!myCardsLoading && myCards.length > 0 && (
            <>
              <div className="tk-search-results-list">
                {myCards.map(card => (
                  <button
                    key={card.id}
                    type="button"
                    className="tk-search-hit-card"
                    onClick={() => navigate(`/boards/${card.boardId}/cards/${card.id}`)}
                  >
                    <div className="tk-search-hit-card__head">
                      <strong>{card.title}</strong>
                      <div className="tk-search-hit-card__badges">
                        {card.isDone && (
                          <Badge tone="success" size="sm">
                            <FiCheckCircle aria-hidden="true" />
                            <span>{t('views.statusDone')}</span>
                          </Badge>
                        )}
                        {card.dueDate && (
                          <Badge tone="info" size="sm">
                            {dateFormatter.format(new Date(card.dueDate))}
                          </Badge>
                        )}
                      </div>
                    </div>
                    <span className="tk-search-hit-card__meta">
                      {card.workspaceName} · {card.boardTitle} · {card.listTitle}
                    </span>
                    {card.labels.length > 0 && (
                      <div className="tk-search-hit-card__labels">
                        {card.labels.map(label => (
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

              {myCardsTotal > pageSize && (
                <div className="tk-pagination-bar">
                  <Btn
                    variant="secondary"
                    size="sm"
                    disabled={!hasPrevPage}
                    onClick={() => setOffset(prev => Math.max(0, prev - pageSize))}
                  >
                    {t('myCards.prevPage')}
                  </Btn>
                  <span className="tk-pagination-bar__info">
                    {t('myCards.pageSummary', {
                      from: offset + 1,
                      to: Math.min(offset + pageSize, myCardsTotal),
                      total: myCardsTotal
                    })}
                  </span>
                  <Btn
                    variant="secondary"
                    size="sm"
                    disabled={!hasNextPage}
                    onClick={() => setOffset(prev => prev + pageSize)}
                  >
                    {t('myCards.nextPage')}
                  </Btn>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="tk-my-cards-panel">
          <Card padding="md" className="tk-my-cards-filters">
            <label className="tk-board-filterbar__toggle">
              <input
                type="checkbox"
                checked={includeCompletedChecklist}
                onChange={event => setIncludeCompletedChecklist(event.target.checked)}
              />
              <span>{t('myCards.includeCompletedChecklist')}</span>
            </label>
          </Card>

          {myChecklistLoading && <Loader label={t('common.loading')} />}

          {myChecklistError && (
            <Card padding="md">
              <p className="tk-view-error">{myChecklistError}</p>
            </Card>
          )}

          {!myChecklistLoading && !myChecklistError && myChecklistItems.length === 0 && (
            <Card padding="lg">
              <EmptyState
                icon={<FiCheckSquare />}
                title={t('myCards.checklistEmptyTitle')}
                description={t('myCards.checklistEmptyDescription')}
              />
            </Card>
          )}

          {!myChecklistLoading && myChecklistItems.length > 0 && (
            <div className="tk-search-results-list">
              {myChecklistItems.map(item => (
                <button
                  key={item.id}
                  type="button"
                  className="tk-search-hit-card"
                  onClick={() => navigate(`/boards/${item.boardId}/cards/${item.cardId}`)}
                >
                  <div className="tk-search-hit-card__head">
                    <strong>{item.title}</strong>
                    <div className="tk-search-hit-card__badges">
                      <Badge tone={item.isCompleted ? 'success' : 'brand'} size="sm">
                        {item.isCompleted ? t('views.statusDone') : t('views.statusActive')}
                      </Badge>
                      {item.dueDate && (
                        <Badge tone="info" size="sm">
                          {dateFormatter.format(new Date(item.dueDate))}
                        </Badge>
                      )}
                    </div>
                  </div>
                  <span className="tk-search-hit-card__meta">
                    {item.boardTitle} · {item.cardTitle} · {item.checklistTitle}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
