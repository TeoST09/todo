import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  FiAlertTriangle,
  FiArchive,
  FiArrowRight,
  FiBellOff,
  FiCalendar,
  FiCheck,
  FiCheckSquare,
  FiCopy,
  FiExternalLink,
  FiEye,
  FiImage,
  FiLayers,
  FiLink2,
  FiMapPin,
  FiMessageSquare,
  FiMinus,
  FiMoreHorizontal,
  FiPaperclip,
  FiPrinter,
  FiRefreshCw,
  FiRotateCcw,
  FiSliders,
  FiSmile,
  FiTag,
  FiThumbsUp,
  FiTrash2,
  FiUsers,
  FiX,
  FiZap
} from 'react-icons/fi'
import { useLocation } from 'react-router-dom'
import { toast } from 'react-toastify'
import { CardActionsModal } from '@/components/Cards/CardActionsModal'
import { CardAddPopovers } from '@/components/Cards/CardAddPopovers'
import { CardAttachmentsSection } from '@/components/Cards/CardAttachmentsSection'
import { CardChecklistsSection } from '@/components/Cards/CardChecklistsSection'
import { CardCommentsActivitySection } from '@/components/Cards/CardCommentsActivitySection'
import { CardCustomFieldsSection } from '@/components/Cards/CardCustomFieldsSection'
import { CardDescriptionEditor } from '@/components/Cards/CardDescriptionEditor'
import { ConfettiBurst } from '@/components/Cards/ConfettiBurst'
import { Badge } from '@/components/General/Badge'
import { Btn } from '@/components/General/Btn'
import { ConfirmDialog } from '@/components/General/ConfirmDialog'
import { Dropdown } from '@/components/General/Dropdown'
import { Loader } from '@/components/General/Loader'
import { startCardEditing, stopCardEditing } from '@/realtime/boardSocketClient'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import { fetchBoardAutomations, runAutomationRule } from '@/store/slices/automationSlice'
import {
  acceptLatestConflictCard,
  acknowledgeConflictVersion,
  applyCardSummaryPatch,
  clearCardConflict,
  clearCardDetail,
  deleteCardMirror,
  fetchCardDetail,
  toggleCardMute,
  toggleCardTemplate,
  toggleCardVote,
  toggleCardWatch,
  updateCardDetail
} from '@/store/slices/cardDetailSlice'
import {
  archiveKanbanCard,
  deleteKanbanCardPermanently,
  fetchKanbanBoard,
  fetchKanbanBoardActivity,
  restoreKanbanCard,
  syncKanbanCardCounters
} from '@/store/slices/kanbanSlice'
import { clearCardEditingPeers } from '@/store/slices/realtimeNotificationsSlice'
import type {
  CardActionsModalMode,
  CardAddPopoverTab,
  CardDetailModalProps
} from '@/types/cardDetail'
import type { DropdownItem } from '@/types/components'
import {
  dueReminderOptions,
  formatShortCardDate,
  getSafeLinkHost,
  resolveCardDueStatus,
  resolveStickerPositionClasses
} from '@/utils/cardHelpers'
import {
  isPlanAtLeast,
  resolveCardCoverColorClass,
  resolveLabelColorClass
} from '@/utils/kanbanPalette'
import { sanitizeSafeHref } from '@/utils/markdownRenderer'
import { getUserInitials } from '@/utils/mixins'

export const CardDetailModal = ({
  open,
  cardId,
  boardId,
  isPublicRoute,
  offlineReadOnly = false,
  lists,
  boardLabels,
  boardMembers,
  customFields,
  stickers,
  activityItems,
  workspaces,
  workspaceId,
  workspacePlanTier,
  initialAddTab = null,
  addTabSignal = 0,
  focusTitleSignal = 0,
  onClose,
  onOpenAutomation,
  onRequestUpgrade,
  onRecordUndo,
  onRecordRepeatable,
  onNavigateToCard
}: CardDetailModalProps) => {
  const dispatch = useAppDispatch()
  const location = useLocation()
  const { language, t } = useTranslate()
  const prefersReducedMotion = useReducedMotion()

  const currentUserId = useAppSelector(state => state.auth.user?.id ?? null)
  const reduceMotion = useAppSelector(state => state.ui.reduceMotion)
  const isOffline = useAppSelector(state => state.ui.isOffline)
  const isOfflineSnapshot = useAppSelector(state => state.kanban.isOfflineSnapshot)
  const card = useAppSelector(state => state.cardDetail.card)
  const loading = useAppSelector(state => state.cardDetail.loading)
  const error = useAppSelector(state => state.cardDetail.error)
  const saving = useAppSelector(state => state.cardDetail.saving)
  const conflict = useAppSelector(state => state.cardDetail.conflict)
  const automationBoardId = useAppSelector(state => state.automation.boardId)
  const automationRules = useAppSelector(state => state.automation.rules)
  const runningRuleId = useAppSelector(state => state.automation.runningRuleId)
  const cardEditingKey = cardId ? `${boardId}:${cardId}` : ''
  const cardEditors = useAppSelector(state =>
    cardEditingKey ? state.realtimeNotifications.cardEditorsByCardKey[cardEditingKey] : undefined
  )

  const concurrentPeers = useMemo(
    () => (cardEditors?.editors ?? []).filter(peer => peer.userId !== currentUserId),
    [cardEditors, currentUserId]
  )

  const isPublicReadOnly = isPublicRoute && !currentUserId

  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState('')
  const [activePopover, setActivePopover] = useState<CardAddPopoverTab | null>(initialAddTab)
  const [attachmentPickerSignal, setAttachmentPickerSignal] = useState(0)
  const [actionsModalMode, setActionsModalMode] = useState<CardActionsModalMode | null>(null)
  const [activityPanelOpen, setActivityPanelOpen] = useState(false)
  const [confettiActive, setConfettiActive] = useState(false)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [deletingCard, setDeletingCard] = useState(false)
  const [creatingChecklistFocus, setCreatingChecklistFocus] = useState(false)

  const titleInputRef = useRef<HTMLInputElement | null>(null)
  const confettiTimerRef = useRef<number | null>(null)
  const listsRef = useRef(lists)
  listsRef.current = lists
  const boardLabelsRef = useRef(boardLabels)
  boardLabelsRef.current = boardLabels
  const automationBoardIdRef = useRef(automationBoardId)
  automationBoardIdRef.current = automationBoardId
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  const highlightedCommentId = useMemo(() => {
    const match = /^#comment-(.+)$/.exec(location.hash)
    return match ? match[1] : null
  }, [location.hash])

  useEffect(() => {
    if (highlightedCommentId) {
      setActivityPanelOpen(true)
    }
  }, [highlightedCommentId])

  useEffect(() => {
    if (!initialAddTab) {
      return
    }
    if (initialAddTab === 'attachments') {
      setActivePopover(null)
      setAttachmentPickerSignal(prev => prev + 1)
      return
    }
    setActivePopover(initialAddTab)
  }, [addTabSignal, initialAddTab])

  useEffect(() => {
    if (
      focusTitleSignal > 0 &&
      card &&
      card.permissions.canWrite &&
      !isOffline &&
      !isOfflineSnapshot
    ) {
      setEditingTitle(true)
    }
  }, [card, focusTitleSignal, isOffline, isOfflineSnapshot])

  useEffect(() => {
    if (!open || !cardId) {
      return
    }
    const fallbackCard =
      listsRef.current.flatMap(list => list.cards).find(entry => entry.id === cardId) ?? null
    const request = dispatch(
      fetchCardDetail({
        cardId,
        fallbackCard,
        fallbackLabels: boardLabelsRef.current,
        isPublicReadOnly
      })
    )
    return () => {
      request.abort()
      dispatch(clearCardDetail())
    }
  }, [cardId, dispatch, isPublicReadOnly, open])

  useEffect(() => {
    if (!open || !cardId || isPublicRoute || !currentUserId) {
      return undefined
    }
    startCardEditing(boardId, cardId)
    return () => {
      stopCardEditing(boardId, cardId)
      dispatch(clearCardEditingPeers({ boardId, cardId }))
    }
  }, [boardId, cardId, currentUserId, dispatch, isPublicRoute, open])

  useEffect(() => {
    if (activityPanelOpen && !isPublicRoute && boardId && activityItems.length === 0) {
      const request = dispatch(fetchKanbanBoardActivity({ boardId, limit: 40 }))
      return () => request.abort()
    }
    return undefined
  }, [activityItems.length, activityPanelOpen, boardId, dispatch, isPublicRoute])

  useEffect(() => {
    if (open && !isPublicRoute && boardId && automationBoardIdRef.current !== boardId) {
      const request = dispatch(fetchBoardAutomations(boardId))
      return () => request.abort()
    }
    return undefined
  }, [boardId, dispatch, isPublicRoute, open])

  useEffect(() => {
    if (card) {
      setTitleDraft(card.title)
    }
  }, [card])

  useEffect(() => {
    if (editingTitle) {
      titleInputRef.current?.focus()
      titleInputRef.current?.select()
    }
  }, [editingTitle])

  const syncedCardId = card?.id ?? null
  const commentsCount = card?.comments.length ?? 0
  const attachmentsCount = card?.attachments.length ?? 0
  const votesCount = card?.votesCount ?? 0
  const cardChecklists = card?.checklists

  const { checklistItemsTotal, checklistItemsCompleted } = useMemo(() => {
    if (!cardChecklists) {
      return { checklistItemsTotal: 0, checklistItemsCompleted: 0 }
    }
    let total = 0
    let completed = 0
    for (const checklist of cardChecklists) {
      total += checklist.items.length
      for (const item of checklist.items) {
        if (item.isCompleted) {
          completed += 1
        }
      }
    }
    return { checklistItemsTotal: total, checklistItemsCompleted: completed }
  }, [cardChecklists])

  // Sincroniza contadores exactos con la vista previa del tablero solo cuando cambian
  useEffect(() => {
    if (!syncedCardId) {
      return
    }
    dispatch(
      syncKanbanCardCounters({
        cardId: syncedCardId,
        counters: {
          commentsCount,
          attachmentsCount,
          votesCount,
          checklistItemsTotal,
          checklistItemsCompleted
        }
      })
    )
  }, [
    attachmentsCount,
    checklistItemsCompleted,
    checklistItemsTotal,
    commentsCount,
    dispatch,
    syncedCardId,
    votesCount
  ])

  useEffect(() => {
    if (!open) {
      return
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !actionsModalMode && !deleteConfirmOpen) {
        if (activePopover) {
          setActivePopover(null)
        } else {
          onCloseRef.current()
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [actionsModalMode, activePopover, deleteConfirmOpen, open])

  useEffect(
    () => () => {
      if (confettiTimerRef.current !== null) {
        window.clearTimeout(confettiTimerRef.current)
      }
    },
    []
  )

  const triggerConfetti = () => {
    if (reduceMotion) {
      return
    }
    if (confettiTimerRef.current !== null) {
      window.clearTimeout(confettiTimerRef.current)
    }
    setConfettiActive(true)
    confettiTimerRef.current = window.setTimeout(() => {
      setConfettiActive(false)
      confettiTimerRef.current = null
    }, 950)
  }

  const currentList = useMemo(
    () => (card ? (lists.find(list => list.id === card.listId) ?? null) : null),
    [card, lists]
  )

  const effectiveOfflineReadOnly = Boolean(offlineReadOnly || isOffline || isOfflineSnapshot)
  const canWrite = Boolean(
    card?.permissions.canWrite && !isPublicRoute && !effectiveOfflineReadOnly
  )
  const canComment = Boolean(
    card?.permissions.canComment && !isPublicRoute && !effectiveOfflineReadOnly
  )
  const canManageBoard = Boolean(
    card?.permissions.canManageBoard && !isPublicRoute && !effectiveOfflineReadOnly
  )

  const handleSaveTitle = async () => {
    if (!card) {
      return
    }
    const trimmed = titleDraft.trim()
    setEditingTitle(false)
    if (!trimmed || trimmed === card.title) {
      setTitleDraft(card.title)
      return
    }
    const result = await dispatch(
      updateCardDetail({
        cardId: card.id,
        title: trimmed,
        expectedVersion: card.version
      })
    )
    if (updateCardDetail.rejected.match(result)) {
      if (result.payload?.code !== 'CARD_VERSION_CONFLICT') {
        setTitleDraft(card.title)
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
    }
  }

  const handleToggleDone = async () => {
    if (!card || !canWrite) {
      return
    }
    const previousIsDone = card.isDone
    const nextDone = !card.isDone
    const result = await dispatch(
      updateCardDetail({
        cardId: card.id,
        isDone: nextDone,
        expectedVersion: card.version
      })
    )
    if (updateCardDetail.fulfilled.match(result)) {
      if (nextDone) {
        triggerConfetti()
      }
      onRecordUndo({
        id: `done-${card.id}-${Date.now()}`,
        type: 'toggle_card_done',
        cardId: card.id,
        previousIsDone,
        nextIsDone: nextDone,
        label: nextDone ? t('card.done.markedToast') : t('card.done.unmarkedToast')
      })
      onRecordRepeatable({
        type: 'toggle_done',
        isDone: nextDone,
        description: nextDone ? t('card.repeat.markDone') : t('card.repeat.unmarkDone')
      })
    } else if (result.payload?.code !== 'CARD_VERSION_CONFLICT') {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleSaveDescription = async (nextDescription: string | null): Promise<boolean> => {
    if (!card) {
      return false
    }
    const result = await dispatch(
      updateCardDetail({
        cardId: card.id,
        description: nextDescription,
        expectedVersion: card.version
      })
    )
    if (updateCardDetail.fulfilled.match(result)) {
      toast.success(t('card.description.saved'))
      return true
    }
    if (result.payload?.code !== 'CARD_VERSION_CONFLICT') {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
    return false
  }

  const cardButtonRules = useMemo(
    () =>
      automationRules.filter(
        rule => rule.triggerType === 'card_button' && rule.isActive && !rule.isPausedByQuota
      ),
    [automationRules]
  )

  const handleRunCardButtonRule = async (ruleId: string) => {
    if (!card) {
      return
    }
    const result = await dispatch(runAutomationRule({ ruleId, input: { cardId: card.id } }))
    if (runAutomationRule.fulfilled.match(result)) {
      if (result.payload.status === 'success') {
        toast.success(t('automation.toast.ruleExecuted'))
        void dispatch(fetchCardDetail({ cardId: card.id }))
        void dispatch(fetchKanbanBoard({ boardId, background: true }))
        void dispatch(fetchBoardAutomations(boardId))
      } else if (result.payload.status === 'quota_blocked') {
        toast.error(t('automation.toast.quotaBlocked'))
        void dispatch(fetchBoardAutomations(boardId))
      } else {
        toast.info(result.payload.skippedReason ?? t('automation.toast.ruleSkipped'))
      }
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleReloadCard = () => {
    if (!cardId) {
      return
    }
    if (conflict?.latestCard) {
      dispatch(acceptLatestConflictCard())
      toast.info(t('card.conflict.reloaded'))
      return
    }
    dispatch(clearCardConflict())
    void dispatch(fetchCardDetail({ cardId }))
  }

  const handleArchiveToggle = useCallback(async () => {
    if (!card) {
      return
    }
    if (card.isArchived) {
      const result = await dispatch(restoreKanbanCard(card.id))
      if (restoreKanbanCard.fulfilled.match(result)) {
        dispatch(applyCardSummaryPatch(result.payload.card))
        toast.success(t('kanban.toast.cardRestored'))
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
      return
    }

    const result = await dispatch(archiveKanbanCard(card.id))
    if (archiveKanbanCard.fulfilled.match(result)) {
      dispatch(applyCardSummaryPatch(result.payload.card))
      onRecordUndo({
        id: `archive-${card.id}-${Date.now()}`,
        activityId: result.payload.activityId,
        type: 'archive_card',
        cardId: card.id,
        label: t('kanban.undo.cardArchived')
      })
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }, [card, dispatch, onRecordUndo, t])

  const handleDeletePermanent = async () => {
    if (!card) {
      return
    }
    setDeletingCard(true)
    const result = await dispatch(deleteKanbanCardPermanently(card.id))
    setDeletingCard(false)
    setDeleteConfirmOpen(false)
    if (deleteKanbanCardPermanently.fulfilled.match(result)) {
      toast.success(t('kanban.toast.deleted'))
      onClose()
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleShareLink = useCallback(async () => {
    if (!card) {
      return
    }
    const origin = typeof window !== 'undefined' ? window.location.origin : ''
    const url = `${origin}/boards/${boardId}/cards/${card.id}`
    try {
      await navigator.clipboard.writeText(url)
      toast.success(t('card.actions.linkCopied'))
    } catch {
      toast.info(url)
    }
  }, [boardId, card, t])

  const handlePrintCard = () => {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print()
    }
  }

  const actionMenuItems: DropdownItem[] = useMemo(() => {
    if (!card) {
      return []
    }
    const items: DropdownItem[] = [
      {
        id: 'share',
        label: t('card.actions.shareLink'),
        icon: <FiLink2 aria-hidden="true" />,
        onSelect: () => void handleShareLink()
      },
      {
        id: 'print',
        label: t('card.actions.print'),
        icon: <FiPrinter aria-hidden="true" />,
        onSelect: handlePrintCard
      }
    ]

    if (!isPublicRoute) {
      items.push(
        {
          id: 'vote',
          label: card.hasVoted ? t('card.actions.unvote') : t('card.actions.vote'),
          icon: <FiThumbsUp aria-hidden="true" />,
          disabled: effectiveOfflineReadOnly,
          onSelect: () => {
            if (effectiveOfflineReadOnly) {
              return
            }
            void dispatch(toggleCardVote({ cardId: card.id, hasVoted: card.hasVoted }))
          }
        },
        {
          id: 'watch',
          label: card.isWatched ? t('card.actions.unwatch') : t('card.actions.watch'),
          icon: <FiEye aria-hidden="true" />,
          disabled: effectiveOfflineReadOnly,
          onSelect: () => {
            if (effectiveOfflineReadOnly) {
              return
            }
            void dispatch(toggleCardWatch({ cardId: card.id, isWatched: card.isWatched })).then(
              result => {
                if (toggleCardWatch.fulfilled.match(result)) {
                  toast.success(
                    result.payload.isWatched ? t('card.watch.enabled') : t('card.watch.disabled')
                  )
                } else {
                  toast.error(result.payload?.message ?? t('errors.generic'))
                }
              }
            )
          }
        },
        {
          id: 'mute',
          label: card.isMuted ? t('card.actions.unmute') : t('card.actions.mute'),
          icon: <FiBellOff aria-hidden="true" />,
          disabled: effectiveOfflineReadOnly,
          onSelect: () => {
            if (effectiveOfflineReadOnly) {
              return
            }
            void dispatch(toggleCardMute({ cardId: card.id, isMuted: card.isMuted })).then(
              result => {
                if (toggleCardMute.fulfilled.match(result)) {
                  toast.success(
                    result.payload.isMuted ? t('card.mute.enabled') : t('card.mute.disabled')
                  )
                } else {
                  toast.error(result.payload?.message ?? t('errors.generic'))
                }
              }
            )
          }
        }
      )
    }

    if (canWrite) {
      items.push(
        {
          id: 'move',
          label: t('card.actions.move'),
          icon: <FiArrowRight aria-hidden="true" />,
          onSelect: () => setActionsModalMode('move')
        },
        {
          id: 'copy',
          label: t('card.actions.copy'),
          icon: <FiCopy aria-hidden="true" />,
          onSelect: () => setActionsModalMode('copy')
        },
        {
          id: 'mirror',
          label: t('card.actions.mirror'),
          icon: <FiLayers aria-hidden="true" />,
          onSelect: () => {
            if (!isPlanAtLeast(workspacePlanTier, 'standard')) {
              onRequestUpgrade(t('card.actions.mirrorTitle'), 'standard')
              return
            }
            setActionsModalMode('mirror')
          }
        },
        {
          id: 'template',
          label:
            card.cardType === 'template'
              ? t('card.actions.removeTemplate')
              : t('card.actions.makeTemplate'),
          icon: <FiCopy aria-hidden="true" />,
          onSelect: () => {
            void dispatch(
              toggleCardTemplate({
                cardId: card.id,
                isTemplate: card.cardType === 'template'
              })
            )
          }
        },
        {
          id: 'separator',
          label: card.isSeparator
            ? t('card.actions.unsetSeparator')
            : t('card.actions.setSeparator'),
          icon: <FiMinus aria-hidden="true" />,
          onSelect: () => {
            void dispatch(
              updateCardDetail({
                cardId: card.id,
                isSeparator: !card.isSeparator,
                expectedVersion: card.version
              })
            )
          }
        },
        {
          id: 'archive',
          label: card.isArchived ? t('card.actions.restore') : t('card.actions.archive'),
          icon: card.isArchived ? (
            <FiRotateCcw aria-hidden="true" />
          ) : (
            <FiArchive aria-hidden="true" />
          ),
          onSelect: () => void handleArchiveToggle()
        }
      )

      if (card.isArchived) {
        items.push({
          id: 'delete',
          label: t('card.actions.deletePermanent'),
          icon: <FiTrash2 aria-hidden="true" />,
          danger: true,
          onSelect: () => setDeleteConfirmOpen(true)
        })
      }
    }

    return items
  }, [
    canWrite,
    card,
    dispatch,
    effectiveOfflineReadOnly,
    handleArchiveToggle,
    handleShareLink,
    isPublicRoute,
    onRequestUpgrade,
    t,
    workspacePlanTier
  ])

  const dueStatus = card ? resolveCardDueStatus(card.dueDate, card.isDone) : 'none'
  const safeCardLinkHref =
    card?.cardType === 'link' && card.linkUrl ? sanitizeSafeHref(card.linkUrl) : null
  const reminderLabelKey =
    card?.dueReminderMinutes !== null && card?.dueReminderMinutes !== undefined
      ? (dueReminderOptions.find(opt => opt.minutes === card.dueReminderMinutes)?.labelKey ?? null)
      : null

  const transitionDuration = prefersReducedMotion || reduceMotion ? 0 : 0.16

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="tk-card-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: transitionDuration }}
          onClick={event => {
            if (event.target === event.currentTarget) {
              onClose()
            }
          }}
        >
          <motion.div
            className="tk-card-modal"
            role="dialog"
            aria-modal="true"
            aria-label={card?.title ?? t('card.modal.loadingTitle')}
            initial={
              prefersReducedMotion || reduceMotion
                ? { opacity: 0 }
                : { opacity: 0, y: 12, scale: 0.99 }
            }
            animate={
              prefersReducedMotion || reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }
            }
            exit={
              prefersReducedMotion || reduceMotion
                ? { opacity: 0 }
                : { opacity: 0, y: 10, scale: 0.99 }
            }
            transition={{ duration: transitionDuration }}
          >
            {loading && !card ? (
              <div className="tk-card-modal__loader">
                <Loader label={t('common.loading')} />
              </div>
            ) : error && !card ? (
              <div className="tk-card-modal__error">
                <p>{error}</p>
                <Btn variant="secondary" onClick={onClose}>
                  {t('common.close')}
                </Btn>
              </div>
            ) : card ? (
              <>
                {card.coverType !== 'none' && card.coverValue && (
                  <div
                    className={[
                      'tk-card-modal__cover',
                      card.coverSize === 'full' ? 'tk-card-modal__cover--full' : '',
                      card.coverType === 'color' ? resolveCardCoverColorClass(card.coverValue) : ''
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    {card.coverType === 'attachment' && (
                      <img src={card.coverValue} alt="" className="tk-card-modal__cover-img" />
                    )}
                    {canWrite && (
                      <button
                        type="button"
                        className="tk-card-modal__cover-btn"
                        onClick={() =>
                          setActivePopover(prev => (prev === 'cover' ? null : 'cover'))
                        }
                      >
                        <FiImage aria-hidden="true" />
                        <span>{t('card.add.cover')}</span>
                      </button>
                    )}
                  </div>
                )}

                {card.stickers.length > 0 && (
                  <div className="tk-card-modal__stickers" aria-hidden="true">
                    {card.stickers.map(sticker => (
                      <img
                        key={sticker.id}
                        src={sticker.assetUrl}
                        alt={sticker.name}
                        className={`tk-card-sticker ${resolveStickerPositionClasses(sticker)}`}
                      />
                    ))}
                  </div>
                )}

                <header className="tk-card-modal__header">
                  <div className="tk-card-modal__title-area">
                    <div className="tk-card-done-wrap">
                      <button
                        type="button"
                        className={[
                          'tk-card-done-btn',
                          card.isDone ? 'tk-card-done-btn--checked' : ''
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        aria-pressed={card.isDone}
                        aria-label={
                          card.isDone ? t('card.done.unmarkAria') : t('card.done.markAria')
                        }
                        disabled={!canWrite}
                        onClick={() => void handleToggleDone()}
                      >
                        {card.isDone && <FiCheck aria-hidden="true" />}
                      </button>
                      <ConfettiBurst active={confettiActive} reduceMotion={reduceMotion} />
                    </div>

                    <div className="tk-card-modal__heading">
                      {editingTitle && canWrite ? (
                        <input
                          ref={titleInputRef}
                          type="text"
                          className="tk-card-modal__title-input"
                          aria-label={t('card.modal.titleInputAria')}
                          value={titleDraft}
                          maxLength={255}
                          onChange={event => setTitleDraft(event.target.value)}
                          onBlur={() => void handleSaveTitle()}
                          onKeyDown={event => {
                            if (event.key === 'Enter') {
                              event.preventDefault()
                              void handleSaveTitle()
                            } else if (event.key === 'Escape') {
                              setTitleDraft(card.title)
                              setEditingTitle(false)
                            }
                          }}
                        />
                      ) : (
                        <h2
                          className={[
                            'tk-card-modal__title',
                            card.isDone ? 'tk-card-modal__title--done' : ''
                          ]
                            .filter(Boolean)
                            .join(' ')}
                          onClick={() => {
                            if (canWrite) {
                              setEditingTitle(true)
                            }
                          }}
                        >
                          {card.title}
                        </h2>
                      )}

                      <div className="tk-card-modal__subtitle-row">
                        {currentList && (
                          <span className="tk-card-modal__list-badge">
                            {t('card.modal.inList', { list: currentList.title })}
                          </span>
                        )}

                        {card.cardType === 'template' && (
                          <Badge tone="brand" size="sm">
                            {t('kanban.card.templateBadge')}
                          </Badge>
                        )}
                        {safeCardLinkHref && (
                          <a
                            href={safeCardLinkHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="tk-card-link-badge"
                          >
                            <FiExternalLink aria-hidden="true" />
                            <span>{getSafeLinkHost(safeCardLinkHref)}</span>
                          </a>
                        )}
                        {card.mirrors.length > 0 && (
                          <Badge tone="info" size="sm">
                            {t('card.modal.mirrorsCount', { count: card.mirrors.length })}
                          </Badge>
                        )}
                        {card.isSeparator && (
                          <Badge tone="neutral" size="sm">
                            {t('card.modal.separatorBadge')}
                          </Badge>
                        )}
                        {card.isArchived && (
                          <Badge tone="warning" size="sm">
                            {t('card.modal.archivedBadge')}
                          </Badge>
                        )}
                        {card.isWatched && (
                          <Badge tone="neutral" size="sm">
                            <FiEye aria-hidden="true" />
                            <span>{t('card.modal.watchingBadge')}</span>
                          </Badge>
                        )}
                        {card.isMuted && (
                          <Badge tone="warning" size="sm">
                            <FiBellOff aria-hidden="true" />
                            <span>{t('card.modal.mutedBadge')}</span>
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="tk-card-modal__header-actions">
                    <Dropdown
                      trigger={
                        <span className="tk-card-modal__more-trigger">
                          <FiMoreHorizontal aria-hidden="true" />
                        </span>
                      }
                      triggerAriaLabel={t('card.actions.menuAria')}
                      items={actionMenuItems}
                      align="right"
                    />

                    <button
                      type="button"
                      className="tk-modal__close"
                      aria-label={t('common.close')}
                      onClick={onClose}
                    >
                      <FiX aria-hidden="true" />
                    </button>
                  </div>
                </header>

                {concurrentPeers.length > 0 && (
                  <div className="tk-card-peers-banner" role="status">
                    <FiUsers aria-hidden="true" />
                    <span>
                      {t('realtime.cardEditingPeers', {
                        names: concurrentPeers.map(peer => peer.fullName).join(', ')
                      })}
                    </span>
                  </div>
                )}

                {conflict && (
                  <div className="tk-card-conflict-banner" role="alert">
                    <div className="tk-card-conflict-banner__text">
                      <FiAlertTriangle aria-hidden="true" />
                      <span>{conflict.message || t('card.conflict.message')}</span>
                    </div>
                    <div className="tk-card-conflict-banner__actions">
                      <Btn
                        variant="secondary"
                        size="sm"
                        leftIcon={<FiRefreshCw />}
                        onClick={handleReloadCard}
                      >
                        {t('card.conflict.reloadServer')}
                      </Btn>
                      <Btn
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          if (conflict.latestCard) {
                            dispatch(acknowledgeConflictVersion())
                          } else {
                            dispatch(clearCardConflict())
                          }
                        }}
                      >
                        {conflict.latestCard
                          ? t('card.conflict.keepLocalChanges')
                          : t('card.conflict.keepEditing')}
                      </Btn>
                    </div>
                  </div>
                )}

                {canWrite && (
                  <div
                    className="tk-card-add-bar"
                    role="toolbar"
                    aria-label={t('card.add.menuAria')}
                  >
                    <button
                      type="button"
                      className="tk-card-add-chip"
                      onClick={() =>
                        setActivePopover(prev => (prev === 'labels' ? null : 'labels'))
                      }
                    >
                      <FiTag aria-hidden="true" />
                      <span>{t('card.add.labels')}</span>
                    </button>
                    <button
                      type="button"
                      className="tk-card-add-chip"
                      onClick={() => setActivePopover(prev => (prev === 'dates' ? null : 'dates'))}
                    >
                      <FiCalendar aria-hidden="true" />
                      <span>{t('card.add.dates')}</span>
                    </button>
                    <button
                      type="button"
                      className="tk-card-add-chip"
                      onClick={() =>
                        setActivePopover(prev => (prev === 'checklist' ? null : 'checklist'))
                      }
                    >
                      <FiCheckSquare aria-hidden="true" />
                      <span>{t('card.add.checklist')}</span>
                    </button>
                    <button
                      type="button"
                      className="tk-card-add-chip"
                      onClick={() =>
                        setActivePopover(prev => (prev === 'members' ? null : 'members'))
                      }
                    >
                      <FiUsers aria-hidden="true" />
                      <span>{t('card.add.members')}</span>
                    </button>
                    <button
                      type="button"
                      className="tk-card-add-chip"
                      onClick={() => {
                        setActivePopover(null)
                        setAttachmentPickerSignal(prev => prev + 1)
                      }}
                    >
                      <FiPaperclip aria-hidden="true" />
                      <span>{t('card.add.attachments')}</span>
                    </button>
                    <button
                      type="button"
                      className="tk-card-add-chip"
                      onClick={() => {
                        if (!isPlanAtLeast(workspacePlanTier, 'standard')) {
                          onRequestUpgrade(t('card.customFields.title'), 'standard')
                          return
                        }
                        setActivePopover(null)
                      }}
                    >
                      <FiSliders aria-hidden="true" />
                      <span>{t('card.add.customFields')}</span>
                    </button>
                    <button
                      type="button"
                      className="tk-card-add-chip"
                      onClick={() =>
                        setActivePopover(prev => (prev === 'location' ? null : 'location'))
                      }
                    >
                      <FiMapPin aria-hidden="true" />
                      <span>{t('card.add.location')}</span>
                    </button>
                    <button
                      type="button"
                      className="tk-card-add-chip"
                      onClick={() => setActivePopover(prev => (prev === 'cover' ? null : 'cover'))}
                    >
                      <FiImage aria-hidden="true" />
                      <span>{t('card.add.cover')}</span>
                    </button>
                    <button
                      type="button"
                      className="tk-card-add-chip"
                      onClick={() =>
                        setActivePopover(prev => (prev === 'stickers' ? null : 'stickers'))
                      }
                    >
                      <FiSmile aria-hidden="true" />
                      <span>{t('card.add.stickers')}</span>
                    </button>
                  </div>
                )}

                <CardAddPopovers
                  card={card}
                  activeTab={activePopover}
                  boardLabels={boardLabels}
                  boardMembers={boardMembers}
                  stickers={stickers}
                  workspaceId={workspaceId}
                  workspacePlanTier={workspacePlanTier}
                  canWrite={canWrite}
                  onClose={() => setActivePopover(null)}
                  onRequestUpgrade={onRequestUpgrade}
                  onTriggerConfetti={triggerConfetti}
                  onRecordRepeatable={onRecordRepeatable}
                />

                <div className="tk-card-modal__body">
                  {(card.members.length > 0 ||
                    card.labels.length > 0 ||
                    card.dueDate ||
                    card.startDate ||
                    card.locationName ||
                    card.votesCount > 0) && (
                    <div className="tk-card-summary-strip">
                      {card.members.length > 0 && (
                        <div className="tk-card-summary-block">
                          <span className="tk-card-summary-block__label">
                            {t('card.add.members')}
                          </span>
                          <div className="tk-card-preview__members">
                            {card.members.map(member => (
                              <span
                                key={member.userId}
                                className="tk-card-preview__avatar"
                                title={member.fullName}
                              >
                                {getUserInitials(member.fullName)}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {card.labels.length > 0 && (
                        <div className="tk-card-summary-block">
                          <span className="tk-card-summary-block__label">
                            {t('card.add.labels')}
                          </span>
                          <div className="tk-card-preview__labels">
                            {card.labels.map(label => (
                              <span
                                key={label.id}
                                className={`tk-label-chip ${resolveLabelColorClass(label.colorKey)}`}
                              >
                                {label.name || t(`kanban.labelColor.${label.colorKey}`)}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {(card.startDate || card.dueDate) && (
                        <div className="tk-card-summary-block">
                          <span className="tk-card-summary-block__label">
                            {t('card.add.dates')}
                          </span>
                          <div className="tk-card-due-chip-row">
                            <span
                              className={[
                                'tk-card-due-chip',
                                dueStatus === 'overdue' ? 'tk-card-due-chip--overdue' : '',
                                dueStatus === 'soon' ? 'tk-card-due-chip--soon' : '',
                                dueStatus === 'completed' ? 'tk-card-due-chip--completed' : ''
                              ]
                                .filter(Boolean)
                                .join(' ')}
                            >
                              <FiCalendar aria-hidden="true" />
                              <span>
                                {card.startDate
                                  ? `${formatShortCardDate(card.startDate, language)} - `
                                  : ''}
                                {card.dueDate ? formatShortCardDate(card.dueDate, language) : ''}
                              </span>
                            </span>
                            {reminderLabelKey && (
                              <span className="tk-card-muted-text">{t(reminderLabelKey)}</span>
                            )}
                          </div>
                        </div>
                      )}

                      {card.locationName && (
                        <div className="tk-card-summary-block">
                          <span className="tk-card-summary-block__label">
                            {t('card.add.location')}
                          </span>
                          <span className="tk-card-location-chip">
                            <FiMapPin aria-hidden="true" />
                            <span>{card.locationName}</span>
                          </span>
                        </div>
                      )}

                      {card.votesCount > 0 && (
                        <div className="tk-card-summary-block">
                          <span className="tk-card-summary-block__label">
                            {t('card.summary.votes')}
                          </span>
                          <Badge tone={card.hasVoted ? 'brand' : 'neutral'} size="sm">
                            <FiThumbsUp aria-hidden="true" />
                            <span>{card.votesCount}</span>
                          </Badge>
                        </div>
                      )}
                    </div>
                  )}

                  {card.mirrors.length > 0 && canWrite && (
                    <div className="tk-card-mirrors-bar">
                      <span className="tk-card-muted-text">
                        {t('card.actions.mirrorArchiveNotice')}
                      </span>
                      <div className="tk-card-mirrors-bar__list">
                        {card.mirrors.map(mirror => {
                          const targetListName =
                            lists.find(l => l.id === mirror.targetListId)?.title ??
                            t('card.modal.externalList')
                          return (
                            <span key={mirror.id} className="tk-card-mirror-pill">
                              <span>{targetListName}</span>
                              <button
                                type="button"
                                className="tk-list__icon-btn"
                                aria-label={t('card.actions.removeMirror')}
                                onClick={() => void dispatch(deleteCardMirror(mirror.id))}
                              >
                                <FiTrash2 aria-hidden="true" />
                              </button>
                            </span>
                          )
                        })}
                      </div>
                    </div>
                  )}

                  <CardDescriptionEditor
                    cardId={card.id}
                    userId={currentUserId}
                    description={card.description}
                    canWrite={canWrite}
                    saving={saving}
                    version={card.version}
                    onSaveDescription={handleSaveDescription}
                  />

                  <CardCustomFieldsSection
                    cardId={card.id}
                    definitions={customFields}
                    values={card.customFieldValues}
                    customFieldsReadOnly={card.customFieldsReadOnly}
                    workspacePlanTier={workspacePlanTier}
                    canWrite={canWrite}
                    onRequestUpgrade={onRequestUpgrade}
                  />

                  <CardAttachmentsSection
                    cardId={card.id}
                    attachments={card.attachments}
                    workspacePlanTier={workspacePlanTier}
                    canWrite={canWrite}
                    openPickerSignal={attachmentPickerSignal}
                    onCoverChanged={() => undefined}
                  />

                  <CardChecklistsSection
                    cardId={card.id}
                    checklists={card.checklists}
                    boardMembers={boardMembers}
                    canWrite={canWrite}
                    autoFocusNewChecklist={creatingChecklistFocus}
                    onChecklistAdded={() => setCreatingChecklistFocus(false)}
                  />

                  {activityPanelOpen && (
                    <CardCommentsActivitySection
                      cardId={card.id}
                      boardId={boardId}
                      comments={card.comments}
                      activityItems={activityItems}
                      boardMembers={boardMembers}
                      currentUserId={currentUserId}
                      canComment={canComment}
                      canManageBoard={canManageBoard}
                      highlightedCommentId={highlightedCommentId}
                    />
                  )}
                </div>

                <footer className="tk-card-modal__footer">
                  <div className="tk-card-modal__automation-bar">
                    {!isPublicRoute && (
                      <Btn
                        variant="ghost"
                        size="sm"
                        leftIcon={<FiZap />}
                        onClick={() => onOpenAutomation(card.title)}
                      >
                        {t('card.footer.cardAutomation')}
                      </Btn>
                    )}
                    {!isPublicRoute &&
                      canWrite &&
                      cardButtonRules.map(rule => (
                        <Btn
                          key={rule.id}
                          variant="secondary"
                          size="sm"
                          leftIcon={<FiZap />}
                          loading={runningRuleId === rule.id}
                          disabled={Boolean(runningRuleId)}
                          className={`tk-auto-btn--${rule.triggerConfig.buttonColor ?? 'indigo'}`}
                          onClick={() => void handleRunCardButtonRule(rule.id)}
                        >
                          {rule.triggerConfig.buttonLabel?.trim() || rule.name}
                        </Btn>
                      ))}
                    {canWrite && (
                      <Btn
                        variant="ghost"
                        size="sm"
                        leftIcon={<FiCheckSquare />}
                        onClick={() => setCreatingChecklistFocus(true)}
                      >
                        {t('card.footer.quickChecklist')}
                      </Btn>
                    )}
                  </div>

                  <Btn
                    variant={activityPanelOpen ? 'secondary' : 'ghost'}
                    size="sm"
                    leftIcon={<FiMessageSquare />}
                    aria-expanded={activityPanelOpen}
                    onClick={() => setActivityPanelOpen(prev => !prev)}
                  >
                    {t('card.footer.commentsAndActivity', { count: card.comments.length })}
                  </Btn>
                </footer>

                {actionsModalMode && (
                  <CardActionsModal
                    open
                    mode={actionsModalMode}
                    card={card}
                    lists={lists}
                    workspaces={workspaces}
                    workspacePlanTier={workspacePlanTier}
                    onClose={() => setActionsModalMode(null)}
                    onRequestUpgrade={onRequestUpgrade}
                    onCardMoved={(targetBoardId, targetListId, activityId) => {
                      const prevListId = card.listId
                      const prevPosition = card.position
                      if (targetBoardId === card.boardId) {
                        dispatch(
                          applyCardSummaryPatch({
                            ...card,
                            listId: targetListId
                          })
                        )
                      } else {
                        onClose()
                      }
                      onRecordUndo({
                        id: `move-${card.id}-${Date.now()}`,
                        activityId,
                        type: 'move_card',
                        cardId: card.id,
                        previousListId: prevListId,
                        previousPosition: prevPosition,
                        targetListId,
                        label: t('kanban.undo.cardMoved')
                      })
                    }}
                    onCardCopied={newCardId => onNavigateToCard(newCardId)}
                  />
                )}

                <ConfirmDialog
                  open={deleteConfirmOpen}
                  title={t('card.delete.confirmTitle')}
                  description={t('card.delete.confirmDescription', { title: card.title })}
                  confirmLabel={t('common.delete')}
                  cancelLabel={t('common.cancel')}
                  closeLabel={t('common.close')}
                  tone="danger"
                  loading={deletingCard}
                  onConfirm={() => void handleDeletePermanent()}
                  onCancel={() => setDeleteConfirmOpen(false)}
                />
              </>
            ) : null}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
