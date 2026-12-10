import {
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { FiSearch, FiStar } from 'react-icons/fi'
import { EmptyState } from '@/components/General/EmptyState'
import { Input } from '@/components/General/Input'
import { Modal } from '@/components/General/Modal'
import { useAppSelector, useTranslate } from '@/store/hooks'
import type { QuickBoardSwitcherModalProps } from '@/types/workspace'
import { resolveBoardBackground } from '@/utils/backgrounds'

export const QuickBoardSwitcherModal = ({
  open,
  onClose,
  onSelectBoard
}: QuickBoardSwitcherModalProps) => {
  const { t } = useTranslate()
  const workspaces = useAppSelector(state => state.workspaces.workspaces)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const allBoards = useMemo(() => {
    const items = workspaces.flatMap(workspace =>
      workspace.boards
        .filter(board => !board.isClosed)
        .map(board => ({
          board,
          workspaceName: workspace.name
        }))
    )

    items.sort((left, right) => {
      if (left.board.isStarred !== right.board.isStarred) {
        return left.board.isStarred ? -1 : 1
      }
      return left.board.title.localeCompare(right.board.title, 'es', { sensitivity: 'base' })
    })

    return items
  }, [workspaces])

  const filteredBoards = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    if (!normalized) {
      return allBoards
    }
    return allBoards.filter(
      item =>
        item.board.title.toLowerCase().includes(normalized) ||
        item.workspaceName.toLowerCase().includes(normalized)
    )
  }, [allBoards, query])

  useEffect(() => {
    if (!open) {
      return
    }
    setQuery('')
    setActiveIndex(0)
    const timer = window.setTimeout(() => {
      inputRef.current?.focus()
    }, 30)
    return () => window.clearTimeout(timer)
  }, [open])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (filteredBoards.length === 0) {
      return
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex(prev => (prev + 1) % filteredBoards.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex(prev => (prev - 1 + filteredBoards.length) % filteredBoards.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const selected = filteredBoards[activeIndex]
      if (selected) {
        onSelectBoard(selected.board.id)
      }
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('switcher.title')}
      description={t('switcher.description')}
      closeLabel={t('common.close')}
      size="md"
    >
      <div className="tk-switcher">
        <Input
          ref={inputRef}
          id="tk-quick-board-search"
          label={t('common.search')}
          placeholder={t('switcher.placeholder')}
          leftIcon={<FiSearch />}
          value={query}
          onChange={event => setQuery(event.target.value)}
          onKeyDown={handleKeyDown}
        />

        {filteredBoards.length === 0 ? (
          <EmptyState
            icon={<FiSearch />}
            title={t('common.noResults')}
            description={t('switcher.empty')}
          />
        ) : (
          <ul className="tk-switcher__list" role="listbox" aria-label={t('switcher.title')}>
            {filteredBoards.map((item, index) => {
              const bg = resolveBoardBackground(
                item.board.backgroundType,
                item.board.backgroundValue
              )
              return (
                <li key={item.board.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={index === activeIndex}
                    className={[
                      'tk-switcher__item',
                      index === activeIndex ? 'tk-switcher__item--active' : ''
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => onSelectBoard(item.board.id)}
                  >
                    <span className={`tk-switcher__thumb ${bg.className}`} aria-hidden="true">
                      {bg.imageUrl && (
                        <img src={bg.imageUrl} alt="" className="tk-switcher__thumb-img" />
                      )}
                    </span>
                    <span className="tk-switcher__info">
                      <span className="tk-switcher__title">{item.board.title}</span>
                      <span className="tk-switcher__workspace">{item.workspaceName}</span>
                    </span>
                    {item.board.isStarred && (
                      <FiStar className="tk-switcher__star" aria-hidden="true" />
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </Modal>
  )
}
