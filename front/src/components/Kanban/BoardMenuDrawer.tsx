import { type ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  FiActivity,
  FiArchive,
  FiArrowLeft,
  FiBell,
  FiBellOff,
  FiChevronRight,
  FiCopy,
  FiDownload,
  FiEye,
  FiImage,
  FiInfo,
  FiLayers,
  FiLink,
  FiPower,
  FiPrinter,
  FiRotateCcw,
  FiSettings,
  FiSliders,
  FiTag,
  FiTrash2,
  FiUpload,
  FiX,
  FiZap
} from 'react-icons/fi'
import { toast } from 'react-toastify'
import { BoardAutomationPanel } from '@/components/Automations/BoardAutomationPanel'
import { Badge } from '@/components/General/Badge'
import { Btn } from '@/components/General/Btn'
import { ConfirmDialog } from '@/components/General/ConfirmDialog'
import { Loader } from '@/components/General/Loader'
import { PlanBadge } from '@/components/General/PlanBadge'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import {
  createKanbanCustomField,
  createKanbanLabel,
  deleteKanbanCardPermanently,
  deleteKanbanCustomField,
  deleteKanbanLabel,
  deleteKanbanListPermanently,
  fetchKanbanBoard,
  fetchKanbanBoardActivity,
  fetchKanbanBoardArchived,
  fetchKanbanStickers,
  restoreKanbanCard,
  restoreKanbanList,
  toggleKanbanBoardMute,
  toggleKanbanBoardWatch,
  undoKanbanActivity,
  updateKanbanBoard,
  updateKanbanLabel,
  uploadKanbanBoardBackground
} from '@/store/slices/kanbanSlice'
import type { BoardExportFormat, BoardJsonExportApiResponse } from '@/types/inboxPlannerAutomation'
import type {
  BoardActivityTab,
  BoardArchivedTab,
  BoardLabelMap,
  BoardMenuDrawerProps,
  BoardMenuSection,
  BoardSettingPatch,
  CustomFieldType,
  LabelColorKey,
  PendingDeleteTarget,
  PresetBackgroundType
} from '@/types/kanban'
import type { BoardActivityFilterState } from '@/types/realtimeAdminSettings'
import type { BoardMemberItem, BoardSettings } from '@/types/workspace'
import { api, extractApiError } from '@/utils/api'
import { fallbackBackgroundCatalog, resolvePresetClassName } from '@/utils/backgrounds'
import { labelColorOptions, resolveLabelColorClass } from '@/utils/kanbanPalette'

const undoableActivityActionTypes = [
  'card.moved',
  'card.archived',
  'list.archived',
  'card.marked_done',
  'card.marked_undone'
]

const boardActivityActionOptions = [
  'card.created',
  'card.moved',
  'card.commented',
  'card.marked_done',
  'card.marked_undone',
  'card.archived',
  'card.restored',
  'list.created',
  'list.archived',
  'board.updated',
  'automation.created'
]

const defaultActivityFilters: BoardActivityFilterState = {
  actorId: '',
  actionType: '',
  fromDate: '',
  toDate: ''
}

export const BoardMenuDrawer = ({
  open,
  initialSection,
  automationPreset = null,
  highlightedActivityId = null,
  board,
  workspace,
  workspaces,
  admins,
  labels,
  customFields,
  customFieldsReadOnly,
  stickers,
  isWatching,
  isMuted,
  canWrite,
  canManageBoard,
  readOnly,
  offlineReadOnly = false,
  onClose,
  onOpenCopyModal,
  onOpenTemplateModal,
  onOpenShareModal,
  onRequestCloseBoard,
  onRequestUpgrade
}: BoardMenuDrawerProps) => {
  const dispatch = useAppDispatch()
  const { t } = useTranslate()

  const activityItems = useAppSelector(state => state.kanban.activityItems)
  const activityLoading = useAppSelector(state => state.kanban.activityLoading)
  const archivedLists = useAppSelector(state => state.kanban.archivedLists)
  const archivedCards = useAppSelector(state => state.kanban.archivedCards)
  const archivedLoading = useAppSelector(state => state.kanban.archivedLoading)
  const lists = useAppSelector(state => state.kanban.lists)
  const members = useAppSelector(state => state.kanban.members)
  const catalogMeta = useAppSelector(state => state.workspaces.catalogMeta)
  const storeOffline = useAppSelector(state => state.ui.isOffline)
  const storeOfflineSnapshot = useAppSelector(state => state.kanban.isOfflineSnapshot)
  const effectiveOfflineReadOnly = Boolean(offlineReadOnly || storeOffline || storeOfflineSnapshot)

  const [section, setSection] = useState<BoardMenuSection>(initialSection)
  const [activityTab, setActivityTab] = useState<BoardActivityTab>('all')
  const [activityFilters, setActivityFilters] =
    useState<BoardActivityFilterState>(defaultActivityFilters)
  const [undoingActivityId, setUndoingActivityId] = useState<string | null>(null)
  const [archivedTab, setArchivedTab] = useState<BoardArchivedTab>('cards')
  const [descriptionDraft, setDescriptionDraft] = useState(board.description ?? '')
  const [labelName, setLabelName] = useState('')
  const [labelColor, setLabelColor] = useState<LabelColorKey>('indigo')
  const [editingLabelId, setEditingLabelId] = useState<string | null>(null)
  const [fieldName, setFieldName] = useState('')
  const [fieldType, setFieldType] = useState<CustomFieldType>('text')
  const [pendingDelete, setPendingDelete] = useState<PendingDeleteTarget | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [exportingFormat, setExportingFormat] = useState<BoardExportFormat | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const backgrounds = catalogMeta?.backgrounds ?? fallbackBackgroundCatalog

  const labelsById = useMemo<BoardLabelMap>(
    () =>
      labels.reduce<BoardLabelMap>((acc, label) => {
        acc[label.id] = label
        return acc
      }, {}),
    [labels]
  )

  const activityActors = useMemo(() => {
    const byId = new Map<string, BoardMemberItem>()
    for (const member of [...members, ...admins]) {
      if (!byId.has(member.userId)) {
        byId.set(member.userId, member)
      }
    }
    return Array.from(byId.values())
  }, [admins, members])

  const handleBoardMutated = useCallback(() => {
    void dispatch(fetchKanbanBoard({ boardId: board.id, background: true }))
  }, [board.id, dispatch])

  useEffect(() => {
    if (open) {
      setSection(initialSection)
    }
  }, [initialSection, open])

  useEffect(() => {
    setDescriptionDraft(board.description ?? '')
  }, [board.description])

  useEffect(() => {
    if (!open || section !== 'activity') {
      return
    }
    const request = dispatch(
      fetchKanbanBoardActivity({
        boardId: board.id,
        onlyComments: activityTab === 'comments',
        actorId: activityFilters.actorId || undefined,
        actionType: activityFilters.actionType || undefined,
        from: activityFilters.fromDate ? `${activityFilters.fromDate}T00:00:00.000Z` : undefined,
        to: activityFilters.toDate ? `${activityFilters.toDate}T23:59:59.999Z` : undefined
      })
    )
    return () => {
      request.abort()
    }
  }, [activityFilters, activityTab, board.id, dispatch, open, section])

  useEffect(() => {
    if (!open || section !== 'archived') {
      return
    }
    const request = dispatch(fetchKanbanBoardArchived(board.id))
    return () => {
      request.abort()
    }
  }, [board.id, dispatch, open, section])

  useEffect(() => {
    if (!open || section !== 'extras') {
      return
    }
    const request = dispatch(fetchKanbanStickers(workspace.id))
    return () => {
      request.abort()
    }
  }, [dispatch, open, section, workspace.id])

  if (!open) {
    return null
  }

  const handleSaveDescription = async () => {
    setSubmitting(true)
    const result = await dispatch(
      updateKanbanBoard({
        boardId: board.id,
        description: descriptionDraft.trim() || null
      })
    )
    setSubmitting(false)
    if (updateKanbanBoard.fulfilled.match(result)) {
      toast.success(t('kanban.toast.boardUpdated'))
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleUpdateSetting = async (patch: BoardSettingPatch) => {
    const result = await dispatch(
      updateKanbanBoard({
        boardId: board.id,
        ...patch
      })
    )
    if (updateKanbanBoard.fulfilled.match(result)) {
      toast.success(t('kanban.toast.boardUpdated'))
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleSelectBackground = async (
    backgroundType: PresetBackgroundType,
    backgroundValue: string
  ) => {
    const result = await dispatch(
      updateKanbanBoard({
        boardId: board.id,
        backgroundType,
        backgroundValue
      })
    )
    if (updateKanbanBoard.fulfilled.match(result)) {
      toast.success(t('kanban.toast.backgroundUpdated'))
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleBackgroundFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) {
      return
    }
    setSubmitting(true)
    const result = await dispatch(uploadKanbanBoardBackground({ boardId: board.id, file }))
    setSubmitting(false)
    if (uploadKanbanBoardBackground.fulfilled.match(result)) {
      toast.success(t('kanban.toast.backgroundUpdated'))
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleSaveLabel = async () => {
    setSubmitting(true)
    const result = editingLabelId
      ? await dispatch(
          updateKanbanLabel({
            labelId: editingLabelId,
            name: labelName.trim(),
            colorKey: labelColor
          })
        )
      : await dispatch(
          createKanbanLabel({
            boardId: board.id,
            name: labelName.trim(),
            colorKey: labelColor
          })
        )
    setSubmitting(false)

    if (createKanbanLabel.fulfilled.match(result) || updateKanbanLabel.fulfilled.match(result)) {
      setLabelName('')
      setEditingLabelId(null)
      toast.success(t('kanban.toast.labelSaved'))
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleDeleteLabel = async (labelId: string) => {
    const result = await dispatch(deleteKanbanLabel(labelId))
    if (deleteKanbanLabel.fulfilled.match(result)) {
      toast.success(t('kanban.toast.labelDeleted'))
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleCreateCustomField = async () => {
    const trimmed = fieldName.trim()
    if (!trimmed) {
      return
    }
    setSubmitting(true)
    const result = await dispatch(
      createKanbanCustomField({
        boardId: board.id,
        name: trimmed,
        fieldType,
        showOnFront: true
      })
    )
    setSubmitting(false)
    if (createKanbanCustomField.fulfilled.match(result)) {
      setFieldName('')
      toast.success(t('kanban.toast.customFieldCreated'))
    } else if (result.payload?.code === 'PLAN_UPGRADE_REQUIRED') {
      onRequestUpgrade(
        t('kanban.menu.customFieldsTitle'),
        result.payload.requiredPlan ?? 'standard'
      )
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleDeleteCustomField = async (fieldId: string) => {
    const result = await dispatch(deleteKanbanCustomField({ boardId: board.id, fieldId }))
    if (deleteKanbanCustomField.fulfilled.match(result)) {
      toast.success(t('kanban.toast.customFieldDeleted'))
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleRestoreList = async (listId: string) => {
    const result = await dispatch(restoreKanbanList(listId))
    if (restoreKanbanList.fulfilled.match(result)) {
      toast.success(t('kanban.toast.listRestored'))
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleRestoreCard = async (cardId: string) => {
    const result = await dispatch(restoreKanbanCard(cardId))
    if (restoreKanbanCard.fulfilled.match(result)) {
      toast.success(t('kanban.toast.cardRestored'))
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleConfirmDeleteArchived = async () => {
    if (!pendingDelete) {
      return
    }
    setSubmitting(true)
    const result =
      pendingDelete.type === 'list'
        ? await dispatch(deleteKanbanListPermanently(pendingDelete.id))
        : await dispatch(deleteKanbanCardPermanently(pendingDelete.id))
    setSubmitting(false)
    setPendingDelete(null)

    if (
      deleteKanbanListPermanently.fulfilled.match(result) ||
      deleteKanbanCardPermanently.fulfilled.match(result)
    ) {
      toast.success(t('kanban.toast.deleted'))
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleCopyActivityLink = async (activityId: string) => {
    const url = `${window.location.origin}/boards/${board.id}?activity=${activityId}`
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url)
      }
      toast.success(t('kanban.menu.activityLinkCopied'))
    } catch {
      toast.error(t('errors.generic'))
    }
  }

  const handleUndoActivity = async (activityId: string) => {
    setUndoingActivityId(activityId)
    const result = await dispatch(undoKanbanActivity(activityId))
    setUndoingActivityId(null)
    if (undoKanbanActivity.fulfilled.match(result)) {
      toast.success(t('kanban.undo.success'))
      void dispatch(fetchKanbanBoard({ boardId: board.id, background: true }))
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleToggleWatch = async () => {
    if (effectiveOfflineReadOnly) {
      return
    }
    const result = await dispatch(toggleKanbanBoardWatch({ boardId: board.id, isWatching }))
    if (toggleKanbanBoardWatch.fulfilled.match(result)) {
      toast.success(
        result.payload.isWatching ? t('kanban.watch.enabled') : t('kanban.watch.disabled')
      )
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleToggleMute = async () => {
    if (effectiveOfflineReadOnly) {
      return
    }
    const result = await dispatch(toggleKanbanBoardMute({ boardId: board.id, isMuted }))
    if (toggleKanbanBoardMute.fulfilled.match(result)) {
      toast.success(result.payload.isMuted ? t('kanban.mute.enabled') : t('kanban.mute.disabled'))
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleCopyBoardLink = async () => {
    const url =
      board.visibility === 'public' && board.publicShareToken
        ? `${window.location.origin}/boards/public/${board.publicShareToken}`
        : `${window.location.origin}/boards/${board.id}`
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url)
      }
      toast.success(t('kanban.share.copied'))
    } catch {
      toast.error(t('errors.generic'))
    }
  }

  const handleExportBoard = async (format: BoardExportFormat) => {
    setExportingFormat(format)
    let objectUrl: string | null = null
    try {
      const slug =
        board.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'board'

      let blob: Blob
      if (format === 'json') {
        const response = await api.get<BoardJsonExportApiResponse>(`/boards/${board.id}/export`, {
          params: { format: 'json' }
        })
        const raw = response.data
        const payload = raw && typeof raw === 'object' && 'data' in raw && raw.data ? raw.data : raw
        blob = new Blob([JSON.stringify(payload, null, 2)], {
          type: 'application/json;charset=utf-8'
        })
      } else {
        const response = await api.get<string>(`/boards/${board.id}/export`, {
          params: { format: 'csv' },
          responseType: 'text'
        })
        const csvText =
          typeof response.data === 'string' ? response.data : String(response.data ?? '')
        blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' })
      }

      objectUrl = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = objectUrl
      anchor.download = `${slug}.${format}`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      toast.success(t('kanban.menu.exportSuccess', { format: format.toUpperCase() }))
    } catch (error) {
      toast.error(extractApiError(error, t('errors.generic')).message)
    } finally {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl)
      }
      setExportingFormat(null)
    }
  }

  const sectionTitles: Record<BoardMenuSection, string> = {
    root: t('kanban.menu.title'),
    about: t('kanban.menu.about'),
    activity: t('kanban.menu.activity'),
    archived: t('kanban.menu.archived'),
    settings: t('kanban.menu.settings'),
    background: t('kanban.menu.background'),
    labels: t('kanban.menu.labels'),
    extras: t('kanban.menu.extras'),
    automation: t('kanban.menu.automation'),
    export: t('kanban.menu.exportPrint')
  }

  return (
    <>
      <aside className="tk-board-drawer" aria-label={t('kanban.menu.title')}>
        <div className="tk-board-drawer__header">
          {section !== 'root' ? (
            <button
              type="button"
              className="tk-list__icon-btn"
              aria-label={t('kanban.menu.back')}
              onClick={() => setSection('root')}
            >
              <FiArrowLeft aria-hidden="true" />
            </button>
          ) : (
            <span aria-hidden="true" />
          )}

          <h2 className="tk-board-drawer__title">{sectionTitles[section]}</h2>

          <button
            type="button"
            className="tk-list__icon-btn"
            aria-label={t('common.close')}
            onClick={onClose}
          >
            <FiX aria-hidden="true" />
          </button>
        </div>

        <div className="tk-board-drawer__body">
          {section === 'root' && (
            <nav className="tk-board-drawer__nav-list">
              <button
                type="button"
                className="tk-board-drawer__nav-item"
                onClick={() => setSection('about')}
              >
                <span className="tk-board-drawer__nav-label">
                  <FiInfo aria-hidden="true" />
                  <span>{t('kanban.menu.about')}</span>
                </span>
                <FiChevronRight aria-hidden="true" />
              </button>

              <button
                type="button"
                className="tk-board-drawer__nav-item"
                onClick={() => setSection('activity')}
              >
                <span className="tk-board-drawer__nav-label">
                  <FiActivity aria-hidden="true" />
                  <span>{t('kanban.menu.activity')}</span>
                </span>
                <FiChevronRight aria-hidden="true" />
              </button>

              <button
                type="button"
                className="tk-board-drawer__nav-item"
                onClick={() => setSection('archived')}
              >
                <span className="tk-board-drawer__nav-label">
                  <FiArchive aria-hidden="true" />
                  <span>{t('kanban.menu.archived')}</span>
                </span>
                <FiChevronRight aria-hidden="true" />
              </button>

              {canManageBoard && (
                <button
                  type="button"
                  className="tk-board-drawer__nav-item"
                  onClick={() => setSection('settings')}
                >
                  <span className="tk-board-drawer__nav-label">
                    <FiSettings aria-hidden="true" />
                    <span>{t('kanban.menu.settings')}</span>
                  </span>
                  <FiChevronRight aria-hidden="true" />
                </button>
              )}

              {canWrite && (
                <button
                  type="button"
                  className="tk-board-drawer__nav-item"
                  onClick={() => setSection('background')}
                >
                  <span className="tk-board-drawer__nav-label">
                    <FiImage aria-hidden="true" />
                    <span>{t('kanban.menu.background')}</span>
                  </span>
                  <FiChevronRight aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                className="tk-board-drawer__nav-item"
                onClick={() => setSection('labels')}
              >
                <span className="tk-board-drawer__nav-label">
                  <FiTag aria-hidden="true" />
                  <span>{t('kanban.menu.labels')}</span>
                </span>
                <FiChevronRight aria-hidden="true" />
              </button>

              <button
                type="button"
                className="tk-board-drawer__nav-item"
                onClick={() => setSection('extras')}
              >
                <span className="tk-board-drawer__nav-label">
                  <FiSliders aria-hidden="true" />
                  <span>{t('kanban.menu.extras')}</span>
                </span>
                <FiChevronRight aria-hidden="true" />
              </button>

              <button
                type="button"
                className="tk-board-drawer__nav-item"
                onClick={() => setSection('automation')}
              >
                <span className="tk-board-drawer__nav-label">
                  <FiZap aria-hidden="true" />
                  <span>{t('kanban.menu.automation')}</span>
                </span>
                <FiChevronRight aria-hidden="true" />
              </button>

              <div className="tk-list-menu__divider" />

              <button
                type="button"
                className="tk-board-drawer__nav-item"
                disabled={effectiveOfflineReadOnly}
                onClick={() => void handleToggleWatch()}
              >
                <span className="tk-board-drawer__nav-label">
                  <FiEye aria-hidden="true" />
                  <span>{isWatching ? t('kanban.menu.unwatch') : t('kanban.menu.watch')}</span>
                </span>
                {isWatching && (
                  <Badge tone="brand" size="sm">
                    {t('common.yes')}
                  </Badge>
                )}
              </button>

              <button
                type="button"
                className="tk-board-drawer__nav-item"
                disabled={effectiveOfflineReadOnly}
                onClick={() => void handleToggleMute()}
              >
                <span className="tk-board-drawer__nav-label">
                  {isMuted ? <FiBell aria-hidden="true" /> : <FiBellOff aria-hidden="true" />}
                  <span>{isMuted ? t('kanban.menu.unmute') : t('kanban.menu.mute')}</span>
                </span>
                {isMuted && (
                  <Badge tone="warning" size="sm">
                    {t('common.yes')}
                  </Badge>
                )}
              </button>

              <button
                type="button"
                className="tk-board-drawer__nav-item"
                disabled={effectiveOfflineReadOnly}
                onClick={() => {
                  if (!effectiveOfflineReadOnly) {
                    onOpenCopyModal()
                  }
                }}
              >
                <span className="tk-board-drawer__nav-label">
                  <FiCopy aria-hidden="true" />
                  <span>{t('kanban.menu.copyBoard')}</span>
                </span>
              </button>

              <button
                type="button"
                className="tk-board-drawer__nav-item"
                onClick={() => setSection('export')}
              >
                <span className="tk-board-drawer__nav-label">
                  <FiPrinter aria-hidden="true" />
                  <span>{t('kanban.menu.exportPrint')}</span>
                </span>
                <FiChevronRight aria-hidden="true" />
              </button>

              {canManageBoard && (
                <button
                  type="button"
                  className="tk-board-drawer__nav-item"
                  onClick={onOpenTemplateModal}
                >
                  <span className="tk-board-drawer__nav-label">
                    <FiLayers aria-hidden="true" />
                    <span>{t('kanban.menu.convertTemplate')}</span>
                  </span>
                </button>
              )}

              {canManageBoard && !board.isClosed && (
                <>
                  <div className="tk-list-menu__divider" />
                  <button
                    type="button"
                    className="tk-board-drawer__nav-item tk-board-drawer__nav-item--danger"
                    onClick={onRequestCloseBoard}
                  >
                    <span className="tk-board-drawer__nav-label">
                      <FiPower aria-hidden="true" />
                      <span>{t('kanban.menu.closeBoard')}</span>
                    </span>
                  </button>
                </>
              )}
            </nav>
          )}

          {section === 'about' && (
            <div className="tk-board-drawer__section">
              <label className="tk-list-menu__field-label" htmlFor="tk-board-about-desc">
                {t('kanban.menu.aboutDescriptionLabel')}
              </label>
              <textarea
                id="tk-board-about-desc"
                className="tk-board-drawer__textarea"
                placeholder={t('kanban.menu.aboutDescriptionPlaceholder')}
                value={descriptionDraft}
                disabled={!canManageBoard || readOnly}
                onChange={event => setDescriptionDraft(event.target.value)}
              />
              {canManageBoard && !readOnly && (
                <Btn
                  variant="primary"
                  size="sm"
                  loading={submitting}
                  onClick={() => void handleSaveDescription()}
                >
                  {t('common.save')}
                </Btn>
              )}

              <div className="tk-list-menu__divider" />
              <span className="tk-list-menu__field-label">{t('kanban.menu.aboutAdminsTitle')}</span>
              {admins.length === 0 ? (
                <span className="tk-board-drawer__meta-text">{t('kanban.menu.aboutNoAdmins')}</span>
              ) : (
                admins.map(admin => (
                  <div key={admin.userId} className="tk-board-drawer__item-card">
                    <strong>{admin.fullName}</strong>
                    <span className="tk-board-drawer__meta-text">@{admin.username}</span>
                  </div>
                ))
              )}
            </div>
          )}

          {section === 'activity' && (
            <div className="tk-board-drawer__section">
              <div className="tk-board-drawer__tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activityTab === 'all'}
                  className={[
                    'tk-board-drawer__tab',
                    activityTab === 'all' ? 'tk-board-drawer__tab--active' : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => setActivityTab('all')}
                >
                  {t('kanban.menu.activityAll')}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activityTab === 'comments'}
                  className={[
                    'tk-board-drawer__tab',
                    activityTab === 'comments' ? 'tk-board-drawer__tab--active' : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => setActivityTab('comments')}
                >
                  {t('kanban.menu.activityComments')}
                </button>
              </div>

              <div className="tk-board-drawer__activity-filters">
                <select
                  className="tk-board-drawer__select"
                  aria-label={t('activity.filter.actorAria')}
                  value={activityFilters.actorId}
                  onChange={event =>
                    setActivityFilters(prev => ({ ...prev, actorId: event.target.value }))
                  }
                >
                  <option value="">{t('activity.filter.allActors')}</option>
                  {activityActors.map(member => (
                    <option key={member.userId} value={member.userId}>
                      {member.fullName}
                    </option>
                  ))}
                </select>

                <select
                  className="tk-board-drawer__select"
                  aria-label={t('activity.filter.actionAria')}
                  value={activityFilters.actionType}
                  onChange={event =>
                    setActivityFilters(prev => ({ ...prev, actionType: event.target.value }))
                  }
                >
                  <option value="">{t('activity.filter.allActions')}</option>
                  {boardActivityActionOptions.map(actionKey => (
                    <option key={actionKey} value={actionKey}>
                      {t(`activity.actionType.${actionKey}`)}
                    </option>
                  ))}
                </select>

                <div className="tk-board-drawer__date-row">
                  <input
                    type="date"
                    className="tk-board-drawer__input"
                    aria-label={t('activity.filter.fromDateAria')}
                    value={activityFilters.fromDate}
                    onChange={event =>
                      setActivityFilters(prev => ({ ...prev, fromDate: event.target.value }))
                    }
                  />
                  <input
                    type="date"
                    className="tk-board-drawer__input"
                    aria-label={t('activity.filter.toDateAria')}
                    value={activityFilters.toDate}
                    onChange={event =>
                      setActivityFilters(prev => ({ ...prev, toDate: event.target.value }))
                    }
                  />
                </div>

                {(activityFilters.actorId ||
                  activityFilters.actionType ||
                  activityFilters.fromDate ||
                  activityFilters.toDate) && (
                  <Btn
                    variant="ghost"
                    size="sm"
                    onClick={() => setActivityFilters(defaultActivityFilters)}
                  >
                    {t('activity.filter.clear')}
                  </Btn>
                )}
              </div>

              {activityLoading ? (
                <Loader label={t('common.loading')} />
              ) : activityItems.length === 0 ? (
                <span className="tk-board-drawer__meta-text">{t('kanban.menu.activityEmpty')}</span>
              ) : (
                activityItems.map(item => {
                  const canUndoItem =
                    canWrite &&
                    !readOnly &&
                    undoableActivityActionTypes.includes(item.actionType) &&
                    !item.undoneAt
                  const isHighlighted = item.id === highlightedActivityId
                  return (
                    <div
                      key={item.id}
                      className={[
                        'tk-board-drawer__item-card',
                        isHighlighted ? 'tk-board-drawer__item-card--highlighted' : ''
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    >
                      <div className="tk-board-drawer__item-row">
                        <strong>{item.actor?.fullName ?? t('brand.name')}</strong>
                        <div className="tk-board-drawer__item-actions">
                          {canUndoItem && (
                            <Btn
                              variant="ghost"
                              size="sm"
                              leftIcon={<FiRotateCcw />}
                              loading={undoingActivityId === item.id}
                              onClick={() => void handleUndoActivity(item.id)}
                            >
                              {t('kanban.undo.action')}
                            </Btn>
                          )}
                          <button
                            type="button"
                            className="tk-list__icon-btn"
                            aria-label={t('kanban.menu.activityCopyLink')}
                            onClick={() => void handleCopyActivityLink(item.id)}
                          >
                            <FiLink aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                      <span>{item.summary}</span>
                      <div className="tk-board-drawer__item-row">
                        <span className="tk-board-drawer__meta-text">
                          {new Date(item.createdAt).toLocaleString()}
                        </span>
                        {item.undoneAt && (
                          <Badge tone="neutral" size="sm">
                            {t('kanban.undo.undoneBadge')}
                          </Badge>
                        )}
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          )}

          {section === 'archived' && (
            <div className="tk-board-drawer__section">
              <div className="tk-board-drawer__tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={archivedTab === 'cards'}
                  className={[
                    'tk-board-drawer__tab',
                    archivedTab === 'cards' ? 'tk-board-drawer__tab--active' : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => setArchivedTab('cards')}
                >
                  {t('kanban.menu.archivedCards')} ({archivedCards.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={archivedTab === 'lists'}
                  className={[
                    'tk-board-drawer__tab',
                    archivedTab === 'lists' ? 'tk-board-drawer__tab--active' : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => setArchivedTab('lists')}
                >
                  {t('kanban.menu.archivedLists')} ({archivedLists.length})
                </button>
              </div>

              {archivedLoading ? (
                <Loader label={t('common.loading')} />
              ) : archivedTab === 'cards' ? (
                archivedCards.length === 0 ? (
                  <span className="tk-board-drawer__meta-text">
                    {t('kanban.menu.archivedEmptyCards')}
                  </span>
                ) : (
                  archivedCards.map(card => (
                    <div key={card.id} className="tk-board-drawer__item-card">
                      <strong>{card.title}</strong>
                      <span className="tk-board-drawer__meta-text">{card.listTitle}</span>
                      {canWrite && (
                        <div className="tk-board-drawer__item-row">
                          <Btn
                            variant="secondary"
                            size="sm"
                            onClick={() => void handleRestoreCard(card.id)}
                          >
                            {t('kanban.menu.sendToBoard')}
                          </Btn>
                          <Btn
                            variant="danger"
                            size="sm"
                            onClick={() =>
                              setPendingDelete({ type: 'card', id: card.id, name: card.title })
                            }
                          >
                            {t('kanban.menu.deletePermanently')}
                          </Btn>
                        </div>
                      )}
                    </div>
                  ))
                )
              ) : archivedLists.length === 0 ? (
                <span className="tk-board-drawer__meta-text">
                  {t('kanban.menu.archivedEmptyLists')}
                </span>
              ) : (
                archivedLists.map(list => (
                  <div key={list.id} className="tk-board-drawer__item-card">
                    <strong>{list.title}</strong>
                    {canWrite && (
                      <div className="tk-board-drawer__item-row">
                        <Btn
                          variant="secondary"
                          size="sm"
                          onClick={() => void handleRestoreList(list.id)}
                        >
                          {t('kanban.menu.sendToBoard')}
                        </Btn>
                        <Btn
                          variant="danger"
                          size="sm"
                          onClick={() =>
                            setPendingDelete({ type: 'list', id: list.id, name: list.title })
                          }
                        >
                          {t('kanban.menu.deletePermanently')}
                        </Btn>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {section === 'settings' && (
            <div className="tk-board-drawer__section">
              <label className="tk-list-menu__field-label" htmlFor="tk-settings-workspace">
                {t('kanban.menu.settingsWorkspace')}
              </label>
              <select
                id="tk-settings-workspace"
                className="tk-list-menu__select"
                value={board.workspaceId}
                onChange={event => void handleUpdateSetting({ workspaceId: event.target.value })}
              >
                {workspaces.map(ws => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name}
                  </option>
                ))}
              </select>

              <label className="tk-list-menu__field-label" htmlFor="tk-settings-comments">
                {t('kanban.menu.settingsComments')}
              </label>
              <select
                id="tk-settings-comments"
                className="tk-list-menu__select"
                value={board.settings.allowCommentsScope}
                onChange={event =>
                  void handleUpdateSetting({
                    allowCommentsScope: event.target.value as BoardSettings['allowCommentsScope']
                  })
                }
              >
                <option value="disabled">{t('kanban.menu.scopeDisabled')}</option>
                <option value="members">{t('kanban.menu.scopeMembers')}</option>
                <option value="workspace">{t('kanban.menu.scopeWorkspace')}</option>
                <option value="observers">{t('kanban.menu.scopeObservers')}</option>
              </select>

              <label className="tk-list-menu__field-label" htmlFor="tk-settings-members">
                {t('kanban.menu.settingsMembers')}
              </label>
              <select
                id="tk-settings-members"
                className="tk-list-menu__select"
                value={board.settings.allowMembersScope}
                onChange={event =>
                  void handleUpdateSetting({
                    allowMembersScope: event.target.value as BoardSettings['allowMembersScope']
                  })
                }
              >
                <option value="admins_only">{t('kanban.menu.scopeAdminsOnly')}</option>
                <option value="all_members">{t('kanban.menu.scopeAllMembers')}</option>
              </select>

              <label className="tk-list-menu__field-label" htmlFor="tk-settings-invites">
                {t('kanban.menu.settingsInvitations')}
              </label>
              <select
                id="tk-settings-invites"
                className="tk-list-menu__select"
                value={board.settings.allowInvitationsScope}
                onChange={event =>
                  void handleUpdateSetting({
                    allowInvitationsScope: event.target
                      .value as BoardSettings['allowInvitationsScope']
                  })
                }
              >
                <option value="admins_only">{t('kanban.menu.scopeAdminsOnly')}</option>
                <option value="all_members">{t('kanban.menu.scopeAllMembers')}</option>
              </select>

              <label className="tk-board-drawer__checkbox-row">
                <input
                  type="checkbox"
                  checked={board.settings.showCardCovers}
                  onChange={event =>
                    void handleUpdateSetting({ showCardCovers: event.target.checked })
                  }
                />
                <span>{t('kanban.menu.settingsShowCovers')}</span>
              </label>

              <label className="tk-board-drawer__checkbox-row">
                <input
                  type="checkbox"
                  checked={board.settings.votingEnabled}
                  onChange={event =>
                    void handleUpdateSetting({ votingEnabled: event.target.checked })
                  }
                />
                <span>{t('kanban.menu.settingsVoting')}</span>
              </label>
            </div>
          )}

          {section === 'background' && (
            <div className="tk-board-drawer__section">
              <span className="tk-list-menu__field-label">{t('kanban.menu.bgSolids')}</span>
              <div className="tk-board-drawer__bg-grid">
                {backgrounds.solids.map(preset => (
                  <button
                    key={preset.id}
                    type="button"
                    className={[
                      'tk-board-drawer__bg-tile',
                      resolvePresetClassName(preset),
                      board.backgroundValue === preset.id || board.backgroundValue === preset.value
                        ? 'tk-board-drawer__bg-tile--active'
                        : ''
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => void handleSelectBackground('solid', preset.id)}
                  >
                    <span>{preset.name}</span>
                  </button>
                ))}
              </div>

              <span className="tk-list-menu__field-label">{t('kanban.menu.bgGradients')}</span>
              <div className="tk-board-drawer__bg-grid">
                {backgrounds.gradients.map(preset => (
                  <button
                    key={preset.id}
                    type="button"
                    className={[
                      'tk-board-drawer__bg-tile',
                      resolvePresetClassName(preset),
                      board.backgroundValue === preset.id || board.backgroundValue === preset.value
                        ? 'tk-board-drawer__bg-tile--active'
                        : ''
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => void handleSelectBackground('gradient', preset.id)}
                  >
                    <span>{preset.name}</span>
                  </button>
                ))}
              </div>

              <span className="tk-list-menu__field-label">{t('kanban.menu.bgPatterns')}</span>
              <div className="tk-board-drawer__bg-grid">
                {backgrounds.patterns.map(preset => (
                  <button
                    key={preset.id}
                    type="button"
                    className={[
                      'tk-board-drawer__bg-tile',
                      resolvePresetClassName(preset),
                      board.backgroundValue === preset.id || board.backgroundValue === preset.value
                        ? 'tk-board-drawer__bg-tile--active'
                        : ''
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => void handleSelectBackground('pattern', preset.id)}
                  >
                    <span>{preset.name}</span>
                  </button>
                ))}
              </div>

              <div className="tk-list-menu__divider" />
              <span className="tk-list-menu__field-label">{t('kanban.menu.bgUploadLabel')}</span>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={event => void handleBackgroundFileChange(event)}
              />
              <Btn
                variant="secondary"
                size="sm"
                leftIcon={<FiUpload />}
                loading={submitting}
                onClick={() => fileInputRef.current?.click()}
              >
                {t('kanban.menu.bgUploadButton')}
              </Btn>
            </div>
          )}

          {section === 'labels' && (
            <div className="tk-board-drawer__section">
              {canWrite && (
                <div className="tk-board-drawer__item-card">
                  <label className="tk-list-menu__field-label" htmlFor="tk-label-name-input">
                    {t('kanban.menu.labelsNewName')}
                  </label>
                  <input
                    id="tk-label-name-input"
                    type="text"
                    className="tk-list-menu__input"
                    maxLength={80}
                    value={labelName}
                    onChange={event => setLabelName(event.target.value)}
                  />
                  <div className="tk-color-grid tk-color-grid--labels">
                    {labelColorOptions.map(option => (
                      <button
                        key={option.key}
                        type="button"
                        className={[
                          'tk-color-swatch',
                          option.swatchClass,
                          labelColor === option.key ? 'tk-color-swatch--selected' : ''
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        aria-label={t(option.labelKey)}
                        onClick={() => setLabelColor(option.key)}
                      />
                    ))}
                  </div>
                  <div className="tk-board-drawer__item-row">
                    <Btn
                      variant="primary"
                      size="sm"
                      loading={submitting}
                      onClick={() => void handleSaveLabel()}
                    >
                      {editingLabelId
                        ? t('kanban.menu.labelsUpdate')
                        : t('kanban.menu.labelsCreate')}
                    </Btn>
                    {editingLabelId && (
                      <Btn
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setEditingLabelId(null)
                          setLabelName('')
                        }}
                      >
                        {t('common.cancel')}
                      </Btn>
                    )}
                  </div>
                </div>
              )}

              {labels.length === 0 ? (
                <span className="tk-board-drawer__meta-text">{t('kanban.menu.labelsEmpty')}</span>
              ) : (
                labels.map(label => (
                  <div key={label.id} className="tk-board-drawer__item-card">
                    <div className="tk-board-drawer__item-row">
                      <span className={`tk-label-chip ${resolveLabelColorClass(label.colorKey)}`}>
                        {label.name || t(`kanban.labelColor.${label.colorKey}`)}
                      </span>
                      {canWrite && (
                        <div className="tk-board-drawer__item-row">
                          <Btn
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setEditingLabelId(label.id)
                              setLabelName(label.name)
                              setLabelColor((label.colorKey as LabelColorKey) || 'indigo')
                            }}
                          >
                            {t('common.edit')}
                          </Btn>
                          <button
                            type="button"
                            className="tk-list__icon-btn"
                            aria-label={t('common.delete')}
                            onClick={() => void handleDeleteLabel(label.id)}
                          >
                            <FiTrash2 aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {section === 'extras' && (
            <div className="tk-board-drawer__section">
              <div className="tk-board-drawer__item-row">
                <span className="tk-list-menu__field-label">
                  {t('kanban.menu.customFieldsTitle')}
                </span>
                {customFieldsReadOnly && <PlanBadge tier="standard" />}
              </div>

              {customFieldsReadOnly && (
                <span className="tk-board-drawer__meta-text">
                  {t('kanban.menu.customFieldsReadOnly')}
                </span>
              )}

              {canWrite && !customFieldsReadOnly && (
                <div className="tk-board-drawer__item-card">
                  <label className="tk-list-menu__field-label" htmlFor="tk-cf-name">
                    {t('kanban.menu.customFieldsName')}
                  </label>
                  <input
                    id="tk-cf-name"
                    type="text"
                    className="tk-list-menu__input"
                    value={fieldName}
                    onChange={event => setFieldName(event.target.value)}
                  />
                  <label className="tk-list-menu__field-label" htmlFor="tk-cf-type">
                    {t('kanban.menu.customFieldsType')}
                  </label>
                  <select
                    id="tk-cf-type"
                    className="tk-list-menu__select"
                    value={fieldType}
                    onChange={event => setFieldType(event.target.value as CustomFieldType)}
                  >
                    <option value="text">{t('kanban.menu.fieldType.text')}</option>
                    <option value="number">{t('kanban.menu.fieldType.number')}</option>
                    <option value="date">{t('kanban.menu.fieldType.date')}</option>
                    <option value="checkbox">{t('kanban.menu.fieldType.checkbox')}</option>
                    <option value="dropdown">{t('kanban.menu.fieldType.dropdown')}</option>
                  </select>
                  <Btn
                    variant="primary"
                    size="sm"
                    loading={submitting}
                    onClick={() => void handleCreateCustomField()}
                  >
                    {t('kanban.menu.customFieldsCreate')}
                  </Btn>
                </div>
              )}

              {customFields.length === 0 ? (
                <span className="tk-board-drawer__meta-text">
                  {t('kanban.menu.customFieldsEmpty')}
                </span>
              ) : (
                customFields.map(field => (
                  <div key={field.id} className="tk-board-drawer__item-card">
                    <div className="tk-board-drawer__item-row">
                      <div>
                        <strong>{field.name}</strong>
                        <div className="tk-board-drawer__meta-text">
                          {t(`kanban.menu.fieldType.${field.fieldType}`)}
                        </div>
                      </div>
                      {canWrite && !customFieldsReadOnly && (
                        <button
                          type="button"
                          className="tk-list__icon-btn"
                          aria-label={t('common.delete')}
                          onClick={() => void handleDeleteCustomField(field.id)}
                        >
                          <FiTrash2 aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}

              <div className="tk-list-menu__divider" />
              <span className="tk-list-menu__field-label">{t('kanban.menu.stickersTitle')}</span>
              {stickers.length === 0 ? (
                <span className="tk-board-drawer__meta-text">{t('kanban.menu.stickersEmpty')}</span>
              ) : (
                <div className="tk-board-drawer__sticker-grid">
                  {stickers.map(sticker => (
                    <div key={sticker.id} className="tk-board-drawer__sticker-tile">
                      <img
                        src={sticker.assetUrl}
                        alt={sticker.name}
                        className="tk-board-drawer__sticker-img"
                      />
                      <span>{sticker.name}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {section === 'automation' && (
            <div className="tk-board-drawer__section">
              <BoardAutomationPanel
                boardId={board.id}
                lists={lists}
                labels={labels}
                labelsById={labelsById}
                members={members}
                canWrite={canWrite && !readOnly}
                canManageBoard={canManageBoard && !readOnly}
                workspacePlanTier={workspace.planTier}
                automationPreset={automationPreset}
                onBoardMutated={handleBoardMutated}
                onRequestUpgrade={onRequestUpgrade}
              />
            </div>
          )}

          {section === 'export' && (
            <div className="tk-board-drawer__section">
              <Btn variant="secondary" leftIcon={<FiPrinter />} onClick={() => window.print()}>
                {t('kanban.menu.printBoard')}
              </Btn>
              <Btn
                variant="secondary"
                leftIcon={<FiLink />}
                onClick={() => void handleCopyBoardLink()}
              >
                {t('kanban.menu.copyBoardLink')}
              </Btn>
              <Btn variant="secondary" onClick={onOpenShareModal}>
                {t('kanban.header.share')}
              </Btn>
              <Btn
                variant="secondary"
                leftIcon={<FiDownload />}
                loading={exportingFormat === 'json'}
                disabled={Boolean(exportingFormat)}
                onClick={() => void handleExportBoard('json')}
              >
                {t('kanban.menu.exportJson')}
              </Btn>
              <Btn
                variant="secondary"
                leftIcon={<FiDownload />}
                loading={exportingFormat === 'csv'}
                disabled={Boolean(exportingFormat)}
                onClick={() => void handleExportBoard('csv')}
              >
                {t('kanban.menu.exportCsv')}
              </Btn>
            </div>
          )}
        </div>
      </aside>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={t('kanban.menu.deleteArchivedTitle')}
        description={t('kanban.menu.deleteArchivedDescription', {
          name: pendingDelete?.name ?? ''
        })}
        confirmLabel={t('kanban.menu.deletePermanently')}
        cancelLabel={t('common.cancel')}
        closeLabel={t('common.close')}
        tone="danger"
        loading={submitting}
        onConfirm={() => void handleConfirmDeleteArchived()}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  )
}
