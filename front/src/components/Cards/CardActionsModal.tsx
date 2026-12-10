import { useEffect, useMemo, useState } from 'react'
import { toast } from 'react-toastify'
import { Btn } from '@/components/General/Btn'
import { Modal } from '@/components/General/Modal'
import { PlanBadge } from '@/components/General/PlanBadge'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import { copyCardDetail, createCardMirror } from '@/store/slices/cardDetailSlice'
import { moveKanbanCard } from '@/store/slices/kanbanSlice'
import type { ApiSuccessEnvelope } from '@/types/auth'
import type { CardActionsModalProps, CardTargetPosition } from '@/types/cardDetail'
import type { BoardFullListItem, BoardFullResponse, BoardOptionSummary } from '@/types/kanban'
import { api, extractApiError, isRequestCanceled } from '@/utils/api'
import { isPlanAtLeast } from '@/utils/kanbanPalette'

export const CardActionsModal = ({
  open,
  mode,
  card,
  lists,
  workspaces,
  workspacePlanTier,
  onClose,
  onRequestUpgrade,
  onCardMoved,
  onCardCopied
}: CardActionsModalProps) => {
  const dispatch = useAppDispatch()
  const { t } = useTranslate()

  const activeBoard = useAppSelector(state => state.kanban.board)
  const activeWorkspace = useAppSelector(state => state.kanban.workspace)

  const supportsCrossBoard = mode === 'move' || mode === 'mirror'

  const [newTitle, setNewTitle] = useState(card.title)
  const [targetBoardId, setTargetBoardId] = useState(card.boardId)
  const [remoteLists, setRemoteLists] = useState<BoardFullListItem[]>([])
  const [loadingTargetLists, setLoadingTargetLists] = useState(false)
  const [targetListId, setTargetListId] = useState(card.listId)
  const [targetPosition, setTargetPosition] = useState<CardTargetPosition>('bottom')
  const [copyChecklists, setCopyChecklists] = useState(true)
  const [copyMembers, setCopyMembers] = useState(true)
  const [copyAttachments, setCopyAttachments] = useState(false)
  const [copyLabels, setCopyLabels] = useState(true)
  const [copyStickers, setCopyStickers] = useState(true)
  const [copyCustomFields, setCopyCustomFields] = useState(true)
  const [submitting, setSubmitting] = useState(false)

  const availableBoards: BoardOptionSummary[] = useMemo(() => {
    const mapped = workspaces.flatMap(workspace =>
      workspace.boards
        .filter(board => !board.isClosed)
        .map(board => ({
          id: board.id,
          title: board.title,
          workspaceName: workspace.name
        }))
    )

    if (activeBoard && !mapped.some(board => board.id === activeBoard.id)) {
      mapped.unshift({
        id: activeBoard.id,
        title: activeBoard.title,
        workspaceName: activeWorkspace?.name ?? ''
      })
    }

    return mapped
  }, [activeBoard, activeWorkspace?.name, workspaces])

  useEffect(() => {
    setNewTitle(card.title)
    setTargetBoardId(card.boardId)
    setRemoteLists([])
    setLoadingTargetLists(false)
    setTargetListId(card.listId || lists[0]?.id || '')
    setTargetPosition('bottom')
  }, [card.boardId, card.id, card.listId, card.title, lists, mode, open])

  useEffect(() => {
    if (!open || !supportsCrossBoard) {
      return
    }
    if (targetBoardId === card.boardId) {
      setRemoteLists([])
      setLoadingTargetLists(false)
      setTargetListId(prev =>
        lists.some(list => list.id === prev) ? prev : card.listId || lists[0]?.id || ''
      )
      return
    }

    const controller = new AbortController()
    setLoadingTargetLists(true)
    setRemoteLists([])
    setTargetListId('')

    void api
      .get<ApiSuccessEnvelope<BoardFullResponse>>(`/boards/${targetBoardId}/full`, {
        signal: controller.signal
      })
      .then(response => {
        const fetchedLists = response.data.data.lists
        setRemoteLists(fetchedLists)
        setTargetListId(fetchedLists[0]?.id ?? '')
      })
      .catch(error => {
        if (isRequestCanceled(error)) {
          return
        }
        setRemoteLists([])
        setTargetListId('')
        toast.error(extractApiError(error, t('errors.generic')).message)
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingTargetLists(false)
        }
      })

    return () => controller.abort()
  }, [card.boardId, card.listId, lists, open, supportsCrossBoard, t, targetBoardId])

  const activeTargetLists =
    supportsCrossBoard && targetBoardId !== card.boardId ? remoteLists : lists
  const canUseMirror = isPlanAtLeast(workspacePlanTier, 'standard')

  const handleSubmit = async () => {
    if (!targetListId || loadingTargetLists) {
      return
    }
    const targetList = activeTargetLists.find(list => list.id === targetListId)
    const positionValue =
      targetPosition === 'top'
        ? 500
        : (targetList?.cards[targetList.cards.length - 1]?.position ?? 0) + 1000

    setSubmitting(true)
    if (mode === 'copy') {
      const result = await dispatch(
        copyCardDetail({
          cardId: card.id,
          targetListId,
          newTitle: newTitle.trim() || card.title,
          position: positionValue,
          copyChecklists,
          copyMembers,
          copyAttachments,
          copyLabels,
          copyStickers,
          copyCustomFields
        })
      )
      setSubmitting(false)
      if (copyCardDetail.fulfilled.match(result)) {
        toast.success(t('card.actions.copySuccess'))
        onCardCopied?.(result.payload.card.id)
        onClose()
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
      return
    }

    if (mode === 'move') {
      const targetIndex = targetPosition === 'top' ? 0 : (targetList?.cards.length ?? 0)
      const result = await dispatch(
        moveKanbanCard({
          cardId: card.id,
          sourceListId: card.listId,
          targetListId,
          targetBoardId,
          targetIndex,
          position: positionValue
        })
      )
      setSubmitting(false)
      if (moveKanbanCard.fulfilled.match(result)) {
        toast.success(t('card.actions.moveSuccess'))
        onCardMoved?.(targetBoardId, targetListId, result.payload.activityId)
        onClose()
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
      return
    }

    if (!canUseMirror) {
      setSubmitting(false)
      onRequestUpgrade(t('card.actions.mirrorTitle'), 'standard')
      return
    }

    const result = await dispatch(
      createCardMirror({
        cardId: card.id,
        targetBoardId,
        targetListId,
        position: positionValue
      })
    )
    setSubmitting(false)
    if (createCardMirror.fulfilled.match(result)) {
      toast.success(t('card.actions.mirrorSuccess'))
      onClose()
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const titleKey =
    mode === 'copy'
      ? 'card.actions.copyTitle'
      : mode === 'move'
        ? 'card.actions.moveTitle'
        : 'card.actions.mirrorTitle'

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t(titleKey)}
      closeLabel={t('common.close')}
      size="sm"
      footer={
        <div className="tk-card-section__actions">
          <Btn variant="ghost" size="sm" onClick={onClose}>
            {t('common.cancel')}
          </Btn>
          <Btn
            variant="primary"
            size="sm"
            loading={submitting}
            disabled={!targetListId || loadingTargetLists}
            onClick={() => void handleSubmit()}
          >
            {mode === 'copy'
              ? t('card.actions.copySubmit')
              : mode === 'move'
                ? t('card.actions.moveSubmit')
                : t('card.actions.mirrorSubmit')}
          </Btn>
        </div>
      }
    >
      <div className="tk-modal-stack">
        {mode === 'mirror' && (
          <div className="tk-card-mirror-note">
            <PlanBadge tier="standard" />
            <p className="tk-card-muted-text">{t('card.actions.mirrorArchiveNotice')}</p>
          </div>
        )}

        {mode === 'copy' && (
          <label className="tk-card-field-label">
            <span>{t('card.actions.copyNewTitle')}</span>
            <input
              type="text"
              className="tk-card-field-input"
              value={newTitle}
              maxLength={255}
              onChange={event => setNewTitle(event.target.value)}
            />
          </label>
        )}

        {supportsCrossBoard && availableBoards.length > 0 && (
          <label className="tk-card-field-label">
            <span>{t('card.actions.targetBoard')}</span>
            <select
              className="tk-card-field-select"
              aria-label={t('card.actions.targetBoard')}
              value={targetBoardId}
              onChange={event => setTargetBoardId(event.target.value)}
            >
              {availableBoards.map(board => (
                <option key={board.id} value={board.id}>
                  {board.workspaceName ? `${board.title} (${board.workspaceName})` : board.title}
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="tk-card-field-label">
          <span>{t('card.actions.targetList')}</span>
          <select
            className="tk-card-field-select"
            aria-label={t('card.actions.targetList')}
            value={targetListId}
            disabled={loadingTargetLists || activeTargetLists.length === 0}
            onChange={event => setTargetListId(event.target.value)}
          >
            {loadingTargetLists ? (
              <option value="">{t('common.loading')}</option>
            ) : activeTargetLists.length === 0 ? (
              <option value="">{t('card.actions.noTargetLists')}</option>
            ) : (
              activeTargetLists.map(list => (
                <option key={list.id} value={list.id}>
                  {list.title}
                </option>
              ))
            )}
          </select>
        </label>

        <label className="tk-card-field-label">
          <span>{t('card.actions.targetPosition')}</span>
          <select
            className="tk-card-field-select"
            value={targetPosition}
            onChange={event => setTargetPosition(event.target.value as CardTargetPosition)}
          >
            <option value="top">{t('card.actions.positionTop')}</option>
            <option value="bottom">{t('card.actions.positionBottom')}</option>
          </select>
        </label>

        {mode === 'copy' && (
          <div className="tk-card-copy-options">
            <span className="tk-card-field-label">{t('card.actions.keepSection')}</span>
            <label className="tk-card-checkbox-row">
              <input
                type="checkbox"
                checked={copyChecklists}
                onChange={event => setCopyChecklists(event.target.checked)}
              />
              <span>{t('card.actions.keepChecklists')}</span>
            </label>
            <label className="tk-card-checkbox-row">
              <input
                type="checkbox"
                checked={copyMembers}
                onChange={event => setCopyMembers(event.target.checked)}
              />
              <span>{t('card.actions.keepMembers')}</span>
            </label>
            <label className="tk-card-checkbox-row">
              <input
                type="checkbox"
                checked={copyAttachments}
                onChange={event => setCopyAttachments(event.target.checked)}
              />
              <span>{t('card.actions.keepAttachments')}</span>
            </label>
            <label className="tk-card-checkbox-row">
              <input
                type="checkbox"
                checked={copyLabels}
                onChange={event => setCopyLabels(event.target.checked)}
              />
              <span>{t('card.actions.keepLabels')}</span>
            </label>
            <label className="tk-card-checkbox-row">
              <input
                type="checkbox"
                checked={copyStickers}
                onChange={event => setCopyStickers(event.target.checked)}
              />
              <span>{t('card.actions.keepStickers')}</span>
            </label>
            <label className="tk-card-checkbox-row">
              <input
                type="checkbox"
                checked={copyCustomFields}
                onChange={event => setCopyCustomFields(event.target.checked)}
              />
              <span>{t('card.actions.keepCustomFields')}</span>
            </label>
          </div>
        )}
      </div>
    </Modal>
  )
}
