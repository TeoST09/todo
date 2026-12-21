import { useMemo, useState } from 'react'
import { FiArchive, FiGrid, FiPlus, FiSettings, FiStar, FiUpload, FiUsers } from 'react-icons/fi'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'react-toastify'
import { BoardCard } from '@/components/Boards/BoardCard'
import { BoardCollectionsBar } from '@/components/Boards/BoardCollectionsBar'
import { ClosedBoardsModal } from '@/components/Boards/ClosedBoardsModal'
import { ImportBoardModal } from '@/components/Boards/ImportBoardModal'
import { Badge } from '@/components/General/Badge'
import { Btn } from '@/components/General/Btn'
import { Card } from '@/components/General/Card'
import { EmptyState } from '@/components/General/EmptyState'
import { Loader } from '@/components/General/Loader'
import { Modal } from '@/components/General/Modal'
import { PlanBadge } from '@/components/General/PlanBadge'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import { fetchWorkspaces, openCreateModal, toggleBoardStar } from '@/store/slices/workspaceSlice'
import type { ImportBoardResult } from '@/types/inboxPlannerAutomation'
import type { WorkspaceBoardSummary } from '@/types/workspace'
import { recordRecentBoardVisit, sortBoardsStarredFirst } from '@/utils/backgrounds'

export const BoardsIndex = () => {
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { t } = useTranslate()

  const user = useAppSelector(state => state.auth.user)
  const workspaces = useAppSelector(state => state.workspaces.workspaces)
  const loading = useAppSelector(state => state.workspaces.workspacesLoading)

  const selectedWorkspaceParam = searchParams.get('workspace')
  const searchQuery = (searchParams.get('search') ?? '').trim().toLowerCase()

  const [activeCollectionByWorkspace, setActiveCollectionByWorkspace] = useState<
    Record<string, string | null>
  >({})
  const [closedModalOpen, setClosedModalOpen] = useState(false)
  const [importModalOpen, setImportModalOpen] = useState(false)
  const [upgradeWorkspaceName, setUpgradeWorkspaceName] = useState<string | null>(null)

  const visibleWorkspaces = useMemo(() => {
    if (!selectedWorkspaceParam) {
      return workspaces
    }
    return workspaces.filter(item => item.id === selectedWorkspaceParam)
  }, [workspaces, selectedWorkspaceParam])

  const workspaceNameMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const workspace of workspaces) {
      map.set(workspace.id, workspace.name)
    }
    return map
  }, [workspaces])

  const starredBoards = useMemo(() => {
    return visibleWorkspaces.flatMap(workspace =>
      workspace.boards.filter(board => {
        if (board.isClosed || !board.isStarred) {
          return false
        }
        if (!searchQuery) {
          return true
        }
        return (
          board.title.toLowerCase().includes(searchQuery) ||
          workspace.name.toLowerCase().includes(searchQuery)
        )
      })
    )
  }, [visibleWorkspaces, searchQuery])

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

  const handleBoardImported = async (result: ImportBoardResult) => {
    setImportModalOpen(false)
    await dispatch(fetchWorkspaces())
    navigate(`/boards/${result.board.id}`)
  }

  return (
    <div className="tk-page">
      <section className="tk-page-hero">
        <div className="tk-page-hero__text">
          <h1 className="tk-page-hero__title">{t('boards.title')}</h1>
          <p className="tk-page-hero__subtitle">{t('boards.subtitle')}</p>
        </div>

        <div className="tk-page-hero__actions">
          <Btn
            variant="secondary"
            leftIcon={<FiArchive />}
            onClick={() => setClosedModalOpen(true)}
          >
            {t('boards.viewClosed')}
          </Btn>
          <Btn
            variant="secondary"
            leftIcon={<FiUpload />}
            disabled={workspaces.length === 0}
            onClick={() => setImportModalOpen(true)}
          >
            {t('boards.importBoard')}
          </Btn>
          <Btn
            variant="primary"
            leftIcon={<FiPlus />}
            onClick={() =>
              dispatch(
                openCreateModal({
                  tab: 'board',
                  workspaceId: selectedWorkspaceParam
                })
              )
            }
          >
            {t('topbar.createBoard')}
          </Btn>
        </div>
      </section>

      {(selectedWorkspaceParam || searchQuery) && (
        <div className="tk-filter-strip">
          {selectedWorkspaceParam && (
            <Badge tone="brand" size="md">
              {workspaceNameMap.get(selectedWorkspaceParam) ?? selectedWorkspaceParam}
            </Badge>
          )}
          {searchQuery && (
            <Badge tone="info" size="md">
              {t('common.search')}: {searchQuery}
            </Badge>
          )}
          <Btn variant="ghost" size="sm" onClick={() => setSearchParams({})}>
            {t('common.all')}
          </Btn>
        </div>
      )}

      {loading && workspaces.length === 0 ? (
        <div className="tk-page-loader">
          <Loader label={t('common.loading')} />
        </div>
      ) : (
        <>
          {starredBoards.length > 0 && (
            <section className="tk-section" aria-label={t('boards.starredSection')}>
              <div className="tk-section__header">
                <h2 className="tk-section__title">
                  <FiStar aria-hidden="true" />
                  <span>{t('boards.starredSection')}</span>
                </h2>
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

          {visibleWorkspaces.length === 0 ? (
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
            <div className="tk-workspaces-stack">
              {visibleWorkspaces.map(workspace => {
                const activeCollectionId = activeCollectionByWorkspace[workspace.id] ?? null
                const openBoards = sortBoardsStarredFirst(
                  workspace.boards.filter(board => {
                    if (board.isClosed) {
                      return false
                    }
                    if (activeCollectionId) {
                      const targetCollection = workspace.collections.find(
                        item => item.id === activeCollectionId
                      )
                      const matchesCollection =
                        board.collectionId === activeCollectionId ||
                        Boolean(targetCollection?.boardIds.includes(board.id))
                      if (!matchesCollection) {
                        return false
                      }
                    }
                    if (searchQuery) {
                      return (
                        board.title.toLowerCase().includes(searchQuery) ||
                        workspace.name.toLowerCase().includes(searchQuery)
                      )
                    }
                    return true
                  })
                )

                return (
                  <section
                    key={workspace.id}
                    className="tk-workspace-section"
                    aria-label={workspace.name}
                  >
                    <div className="tk-workspace-section__header">
                      <div className="tk-workspace-section__identity">
                        <span className="tk-workspace-section__avatar" aria-hidden="true">
                          {workspace.name.slice(0, 1).toUpperCase()}
                        </span>
                        <h2 className="tk-workspace-section__title">{workspace.name}</h2>
                        <PlanBadge
                          tier={workspace.planTier}
                          showUpgradeHint={workspace.planTier !== 'enterprise'}
                          onUpgradeClick={() => setUpgradeWorkspaceName(workspace.name)}
                        />
                      </div>

                      <div className="tk-workspace-section__actions">
                        <Btn
                          variant="ghost"
                          size="sm"
                          leftIcon={<FiUsers />}
                          onClick={() => navigate(`/workspaces/${workspace.id}/members`)}
                        >
                          {t('nav.members')}
                        </Btn>
                        <Btn
                          variant="ghost"
                          size="sm"
                          leftIcon={<FiSettings />}
                          onClick={() => navigate(`/workspaces/${workspace.id}/settings`)}
                        >
                          {t('nav.settings')}
                        </Btn>
                        <Btn
                          variant="secondary"
                          size="sm"
                          leftIcon={<FiPlus />}
                          onClick={() =>
                            dispatch(openCreateModal({ tab: 'board', workspaceId: workspace.id }))
                          }
                        >
                          {t('boards.createInWorkspace')}
                        </Btn>
                      </div>
                    </div>

                    <BoardCollectionsBar
                      workspace={workspace}
                      activeCollectionId={activeCollectionId}
                      onSelectCollection={collectionId =>
                        setActiveCollectionByWorkspace(prev => ({
                          ...prev,
                          [workspace.id]: collectionId
                        }))
                      }
                      onOpenUpgradeNotice={name => setUpgradeWorkspaceName(name)}
                    />

                    {openBoards.length === 0 ? (
                      <div className="tk-workspace-empty-box">
                        <p>
                          {activeCollectionId
                            ? t('boards.emptyCollection')
                            : t('boards.emptyWorkspace')}
                        </p>
                      </div>
                    ) : (
                      <div className="tk-board-grid">
                        {openBoards.map(board => (
                          <BoardCard
                            key={board.id}
                            board={board}
                            onToggleStar={handleToggleStar}
                            onOpenBoard={handleOpenBoard}
                          />
                        ))}
                      </div>
                    )}
                  </section>
                )
              })}
            </div>
          )}
        </>
      )}

      <ClosedBoardsModal
        open={closedModalOpen}
        workspaceId={selectedWorkspaceParam ?? undefined}
        onClose={() => setClosedModalOpen(false)}
      />

      <ImportBoardModal
        open={importModalOpen}
        workspaces={workspaces}
        defaultWorkspaceId={selectedWorkspaceParam}
        onClose={() => setImportModalOpen(false)}
        onImported={result => void handleBoardImported(result)}
      />

      <Modal
        open={Boolean(upgradeWorkspaceName)}
        onClose={() => setUpgradeWorkspaceName(null)}
        title={t('collections.upgradeModalTitle')}
        description={t('collections.upgradeModalDescription', {
          workspace: upgradeWorkspaceName ?? ''
        })}
        closeLabel={t('common.close')}
        size="sm"
        footer={
          <div className="tk-form-actions">
            <Btn variant="primary" onClick={() => setUpgradeWorkspaceName(null)}>
              {t('common.close')}
            </Btn>
          </div>
        }
      >
        <p className="tk-confirm-dialog__description">{t('collections.premiumBanner')}</p>
      </Modal>
    </div>
  )
}
