import { useState } from 'react'
import { FiGrid, FiLogOut, FiMonitor, FiMoon, FiSun } from 'react-icons/fi'
import { useNavigate } from 'react-router-dom'
import { toast } from 'react-toastify'
import { Badge } from '@/components/General/Badge'
import { Btn } from '@/components/General/Btn'
import { Card } from '@/components/General/Card'
import { ConfirmDialog } from '@/components/General/ConfirmDialog'
import { Dropdown } from '@/components/General/Dropdown'
import { EmptyState } from '@/components/General/EmptyState'
import { PlanBadge } from '@/components/General/PlanBadge'
import { Version } from '@/components/General/Version'
import logoUrl from '@/resources/img/logo.svg'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import { logoutUser } from '@/store/slices/authSlice'
import {
  setCardDensity,
  setLanguage,
  setReduceMotion,
  setTextSize,
  setTheme
} from '@/store/slices/uiSlice'
import type { DropdownItem } from '@/types/components'
import type { CardDensity, LanguageCode, SegmentedOption, TextSize, ThemeMode } from '@/types/ui'
import { getUserInitials } from '@/utils/mixins'

export const HomeIndex = () => {
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const { t } = useTranslate()

  const user = useAppSelector(state => state.auth.user)
  const submitting = useAppSelector(state => state.auth.submitting)
  const ui = useAppSelector(state => state.ui)

  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false)

  const handleConfirmLogout = async () => {
    await dispatch(logoutUser())
    setLogoutDialogOpen(false)
    toast.success(t('auth.logout.success'))
    navigate('/login', { replace: true })
  }

  const themeOptions: SegmentedOption<ThemeMode>[] = [
    { value: 'light', label: t('common.themeLight') },
    { value: 'dark', label: t('common.themeDark') },
    { value: 'system', label: t('common.themeSystem') }
  ]

  const densityOptions: SegmentedOption<CardDensity>[] = [
    { value: 'comfortable', label: t('common.densityComfortable') },
    { value: 'compact', label: t('common.densityCompact') }
  ]

  const textSizeOptions: SegmentedOption<TextSize>[] = [
    { value: 'small', label: t('common.textSizeSmall') },
    { value: 'normal', label: t('common.textSizeNormal') },
    { value: 'large', label: t('common.textSizeLarge') }
  ]

  const languageOptions: SegmentedOption<LanguageCode>[] = [
    { value: 'es', label: t('common.languageEs') },
    { value: 'en', label: t('common.languageEn') }
  ]

  const userMenuItems: DropdownItem[] = [
    {
      id: 'switch-theme-light',
      label: `${t('common.theme')}: ${t('common.themeLight')}`,
      icon: <FiSun />,
      disabled: ui.theme === 'light',
      onSelect: () => {
        dispatch(setTheme('light'))
      }
    },
    {
      id: 'switch-theme-dark',
      label: `${t('common.theme')}: ${t('common.themeDark')}`,
      icon: <FiMoon />,
      disabled: ui.theme === 'dark',
      onSelect: () => {
        dispatch(setTheme('dark'))
      }
    },
    {
      id: 'switch-theme-system',
      label: `${t('common.theme')}: ${t('common.themeSystem')}`,
      icon: <FiMonitor />,
      disabled: ui.theme === 'system',
      onSelect: () => {
        dispatch(setTheme('system'))
      }
    },
    {
      id: 'sign-out',
      label: t('common.logout'),
      icon: <FiLogOut />,
      danger: true,
      onSelect: () => {
        setLogoutDialogOpen(true)
      }
    }
  ]

  const displayName = user?.fullName ?? t('brand.name')
  const initials = getUserInitials(displayName)

  return (
    <div className="tk-shell">
      <header className="tk-topbar">
        <div className="tk-brand-mark">
          <img src={logoUrl} alt={t('brand.name')} className="tk-brand-mark__logo" />
          <span className="tk-brand-mark__name">{t('brand.name')}</span>
        </div>

        <div className="tk-topbar__actions">
          <PlanBadge tier="free" showUpgradeHint />

          <Version />

          <Dropdown
            trigger={
              <span className="tk-avatar-chip">
                <span className="tk-avatar-chip__initials" aria-hidden="true">
                  {initials}
                </span>
                <span className="tk-avatar-chip__name">{displayName}</span>
              </span>
            }
            triggerAriaLabel={t('common.menu')}
            items={userMenuItems}
          />
        </div>
      </header>

      <main className="tk-shell-main">
        <section className="tk-shell-hero">
          <div>
            <h1 className="tk-shell-hero__title">{t('home.greeting', { name: displayName })}</h1>
            <p className="tk-shell-hero__subtitle">{t('home.subtitle')}</p>
          </div>

          <Btn
            variant="secondary"
            leftIcon={<FiLogOut />}
            onClick={() => setLogoutDialogOpen(true)}
          >
            {t('common.logout')}
          </Btn>
        </section>

        <div className="tk-home-grid">
          <Card padding="lg" ariaLabel={t('home.accountSectionTitle')}>
            <div className="tk-section-head">
              <h2 className="tk-section-head__title">{t('home.accountSectionTitle')}</h2>
              <Badge tone="success" size="sm">
                {t('home.accountRole')}
              </Badge>
            </div>

            <dl className="tk-meta-list">
              <div className="tk-meta-list__row">
                <dt>{t('home.usernameLabel')}</dt>
                <dd>{user?.username ?? '-'}</dd>
              </div>
              <div className="tk-meta-list__row">
                <dt>{t('home.emailLabel')}</dt>
                <dd>{user?.email ?? '-'}</dd>
              </div>
            </dl>
          </Card>

          <Card padding="lg" ariaLabel={t('home.preferencesTitle')}>
            <div className="tk-section-head">
              <h2 className="tk-section-head__title">{t('home.preferencesTitle')}</h2>
            </div>
            <p className="tk-section-subtitle">{t('home.preferencesSubtitle')}</p>

            <div className="tk-pref-groups">
              <div className="tk-pref-group">
                <span className="tk-pref-group__label">{t('common.theme')}</span>
                <div className="tk-segmented" role="group" aria-label={t('common.theme')}>
                  {themeOptions.map(option => (
                    <button
                      key={option.value}
                      type="button"
                      className={[
                        'tk-segmented__btn',
                        ui.theme === option.value ? 'tk-segmented__btn--active' : ''
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      aria-pressed={ui.theme === option.value}
                      onClick={() => dispatch(setTheme(option.value))}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="tk-pref-group">
                <span className="tk-pref-group__label">{t('common.language')}</span>
                <div className="tk-segmented" role="group" aria-label={t('common.language')}>
                  {languageOptions.map(option => (
                    <button
                      key={option.value}
                      type="button"
                      className={[
                        'tk-segmented__btn',
                        ui.language === option.value ? 'tk-segmented__btn--active' : ''
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      aria-pressed={ui.language === option.value}
                      onClick={() => dispatch(setLanguage(option.value))}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="tk-pref-group">
                <span className="tk-pref-group__label">{t('common.density')}</span>
                <div className="tk-segmented" role="group" aria-label={t('common.density')}>
                  {densityOptions.map(option => (
                    <button
                      key={option.value}
                      type="button"
                      className={[
                        'tk-segmented__btn',
                        ui.cardDensity === option.value ? 'tk-segmented__btn--active' : ''
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      aria-pressed={ui.cardDensity === option.value}
                      onClick={() => dispatch(setCardDensity(option.value))}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="tk-pref-group">
                <span className="tk-pref-group__label">{t('common.textSize')}</span>
                <div className="tk-segmented" role="group" aria-label={t('common.textSize')}>
                  {textSizeOptions.map(option => (
                    <button
                      key={option.value}
                      type="button"
                      className={[
                        'tk-segmented__btn',
                        ui.textSize === option.value ? 'tk-segmented__btn--active' : ''
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      aria-pressed={ui.textSize === option.value}
                      onClick={() => dispatch(setTextSize(option.value))}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="tk-pref-group tk-pref-group--inline">
                <span className="tk-pref-group__label">{t('common.reduceMotion')}</span>
                <Btn
                  variant={ui.reduceMotion ? 'primary' : 'secondary'}
                  size="sm"
                  aria-pressed={ui.reduceMotion}
                  onClick={() => dispatch(setReduceMotion(!ui.reduceMotion))}
                >
                  {ui.reduceMotion ? t('common.enabled') : t('common.disabled')}
                </Btn>
              </div>
            </div>
          </Card>
        </div>

        <Card padding="lg" ariaLabel={t('home.workspacesTitle')}>
          <EmptyState
            icon={<FiGrid />}
            title={t('home.workspacesEmptyTitle')}
            description={t('home.workspacesEmptyDescription')}
          />
        </Card>
      </main>

      <ConfirmDialog
        open={logoutDialogOpen}
        title={t('auth.logout.confirmTitle')}
        description={t('auth.logout.confirmDescription')}
        confirmLabel={t('common.logout')}
        cancelLabel={t('common.cancel')}
        closeLabel={t('common.close')}
        tone="danger"
        loading={submitting}
        onConfirm={handleConfirmLogout}
        onCancel={() => setLogoutDialogOpen(false)}
      />
    </div>
  )
}
