import { type FormEvent, useEffect, useState } from 'react'
import { FiLock, FiMail } from 'react-icons/fi'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'react-toastify'
import { AuthShell } from '@/components/Auth/AuthShell'
import { GoogleAuthButton } from '@/components/Auth/GoogleAuthButton'
import { Btn } from '@/components/General/Btn'
import { Input } from '@/components/General/Input'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import { clearAuthError, fetchAuthProviders, loginUser } from '@/store/slices/authSlice'

export const Login = () => {
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const { t } = useTranslate()
  const providers = useAppSelector(state => state.auth.providers)
  const providersLoaded = useAppSelector(state => state.auth.providersLoaded)
  const providersLoading = useAppSelector(state => state.auth.providersLoading)
  const submitting = useAppSelector(state => state.auth.submitting)
  const error = useAppSelector(state => state.auth.error)

  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [identifierError, setIdentifierError] = useState('')
  const [passwordError, setPasswordError] = useState('')

  useEffect(() => {
    if (!providersLoaded && !providersLoading) {
      dispatch(fetchAuthProviders())
    }
  }, [dispatch, providersLoaded, providersLoading])

  useEffect(() => {
    return () => {
      dispatch(clearAuthError())
    }
  }, [dispatch])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const trimmedIdentifier = identifier.trim()
    let hasError = false

    if (trimmedIdentifier.length < 3) {
      setIdentifierError(t('auth.validation.identifierRequired'))
      hasError = true
    } else {
      setIdentifierError('')
    }

    if (password.length === 0) {
      setPasswordError(t('auth.validation.passwordRequired'))
      hasError = true
    } else {
      setPasswordError('')
    }

    if (hasError) {
      return
    }

    const resultAction = await dispatch(
      loginUser({
        identifier: trimmedIdentifier,
        password
      })
    )

    if (loginUser.fulfilled.match(resultAction)) {
      toast.success(t('auth.login.success'))
      navigate('/', { replace: true })
    }
  }

  return (
    <AuthShell
      title={t('auth.login.title')}
      subtitle={t('auth.login.subtitle')}
      footer={
        <p className="tk-auth-switch">
          <span>{t('auth.login.noAccount')}</span>{' '}
          <Link to="/register" className="tk-link">
            {t('auth.login.registerLink')}
          </Link>
        </p>
      }
    >
      <form className="tk-auth-form" onSubmit={handleSubmit} noValidate>
        {error && (
          <div className="tk-alert tk-alert--danger" role="alert">
            {error}
          </div>
        )}

        <Input
          id="login-identifier"
          name="identifier"
          type="text"
          autoComplete="username"
          label={t('auth.login.identifierLabel')}
          placeholder={t('auth.login.identifierPlaceholder')}
          leftIcon={<FiMail />}
          value={identifier}
          error={identifierError}
          required
          onChange={event => {
            setIdentifier(event.target.value)
            if (identifierError) {
              setIdentifierError('')
            }
          }}
        />

        <div className="tk-auth-password-group">
          <Input
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            label={t('auth.login.passwordLabel')}
            placeholder={t('auth.login.passwordPlaceholder')}
            leftIcon={<FiLock />}
            showPasswordToggle
            showPasswordLabel={t('common.showPassword')}
            hidePasswordLabel={t('common.hidePassword')}
            value={password}
            error={passwordError}
            required
            onChange={event => {
              setPassword(event.target.value)
              if (passwordError) {
                setPasswordError('')
              }
            }}
          />

          <div className="tk-auth-inline-action">
            <Link to="/forgot-password" className="tk-link tk-link--subtle">
              {t('auth.login.forgotLink')}
            </Link>
          </div>
        </div>

        <Btn type="submit" variant="primary" size="lg" fullWidth loading={submitting}>
          {submitting ? t('auth.login.submitting') : t('auth.login.submit')}
        </Btn>

        {providers.googleEnabled && (
          <div className="tk-auth-provider-section">
            <div className="tk-auth-divider">
              <span>{t('auth.login.orContinueWith')}</span>
            </div>
            <GoogleAuthButton
              disabled={submitting}
              onSuccess={() => {
                navigate('/', { replace: true })
              }}
            />
          </div>
        )}
      </form>
    </AuthShell>
  )
}
