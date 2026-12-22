import {
  memo,
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { FiFilter, FiGlobe, FiLock, FiMenu, FiShare2, FiStar, FiUsers, FiZap } from 'react-icons/fi'
import { Badge } from '@/components/General/Badge'
import { PlanBadge } from '@/components/General/PlanBadge'
import { useAppSelector, useTranslate } from '@/store/hooks'
import type { BoardHeaderProps, BoardViewTab } from '@/types/kanban'
import type { BoardPresenceAvatarsProps, PresenceUserSummary } from '@/types/realtimeAdminSettings'
import type { BoardVisibility } from '@/types/workspace'
import { resolveBoardBackground } from '@/utils/backgrounds'
import { boardViewOptions, isPlanAtLeast } from '@/utils/kanbanPalette'
import { getUserInitials } from '@/utils/mixins'

const emptyPresenceUsers: PresenceUserSummary[] = []

const BoardPresenceAvatars = memo(({ boardId, users }: BoardPresenceAvatarsProps) => {
  const { t } = useTranslate()
  const storeUsers = useAppSelector(
    state => state.realtimeNotifications.boardPresenceByBoardId[boardId]
  )
  const resolvedUsers = users ?? storeUsers ?? emptyPresenceUsers

  const uniqueUsers = useMemo(() => {
    const map = new Map<string, PresenceUserSummary>()
    for (const user of resolvedUsers) {
      if (!map.has(user.userId)) {
        map.set(user.userId, user)
      }
    }
    return Array.from(map.values())
  }, [resolvedUsers])

  if (uniqueUsers.length === 0) {
    return null
  }

  const visibleUsers = uniqueUsers.slice(0, 4)
  const overflowCount = Math.max(0, uniqueUsers.length - visibleUsers.length)
  const namesSummary = uniqueUsers.map(item => item.fullName).join(', ')

  return (
    <div
      className="tk-board-presence"
      role="status"
      aria-label={t('realtime.presenceAria', { count: uniqueUsers.length, names: namesSummary })}
      title={namesSummary}
    >
      <div className="tk-board-presence__avatars">
        {visibleUsers.map(member => (
          <span key={member.userId} className="tk-board-presence__avatar" title={member.fullName}>
            {member.avatarUrl ? (
              <img
                src={member.avatarUrl}
                alt={member.fullName}
                className="tk-board-presence__img"
              />
            ) : (
              getUserInitials(member.fullName)
            )}
          </span>
        ))}
        {overflowCount > 0 && <span className="tk-board-presence__overflow">+{overflowCount}</span>}
      </div>
      <span className="tk-board-presence__label">
        {t('realtime.presenceCount', { count: uniqueUsers.length })}
      </span>
    </div>
  )
})

BoardPresenceAvatars.displayName = 'BoardPresenceAvatars'

export const BoardHeader = memo(
  ({
    board,
    workspace,
    isStarred,
    canWrite,
    canManageBoard,
    readOnly,
    isPublicRoute,
    offlineReadOnly = false,
    activeView,
    filterOpen,
    activeFiltersCount,
    menuOpen,
    presenceUsers,
    onRenameBoard,
    onToggleStar,
    onChangeVisibility,
    onSelectView,
    onOpenAutomation,
    onToggleFilter,
    onOpenShare,
    onToggleMenu,
    onRequestUpgrade
  }: BoardHeaderProps) => {
    const { t } = useTranslate()
    const storeOffline = useAppSelector(state => state.ui.isOffline)
    const storeOfflineSnapshot = useAppSelector(state => state.kanban.isOfflineSnapshot)
    const effectiveOfflineReadOnly = Boolean(
      offlineReadOnly || storeOffline || storeOfflineSnapshot
    )
    const [editingTitle, setEditingTitle] = useState(false)
    const [draftTitle, setDraftTitle] = useState(board.title)
    const titleInputRef = useRef<HTMLInputElement | null>(null)

    const bg = resolveBoardBackground(board.backgroundType, board.backgroundValue)
    const isLightSurface = bg.textTone === 'dark'
    const hasPremiumViews = isPlanAtLeast(workspace.planTier, 'premium')
    const hadPremiumViews =
      workspace.previousPlanTier !== null && isPlanAtLeast(workspace.previousPlanTier, 'premium')
    const canOpenPremiumViews = hasPremiumViews || hadPremiumViews

    useEffect(() => {
      setDraftTitle(board.title)
    }, [board.title])

    useEffect(() => {
      if (editingTitle) {
        titleInputRef.current?.focus()
        titleInputRef.current?.select()
      }
    }, [editingTitle])

    const commitTitle = async () => {
      const trimmed = draftTitle.trim()
      setEditingTitle(false)
      if (!trimmed || trimmed === board.title) {
        setDraftTitle(board.title)
        return
      }
      await onRenameBoard(trimmed)
    }

    const handleTitleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
      if (event.key === 'Enter') {
        event.preventDefault()
        void commitTitle()
      } else if (event.key === 'Escape') {
        event.preventDefault()
        setDraftTitle(board.title)
        setEditingTitle(false)
      }
    }

    const handleViewClick = (viewId: BoardViewTab, isPremium: boolean) => {
      if (isPremium && !canOpenPremiumViews) {
        onRequestUpgrade(t(`kanban.view.${viewId}`), 'premium')
        return
      }
      onSelectView(viewId)
    }

    const visibilityIcon =
      board.visibility === 'public' ? (
        <FiGlobe aria-hidden="true" />
      ) : board.visibility === 'private' ? (
        <FiLock aria-hidden="true" />
      ) : (
        <FiUsers aria-hidden="true" />
      )

    return (
      <>
        <header
          className={['tk-board-header', isLightSurface ? 'tk-board-header--light-surface' : '']
            .filter(Boolean)
            .join(' ')}
        >
          <div className="tk-board-header__left">
            {editingTitle && canWrite ? (
              <input
                ref={titleInputRef}
                type="text"
                className="tk-board-header__title-input"
                aria-label={t('kanban.header.renameAria')}
                value={draftTitle}
                maxLength={180}
                onChange={event => setDraftTitle(event.target.value)}
                onBlur={() => void commitTitle()}
                onKeyDown={handleTitleKeyDown}
              />
            ) : (
              <button
                type="button"
                className="tk-board-header__title-btn"
                disabled={!canWrite}
                aria-label={t('kanban.header.renameAria')}
                onClick={() => {
                  if (canWrite) {
                    setEditingTitle(true)
                  }
                }}
              >
                {board.title}
              </button>
            )}

            {!isPublicRoute && (
              <button
                type="button"
                className={[
                  'tk-board-header__action-btn',
                  isStarred ? 'tk-board-header__action-btn--starred' : ''
                ]
                  .filter(Boolean)
                  .join(' ')}
                disabled={effectiveOfflineReadOnly}
                aria-pressed={isStarred}
                aria-label={isStarred ? t('sidebar.unstarBoard') : t('sidebar.starBoard')}
                onClick={() => {
                  if (!effectiveOfflineReadOnly) {
                    void onToggleStar()
                  }
                }}
              >
                <FiStar aria-hidden="true" />
              </button>
            )}

            {canManageBoard && !isPublicRoute ? (
              <select
                className="tk-board-header__select"
                aria-label={t('kanban.header.visibilityAria')}
                value={board.visibility}
                onChange={event => void onChangeVisibility(event.target.value as BoardVisibility)}
              >
                <option value="private">{t('visibility.private')}</option>
                <option value="workspace">{t('visibility.workspace')}</option>
                <option value="public">{t('visibility.public')}</option>
              </select>
            ) : (
              <Badge tone="neutral" size="sm">
                {visibilityIcon}
                <span>{t(`visibility.${board.visibility}`)}</span>
              </Badge>
            )}

            <div className="tk-board-header__views" role="tablist">
              {boardViewOptions.map(view => (
                <button
                  key={view.id}
                  type="button"
                  role="tab"
                  aria-selected={activeView === view.id}
                  className={[
                    'tk-board-header__view-btn',
                    activeView === view.id ? 'tk-board-header__view-btn--active' : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => handleViewClick(view.id, view.premium)}
                >
                  <span>{t(view.labelKey)}</span>
                  {view.premium && !hasPremiumViews && <PlanBadge tier="premium" />}
                </button>
              ))}
            </div>
          </div>

          <div className="tk-board-header__right">
            {!isPublicRoute && <BoardPresenceAvatars boardId={board.id} users={presenceUsers} />}

            {!isPublicRoute && (
              <button
                type="button"
                className="tk-board-header__action-btn"
                onClick={onOpenAutomation}
              >
                <FiZap aria-hidden="true" />
                <span>{t('kanban.header.automation')}</span>
              </button>
            )}

            <button
              type="button"
              className={[
                'tk-board-header__action-btn',
                filterOpen || activeFiltersCount > 0 ? 'tk-board-header__action-btn--active' : ''
              ]
                .filter(Boolean)
                .join(' ')}
              aria-pressed={filterOpen}
              onClick={onToggleFilter}
            >
              <FiFilter aria-hidden="true" />
              <span>
                {t('kanban.header.filter')}
                {activeFiltersCount > 0 ? ` (${activeFiltersCount})` : ''}
              </span>
            </button>

            {!isPublicRoute && (
              <button type="button" className="tk-board-header__action-btn" onClick={onOpenShare}>
                <FiShare2 aria-hidden="true" />
                <span>{t('kanban.header.share')}</span>
              </button>
            )}

            {!isPublicRoute && (
              <button
                type="button"
                className={[
                  'tk-board-header__action-btn',
                  menuOpen ? 'tk-board-header__action-btn--active' : ''
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-expanded={menuOpen}
                aria-label={t('kanban.header.menuShortcutAria')}
                onClick={onToggleMenu}
              >
                <FiMenu aria-hidden="true" />
                <span>{t('kanban.header.menu')}</span>
              </button>
            )}
          </div>
        </header>

        {(readOnly || board.isClosed || isPublicRoute) && (
          <div className="tk-board-readonly-banner" role="status">
            <span>
              {isPublicRoute
                ? t('kanban.readOnlyPublic')
                : board.isClosed
                  ? t('kanban.readOnlyClosed')
                  : t('kanban.readOnlyRole')}
            </span>
          </div>
        )}
      </>
    )
  }
)

BoardHeader.displayName = 'BoardHeader'
