import { FiGlobe, FiMonitor, FiMoon, FiSun } from 'react-icons/fi'
import { Card } from '@/components/General/Card'
import { Dropdown } from '@/components/General/Dropdown'
import { Version } from '@/components/General/Version'
import logoUrl from '@/resources/img/logo.svg'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import { setLanguage, setTheme } from '@/store/slices/uiSlice'
import type { AuthShellProps, DropdownItem } from '@/types/components'

export const AuthShell = ({ title, subtitle, children, footer }: AuthShellProps) => {
  const dispatch = useAppDispatch()
  const { theme, language } = useAppSelector(state => state.ui)
  const { t } = useTranslate()

  const languageItems: DropdownItem[] = [
    {
      id: 'lang-es',
      label: t('common.languageEs'),
      disabled: language === 'es',
      onSelect: () => {
        dispatch(setLanguage('es'))
      }
    },
    {
      id: 'lang-en',
      label: t('common.languageEn'),
      disabled: language === 'en',
      onSelect: () => {
        dispatch(setLanguage('en'))
      }
    }
  ]

  const themeItems: DropdownItem[] = [
    {
      id: 'theme-light',
      label: t('common.themeLight'),
      icon: <FiSun />,
      disabled: theme === 'light',
      onSelect: () => {
        dispatch(setTheme('light'))
      }
    },
    {
      id: 'theme-dark',
      label: t('common.themeDark'),
      icon: <FiMoon />,
      disabled: theme === 'dark',
      onSelect: () => {
        dispatch(setTheme('dark'))
      }
    },
    {
      id: 'theme-system',
      label: t('common.themeSystem'),
      icon: <FiMonitor />,
      disabled: theme === 'system',
      onSelect: () => {
        dispatch(setTheme('system'))
      }
    }
  ]

  const activeThemeIcon =
    theme === 'dark' ? (
      <FiMoon aria-hidden="true" />
    ) : theme === 'light' ? (
      <FiSun aria-hidden="true" />
    ) : (
      <FiMonitor aria-hidden="true" />
    )

  return (
    <div className="tk-auth-page">
      <header className="tk-auth-topbar">
        <div className="tk-brand-mark">
          <img src={logoUrl} alt={t('brand.name')} className="tk-brand-mark__logo" />
          <span className="tk-brand-mark__name">{t('brand.name')}</span>
        </div>

        <div className="tk-auth-topbar__controls">
          <Dropdown
            trigger={
              <span className="tk-auth-control-chip">
                <FiGlobe aria-hidden="true" />
                <span>{language === 'es' ? t('common.languageEs') : t('common.languageEn')}</span>
              </span>
            }
            triggerAriaLabel={t('common.language')}
            items={languageItems}
          />

          <Dropdown
            trigger={
              <span className="tk-auth-control-chip">
                {activeThemeIcon}
                <span>
                  {theme === 'light'
                    ? t('common.themeLight')
                    : theme === 'dark'
                      ? t('common.themeDark')
                      : t('common.themeSystem')}
                </span>
              </span>
            }
            triggerAriaLabel={t('common.theme')}
            items={themeItems}
          />
        </div>
      </header>

      <main className="tk-auth-main">
        <div className="tk-auth-container">
          <Card padding="lg" elevated className="tk-auth-card">
            <div className="tk-auth-card__header">
              <h1 className="tk-auth-card__title">{title}</h1>
              <p className="tk-auth-card__subtitle">{subtitle}</p>
            </div>

            <div className="tk-auth-card__body">{children}</div>

            {footer && <div className="tk-auth-card__footer">{footer}</div>}
          </Card>
        </div>
      </main>

      <footer className="tk-auth-footer">
        <span className="tk-auth-footer__tagline">{t('brand.tagline')}</span>
        <Version className="tk-auth-footer__version" />
      </footer>
    </div>
  )
}
