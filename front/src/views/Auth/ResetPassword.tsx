import { type FormEvent, useState } from 'react'
import { FiCheckCircle, FiKey, FiLock } from 'react-icons/fi'
import { Link, useSearchParams } from 'react-router-dom'
import { AuthShell } from '@/components/Auth/AuthShell'
import { PasswordRules } from '@/components/Auth/PasswordRules'
import { Btn } from '@/components/General/Btn'
import { Input } from '@/components/General/Input'
import { useTranslate } from '@/store/hooks'
import type { ApiSuccessEnvelope, MessageResponse } from '@/types/auth'
import { api, extractApiError } from '@/utils/api'
import { evaluatePasswordStrength } from '@/utils/mixins'

export const ResetPassword = () => {
  const { t } = useTranslate()
  const [searchParams] = useSearchParams()

  const initialToken = searchParams.get('token') ?? ''
  const [token, setToken] = useState(initialToken)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  const [tokenError, setTokenError] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [confirmError, setConfirmError] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [completedMessage, setCompletedMessage] = useState('')

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const trimmedToken = token.trim()
    let hasError = false

    if (trimmedToken.length < 16) {
      setTokenError(t('auth.validation.tokenRequired'))
      hasError = true
    } else {
      setTokenError('')
    }

    if (!evaluatePasswordStrength(newPassword).valid) {
      setPasswordError(t('auth.validation.passwordWeak'))
      hasError = true
    } else {
      setPasswordError('')
    }

    if (confirmPassword !== newPassword) {
      setConfirmError(t('auth.validation.passwordsMismatch'))
      hasError = true
    } else {
      setConfirmError('')
    }

    if (hasError) {
      return
    }

    setSubmitError('')
    setSubmitting(true)

    try {
      const response = await api.post<ApiSuccessEnvelope<MessageResponse>>('/auth/reset-password', {
        token: trimmedToken,
        newPassword
      })
      setCompletedMessage(response.data.data.message || t('auth.reset.successDescription'))
    } catch (error) {
      setSubmitError(extractApiError(error, t('errors.generic')).message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell
      title={t('auth.reset.title')}
      subtitle={t('auth.reset.subtitle')}
      footer={
        <p className="tk-auth-switch">
          <Link to="/login" className="tk-link">
            {t('common.backToLogin')}
          </Link>
        </p>
      }
    >
      {completedMessage ? (
        <div className="tk-auth-confirmation" role="status">
          <div className="tk-auth-confirmation__icon" aria-hidden="true">
            <FiCheckCircle />
          </div>
          <h2 className="tk-auth-confirmation__title">{t('auth.reset.successTitle')}</h2>
          <p className="tk-auth-confirmation__description">{completedMessage}</p>
          <Link to="/login" className="tk-link-button">
            {t('auth.login.submit')}
          </Link>
        </div>
      ) : (
        <form className="tk-auth-form" onSubmit={handleSubmit} noValidate>
          {submitError && (
            <div className="tk-alert tk-alert--danger" role="alert">
              {submitError}
            </div>
          )}

          {!initialToken && (
            <Input
              id="reset-token"
              name="token"
              type="text"
              label={t('auth.reset.tokenLabel')}
              placeholder={t('auth.reset.tokenPlaceholder')}
              leftIcon={<FiKey />}
              value={token}
              error={tokenError}
              required
              onChange={event => {
                setToken(event.target.value)
                if (tokenError) {
                  setTokenError('')
                }
              }}
            />
          )}

          <Input
            id="reset-new-password"
            name="newPassword"
            type="password"
            autoComplete="new-password"
            label={t('auth.reset.newPasswordLabel')}
            placeholder={t('auth.reset.newPasswordPlaceholder')}
            leftIcon={<FiLock />}
            showPasswordToggle
            showPasswordLabel={t('common.showPassword')}
            hidePasswordLabel={t('common.hidePassword')}
            value={newPassword}
            error={passwordError}
            required
            onChange={event => {
              setNewPassword(event.target.value)
              if (passwordError) {
                setPasswordError('')
              }
            }}
          />

          <PasswordRules password={newPassword} />

          <Input
            id="reset-confirm-password"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            label={t('auth.reset.confirmPasswordLabel')}
            placeholder={t('auth.reset.confirmPasswordPlaceholder')}
            leftIcon={<FiLock />}
            showPasswordToggle
            showPasswordLabel={t('common.showPassword')}
            hidePasswordLabel={t('common.hidePassword')}
            value={confirmPassword}
            error={confirmError}
            required
            onChange={event => {
              setConfirmPassword(event.target.value)
              if (confirmError) {
                setConfirmError('')
              }
            }}
          />

          <Btn type="submit" variant="primary" size="lg" fullWidth loading={submitting}>
            {submitting ? t('auth.reset.submitting') : t('auth.reset.submit')}
          </Btn>
        </form>
      )}
    </AuthShell>
  )
}
