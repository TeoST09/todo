import { useMemo } from 'react'
import {
  FiClock,
  FiCompass,
  FiGrid,
  FiLayout,
  FiPlus,
  FiSettings,
  FiStar,
  FiUsers
} from 'react-icons/fi'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'react-toastify'
import { BoardCard } from '@/components/Boards/BoardCard'
import { Btn } from '@/components/General/Btn'
import { Card } from '@/components/General/Card'
import { EmptyState } from '@/components/General/EmptyState'
import { Loader } from '@/components/General/Loader'
import { PlanBadge } from '@/components/General/PlanBadge'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import { openCreateModal, toggleBoardStar } from '@/store/slices/workspaceSlice'
import type { WorkspaceBoardSummary } from '@/types/workspace'
import { readRecentBoardsForUser, recordRecentBoardVisit } from '@/utils/backgrounds'

export const HomeIndex = () => {
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const { t } = useTranslate()

  const user = useAppSelector(state => state.auth.user)
  const workspaces = useAppSelector(state => state.workspaces.workspaces)
  const workspacesLoading = useAppSelector(state => state.workspaces.workspacesLoading)

  const workspaceNameMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const workspace of workspaces) {
      map.set(workspace.id, workspace.name)
    }
    return map
  }, [workspaces])

  const openBoards = useMemo(
    () => workspaces.flatMap(workspace => workspace.boards.filter(board => !board.isClosed)),
    [workspaces]
  )

  const starredBoards = useMemo(() => openBoards.filter(board => board.isStarred), [openBoards])

  const recentBoards = useMemo(() => {
    const stored = readRecentBoardsForUser(user?.id)
    const boardById = new Map(openBoards.map(board => [board.id, board]))
    const resolved: WorkspaceBoardSummary[] = []
    for (const entry of stored) {
      const liveBoard = boardById.get(entry.boardId)
      if (liveBoard) {
        resolved.push(liveBoard)
      }
    }
    return resolved
  }, [user?.id, openBoards])

  const handleOpenBoard = (board: WorkspaceBoardSummary) => {
    if (user?.id) {
      recordRecentBoardVisit(user.id, board)
    }
    navigate(`/boards/${board.id}`)
  }

  const handleToggleStar = async (board: WorkspaceBoardSummary) => {
    const result = await dispatch(
      toggleBoardStar({ boardId: board.id, isStarred: board.isStarred })
    )
    if (toggleBoardStar.rejected.match(result)) {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const displayName = user?.fullName ?? t('brand.name')
  const hasAnyActivity = openBoards.length > 0

  return (
    <div className="tk-page">
      <section className="tk-page-hero">
        <div className="tk-page-hero__text">
          <h1 className="tk-page-hero__title">{t('home.greeting', { name: displayName })}</h1>
          <p className="tk-page-hero__subtitle">{t('home.subtitle')}</p>
        </div>

        <div className="tk-page-hero__actions">
          <Btn
            variant="primary"
            leftIcon={<FiPlus />}
            onClick={() => dispatch(openCreateModal({ tab: 'board' }))}
          >
            {t('home.createBoardCta')}
          </Btn>
          <Btn variant="secondary" leftIcon={<FiLayout />} onClick={() => navigate('/templates')}>
            {t('home.exploreTemplatesCta')}
          </Btn>
        </div>
      </section>

      {workspacesLoading && workspaces.length === 0 ? (
        <div className="tk-page-loader">
          <Loader label={t('common.loading')} />
        </div>
      ) : (
        <>
          {starredBoards.length > 0 && (
            <section className="tk-section" aria-label={t('home.starredTitle')}>
              <div className="tk-section__header">
                <h2 className="tk-section__title">
                  <FiStar aria-hidden="true" />
                  <span>{t('home.starredTitle')}</span>
                </h2>
                <Link to="/boards" className="tk-link tk-link--subtle">
                  {t('home.viewAllBoards')}
                </Link>
              </div>

              <div className="tk-board-grid">
                {starredBoards.map(board => (
                  <BoardCard
                    key={board.id}
                    board={board}
                    workspaceName={workspaceNameMap.get(board.workspaceId)}
                    onToggleStar={handleToggleStar}
                    onOpenBoard={handleOpenBoard}
                  />
                ))}
              </div>
            </section>
          )}

          {recentBoards.length > 0 && (
            <section className="tk-section" aria-label={t('home.recentTitle')}>
              <div className="tk-section__header">
                <h2 className="tk-section__title">
                  <FiClock aria-hidden="true" />
                  <span>{t('home.recentTitle')}</span>
                </h2>
              </div>

              <div className="tk-board-grid">
                {recentBoards.map(board => (
                  <BoardCard
                    key={board.id}
                    board={board}
                    workspaceName={workspaceNameMap.get(board.workspaceId)}
                    onToggleStar={handleToggleStar}
                    onOpenBoard={handleOpenBoard}
                  />
                ))}
              </div>
            </section>
          )}

          {!hasAnyActivity && (
            <Card padding="lg" ariaLabel={t('home.emptyActivityTitle')}>
              <EmptyState
                icon={<FiCompass />}
                title={t('home.emptyActivityTitle')}
                description={t('home.emptyActivityDescription')}
                action={
                  <div className="tk-inline-actions">
                    <Btn
                      variant="primary"
                      leftIcon={<FiPlus />}
                      onClick={() =>
                        dispatch(
                          openCreateModal({
                            tab: workspaces.length === 0 ? 'workspace' : 'board'
                          })
                        )
                      }
                    >
                      {workspaces.length === 0
                        ? t('topbar.createWorkspace')
                        : t('home.createBoardCta')}
                    </Btn>
                    <Btn
                      variant="secondary"
                      leftIcon={<FiLayout />}
                      onClick={() => navigate('/templates')}
                    >
                      {t('home.exploreTemplatesCta')}
                    </Btn>
                  </div>
                }
              />
            </Card>
          )}

          <section className="tk-section" aria-label={t('home.workspacesTitle')}>
            <div className="tk-section__header">
              <h2 className="tk-section__title">
                <FiGrid aria-hidden="true" />
                <span>{t('home.workspacesTitle')}</span>
              </h2>
              <Btn
                variant="ghost"
                size="sm"
                leftIcon={<FiPlus />}
                onClick={() => dispatch(openCreateModal({ tab: 'workspace' }))}
              >
                {t('topbar.createWorkspace')}
              </Btn>
            </div>

            {workspaces.length === 0 ? (
              <Card padding="lg">
                <EmptyState
                  icon={<FiGrid />}
                  title={t('home.workspacesEmptyTitle')}
                  description={t('home.workspacesEmptyDescription')}
                  action={
                    <Btn
                      variant="primary"
                      leftIcon={<FiPlus />}
                      onClick={() => dispatch(openCreateModal({ tab: 'workspace' }))}
                    >
                      {t('topbar.createWorkspace')}
                    </Btn>
                  }
                />
              </Card>
            ) : (
              <div className="tk-workspace-summary-grid">
                {workspaces.map(workspace => (
                  <Card key={workspace.id} padding="md" interactive>
                    <div className="tk-ws-summary-card">
                      <div className="tk-ws-summary-card__head">
                        <div className="tk-ws-summary-card__identity">
                          <span className="tk-ws-summary-card__avatar" aria-hidden="true">
                            {workspace.name.slice(0, 1).toUpperCase()}
                          </span>
                          <div>
                            <h3 className="tk-ws-summary-card__name">{workspace.name}</h3>
                            <p className="tk-ws-summary-card__stats">
                              {t('home.workspacesSummary', {
                                boards: workspace.openBoardsCount,
                                members: workspace.membersCount
                              })}
                            </p>
                          </div>
                        </div>

                        <PlanBadge tier={workspace.planTier} />
                      </div>

                      {workspace.description && (
                        <p className="tk-ws-summary-card__desc">{workspace.description}</p>
                      )}

                      <div className="tk-ws-summary-card__links">
                        <Btn
                          variant="secondary"
                          size="sm"
                          leftIcon={<FiGrid />}
                          onClick={() => navigate(`/boards?workspace=${workspace.id}`)}
                        >
                          {t('nav.boards')}
                        </Btn>
                        <Btn
                          variant="ghost"
                          size="sm"
                          leftIcon={<FiUsers />}
                          onClick={() => navigate(`/workspaces/${workspace.id}/members`)}
                        >
                          {t('home.openMembers')}
                        </Btn>
                        <Btn
                          variant="ghost"
                          size="sm"
                          leftIcon={<FiSettings />}
                          onClick={() => navigate(`/workspaces/${workspace.id}/settings`)}
                        >
                          {t('home.openSettings')}
                        </Btn>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}
