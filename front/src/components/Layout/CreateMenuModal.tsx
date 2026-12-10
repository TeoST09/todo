import { type FormEvent, useEffect, useMemo, useState } from 'react'
import { FiCheck } from 'react-icons/fi'
import { toast } from 'react-toastify'
import { Btn } from '@/components/General/Btn'
import { Input } from '@/components/General/Input'
import { Modal } from '@/components/General/Modal'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import { createBoard, createWorkspace } from '@/store/slices/workspaceSlice'
import type { BackgroundPresetItem, BackgroundPresetType } from '@/types/catalog'
import type {
  BoardVisibility,
  CreateMenuModalProps,
  CreateModalTab,
  WorkspaceBoardCreationPolicy,
  WorkspaceVisibility
} from '@/types/workspace'
import { fallbackBackgroundCatalog, resolvePresetClassName } from '@/utils/backgrounds'

export const CreateMenuModal = ({
  open,
  initialTab,
  initialWorkspaceId,
  onClose,
  onBoardCreated,
  onWorkspaceCreated
}: CreateMenuModalProps) => {
  const dispatch = useAppDispatch()
  const { t } = useTranslate()

  const workspaces = useAppSelector(state => state.workspaces.workspaces)
  const catalogMeta = useAppSelector(state => state.workspaces.catalogMeta)
  const submitting = useAppSelector(state => state.workspaces.submitting)

  const backgroundCatalog = catalogMeta?.backgrounds ?? fallbackBackgroundCatalog

  const [activeTab, setActiveTab] = useState<CreateModalTab>(initialTab)
  const [boardTitle, setBoardTitle] = useState('')
  const [workspaceId, setWorkspaceId] = useState('')
  const [boardVisibility, setBoardVisibility] = useState<BoardVisibility>('workspace')
  const [bgCategory, setBgCategory] = useState<BackgroundPresetType>('gradient')
  const [selectedPreset, setSelectedPreset] = useState<BackgroundPresetItem>(
    fallbackBackgroundCatalog.gradients[0]
  )
  const [createDefaultLists, setCreateDefaultLists] = useState(true)
  const [boardError, setBoardError] = useState<string | null>(null)

  const [workspaceName, setWorkspaceName] = useState('')
  const [workspaceDescription, setWorkspaceDescription] = useState('')
  const [workspaceVisibility, setWorkspaceVisibility] = useState<WorkspaceVisibility>('private')
  const [whoCanCreateBoards, setWhoCanCreateBoards] =
    useState<WorkspaceBoardCreationPolicy>('any_member')
  const [workspaceError, setWorkspaceError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) {
      return
    }
    setActiveTab(initialTab)
    setBoardTitle('')
    setBoardError(null)
    setWorkspaceName('')
    setWorkspaceDescription('')
    setWorkspaceError(null)
    setCreateDefaultLists(true)
    setSelectedPreset(fallbackBackgroundCatalog.gradients[0])
    setBgCategory('gradient')
    setWorkspaceId(initialWorkspaceId ?? '')
  }, [open, initialTab, initialWorkspaceId])

  useEffect(() => {
    if (open && !workspaceId && workspaces.length > 0) {
      setWorkspaceId(workspaces[0].id)
    }
  }, [open, workspaceId, workspaces])

  const visiblePresets = useMemo(() => {
    if (bgCategory === 'solid') {
      return backgroundCatalog.solids
    }
    if (bgCategory === 'pattern') {
      return backgroundCatalog.patterns
    }
    return backgroundCatalog.gradients
  }, [bgCategory, backgroundCatalog])

  const handleCreateBoard = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBoardError(null)

    if (!boardTitle.trim()) {
      setBoardError(t('createModal.boardTitleRequired'))
      return
    }
    if (!workspaceId) {
      setBoardError(t('createModal.boardWorkspaceRequired'))
      return
    }

    const result = await dispatch(
      createBoard({
        workspaceId,
        title: boardTitle.trim(),
        visibility: boardVisibility,
        backgroundType: selectedPreset.type,
        backgroundValue: selectedPreset.value,
        createDefaultLists
      })
    )

    if (createBoard.fulfilled.match(result)) {
      toast.success(t('createModal.boardCreated'))
      onClose()
      onBoardCreated(result.payload.id)
      return
    }

    const message = result.payload?.message ?? t('errors.generic')
    setBoardError(message)
    toast.error(message)
  }

  const handleCreateWorkspace = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setWorkspaceError(null)

    if (workspaceName.trim().length < 2) {
      setWorkspaceError(t('createModal.workspaceNameRequired'))
      return
    }

    const result = await dispatch(
      createWorkspace({
        name: workspaceName.trim(),
        description: workspaceDescription.trim() || null,
        visibility: workspaceVisibility,
        whoCanCreateBoards
      })
    )

    if (createWorkspace.fulfilled.match(result)) {
      toast.success(t('createModal.workspaceCreated'))
      onClose()
      onWorkspaceCreated(result.payload.id)
      return
    }

    const message = result.payload?.message ?? t('errors.generic')
    setWorkspaceError(message)
    toast.error(message)
  }

  const modalTitle =
    activeTab === 'board' ? t('createModal.titleBoard') : t('createModal.titleWorkspace')

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={modalTitle}
      closeLabel={t('common.close')}
      size="md"
    >
      <div className="tk-create-modal">
        <div className="tk-segmented" role="tablist" aria-label={t('topbar.create')}>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'board'}
            className={[
              'tk-segmented__btn',
              activeTab === 'board' ? 'tk-segmented__btn--active' : ''
            ]
              .filter(Boolean)
              .join(' ')}
            onClick={() => setActiveTab('board')}
          >
            {t('createModal.boardTab')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'workspace'}
            className={[
              'tk-segmented__btn',
              activeTab === 'workspace' ? 'tk-segmented__btn--active' : ''
            ]
              .filter(Boolean)
              .join(' ')}
            onClick={() => setActiveTab('workspace')}
          >
            {t('createModal.workspaceTab')}
          </button>
        </div>

        {activeTab === 'board' ? (
          <form className="tk-form-stack" onSubmit={handleCreateBoard} noValidate>
            {workspaces.length === 0 && (
              <div className="tk-alert tk-alert--danger" role="alert">
                {t('createModal.noWorkspaceWarning')}
              </div>
            )}

            {boardError && (
              <div className="tk-alert tk-alert--danger" role="alert">
                {boardError}
              </div>
            )}

            <div className={`tk-bg-preview ${resolvePresetClassName(selectedPreset)}`}>
              <span className="tk-bg-preview__title">
                {boardTitle.trim() || t('createModal.boardTitlePlaceholder')}
              </span>
            </div>

            <Input
              id="tk-create-board-title"
              label={t('createModal.boardTitleLabel')}
              placeholder={t('createModal.boardTitlePlaceholder')}
              required
              value={boardTitle}
              onChange={event => setBoardTitle(event.target.value)}
            />

            <div className="tk-field">
              <label htmlFor="tk-create-board-workspace" className="tk-field__label">
                {t('createModal.boardWorkspaceLabel')}
              </label>
              <select
                id="tk-create-board-workspace"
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
              <label htmlFor="tk-create-board-visibility" className="tk-field__label">
                {t('createModal.boardVisibilityLabel')}
              </label>
              <select
                id="tk-create-board-visibility"
                className="tk-field__input"
                value={boardVisibility}
                onChange={event => setBoardVisibility(event.target.value as BoardVisibility)}
              >
                <option value="private">{t('visibility.private')}</option>
                <option value="workspace">{t('visibility.workspace')}</option>
                <option value="public">{t('visibility.public')}</option>
              </select>
            </div>

            <div className="tk-field">
              <span className="tk-field__label">{t('createModal.boardBackgroundLabel')}</span>
              <div className="tk-segmented tk-bg-tabs" role="group">
                <button
                  type="button"
                  className={[
                    'tk-segmented__btn',
                    bgCategory === 'gradient' ? 'tk-segmented__btn--active' : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => setBgCategory('gradient')}
                >
                  {t('createModal.bgTabGradients')}
                </button>
                <button
                  type="button"
                  className={[
                    'tk-segmented__btn',
                    bgCategory === 'solid' ? 'tk-segmented__btn--active' : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => setBgCategory('solid')}
                >
                  {t('createModal.bgTabSolids')}
                </button>
                <button
                  type="button"
                  className={[
                    'tk-segmented__btn',
                    bgCategory === 'pattern' ? 'tk-segmented__btn--active' : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => setBgCategory('pattern')}
                >
                  {t('createModal.bgTabPatterns')}
                </button>
              </div>

              <div className="tk-bg-swatches">
                {visiblePresets.map(preset => {
                  const isSelected = selectedPreset.id === preset.id
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={[
                        'tk-bg-swatch',
                        resolvePresetClassName(preset),
                        isSelected ? 'tk-bg-swatch--selected' : ''
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      aria-label={preset.name}
                      aria-pressed={isSelected}
                      onClick={() => setSelectedPreset(preset)}
                    >
                      {isSelected && <FiCheck aria-hidden="true" />}
                    </button>
                  )
                })}
              </div>
            </div>

            <label className="tk-checkbox-row">
              <input
                type="checkbox"
                checked={createDefaultLists}
                onChange={event => setCreateDefaultLists(event.target.checked)}
              />
              <span>{t('createModal.defaultListsLabel')}</span>
            </label>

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
                {t('createModal.boardSubmit')}
              </Btn>
            </div>
          </form>
        ) : (
          <form className="tk-form-stack" onSubmit={handleCreateWorkspace} noValidate>
            {workspaceError && (
              <div className="tk-alert tk-alert--danger" role="alert">
                {workspaceError}
              </div>
            )}

            <Input
              id="tk-create-workspace-name"
              label={t('createModal.workspaceNameLabel')}
              placeholder={t('createModal.workspaceNamePlaceholder')}
              required
              value={workspaceName}
              onChange={event => setWorkspaceName(event.target.value)}
            />

            <div className="tk-field">
              <label htmlFor="tk-create-workspace-description" className="tk-field__label">
                {t('createModal.workspaceDescriptionLabel')}
              </label>
              <textarea
                id="tk-create-workspace-description"
                className="tk-field__input tk-field__textarea"
                rows={3}
                placeholder={t('createModal.workspaceDescriptionPlaceholder')}
                value={workspaceDescription}
                onChange={event => setWorkspaceDescription(event.target.value)}
              />
            </div>

            <div className="tk-form-grid-2">
              <div className="tk-field">
                <label htmlFor="tk-create-workspace-visibility" className="tk-field__label">
                  {t('createModal.workspaceVisibilityLabel')}
                </label>
                <select
                  id="tk-create-workspace-visibility"
                  className="tk-field__input"
                  value={workspaceVisibility}
                  onChange={event =>
                    setWorkspaceVisibility(event.target.value as WorkspaceVisibility)
                  }
                >
                  <option value="private">{t('visibility.private')}</option>
                  <option value="public">{t('visibility.public')}</option>
                </select>
              </div>

              <div className="tk-field">
                <label htmlFor="tk-create-workspace-policy" className="tk-field__label">
                  {t('createModal.workspacePolicyLabel')}
                </label>
                <select
                  id="tk-create-workspace-policy"
                  className="tk-field__input"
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

            <div className="tk-form-actions">
              <Btn variant="secondary" type="button" onClick={onClose}>
                {t('common.cancel')}
              </Btn>
              <Btn variant="primary" type="submit" loading={submitting}>
                {t('createModal.workspaceSubmit')}
              </Btn>
            </div>
          </form>
        )}
      </div>
    </Modal>
  )
}
