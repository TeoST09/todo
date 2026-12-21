import { type FormEvent, useEffect, useRef, useState } from 'react'
import {
  FiActivity,
  FiBarChart2,
  FiBriefcase,
  FiExternalLink,
  FiLayout,
  FiShield,
  FiTrash2,
  FiUsers
} from 'react-icons/fi'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'react-toastify'
import { Badge } from '@/components/General/Badge'
import { Btn } from '@/components/General/Btn'
import { Card } from '@/components/General/Card'
import { ConfirmDialog } from '@/components/General/ConfirmDialog'
import { EmptyState } from '@/components/General/EmptyState'
import { Input } from '@/components/General/Input'
import { Loader } from '@/components/General/Loader'
import { Modal } from '@/components/General/Modal'
import { PlanBadge } from '@/components/General/PlanBadge'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import {
  changeAdminWorkspacePlan,
  deleteAdminWorkspace,
  fetchAdminAuditLogs,
  fetchAdminBoards,
  fetchAdminStats,
  fetchAdminUsers,
  fetchAdminWorkspaces,
  updateAdminBoard,
  updateAdminUser
} from '@/store/slices/settingsAdminSlice'
import type { UserRole } from '@/types/auth'
import type {
  AbortableRequestHandle,
  AdminAuditFilterState,
  AdminBoardEditDraft,
  AdminBoardsFilterState,
  AdminBoardStatusFilter,
  AdminTabDescriptor,
  AdminTabKey,
  AdminUserActiveFilter,
  AdminUserRoleFilter,
  AdminUsersFilterState,
  AdminWorkspaceItem,
  AdminWorkspacePlanDraft,
  AdminWorkspacePlanFilter,
  AdminWorkspacesFilterState
} from '@/types/realtimeAdminSettings'
import type { PlanTier } from '@/types/ui'
import type { BoardVisibility } from '@/types/workspace'
import { formatShortDate } from '@/utils/mixins'

const pageSize = 25

const planTierOrder: Record<PlanTier, number> = {
  free: 0,
  standard: 1,
  premium: 2,
  enterprise: 3
}

const adminTabDescriptors: AdminTabDescriptor[] = [
  { key: 'stats', labelKey: 'admin.tabs.stats' },
  { key: 'users', labelKey: 'admin.tabs.users' },
  { key: 'workspaces', labelKey: 'admin.tabs.workspaces' },
  { key: 'boards', labelKey: 'admin.tabs.boards' },
  { key: 'audit', labelKey: 'admin.tabs.audit' }
]

const validAdminTabs: AdminTabKey[] = adminTabDescriptors.map(item => item.key)

const formatStorageBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B'
  }
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }
  return `${value >= 10 || unitIndex === 0 ? Math.round(value) : value.toFixed(1)} ${units[unitIndex]}`
}

const renderAdminTabIcon = (tabKey: AdminTabKey) => {
  switch (tabKey) {
    case 'stats':
      return <FiBarChart2 aria-hidden="true" />
    case 'users':
      return <FiUsers aria-hidden="true" />
    case 'workspaces':
      return <FiBriefcase aria-hidden="true" />
    case 'boards':
      return <FiLayout aria-hidden="true" />
    case 'audit':
      return <FiActivity aria-hidden="true" />
  }
}

export const AdminIndex = () => {
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { t, language } = useTranslate()

  const currentUser = useAppSelector(state => state.auth.user)
  const isAdmin = currentUser?.role === 'admin'

  const adminStats = useAppSelector(state => state.settingsAdmin.adminStats)
  const adminStatsLoading = useAppSelector(state => state.settingsAdmin.adminStatsLoading)
  const adminUsers = useAppSelector(state => state.settingsAdmin.adminUsers)
  const adminUsersTotal = useAppSelector(state => state.settingsAdmin.adminUsersTotal)
  const adminUsersLoading = useAppSelector(state => state.settingsAdmin.adminUsersLoading)
  const adminWorkspaces = useAppSelector(state => state.settingsAdmin.adminWorkspaces)
  const adminWorkspacesTotal = useAppSelector(state => state.settingsAdmin.adminWorkspacesTotal)
  const adminWorkspacesLoading = useAppSelector(state => state.settingsAdmin.adminWorkspacesLoading)
  const adminBoards = useAppSelector(state => state.settingsAdmin.adminBoards)
  const adminBoardsTotal = useAppSelector(state => state.settingsAdmin.adminBoardsTotal)
  const adminBoardsLoading = useAppSelector(state => state.settingsAdmin.adminBoardsLoading)
  const adminAuditLogs = useAppSelector(state => state.settingsAdmin.adminAuditLogs)
  const adminAuditLogsTotal = useAppSelector(state => state.settingsAdmin.adminAuditLogsTotal)
  const adminAuditLogsLoading = useAppSelector(state => state.settingsAdmin.adminAuditLogsLoading)

  const rawTab = searchParams.get('tab') as AdminTabKey | null
  const activeTab: AdminTabKey = rawTab && validAdminTabs.includes(rawTab) ? rawTab : 'stats'

  const [usersFilter, setUsersFilter] = useState<AdminUsersFilterState>({
    q: '',
    role: '',
    isActive: '',
    offset: 0
  })

  const [workspacesFilter, setWorkspacesFilter] = useState<AdminWorkspacesFilterState>({
    q: '',
    planTier: '',
    offset: 0
  })

  const [boardsFilter, setBoardsFilter] = useState<AdminBoardsFilterState>({
    q: '',
    status: 'all',
    workspaceId: '',
    offset: 0
  })

  const [auditFilter, setAuditFilter] = useState<AdminAuditFilterState>({
    actionType: '',
    adminUserId: '',
    targetType: '',
    offset: 0
  })

  const [planDraft, setPlanDraft] = useState<AdminWorkspacePlanDraft | null>(null)
  const [workspaceToDelete, setWorkspaceToDelete] = useState<AdminWorkspaceItem | null>(null)
  const [boardDraft, setBoardDraft] = useState<AdminBoardEditDraft | null>(null)
  const [submittingMutation, setSubmittingMutation] = useState(false)

  const adminWorkspacesCountRef = useRef(adminWorkspaces.length)
  adminWorkspacesCountRef.current = adminWorkspaces.length

  const prevFetchContextRef = useRef({
    activeTab,
    usersQ: usersFilter.q,
    workspacesQ: workspacesFilter.q,
    boardsQ: boardsFilter.q,
    auditActionType: auditFilter.actionType,
    auditAdminUserId: auditFilter.adminUserId
  })

  useEffect(() => {
    if (!isAdmin || activeTab !== 'boards' || adminWorkspacesCountRef.current > 0) {
      return undefined
    }
    const request = dispatch(fetchAdminWorkspaces({ limit: 100, offset: 0 }))
    return () => request.abort()
  }, [activeTab, dispatch, isAdmin])

  useEffect(() => {
    if (!isAdmin) {
      return undefined
    }

    const prevContext = prevFetchContextRef.current
    const tabChanged = prevContext.activeTab !== activeTab
    const textChanged =
      (activeTab === 'users' && prevContext.usersQ !== usersFilter.q) ||
      (activeTab === 'workspaces' && prevContext.workspacesQ !== workspacesFilter.q) ||
      (activeTab === 'boards' && prevContext.boardsQ !== boardsFilter.q) ||
      (activeTab === 'audit' &&
        (prevContext.auditActionType !== auditFilter.actionType ||
          prevContext.auditAdminUserId !== auditFilter.adminUserId))

    prevFetchContextRef.current = {
      activeTab,
      usersQ: usersFilter.q,
      workspacesQ: workspacesFilter.q,
      boardsQ: boardsFilter.q,
      auditActionType: auditFilter.actionType,
      auditAdminUserId: auditFilter.adminUserId
    }

    const runFetch = (): AbortableRequestHandle | undefined => {
      if (activeTab === 'stats') {
        return dispatch(fetchAdminStats())
      }
      if (activeTab === 'users') {
        return dispatch(
          fetchAdminUsers({
            q: usersFilter.q.trim() || undefined,
            role: usersFilter.role || undefined,
            isActive: usersFilter.isActive === '' ? undefined : usersFilter.isActive === 'true',
            limit: pageSize,
            offset: usersFilter.offset
          })
        )
      }
      if (activeTab === 'workspaces') {
        return dispatch(
          fetchAdminWorkspaces({
            q: workspacesFilter.q.trim() || undefined,
            planTier: workspacesFilter.planTier || undefined,
            limit: pageSize,
            offset: workspacesFilter.offset
          })
        )
      }
      if (activeTab === 'boards') {
        return dispatch(
          fetchAdminBoards({
            q: boardsFilter.q.trim() || undefined,
            status: boardsFilter.status,
            workspaceId: boardsFilter.workspaceId || undefined,
            limit: pageSize,
            offset: boardsFilter.offset
          })
        )
      }
      if (activeTab === 'audit') {
        return dispatch(
          fetchAdminAuditLogs({
            actionType: auditFilter.actionType.trim() || undefined,
            adminUserId: auditFilter.adminUserId.trim() || undefined,
            targetType: auditFilter.targetType.trim() || undefined,
            limit: pageSize,
            offset: auditFilter.offset
          })
        )
      }
      return undefined
    }

    if (!tabChanged && textChanged) {
      let activeRequest: AbortableRequestHandle | undefined
      const timerId = window.setTimeout(() => {
        activeRequest = runFetch()
      }, 250)
      return () => {
        window.clearTimeout(timerId)
        activeRequest?.abort()
      }
    }

    const activeRequest = runFetch()
    return () => {
      activeRequest?.abort()
    }
  }, [
    activeTab,
    auditFilter.actionType,
    auditFilter.adminUserId,
    auditFilter.offset,
    auditFilter.targetType,
    boardsFilter.offset,
    boardsFilter.q,
    boardsFilter.status,
    boardsFilter.workspaceId,
    dispatch,
    isAdmin,
    usersFilter.isActive,
    usersFilter.offset,
    usersFilter.q,
    usersFilter.role,
    workspacesFilter.offset,
    workspacesFilter.planTier,
    workspacesFilter.q
  ])

  if (!isAdmin) {
    return (
      <div className="tk-page tk-admin-page">
        <Card padding="lg">
          <EmptyState
            icon={<FiShield />}
            title={t('admin.restrictedTitle')}
            description={t('admin.restrictedDescription')}
            action={
              <Btn type="button" variant="primary" onClick={() => navigate('/')}>
                {t('admin.backHomeBtn')}
              </Btn>
            }
          />
        </Card>
      </div>
    )
  }

  const handleSelectTab = (nextTab: AdminTabKey) => {
    setSearchParams({ tab: nextTab })
  }

  const handleUpdateUserRole = async (userId: string, role: UserRole) => {
    const result = await dispatch(updateAdminUser({ userId, role }))
    if (updateAdminUser.fulfilled.match(result)) {
      toast.success(t('admin.users.updatedToast'))
    } else {
      toast.error(result.payload ?? t('errors.generic'))
    }
  }

  const handleToggleUserActive = async (userId: string, nextActive: boolean) => {
    const result = await dispatch(updateAdminUser({ userId, isActive: nextActive }))
    if (updateAdminUser.fulfilled.match(result)) {
      toast.success(
        nextActive ? t('admin.users.activatedToast') : t('admin.users.deactivatedToast')
      )
    } else {
      toast.error(result.payload ?? t('errors.generic'))
    }
  }

  const handleConfirmChangePlan = async (event: FormEvent) => {
    event.preventDefault()
    if (!planDraft) {
      return
    }
    setSubmittingMutation(true)
    const result = await dispatch(
      changeAdminWorkspacePlan({
        workspaceId: planDraft.workspace.id,
        planTier: planDraft.targetPlan,
        reason: planDraft.reason.trim() || undefined
      })
    )
    setSubmittingMutation(false)
    if (changeAdminWorkspacePlan.fulfilled.match(result)) {
      toast.success(t('admin.workspaces.planUpdatedToast'))
      setPlanDraft(null)
    } else {
      toast.error(result.payload ?? t('errors.generic'))
    }
  }

  const handleConfirmDeleteWorkspace = async () => {
    if (!workspaceToDelete) {
      return
    }
    setSubmittingMutation(true)
    const result = await dispatch(deleteAdminWorkspace(workspaceToDelete.id))
    setSubmittingMutation(false)
    if (deleteAdminWorkspace.fulfilled.match(result)) {
      toast.success(t('admin.workspaces.deletedToast'))
      setWorkspaceToDelete(null)
    } else {
      toast.error(result.payload ?? t('errors.generic'))
    }
  }

  const handleSaveBoardDraft = async (event: FormEvent) => {
    event.preventDefault()
    if (!boardDraft || !boardDraft.title.trim()) {
      return
    }
    setSubmittingMutation(true)
    const result = await dispatch(
      updateAdminBoard({
        boardId: boardDraft.board.id,
        title: boardDraft.title.trim(),
        visibility: boardDraft.visibility
      })
    )
    setSubmittingMutation(false)
    if (updateAdminBoard.fulfilled.match(result)) {
      toast.success(t('admin.boards.updatedToast'))
      setBoardDraft(null)
    } else {
      toast.error(result.payload ?? t('errors.generic'))
    }
  }

  const handleToggleBoardClosed = async (boardId: string, isClosed: boolean) => {
    const result = await dispatch(updateAdminBoard({ boardId, isClosed }))
    if (updateAdminBoard.fulfilled.match(result)) {
      toast.success(isClosed ? t('admin.boards.closedToast') : t('admin.boards.reopenedToast'))
    } else {
      toast.error(result.payload ?? t('errors.generic'))
    }
  }

  const isPlanDowngrade =
    planDraft !== null &&
    planTierOrder[planDraft.targetPlan] < planTierOrder[planDraft.workspace.planTier]

  return (
    <div className="tk-page tk-admin-page">
      <header className="tk-view-page-header">
        <div>
          <h1 className="tk-view-page-header__title">{t('admin.title')}</h1>
          <p className="tk-view-page-header__subtitle">{t('admin.subtitle')}</p>
        </div>
      </header>

      <div className="tk-admin-tabs" role="tablist" aria-label={t('admin.tabsAria')}>
        {adminTabDescriptors.map(tabItem => {
          const isActive = activeTab === tabItem.key
          return (
            <button
              key={tabItem.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={['tk-admin-tab', isActive ? 'tk-admin-tab--active' : '']
                .filter(Boolean)
                .join(' ')}
              onClick={() => handleSelectTab(tabItem.key)}
            >
              {renderAdminTabIcon(tabItem.key)}
              <span>{t(tabItem.labelKey)}</span>
            </button>
          )
        })}
      </div>

      {activeTab === 'stats' && (
        <section className="tk-admin-section">
          {adminStatsLoading && !adminStats ? (
            <Card padding="lg">
              <Loader label={t('common.loading')} />
            </Card>
          ) : !adminStats ? (
            <Card padding="lg">
              <EmptyState
                title={t('admin.stats.emptyTitle')}
                description={t('admin.stats.emptyDescription')}
              />
            </Card>
          ) : (
            <div className="tk-admin-kpi-grid">
              <Card padding="md" className="tk-admin-kpi-card">
                <span className="tk-settings-helper">{t('admin.stats.usersLabel')}</span>
                <strong className="tk-admin-kpi-card__value">{adminStats.users.total}</strong>
                <span className="tk-settings-helper">
                  {t('admin.stats.usersMeta', {
                    active: adminStats.users.active,
                    admins: adminStats.users.admins
                  })}
                </span>
              </Card>

              <Card padding="md" className="tk-admin-kpi-card">
                <span className="tk-settings-helper">{t('admin.stats.workspacesLabel')}</span>
                <strong className="tk-admin-kpi-card__value">{adminStats.workspaces.total}</strong>
                <span className="tk-settings-helper">
                  {t('admin.stats.workspacesMeta', {
                    free: adminStats.workspaces.byPlan.free,
                    standard: adminStats.workspaces.byPlan.standard,
                    premium: adminStats.workspaces.byPlan.premium,
                    enterprise: adminStats.workspaces.byPlan.enterprise
                  })}
                </span>
              </Card>

              <Card padding="md" className="tk-admin-kpi-card">
                <span className="tk-settings-helper">{t('admin.stats.boardsLabel')}</span>
                <strong className="tk-admin-kpi-card__value">{adminStats.boards.total}</strong>
                <span className="tk-settings-helper">
                  {t('admin.stats.boardsMeta', {
                    open: adminStats.boards.open,
                    closed: adminStats.boards.closed
                  })}
                </span>
              </Card>

              <Card padding="md" className="tk-admin-kpi-card">
                <span className="tk-settings-helper">{t('admin.stats.cardsLabel')}</span>
                <strong className="tk-admin-kpi-card__value">{adminStats.cards.total}</strong>
                <span className="tk-settings-helper">
                  {t('admin.stats.cardsMeta', {
                    completed: adminStats.cards.completed,
                    archived: adminStats.cards.archived
                  })}
                </span>
              </Card>

              <Card padding="md" className="tk-admin-kpi-card">
                <span className="tk-settings-helper">{t('admin.stats.storageLabel')}</span>
                <strong className="tk-admin-kpi-card__value">
                  {formatStorageBytes(adminStats.attachments.storageBytes)}
                </strong>
                <span className="tk-settings-helper">
                  {t('admin.stats.attachmentsMeta', {
                    count: adminStats.attachments.total
                  })}
                </span>
              </Card>

              <Card padding="md" className="tk-admin-kpi-card">
                <span className="tk-settings-helper">{t('admin.stats.automationsLabel')}</span>
                <strong className="tk-admin-kpi-card__value">
                  {adminStats.automationRunsThisMonth}
                </strong>
                <span className="tk-settings-helper">
                  {t('admin.stats.sessionsMeta', { count: adminStats.activeSessions })}
                </span>
              </Card>
            </div>
          )}
        </section>
      )}

      {activeTab === 'users' && (
        <Card padding="lg">
          <div className="tk-admin-filters-bar">
            <input
              type="search"
              className="tk-settings-input"
              placeholder={t('admin.users.searchPlaceholder')}
              aria-label={t('admin.users.searchPlaceholder')}
              value={usersFilter.q}
              onChange={event =>
                setUsersFilter(prev => ({ ...prev, q: event.target.value, offset: 0 }))
              }
            />
            <select
              className="tk-settings-select"
              aria-label={t('admin.users.roleFilterAria')}
              value={usersFilter.role}
              onChange={event =>
                setUsersFilter(prev => ({
                  ...prev,
                  role: event.target.value as AdminUserRoleFilter,
                  offset: 0
                }))
              }
            >
              <option value="">{t('admin.users.allRoles')}</option>
              <option value="user">{t('admin.users.roleUser')}</option>
              <option value="admin">{t('admin.users.roleAdmin')}</option>
            </select>
            <select
              className="tk-settings-select"
              aria-label={t('admin.users.statusFilterAria')}
              value={usersFilter.isActive}
              onChange={event =>
                setUsersFilter(prev => ({
                  ...prev,
                  isActive: event.target.value as AdminUserActiveFilter,
                  offset: 0
                }))
              }
            >
              <option value="">{t('admin.users.allStatuses')}</option>
              <option value="true">{t('admin.users.statusActive')}</option>
              <option value="false">{t('admin.users.statusInactive')}</option>
            </select>
          </div>

          {adminUsersLoading && adminUsers.length === 0 ? (
            <Loader label={t('common.loading')} />
          ) : adminUsers.length === 0 ? (
            <EmptyState
              title={t('admin.users.emptyTitle')}
              description={t('admin.users.emptyDescription')}
            />
          ) : (
            <div className="tk-settings-table-wrap">
              <table className="tk-settings-table">
                <thead>
                  <tr>
                    <th>{t('admin.users.colUser')}</th>
                    <th>{t('admin.users.colEmail')}</th>
                    <th>{t('admin.users.colRole')}</th>
                    <th>{t('admin.users.colStatus')}</th>
                    <th>{t('admin.users.colActions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {adminUsers.map(userItem => (
                    <tr key={userItem.id}>
                      <td>
                        <div className="tk-settings-event-title">{userItem.fullName}</div>
                        <div className="tk-settings-helper">@{userItem.username}</div>
                      </td>
                      <td>{userItem.email}</td>
                      <td>
                        <select
                          className="tk-settings-select tk-settings-select--compact"
                          aria-label={t('admin.users.changeRoleAria', { name: userItem.fullName })}
                          value={userItem.role}
                          disabled={userItem.id === currentUser?.id}
                          onChange={event =>
                            void handleUpdateUserRole(userItem.id, event.target.value as UserRole)
                          }
                        >
                          <option value="user">{t('admin.users.roleUser')}</option>
                          <option value="admin">{t('admin.users.roleAdmin')}</option>
                        </select>
                      </td>
                      <td>
                        <Badge tone={userItem.isActive ? 'success' : 'danger'} size="sm">
                          {userItem.isActive
                            ? t('admin.users.statusActive')
                            : t('admin.users.statusInactive')}
                        </Badge>
                      </td>
                      <td>
                        <Btn
                          type="button"
                          variant={userItem.isActive ? 'ghost' : 'secondary'}
                          size="sm"
                          disabled={userItem.id === currentUser?.id}
                          onClick={() =>
                            void handleToggleUserActive(userItem.id, !userItem.isActive)
                          }
                        >
                          {userItem.isActive
                            ? t('admin.users.deactivateBtn')
                            : t('admin.users.activateBtn')}
                        </Btn>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="tk-admin-pagination">
            <span className="tk-settings-helper">
              {t('admin.paginationSummary', {
                shown: adminUsers.length,
                total: adminUsersTotal
              })}
            </span>
            <div className="tk-admin-pagination__actions">
              <Btn
                type="button"
                variant="ghost"
                size="sm"
                disabled={usersFilter.offset === 0}
                onClick={() =>
                  setUsersFilter(prev => ({
                    ...prev,
                    offset: Math.max(0, prev.offset - pageSize)
                  }))
                }
              >
                {t('admin.prevPage')}
              </Btn>
              <Btn
                type="button"
                variant="ghost"
                size="sm"
                disabled={usersFilter.offset + pageSize >= adminUsersTotal}
                onClick={() =>
                  setUsersFilter(prev => ({ ...prev, offset: prev.offset + pageSize }))
                }
              >
                {t('admin.nextPage')}
              </Btn>
            </div>
          </div>
        </Card>
      )}

      {activeTab === 'workspaces' && (
        <Card padding="lg">
          <div className="tk-admin-filters-bar">
            <input
              type="search"
              className="tk-settings-input"
              placeholder={t('admin.workspaces.searchPlaceholder')}
              aria-label={t('admin.workspaces.searchPlaceholder')}
              value={workspacesFilter.q}
              onChange={event =>
                setWorkspacesFilter(prev => ({ ...prev, q: event.target.value, offset: 0 }))
              }
            />
            <select
              className="tk-settings-select"
              aria-label={t('admin.workspaces.planFilterAria')}
              value={workspacesFilter.planTier}
              onChange={event =>
                setWorkspacesFilter(prev => ({
                  ...prev,
                  planTier: event.target.value as AdminWorkspacePlanFilter,
                  offset: 0
                }))
              }
            >
              <option value="">{t('admin.workspaces.allPlans')}</option>
              <option value="free">Free</option>
              <option value="standard">Standard</option>
              <option value="premium">Premium</option>
              <option value="enterprise">Enterprise</option>
            </select>
          </div>

          {adminWorkspacesLoading && adminWorkspaces.length === 0 ? (
            <Loader label={t('common.loading')} />
          ) : adminWorkspaces.length === 0 ? (
            <EmptyState
              title={t('admin.workspaces.emptyTitle')}
              description={t('admin.workspaces.emptyDescription')}
            />
          ) : (
            <div className="tk-settings-table-wrap">
              <table className="tk-settings-table">
                <thead>
                  <tr>
                    <th>{t('admin.workspaces.colWorkspace')}</th>
                    <th>{t('admin.workspaces.colOwner')}</th>
                    <th>{t('admin.workspaces.colPlan')}</th>
                    <th>{t('admin.workspaces.colCounts')}</th>
                    <th>{t('admin.users.colActions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {adminWorkspaces.map(ws => (
                    <tr key={ws.id}>
                      <td>
                        <div className="tk-settings-event-title">{ws.name}</div>
                        <div className="tk-settings-helper">/{ws.slug}</div>
                      </td>
                      <td>
                        <div>{ws.ownerFullName}</div>
                        <div className="tk-settings-helper">{ws.ownerEmail}</div>
                      </td>
                      <td>
                        <PlanBadge tier={ws.planTier} />
                      </td>
                      <td>
                        <span className="tk-settings-helper">
                          {t('admin.workspaces.countsMeta', {
                            boards: ws.boardsCount,
                            members: ws.membersCount
                          })}
                        </span>
                      </td>
                      <td>
                        <div className="tk-admin-row-actions">
                          <Btn
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              setPlanDraft({
                                workspace: ws,
                                targetPlan: ws.planTier,
                                reason: ''
                              })
                            }
                          >
                            {t('admin.workspaces.changePlanBtn')}
                          </Btn>
                          <Btn
                            type="button"
                            variant="danger"
                            size="sm"
                            leftIcon={<FiTrash2 />}
                            onClick={() => setWorkspaceToDelete(ws)}
                          >
                            {t('common.delete')}
                          </Btn>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="tk-admin-pagination">
            <span className="tk-settings-helper">
              {t('admin.paginationSummary', {
                shown: adminWorkspaces.length,
                total: adminWorkspacesTotal
              })}
            </span>
            <div className="tk-admin-pagination__actions">
              <Btn
                type="button"
                variant="ghost"
                size="sm"
                disabled={workspacesFilter.offset === 0}
                onClick={() =>
                  setWorkspacesFilter(prev => ({
                    ...prev,
                    offset: Math.max(0, prev.offset - pageSize)
                  }))
                }
              >
                {t('admin.prevPage')}
              </Btn>
              <Btn
                type="button"
                variant="ghost"
                size="sm"
                disabled={workspacesFilter.offset + pageSize >= adminWorkspacesTotal}
                onClick={() =>
                  setWorkspacesFilter(prev => ({ ...prev, offset: prev.offset + pageSize }))
                }
              >
                {t('admin.nextPage')}
              </Btn>
            </div>
          </div>
        </Card>
      )}

      {activeTab === 'boards' && (
        <Card padding="lg">
          <div className="tk-admin-filters-bar">
            <input
              type="search"
              className="tk-settings-input"
              placeholder={t('admin.boards.searchPlaceholder')}
              aria-label={t('admin.boards.searchPlaceholder')}
              value={boardsFilter.q}
              onChange={event =>
                setBoardsFilter(prev => ({ ...prev, q: event.target.value, offset: 0 }))
              }
            />
            <select
              className="tk-settings-select"
              aria-label={t('admin.boards.statusFilterAria')}
              value={boardsFilter.status}
              onChange={event =>
                setBoardsFilter(prev => ({
                  ...prev,
                  status: event.target.value as AdminBoardStatusFilter,
                  offset: 0
                }))
              }
            >
              <option value="all">{t('admin.boards.statusAll')}</option>
              <option value="open">{t('admin.boards.statusOpen')}</option>
              <option value="closed">{t('admin.boards.statusClosed')}</option>
            </select>
            <select
              className="tk-settings-select"
              aria-label={t('admin.boards.workspaceFilterAria')}
              value={boardsFilter.workspaceId}
              onChange={event =>
                setBoardsFilter(prev => ({
                  ...prev,
                  workspaceId: event.target.value,
                  offset: 0
                }))
              }
            >
              <option value="">{t('admin.boards.allWorkspaces')}</option>
              {adminWorkspaces.map(ws => (
                <option key={ws.id} value={ws.id}>
                  {ws.name}
                </option>
              ))}
            </select>
          </div>

          {adminBoardsLoading && adminBoards.length === 0 ? (
            <Loader label={t('common.loading')} />
          ) : adminBoards.length === 0 ? (
            <EmptyState
              title={t('admin.boards.emptyTitle')}
              description={t('admin.boards.emptyDescription')}
            />
          ) : (
            <div className="tk-settings-table-wrap">
              <table className="tk-settings-table">
                <thead>
                  <tr>
                    <th>{t('admin.boards.colBoard')}</th>
                    <th>{t('admin.boards.colWorkspace')}</th>
                    <th>{t('admin.boards.colVisibility')}</th>
                    <th>{t('admin.users.colStatus')}</th>
                    <th>{t('admin.users.colActions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {adminBoards.map(board => (
                    <tr key={board.id}>
                      <td>
                        <div className="tk-settings-event-title">{board.title}</div>
                        <div className="tk-settings-helper">
                          {t('admin.boards.countsMeta', {
                            lists: board.listsCount,
                            cards: board.cardsCount,
                            members: board.membersCount
                          })}
                        </div>
                      </td>
                      <td>
                        <div className="tk-admin-workspace-cell">
                          <span>{board.workspaceName}</span>
                          <PlanBadge tier={board.workspacePlanTier} />
                        </div>
                      </td>
                      <td>
                        <Badge tone="neutral" size="sm">
                          {t(`visibility.${board.visibility}`)}
                        </Badge>
                      </td>
                      <td>
                        <Badge tone={board.isClosed ? 'warning' : 'success'} size="sm">
                          {board.isClosed
                            ? t('admin.boards.statusClosed')
                            : t('admin.boards.statusOpen')}
                        </Badge>
                      </td>
                      <td>
                        <div className="tk-admin-row-actions">
                          <Btn
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setBoardDraft({
                                board,
                                title: board.title,
                                visibility: board.visibility
                              })
                            }
                          >
                            {t('common.edit')}
                          </Btn>
                          <Btn
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => void handleToggleBoardClosed(board.id, !board.isClosed)}
                          >
                            {board.isClosed
                              ? t('admin.boards.reopenBtn')
                              : t('admin.boards.closeBtn')}
                          </Btn>
                          <Link
                            to={`/boards/${board.id}`}
                            className="tk-btn tk-btn--primary tk-btn--sm tk-activity-entry__link"
                          >
                            <span>{t('admin.boards.openBtn')}</span>
                            <FiExternalLink aria-hidden="true" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="tk-admin-pagination">
            <span className="tk-settings-helper">
              {t('admin.paginationSummary', {
                shown: adminBoards.length,
                total: adminBoardsTotal
              })}
            </span>
            <div className="tk-admin-pagination__actions">
              <Btn
                type="button"
                variant="ghost"
                size="sm"
                disabled={boardsFilter.offset === 0}
                onClick={() =>
                  setBoardsFilter(prev => ({
                    ...prev,
                    offset: Math.max(0, prev.offset - pageSize)
                  }))
                }
              >
                {t('admin.prevPage')}
              </Btn>
              <Btn
                type="button"
                variant="ghost"
                size="sm"
                disabled={boardsFilter.offset + pageSize >= adminBoardsTotal}
                onClick={() =>
                  setBoardsFilter(prev => ({ ...prev, offset: prev.offset + pageSize }))
                }
              >
                {t('admin.nextPage')}
              </Btn>
            </div>
          </div>
        </Card>
      )}

      {activeTab === 'audit' && (
        <Card padding="lg">
          <div className="tk-admin-filters-bar">
            <input
              type="search"
              className="tk-settings-input"
              placeholder={t('admin.audit.actionFilterPlaceholder')}
              aria-label={t('admin.audit.actionFilterPlaceholder')}
              value={auditFilter.actionType}
              onChange={event =>
                setAuditFilter(prev => ({ ...prev, actionType: event.target.value, offset: 0 }))
              }
            />
            <input
              type="search"
              className="tk-settings-input"
              placeholder={t('admin.audit.adminIdPlaceholder')}
              aria-label={t('admin.audit.adminIdPlaceholder')}
              value={auditFilter.adminUserId}
              onChange={event =>
                setAuditFilter(prev => ({ ...prev, adminUserId: event.target.value, offset: 0 }))
              }
            />
          </div>

          {adminAuditLogsLoading && adminAuditLogs.length === 0 ? (
            <Loader label={t('common.loading')} />
          ) : adminAuditLogs.length === 0 ? (
            <EmptyState
              title={t('admin.audit.emptyTitle')}
              description={t('admin.audit.emptyDescription')}
            />
          ) : (
            <div className="tk-settings-table-wrap">
              <table className="tk-settings-table">
                <thead>
                  <tr>
                    <th>{t('admin.audit.colDate')}</th>
                    <th>{t('admin.audit.colAdmin')}</th>
                    <th>{t('admin.audit.colAction')}</th>
                    <th>{t('admin.audit.colTarget')}</th>
                    <th>{t('admin.audit.colDetails')}</th>
                  </tr>
                </thead>
                <tbody>
                  {adminAuditLogs.map(logItem => (
                    <tr key={logItem.id}>
                      <td>{formatShortDate(logItem.createdAt, language)}</td>
                      <td>
                        <div>{logItem.adminFullName ?? t('admin.audit.systemActor')}</div>
                        {logItem.adminEmail && (
                          <div className="tk-settings-helper">{logItem.adminEmail}</div>
                        )}
                      </td>
                      <td>
                        <Badge tone="brand" size="sm">
                          {logItem.actionType}
                        </Badge>
                      </td>
                      <td>
                        <span>{logItem.targetType}</span>
                        <div className="tk-settings-helper">{logItem.targetId}</div>
                      </td>
                      <td>
                        <code className="tk-admin-audit-code">
                          {logItem.details ? JSON.stringify(logItem.details) : '-'}
                        </code>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="tk-admin-pagination">
            <span className="tk-settings-helper">
              {t('admin.paginationSummary', {
                shown: adminAuditLogs.length,
                total: adminAuditLogsTotal
              })}
            </span>
            <div className="tk-admin-pagination__actions">
              <Btn
                type="button"
                variant="ghost"
                size="sm"
                disabled={auditFilter.offset === 0}
                onClick={() =>
                  setAuditFilter(prev => ({
                    ...prev,
                    offset: Math.max(0, prev.offset - pageSize)
                  }))
                }
              >
                {t('admin.prevPage')}
              </Btn>
              <Btn
                type="button"
                variant="ghost"
                size="sm"
                disabled={auditFilter.offset + pageSize >= adminAuditLogsTotal}
                onClick={() =>
                  setAuditFilter(prev => ({ ...prev, offset: prev.offset + pageSize }))
                }
              >
                {t('admin.nextPage')}
              </Btn>
            </div>
          </div>
        </Card>
      )}

      <Modal
        open={planDraft !== null}
        onClose={() => setPlanDraft(null)}
        title={t('admin.workspaces.planModalTitle')}
        description={planDraft?.workspace.name}
        closeLabel={t('common.close')}
        size="sm"
      >
        {planDraft && (
          <form
            className="tk-settings-form"
            onSubmit={event => void handleConfirmChangePlan(event)}
          >
            <div className="tk-view-field">
              <label htmlFor="admin-plan-select" className="tk-view-field__label">
                {t('admin.workspaces.selectPlanLabel')}
              </label>
              <select
                id="admin-plan-select"
                className="tk-settings-select"
                value={planDraft.targetPlan}
                onChange={event =>
                  setPlanDraft(prev =>
                    prev ? { ...prev, targetPlan: event.target.value as PlanTier } : null
                  )
                }
              >
                <option value="free">Free</option>
                <option value="standard">Standard</option>
                <option value="premium">Premium</option>
                <option value="enterprise">Enterprise</option>
              </select>
            </div>

            {isPlanDowngrade && (
              <div className="tk-downgrade-banner" role="alert">
                {t('admin.workspaces.downgradeWarning')}
              </div>
            )}

            <Input
              id="admin-plan-reason"
              label={t('admin.workspaces.reasonLabel')}
              value={planDraft.reason}
              onChange={event =>
                setPlanDraft(prev => (prev ? { ...prev, reason: event.target.value } : null))
              }
            />

            <div className="tk-view-modal-actions">
              <Btn type="button" variant="ghost" onClick={() => setPlanDraft(null)}>
                {t('common.cancel')}
              </Btn>
              <Btn type="submit" variant="primary" loading={submittingMutation}>
                {t('common.save')}
              </Btn>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={boardDraft !== null}
        onClose={() => setBoardDraft(null)}
        title={t('admin.boards.editModalTitle')}
        closeLabel={t('common.close')}
        size="sm"
      >
        {boardDraft && (
          <form className="tk-settings-form" onSubmit={event => void handleSaveBoardDraft(event)}>
            <Input
              id="admin-board-title"
              label={t('admin.boards.titleLabel')}
              value={boardDraft.title}
              onChange={event =>
                setBoardDraft(prev => (prev ? { ...prev, title: event.target.value } : null))
              }
              required
            />
            <div className="tk-view-field">
              <label htmlFor="admin-board-visibility" className="tk-view-field__label">
                {t('admin.boards.colVisibility')}
              </label>
              <select
                id="admin-board-visibility"
                className="tk-settings-select"
                value={boardDraft.visibility}
                onChange={event =>
                  setBoardDraft(prev =>
                    prev ? { ...prev, visibility: event.target.value as BoardVisibility } : null
                  )
                }
              >
                <option value="private">{t('visibility.private')}</option>
                <option value="workspace">{t('visibility.workspace')}</option>
                <option value="public">{t('visibility.public')}</option>
              </select>
            </div>
            <div className="tk-view-modal-actions">
              <Btn type="button" variant="ghost" onClick={() => setBoardDraft(null)}>
                {t('common.cancel')}
              </Btn>
              <Btn type="submit" variant="primary" loading={submittingMutation}>
                {t('common.save')}
              </Btn>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={workspaceToDelete !== null}
        title={t('admin.workspaces.deleteTitle')}
        description={t('admin.workspaces.deleteDescription', {
          name: workspaceToDelete?.name ?? ''
        })}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        closeLabel={t('common.close')}
        tone="danger"
        loading={submittingMutation}
        onConfirm={() => void handleConfirmDeleteWorkspace()}
        onCancel={() => setWorkspaceToDelete(null)}
      />
    </div>
  )
}
