import { FiCalendar, FiGrid, FiInbox, FiLayout, FiSidebar, FiTrello } from 'react-icons/fi'
import { useTranslate } from '@/store/hooks'
import type { BoardBottomBarProps } from '@/types/kanban'

export const BoardBottomBar = ({
  workspaceId,
  panels,
  isPublicRoute,
  onToggleSwitcherModal,
  onTogglePinnedSwitcher,
  onTogglePanel,
  onOpenWorkspaceViews
}: BoardBottomBarProps) => {
  const { t } = useTranslate()

  return (
    <nav className="tk-board-bottom-bar" aria-label={t('kanban.bottom.board')}>
      {!isPublicRoute && (
        <>
          <button
            type="button"
            className="tk-board-bottom-bar__btn"
            onClick={onToggleSwitcherModal}
          >
            <FiGrid aria-hidden="true" />
            <span>{t('kanban.bottom.switchBoard')}</span>
          </button>

          <button
            type="button"
            className={[
              'tk-board-bottom-bar__btn',
              panels.pinnedSwitcher ? 'tk-board-bottom-bar__btn--active' : ''
            ]
              .filter(Boolean)
              .join(' ')}
            aria-pressed={panels.pinnedSwitcher}
            onClick={onTogglePinnedSwitcher}
          >
            <FiSidebar aria-hidden="true" />
            <span>
              {panels.pinnedSwitcher
                ? t('kanban.bottom.unpinSwitcher')
                : t('kanban.bottom.pinSwitcher')}
            </span>
          </button>

          <span className="tk-board-bottom-bar__sep" aria-hidden="true" />
        </>
      )}

      <button
        type="button"
        className={[
          'tk-board-bottom-bar__btn',
          panels.showInbox ? 'tk-board-bottom-bar__btn--active' : ''
        ]
          .filter(Boolean)
          .join(' ')}
        aria-pressed={panels.showInbox}
        onClick={() => onTogglePanel('showInbox')}
      >
        <FiInbox aria-hidden="true" />
        <span>{t('kanban.bottom.inbox')}</span>
      </button>

      <button
        type="button"
        className={[
          'tk-board-bottom-bar__btn',
          panels.showPlanner ? 'tk-board-bottom-bar__btn--active' : ''
        ]
          .filter(Boolean)
          .join(' ')}
        aria-pressed={panels.showPlanner}
        onClick={() => onTogglePanel('showPlanner')}
      >
        <FiCalendar aria-hidden="true" />
        <span>{t('kanban.bottom.planner')}</span>
      </button>

      <button
        type="button"
        className={[
          'tk-board-bottom-bar__btn',
          panels.showBoard ? 'tk-board-bottom-bar__btn--active' : ''
        ]
          .filter(Boolean)
          .join(' ')}
        aria-pressed={panels.showBoard}
        onClick={() => onTogglePanel('showBoard')}
      >
        <FiTrello aria-hidden="true" />
        <span>{t('kanban.bottom.board')}</span>
      </button>

      {!isPublicRoute && workspaceId && (
        <>
          <span className="tk-board-bottom-bar__sep" aria-hidden="true" />
          <button type="button" className="tk-board-bottom-bar__btn" onClick={onOpenWorkspaceViews}>
            <FiLayout aria-hidden="true" />
            <span>{t('kanban.bottom.workspaceViews')}</span>
          </button>
        </>
      )}
    </nav>
  )
}
