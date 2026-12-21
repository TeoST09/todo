import { type ChangeEvent, type FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import {
  FiBell,
  FiCommand,
  FiCreditCard,
  FiDownload,
  FiLock,
  FiMonitor,
  FiSliders,
  FiTrash2,
  FiUpload,
  FiUser
} from 'react-icons/fi'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'react-toastify'
import { PasswordRules } from '@/components/Auth/PasswordRules'
import { Badge } from '@/components/General/Badge'
import { Btn } from '@/components/General/Btn'
import { Card } from '@/components/General/Card'
import { EmptyState } from '@/components/General/EmptyState'
import { Input } from '@/components/General/Input'
import { Loader } from '@/components/General/Loader'
import { Modal } from '@/components/General/Modal'
import { PlanBadge } from '@/components/General/PlanBadge'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import { sendNotificationDigest } from '@/store/slices/realtimeNotificationsSlice'
import {
  changeMyEmail,
  changeMyPassword,
  deleteMyAccount,
  exportMyPersonalData,
  fetchMyPlanSummary,
  fetchMyProfile,
  fetchMySessions,
  fetchNotificationPreferences,
  revokeMySession,
  revokeOtherMySessions,
  updateMyProfile,
  updateNotificationPreferences,
  uploadMyAvatar
} from '@/store/slices/settingsAdminSlice'
import { setCardDensity, setReduceMotion, setTextSize, setTheme } from '@/store/slices/uiSlice'
import type {
  DeleteAccountModalState,
  DesktopNotificationPermissionState,
  EmailFormState,
  EmailFrequency,
  NotificationEventDescriptor,
  NotificationPreferenceItem,
  PasswordFormState,
  ProfileFormState,
  SettingsTabDescriptor,
  SettingsTabKey,
  ShortcutCatalogCategory
} from '@/types/realtimeAdminSettings'
import type { CardDensity, LanguageCode, TextSize, ThemeMode } from '@/types/ui'
import {
  detectBrowserTimezone,
  evaluatePasswordStrength,
  formatShortDate,
  getUserInitials,
  isValidEmail,
  isValidUsername
} from '@/utils/mixins'

const maxAvatarBytes = 5 * 1024 * 1024
const allowedAvatarMimeTypes = ['image/jpeg', 'image/png', 'image/webp']

const settingsTabDescriptors: SettingsTabDescriptor[] = [
  { key: 'profile', labelKey: 'settings.tabs.profile' },
  { key: 'security', labelKey: 'settings.tabs.security' },
  { key: 'appearance', labelKey: 'settings.tabs.appearance' },
  { key: 'shortcuts', labelKey: 'settings.tabs.shortcuts' },
  { key: 'notifications', labelKey: 'settings.tabs.notifications' },
  { key: 'sessions', labelKey: 'settings.tabs.sessions' },
  { key: 'account', labelKey: 'settings.tabs.account' },
  { key: 'plan', labelKey: 'settings.tabs.plan' }
]

const validSettingsTabs: SettingsTabKey[] = settingsTabDescriptors.map(item => item.key)

const notificationEventDescriptors: NotificationEventDescriptor[] = [
  {
    eventType: 'mention',
    labelKey: 'settings.notifications.events.mention',
    descriptionKey: 'settings.notifications.events.mentionDesc'
  },
  {
    eventType: 'card_assigned',
    labelKey: 'settings.notifications.events.cardAssigned',
    descriptionKey: 'settings.notifications.events.cardAssignedDesc'
  },
  {
    eventType: 'card_comment',
    labelKey: 'settings.notifications.events.cardComment',
    descriptionKey: 'settings.notifications.events.cardCommentDesc'
  },
  {
    eventType: 'card_due_soon',
    labelKey: 'settings.notifications.events.cardDueSoon',
    descriptionKey: 'settings.notifications.events.cardDueSoonDesc'
  },
  {
    eventType: 'card_overdue',
    labelKey: 'settings.notifications.events.cardOverdue',
    descriptionKey: 'settings.notifications.events.cardOverdueDesc'
  },
  {
    eventType: 'watched_change',
    labelKey: 'settings.notifications.events.watchedChange',
    descriptionKey: 'settings.notifications.events.watchedChangeDesc'
  },
  {
    eventType: 'board_invitation',
    labelKey: 'settings.notifications.events.boardInvitation',
    descriptionKey: 'settings.notifications.events.boardInvitationDesc'
  },
  {
    eventType: 'workspace_invitation',
    labelKey: 'settings.notifications.events.workspaceInvitation',
    descriptionKey: 'settings.notifications.events.workspaceInvitationDesc'
  },
  {
    eventType: 'checklist_item_assigned',
    labelKey: 'settings.notifications.events.checklistAssigned',
    descriptionKey: 'settings.notifications.events.checklistAssignedDesc'
  }
]

const shortcutCatalogCategories: ShortcutCatalogCategory[] = [
  {
    id: 'global',
    titleKey: 'settings.shortcuts.categories.global',
    items: [
      { keys: '/', descriptionKey: 'shortcuts.focusSearch' },
      { keys: 'B', descriptionKey: 'shortcuts.quickBoardSwitcher' },
      { keys: '?', descriptionKey: 'shortcuts.openShortcuts' },
      { keys: 'Esc', descriptionKey: 'shortcuts.closeDialogs' }
    ]
  },
  {
    id: 'board',
    titleKey: 'settings.shortcuts.categories.board',
    items: [
      { keys: 'N', descriptionKey: 'settings.shortcuts.items.newCard' },
      { keys: 'L', descriptionKey: 'settings.shortcuts.items.boardMenu' },
      { keys: 'Z', descriptionKey: 'settings.shortcuts.items.undo' },
      { keys: 'Shift + Z', descriptionKey: 'settings.shortcuts.items.redo' },
      { keys: 'R', descriptionKey: 'settings.shortcuts.items.repeat' }
    ]
  },
  {
    id: 'card',
    titleKey: 'settings.shortcuts.categories.card',
    items: [
      { keys: 'Enter', descriptionKey: 'settings.shortcuts.items.openCard' },
      { keys: 'E', descriptionKey: 'settings.shortcuts.items.quickEdit' },
      { keys: 'T', descriptionKey: 'settings.shortcuts.items.editTitle' },
      { keys: 'D', descriptionKey: 'settings.shortcuts.items.dates' },
      { keys: 'V', descriptionKey: 'settings.shortcuts.items.vote' },
      { keys: 'C', descriptionKey: 'settings.shortcuts.items.archiveCard' },
      { keys: 'S', descriptionKey: 'settings.shortcuts.items.watchCard' },
      { keys: '-', descriptionKey: 'settings.shortcuts.items.addChecklist' }
    ]
  }
]

const commonTimezones = [
  'UTC',
  'America/Bogota',
  'America/Mexico_City',
  'America/Lima',
  'America/Santiago',
  'America/Argentina/Buenos_Aires',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/Madrid',
  'Europe/London'
]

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

const readDesktopPermission = (): DesktopNotificationPermissionState => {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported'
  }
  return Notification.permission
}

const buildNormalizedPreferences = (
  existing: NotificationPreferenceItem[]
): NotificationPreferenceItem[] => {
  const byEvent = new Map(existing.map(item => [item.eventType, item]))
  return notificationEventDescriptors.map(descriptor => {
    const match = byEvent.get(descriptor.eventType)
    return {
      eventType: descriptor.eventType,
      inAppEnabled: match ? match.inAppEnabled : true,
      desktopEnabled: match ? match.desktopEnabled : false,
      emailFrequency: match ? match.emailFrequency : 'daily'
    }
  })
}

const renderTabIcon = (tabKey: SettingsTabKey) => {
  switch (tabKey) {
    case 'profile':
      return <FiUser aria-hidden="true" />
    case 'security':
      return <FiLock aria-hidden="true" />
    case 'appearance':
      return <FiSliders aria-hidden="true" />
    case 'shortcuts':
      return <FiCommand aria-hidden="true" />
    case 'notifications':
      return <FiBell aria-hidden="true" />
    case 'sessions':
      return <FiMonitor aria-hidden="true" />
    case 'account':
      return <FiTrash2 aria-hidden="true" />
    case 'plan':
      return <FiCreditCard aria-hidden="true" />
  }
}

export const SettingsIndex = () => {
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { t, language } = useTranslate()

  const authUser = useAppSelector(state => state.auth.user)
  const uiState = useAppSelector(state => state.ui)
  const profile = useAppSelector(state => state.settingsAdmin.profile)
  const profileLoading = useAppSelector(state => state.settingsAdmin.profileLoading)
  const profileSaving = useAppSelector(state => state.settingsAdmin.profileSaving)
  const avatarUploading = useAppSelector(state => state.settingsAdmin.avatarUploading)
  const notificationPreferences = useAppSelector(
    state => state.settingsAdmin.notificationPreferences
  )
  const preferencesSaving = useAppSelector(state => state.settingsAdmin.preferencesSaving)
  const sendingDigest = useAppSelector(state => state.realtimeNotifications.sendingDigest)
  const sessions = useAppSelector(state => state.settingsAdmin.sessions)
  const sessionsLoading = useAppSelector(state => state.settingsAdmin.sessionsLoading)
  const revokingSessionId = useAppSelector(state => state.settingsAdmin.revokingSessionId)
  const revokingOtherSessions = useAppSelector(state => state.settingsAdmin.revokingOtherSessions)
  const planSummary = useAppSelector(state => state.settingsAdmin.planSummary)
  const planLoading = useAppSelector(state => state.settingsAdmin.planLoading)
  const exportingData = useAppSelector(state => state.settingsAdmin.exportingData)
  const deletingAccount = useAppSelector(state => state.settingsAdmin.deletingAccount)

  const rawTab = searchParams.get('tab') as SettingsTabKey | null
  const activeTab: SettingsTabKey =
    rawTab && validSettingsTabs.includes(rawTab) ? rawTab : 'profile'

  const effectiveUser = profile ?? authUser
  const hasPassword = effectiveUser?.hasPassword ?? true
  const shortcutsEnabled = effectiveUser?.keyboardShortcutsEnabled ?? true

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null)
  const [avatarError, setAvatarError] = useState<string | null>(null)

  const [profileForm, setProfileForm] = useState<ProfileFormState>(() => ({
    fullName: effectiveUser?.fullName ?? '',
    username: effectiveUser?.username ?? '',
    bio: effectiveUser?.bio ?? '',
    timezone: effectiveUser?.timezone || detectBrowserTimezone(),
    language: effectiveUser?.language ?? language
  }))

  const [passwordForm, setPasswordForm] = useState<PasswordFormState>({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  })

  const [emailForm, setEmailForm] = useState<EmailFormState>({
    newEmail: '',
    currentPassword: ''
  })

  const [prefDraft, setPrefDraft] = useState<NotificationPreferenceItem[]>(() =>
    buildNormalizedPreferences(notificationPreferences)
  )
  const [desktopPermission, setDesktopPermission] =
    useState<DesktopNotificationPermissionState>(readDesktopPermission)

  const [deleteModal, setDeleteModal] = useState<DeleteAccountModalState>({
    open: false,
    confirmation: '',
    currentPassword: ''
  })

  useEffect(() => {
    const request = dispatch(fetchMyProfile())
    return () => {
      request.abort()
    }
  }, [dispatch])

  useEffect(() => {
    if (!effectiveUser) {
      return
    }
    setProfileForm({
      fullName: effectiveUser.fullName,
      username: effectiveUser.username,
      bio: effectiveUser.bio ?? '',
      timezone: effectiveUser.timezone || detectBrowserTimezone(),
      language: effectiveUser.language
    })
  }, [effectiveUser])

  useEffect(() => {
    setPrefDraft(buildNormalizedPreferences(notificationPreferences))
  }, [notificationPreferences])

  useEffect(() => {
    if (activeTab === 'notifications') {
      const request = dispatch(fetchNotificationPreferences())
      return () => request.abort()
    }
    if (activeTab === 'sessions') {
      const request = dispatch(fetchMySessions())
      return () => request.abort()
    }
    if (activeTab === 'plan') {
      const request = dispatch(fetchMyPlanSummary())
      return () => request.abort()
    }
    return undefined
  }, [activeTab, dispatch])

  useEffect(() => {
    return () => {
      if (avatarPreviewUrl && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(avatarPreviewUrl)
      }
    }
  }, [avatarPreviewUrl])

  const timezoneOptions = useMemo(() => {
    const browserTz = detectBrowserTimezone()
    const currentTz = profileForm.timezone
    const merged = new Set([browserTz, currentTz, ...commonTimezones].filter(Boolean))
    return Array.from(merged)
  }, [profileForm.timezone])

  const handleSelectTab = (nextTab: SettingsTabKey) => {
    setSearchParams({ tab: nextTab })
  }

  const handleAvatarSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const selectedFile = event.target.files?.[0]
    event.target.value = ''
    if (!selectedFile) {
      return
    }

    if (!allowedAvatarMimeTypes.includes(selectedFile.type)) {
      const msg = t('settings.profile.avatarTypeError')
      setAvatarError(msg)
      toast.error(msg)
      return
    }

    if (selectedFile.size >= maxAvatarBytes) {
      const msg = t('settings.profile.avatarSizeError')
      setAvatarError(msg)
      toast.error(msg)
      return
    }

    setAvatarError(null)
    if (avatarPreviewUrl && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(avatarPreviewUrl)
    }
    const nextPreview =
      typeof URL.createObjectURL === 'function' ? URL.createObjectURL(selectedFile) : null
    setAvatarPreviewUrl(nextPreview)

    const result = await dispatch(uploadMyAvatar(selectedFile))
    if (uploadMyAvatar.fulfilled.match(result)) {
      toast.success(t('settings.profile.avatarSaved'))
      if (nextPreview && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(nextPreview)
        setAvatarPreviewUrl(null)
      }
    } else {
      toast.error(result.payload ?? t('errors.generic'))
    }
  }

  const handleSaveProfile = async (event: FormEvent) => {
    event.preventDefault()
    const trimmedName = profileForm.fullName.trim()
    const trimmedUsername = profileForm.username.trim()

    if (!trimmedName) {
      toast.error(t('settings.profile.nameRequired'))
      return
    }
    if (!isValidUsername(trimmedUsername)) {
      toast.error(t('settings.profile.usernameInvalid'))
      return
    }

    const result = await dispatch(
      updateMyProfile({
        fullName: trimmedName,
        username: trimmedUsername,
        bio: profileForm.bio.trim() ? profileForm.bio.trim() : null,
        timezone: profileForm.timezone,
        language: profileForm.language
      })
    )

    if (updateMyProfile.fulfilled.match(result)) {
      toast.success(t('settings.profile.saved'))
    } else {
      toast.error(result.payload ?? t('errors.generic'))
    }
  }

  const handleChangePassword = async (event: FormEvent) => {
    event.preventDefault()
    if (hasPassword && !passwordForm.currentPassword) {
      toast.error(t('settings.security.currentPasswordRequired'))
      return
    }
    if (!evaluatePasswordStrength(passwordForm.newPassword).valid) {
      toast.error(t('settings.security.passwordWeak'))
      return
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      toast.error(t('settings.security.passwordMismatch'))
      return
    }

    const result = await dispatch(
      changeMyPassword({
        currentPassword: hasPassword
          ? passwordForm.currentPassword
          : passwordForm.currentPassword || undefined,
        newPassword: passwordForm.newPassword
      })
    )

    if (changeMyPassword.fulfilled.match(result)) {
      toast.success(t('settings.security.passwordSaved'))
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' })
    } else {
      toast.error(result.payload ?? t('errors.generic'))
    }
  }

  const handleChangeEmail = async (event: FormEvent) => {
    event.preventDefault()
    const trimmedEmail = emailForm.newEmail.trim()
    if (!isValidEmail(trimmedEmail)) {
      toast.error(t('settings.security.emailInvalid'))
      return
    }
    if (hasPassword && !emailForm.currentPassword) {
      toast.error(t('settings.security.currentPasswordRequired'))
      return
    }

    const result = await dispatch(
      changeMyEmail({
        newEmail: trimmedEmail,
        currentPassword: emailForm.currentPassword || undefined
      })
    )

    if (changeMyEmail.fulfilled.match(result)) {
      toast.success(t('settings.security.emailSaved'))
      setEmailForm({ newEmail: '', currentPassword: '' })
    } else {
      toast.error(result.payload ?? t('errors.generic'))
    }
  }

  const handleThemeChange = async (nextTheme: ThemeMode) => {
    dispatch(setTheme(nextTheme))
    const result = await dispatch(updateMyProfile({ theme: nextTheme }))
    if (updateMyProfile.fulfilled.match(result)) {
      toast.success(t('settings.appearance.saved'))
    } else {
      toast.error(result.payload ?? t('errors.generic'))
    }
  }

  const handleDensityChange = async (nextDensity: CardDensity) => {
    dispatch(setCardDensity(nextDensity))
    const result = await dispatch(updateMyProfile({ cardDensity: nextDensity }))
    if (updateMyProfile.fulfilled.match(result)) {
      toast.success(t('settings.appearance.saved'))
    } else {
      toast.error(result.payload ?? t('errors.generic'))
    }
  }

  const handleTextSizeChange = async (nextSize: TextSize) => {
    dispatch(setTextSize(nextSize))
    const result = await dispatch(updateMyProfile({ textSize: nextSize }))
    if (updateMyProfile.fulfilled.match(result)) {
      toast.success(t('settings.appearance.saved'))
    } else {
      toast.error(result.payload ?? t('errors.generic'))
    }
  }

  const handleReduceMotionToggle = async (nextReduceMotion: boolean) => {
    dispatch(setReduceMotion(nextReduceMotion))
    const result = await dispatch(updateMyProfile({ reduceMotion: nextReduceMotion }))
    if (updateMyProfile.fulfilled.match(result)) {
      toast.success(t('settings.appearance.saved'))
    } else {
      toast.error(result.payload ?? t('errors.generic'))
    }
  }

  const handleToggleShortcuts = async (nextEnabled: boolean) => {
    const result = await dispatch(updateMyProfile({ keyboardShortcutsEnabled: nextEnabled }))
    if (updateMyProfile.fulfilled.match(result)) {
      toast.success(
        nextEnabled ? t('settings.shortcuts.enabledToast') : t('settings.shortcuts.disabledToast')
      )
    } else {
      toast.error(result.payload ?? t('errors.generic'))
    }
  }

  const handlePrefChange = (eventType: string, patch: Partial<NotificationPreferenceItem>) => {
    setPrefDraft(prev =>
      prev.map(item => (item.eventType === eventType ? { ...item, ...patch } : item))
    )
  }

  const handleSavePreferences = async () => {
    const result = await dispatch(updateNotificationPreferences({ preferences: prefDraft }))
    if (updateNotificationPreferences.fulfilled.match(result)) {
      toast.success(t('settings.notifications.saved'))
    } else {
      toast.error(result.payload ?? t('errors.generic'))
    }
  }

  const handleEnableDesktopAlerts = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setDesktopPermission('unsupported')
      return
    }
    try {
      const nextPerm = await Notification.requestPermission()
      setDesktopPermission(nextPerm)
      if (nextPerm === 'granted') {
        toast.success(t('notifications.desktopGranted'))
      } else {
        toast.info(t('notifications.desktopDenied'))
      }
    } catch {
      toast.error(t('errors.generic'))
    }
  }

  const handleSendDigest = async () => {
    const result = await dispatch(sendNotificationDigest())
    if (sendNotificationDigest.fulfilled.match(result)) {
      toast.success(
        t('settings.notifications.digestSent', {
          count: result.payload.notificationCount
        })
      )
    } else {
      toast.error(result.payload ?? t('errors.generic'))
    }
  }

  const handleRevokeSession = async (sessionId: string) => {
    const result = await dispatch(revokeMySession(sessionId))
    if (revokeMySession.fulfilled.match(result)) {
      toast.success(t('settings.sessions.revokedOne'))
    } else {
      toast.error(result.payload ?? t('errors.generic'))
    }
  }

  const handleRevokeOtherSessions = async () => {
    const result = await dispatch(revokeOtherMySessions())
    if (revokeOtherMySessions.fulfilled.match(result)) {
      toast.success(t('settings.sessions.revokedOthers', { count: result.payload.revokedCount }))
    } else {
      toast.error(result.payload ?? t('errors.generic'))
    }
  }

  const handleExportPersonalData = async () => {
    const result = await dispatch(exportMyPersonalData())
    if (!exportMyPersonalData.fulfilled.match(result)) {
      toast.error(result.payload ?? t('errors.generic'))
      return
    }

    const serialized = JSON.stringify(result.payload, null, 2)
    const blob = new Blob([serialized], { type: 'application/json' })
    let objectUrl = ''
    try {
      if (typeof URL.createObjectURL === 'function') {
        objectUrl = URL.createObjectURL(blob)
        const anchor = document.createElement('a')
        anchor.href = objectUrl
        anchor.download = 'todo-kanban-personal-data.json'
        document.body.appendChild(anchor)
        anchor.click()
        anchor.remove()
      }
      toast.success(t('settings.account.exportSuccess'))
    } finally {
      if (objectUrl && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(objectUrl)
      }
    }
  }

  const handleConfirmDeleteAccount = async (event: FormEvent) => {
    event.preventDefault()
    if (deleteModal.confirmation !== 'DELETE') {
      toast.error(t('settings.account.deleteKeywordError'))
      return
    }
    if (hasPassword && !deleteModal.currentPassword) {
      toast.error(t('settings.security.currentPasswordRequired'))
      return
    }

    const result = await dispatch(
      deleteMyAccount({
        confirmation: 'DELETE',
        currentPassword: deleteModal.currentPassword || undefined
      })
    )

    if (deleteMyAccount.fulfilled.match(result)) {
      toast.success(t('settings.account.deletedSuccess'))
      setDeleteModal({ open: false, confirmation: '', currentPassword: '' })
      navigate('/login', { replace: true })
    } else {
      toast.error(result.payload ?? t('errors.generic'))
    }
  }

  const displayedAvatar = avatarPreviewUrl ?? effectiveUser?.avatarUrl ?? null
  const displayInitials = getUserInitials(effectiveUser?.fullName ?? '')
  const otherSessionsCount = sessions.filter(item => !item.isCurrent).length

  return (
    <div className="tk-page tk-settings-page">
      <header className="tk-view-page-header">
        <div>
          <h1 className="tk-view-page-header__title">{t('settings.title')}</h1>
          <p className="tk-view-page-header__subtitle">{t('settings.subtitle')}</p>
        </div>
      </header>

      <div className="tk-settings-layout">
        <nav className="tk-settings-nav" aria-label={t('settings.navAria')}>
          {settingsTabDescriptors.map(tabItem => {
            const isActive = activeTab === tabItem.key
            return (
              <button
                key={tabItem.key}
                type="button"
                className={[
                  'tk-settings-nav__item',
                  isActive ? 'tk-settings-nav__item--active' : ''
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => handleSelectTab(tabItem.key)}
              >
                {renderTabIcon(tabItem.key)}
                <span>{t(tabItem.labelKey)}</span>
              </button>
            )
          })}
        </nav>

        <div className="tk-settings-content">
          {profileLoading && !effectiveUser ? (
            <Card padding="lg">
              <Loader label={t('common.loading')} />
            </Card>
          ) : null}

          {activeTab === 'profile' && (
            <Card padding="lg">
              <h2 className="tk-settings-section__title">{t('settings.profile.title')}</h2>
              <p className="tk-settings-section__desc">{t('settings.profile.description')}</p>

              <div className="tk-settings-avatar-row">
                <div className="tk-settings-avatar-preview">
                  {displayedAvatar ? (
                    <img
                      src={displayedAvatar}
                      alt={effectiveUser?.fullName ?? t('settings.profile.avatarAlt')}
                      className="tk-settings-avatar-preview__img"
                    />
                  ) : (
                    <span className="tk-settings-avatar-preview__initials">{displayInitials}</span>
                  )}
                </div>
                <div className="tk-settings-avatar-actions">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="tk-sr-only"
                    aria-label={t('settings.profile.avatarInputAria')}
                    onChange={event => void handleAvatarSelected(event)}
                  />
                  <Btn
                    type="button"
                    variant="secondary"
                    size="sm"
                    leftIcon={<FiUpload />}
                    loading={avatarUploading}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {t('settings.profile.uploadAvatar')}
                  </Btn>
                  <span className="tk-settings-helper">{t('settings.profile.avatarHint')}</span>
                  {avatarError && <span className="tk-view-error">{avatarError}</span>}
                </div>
              </div>

              <form className="tk-settings-form" onSubmit={event => void handleSaveProfile(event)}>
                <div className="tk-settings-grid-two">
                  <Input
                    id="settings-full-name"
                    label={t('settings.profile.fullNameLabel')}
                    value={profileForm.fullName}
                    onChange={event =>
                      setProfileForm(prev => ({ ...prev, fullName: event.target.value }))
                    }
                    required
                  />
                  <Input
                    id="settings-username"
                    label={t('settings.profile.usernameLabel')}
                    value={profileForm.username}
                    onChange={event =>
                      setProfileForm(prev => ({ ...prev, username: event.target.value }))
                    }
                    required
                  />
                </div>

                <div className="tk-view-field">
                  <label htmlFor="settings-bio" className="tk-view-field__label">
                    {t('settings.profile.bioLabel')}
                  </label>
                  <textarea
                    id="settings-bio"
                    className="tk-settings-textarea"
                    rows={3}
                    maxLength={500}
                    placeholder={t('settings.profile.bioPlaceholder')}
                    value={profileForm.bio}
                    onChange={event =>
                      setProfileForm(prev => ({ ...prev, bio: event.target.value }))
                    }
                  />
                </div>

                <div className="tk-settings-grid-two">
                  <div className="tk-view-field">
                    <label htmlFor="settings-timezone" className="tk-view-field__label">
                      {t('settings.profile.timezoneLabel')}
                    </label>
                    <select
                      id="settings-timezone"
                      className="tk-settings-select"
                      value={profileForm.timezone}
                      onChange={event =>
                        setProfileForm(prev => ({ ...prev, timezone: event.target.value }))
                      }
                    >
                      {timezoneOptions.map(zone => (
                        <option key={zone} value={zone}>
                          {zone}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="tk-view-field">
                    <label htmlFor="settings-language" className="tk-view-field__label">
                      {t('settings.profile.languageLabel')}
                    </label>
                    <select
                      id="settings-language"
                      className="tk-settings-select"
                      value={profileForm.language}
                      onChange={event =>
                        setProfileForm(prev => ({
                          ...prev,
                          language: event.target.value as LanguageCode
                        }))
                      }
                    >
                      <option value="es">{t('common.languageEs')}</option>
                      <option value="en">{t('common.languageEn')}</option>
                    </select>
                  </div>
                </div>

                <div className="tk-settings-form__actions">
                  <Btn type="submit" variant="primary" loading={profileSaving}>
                    {t('common.save')}
                  </Btn>
                </div>
              </form>
            </Card>
          )}

          {activeTab === 'security' && (
            <div className="tk-settings-stack">
              <Card padding="lg">
                <h2 className="tk-settings-section__title">
                  {t('settings.security.passwordTitle')}
                </h2>
                <p className="tk-settings-section__desc">
                  {hasPassword
                    ? t('settings.security.passwordDesc')
                    : t('settings.security.passwordCreateDesc')}
                </p>

                <form
                  className="tk-settings-form"
                  onSubmit={event => void handleChangePassword(event)}
                >
                  {hasPassword && (
                    <Input
                      id="settings-current-password"
                      type="password"
                      label={t('settings.security.currentPasswordLabel')}
                      value={passwordForm.currentPassword}
                      onChange={event =>
                        setPasswordForm(prev => ({ ...prev, currentPassword: event.target.value }))
                      }
                      showPasswordToggle
                      showPasswordLabel={t('common.showPassword')}
                      hidePasswordLabel={t('common.hidePassword')}
                    />
                  )}

                  <Input
                    id="settings-new-password"
                    type="password"
                    label={t('settings.security.newPasswordLabel')}
                    value={passwordForm.newPassword}
                    onChange={event =>
                      setPasswordForm(prev => ({ ...prev, newPassword: event.target.value }))
                    }
                    showPasswordToggle
                    showPasswordLabel={t('common.showPassword')}
                    hidePasswordLabel={t('common.hidePassword')}
                  />

                  <PasswordRules password={passwordForm.newPassword} />

                  <Input
                    id="settings-confirm-password"
                    type="password"
                    label={t('settings.security.confirmPasswordLabel')}
                    value={passwordForm.confirmPassword}
                    onChange={event =>
                      setPasswordForm(prev => ({ ...prev, confirmPassword: event.target.value }))
                    }
                    showPasswordToggle
                    showPasswordLabel={t('common.showPassword')}
                    hidePasswordLabel={t('common.hidePassword')}
                  />

                  <div className="tk-settings-form__actions">
                    <Btn type="submit" variant="primary">
                      {t('settings.security.updatePasswordBtn')}
                    </Btn>
                  </div>
                </form>
              </Card>

              <Card padding="lg">
                <h2 className="tk-settings-section__title">{t('settings.security.emailTitle')}</h2>
                <p className="tk-settings-section__desc">
                  {t('settings.security.emailCurrent', { email: effectiveUser?.email ?? '' })}
                </p>

                <form
                  className="tk-settings-form"
                  onSubmit={event => void handleChangeEmail(event)}
                >
                  <Input
                    id="settings-new-email"
                    type="email"
                    label={t('settings.security.newEmailLabel')}
                    value={emailForm.newEmail}
                    onChange={event =>
                      setEmailForm(prev => ({ ...prev, newEmail: event.target.value }))
                    }
                    required
                  />
                  {hasPassword && (
                    <Input
                      id="settings-email-password"
                      type="password"
                      label={t('settings.security.currentPasswordLabel')}
                      value={emailForm.currentPassword}
                      onChange={event =>
                        setEmailForm(prev => ({ ...prev, currentPassword: event.target.value }))
                      }
                      showPasswordToggle
                      showPasswordLabel={t('common.showPassword')}
                      hidePasswordLabel={t('common.hidePassword')}
                    />
                  )}
                  <div className="tk-settings-form__actions">
                    <Btn type="submit" variant="secondary">
                      {t('settings.security.updateEmailBtn')}
                    </Btn>
                  </div>
                </form>
              </Card>
            </div>
          )}

          {activeTab === 'appearance' && (
            <Card padding="lg">
              <h2 className="tk-settings-section__title">{t('settings.appearance.title')}</h2>
              <p className="tk-settings-section__desc">{t('settings.appearance.description')}</p>

              <div className="tk-settings-stack">
                <div className="tk-settings-option-group">
                  <span className="tk-view-field__label">
                    {t('settings.appearance.themeLabel')}
                  </span>
                  <div
                    className="tk-settings-segmented"
                    role="group"
                    aria-label={t('settings.appearance.themeLabel')}
                  >
                    {(['light', 'dark', 'system'] as ThemeMode[]).map(mode => (
                      <button
                        key={mode}
                        type="button"
                        className={[
                          'tk-settings-segmented__btn',
                          uiState.theme === mode ? 'tk-settings-segmented__btn--active' : ''
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        aria-pressed={uiState.theme === mode}
                        onClick={() => void handleThemeChange(mode)}
                      >
                        {mode === 'light'
                          ? t('common.themeLight')
                          : mode === 'dark'
                            ? t('common.themeDark')
                            : t('common.themeSystem')}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="tk-settings-option-group">
                  <span className="tk-view-field__label">
                    {t('settings.appearance.densityLabel')}
                  </span>
                  <div
                    className="tk-settings-segmented"
                    role="group"
                    aria-label={t('settings.appearance.densityLabel')}
                  >
                    {(['comfortable', 'compact'] as CardDensity[]).map(density => (
                      <button
                        key={density}
                        type="button"
                        className={[
                          'tk-settings-segmented__btn',
                          uiState.cardDensity === density
                            ? 'tk-settings-segmented__btn--active'
                            : ''
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        aria-pressed={uiState.cardDensity === density}
                        onClick={() => void handleDensityChange(density)}
                      >
                        {density === 'comfortable'
                          ? t('settings.appearance.densityComfortable')
                          : t('settings.appearance.densityCompact')}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="tk-settings-option-group">
                  <span className="tk-view-field__label">
                    {t('settings.appearance.textSizeLabel')}
                  </span>
                  <div
                    className="tk-settings-segmented"
                    role="group"
                    aria-label={t('settings.appearance.textSizeLabel')}
                  >
                    {(['small', 'normal', 'large'] as TextSize[]).map(size => (
                      <button
                        key={size}
                        type="button"
                        className={[
                          'tk-settings-segmented__btn',
                          uiState.textSize === size ? 'tk-settings-segmented__btn--active' : ''
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        aria-pressed={uiState.textSize === size}
                        onClick={() => void handleTextSizeChange(size)}
                      >
                        {size === 'small'
                          ? t('settings.appearance.textSmall')
                          : size === 'normal'
                            ? t('settings.appearance.textNormal')
                            : t('settings.appearance.textLarge')}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="tk-settings-switch-row">
                  <div>
                    <span className="tk-settings-switch-row__title">
                      {t('settings.appearance.reduceMotionLabel')}
                    </span>
                    <span className="tk-settings-helper">
                      {t('settings.appearance.reduceMotionHint')}
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={uiState.reduceMotion}
                    onChange={event => void handleReduceMotionToggle(event.target.checked)}
                  />
                </label>
              </div>
            </Card>
          )}

          {activeTab === 'shortcuts' && (
            <Card padding="lg">
              <h2 className="tk-settings-section__title">{t('settings.shortcuts.title')}</h2>
              <p className="tk-settings-section__desc">{t('settings.shortcuts.description')}</p>

              <label className="tk-settings-switch-row">
                <div>
                  <span className="tk-settings-switch-row__title">
                    {t('settings.shortcuts.enableLabel')}
                  </span>
                  <span className="tk-settings-helper">{t('settings.shortcuts.enableHint')}</span>
                </div>
                <input
                  type="checkbox"
                  checked={shortcutsEnabled}
                  disabled={profileSaving}
                  onChange={event => void handleToggleShortcuts(event.target.checked)}
                />
              </label>

              <div className="tk-settings-shortcuts-grid">
                {shortcutCatalogCategories.map(category => (
                  <div key={category.id} className="tk-settings-shortcuts-group">
                    <h3 className="tk-settings-shortcuts-group__title">{t(category.titleKey)}</h3>
                    <ul className="tk-shortcuts-list">
                      {category.items.map(item => (
                        <li key={item.descriptionKey} className="tk-shortcuts-list__row">
                          <span className="tk-shortcuts-list__label">{t(item.descriptionKey)}</span>
                          <span className="tk-shortcuts-list__keys">
                            <kbd className="tk-kbd">{item.keys}</kbd>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {activeTab === 'notifications' && (
            <Card padding="lg">
              <div className="tk-settings-header-row">
                <div>
                  <h2 className="tk-settings-section__title">
                    {t('settings.notifications.title')}
                  </h2>
                  <p className="tk-settings-section__desc">
                    {t('settings.notifications.description')}
                  </p>
                </div>
                <div className="tk-settings-header-actions">
                  <Btn
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={sendingDigest}
                    onClick={() => void handleSendDigest()}
                  >
                    {t('settings.notifications.sendDigestBtn')}
                  </Btn>
                  {desktopPermission === 'default' && (
                    <Btn
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleEnableDesktopAlerts()}
                    >
                      {t('notifications.enableDesktop')}
                    </Btn>
                  )}
                  <Badge
                    tone={
                      desktopPermission === 'granted'
                        ? 'success'
                        : desktopPermission === 'denied'
                          ? 'warning'
                          : 'neutral'
                    }
                    size="sm"
                  >
                    {t(`settings.notifications.desktopStatus.${desktopPermission}`)}
                  </Badge>
                </div>
              </div>

              <div className="tk-settings-table-wrap">
                <table className="tk-settings-table">
                  <thead>
                    <tr>
                      <th>{t('settings.notifications.colEvent')}</th>
                      <th>{t('settings.notifications.colInApp')}</th>
                      <th>{t('settings.notifications.colDesktop')}</th>
                      <th>{t('settings.notifications.colEmail')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {notificationEventDescriptors.map(descriptor => {
                      const pref = prefDraft.find(item => item.eventType === descriptor.eventType)
                      const inAppEnabled = pref?.inAppEnabled ?? true
                      const desktopEnabled = pref?.desktopEnabled ?? false
                      const emailFrequency = pref?.emailFrequency ?? 'daily'

                      return (
                        <tr key={descriptor.eventType}>
                          <td>
                            <div className="tk-settings-event-title">{t(descriptor.labelKey)}</div>
                            <div className="tk-settings-helper">{t(descriptor.descriptionKey)}</div>
                          </td>
                          <td>
                            <input
                              type="checkbox"
                              aria-label={`${t(descriptor.labelKey)} - ${t('settings.notifications.colInApp')}`}
                              checked={inAppEnabled}
                              onChange={event =>
                                handlePrefChange(descriptor.eventType, {
                                  inAppEnabled: event.target.checked
                                })
                              }
                            />
                          </td>
                          <td>
                            <input
                              type="checkbox"
                              aria-label={`${t(descriptor.labelKey)} - ${t('settings.notifications.colDesktop')}`}
                              checked={desktopEnabled}
                              onChange={event =>
                                handlePrefChange(descriptor.eventType, {
                                  desktopEnabled: event.target.checked
                                })
                              }
                            />
                          </td>
                          <td>
                            <select
                              className="tk-settings-select tk-settings-select--compact"
                              aria-label={`${t(descriptor.labelKey)} - ${t('settings.notifications.colEmail')}`}
                              value={emailFrequency}
                              onChange={event =>
                                handlePrefChange(descriptor.eventType, {
                                  emailFrequency: event.target.value as EmailFrequency
                                })
                              }
                            >
                              <option value="instant">
                                {t('settings.notifications.freqInstant')}
                              </option>
                              <option value="hourly">
                                {t('settings.notifications.freqHourly')}
                              </option>
                              <option value="daily">{t('settings.notifications.freqDaily')}</option>
                              <option value="never">{t('settings.notifications.freqNever')}</option>
                            </select>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              <div className="tk-settings-form__actions">
                <Btn
                  type="button"
                  variant="primary"
                  loading={preferencesSaving}
                  onClick={() => void handleSavePreferences()}
                >
                  {t('settings.notifications.saveBtn')}
                </Btn>
              </div>
            </Card>
          )}

          {activeTab === 'sessions' && (
            <Card padding="lg">
              <div className="tk-settings-header-row">
                <div>
                  <h2 className="tk-settings-section__title">{t('settings.sessions.title')}</h2>
                  <p className="tk-settings-section__desc">{t('settings.sessions.description')}</p>
                </div>
                {otherSessionsCount > 0 && (
                  <Btn
                    type="button"
                    variant="danger"
                    size="sm"
                    loading={revokingOtherSessions}
                    onClick={() => void handleRevokeOtherSessions()}
                  >
                    {t('settings.sessions.revokeOthersBtn')}
                  </Btn>
                )}
              </div>

              {sessionsLoading && sessions.length === 0 ? (
                <Loader label={t('common.loading')} />
              ) : sessions.length === 0 ? (
                <EmptyState
                  title={t('settings.sessions.emptyTitle')}
                  description={t('settings.sessions.emptyDescription')}
                />
              ) : (
                <ul className="tk-settings-sessions-list">
                  {sessions.map(session => (
                    <li key={session.id} className="tk-settings-session-card">
                      <div className="tk-settings-session-card__info">
                        <div className="tk-settings-session-card__heading">
                          <strong>{session.deviceLabel}</strong>
                          {session.isCurrent && (
                            <Badge tone="brand" size="sm">
                              {t('settings.sessions.currentBadge')}
                            </Badge>
                          )}
                        </div>
                        {session.userAgent && (
                          <span className="tk-settings-helper">{session.userAgent}</span>
                        )}
                        <span className="tk-settings-helper">
                          {t('settings.sessions.metaLine', {
                            ip: session.ipAddress ?? t('settings.sessions.unknownIp'),
                            lastSeen: formatShortDate(session.lastSeenAt, language)
                          })}
                        </span>
                      </div>

                      {!session.isCurrent && (
                        <Btn
                          type="button"
                          variant="ghost"
                          size="sm"
                          loading={revokingSessionId === session.id}
                          onClick={() => void handleRevokeSession(session.id)}
                        >
                          {t('settings.sessions.revokeBtn')}
                        </Btn>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}

          {activeTab === 'account' && (
            <div className="tk-settings-stack">
              <Card padding="lg">
                <h2 className="tk-settings-section__title">{t('settings.account.exportTitle')}</h2>
                <p className="tk-settings-section__desc">
                  {t('settings.account.exportDescription')}
                </p>
                <div className="tk-settings-form__actions">
                  <Btn
                    type="button"
                    variant="secondary"
                    leftIcon={<FiDownload />}
                    loading={exportingData}
                    onClick={() => void handleExportPersonalData()}
                  >
                    {t('settings.account.exportBtn')}
                  </Btn>
                </div>
              </Card>

              <Card padding="lg" className="tk-settings-danger-card">
                <h2 className="tk-settings-section__title">{t('settings.account.deleteTitle')}</h2>
                <p className="tk-settings-section__desc">
                  {t('settings.account.deleteDescription')}
                </p>
                <div className="tk-settings-form__actions">
                  <Btn
                    type="button"
                    variant="danger"
                    leftIcon={<FiTrash2 />}
                    onClick={() =>
                      setDeleteModal({ open: true, confirmation: '', currentPassword: '' })
                    }
                  >
                    {t('settings.account.deleteBtn')}
                  </Btn>
                </div>
              </Card>
            </div>
          )}

          {activeTab === 'plan' && (
            <Card padding="lg">
              <h2 className="tk-settings-section__title">{t('settings.plan.title')}</h2>
              <p className="tk-settings-section__desc">{t('settings.plan.description')}</p>

              {planLoading && !planSummary ? (
                <Loader label={t('common.loading')} />
              ) : !planSummary || planSummary.workspaces.length === 0 ? (
                <EmptyState
                  title={t('settings.plan.emptyTitle')}
                  description={t('settings.plan.emptyDescription')}
                />
              ) : (
                <div className="tk-settings-plan-grid">
                  {planSummary.workspaces.map(ws => (
                    <div key={ws.workspaceId} className="tk-settings-plan-item">
                      <div className="tk-settings-plan-item__header">
                        <div>
                          <h3 className="tk-settings-plan-item__name">{ws.workspaceName}</h3>
                          <span className="tk-settings-helper">{t(`role.${ws.userRole}`)}</span>
                        </div>
                        <PlanBadge tier={ws.planTier} />
                      </div>

                      <div className="tk-settings-plan-metrics">
                        <div className="tk-settings-plan-metric">
                          <span className="tk-settings-helper">
                            {t('settings.plan.boardsMetric')}
                          </span>
                          <strong>
                            {ws.usage.boardsUsed} /{' '}
                            {ws.limits.maxBoardsPerWorkspace ?? t('settings.plan.unlimited')}
                          </strong>
                        </div>
                        <div className="tk-settings-plan-metric">
                          <span className="tk-settings-helper">
                            {t('settings.plan.collaboratorsMetric')}
                          </span>
                          <strong>
                            {ws.usage.collaboratorsUsed} /{' '}
                            {ws.limits.maxCollaboratorsPerWorkspace ?? t('settings.plan.unlimited')}
                          </strong>
                        </div>
                        <div className="tk-settings-plan-metric">
                          <span className="tk-settings-helper">
                            {t('settings.plan.storageMetric')}
                          </span>
                          <strong>{formatStorageBytes(ws.usage.storageBytesUsed)}</strong>
                        </div>
                        <div className="tk-settings-plan-metric">
                          <span className="tk-settings-helper">
                            {t('settings.plan.automationsMetric')}
                          </span>
                          <strong>
                            {ws.usage.automationRunsThisMonth} /{' '}
                            {ws.limits.maxAutomationRunsPerMonth ?? t('settings.plan.unlimited')}
                          </strong>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}
        </div>
      </div>

      <Modal
        open={deleteModal.open}
        onClose={() => setDeleteModal({ open: false, confirmation: '', currentPassword: '' })}
        title={t('settings.account.deleteModalTitle')}
        description={t('settings.account.deleteModalDesc')}
        closeLabel={t('common.close')}
        size="sm"
      >
        <form
          className="tk-settings-form"
          onSubmit={event => void handleConfirmDeleteAccount(event)}
        >
          <Input
            id="delete-account-confirmation"
            label={t('settings.account.deleteKeywordLabel')}
            placeholder="DELETE"
            value={deleteModal.confirmation}
            onChange={event =>
              setDeleteModal(prev => ({ ...prev, confirmation: event.target.value }))
            }
            required
          />
          {hasPassword && (
            <Input
              id="delete-account-password"
              type="password"
              label={t('settings.security.currentPasswordLabel')}
              value={deleteModal.currentPassword}
              onChange={event =>
                setDeleteModal(prev => ({ ...prev, currentPassword: event.target.value }))
              }
              showPasswordToggle
              showPasswordLabel={t('common.showPassword')}
              hidePasswordLabel={t('common.hidePassword')}
              required
            />
          )}
          <div className="tk-view-modal-actions">
            <Btn
              type="button"
              variant="ghost"
              onClick={() => setDeleteModal({ open: false, confirmation: '', currentPassword: '' })}
            >
              {t('common.cancel')}
            </Btn>
            <Btn
              type="submit"
              variant="danger"
              loading={deletingAccount}
              disabled={deleteModal.confirmation !== 'DELETE'}
            >
              {t('settings.account.deleteConfirmBtn')}
            </Btn>
          </div>
        </form>
      </Modal>
    </div>
  )
}
