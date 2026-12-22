import { useEffect, useState } from 'react'
import {
  FiArrowLeft,
  FiArrowRight,
  FiCheck,
  FiCheckCircle,
  FiCompass,
  FiTrello
} from 'react-icons/fi'
import { useNavigate } from 'react-router-dom'
import { toast } from 'react-toastify'
import { Badge } from '@/components/General/Badge'
import { Btn } from '@/components/General/Btn'
import { Modal } from '@/components/General/Modal'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import { updateMyProfile } from '@/store/slices/settingsAdminSlice'
import { fetchWorkspaces } from '@/store/slices/workspaceSlice'
import type { ApiSuccessEnvelope } from '@/types/auth'
import type {
  OnboardingTourModalProps,
  SampleBoardEnsureResult
} from '@/types/offlineAndOnboarding'
import { api, extractApiError } from '@/utils/api'
import { onboardingTourSteps } from '@/utils/backgrounds'
import { writeOnboardingDismissedPref } from '@/utils/storage'

export const OnboardingTourModal = ({ open, onClose, onBoardOpened }: OnboardingTourModalProps) => {
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const { t } = useTranslate()

  const user = useAppSelector(state => state.auth.user)
  const isOffline = useAppSelector(state => state.ui.isOffline)

  const [stepIndex, setStepIndex] = useState(0)
  const [openingSample, setOpeningSample] = useState(false)
  const [savingCompletion, setSavingCompletion] = useState(false)

  useEffect(() => {
    if (open) {
      setStepIndex(0)
    }
  }, [open])

  const totalSteps = onboardingTourSteps.length
  const activeStep = onboardingTourSteps[stepIndex] ?? onboardingTourSteps[0]
  const isLastStep = stepIndex >= totalSteps - 1

  const handleDismiss = () => {
    if (user?.id) {
      writeOnboardingDismissedPref(user.id, true)
    }
    onClose()
  }

  const handleCompleteOrSkip = async () => {
    if (user?.id) {
      writeOnboardingDismissedPref(user.id, true)
    }
    if (user && !user.onboardingCompleted) {
      setSavingCompletion(true)
      await dispatch(updateMyProfile({ onboardingCompleted: true }))
      setSavingCompletion(false)
    }
    onClose()
  }

  const handleOpenSampleBoard = async () => {
    if (isOffline) {
      toast.error(t('offline.actionBlocked'))
      return
    }
    setOpeningSample(true)
    try {
      const response =
        await api.post<ApiSuccessEnvelope<SampleBoardEnsureResult>>('/boards/sample-board')
      const sampleBoard = response.data.data.board
      await dispatch(fetchWorkspaces(true))
      if (user?.id) {
        writeOnboardingDismissedPref(user.id, true)
      }
      if (user && !user.onboardingCompleted) {
        void dispatch(updateMyProfile({ onboardingCompleted: true }))
      }
      toast.success(
        response.data.data.created
          ? t('onboarding.tour.sampleCreated')
          : t('onboarding.tour.sampleOpened')
      )
      onClose()
      if (onBoardOpened) {
        onBoardOpened(sampleBoard.id)
      } else {
        navigate(`/boards/${sampleBoard.id}`)
      }
    } catch (error) {
      toast.error(extractApiError(error, t('errors.generic')).message)
    } finally {
      setOpeningSample(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={handleDismiss}
      title={t('onboarding.tour.title')}
      description={t('onboarding.tour.subtitle')}
      closeLabel={t('common.close')}
      size="lg"
    >
      <div className="tk-tour-modal">
        <div className="tk-tour-modal__progress-row">
          <div className="tk-tour-modal__meta">
            <Badge tone="brand">
              <FiCompass aria-hidden="true" /> {t(activeStep.badgeKey)}
            </Badge>
            <span className="tk-tour-modal__counter">
              {t('onboarding.tour.stepCounter', {
                current: stepIndex + 1,
                total: totalSteps
              })}
            </span>
          </div>

          <div
            className="tk-tour-modal__dots"
            role="tablist"
            aria-label={t('onboarding.tour.title')}
          >
            {onboardingTourSteps.map((step, index) => (
              <button
                key={step.id}
                type="button"
                role="tab"
                aria-selected={index === stepIndex}
                aria-label={t('onboarding.tour.stepCounter', {
                  current: index + 1,
                  total: totalSteps
                })}
                className={[
                  'tk-tour-modal__dot',
                  index === stepIndex ? 'tk-tour-modal__dot--active' : '',
                  index < stepIndex ? 'tk-tour-modal__dot--done' : ''
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => setStepIndex(index)}
              />
            ))}
          </div>
        </div>

        <article className="tk-tour-modal__card">
          <h3 className="tk-tour-modal__step-title">{t(activeStep.titleKey)}</h3>
          <p className="tk-tour-modal__step-desc">{t(activeStep.descriptionKey)}</p>
          <ul className="tk-tour-modal__highlights">
            {activeStep.highlightsKeys.map(pointKey => (
              <li key={pointKey} className="tk-tour-modal__highlight-item">
                <FiCheckCircle aria-hidden="true" />
                <span>{t(pointKey)}</span>
              </li>
            ))}
          </ul>
        </article>

        <div className="tk-tour-modal__sample-box">
          <div className="tk-tour-modal__sample-copy">
            <strong className="tk-tour-modal__sample-title">
              {t('onboarding.tour.sampleBoxTitle')}
            </strong>
            <span className="tk-tour-modal__sample-desc">{t('onboarding.tour.sampleBoxDesc')}</span>
          </div>

          <Btn
            variant="secondary"
            size="sm"
            leftIcon={<FiTrello />}
            loading={openingSample}
            disabled={savingCompletion}
            onClick={() => void handleOpenSampleBoard()}
          >
            {t('onboarding.tour.openSampleBoard')}
          </Btn>
        </div>

        <div className="tk-tour-modal__footer">
          <Btn
            variant="ghost"
            size="sm"
            disabled={openingSample || savingCompletion}
            onClick={() => void handleCompleteOrSkip()}
          >
            {t('onboarding.tour.skip')}
          </Btn>

          <div className="tk-tour-modal__nav">
            <Btn
              variant="secondary"
              size="sm"
              leftIcon={<FiArrowLeft />}
              disabled={stepIndex === 0 || openingSample || savingCompletion}
              onClick={() => setStepIndex(prev => Math.max(0, prev - 1))}
            >
              {t('onboarding.tour.prev')}
            </Btn>

            {isLastStep ? (
              <Btn
                variant="primary"
                size="sm"
                leftIcon={<FiCheck />}
                loading={savingCompletion}
                disabled={openingSample}
                onClick={() => void handleCompleteOrSkip()}
              >
                {t('onboarding.tour.finish')}
              </Btn>
            ) : (
              <Btn
                variant="primary"
                size="sm"
                rightIcon={<FiArrowRight />}
                disabled={openingSample || savingCompletion}
                onClick={() => setStepIndex(prev => Math.min(totalSteps - 1, prev + 1))}
              >
                {t('onboarding.tour.next')}
              </Btn>
            )}
          </div>
        </div>
      </div>
    </Modal>
  )
}
