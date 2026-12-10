import { useEffect, useState } from 'react'
import {
  FiChevronDown,
  FiChevronRight,
  FiGrid,
  FiHome,
  FiLayout,
  FiPlus,
  FiSettings,
  FiStar,
  FiTrello,
  FiUsers
} from 'react-icons/fi'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'react-toastify'
import { Version } from '@/components/General/Version'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import { setMobileSidebarOpen, toggleBoardStar } from '@/store/slices/workspaceSlice'
import type { SidebarProps, WorkspaceBoardSummary } from '@/types/workspace'
import { resolveBoardBackground, sortBoardsStarredFirst } from '@/utils/backgrounds'

export const Sidebar = ({ onOpenCreate }: SidebarProps) => {
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const location = useLocation()
  const { t } = useTranslate()

  const workspaces = useAppSelector(state => state.workspaces.workspaces)
  const mobileSidebarOpen = useAppSelector(state => state.workspaces.mobileSidebarOpen)

  const [expandedWorkspaces, setExpandedWorkspaces] = useState<Record<string, boolean>>({})

  useEffect(() => {
    if (workspaces.length > 0) {
      setExpandedWorkspaces(prev => {
        const next = { ...prev }
        let changed = false
        for (const workspace of workspaces) {
          if (next[workspace.id] === undefined) {
            next[workspace.id] = workspaces.length <= 2 || workspace.id === workspaces[0].id
            changed = true
          }
        }
        return changed ? next : prev
      })
    }
  }, [workspaces])

  useEffect(() => {
    dispatch(setMobileSidebarOpen(false))
  }, [location.pathname, dispatch])

  const handleToggleWorkspace = (workspaceId: string) => {
    setExpandedWorkspaces(prev => ({
      ...prev,
      [workspaceId]: !prev[workspaceId]
    }))
  }

  const handleToggleStar = async (board: WorkspaceBoardSummary) => {
    const result = await dispatch(
      toggleBoardStar({ boardId: board.id, isStarred: board.isStarred })
    )
    if (toggleBoardStar.rejected.match(result)) {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  return (
    <>
      {mobileSidebarOpen && (
        <div
          className="tk-sidebar-backdrop"
          aria-hidden="true"
          onClick={() => dispatch(setMobileSidebarOpen(false))}
        />
      )}

      <aside
        className={['tk-sidebar', mobileSidebarOpen ? 'tk-sidebar--open' : '']
          .filter(Boolean)
          .join(' ')}
        aria-label={t('nav.workspaces')}
      >
        <div className="tk-sidebar__scroll">
          <nav className="tk-sidebar__primary" aria-label={t('common.menu')}>
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                ['tk-sidebar__link', isActive ? 'tk-sidebar__link--active' : '']
                  .filter(Boolean)
                  .join(' ')
              }
            >
              <FiHome aria-hidden="true" />
              <span>{t('nav.home')}</span>
            </NavLink>

            <NavLink
              to="/boards"
              className={({ isActive }) =>
                ['tk-sidebar__link', isActive ? 'tk-sidebar__link--active' : '']
                  .filter(Boolean)
                  .join(' ')
              }
            >
              <FiGrid aria-hidden="true" />
              <span>{t('nav.boards')}</span>
            </NavLink>

            <NavLink
              to="/templates"
              className={({ isActive }) =>
                ['tk-sidebar__link', isActive ? 'tk-sidebar__link--active' : '']
                  .filter(Boolean)
                  .join(' ')
              }
            >
              <FiLayout aria-hidden="true" />
              <span>{t('nav.templates')}</span>
            </NavLink>
          </nav>

          <div className="tk-sidebar__section">
            <div className="tk-sidebar__section-header">
              <span className="tk-sidebar__section-title">{t('nav.workspaces')}</span>
              <button
                type="button"
                className="tk-sidebar__add-btn"
                aria-label={t('sidebar.createWorkspace')}
                onClick={() => onOpenCreate('workspace')}
              >
                <FiPlus aria-hidden="true" />
              </button>
            </div>

            {workspaces.length === 0 ? (
              <p className="tk-sidebar__empty">{t('sidebar.noWorkspaces')}</p>
            ) : (
              <ul className="tk-sidebar__workspaces">
                {workspaces.map(workspace => {
                  const isExpanded = Boolean(expandedWorkspaces[workspace.id])
                  const orderedBoards = sortBoardsStarredFirst(
                    workspace.boards.filter(board => !board.isClosed)
                  )

                  return (
                    <li key={workspace.id} className="tk-sidebar-ws">
                      <button
                        type="button"
                        className="tk-sidebar-ws__toggle"
                        aria-expanded={isExpanded}
                        onClick={() => handleToggleWorkspace(workspace.id)}
                      >
                        <span className="tk-sidebar-ws__avatar" aria-hidden="true">
                          {workspace.name.slice(0, 1).toUpperCase()}
                        </span>
                        <span className="tk-sidebar-ws__name">{workspace.name}</span>
                        {isExpanded ? (
                          <FiChevronDown className="tk-sidebar-ws__chevron" aria-hidden="true" />
                        ) : (
                          <FiChevronRight className="tk-sidebar-ws__chevron" aria-hidden="true" />
                        )}
                      </button>

                      {isExpanded && (
                        <div className="tk-sidebar-ws__body">
                          <div className="tk-sidebar-ws__nav">
                            <NavLink
                              to={`/boards?workspace=${workspace.id}`}
                              className="tk-sidebar-ws__sublink"
                            >
                              <FiTrello aria-hidden="true" />
                              <span>{t('nav.boards')}</span>
                            </NavLink>
                            <NavLink
                              to={`/workspaces/${workspace.id}/members`}
                              className={({ isActive }) =>
                                [
                                  'tk-sidebar-ws__sublink',
                                  isActive ? 'tk-sidebar-ws__sublink--active' : ''
                                ]
                                  .filter(Boolean)
                                  .join(' ')
                              }
                            >
                              <FiUsers aria-hidden="true" />
                              <span>{t('nav.members')}</span>
                            </NavLink>
                            <NavLink
                              to={`/workspaces/${workspace.id}/settings`}
                              className={({ isActive }) =>
                                [
                                  'tk-sidebar-ws__sublink',
                                  isActive ? 'tk-sidebar-ws__sublink--active' : ''
                                ]
                                  .filter(Boolean)
                                  .join(' ')
                              }
                            >
                              <FiSettings aria-hidden="true" />
                              <span>{t('nav.settings')}</span>
                            </NavLink>
                          </div>

                          {orderedBoards.length === 0 ? (
                            <p className="tk-sidebar-ws__empty">{t('sidebar.noBoards')}</p>
                          ) : (
                            <ul className="tk-sidebar-ws__boards">
                              {orderedBoards.map(board => {
                                const bg = resolveBoardBackground(
                                  board.backgroundType,
                                  board.backgroundValue
                                )
                                return (
                                  <li key={board.id} className="tk-sidebar-board">
                                    <button
                                      type="button"
                                      className="tk-sidebar-board__link"
                                      onClick={() => navigate(`/boards/${board.id}`)}
                                    >
                                      <span
                                        className={`tk-sidebar-board__thumb ${bg.className}`}
                                        aria-hidden="true"
                                      >
                                        {bg.imageUrl && (
                                          <img
                                            src={bg.imageUrl}
                                            alt=""
                                            className="tk-sidebar-board__thumb-img"
                                          />
                                        )}
                                      </span>
                                      <span className="tk-sidebar-board__title">{board.title}</span>
                                    </button>

                                    <button
                                      type="button"
                                      className={[
                                        'tk-sidebar-board__star',
                                        board.isStarred ? 'tk-sidebar-board__star--active' : ''
                                      ]
                                        .filter(Boolean)
                                        .join(' ')}
                                      aria-label={
                                        board.isStarred
                                          ? t('sidebar.unstarBoard')
                                          : t('sidebar.starBoard')
                                      }
                                      aria-pressed={board.isStarred}
                                      onClick={() => handleToggleStar(board)}
                                    >
                                      <FiStar aria-hidden="true" />
                                    </button>
                                  </li>
                                )
                              })}
                            </ul>
                          )}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>

        <footer className="tk-sidebar__footer">
          <Version />
        </footer>
      </aside>
    </>
  )
}
