import { type FormEvent, useEffect, useState } from 'react'
import { FiAlertTriangle, FiSave, FiSettings, FiTrash2 } from 'react-icons/fi'
import { useNavigate, useParams } from 'react-router-dom'
import { toast } from 'react-toastify'
import { Btn } from '@/components/General/Btn'
import { Card } from '@/components/General/Card'
import { ConfirmDialog } from '@/components/General/ConfirmDialog'
import { EmptyState } from '@/components/General/EmptyState'
import { Input } from '@/components/General/Input'
import { Loader } from '@/components/General/Loader'
import { PlanBadge } from '@/components/General/PlanBadge'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import {
  deleteWorkspace,
  fetchWorkspaceDetail,
  updateWorkspace
} from '@/store/slices/workspaceSlice'
import type {
  WorkspaceBoardCreationPolicy,
  WorkspaceRouteParams,
  WorkspaceVisibility
} from '@/types/workspace'

export const WorkspaceSettings = () => {
  const { workspaceId } = useParams<WorkspaceRouteParams>()
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const { t } = useTranslate()

  const detail = useAppSelector(state =>
    workspaceId ? state.workspaces.workspaceDetails[workspaceId] : undefined
  )
  const loading = useAppSelector(state => state.workspaces.workspaceDetailLoading)
  const submitting = useAppSelector(state => state.workspaces.submitting)

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [visibility, setVisibility] = useState<WorkspaceVisibility>('private')
  const [whoCanCreateBoards, setWhoCanCreateBoards] =
    useState<WorkspaceBoardCreationPolicy>('any_member')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [deleteConfirmText, setDeleteConfirmText] = useState('')
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)

  useEffect(() => {
    if (!workspaceId) {
      return
    }
    const request = dispatch(fetchWorkspaceDetail(workspaceId))
    return () => {
      request.abort()
    }
  }, [workspaceId, dispatch])

  useEffect(() => {
    if (detail) {
      setName(detail.name)
      setDescription(detail.description ?? '')
      setVisibility(detail.visibility)
      setWhoCanCreateBoards(detail.whoCanCreateBoards)
      setDeleteConfirmText('')
    }
  }, [detail])

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!workspaceId) {
      return
    }
    setSaveError(null)

    if (name.trim().length < 2) {
      setSaveError(t('createModal.workspaceNameRequired'))
      return
    }

    const result = await dispatch(
      updateWorkspace({
        workspaceId,
        name: name.trim(),
        description: description.trim() || null,
        visibility,
        whoCanCreateBoards
      })
    )

    if (updateWorkspace.fulfilled.match(result)) {
      toast.success(t('workspace.settings.saveSuccess'))
      return
    }

    const message = result.payload?.message ?? t('errors.generic')
    setSaveError(message)
    toast.error(message)
  }

  const handleConfirmDelete = async () => {
    if (!workspaceId) {
      return
    }
    const result = await dispatch(deleteWorkspace(workspaceId))
    if (deleteWorkspace.fulfilled.match(result)) {
      setDeleteDialogOpen(false)
      toast.success(t('workspace.settings.deletedSuccess'))
      navigate('/boards', { replace: true })
      return
    }
    toast.error(result.payload?.message ?? t('errors.generic'))
  }

  if (loading && !detail) {
    return (
      <div className="tk-page-loader">
        <Loader label={t('common.loading')} />
      </div>
    )
  }

  if (!detail) {
    return (
      <div className="tk-page">
        <Card padding="lg">
          <EmptyState
            icon={<FiSettings />}
            title={t('workspace.settings.title')}
            description={t('errors.generic')}
            action={
              <Btn variant="secondary" onClick={() => navigate('/boards')}>
                {t('boards.showBackToBoards')}
              </Btn>
            }
          />
        </Card>
      </div>
    )
  }

  const boardsLimit = detail.quota.limits.maxBoardsPerWorkspace
  const collaboratorsLimit = detail.quota.limits.maxCollaboratorsPerWorkspace
  const canDelete = detail.canManageWorkspace && deleteConfirmText.trim() === detail.name

  return (
    <div className="tk-page">
      <section className="tk-page-hero">
        <div className="tk-page-hero__text">
          <div className="tk-inline-title">
            <h1 className="tk-page-hero__title">{detail.name}</h1>
            <PlanBadge tier={detail.planTier} />
          </div>
          <p className="tk-page-hero__subtitle">{t('workspace.settings.subtitle')}</p>
        </div>
      </section>

      {!detail.canManageWorkspace && (
        <div className="tk-alert tk-alert--info">{t('workspace.settings.readOnlyNotice')}</div>
      )}

      <div className="tk-settings-grid">
        <Card padding="lg" ariaLabel={t('workspace.settings.generalTitle')}>
          <div className="tk-section-head">
            <h2 className="tk-section-head__title">{t('workspace.settings.generalTitle')}</h2>
          </div>

          <form className="tk-form-stack" onSubmit={handleSave} noValidate>
            {saveError && (
              <div className="tk-alert tk-alert--danger" role="alert">
                {saveError}
              </div>
            )}

            <Input
              id="tk-ws-settings-name"
              label={t('workspace.settings.nameLabel')}
              required
              disabled={!detail.canManageWorkspace}
              value={name}
              onChange={event => setName(event.target.value)}
            />

            <div className="tk-field">
              <label htmlFor="tk-ws-settings-desc" className="tk-field__label">
                {t('workspace.settings.descriptionLabel')}
              </label>
              <textarea
                id="tk-ws-settings-desc"
                className="tk-field__input tk-field__textarea"
                rows={3}
                disabled={!detail.canManageWorkspace}
                value={description}
                onChange={event => setDescription(event.target.value)}
              />
            </div>

            <div className="tk-form-grid-2">
              <div className="tk-field">
                <label htmlFor="tk-ws-settings-visibility" className="tk-field__label">
                  {t('workspace.settings.visibilityLabel')}
                </label>
                <select
                  id="tk-ws-settings-visibility"
                  className="tk-field__input"
                  disabled={!detail.canManageWorkspace}
                  value={visibility}
                  onChange={event => setVisibility(event.target.value as WorkspaceVisibility)}
                >
                  <option value="private">{t('visibility.private')}</option>
                  <option value="public">{t('visibility.public')}</option>
                </select>
              </div>

              <div className="tk-field">
                <label htmlFor="tk-ws-settings-policy" className="tk-field__label">
                  {t('workspace.settings.policyLabel')}
                </label>
                <select
                  id="tk-ws-settings-policy"
                  className="tk-field__input"
                  disabled={!detail.canManageWorkspace}
                  value={whoCanCreateBoards}
                  onChange={event =>
                    setWhoCanCreateBoards(event.target.value as WorkspaceBoardCreationPolicy)
                  }
                >
                  <option value="any_member">{t('policy.any_member')}</option>
                  <option value="admins_only">{t('policy.admins_only')}</option>
                </select>
              </div>
            </div>

            {detail.canManageWorkspace && (
              <div className="tk-form-actions">
                <Btn variant="primary" type="submit" leftIcon={<FiSave />} loading={submitting}>
                  {t('common.save')}
                </Btn>
              </div>
            )}
          </form>
        </Card>

        <Card padding="lg" ariaLabel={t('workspace.settings.planSummaryTitle')}>
          <div className="tk-section-head">
            <h2 className="tk-section-head__title">{t('workspace.settings.planSummaryTitle')}</h2>
            <PlanBadge tier={detail.planTier} />
          </div>

          <dl className="tk-meta-list">
            <div className="tk-meta-list__row">
              <dt>{t('workspace.settings.boardsQuotaLabel')}</dt>
              <dd>
                {boardsLimit !== null
                  ? `${detail.quota.openBoardsCount} / ${boardsLimit}`
                  : detail.quota.openBoardsCount}
              </dd>
            </div>
            <div className="tk-meta-list__row">
              <dt>{t('workspace.settings.collaboratorsQuotaLabel')}</dt>
              <dd>
                {collaboratorsLimit !== null
                  ? `${detail.quota.collaboratorsCount} / ${collaboratorsLimit}`
                  : detail.quota.collaboratorsCount}
              </dd>
            </div>
          </dl>
        </Card>
      </div>

      {detail.canManageWorkspace && (
        <Card
          padding="lg"
          className="tk-danger-card"
          ariaLabel={t('workspace.settings.dangerTitle')}
        >
          <div className="tk-section-head">
            <h2 className="tk-section-head__title tk-danger-text">
              <FiAlertTriangle aria-hidden="true" /> {t('workspace.settings.dangerTitle')}
            </h2>
          </div>
          <p className="tk-section-subtitle">{t('workspace.settings.dangerDescription')}</p>

          <div className="tk-danger-zone-controls">
            <Input
              id="tk-ws-delete-confirm"
              label={t('workspace.settings.deleteConfirmInputLabel', { name: detail.name })}
              placeholder={detail.name}
              value={deleteConfirmText}
              onChange={event => setDeleteConfirmText(event.target.value)}
            />

            <Btn
              variant="danger"
              leftIcon={<FiTrash2 />}
              disabled={!canDelete}
              onClick={() => setDeleteDialogOpen(true)}
            >
              {t('workspace.settings.deleteButton')}
            </Btn>
          </div>
        </Card>
      )}

      <ConfirmDialog
        open={deleteDialogOpen}
        title={t('workspace.settings.deleteModalTitle')}
        description={t('workspace.settings.deleteModalDescription', { name: detail.name })}
        confirmLabel={t('workspace.settings.deleteButton')}
        cancelLabel={t('common.cancel')}
        closeLabel={t('common.close')}
        tone="danger"
        loading={submitting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteDialogOpen(false)}
      />
    </div>
  )
}
