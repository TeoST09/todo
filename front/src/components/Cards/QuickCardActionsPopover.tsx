import { useEffect, useRef, useState } from 'react'
import {
  FiArchive,
  FiArrowRight,
  FiCalendar,
  FiCheck,
  FiCopy,
  FiExternalLink,
  FiTag,
  FiUsers,
  FiX
} from 'react-icons/fi'
import { toast } from 'react-toastify'
import { Btn } from '@/components/General/Btn'
import { useAppDispatch, useTranslate } from '@/store/hooks'
import {
  copyCardDetail,
  toggleCardLabel,
  toggleCardMember,
  updateCardDetail
} from '@/store/slices/cardDetailSlice'
import { archiveKanbanCard, moveKanbanCard } from '@/store/slices/kanbanSlice'
import type { QuickCardActionsPopoverProps, QuickEditPopoverSection } from '@/types/cardDetail'
import { toDateInputValue, toIsoFromDateInput } from '@/utils/cardHelpers'
import { resolveLabelColorClass } from '@/utils/kanbanPalette'
import { getUserInitials } from '@/utils/mixins'

export const QuickCardActionsPopover = ({
  card,
  boardLabels,
  boardMembers,
  lists,
  canWrite,
  initialFocus = 'root',
  onClose,
  onOpenFullCard,
  onCardArchived,
  onCardMoved,
  onRecordRepeatable
}: QuickCardActionsPopoverProps) => {
  const dispatch = useAppDispatch()
  const { t } = useTranslate()

  const [titleDraft, setTitleDraft] = useState(card.title)
  const [savingTitle, setSavingTitle] = useState(false)
  const [section, setSection] = useState<QuickEditPopoverSection>(
    initialFocus === 'title' ? 'root' : initialFocus
  )
  const [targetListId, setTargetListId] = useState(card.listId)
  const [dueDateDraft, setDueDateDraft] = useState(toDateInputValue(card.dueDate))

  const titleInputRef = useRef<HTMLTextAreaElement | null>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    setTitleDraft(card.title)
    setTargetListId(card.listId)
    setDueDateDraft(toDateInputValue(card.dueDate))
  }, [card.dueDate, card.id, card.listId, card.title])

  useEffect(() => {
    if (section === 'root') {
      titleInputRef.current?.focus()
      titleInputRef.current?.select()
    }
  }, [section])

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onCloseRef.current()
      }
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [])

  const handleSaveTitle = async () => {
    const trimmed = titleDraft.trim()
    if (!trimmed) {
      return
    }
    setSavingTitle(true)
    const result = await dispatch(
      updateCardDetail({
        cardId: card.id,
        title: trimmed,
        expectedVersion: card.version
      })
    )
    setSavingTitle(false)
    if (updateCardDetail.fulfilled.match(result)) {
      toast.success(t('card.quickEdit.saved'))
      onClose()
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleMove = async () => {
    if (!targetListId || targetListId === card.listId) {
      onClose()
      return
    }
    const targetList = lists.find(item => item.id === targetListId)
    const nextPos = (targetList?.cards[targetList.cards.length - 1]?.position ?? 0) + 1000
    const result = await dispatch(
      moveKanbanCard({
        cardId: card.id,
        sourceListId: card.listId,
        targetListId,
        targetIndex: targetList?.cards.length ?? 0,
        position: nextPos
      })
    )
    if (moveKanbanCard.fulfilled.match(result)) {
      onCardMoved(card, targetListId, result.payload.activityId)
      onRecordRepeatable({
        type: 'move_card',
        targetListId,
        description: t('card.repeat.moveCard', { list: targetList?.title ?? '' })
      })
      onClose()
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleCopyQuick = async () => {
    const result = await dispatch(
      copyCardDetail({
        cardId: card.id,
        targetListId: card.listId,
        newTitle: `${card.title} (${t('card.quickEdit.copySuffix')})`,
        copyChecklists: true,
        copyLabels: true,
        copyMembers: true
      })
    )
    if (copyCardDetail.fulfilled.match(result)) {
      toast.success(t('card.actions.copySuccess'))
      onClose()
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleSaveDueDate = async () => {
    const result = await dispatch(
      updateCardDetail({
        cardId: card.id,
        dueDate: toIsoFromDateInput(dueDateDraft),
        expectedVersion: card.version
      })
    )
    if (updateCardDetail.fulfilled.match(result)) {
      toast.success(t('card.dates.saved'))
      onClose()
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleArchive = async () => {
    const result = await dispatch(archiveKanbanCard(card.id))
    if (archiveKanbanCard.fulfilled.match(result)) {
      onCardArchived(card, result.payload.activityId)
      onClose()
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const assignedMemberIds = new Set(card.members.map(member => member.userId))

  return (
    <div
      className="tk-quick-edit-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t('card.quickEdit.title')}
      onClick={event => {
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
    >
      <div className="tk-quick-edit-panel">
        <div className="tk-quick-edit-panel__header">
          <span className="tk-quick-edit-panel__title">{t('card.quickEdit.title')}</span>
          <button
            type="button"
            className="tk-list__icon-btn"
            aria-label={t('common.close')}
            onClick={onClose}
          >
            <FiX aria-hidden="true" />
          </button>
        </div>

        <div className="tk-quick-edit-panel__editor">
          <textarea
            ref={titleInputRef}
            className="tk-quick-edit-panel__textarea"
            aria-label={t('card.quickEdit.titleInputAria')}
            value={titleDraft}
            rows={3}
            maxLength={255}
            disabled={!canWrite}
            onChange={event => setTitleDraft(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                void handleSaveTitle()
              }
            }}
          />
          {canWrite && (
            <Btn
              variant="primary"
              size="sm"
              loading={savingTitle}
              onClick={() => void handleSaveTitle()}
            >
              {t('common.save')}
            </Btn>
          )}
        </div>

        <div className="tk-quick-edit-panel__actions">
          <button
            type="button"
            className="tk-quick-edit-action"
            onClick={() => {
              onClose()
              onOpenFullCard(card)
            }}
          >
            <FiExternalLink aria-hidden="true" />
            <span>{t('card.quickEdit.openFull')}</span>
          </button>

          {canWrite && (
            <>
              <button
                type="button"
                className="tk-quick-edit-action"
                onClick={() => setSection(prev => (prev === 'labels' ? 'root' : 'labels'))}
              >
                <FiTag aria-hidden="true" />
                <span>{t('card.add.labels')}</span>
              </button>

              <button
                type="button"
                className="tk-quick-edit-action"
                onClick={() => setSection(prev => (prev === 'members' ? 'root' : 'members'))}
              >
                <FiUsers aria-hidden="true" />
                <span>{t('card.add.members')}</span>
              </button>

              <button
                type="button"
                className="tk-quick-edit-action"
                onClick={() => setSection(prev => (prev === 'dates' ? 'root' : 'dates'))}
              >
                <FiCalendar aria-hidden="true" />
                <span>{t('card.add.dates')}</span>
              </button>

              <button
                type="button"
                className="tk-quick-edit-action"
                onClick={() => setSection(prev => (prev === 'move' ? 'root' : 'move'))}
              >
                <FiArrowRight aria-hidden="true" />
                <span>{t('card.actions.move')}</span>
              </button>

              <button
                type="button"
                className="tk-quick-edit-action"
                onClick={() => void handleCopyQuick()}
              >
                <FiCopy aria-hidden="true" />
                <span>{t('card.actions.copy')}</span>
              </button>

              <button
                type="button"
                className="tk-quick-edit-action tk-quick-edit-action--danger"
                onClick={() => void handleArchive()}
              >
                <FiArchive aria-hidden="true" />
                <span>{t('card.actions.archive')}</span>
              </button>
            </>
          )}
        </div>

        {section === 'labels' && canWrite && (
          <div className="tk-quick-edit-subpanel">
            {boardLabels.map(label => {
              const isAssigned = card.labelIds.includes(label.id)
              const displayName = label.name || t(`kanban.labelColor.${label.colorKey}`)
              return (
                <button
                  key={label.id}
                  type="button"
                  className="tk-card-popover__option"
                  onClick={async () => {
                    const result = await dispatch(
                      toggleCardLabel({
                        cardId: card.id,
                        labelId: label.id,
                        assigned: isAssigned,
                        label
                      })
                    )
                    if (toggleCardLabel.fulfilled.match(result) && !isAssigned) {
                      onRecordRepeatable({
                        type: 'assign_label',
                        labelId: label.id,
                        description: t('card.repeat.assignLabel', { name: displayName })
                      })
                    }
                  }}
                >
                  <span className={`tk-label-chip ${resolveLabelColorClass(label.colorKey)}`}>
                    {displayName}
                  </span>
                  {isAssigned && <FiCheck aria-hidden="true" />}
                </button>
              )
            })}
          </div>
        )}

        {section === 'members' && canWrite && (
          <div className="tk-quick-edit-subpanel">
            {boardMembers.map(member => {
              const isAssigned = assignedMemberIds.has(member.userId)
              return (
                <button
                  key={member.userId}
                  type="button"
                  className="tk-card-popover__option"
                  onClick={async () => {
                    const result = await dispatch(
                      toggleCardMember({
                        cardId: card.id,
                        memberUserId: member.userId,
                        assigned: isAssigned
                      })
                    )
                    if (toggleCardMember.fulfilled.match(result) && !isAssigned) {
                      onRecordRepeatable({
                        type: 'assign_member',
                        memberUserId: member.userId,
                        description: t('card.repeat.assignMember', { name: member.fullName })
                      })
                    }
                  }}
                >
                  <span className="tk-card-popover__member">
                    <span className="tk-card-preview__avatar">
                      {getUserInitials(member.fullName)}
                    </span>
                    <span>{member.fullName}</span>
                  </span>
                  {isAssigned && <FiCheck aria-hidden="true" />}
                </button>
              )
            })}
          </div>
        )}

        {section === 'dates' && canWrite && (
          <div className="tk-quick-edit-subpanel tk-card-popover__form">
            <input
              type="date"
              className="tk-card-field-input"
              aria-label={t('card.dates.dueDate')}
              value={dueDateDraft}
              onChange={event => setDueDateDraft(event.target.value)}
            />
            <Btn variant="primary" size="sm" onClick={() => void handleSaveDueDate()}>
              {t('common.save')}
            </Btn>
          </div>
        )}

        {section === 'move' && canWrite && (
          <div className="tk-quick-edit-subpanel tk-card-popover__form">
            <select
              className="tk-card-field-select"
              aria-label={t('card.actions.targetList')}
              value={targetListId}
              onChange={event => setTargetListId(event.target.value)}
            >
              {lists.map(list => (
                <option key={list.id} value={list.id}>
                  {list.title}
                </option>
              ))}
            </select>
            <Btn variant="primary" size="sm" onClick={() => void handleMove()}>
              {t('card.actions.moveSubmit')}
            </Btn>
          </div>
        )}
      </div>
    </div>
  )
}
