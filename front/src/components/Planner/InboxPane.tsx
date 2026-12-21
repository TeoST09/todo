import { type FormEvent, memo, useEffect, useMemo, useRef, useState } from 'react'
import {
  FiArrowRight,
  FiCalendar,
  FiCheck,
  FiEdit2,
  FiInbox,
  FiPlus,
  FiTrash2,
  FiX
} from 'react-icons/fi'
import { toast } from 'react-toastify'
import { Badge } from '@/components/General/Badge'
import { Btn } from '@/components/General/Btn'
import { Loader } from '@/components/General/Loader'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import {
  createInboxItem,
  deleteInboxItem,
  fetchInboxItems,
  moveInboxItemToBoard,
  updateInboxItem
} from '@/store/slices/inboxPlannerSlice'
import type { ApiSuccessEnvelope } from '@/types/auth'
import type {
  CreateInboxItemInput,
  InboxItemSummary,
  InboxPaneProps,
  PlannerBoardOption,
  PlannerDragPayload,
  PlannerListOption
} from '@/types/inboxPlannerAutomation'
import type { BoardFullResponse } from '@/types/kanban'
import { api, isRequestCanceled } from '@/utils/api'

const toIsoDueDate = (dateInput: string): string | null => {
  const trimmed = dateInput.trim()
  if (!trimmed) {
    return null
  }
  return `${trimmed}T12:00:00.000Z`
}

const fromIsoDateInput = (iso: string | null): string => {
  if (!iso) {
    return ''
  }
  return iso.slice(0, 10)
}

export const InboxPane = memo(
  ({
    paneWidthClass,
    activeBoardId,
    activeBoardTitle,
    activeBoardLists,
    workspaces,
    canWriteActiveBoard,
    onClose,
    onMovedToBoard,
    onScheduleToPlanner
  }: InboxPaneProps) => {
    const dispatch = useAppDispatch()
    const { t } = useTranslate()

    const items = useAppSelector(state => state.inboxPlanner.inboxItems)
    const loading = useAppSelector(state => state.inboxPlanner.inboxLoading)
    const submitting = useAppSelector(state => state.inboxPlanner.inboxSubmitting)
    const error = useAppSelector(state => state.inboxPlanner.inboxError)

    const [newTitle, setNewTitle] = useState('')
    const [newDescription, setNewDescription] = useState('')
    const [newDueDate, setNewDueDate] = useState('')
    const [showCreateExtras, setShowCreateExtras] = useState(false)

    const [editingItemId, setEditingItemId] = useState<string | null>(null)
    const [editTitle, setEditTitle] = useState('')
    const [editDescription, setEditDescription] = useState('')
    const [editDueDate, setEditDueDate] = useState('')

    const [movingItemId, setMovingItemId] = useState<string | null>(null)
    const [targetBoardId, setTargetBoardId] = useState('')
    const [targetListId, setTargetListId] = useState('')
    const [remoteListsByBoardId, setRemoteListsByBoardId] = useState<
      Record<string, PlannerListOption[]>
    >({})
    const [loadingTargetLists, setLoadingTargetLists] = useState(false)
    const listFetchAbortRef = useRef<AbortController | null>(null)

    useEffect(() => {
      const request = dispatch(fetchInboxItems())
      return () => {
        request.abort()
      }
    }, [dispatch])

    useEffect(
      () => () => {
        listFetchAbortRef.current?.abort()
      },
      []
    )

    const boardOptions = useMemo<PlannerBoardOption[]>(() => {
      const mapped: PlannerBoardOption[] = workspaces.flatMap(workspace =>
        workspace.boards
          .filter(board => !board.isClosed)
          .map(board => ({
            id: board.id,
            title: board.title,
            workspaceName: workspace.name
          }))
      )

      if (activeBoardId && !mapped.some(board => board.id === activeBoardId)) {
        mapped.unshift({
          id: activeBoardId,
          title: activeBoardTitle ?? t('kanban.pane.boardTitle'),
          workspaceName: ''
        })
      }

      return mapped
    }, [activeBoardId, activeBoardTitle, t, workspaces])

    const activeBoardListOptions = useMemo<PlannerListOption[]>(
      () =>
        activeBoardLists
          .filter(list => !list.isArchived)
          .map(list => ({ id: list.id, title: list.title })),
      [activeBoardLists]
    )

    const availableListsForTargetBoard = useMemo<PlannerListOption[]>(() => {
      if (!targetBoardId) {
        return []
      }
      if (targetBoardId === activeBoardId) {
        return activeBoardListOptions
      }
      return remoteListsByBoardId[targetBoardId] ?? []
    }, [activeBoardId, activeBoardListOptions, remoteListsByBoardId, targetBoardId])

    useEffect(() => {
      if (availableListsForTargetBoard.length === 0) {
        setTargetListId('')
        return
      }
      if (!availableListsForTargetBoard.some(list => list.id === targetListId)) {
        setTargetListId(availableListsForTargetBoard[0].id)
      }
    }, [availableListsForTargetBoard, targetListId])

    const handleSelectTargetBoard = async (nextBoardId: string) => {
      setTargetBoardId(nextBoardId)
      if (!nextBoardId || nextBoardId === activeBoardId || remoteListsByBoardId[nextBoardId]) {
        return
      }

      listFetchAbortRef.current?.abort()
      const controller = new AbortController()
      listFetchAbortRef.current = controller
      setLoadingTargetLists(true)

      try {
        const response = await api.get<ApiSuccessEnvelope<BoardFullResponse>>(
          `/boards/${nextBoardId}/full`,
          { signal: controller.signal }
        )
        const fetchedLists = (response.data.data?.lists ?? [])
          .filter(list => !list.isArchived)
          .map(list => ({ id: list.id, title: list.title }))
        setRemoteListsByBoardId(prev => ({
          ...prev,
          [nextBoardId]: fetchedLists
        }))
      } catch (err) {
        if (!isRequestCanceled(err)) {
          toast.error(t('errors.generic'))
        }
      } finally {
        if (listFetchAbortRef.current === controller) {
          setLoadingTargetLists(false)
        }
      }
    }

    const handleCreateSubmit = async (event: FormEvent) => {
      event.preventDefault()
      const trimmed = newTitle.trim()
      if (!trimmed) {
        return
      }

      const payload: CreateInboxItemInput = {
        title: trimmed
      }

      const trimmedDescription = newDescription.trim()
      if (trimmedDescription) {
        payload.description = trimmedDescription
      }
      const isoDue = toIsoDueDate(newDueDate)
      if (isoDue) {
        payload.dueDate = isoDue
      }

      const result = await dispatch(createInboxItem(payload))
      if (createInboxItem.fulfilled.match(result)) {
        setNewTitle('')
        setNewDescription('')
        setNewDueDate('')
        setShowCreateExtras(false)
        toast.success(t('inbox.toast.created'))
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
    }

    const handleToggleDone = async (item: InboxItemSummary) => {
      const result = await dispatch(
        updateInboxItem({
          itemId: item.id,
          input: { isDone: !item.isDone }
        })
      )
      if (updateInboxItem.rejected.match(result)) {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
    }

    const startEditing = (item: InboxItemSummary) => {
      setMovingItemId(null)
      setEditingItemId(item.id)
      setEditTitle(item.title)
      setEditDescription(item.description ?? '')
      setEditDueDate(fromIsoDateInput(item.dueDate))
    }

    const handleSaveEdit = async (itemId: string) => {
      const trimmed = editTitle.trim()
      if (!trimmed) {
        return
      }
      const result = await dispatch(
        updateInboxItem({
          itemId,
          input: {
            title: trimmed,
            description: editDescription.trim() ? editDescription.trim() : null,
            dueDate: toIsoDueDate(editDueDate)
          }
        })
      )
      if (updateInboxItem.fulfilled.match(result)) {
        setEditingItemId(null)
        toast.success(t('inbox.toast.updated'))
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
    }

    const handleDelete = async (itemId: string) => {
      const result = await dispatch(deleteInboxItem(itemId))
      if (deleteInboxItem.fulfilled.match(result)) {
        if (editingItemId === itemId) {
          setEditingItemId(null)
        }
        if (movingItemId === itemId) {
          setMovingItemId(null)
        }
        toast.success(t('inbox.toast.deleted'))
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
    }

    const openMovePanel = (itemId: string) => {
      setEditingItemId(null)
      if (movingItemId === itemId) {
        setMovingItemId(null)
        return
      }
      setMovingItemId(itemId)
      const defaultBoard =
        activeBoardId && (canWriteActiveBoard || boardOptions.some(b => b.id === activeBoardId))
          ? activeBoardId
          : (boardOptions[0]?.id ?? '')
      void handleSelectTargetBoard(defaultBoard)
    }

    const handleMoveToBoard = async (itemId: string) => {
      if (!targetListId || !targetBoardId) {
        return
      }
      const result = await dispatch(
        moveInboxItemToBoard({
          itemId,
          input: { targetListId }
        })
      )
      if (moveInboxItemToBoard.fulfilled.match(result)) {
        setMovingItemId(null)
        toast.success(t('inbox.toast.moved'))
        onMovedToBoard(targetBoardId, result.payload.card)
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
    }

    return (
      <section
        className={['tk-dock-pane', paneWidthClass].join(' ')}
        aria-label={t('kanban.pane.inboxTitle')}
      >
        <div className="tk-dock-pane__header">
          <span className="tk-dock-pane__title">
            <FiInbox aria-hidden="true" />
            <span>{t('kanban.pane.inboxTitle')}</span>
            <Badge tone="neutral" size="sm">
              {items.length}
            </Badge>
          </span>
          <button
            type="button"
            className="tk-list__icon-btn"
            aria-label={t('common.close')}
            onClick={onClose}
          >
            <FiX aria-hidden="true" />
          </button>
        </div>

        <div className="tk-dock-pane__body">
          <p className="tk-dock-pane__hint">{t('kanban.pane.inboxHint')}</p>

          <form className="tk-inbox-form" onSubmit={event => void handleCreateSubmit(event)}>
            <div className="tk-dock-pane__quick-form">
              <input
                type="text"
                className="tk-dock-pane__input"
                aria-label={t('kanban.pane.inboxPlaceholder')}
                placeholder={t('kanban.pane.inboxPlaceholder')}
                maxLength={255}
                value={newTitle}
                onChange={event => setNewTitle(event.target.value)}
              />
              <Btn type="submit" variant="primary" size="sm" loading={submitting}>
                {t('kanban.pane.inboxAdd')}
              </Btn>
            </div>

            <div className="tk-inbox-form__toggle-row">
              <button
                type="button"
                className="tk-inbox-form__toggle-btn"
                onClick={() => setShowCreateExtras(prev => !prev)}
              >
                <FiPlus aria-hidden="true" />
                <span>{t('inbox.extraFieldsToggle')}</span>
              </button>
            </div>

            {showCreateExtras && (
              <div className="tk-inbox-form__extras">
                <textarea
                  className="tk-inbox-form__textarea"
                  rows={2}
                  maxLength={50000}
                  placeholder={t('inbox.descriptionPlaceholder')}
                  aria-label={t('inbox.descriptionLabel')}
                  value={newDescription}
                  onChange={event => setNewDescription(event.target.value)}
                />
                <label className="tk-inbox-form__date-field">
                  <span>{t('inbox.dueDateLabel')}</span>
                  <input
                    type="date"
                    className="tk-dock-pane__input"
                    value={newDueDate}
                    onChange={event => setNewDueDate(event.target.value)}
                  />
                </label>
              </div>
            )}
          </form>

          {error && (
            <p className="tk-inbox-error" role="alert">
              {error}
            </p>
          )}

          {loading && items.length === 0 ? (
            <Loader size="sm" label={t('common.loading')} />
          ) : items.length === 0 ? (
            <span className="tk-board-drawer__meta-text">{t('kanban.pane.inboxEmpty')}</span>
          ) : (
            <ul className="tk-dock-pane__items">
              {items.map(item => {
                const isEditing = editingItemId === item.id
                const isMoving = movingItemId === item.id
                const dragPayload: PlannerDragPayload = {
                  kind: 'inbox',
                  id: item.id,
                  title: item.title
                }

                return (
                  <li
                    key={item.id}
                    className={['tk-inbox-item', item.isDone ? 'tk-inbox-item--done' : '']
                      .filter(Boolean)
                      .join(' ')}
                    draggable={!isEditing}
                    onDragStart={event => {
                      event.dataTransfer.setData(
                        'application/x-todokanban-planner',
                        JSON.stringify(dragPayload)
                      )
                      event.dataTransfer.effectAllowed = 'copyMove'
                    }}
                  >
                    {isEditing ? (
                      <div className="tk-inbox-item__editor">
                        <input
                          type="text"
                          className="tk-dock-pane__input"
                          aria-label={t('inbox.titleLabel')}
                          maxLength={255}
                          value={editTitle}
                          onChange={event => setEditTitle(event.target.value)}
                        />
                        <textarea
                          className="tk-inbox-form__textarea"
                          rows={2}
                          aria-label={t('inbox.descriptionLabel')}
                          placeholder={t('inbox.descriptionPlaceholder')}
                          value={editDescription}
                          onChange={event => setEditDescription(event.target.value)}
                        />
                        <input
                          type="date"
                          className="tk-dock-pane__input"
                          aria-label={t('inbox.dueDateLabel')}
                          value={editDueDate}
                          onChange={event => setEditDueDate(event.target.value)}
                        />
                        <div className="tk-inbox-item__editor-actions">
                          <Btn
                            variant="primary"
                            size="sm"
                            loading={submitting}
                            onClick={() => void handleSaveEdit(item.id)}
                          >
                            {t('common.save')}
                          </Btn>
                          <Btn variant="ghost" size="sm" onClick={() => setEditingItemId(null)}>
                            {t('common.cancel')}
                          </Btn>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="tk-inbox-item__main">
                          <button
                            type="button"
                            className={[
                              'tk-inbox-item__check',
                              item.isDone ? 'tk-inbox-item__check--active' : ''
                            ]
                              .filter(Boolean)
                              .join(' ')}
                            aria-pressed={item.isDone}
                            aria-label={
                              item.isDone
                                ? t('inbox.markPendingAria', { title: item.title })
                                : t('inbox.markDoneAria', { title: item.title })
                            }
                            onClick={() => void handleToggleDone(item)}
                          >
                            <FiCheck aria-hidden="true" />
                          </button>

                          <div className="tk-inbox-item__content">
                            <span className="tk-inbox-item__title">{item.title}</span>
                            {item.description && (
                              <p className="tk-inbox-item__desc">{item.description}</p>
                            )}
                            {item.dueDate && (
                              <Badge tone="neutral" size="sm">
                                {item.dueDate.slice(0, 10)}
                              </Badge>
                            )}
                          </div>
                        </div>

                        <div className="tk-inbox-item__actions">
                          {onScheduleToPlanner && (
                            <button
                              type="button"
                              className="tk-list__icon-btn"
                              aria-label={t('inbox.scheduleAria', { title: item.title })}
                              title={t('inbox.scheduleBtn')}
                              onClick={() => onScheduleToPlanner(item)}
                            >
                              <FiCalendar aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            className="tk-list__icon-btn"
                            aria-label={t('inbox.moveToBoardAria', { title: item.title })}
                            title={t('inbox.moveToBoardBtn')}
                            onClick={() => openMovePanel(item.id)}
                          >
                            <FiArrowRight aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="tk-list__icon-btn"
                            aria-label={t('inbox.editAria', { title: item.title })}
                            onClick={() => startEditing(item)}
                          >
                            <FiEdit2 aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="tk-list__icon-btn"
                            aria-label={t('common.delete')}
                            onClick={() => void handleDelete(item.id)}
                          >
                            <FiTrash2 aria-hidden="true" />
                          </button>
                        </div>
                      </>
                    )}

                    {isMoving && (
                      <div className="tk-inbox-move-panel">
                        <label
                          className="tk-list-menu__field-label"
                          htmlFor={`move-board-${item.id}`}
                        >
                          {t('inbox.selectBoardLabel')}
                        </label>
                        <select
                          id={`move-board-${item.id}`}
                          className="tk-list-menu__select"
                          value={targetBoardId}
                          onChange={event => void handleSelectTargetBoard(event.target.value)}
                        >
                          {boardOptions.map(board => (
                            <option key={board.id} value={board.id}>
                              {board.workspaceName
                                ? `${board.title} (${board.workspaceName})`
                                : board.title}
                            </option>
                          ))}
                        </select>

                        <label
                          className="tk-list-menu__field-label"
                          htmlFor={`move-list-${item.id}`}
                        >
                          {t('inbox.selectListLabel')}
                        </label>
                        {loadingTargetLists ? (
                          <Loader size="sm" label={t('common.loading')} />
                        ) : availableListsForTargetBoard.length === 0 ? (
                          <span className="tk-board-drawer__meta-text">
                            {t('inbox.noTargetLists')}
                          </span>
                        ) : (
                          <select
                            id={`move-list-${item.id}`}
                            className="tk-list-menu__select"
                            value={targetListId}
                            onChange={event => setTargetListId(event.target.value)}
                          >
                            {availableListsForTargetBoard.map(list => (
                              <option key={list.id} value={list.id}>
                                {list.title}
                              </option>
                            ))}
                          </select>
                        )}

                        <div className="tk-inbox-item__editor-actions">
                          <Btn
                            variant="primary"
                            size="sm"
                            disabled={!targetListId || loadingTargetLists}
                            loading={submitting}
                            onClick={() => void handleMoveToBoard(item.id)}
                          >
                            {t('inbox.moveConfirmBtn')}
                          </Btn>
                          <Btn variant="ghost" size="sm" onClick={() => setMovingItemId(null)}>
                            {t('common.cancel')}
                          </Btn>
                        </div>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </section>
    )
  }
)
