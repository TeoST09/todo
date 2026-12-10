import { useEffect, useState } from 'react'
import { FiColumns, FiEye, FiLayers, FiLayout, FiSearch } from 'react-icons/fi'
import { useNavigate } from 'react-router-dom'
import { Badge } from '@/components/General/Badge'
import { Btn } from '@/components/General/Btn'
import { Card } from '@/components/General/Card'
import { EmptyState } from '@/components/General/EmptyState'
import { Input } from '@/components/General/Input'
import { Loader } from '@/components/General/Loader'
import { TemplatePreviewModal } from '@/components/Templates/TemplatePreviewModal'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import { fetchTemplates } from '@/store/slices/workspaceSlice'
import type { AbortableRequest } from '@/types/store'
import type { TemplateCategoryFilter } from '@/types/template'
import { resolveBoardBackground } from '@/utils/backgrounds'

const templateCategoryTabs: TemplateCategoryFilter[] = [
  'all',
  'project_management',
  'marketing',
  'sales',
  'software_development',
  'education',
  'personal'
]

export const TemplatesIndex = () => {
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const { t } = useTranslate()

  const templates = useAppSelector(state => state.workspaces.templates)
  const loading = useAppSelector(state => state.workspaces.templatesLoading)
  const workspaces = useAppSelector(state => state.workspaces.workspaces)

  const [activeCategory, setActiveCategory] = useState<TemplateCategoryFilter>('all')
  const [searchText, setSearchText] = useState('')
  const [previewTemplateId, setPreviewTemplateId] = useState<string | null>(null)

  useEffect(() => {
    let request: AbortableRequest | null = null
    const timer = window.setTimeout(() => {
      request = dispatch(
        fetchTemplates({
          category: activeCategory,
          search: searchText
        })
      )
    }, 150)

    return () => {
      window.clearTimeout(timer)
      request?.abort()
    }
  }, [activeCategory, searchText, dispatch])

  return (
    <div className="tk-page">
      <section className="tk-page-hero">
        <div className="tk-page-hero__text">
          <h1 className="tk-page-hero__title">{t('templates.title')}</h1>
          <p className="tk-page-hero__subtitle">{t('templates.subtitle')}</p>
        </div>
      </section>

      <div className="tk-templates-controls">
        <div className="tk-templates-search">
          <Input
            id="tk-templates-search-input"
            label={t('common.search')}
            placeholder={t('templates.searchPlaceholder')}
            leftIcon={<FiSearch />}
            value={searchText}
            onChange={event => setSearchText(event.target.value)}
          />
        </div>

        <div className="tk-templates-tabs" role="tablist" aria-label={t('templates.title')}>
          {templateCategoryTabs.map(category => {
            const isSelected = activeCategory === category
            return (
              <button
                key={category}
                type="button"
                role="tab"
                aria-selected={isSelected}
                className={['tk-template-tab', isSelected ? 'tk-template-tab--active' : '']
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => setActiveCategory(category)}
              >
                {t(`templates.category.${category}`)}
              </button>
            )
          })}
        </div>
      </div>

      {loading && templates.length === 0 ? (
        <div className="tk-page-loader">
          <Loader label={t('common.loading')} />
        </div>
      ) : templates.length === 0 ? (
        <Card padding="lg">
          <EmptyState
            icon={<FiLayout />}
            title={t('templates.emptyTitle')}
            description={t('templates.emptyDescription')}
          />
        </Card>
      ) : (
        <div className="tk-templates-grid">
          {templates.map(template => {
            const bg = resolveBoardBackground(template.backgroundType, template.backgroundValue)
            return (
              <article key={template.id} className="tk-template-card">
                <div className={`tk-template-card__cover ${bg.className}`}>
                  {bg.imageUrl && (
                    <img src={bg.imageUrl} alt="" className="tk-template-card__cover-img" />
                  )}
                  <div className="tk-template-card__badges">
                    <Badge tone="brand" size="sm">
                      {t(`templates.category.${template.category}`)}
                    </Badge>
                    <Badge tone="neutral" size="sm">
                      {t(`visibility.${template.visibility}`)}
                    </Badge>
                  </div>
                </div>

                <div className="tk-template-card__body">
                  <h2 className="tk-template-card__title">{template.title}</h2>
                  {template.description && (
                    <p className="tk-template-card__desc">{template.description}</p>
                  )}

                  <div className="tk-template-card__footer">
                    <div className="tk-template-card__counts">
                      <span>
                        <FiColumns aria-hidden="true" />{' '}
                        {t('templates.listsCount', { count: template.listsCount })}
                      </span>
                      <span>
                        <FiLayers aria-hidden="true" />{' '}
                        {t('templates.cardsCount', { count: template.cardsCount })}
                      </span>
                    </div>

                    <Btn
                      variant="secondary"
                      size="sm"
                      leftIcon={<FiEye />}
                      onClick={() => setPreviewTemplateId(template.id)}
                    >
                      {t('templates.previewAction')}
                    </Btn>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      <TemplatePreviewModal
        open={Boolean(previewTemplateId)}
        templateId={previewTemplateId}
        workspaces={workspaces}
        onClose={() => setPreviewTemplateId(null)}
        onBoardCreated={boardId => navigate(`/boards/${boardId}`)}
      />
    </div>
  )
}
