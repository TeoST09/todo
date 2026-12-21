import { useEffect, useMemo, useRef, useState } from 'react'
import {
  FiActivity,
  FiBell,
  FiBookOpen,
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
import { Dropdown } from '@/components/General/Dropdown'
import logoUrl from '@/resources/img/logo.svg'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import { setTheme } from '@/store/slices/uiSlice'
import { setMobileSidebarOpen } from '@/store/slices/workspaceSlice'
import type { ApiSuccessEnvelope } from '@/types/auth'
import type { DropdownItem } from '@/types/components'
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

  const [searchQuery, setSearchQuery] = useState('')
  const [searchFocused, setSearchFocused] = useState(false)
  const [quickSearchLoading, setQuickSearchLoading] = useState(false)
  const [quickSearchBoards, setQuickSearchBoards] = useState<GlobalSearchBoardHit[]>([])
  const [quickSearchCards, setQuickSearchCards] = useState<GlobalSearchCardHit[]>([])
  const [hasQuickSearchResponse, setHasQuickSearchResponse] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const searchContainerRef = useRef<HTMLDivElement | null>(null)
  const notificationsRef = useRef<HTMLDivElement | null>(null)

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
      onSelect: () => onOpenHelpCenter('onboarding')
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
            {unreadNotificationsCount > 0 && (
              <span className="tk-notification-badge" aria-label={String(unreadNotificationsCount)}>
                {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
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
              </div>
              <p className="tk-notifications-popover__empty">{t('topbar.notificationsEmpty')}</p>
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
