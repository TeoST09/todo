import { FiGift } from 'react-icons/fi'
import { Badge } from '@/components/General/Badge'
import { EmptyState } from '@/components/General/EmptyState'
import { Loader } from '@/components/General/Loader'
import { Modal } from '@/components/General/Modal'
import { useTranslate } from '@/store/hooks'
import type { ChangelogModalProps } from '@/types/workspace'
import { formatShortDate } from '@/utils/mixins'

export const ChangelogModal = ({ open, entries, loading, onClose }: ChangelogModalProps) => {
  const { language, t } = useTranslate()

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('changelog.title')}
      description={t('changelog.description')}
      closeLabel={t('common.close')}
      size="md"
    >
      {loading ? (
        <div className="tk-modal-centered">
          <Loader label={t('common.loading')} />
        </div>
      ) : entries.length === 0 ? (
        <EmptyState
          icon={<FiGift />}
          title={t('changelog.title')}
          description={t('changelog.empty')}
        />
      ) : (
        <ul className="tk-changelog-list">
          {entries.map(entry => {
            const title = language === 'en' ? entry.titleEn : entry.titleEs
            const summary = language === 'en' ? entry.summaryEn : entry.summaryEs
            return (
              <li key={entry.versionTag} className="tk-changelog-list__item">
                <div className="tk-changelog-list__meta">
                  <Badge tone="brand" size="sm">
                    v{entry.versionTag}
                  </Badge>
                  <span className="tk-changelog-list__date">
                    {formatShortDate(entry.publishedAt, language)}
                  </span>
                </div>
                <h3 className="tk-changelog-list__title">{title}</h3>
                <p className="tk-changelog-list__summary">{summary}</p>
              </li>
            )
          })}
        </ul>
      )}
    </Modal>
  )
}
