import { type FormEvent, useState } from 'react'
import { FiEdit2, FiFolder, FiLock, FiPlus, FiTrash2 } from 'react-icons/fi'
import { toast } from 'react-toastify'
import { Badge } from '@/components/General/Badge'
import { Btn } from '@/components/General/Btn'
import { ConfirmDialog } from '@/components/General/ConfirmDialog'
import { Input } from '@/components/General/Input'
import { Modal } from '@/components/General/Modal'
import { useAppDispatch, useTranslate } from '@/store/hooks'
import {
  assignBoardToCollection,
  createWorkspaceCollection,
  deleteWorkspaceCollection,
  updateWorkspaceCollection
} from '@/store/slices/workspaceSlice'
import type { BoardCollectionsBarProps, WorkspaceCollectionItem } from '@/types/workspace'
import { collectionColorOptions, resolveCollectionColorClass } from '@/utils/backgrounds'

export const BoardCollectionsBar = ({
  workspace,
  activeCollectionId,
  onSelectCollection,
  onOpenUpgradeNotice
}: BoardCollectionsBarProps) => {
  const dispatch = useAppDispatch()
  const { t } = useTranslate()

  const canUseCollections = workspace.planTier === 'premium' || workspace.planTier === 'enterprise'
  const canManage = workspace.userRole === 'owner' || workspace.userRole === 'admin'
  const hasLegacyCollections = !canUseCollections && workspace.collections.length > 0

  const [editorOpen, setEditorOpen] = useState(false)
  const [editingCollection, setEditingCollection] = useState<WorkspaceCollectionItem | null>(null)
  const [collectionName, setCollectionName] = useState('')
  const [collectionColor, setCollectionColor] = useState('indigo')
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<WorkspaceCollectionItem | null>(null)
  const [deleting, setDeleting] = useState(false)

  const openBoards = workspace.boards.filter(board => !board.isClosed)

  const handleOpenCreate = () => {
    if (!canUseCollections) {
      onOpenUpgradeNotice(workspace.name)
      return
    }
    setEditingCollection(null)
    setCollectionName('')
    setCollectionColor('indigo')
    setFormError(null)
    setEditorOpen(true)
  }

  const handleOpenEdit = (collection: WorkspaceCollectionItem) => {
    if (!canUseCollections) {
      onOpenUpgradeNotice(workspace.name)
      return
    }
    setEditingCollection(collection)
    setCollectionName(collection.name)
    setCollectionColor(collection.color || 'indigo')
    setFormError(null)
    setEditorOpen(true)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError(null)

    if (!collectionName.trim()) {
      setFormError(t('collections.nameRequired'))
      return
    }

    setSaving(true)
    if (editingCollection) {
      const result = await dispatch(
        updateWorkspaceCollection({
          workspaceId: workspace.id,
          collectionId: editingCollection.id,
          name: collectionName.trim(),
          color: collectionColor
        })
      )
      setSaving(false)

      if (updateWorkspaceCollection.fulfilled.match(result)) {
        toast.success(t('collections.updatedSuccess'))
        setEditorOpen(false)
        return
      }

      const errorPayload = result.payload
      if (errorPayload?.code === 'PLAN_UPGRADE_REQUIRED') {
        setEditorOpen(false)
        onOpenUpgradeNotice(workspace.name)
        return
      }
      setFormError(errorPayload?.message ?? t('errors.generic'))
      return
    }

    const result = await dispatch(
      createWorkspaceCollection({
        workspaceId: workspace.id,
        name: collectionName.trim(),
        color: collectionColor
      })
    )
    setSaving(false)

    if (createWorkspaceCollection.fulfilled.match(result)) {
      toast.success(t('collections.createdSuccess'))
      setEditorOpen(false)
      return
    }

    const errorPayload = result.payload
    if (errorPayload?.code === 'PLAN_UPGRADE_REQUIRED') {
      setEditorOpen(false)
      onOpenUpgradeNotice(workspace.name)
      return
    }
    setFormError(errorPayload?.message ?? t('errors.generic'))
  }

  const handleToggleBoardAssignment = async (boardId: string, currentlyAssigned: boolean) => {
    if (!editingCollection) {
      return
    }
    const result = await dispatch(
      assignBoardToCollection({
        workspaceId: workspace.id,
        collectionId: editingCollection.id,
        boardId,
        assigned: !currentlyAssigned
      })
    )
    if (assignBoardToCollection.rejected.match(result)) {
      if (result.payload?.code === 'PLAN_UPGRADE_REQUIRED') {
        setEditorOpen(false)
        onOpenUpgradeNotice(workspace.name)
        return
      }
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) {
      return
    }
    setDeleting(true)
    const result = await dispatch(
      deleteWorkspaceCollection({
        workspaceId: workspace.id,
        collectionId: deleteTarget.id
      })
    )
    setDeleting(false)

    if (deleteWorkspaceCollection.fulfilled.match(result)) {
      if (activeCollectionId === deleteTarget.id) {
        onSelectCollection(null)
      }
      setDeleteTarget(null)
      toast.success(t('collections.deletedSuccess'))
      return
    }
    toast.error(result.payload?.message ?? t('errors.generic'))
  }

  const liveEditingCollection = editingCollection
    ? (workspace.collections.find(item => item.id === editingCollection.id) ?? editingCollection)
    : null

  return (
    <div className="tk-collections-bar">
      <div className="tk-collections-bar__header">
        <div className="tk-collections-bar__title-group">
          <FiFolder aria-hidden="true" />
          <span className="tk-collections-bar__label">{t('collections.title')}</span>
          {!canUseCollections && (
            <Badge tone="brand" size="sm">
              {t('plan.premium')}
            </Badge>
          )}
        </div>

        <Btn
          variant="ghost"
          size="sm"
          leftIcon={canUseCollections ? <FiPlus /> : <FiLock />}
          onClick={handleOpenCreate}
          disabled={canUseCollections && !canManage}
        >
          {t('collections.newCollection')}
        </Btn>
      </div>

      {hasLegacyCollections && (
        <p className="tk-collections-bar__notice">{t('collections.readOnlyNotice')}</p>
      )}

      {!canUseCollections && workspace.collections.length === 0 && (
        <p className="tk-collections-bar__notice">{t('collections.premiumBanner')}</p>
      )}

      {workspace.collections.length > 0 && (
        <div className="tk-collections-bar__pills" role="group" aria-label={t('collections.title')}>
          <button
            type="button"
            className={[
              'tk-collection-pill',
              activeCollectionId === null ? 'tk-collection-pill--active' : ''
            ]
              .filter(Boolean)
              .join(' ')}
            aria-pressed={activeCollectionId === null}
            onClick={() => onSelectCollection(null)}
          >
            {t('collections.allBoards')}
          </button>

          {workspace.collections.map(collection => {
            const isActive = activeCollectionId === collection.id
            return (
              <div key={collection.id} className="tk-collection-pill-wrap">
                <button
                  type="button"
                  className={['tk-collection-pill', isActive ? 'tk-collection-pill--active' : '']
                    .filter(Boolean)
                    .join(' ')}
                  aria-pressed={isActive}
                  onClick={() => onSelectCollection(isActive ? null : collection.id)}
                >
                  <span
                    className={`tk-collection-dot ${resolveCollectionColorClass(collection.color)}`}
                    aria-hidden="true"
                  />
                  <span>{collection.name}</span>
                  <span className="tk-collection-pill__count">{collection.boardIds.length}</span>
                </button>

                {canUseCollections && canManage && (
                  <div className="tk-collection-pill__actions">
                    <button
                      type="button"
                      className="tk-collection-pill__icon-btn"
                      aria-label={`${t('common.edit')} ${collection.name}`}
                      onClick={() => handleOpenEdit(collection)}
                    >
                      <FiEdit2 aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="tk-collection-pill__icon-btn tk-collection-pill__icon-btn--danger"
                      aria-label={`${t('common.delete')} ${collection.name}`}
                      onClick={() => setDeleteTarget(collection)}
                    >
                      <FiTrash2 aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingCollection ? t('collections.editTitle') : t('collections.createTitle')}
        closeLabel={t('common.close')}
        size="sm"
      >
        <form className="tk-form-stack" onSubmit={handleSubmit} noValidate>
          {formError && (
            <div className="tk-alert tk-alert--danger" role="alert">
              {formError}
            </div>
          )}

          <Input
            id={`tk-collection-name-${workspace.id}`}
            label={t('collections.nameLabel')}
            placeholder={t('collections.namePlaceholder')}
            required
            value={collectionName}
            onChange={event => setCollectionName(event.target.value)}
          />

          <div className="tk-field">
            <span className="tk-field__label">{t('collections.colorLabel')}</span>
            <div className="tk-collection-colors">
              {collectionColorOptions.map(option => (
                <button
                  key={option.key}
                  type="button"
                  className={[
                    'tk-collection-color-btn',
                    collectionColor === option.key ? 'tk-collection-color-btn--selected' : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  aria-label={t(option.labelKey)}
                  aria-pressed={collectionColor === option.key}
                  onClick={() => setCollectionColor(option.key)}
                >
                  <span className={`tk-collection-dot ${option.dotClass}`} aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>

          {liveEditingCollection && (
            <div className="tk-field">
              <span className="tk-field__label">{t('collections.assignBoardsLabel')}</span>
              {openBoards.length === 0 ? (
                <p className="tk-field__helper">{t('collections.assignEmpty')}</p>
              ) : (
                <ul className="tk-collection-assign-list">
                  {openBoards.map(board => {
                    const isAssigned = liveEditingCollection.boardIds.includes(board.id)
                    return (
                      <li key={board.id}>
                        <label className="tk-checkbox-row">
                          <input
                            type="checkbox"
                            checked={isAssigned}
                            onChange={() => void handleToggleBoardAssignment(board.id, isAssigned)}
                          />
                          <span>{board.title}</span>
                        </label>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          )}

          <div className="tk-form-actions">
            <Btn variant="secondary" type="button" onClick={() => setEditorOpen(false)}>
              {t('common.cancel')}
            </Btn>
            <Btn variant="primary" type="submit" loading={saving}>
              {t('common.save')}
            </Btn>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t('collections.deleteConfirmTitle')}
        description={t('collections.deleteConfirmDescription', {
          name: deleteTarget?.name ?? ''
        })}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        closeLabel={t('common.close')}
        tone="danger"
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}
