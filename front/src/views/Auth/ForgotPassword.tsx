import { type FormEvent, useState } from 'react'
import { FiCheckCircle, FiMail } from 'react-icons/fi'
import { Link } from 'react-router-dom'
import { AuthShell } from '@/components/Auth/AuthShell'
import { Btn } from '@/components/General/Btn'
import { Input } from '@/components/General/Input'
import { useTranslate } from '@/store/hooks'
import type { ApiSuccessEnvelope, MessageResponse } from '@/types/auth'
import { api, extractApiError } from '@/utils/api'
import { isValidEmail } from '@/utils/mixins'

export const ForgotPassword = () => {
  const { t } = useTranslate()

  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [sentMessage, setSentMessage] = useState('')

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const trimmedEmail = email.trim()
    if (!isValidEmail(trimmedEmail)) {
      setEmailError(t('auth.validation.emailInvalid'))
      return
    }

    setEmailError('')
    setSubmitError('')
    setSubmitting(true)

    try {
      const response = await api.post<ApiSuccessEnvelope<MessageResponse>>(
        '/auth/forgot-password',
        { email: trimmedEmail }
      )
      setSentMessage(response.data.data.message || t('auth.forgot.sentDescription'))
    } catch (error) {
      setSubmitError(extractApiError(error, t('errors.generic')).message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell
      title={t('auth.forgot.title')}
      subtitle={t('auth.forgot.subtitle')}
      footer={
        <p className="tk-auth-switch">
          <Link to="/login" className="tk-link">
            {t('common.backToLogin')}
          </Link>
        </p>
      }
    >
      {sentMessage ? (
        <div className="tk-auth-confirmation" role="status">
          <div className="tk-auth-confirmation__icon" aria-hidden="true">
            <FiCheckCircle />
          </div>
          <h2 className="tk-auth-confirmation__title">{t('auth.forgot.sentTitle')}</h2>
          <p className="tk-auth-confirmation__description">{sentMessage}</p>
          <Link to="/login" className="tk-link-button">
            {t('common.backToLogin')}
          </Link>
        </div>
      ) : (
        <form className="tk-auth-form" onSubmit={handleSubmit} noValidate>
          {submitError && (
            <div className="tk-alert tk-alert--danger" role="alert">
              {submitError}
            </div>
          )}

          <Input
            id="forgot-email"
            name="email"
            type="email"
            autoComplete="email"
            label={t('auth.forgot.emailLabel')}
            placeholder={t('auth.forgot.emailPlaceholder')}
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

          <Btn type="submit" variant="primary" size="lg" fullWidth loading={submitting}>
            {submitting ? t('auth.forgot.submitting') : t('auth.forgot.submit')}
          </Btn>
        </form>
      )}
    </AuthShell>
  )
}
