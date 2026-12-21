import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FiBookmark, FiCheckCircle, FiInfo, FiSearch, FiTrash2, FiTrello } from 'react-icons/fi'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'react-toastify'
import { Badge } from '@/components/General/Badge'
import { Btn } from '@/components/General/Btn'
import { Card } from '@/components/General/Card'
import { EmptyState } from '@/components/General/EmptyState'
import { Input } from '@/components/General/Input'
import { Loader } from '@/components/General/Loader'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import {
  createSavedSearch,
  deleteSavedSearch,
  fetchGlobalSearch,
  fetchSavedSearches
} from '@/store/slices/viewsAndSearchSlice'
import { fetchWorkspaces } from '@/store/slices/workspaceSlice'
import type { DueFilterType, SavedSearchItem, SavedSearchQuery } from '@/types/viewsAndSearch'
import { resolveLabelColorClass } from '@/utils/kanbanPalette'

const emptySearchFilters: SavedSearchQuery = {
  q: '',
  workspaceId: '',
  boardId: '',
  labelName: '',
  memberId: '',
  dueFilter: undefined,
  onlyMine: false,
  includeClosed: false
}

const buildSavedSearchQuery = (filters: SavedSearchQuery): SavedSearchQuery => ({
  q: filters.q?.trim() || undefined,
  workspaceId: filters.workspaceId || undefined,
  boardId: filters.boardId || undefined,
  labelName: filters.labelName?.trim() || undefined,
  memberId: filters.memberId?.trim() || undefined,
  dueFilter: filters.dueFilter || undefined,
  onlyMine: filters.onlyMine ? true : undefined,
  includeClosed: filters.includeClosed ? true : undefined
})

const buildSearchPayload = (filters: SavedSearchQuery) => ({
  ...buildSavedSearchQuery(filters),
  limit: 30
})

export const SearchIndex = () => {
  const { t } = useTranslate()
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const workspaces = useAppSelector(state => state.workspaces.workspaces)
  const workspacesLoaded = useAppSelector(state => state.workspaces.workspacesLoaded)
  const language = useAppSelector(state => state.ui.language)

  const globalSearch = useAppSelector(state => state.viewsAndSearch.globalSearch)
  const globalSearchLoading = useAppSelector(state => state.viewsAndSearch.globalSearchLoading)
  const globalSearchError = useAppSelector(state => state.viewsAndSearch.globalSearchError)
  const savedSearches = useAppSelector(state => state.viewsAndSearch.savedSearches)
  const savedSearchesLoading = useAppSelector(state => state.viewsAndSearch.savedSearchesLoading)
  const savedSearchSubmitting = useAppSelector(state => state.viewsAndSearch.savedSearchSubmitting)

  const initialQuery = searchParams.get('q') ?? ''
  const [filters, setFilters] = useState<SavedSearchQuery>({
    ...emptySearchFilters,
    q: initialQuery
  })
  const [saveName, setSaveName] = useState('')

  const activeSearchAbortRef = useRef<(() => void) | null>(null)
  const debounceTimerRef = useRef<number | null>(null)
  const lastExecutedFilterKeyRef = useRef<string | null>(null)

  const boardOptions = useMemo(() => {
    const sourceWorkspaces = filters.workspaceId
      ? workspaces.filter(ws => ws.id === filters.workspaceId)
      : workspaces
    return sourceWorkspaces.flatMap(ws =>
      ws.boards.map(board => ({
        id: board.id,
        title: board.title,
        workspaceName: ws.name
      }))
    )
  }, [filters.workspaceId, workspaces])

  const dateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'es-ES', {
        month: 'short',
        day: 'numeric'
      }),
    [language]
  )

  const clearPendingDebounce = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = null
    }
  }, [])

  const runSearch = useCallback(
    (nextFilters: SavedSearchQuery) => {
      clearPendingDebounce()
      const payload = buildSearchPayload(nextFilters)
      lastExecutedFilterKeyRef.current = JSON.stringify(payload)
      activeSearchAbortRef.current?.()
      const request = dispatch(fetchGlobalSearch(payload))
      activeSearchAbortRef.current = () => request.abort()
    },
    [clearPendingDebounce, dispatch]
  )

  useEffect(() => {
    if (!workspacesLoaded) {
      void dispatch(fetchWorkspaces())
    }
  }, [dispatch, workspacesLoaded])

  useEffect(() => {
    const request = dispatch(fetchSavedSearches())
    return () => {
      request.abort()
      activeSearchAbortRef.current?.()
    }
  }, [dispatch])

  useEffect(() => {
    const queryFromUrl = searchParams.get('q') ?? ''
    setFilters(prev => {
      if ((prev.q ?? '') === queryFromUrl) {
        return prev
      }
      return { ...prev, q: queryFromUrl }
    })
  }, [searchParams])

  useEffect(() => {
    const nextFilterKey = JSON.stringify(buildSearchPayload(filters))
    if (nextFilterKey === lastExecutedFilterKeyRef.current) {
      return
    }
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null
      runSearch(filters)
    }, 180)
    return () => {
      clearPendingDebounce()
    }
  }, [clearPendingDebounce, filters, runSearch])

  const handleSubmitSearch = (event: FormEvent) => {
    event.preventDefault()
    const trimmed = (filters.q ?? '').trim()
    setSearchParams(trimmed ? { q: trimmed } : {}, { replace: true })
    runSearch(filters)
  }

  const handleSaveCurrentSearch = async (event: FormEvent) => {
    event.preventDefault()
    const trimmedName = saveName.trim()
    if (!trimmedName) {
      return
    }
    const result = await dispatch(
      createSavedSearch({
        name: trimmedName,
        query: buildSavedSearchQuery(filters)
      })
    )
    if (createSavedSearch.fulfilled.match(result)) {
      toast.success(t('search.savedSuccess'))
      setSaveName('')
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleApplySavedSearch = (item: SavedSearchItem) => {
    const nextFilters: SavedSearchQuery = {
      q: item.query.q ?? '',
      workspaceId: item.query.workspaceId ?? '',
      boardId: item.query.boardId ?? '',
      labelName: item.query.labelName ?? '',
      memberId: item.query.memberId ?? '',
      dueFilter: item.query.dueFilter,
      onlyMine: Boolean(item.query.onlyMine),
      includeClosed: Boolean(item.query.includeClosed)
    }
    setFilters(nextFilters)
    const trimmed = (nextFilters.q ?? '').trim()
    setSearchParams(trimmed ? { q: trimmed } : {}, { replace: true })
    runSearch(nextFilters)
  }

  const handleDeleteSavedSearch = async (searchId: string) => {
    const result = await dispatch(deleteSavedSearch(searchId))
    if (deleteSavedSearch.fulfilled.match(result)) {
      toast.success(t('search.deletedSuccess'))
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const boards = globalSearch?.boards ?? []
  const cards = globalSearch?.cards ?? []
  const hasResults = boards.length > 0 || cards.length > 0

  return (
    <div className="tk-page tk-search-page">
      <header className="tk-view-page-header">
        <div>
          <h1 className="tk-view-page-header__title">{t('search.title')}</h1>
          <p className="tk-view-page-header__subtitle">{t('search.subtitle')}</p>
        </div>
      </header>

      <div className="tk-edu-banner" role="note">
        <FiInfo className="tk-edu-banner__icon" aria-hidden="true" />
        <p className="tk-edu-banner__text">{t('search.vsFilterHint')}</p>
      </div>

      <div className="tk-search-layout">
        <div className="tk-search-main">
          <Card padding="md" className="tk-search-filters-card">
            <form className="tk-search-form" onSubmit={handleSubmitSearch}>
              <div className="tk-search-form__primary">
                <Input
                  id="global-search-query"
                  label={t('search.queryLabel')}
                  value={filters.q ?? ''}
                  onChange={event => setFilters(prev => ({ ...prev, q: event.target.value }))}
                  placeholder={t('search.queryPlaceholder')}
                  leftIcon={<FiSearch aria-hidden="true" />}
                />
                <Btn type="submit" variant="primary" loading={globalSearchLoading}>
                  {t('search.submit')}
                </Btn>
              </div>

              <div className="tk-search-form__grid">
                <label className="tk-view-field">
                  <span className="tk-view-field__label">{t('search.workspaceLabel')}</span>
                  <select
                    className="tk-board-filterbar__select"
                    value={filters.workspaceId ?? ''}
                    onChange={event =>
                      setFilters(prev => ({
                        ...prev,
                        workspaceId: event.target.value,
                        boardId: ''
                      }))
                    }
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
                  <span className="tk-view-field__label">{t('search.boardLabel')}</span>
                  <select
                    className="tk-board-filterbar__select"
                    value={filters.boardId ?? ''}
                    onChange={event =>
                      setFilters(prev => ({ ...prev, boardId: event.target.value }))
                    }
                  >
                    <option value="">{t('search.allBoards')}</option>
                    {boardOptions.map(board => (
                      <option key={board.id} value={board.id}>
                        {board.title}
                      </option>
                    ))}
                  </select>
                </label>

                <Input
                  id="global-search-label"
                  label={t('search.labelFilter')}
                  value={filters.labelName ?? ''}
                  onChange={event =>
                    setFilters(prev => ({ ...prev, labelName: event.target.value }))
                  }
                  placeholder={t('search.labelPlaceholder')}
                />

                <Input
                  id="global-search-member"
                  label={t('search.memberFilter')}
                  value={filters.memberId ?? ''}
                  onChange={event =>
                    setFilters(prev => ({ ...prev, memberId: event.target.value }))
                  }
                  placeholder={t('search.memberPlaceholder')}
                />

                <label className="tk-view-field">
                  <span className="tk-view-field__label">{t('search.dueLabel')}</span>
                  <select
                    className="tk-board-filterbar__select"
                    value={filters.dueFilter ?? ''}
                    onChange={event =>
                      setFilters(prev => ({
                        ...prev,
                        dueFilter: (event.target.value || undefined) as DueFilterType | undefined
                      }))
                    }
                  >
                    <option value="">{t('kanban.filter.dueAll')}</option>
                    <option value="overdue">{t('kanban.filter.dueOverdue')}</option>
                    <option value="today">{t('kanban.filter.dueToday')}</option>
                    <option value="week">{t('kanban.filter.dueWeek')}</option>
                    <option value="none">{t('kanban.filter.dueNone')}</option>
                  </select>
                </label>
              </div>

              <div className="tk-search-form__toggles">
                <label className="tk-board-filterbar__toggle">
                  <input
                    type="checkbox"
                    checked={Boolean(filters.onlyMine)}
                    onChange={event =>
                      setFilters(prev => ({ ...prev, onlyMine: event.target.checked }))
                    }
                  />
                  <span>{t('kanban.filter.onlyMine')}</span>
                </label>

                <label className="tk-board-filterbar__toggle">
                  <input
                    type="checkbox"
                    checked={Boolean(filters.includeClosed)}
                    onChange={event =>
                      setFilters(prev => ({ ...prev, includeClosed: event.target.checked }))
                    }
                  />
                  <span>{t('search.includeClosed')}</span>
                </label>

                <Btn
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setFilters(emptySearchFilters)
                    setSearchParams({}, { replace: true })
                  }}
                >
                  {t('kanban.filter.clear')}
                </Btn>
              </div>
            </form>
          </Card>

          {globalSearchLoading && !globalSearch && <Loader label={t('common.loading')} />}

          {globalSearchError && (
            <Card padding="md">
              <p className="tk-view-error">{globalSearchError}</p>
            </Card>
          )}

          {!globalSearchLoading && !globalSearchError && !hasResults && (
            <Card padding="lg">
              <EmptyState
                icon={<FiSearch />}
                title={t('search.emptyTitle')}
                description={t('search.emptyDescription')}
              />
            </Card>
          )}

          {boards.length > 0 && (
            <section className="tk-search-results-section">
              <h2 className="tk-search-results-section__title">
                {t('topbar.searchBoardsSection')} ({boards.length})
              </h2>
              <div className="tk-search-results-grid">
                {boards.map(board => (
                  <button
                    key={board.id}
                    type="button"
                    className="tk-search-hit-card"
                    onClick={() => navigate(`/boards/${board.id}`)}
                  >
                    <div className="tk-search-hit-card__head">
                      <FiTrello aria-hidden="true" />
                      <strong>{board.title}</strong>
                      {board.isClosed && (
                        <Badge tone="warning" size="sm">
                          {t('search.closedBadge')}
                        </Badge>
                      )}
                    </div>
                    <span className="tk-search-hit-card__meta">{board.workspaceName}</span>
                    {board.description && (
                      <p className="tk-search-hit-card__desc">{board.description}</p>
                    )}
                  </button>
                ))}
              </div>
            </section>
          )}

          {cards.length > 0 && (
            <section className="tk-search-results-section">
              <h2 className="tk-search-results-section__title">
                {t('topbar.searchCardsSection')} ({cards.length})
              </h2>
              <div className="tk-search-results-list">
                {cards.map(card => (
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
            </section>
          )}
        </div>

        <aside className="tk-search-sidebar">
          <Card padding="md" className="tk-saved-searches-card">
            <h2 className="tk-saved-searches-card__title">
              <FiBookmark aria-hidden="true" />
              <span>{t('search.savedTitle')}</span>
            </h2>

            <form className="tk-saved-searches-form" onSubmit={handleSaveCurrentSearch}>
              <Input
                id="saved-search-name"
                label={t('search.saveNameLabel')}
                value={saveName}
                onChange={event => setSaveName(event.target.value)}
                placeholder={t('search.saveNamePlaceholder')}
              />
              <Btn
                type="submit"
                variant="secondary"
                size="sm"
                fullWidth
                loading={savedSearchSubmitting}
                disabled={!saveName.trim()}
              >
                {t('search.saveButton')}
              </Btn>
            </form>

            {savedSearchesLoading ? (
              <Loader size="sm" label={t('common.loading')} />
            ) : savedSearches.length === 0 ? (
              <p className="tk-saved-searches-empty">{t('search.savedEmpty')}</p>
            ) : (
              <ul className="tk-saved-searches-list">
                {savedSearches.map(item => (
                  <li key={item.id} className="tk-saved-searches-item">
                    <button
                      type="button"
                      className="tk-saved-searches-item__apply"
                      onClick={() => handleApplySavedSearch(item)}
                    >
                      {item.name}
                    </button>
                    <button
                      type="button"
                      className="tk-saved-searches-item__delete"
                      aria-label={t('search.deleteSavedAria', { name: item.name })}
                      disabled={savedSearchSubmitting}
                      onClick={() => void handleDeleteSavedSearch(item.id)}
                    >
                      <FiTrash2 aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </aside>
      </div>
    </div>
  )
}
