import { type FormEvent, useEffect, useState } from 'react'
import { FiCheckCircle, FiMail } from 'react-icons/fi'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'react-toastify'
import { Btn } from '@/components/General/Btn'
import { Card } from '@/components/General/Card'
import { Input } from '@/components/General/Input'
import { useAppDispatch, useTranslate } from '@/store/hooks'
import { acceptWorkspaceInvitation, fetchWorkspaces } from '@/store/slices/workspaceSlice'
import type { AcceptWorkspaceInvitationResult } from '@/types/workspace'

export const AcceptInvitation = () => {
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { t } = useTranslate()

  const tokenFromUrl = (searchParams.get('token') ?? '').trim()
  const [token, setToken] = useState(tokenFromUrl)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [accepted, setAccepted] = useState<AcceptWorkspaceInvitationResult | null>(null)

  useEffect(() => {
    if (tokenFromUrl) {
      setToken(tokenFromUrl)
    }
  }, [tokenFromUrl])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)

    if (token.trim().length < 8) {
      setError(t('invitation.accept.missingToken'))
      return
    }

    setSubmitting(true)
    const result = await dispatch(acceptWorkspaceInvitation(token.trim()))
    setSubmitting(false)

    if (acceptWorkspaceInvitation.fulfilled.match(result)) {
      setAccepted(result.payload)
      void dispatch(fetchWorkspaces(true))
      toast.success(t('invitation.accept.successTitle'))
      return
    }

    const message = result.payload?.message ?? t('errors.generic')
    setError(message)
    toast.error(message)
  }

  return (
    <div className="tk-page tk-page--narrow">
      <Card padding="lg">
        {accepted ? (
          <div className="tk-auth-confirmation">
            <span className="tk-auth-confirmation__icon" aria-hidden="true">
              <FiCheckCircle />
            </span>
            <h1 className="tk-auth-confirmation__title">{t('invitation.accept.successTitle')}</h1>
            <p className="tk-auth-confirmation__description">
              {t('invitation.accept.successDescription', {
                workspace: accepted.workspaceName,
                role: t(`role.${accepted.role}`)
              })}
            </p>
            <Btn
              variant="primary"
              onClick={() => navigate(`/boards?workspace=${accepted.workspaceId}`)}
            >
              {t('invitation.accept.goToBoards')}
            </Btn>
          </div>
        ) : (
          <form className="tk-form-stack" onSubmit={handleSubmit} noValidate>
            <div className="tk-section-head">
              <h1 className="tk-page-hero__title">{t('invitation.accept.title')}</h1>
            </div>
            <p className="tk-section-subtitle">{t('invitation.accept.subtitle')}</p>

            {error && (
              <div className="tk-alert tk-alert--danger" role="alert">
                {error}
              </div>
            )}

            <Input
              id="tk-invitation-token"
              label={t('invitation.accept.tokenLabel')}
              placeholder={t('invitation.accept.tokenPlaceholder')}
              leftIcon={<FiMail />}
              required
              value={token}
              onChange={event => setToken(event.target.value)}
            />

            <div className="tk-form-actions">
              <Btn variant="secondary" type="button" onClick={() => navigate('/boards')}>
                {t('common.cancel')}
              </Btn>
              <Btn variant="primary" type="submit" loading={submitting}>
                {submitting ? t('invitation.accept.processing') : t('invitation.accept.submit')}
              </Btn>
            </div>
          </form>
        )}
      </Card>
    </div>
  )
}
