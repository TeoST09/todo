import { useEffect, useState } from 'react'
import { FiArrowRight, FiBookOpen, FiCompass, FiPlay, FiTrello } from 'react-icons/fi'
import { useNavigate } from 'react-router-dom'
import { toast } from 'react-toastify'
import { Btn } from '@/components/General/Btn'
import { Modal } from '@/components/General/Modal'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import { fetchWorkspaces } from '@/store/slices/workspaceSlice'
import type { ApiSuccessEnvelope } from '@/types/auth'
import type { SampleBoardEnsureResult } from '@/types/offlineAndOnboarding'
import type { HelpCenterModalProps, HelpCenterTab } from '@/types/workspace'
import { api, extractApiError } from '@/utils/api'
import { helpGuideTopics, onboardingStepsList } from '@/utils/backgrounds'

export const HelpCenterModal = ({
  open,
  initialTab,
  onClose,
  onStartOnboardingTour
}: HelpCenterModalProps) => {
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const { t } = useTranslate()
  const isOffline = useAppSelector(state => state.ui.isOffline)
  const [activeTab, setActiveTab] = useState<HelpCenterTab>(initialTab)
  const [selectedTopicId, setSelectedTopicId] = useState(helpGuideTopics[0].id)
  const [openingSample, setOpeningSample] = useState(false)

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab)
    }
  }, [open, initialTab])

  const selectedTopic =
    helpGuideTopics.find(topic => topic.id === selectedTopicId) ?? helpGuideTopics[0]

  const handleOnboardingAction = (path: string) => {
    onClose()
    navigate(path)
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
      toast.success(
        response.data.data.created
          ? t('onboarding.tour.sampleCreated')
          : t('onboarding.tour.sampleOpened')
      )
      onClose()
      navigate(`/boards/${sampleBoard.id}`)
    } catch (error) {
      toast.error(extractApiError(error, t('errors.generic')).message)
    } finally {
      setOpeningSample(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('help.title')}
      description={t('help.description')}
      closeLabel={t('common.close')}
      size="lg"
    >
      <div className="tk-help-modal">
        <div className="tk-segmented" role="tablist" aria-label={t('help.title')}>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'guides'}
            className={[
              'tk-segmented__btn',
              activeTab === 'guides' ? 'tk-segmented__btn--active' : ''
            ]
              .filter(Boolean)
              .join(' ')}
            onClick={() => setActiveTab('guides')}
          >
            <FiBookOpen aria-hidden="true" /> {t('help.tabGuides')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'onboarding'}
            className={[
              'tk-segmented__btn',
              activeTab === 'onboarding' ? 'tk-segmented__btn--active' : ''
            ]
              .filter(Boolean)
              .join(' ')}
            onClick={() => setActiveTab('onboarding')}
          >
            <FiCompass aria-hidden="true" /> {t('help.tabOnboarding')}
          </button>
        </div>

        {activeTab === 'guides' ? (
          <div className="tk-help-guides">
            <nav className="tk-help-guides__topics" aria-label={t('help.tabGuides')}>
              {helpGuideTopics.map(topic => (
                <button
                  key={topic.id}
                  type="button"
                  className={[
                    'tk-help-guides__topic-btn',
                    selectedTopic.id === topic.id ? 'tk-help-guides__topic-btn--active' : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => setSelectedTopicId(topic.id)}
                >
                  {t(topic.titleKey)}
                </button>
              ))}
            </nav>

            <article className="tk-help-guides__content">
              <h3 className="tk-help-guides__heading">{t(selectedTopic.titleKey)}</h3>
              <p className="tk-help-guides__summary">{t(selectedTopic.summaryKey)}</p>
              <ol className="tk-help-guides__steps">
                {selectedTopic.stepsKeys.map(stepKey => (
                  <li key={stepKey}>{t(stepKey)}</li>
                ))}
              </ol>
            </article>
          </div>
        ) : (
          <div className="tk-onboarding-grid">
            <div className="tk-help-onboarding-actions">
              <Btn
                variant="primary"
                size="sm"
                leftIcon={<FiTrello />}
                loading={openingSample}
                onClick={() => void handleOpenSampleBoard()}
              >
                {t('onboarding.tour.openSampleBoard')}
              </Btn>
              {onStartOnboardingTour && (
                <Btn
                  variant="secondary"
                  size="sm"
                  leftIcon={<FiPlay />}
                  onClick={() => {
                    onClose()
                    onStartOnboardingTour()
                  }}
                >
                  {t('help.startTourBtn')}
                </Btn>
              )}
            </div>

            {onboardingStepsList.map((step, index) => (
              <div key={step.id} className="tk-onboarding-step">
                <span className="tk-onboarding-step__index">{index + 1}</span>
                <div className="tk-onboarding-step__body">
                  <h3 className="tk-onboarding-step__title">{t(step.titleKey)}</h3>
                  <p className="tk-onboarding-step__description">{t(step.descriptionKey)}</p>
                </div>
                <Btn
                  variant="secondary"
                  size="sm"
                  rightIcon={<FiArrowRight />}
                  onClick={() => handleOnboardingAction(step.actionPath)}
                >
                  {t(step.actionLabelKey)}
                </Btn>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  )
}
