import { useEffect, useMemo, useRef, useState } from 'react'
import {
  FiActivity,
  FiBell,
  FiBookOpen,
  FiCheck,
  FiCheckSquare,
  FiCommand,
  FiCompass,
  FiCreditCard,
  FiFolderPlus,
  FiGift,
  FiHelpCircle,
  FiLayout,
  FiLogOut,
  FiMenu,
  FiMonitor,
  FiMoon,
  FiPlus,
  FiSearch,
  FiSettings,
  FiShield,
  FiStar,
  FiSun,
  FiTrello,
  FiUser
} from 'react-icons/fi'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'react-toastify'
import { Btn } from '@/components/General/Btn'
import { Dropdown } from '@/components/General/Dropdown'
import { Loader } from '@/components/General/Loader'
import logoUrl from '@/resources/img/logo.svg'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import {
  markAllNotificationsRead,
  markNotificationRead,
  setNotificationFilterMode
} from '@/store/slices/realtimeNotificationsSlice'
import { setTheme } from '@/store/slices/uiSlice'
import { setMobileSidebarOpen } from '@/store/slices/workspaceSlice'
import type { ApiSuccessEnvelope } from '@/types/auth'
import type { DropdownItem } from '@/types/components'
import type { NotificationItem } from '@/types/realtimeAdminSettings'
import type {
  GlobalSearchBoardHit,
  GlobalSearchCardHit,
  GlobalSearchResponse
} from '@/types/viewsAndSearch'
import type { TopBarProps } from '@/types/workspace'
import { api, isRequestCanceled } from '@/utils/api'
import { resolveBoardBackground } from '@/utils/backgrounds'
import { getUserInitials } from '@/utils/mixins'

const isEditableElement = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) {
    return false
  }
  const tagName = target.tagName.toLowerCase()
  return (
    tagName === 'input' ||
    tagName === 'textarea' ||
    tagName === 'select' ||
    target.isContentEditable
  )
}

export const TopBar = ({
  onOpenCreate,
  onOpenQuickSwitcher,
  onOpenShortcuts,
  onOpenHelpCenter,
  onOpenOnboardingTour,
  onOpenChangelog,
  onRequestLogout,
  unreadNotificationsCount
}: TopBarProps) => {
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const { t } = useTranslate()

  const user = useAppSelector(state => state.auth.user)
  const theme = useAppSelector(state => state.ui.theme)
  const workspaces = useAppSelector(state => state.workspaces.workspaces)
  const mobileSidebarOpen = useAppSelector(state => state.workspaces.mobileSidebarOpen)
  const notifications = useAppSelector(state => state.realtimeNotifications.notifications)
  const storeUnreadCount = useAppSelector(state => state.realtimeNotifications.unreadCount)
  const notificationFilter = useAppSelector(state => state.realtimeNotifications.filterMode)
  const notificationsLoading = useAppSelector(state => state.realtimeNotifications.loading)
  const markingAllNotifications = useAppSelector(state => state.realtimeNotifications.markingAll)
  const markingNotificationIds = useAppSelector(state => state.realtimeNotifications.markingIds)

  const [searchQuery, setSearchQuery] = useState('')
  const [searchFocused, setSearchFocused] = useState(false)
  const [quickSearchLoading, setQuickSearchLoading] = useState(false)
  const [quickSearchBoards, setQuickSearchBoards] = useState<GlobalSearchBoardHit[]>([])
  const [quickSearchCards, setQuickSearchCards] = useState<GlobalSearchCardHit[]>([])
  const [hasQuickSearchResponse, setHasQuickSearchResponse] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [desktopPermission, setDesktopPermission] = useState<NotificationPermission>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'denied'
  )
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const searchContainerRef = useRef<HTMLDivElement | null>(null)
  const notificationsRef = useRef<HTMLDivElement | null>(null)

  const effectiveUnreadCount = unreadNotificationsCount ?? storeUnreadCount
  const supportsDesktopNotifications = typeof window !== 'undefined' && 'Notification' in window

  const visibleNotifications = useMemo(
    () =>
      notificationFilter === 'unread' ? notifications.filter(item => !item.isRead) : notifications,
    [notificationFilter, notifications]
  )

  const shortcutsEnabled = user?.keyboardShortcutsEnabled !== false

  useEffect(() => {
    const handleGlobalSlash = (event: KeyboardEvent) => {
      if (!shortcutsEnabled || event.ctrlKey || event.metaKey || event.altKey) {
        return
      }
      if (event.key === '/' && !isEditableElement(event.target)) {
        event.preventDefault()
        searchInputRef.current?.focus()
        setSearchFocused(true)
      }
    }

    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node
      if (searchContainerRef.current && !searchContainerRef.current.contains(target)) {
        setSearchFocused(false)
      }
      if (notificationsRef.current && !notificationsRef.current.contains(target)) {
        setNotificationsOpen(false)
      }
    }

    window.addEventListener('keydown', handleGlobalSlash)
    document.addEventListener('mousedown', handleOutsideClick)

    return () => {
      window.removeEventListener('keydown', handleGlobalSlash)
      document.removeEventListener('mousedown', handleOutsideClick)
    }
  }, [shortcutsEnabled])

  useEffect(() => {
    const trimmed = searchQuery.trim()
    if (!trimmed) {
      setQuickSearchLoading(false)
      setQuickSearchBoards([])
      setQuickSearchCards([])
      setHasQuickSearchResponse(false)
      return
    }

    const controller = new AbortController()
    setQuickSearchLoading(true)
    const timer = window.setTimeout(() => {
      api
        .get<ApiSuccessEnvelope<GlobalSearchResponse>>('/search', {
          params: { q: trimmed, limit: 6 },
          signal: controller.signal
        })
        .then(response => {
          if (controller.signal.aborted) {
            return
          }
          const payload = response.data?.data
          setQuickSearchBoards(Array.isArray(payload?.boards) ? payload.boards : [])
          setQuickSearchCards(Array.isArray(payload?.cards) ? payload.cards : [])
          setHasQuickSearchResponse(true)
          setQuickSearchLoading(false)
        })
        .catch(error => {
          if (isRequestCanceled(error) || controller.signal.aborted) {
            return
          }
          setQuickSearchBoards([])
          setQuickSearchCards([])
          setHasQuickSearchResponse(true)
          setQuickSearchLoading(false)
        })
    }, 250)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [searchQuery])

  const localBoardMatches = useMemo(() => {
    const normalized = searchQuery.trim().toLowerCase()
    if (!normalized) {
      return []
    }

    return workspaces
      .flatMap(workspace =>
        workspace.boards
          .filter(board => !board.isClosed)
          .map(board => ({
            id: board.id,
            workspaceId: workspace.id,
            workspaceName: workspace.name,
            title: board.title,
            description: board.description,
            visibility: board.visibility,
            backgroundType: board.backgroundType,
            backgroundValue: board.backgroundValue,
            isClosed: board.isClosed,
            updatedAt: board.updatedAt,
            isStarred: board.isStarred
          }))
      )
      .filter(
        item =>
          item.title.toLowerCase().includes(normalized) ||
          item.workspaceName.toLowerCase().includes(normalized)
      )
      .slice(0, 6)
  }, [workspaces, searchQuery])

  const createMenuItems: DropdownItem[] = [
    {
      id: 'create-board',
      label: t('topbar.createBoard'),
      icon: <FiTrello />,
      onSelect: () => onOpenCreate('board')
    },
    {
      id: 'create-workspace',
      label: t('topbar.createWorkspace'),
      icon: <FiFolderPlus />,
      onSelect: () => onOpenCreate('workspace')
    },
    {
      id: 'create-template',
      label: t('topbar.createFromTemplate'),
      icon: <FiLayout />,
      onSelect: () => navigate('/templates')
    }
  ]

  const helpMenuItems: DropdownItem[] = [
    {
      id: 'help-onboarding',
      label: t('topbar.helpOnboarding'),
      icon: <FiCompass />,
      onSelect: () => {
        if (onOpenOnboardingTour) {
          onOpenOnboardingTour()
        } else {
          onOpenHelpCenter('onboarding')
        }
      }
    },
    {
      id: 'help-shortcuts',
      label: t('topbar.helpShortcuts'),
      icon: <FiCommand />,
      onSelect: onOpenShortcuts
    },
    {
      id: 'help-center',
      label: t('topbar.helpCenter'),
      icon: <FiBookOpen />,
      onSelect: () => onOpenHelpCenter('guides')
    }
  ]

  const userMenuItems: DropdownItem[] = [
    {
      id: 'menu-profile',
      label: t('nav.profile'),
      icon: <FiUser />,
      onSelect: () => navigate('/settings/profile')
    },
    {
      id: 'menu-activity',
      label: t('nav.activity'),
      icon: <FiActivity />,
      onSelect: () => navigate('/settings/activity')
    },
    {
      id: 'menu-my-cards',
      label: t('nav.myCards'),
      icon: <FiCheckSquare />,
      onSelect: () => navigate('/my-cards')
    },
    {
      id: 'menu-settings',
      label: t('nav.settings'),
      icon: <FiSettings />,
      onSelect: () => navigate('/settings')
    },
    {
      id: 'theme-light',
      label: `${t('common.theme')}: ${t('common.themeLight')}`,
      icon: <FiSun />,
      disabled: theme === 'light',
      onSelect: () => dispatch(setTheme('light'))
    },
    {
      id: 'theme-dark',
      label: `${t('common.theme')}: ${t('common.themeDark')}`,
      icon: <FiMoon />,
      disabled: theme === 'dark',
      onSelect: () => dispatch(setTheme('dark'))
    },
    {
      id: 'theme-system',
      label: `${t('common.theme')}: ${t('common.themeSystem')}`,
      icon: <FiMonitor />,
      disabled: theme === 'system',
      onSelect: () => dispatch(setTheme('system'))
    },
    ...(user?.role === 'admin'
      ? [
          {
            id: 'menu-admin',
            label: t('nav.adminPanel'),
            icon: <FiShield />,
            onSelect: () => navigate('/admin')
          }
        ]
      : []),
    {
      id: 'menu-logout',
      label: t('common.logout'),
      icon: <FiLogOut />,
      danger: true,
      onSelect: onRequestLogout
    }
  ]

  const displayName = user?.fullName ?? t('brand.name')
  const initials = getUserInitials(displayName)
  const showSearchResults = searchFocused && searchQuery.trim().length > 0
  const displayedBoards = hasQuickSearchResponse ? quickSearchBoards : localBoardMatches
  const displayedCards = hasQuickSearchResponse ? quickSearchCards : []
  const starredBoardIds = useMemo(() => {
    const ids = new Set<string>()
    for (const workspace of workspaces) {
      for (const board of workspace.boards) {
        if (board.isStarred) {
          ids.add(board.id)
        }
      }
    }
    return ids
  }, [workspaces])

  const openAdvancedSearch = () => {
    const encoded = encodeURIComponent(searchQuery.trim())
    setSearchFocused(false)
    navigate(encoded ? `/search?q=${encoded}` : '/search')
  }

  const handleRequestDesktopPermission = async () => {
    if (!supportsDesktopNotifications) {
      return
    }
    try {
      const result = await Notification.requestPermission()
      setDesktopPermission(result)
      if (result === 'granted') {
        toast.success(t('notifications.desktopGranted'))
      } else {
        toast.info(t('notifications.desktopDenied'))
      }
    } catch {
      toast.error(t('errors.generic'))
    }
  }

  const handleMarkAllRead = async () => {
    const result = await dispatch(markAllNotificationsRead())
    if (markAllNotificationsRead.fulfilled.match(result)) {
      toast.success(t('notifications.markedAllRead'))
    } else {
      toast.error(result.payload ?? t('errors.generic'))
    }
  }

  const handleSelectNotification = (item: NotificationItem) => {
    if (!item.isRead) {
      void dispatch(markNotificationRead(item.id))
    }
    if (item.linkPath) {
      setNotificationsOpen(false)
      navigate(item.linkPath)
    }
  }

  return (
    <header className="tk-app-topbar">
      <div className="tk-app-topbar__left">
        <button
          type="button"
          className="tk-icon-btn tk-app-topbar__menu-btn"
          aria-label={t('nav.toggleSidebar')}
          aria-expanded={mobileSidebarOpen}
          onClick={() => dispatch(setMobileSidebarOpen(!mobileSidebarOpen))}
        >
          <FiMenu aria-hidden="true" />
        </button>

        <Link to="/" className="tk-brand-mark tk-app-topbar__brand">
          <img src={logoUrl} alt={t('brand.name')} className="tk-brand-mark__logo" />
          <span className="tk-brand-mark__name">{t('brand.name')}</span>
        </Link>

        <Dropdown
          align="left"
          triggerAriaLabel={t('topbar.createAria')}
          trigger={
            <span className="tk-btn tk-btn--primary tk-btn--sm">
              <FiPlus aria-hidden="true" />
              <span>{t('topbar.create')}</span>
            </span>
          }
          items={createMenuItems}
        />
      </div>

      <div ref={searchContainerRef} className="tk-topbar-search">
        <FiSearch className="tk-topbar-search__icon" aria-hidden="true" />
        <input
          ref={searchInputRef}
          type="search"
          className="tk-topbar-search__input"
          placeholder={t('topbar.searchPlaceholder')}
          aria-label={t('topbar.searchAria')}
          value={searchQuery}
          onFocus={() => setSearchFocused(true)}
          onChange={event => setSearchQuery(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Escape') {
              setSearchFocused(false)
              searchInputRef.current?.blur()
            } else if (event.key === 'Enter') {
              event.preventDefault()
              openAdvancedSearch()
            }
          }}
        />
        <kbd className="tk-topbar-search__kbd" aria-hidden="true">
          /
        </kbd>

        {showSearchResults && (
          <div className="tk-search-popover" role="region" aria-label={t('topbar.searchAria')}>
            {quickSearchLoading && !hasQuickSearchResponse && (
              <p className="tk-search-popover__status">{t('common.loading')}</p>
            )}

            {displayedBoards.length === 0 && displayedCards.length === 0 && !quickSearchLoading ? (
              <p className="tk-search-popover__empty">{t('topbar.searchNoMatches')}</p>
            ) : (
              <>
                {displayedBoards.length > 0 && (
                  <div className="tk-search-popover__section">
                    <div className="tk-search-popover__section-title">
                      {t('topbar.searchBoardsSection')}
                    </div>
                    <ul className="tk-search-popover__list">
                      {displayedBoards.map(boardHit => {
                        const bg = resolveBoardBackground(
                          boardHit.backgroundType,
                          boardHit.backgroundValue
                        )
                        return (
                          <li key={boardHit.id}>
                            <button
                              type="button"
                              className="tk-search-popover__item"
                              onClick={() => {
                                setSearchFocused(false)
                                setSearchQuery('')
                                navigate(`/boards/${boardHit.id}`)
                              }}
                            >
                              <span
                                className={`tk-search-popover__thumb ${bg.className}`}
                                aria-hidden="true"
                              >
                                {bg.imageUrl && (
                                  <img
                                    src={bg.imageUrl}
                                    alt=""
                                    className="tk-search-popover__thumb-img"
                                  />
                                )}
                              </span>
                              <span className="tk-search-popover__meta">
                                <span className="tk-search-popover__title">{boardHit.title}</span>
                                <span className="tk-search-popover__ws">
                                  {boardHit.workspaceName}
                                </span>
                              </span>
                              {starredBoardIds.has(boardHit.id) && (
                                <FiStar className="tk-search-popover__star" aria-hidden="true" />
                              )}
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                )}

                {displayedCards.length > 0 && (
                  <div className="tk-search-popover__section">
                    <div className="tk-search-popover__section-title">
                      {t('topbar.searchCardsSection')}
                    </div>
                    <ul className="tk-search-popover__list">
                      {displayedCards.map(cardHit => (
                        <li key={cardHit.id}>
                          <button
                            type="button"
                            className="tk-search-popover__item"
                            onClick={() => {
                              setSearchFocused(false)
                              setSearchQuery('')
                              navigate(`/boards/${cardHit.boardId}/cards/${cardHit.id}`)
                            }}
                          >
                            <span className="tk-search-popover__card-icon" aria-hidden="true">
                              <FiCreditCard />
                            </span>
                            <span className="tk-search-popover__meta">
                              <span className="tk-search-popover__title">{cardHit.title}</span>
                              <span className="tk-search-popover__ws">
                                {`${cardHit.boardTitle} · ${cardHit.listTitle}`}
                              </span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}

            <button
              type="button"
              className="tk-search-popover__advanced"
              onClick={openAdvancedSearch}
            >
              {t('topbar.searchAdvanced')}
            </button>
          </div>
        )}
      </div>

      <div className="tk-app-topbar__right">
        <button
          type="button"
          className="tk-icon-btn tk-app-topbar__switcher-btn"
          aria-label={t('topbar.quickSwitcherButton')}
          title={`${t('topbar.quickSwitcherButton')} (B)`}
          onClick={onOpenQuickSwitcher}
        >
          <FiTrello aria-hidden="true" />
        </button>

        <button
          type="button"
          className="tk-icon-btn"
          aria-label={t('topbar.changelogAria')}
          onClick={onOpenChangelog}
        >
          <FiGift aria-hidden="true" />
        </button>

        <div ref={notificationsRef} className="tk-notifications-anchor">
          <button
            type="button"
            className="tk-icon-btn"
            aria-label={t('topbar.notificationsAria')}
            aria-expanded={notificationsOpen}
            onClick={() => setNotificationsOpen(prev => !prev)}
          >
            <FiBell aria-hidden="true" />
            {effectiveUnreadCount > 0 && (
              <span className="tk-notification-badge" aria-label={String(effectiveUnreadCount)}>
                {effectiveUnreadCount > 99 ? '99+' : effectiveUnreadCount}
              </span>
            )}
          </button>

          {notificationsOpen && (
            <div
              className="tk-notifications-popover"
              role="region"
              aria-label={t('topbar.notificationsTitle')}
            >
              <div className="tk-notifications-popover__header">
                <span>{t('topbar.notificationsTitle')}</span>
                <div className="tk-notifications-popover__header-actions">
                  {effectiveUnreadCount > 0 && (
                    <Btn
                      variant="ghost"
                      size="sm"
                      loading={markingAllNotifications}
                      onClick={() => void handleMarkAllRead()}
                    >
                      {t('notifications.markAllRead')}
                    </Btn>
                  )}
                </div>
              </div>

              <div className="tk-notifications-popover__tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={notificationFilter === 'all'}
                  className={[
                    'tk-notifications-popover__tab',
                    notificationFilter === 'all' ? 'tk-notifications-popover__tab--active' : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => dispatch(setNotificationFilterMode('all'))}
                >
                  {t('notifications.filterAll')}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={notificationFilter === 'unread'}
                  className={[
                    'tk-notifications-popover__tab',
                    notificationFilter === 'unread' ? 'tk-notifications-popover__tab--active' : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => dispatch(setNotificationFilterMode('unread'))}
                >
                  {t('notifications.filterUnread')}
                </button>
              </div>

              {supportsDesktopNotifications && desktopPermission === 'default' && (
                <div className="tk-notifications-popover__desktop-banner">
                  <span>{t('notifications.desktopPrompt')}</span>
                  <Btn
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleRequestDesktopPermission()}
                  >
                    {t('notifications.enableDesktop')}
                  </Btn>
                </div>
              )}

              {notificationsLoading && notifications.length === 0 ? (
                <div className="tk-notifications-popover__loader">
                  <Loader label={t('common.loading')} />
                </div>
              ) : visibleNotifications.length === 0 ? (
                <p className="tk-notifications-popover__empty">
                  {notificationFilter === 'unread'
                    ? t('notifications.emptyUnread')
                    : t('topbar.notificationsEmpty')}
                </p>
              ) : (
                <ul className="tk-notifications-popover__list">
                  {visibleNotifications.map(item => (
                    <li
                      key={item.id}
                      className={[
                        'tk-notifications-popover__item',
                        !item.isRead ? 'tk-notifications-popover__item--unread' : ''
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    >
                      <button
                        type="button"
                        className="tk-notifications-popover__item-btn"
                        onClick={() => handleSelectNotification(item)}
                      >
                        <span className="tk-notifications-popover__item-title">{item.title}</span>
                        {item.body && (
                          <span className="tk-notifications-popover__item-body">{item.body}</span>
                        )}
                        <span className="tk-notifications-popover__item-meta">
                          {new Date(item.createdAt).toLocaleString()}
                        </span>
                      </button>

                      {!item.isRead && (
                        <button
                          type="button"
                          className="tk-icon-btn tk-notifications-popover__read-btn"
                          aria-label={t('notifications.markReadAria')}
                          disabled={markingNotificationIds.includes(item.id)}
                          onClick={() => void dispatch(markNotificationRead(item.id))}
                        >
                          <FiCheck aria-hidden="true" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              <div className="tk-notifications-popover__footer">
                <button
                  type="button"
                  className="tk-notifications-popover__settings-link"
                  onClick={() => {
                    setNotificationsOpen(false)
                    navigate('/settings?tab=notifications')
                  }}
                >
                  {t('notifications.configureLink')}
                </button>
              </div>
            </div>
          )}
        </div>

        <Dropdown
          triggerAriaLabel={t('topbar.helpAria')}
          trigger={
            <span className="tk-icon-btn">
              <FiHelpCircle aria-hidden="true" />
            </span>
          }
          items={helpMenuItems}
        />

        <Dropdown
          triggerAriaLabel={t('topbar.userMenuAria')}
          trigger={
            <span className="tk-avatar-chip">
              <span className="tk-avatar-chip__initials" aria-hidden="true">
                {initials}
              </span>
              <span className="tk-avatar-chip__name">{displayName}</span>
            </span>
          }
          items={userMenuItems}
        />
      </div>
    </header>
  )
}
