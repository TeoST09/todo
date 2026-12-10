import { type FormEvent, useState } from 'react'
import { toast } from 'react-toastify'
import { Btn } from '@/components/General/Btn'
import { Modal } from '@/components/General/Modal'
import { PlanBadge } from '@/components/General/PlanBadge'
import { useAppDispatch, useTranslate } from '@/store/hooks'
import { convertKanbanBoardToTemplate } from '@/store/slices/kanbanSlice'
import type { BoardTemplateModalProps } from '@/types/kanban'
import type { TemplateCategory } from '@/types/template'
import type { BoardVisibility } from '@/types/workspace'
import { isPlanAtLeast } from '@/utils/kanbanPalette'

const templateCategoryOptions: TemplateCategory[] = [
  'project_management',
  'marketing',
  'sales',
  'software_development',
  'education',
  'personal'
]

export const BoardTemplateModal = ({
  open,
  board,
  workspace,
  onClose,
  onRequestUpgrade
}: BoardTemplateModalProps) => {
  const dispatch = useAppDispatch()
  const { t } = useTranslate()

  const [category, setCategory] = useState<TemplateCategory>(
    board.templateCategory ?? 'project_management'
  )
  const [visibility, setVisibility] = useState<BoardVisibility>(
    board.templateVisibility ?? 'public'
  )
  const [submitting, setSubmitting] = useState(false)

  const canUsePrivateTemplates = isPlanAtLeast(workspace.planTier, 'premium')

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (visibility !== 'public' && !canUsePrivateTemplates) {
      onRequestUpgrade(t('kanban.template.title'), 'premium')
      return
    }

    setSubmitting(true)
    const result = await dispatch(
      convertKanbanBoardToTemplate({
        boardId: board.id,
        category,
        visibility
      })
    )
    setSubmitting(false)

    if (convertKanbanBoardToTemplate.fulfilled.match(result)) {
      toast.success(t('kanban.template.success'))
      onClose()
    } else if (result.payload?.code === 'PLAN_UPGRADE_REQUIRED') {
      onRequestUpgrade(t('kanban.template.title'), result.payload.requiredPlan ?? 'premium')
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('kanban.template.title')}
      description={t('kanban.template.description')}
      closeLabel={t('common.close')}
      size="sm"
    >
      <form className="tk-modal-stack" onSubmit={event => void handleSubmit(event)}>
        <div>
          <label className="tk-list-menu__field-label" htmlFor="tk-template-category">
            {t('kanban.template.categoryLabel')}
          </label>
          <select
            id="tk-template-category"
            className="tk-list-menu__select"
            value={category}
            onChange={event => setCategory(event.target.value as TemplateCategory)}
          >
            {templateCategoryOptions.map(option => (
              <option key={option} value={option}>
                {t(`templates.category.${option}`)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <div className="tk-board-drawer__item-row">
            <label className="tk-list-menu__field-label" htmlFor="tk-template-visibility">
              {t('kanban.template.visibilityLabel')}
            </label>
            {!canUsePrivateTemplates && <PlanBadge tier="premium" />}
          </div>
          <select
            id="tk-template-visibility"
            className="tk-list-menu__select"
            value={visibility}
            onChange={event => setVisibility(event.target.value as BoardVisibility)}
          >
            <option value="public">{t('visibility.public')}</option>
            <option value="workspace">{t('visibility.workspace')}</option>
            <option value="private">{t('visibility.private')}</option>
          </select>
        </div>

        <div className="tk-board-drawer__item-row">
          <Btn type="button" variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Btn>
          <Btn type="submit" variant="primary" loading={submitting}>
            {t('kanban.template.submit')}
          </Btn>
        </div>
      </form>
    </Modal>
  )
}
