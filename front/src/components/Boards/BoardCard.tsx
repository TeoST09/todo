import { FiGlobe, FiLock, FiStar, FiUsers } from 'react-icons/fi'
import { useTranslate } from '@/store/hooks'
import type { BoardCardProps, BoardVisibility } from '@/types/workspace'
import { resolveBoardBackground } from '@/utils/backgrounds'

const renderVisibilityIcon = (visibility: BoardVisibility) => {
  if (visibility === 'public') {
    return <FiGlobe aria-hidden="true" />
  }
  if (visibility === 'private') {
    return <FiLock aria-hidden="true" />
  }
  return <FiUsers aria-hidden="true" />
}

export const BoardCard = ({ board, workspaceName, onToggleStar, onOpenBoard }: BoardCardProps) => {
  const { t } = useTranslate()
  const bg = resolveBoardBackground(board.backgroundType, board.backgroundValue)

  return (
    <article className={`tk-board-card ${bg.className}`}>
      {bg.imageUrl && <img src={bg.imageUrl} alt="" className="tk-board-card__bg-image" />}
      <div className="tk-board-card__scrim" aria-hidden="true" />

      <button
        type="button"
        className="tk-board-card__surface"
        aria-label={t('boards.openBoardAria', { title: board.title })}
        onClick={() => onOpenBoard(board)}
      >
        <div className="tk-board-card__top">
          <span className="tk-board-card__visibility">
            {renderVisibilityIcon(board.visibility)}
            <span>{t(`visibility.${board.visibility}`)}</span>
          </span>
        </div>

        <div className="tk-board-card__bottom">
          <h3 className="tk-board-card__title">{board.title}</h3>
          {workspaceName && <span className="tk-board-card__workspace">{workspaceName}</span>}
        </div>
      </button>

      <button
        type="button"
        className={['tk-board-card__star', board.isStarred ? 'tk-board-card__star--active' : '']
          .filter(Boolean)
          .join(' ')}
        aria-label={board.isStarred ? t('sidebar.unstarBoard') : t('sidebar.starBoard')}
        aria-pressed={board.isStarred}
        onClick={() => onToggleStar(board)}
      >
        <FiStar aria-hidden="true" />
      </button>
    </article>
  )
}
