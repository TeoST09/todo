import { useCallback, useEffect, useRef, useState, Suspense } from 'react'
import { FiWifiOff } from 'react-icons/fi'
import { Outlet, useNavigate } from 'react-router-dom'
import { toast } from 'react-toastify'
import { ConfirmDialog } from '@/components/General/ConfirmDialog'
import { Loader } from '@/components/General/Loader'
import { ChangelogModal } from '@/components/Layout/ChangelogModal'
import { CreateMenuModal } from '@/components/Layout/CreateMenuModal'
import { HelpCenterModal } from '@/components/Layout/HelpCenterModal'
import { OnboardingTourModal } from '@/components/Layout/OnboardingTourModal'
import { QuickBoardSwitcherModal } from '@/components/Layout/QuickBoardSwitcherModal'
import { ShortcutsModal } from '@/components/Layout/ShortcutsModal'
import { Sidebar } from '@/components/Layout/Sidebar'
import { TopBar } from '@/components/Layout/TopBar'
import {
  connectBoardSocket,
  disconnectBoardSocket,
  subscribeBoardSocket
} from '@/realtime/boardSocketClient'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import { logoutUser } from '@/store/slices/authSlice'
import {
  fetchNotifications,
  receiveRealtimeNotification,
  setSocketConnected
} from '@/store/slices/realtimeNotificationsSlice'
import { setOfflineStatus } from '@/store/slices/uiSlice'
import {
  closeCreateModal,
  fetchCatalogMeta,
  fetchWorkspaces,
  openCreateModal
} from '@/store/slices/workspaceSlice'
import type { AppShellProps, CreateModalTab, HelpCenterTab } from '@/types/workspace'
import { readOnboardingDismissedPref } from '@/utils/storage'

const isTypingTarget = (target: EventTarget | null): boolean => {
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

export const AppShell = ({ children }: AppShellProps) => {
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const { t } = useTranslate()

  const user = useAppSelector(state => state.auth.user)
  const userId = user?.id ?? null
  const onboardingCompleted = user?.onboardingCompleted
  const keyboardShortcutsEnabled = user?.keyboardShortcutsEnabled
  const isOffline = useAppSelector(state => state.ui.isOffline)
  const submittingLogout = useAppSelector(state => state.auth.submitting)
  const createModalOpen = useAppSelector(state => state.workspaces.createModalOpen)
  const createModalTab = useAppSelector(state => state.workspaces.createModalTab)
  const createModalWorkspaceId = useAppSelector(state => state.workspaces.createModalWorkspaceId)
  const catalogMeta = useAppSelector(state => state.workspaces.catalogMeta)
  const catalogLoading = useAppSelector(state => state.workspaces.catalogLoading)

  const [switcherOpen, setSwitcherOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [helpTab, setHelpTab] = useState<HelpCenterTab>('guides')
  const [tourOpen, setTourOpen] = useState(false)
  const [changelogOpen, setChangelogOpen] = useState(false)
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false)
  const autoTourCheckedUserRef = useRef<string | null>(null)

  const shortcutsEnabled = keyboardShortcutsEnabled !== false

  useEffect(() => {
    const syncOfflineFlag = () => {
      dispatch(setOfflineStatus(typeof navigator !== 'undefined' && navigator.onLine === false))
    }

    const handleOnline = () => {
      dispatch(setOfflineStatus(false))
    }

    const handleOffline = () => {
      dispatch(setOfflineStatus(true))
    }

    syncOfflineFlag()
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [dispatch])

  useEffect(() => {
    if (!userId) {
      autoTourCheckedUserRef.current = null
      setTourOpen(false)
      return
    }
    if (autoTourCheckedUserRef.current === userId) {
      return
    }
    autoTourCheckedUserRef.current = userId
    if (onboardingCompleted === false && !readOnboardingDismissedPref(userId)) {
      setTourOpen(true)
    }
  }, [onboardingCompleted, userId])

  useEffect(() => {
    void dispatch(fetchWorkspaces())
    void dispatch(fetchCatalogMeta())
  }, [dispatch])

  useEffect(() => {
    if (!userId) {
      disconnectBoardSocket()
      return undefined
    }

    connectBoardSocket()
    const unsubscribe = subscribeBoardSocket({
      onConnect: () => {
        dispatch(setSocketConnected(true))
      },
      onDisconnect: () => {
        dispatch(setSocketConnected(false))
      },
      onNotificationNew: payload => {
        dispatch(receiveRealtimeNotification(payload))
        if (
          payload.desktopEnabled &&
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          new Notification(payload.title, {
            body: payload.body ?? undefined
          })
        }
      }
    })

    const notificationsRequest = dispatch(fetchNotifications({ limit: 30 }))

    return () => {
      notificationsRequest.abort()
      unsubscribe()
      disconnectBoardSocket()
    }
  }, [dispatch, userId])

  useEffect(() => {
    const handleGlobalShortcut = (event: KeyboardEvent) => {
      if (!shortcutsEnabled || event.ctrlKey || event.metaKey || event.altKey) {
        return
      }
      if (isTypingTarget(event.target)) {
        return
      }

      if (event.key === 'b' || event.key === 'B') {
        event.preventDefault()
        setSwitcherOpen(true)
      } else if (event.key === '?') {
        event.preventDefault()
        setShortcutsOpen(true)
      }
    }

    window.addEventListener('keydown', handleGlobalShortcut)
    return () => window.removeEventListener('keydown', handleGlobalShortcut)
  }, [shortcutsEnabled])

  const handleOpenCreate = useCallback(
    (tab: CreateModalTab, workspaceId?: string) => {
      dispatch(openCreateModal({ tab, workspaceId: workspaceId ?? null }))
    },
    [dispatch]
  )

  const handleOpenHelpCenter = useCallback((initialTab: HelpCenterTab = 'guides') => {
    setHelpTab(initialTab)
    setHelpOpen(true)
  }, [])

  const handleConfirmLogout = async () => {
    disconnectBoardSocket()
    await dispatch(logoutUser())
    setLogoutDialogOpen(false)
    toast.success(t('auth.logout.success'))
    navigate('/login', { replace: true })
  }

  return (
    <div className="tk-app-shell">
      <TopBar
        onOpenCreate={handleOpenCreate}
        onOpenQuickSwitcher={() => setSwitcherOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onOpenHelpCenter={handleOpenHelpCenter}
        onOpenOnboardingTour={() => setTourOpen(true)}
        onOpenChangelog={() => setChangelogOpen(true)}
        onRequestLogout={() => setLogoutDialogOpen(true)}
      />

      {isOffline && (
        <div className="tk-offline-banner" role="status" aria-live="polite">
          <FiWifiOff aria-hidden="true" />
          <span>{t('offline.globalBanner')}</span>
        </div>
      )}

      <div className="tk-app-shell__body">
        <Sidebar onOpenCreate={handleOpenCreate} />

        <main className="tk-app-shell__content">
          <Suspense
            fallback={
              <div className="tk-page-loader">
                <Loader label={t('common.loading')} />
              </div>
            }
          >
            {children ?? <Outlet />}
          </Suspense>
        </main>
      </div>

      <CreateMenuModal
        open={createModalOpen}
        initialTab={createModalTab}
        initialWorkspaceId={createModalWorkspaceId}
        onClose={() => dispatch(closeCreateModal())}
        onBoardCreated={boardId => navigate(`/boards/${boardId}`)}
        onWorkspaceCreated={workspaceId => navigate(`/boards?workspace=${workspaceId}`)}
      />

      <QuickBoardSwitcherModal
        open={switcherOpen}
        onClose={() => setSwitcherOpen(false)}
        onSelectBoard={boardId => {
          setSwitcherOpen(false)
          navigate(`/boards/${boardId}`)
        }}
      />

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <HelpCenterModal
        open={helpOpen}
        initialTab={helpTab}
        onClose={() => setHelpOpen(false)}
        onStartOnboardingTour={() => setTourOpen(true)}
      />

      <OnboardingTourModal
        open={tourOpen}
        onClose={() => setTourOpen(false)}
        onBoardOpened={boardId => navigate(`/boards/${boardId}`)}
      />

      <ChangelogModal
        open={changelogOpen}
        entries={catalogMeta?.changelog ?? []}
        loading={catalogLoading}
        onClose={() => setChangelogOpen(false)}
      />

      <ConfirmDialog
        open={logoutDialogOpen}
        title={t('auth.logout.confirmTitle')}
        description={t('auth.logout.confirmDescription')}
        confirmLabel={t('common.logout')}
        cancelLabel={t('common.cancel')}
        closeLabel={t('common.close')}
        tone="danger"
        loading={submittingLogout}
        onConfirm={handleConfirmLogout}
        onCancel={() => setLogoutDialogOpen(false)}
      />
    </div>
  )
}
