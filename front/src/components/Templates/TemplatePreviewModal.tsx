import { type FormEvent, useEffect, useState } from 'react'
import { FiCheckSquare, FiColumns } from 'react-icons/fi'
import { toast } from 'react-toastify'
import { Badge } from '@/components/General/Badge'
import { Btn } from '@/components/General/Btn'
import { Input } from '@/components/General/Input'
import { Loader } from '@/components/General/Loader'
import { Modal } from '@/components/General/Modal'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import { createBoardFromTemplate } from '@/store/slices/workspaceSlice'
import type { ApiSuccessEnvelope } from '@/types/auth'
import type {
  TemplatePreviewApiData,
  TemplatePreviewModalProps,
  TemplatePreviewResponse
} from '@/types/template'
import type { BoardVisibility } from '@/types/workspace'
import { api, extractApiError, isRequestCanceled } from '@/utils/api'
import { resolveBoardBackground } from '@/utils/backgrounds'

export const TemplatePreviewModal = ({
  open,
  templateId,
  workspaces,
  onClose,
  onBoardCreated
}: TemplatePreviewModalProps) => {
  const dispatch = useAppDispatch()
  const { t } = useTranslate()

  const submitting = useAppSelector(state => state.workspaces.submitting)

  const [preview, setPreview] = useState<TemplatePreviewResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [workspaceId, setWorkspaceId] = useState('')
  const [boardTitle, setBoardTitle] = useState('')
  const [visibility, setVisibility] = useState<BoardVisibility>('workspace')
  const [submitError, setSubmitError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) {
      return
    }
    setWorkspaceId(current => {
      if (current && workspaces.some(item => item.id === current)) {
        return current
      }
      return workspaces[0]?.id ?? ''
    })
  }, [open, workspaces])

  useEffect(() => {
    if (!open || !templateId) {
      return
    }

    const controller = new AbortController()
    setLoading(true)
    setLoadError(null)
    setSubmitError(null)
    setPreview(null)

    const loadPreview = async () => {
      try {
        const response = await api.get<ApiSuccessEnvelope<TemplatePreviewApiData>>(
          `/templates/${templateId}`,
          { signal: controller.signal }
        )
        if (!controller.signal.aborted) {
          const loaded = response.data.data.template
          setPreview(loaded)
          setBoardTitle(loaded.title)
          setLoading(false)
        }
      } catch (error) {
        if (controller.signal.aborted || isRequestCanceled(error)) {
          return
        }
        const extracted = extractApiError(error, '')
        setLoadError(extracted.message || null)
        setLoading(false)
      }
    }

    void loadPreview()

    return () => {
      controller.abort()
    }
  }, [open, templateId])

  const handleUseTemplate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!preview) {
      return
    }
    setSubmitError(null)

    if (!workspaceId) {
      setSubmitError(t('createModal.boardWorkspaceRequired'))
      return
    }

    const result = await dispatch(
      createBoardFromTemplate({
        templateId: preview.id,
        workspaceId,
        title: boardTitle.trim() || preview.title,
        visibility
      })
    )

    if (createBoardFromTemplate.fulfilled.match(result)) {
      toast.success(t('templates.usedSuccess'))
      onClose()
      onBoardCreated(result.payload.board.id)
      return
    }

    const message = result.payload?.message ?? t('errors.generic')
    setSubmitError(message)
    toast.error(message)
  }

  const bg = preview
    ? resolveBoardBackground(preview.backgroundType, preview.backgroundValue)
    : null

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={preview?.title ?? t('templates.previewModalTitle')}
      description={preview?.description ?? t('templates.previewModalDescription')}
      closeLabel={t('common.close')}
      size="lg"
    >
      {loading ? (
        <div className="tk-modal-centered">
          <Loader label={t('common.loading')} />
        </div>
      ) : loadError || !preview ? (
        <div className="tk-alert tk-alert--danger" role="alert">
          {loadError ?? t('errors.generic')}
        </div>
      ) : (
        <div className="tk-template-preview">
          <div className={`tk-template-preview__banner ${bg?.className ?? ''}`}>
            {bg?.imageUrl && (
              <img src={bg.imageUrl} alt="" className="tk-template-preview__banner-img" />
            )}
            <div className="tk-template-preview__badges">
              <Badge tone="brand" size="sm">
                {t(`templates.category.${preview.category}`)}
              </Badge>
              <Badge tone="neutral" size="sm">
                {t(`visibility.${preview.visibility}`)}
              </Badge>
            </div>
          </div>

          <div className="tk-template-preview__lists" aria-label={t('templates.previewModalTitle')}>
            {preview.lists.map(list => (
              <div key={list.id} className={`tk-template-list tk-template-list--${list.colorKey}`}>
                <div className="tk-template-list__header">
                  <FiColumns aria-hidden="true" />
                  <span>{list.title}</span>
                </div>

                <ul className="tk-template-list__cards">
                  {list.cards.map(card => (
                    <li key={card.id} className="tk-template-list__card">
                      <span className="tk-template-list__card-title">{card.title}</span>
                      {card.labels.length > 0 && (
                        <div className="tk-template-list__labels">
                          {card.labels.map(label => (
                            <span key={label} className="tk-template-list__label-chip">
                              {label}
                            </span>
                          ))}
                        </div>
                      )}
                      {card.checklists.length > 0 && (
                        <span className="tk-template-list__meta">
                          <FiCheckSquare aria-hidden="true" />
                          <span>
                            {card.checklists.reduce((sum, item) => sum + item.items.length, 0)}
                          </span>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <form className="tk-template-use-form" onSubmit={handleUseTemplate} noValidate>
            <h3 className="tk-template-use-form__title">{t('templates.useSectionTitle')}</h3>

            {workspaces.length === 0 && (
              <div className="tk-alert tk-alert--danger" role="alert">
                {t('templates.noWorkspacesNotice')}
              </div>
            )}

            {submitError && (
              <div className="tk-alert tk-alert--danger" role="alert">
                {submitError}
              </div>
            )}

            <div className="tk-form-grid-2">
              <div className="tk-field">
                <label htmlFor="tk-template-workspace" className="tk-field__label">
                  {t('templates.useWorkspaceLabel')}
                </label>
                <select
                  id="tk-template-workspace"
                  className="tk-field__input"
                  value={workspaceId}
                  onChange={event => setWorkspaceId(event.target.value)}
                  disabled={workspaces.length === 0}
                >
                  {workspaces.map(workspace => (
                    <option key={workspace.id} value={workspace.id}>
                      {workspace.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="tk-field">
                <label htmlFor="tk-template-visibility" className="tk-field__label">
                  {t('templates.useVisibilityLabel')}
                </label>
                <select
                  id="tk-template-visibility"
                  className="tk-field__input"
                  value={visibility}
                  onChange={event => setVisibility(event.target.value as BoardVisibility)}
                >
                  <option value="workspace">{t('visibility.workspace')}</option>
                  <option value="private">{t('visibility.private')}</option>
                  <option value="public">{t('visibility.public')}</option>
                </select>
              </div>
            </div>

            <Input
              id="tk-template-board-title"
              label={t('templates.useBoardTitleLabel')}
              value={boardTitle}
              onChange={event => setBoardTitle(event.target.value)}
            />

            <div className="tk-form-actions">
              <Btn variant="secondary" type="button" onClick={onClose}>
                {t('common.cancel')}
              </Btn>
              <Btn
                variant="primary"
                type="submit"
                loading={submitting}
                disabled={workspaces.length === 0}
              >
                {t('templates.useSubmit')}
              </Btn>
            </div>
          </form>
        </div>
      )}
    </Modal>
  )
}
