import { type FormEvent, useEffect, useState } from 'react'
import { FiAtSign, FiLock, FiMail, FiUser } from 'react-icons/fi'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'react-toastify'
import { AuthShell } from '@/components/Auth/AuthShell'
import { PasswordRules } from '@/components/Auth/PasswordRules'
import { Btn } from '@/components/General/Btn'
import { Input } from '@/components/General/Input'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import { clearAuthError, registerUser } from '@/store/slices/authSlice'
import {
  detectBrowserTimezone,
  evaluatePasswordStrength,
  isValidEmail,
  isValidUsername
} from '@/utils/mixins'

export const Register = () => {
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const { language, t } = useTranslate()
  const { submitting, error } = useAppSelector(state => state.auth)

  const [fullName, setFullName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  const [fullNameError, setFullNameError] = useState('')
  const [usernameError, setUsernameError] = useState('')
  const [emailError, setEmailError] = useState('')
  const [passwordError, setPasswordError] = useState('')

  useEffect(() => {
    return () => {
      dispatch(clearAuthError())
    }
  }, [dispatch])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const trimmedName = fullName.trim()
    const trimmedUsername = username.trim()
    const trimmedEmail = email.trim()
    let hasError = false

    if (trimmedName.length < 2) {
      setFullNameError(t('auth.validation.fullNameRequired'))
      hasError = true
    } else {
      setFullNameError('')
    }

    if (!isValidUsername(trimmedUsername)) {
      setUsernameError(t('auth.validation.usernameInvalid'))
      hasError = true
    } else {
      setUsernameError('')
    }

    if (!isValidEmail(trimmedEmail)) {
      setEmailError(t('auth.validation.emailInvalid'))
      hasError = true
    } else {
      setEmailError('')
    }

    const strength = evaluatePasswordStrength(password)
    if (!strength.valid) {
      setPasswordError(t('auth.validation.passwordWeak'))
      hasError = true
    } else {
      setPasswordError('')
    }

    if (hasError) {
      return
    }

    const resultAction = await dispatch(
      registerUser({
        fullName: trimmedName,
        username: trimmedUsername,
        email: trimmedEmail,
        password,
        language,
        timezone: detectBrowserTimezone()
      })
    )

    if (registerUser.fulfilled.match(resultAction)) {
      toast.success(t('auth.register.success'))
      navigate('/', { replace: true })
    }
  }

  return (
    <AuthShell
      title={t('auth.register.title')}
      subtitle={t('auth.register.subtitle')}
      footer={
        <p className="tk-auth-switch">
          <span>{t('auth.register.hasAccount')}</span>{' '}
          <Link to="/login" className="tk-link">
            {t('auth.register.loginLink')}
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
          id="register-full-name"
          name="fullName"
          type="text"
          autoComplete="name"
          label={t('auth.register.fullNameLabel')}
          placeholder={t('auth.register.fullNamePlaceholder')}
          leftIcon={<FiUser />}
          value={fullName}
          error={fullNameError}
          required
          onChange={event => {
            setFullName(event.target.value)
            if (fullNameError) {
              setFullNameError('')
            }
          }}
        />

        <Input
          id="register-username"
          name="username"
          type="text"
          autoComplete="username"
          label={t('auth.register.usernameLabel')}
          placeholder={t('auth.register.usernamePlaceholder')}
          helperText={t('auth.register.usernameHelper')}
          leftIcon={<FiAtSign />}
          value={username}
          error={usernameError}
          required
          onChange={event => {
            setUsername(event.target.value)
            if (usernameError) {
              setUsernameError('')
            }
          }}
        />

        <Input
          id="register-email"
          name="email"
          type="email"
          autoComplete="email"
          label={t('auth.register.emailLabel')}
          placeholder={t('auth.register.emailPlaceholder')}
          leftIcon={<FiMail />}
          value={email}
          error={emailError}
          required
          onChange={event => {
            setEmail(event.target.value)
            if (emailError) {
              setEmailError('')
            }
          }}
        />

        <Input
          id="register-password"
          name="password"
          type="password"
          autoComplete="new-password"
          label={t('auth.register.passwordLabel')}
          placeholder={t('auth.register.passwordPlaceholder')}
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

        <PasswordRules password={password} />

        <Btn type="submit" variant="primary" size="lg" fullWidth loading={submitting}>
          {submitting ? t('auth.register.submitting') : t('auth.register.submit')}
        </Btn>
      </form>
    </AuthShell>
  )
}
