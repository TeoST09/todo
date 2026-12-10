import { useEffect, useState } from 'react'
import { FiArrowRight, FiBookOpen, FiCompass } from 'react-icons/fi'
import { useNavigate } from 'react-router-dom'
import { Btn } from '@/components/General/Btn'
import { Modal } from '@/components/General/Modal'
import { useTranslate } from '@/store/hooks'
import type { HelpCenterModalProps, HelpCenterTab } from '@/types/workspace'
import { helpGuideTopics, onboardingStepsList } from '@/utils/backgrounds'

export const HelpCenterModal = ({ open, initialTab, onClose }: HelpCenterModalProps) => {
  const navigate = useNavigate()
  const { t } = useTranslate()
  const [activeTab, setActiveTab] = useState<HelpCenterTab>(initialTab)
  const [selectedTopicId, setSelectedTopicId] = useState(helpGuideTopics[0].id)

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
