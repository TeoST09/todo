import { useMemo, useState } from 'react'
import { FiStar, FiX } from 'react-icons/fi'
import { useTranslate } from '@/store/hooks'
import type { PinnedBoardSwitcherProps } from '@/types/kanban'
import { resolveBoardBackground } from '@/utils/backgrounds'

export const PinnedBoardSwitcher = ({
  currentBoardId,
  workspaces,
  onSelectBoard,
  onUnpin
}: PinnedBoardSwitcherProps) => {
  const { t } = useTranslate()
  const [query, setQuery] = useState('')

  const boards = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    const flat = workspaces.flatMap(workspace =>
      workspace.boards
        .filter(board => !board.isClosed)
        .map(board => ({
          board,
          workspaceName: workspace.name
        }))
    )

    const filtered = normalized
      ? flat.filter(
          item =>
            item.board.title.toLowerCase().includes(normalized) ||
            item.workspaceName.toLowerCase().includes(normalized)
        )
      : flat

    filtered.sort((left, right) => {
      if (left.board.isStarred !== right.board.isStarred) {
        return left.board.isStarred ? -1 : 1
      }
      return left.board.title.localeCompare(right.board.title, 'es', { sensitivity: 'base' })
    })

    return filtered
  }, [query, workspaces])

  return (
    <aside className="tk-pinned-switcher" aria-label={t('kanban.switcher.pinnedTitle')}>
      <div className="tk-pinned-switcher__header">
        <h2 className="tk-pinned-switcher__title">{t('kanban.switcher.pinnedTitle')}</h2>
        <button
          type="button"
          className="tk-list__icon-btn"
          aria-label={t('kanban.bottom.unpinSwitcher')}
          onClick={onUnpin}
        >
          <FiX aria-hidden="true" />
        </button>
      </div>

      <input
        type="search"
        className="tk-pinned-switcher__search"
        aria-label={t('kanban.switcher.searchPlaceholder')}
        placeholder={t('kanban.switcher.searchPlaceholder')}
        value={query}
        onChange={event => setQuery(event.target.value)}
      />

      <div className="tk-pinned-switcher__list">
        {boards.map(item => {
          const bg = resolveBoardBackground(item.board.backgroundType, item.board.backgroundValue)
          const isActive = item.board.id === currentBoardId
          return (
            <button
              key={item.board.id}
              type="button"
              className={[
                'tk-pinned-switcher__item',
                isActive ? 'tk-pinned-switcher__item--active' : ''
              ]
                .filter(Boolean)
                .join(' ')}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onSelectBoard(item.board.id)}
            >
              <span className={`tk-pinned-switcher__swatch ${bg.className}`} aria-hidden="true" />
              <span className="tk-pinned-switcher__item-title">{item.board.title}</span>
              {item.board.isStarred && <FiStar aria-hidden="true" />}
            </button>
          )
        })}
      </div>
    </aside>
  )
}
