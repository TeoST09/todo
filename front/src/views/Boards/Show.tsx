import { useEffect } from 'react'
import { FiArrowLeft, FiGlobe, FiLock, FiStar, FiTrello, FiUsers } from 'react-icons/fi'
import { useNavigate, useParams } from 'react-router-dom'
import { toast } from 'react-toastify'
import { Badge } from '@/components/General/Badge'
import { Btn } from '@/components/General/Btn'
import { Card } from '@/components/General/Card'
import { EmptyState } from '@/components/General/EmptyState'
import { Loader } from '@/components/General/Loader'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import { fetchBoardDetail, toggleBoardStar } from '@/store/slices/workspaceSlice'
import type { BoardRouteParams } from '@/types/workspace'
import { recordRecentBoardVisit, resolveBoardBackground } from '@/utils/backgrounds'

export const BoardsShow = () => {
  const { boardId } = useParams<BoardRouteParams>()
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const { t } = useTranslate()

  const user = useAppSelector(state => state.auth.user)
  const board = useAppSelector(state => state.workspaces.activeBoard)
  const loading = useAppSelector(state => state.workspaces.activeBoardLoading)
  const error = useAppSelector(state => state.workspaces.activeBoardError)

  useEffect(() => {
    if (!boardId) {
      return
    }
    const request = dispatch(fetchBoardDetail(boardId))
    return () => {
      request.abort()
    }
  }, [boardId, dispatch])

  useEffect(() => {
    if (board && user?.id && board.id === boardId) {
      recordRecentBoardVisit(user.id, board)
    }
  }, [board, boardId, user?.id])

  const handleToggleStar = async () => {
    if (!board) {
      return
    }
    const result = await dispatch(
      toggleBoardStar({ boardId: board.id, isStarred: board.isStarred })
    )
    if (toggleBoardStar.rejected.match(result)) {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  if (loading) {
    return (
      <div className="tk-page-loader">
        <Loader label={t('common.loading')} />
      </div>
    )
  }

  if (error || !board) {
    return (
      <div className="tk-page">
        <Card padding="lg">
          <EmptyState
            icon={<FiTrello />}
            title={t('boards.showNotFoundTitle')}
            description={error ?? t('errors.generic')}
            action={
              <Btn
                variant="secondary"
                leftIcon={<FiArrowLeft />}
                onClick={() => navigate('/boards')}
              >
                {t('boards.showBackToBoards')}
              </Btn>
            }
          />
        </Card>
      </div>
    )
  }

  const bg = resolveBoardBackground(board.backgroundType, board.backgroundValue)

  return (
    <div className="tk-page">
      <section className={`tk-board-banner ${bg.className}`}>
        {bg.imageUrl && <img src={bg.imageUrl} alt="" className="tk-board-banner__img" />}
        <div className="tk-board-banner__scrim" aria-hidden="true" />

        <div className="tk-board-banner__content">
          <div className="tk-board-banner__top">
            <Btn
              variant="secondary"
              size="sm"
              leftIcon={<FiArrowLeft />}
              onClick={() => navigate('/boards')}
            >
              {t('boards.showBackToBoards')}
            </Btn>

            <Btn
              variant="secondary"
              size="sm"
              leftIcon={<FiStar />}
              aria-pressed={board.isStarred}
              onClick={() => void handleToggleStar()}
            >
              {board.isStarred ? t('sidebar.unstarBoard') : t('sidebar.starBoard')}
            </Btn>
          </div>

          <div className="tk-board-banner__meta">
            <h1 className="tk-board-banner__title">{board.title}</h1>
            {board.description && <p className="tk-board-banner__desc">{board.description}</p>}

            <div className="tk-board-banner__badges">
              <Badge tone="brand" size="sm">
                {board.workspaceName}
              </Badge>
              <Badge tone="neutral" size="sm">
                {board.visibility === 'public' ? (
                  <FiGlobe aria-hidden="true" />
                ) : board.visibility === 'private' ? (
                  <FiLock aria-hidden="true" />
                ) : (
                  <FiUsers aria-hidden="true" />
                )}
                <span>{t(`visibility.${board.visibility}`)}</span>
              </Badge>
              <Badge tone="info" size="sm">
                {t('boards.showRoleLabel')}: {t(`role.${board.effectiveRole}`)}
              </Badge>
              <Badge tone="neutral" size="sm">
                {t('boards.showMembersCount', { count: board.members.length })}
              </Badge>
            </div>
          </div>
        </div>
      </section>

      <Card padding="lg">
        <EmptyState
          icon={<FiTrello />}
          title={t('boards.showPlaceholderTitle')}
          description={t('boards.showPlaceholderDescription')}
        />
      </Card>
    </div>
  )
}
