import { useEffect, useRef, useState } from 'react'
import {
  FiArrowDown,
  FiArrowUp,
  FiCalendar,
  FiCheckSquare,
  FiPlus,
  FiTrash2,
  FiUser
} from 'react-icons/fi'
import { toast } from 'react-toastify'
import { Btn } from '@/components/General/Btn'
import { useAppDispatch, useTranslate } from '@/store/hooks'
import {
  createCardChecklist,
  createCardChecklistItem,
  deleteCardChecklist,
  deleteCardChecklistItem,
  reorderCardChecklistItems,
  updateCardChecklist,
  updateCardChecklistItem
} from '@/store/slices/cardDetailSlice'
import type {
  CardChecklistsSectionProps,
  ChecklistItemMetaPatch,
  ChecklistItemRecord
} from '@/types/cardDetail'
import { formatShortCardDate, toDateInputValue, toIsoFromDateInput } from '@/utils/cardHelpers'

export const CardChecklistsSection = ({
  cardId,
  checklists,
  boardMembers,
  canWrite,
  autoFocusNewChecklist = false,
  onChecklistAdded
}: CardChecklistsSectionProps) => {
  const dispatch = useAppDispatch()
  const { language, t } = useTranslate()

  const [newChecklistTitle, setNewChecklistTitle] = useState('')
  const [creatingChecklist, setCreatingChecklist] = useState(false)
  const [editingChecklistId, setEditingChecklistId] = useState<string | null>(null)
  const [checklistTitleDraft, setChecklistTitleDraft] = useState('')
  const [newItemByChecklist, setNewItemByChecklist] = useState<Record<string, string>>({})
  const [newItemAssigneeByChecklist, setNewItemAssigneeByChecklist] = useState<
    Record<string, string>
  >({})
  const [newItemDueByChecklist, setNewItemDueByChecklist] = useState<Record<string, string>>({})
  const [editingItemId, setEditingItemId] = useState<string | null>(null)
  const [editingItemTitle, setEditingItemTitle] = useState('')

  const newChecklistInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (autoFocusNewChecklist) {
      newChecklistInputRef.current?.focus()
    }
  }, [autoFocusNewChecklist])

  const handleCreateChecklist = async () => {
    const trimmed = newChecklistTitle.trim()
    if (!trimmed) {
      return
    }
    setCreatingChecklist(true)
    const result = await dispatch(createCardChecklist({ cardId, title: trimmed }))
    setCreatingChecklist(false)
    if (createCardChecklist.fulfilled.match(result)) {
      setNewChecklistTitle('')
      onChecklistAdded?.()
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleRenameChecklist = async (checklistId: string) => {
    const trimmed = checklistTitleDraft.trim()
    setEditingChecklistId(null)
    if (!trimmed) {
      return
    }
    const result = await dispatch(updateCardChecklist({ checklistId, title: trimmed }))
    if (updateCardChecklist.rejected.match(result)) {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleDeleteChecklist = async (checklistId: string) => {
    const result = await dispatch(deleteCardChecklist(checklistId))
    if (deleteCardChecklist.rejected.match(result)) {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleAddItem = async (checklistId: string) => {
    const rawTitle = (newItemByChecklist[checklistId] ?? '').trim()
    if (!rawTitle) {
      return
    }
    const assigneeId = newItemAssigneeByChecklist[checklistId] || null
    const dueDate = toIsoFromDateInput(newItemDueByChecklist[checklistId] ?? '')
    const result = await dispatch(
      createCardChecklistItem({
        checklistId,
        title: rawTitle,
        assigneeId,
        dueDate
      })
    )
    if (createCardChecklistItem.fulfilled.match(result)) {
      setNewItemByChecklist(prev => ({ ...prev, [checklistId]: '' }))
      setNewItemAssigneeByChecklist(prev => ({ ...prev, [checklistId]: '' }))
      setNewItemDueByChecklist(prev => ({ ...prev, [checklistId]: '' }))
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleToggleItem = async (checklistId: string, item: ChecklistItemRecord) => {
    const result = await dispatch(
      updateCardChecklistItem({
        checklistId,
        itemId: item.id,
        isCompleted: !item.isCompleted
      })
    )
    if (updateCardChecklistItem.rejected.match(result)) {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleSaveItemTitle = async (checklistId: string, item: ChecklistItemRecord) => {
    const trimmed = editingItemTitle.trim()
    setEditingItemId(null)
    if (!trimmed || trimmed === item.title) {
      return
    }
    const result = await dispatch(
      updateCardChecklistItem({
        checklistId,
        itemId: item.id,
        title: trimmed
      })
    )
    if (updateCardChecklistItem.rejected.match(result)) {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleUpdateItemMeta = async (
    checklistId: string,
    itemId: string,
    patch: ChecklistItemMetaPatch
  ) => {
    const result = await dispatch(
      updateCardChecklistItem({
        checklistId,
        itemId,
        ...patch
      })
    )
    if (updateCardChecklistItem.rejected.match(result)) {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleMoveItem = async (
    checklistId: string,
    items: ChecklistItemRecord[],
    index: number,
    delta: -1 | 1
  ) => {
    const targetIndex = index + delta
    if (targetIndex < 0 || targetIndex >= items.length) {
      return
    }
    const reordered = [...items]
    const [moved] = reordered.splice(index, 1)
    reordered.splice(targetIndex, 0, moved)
    const result = await dispatch(
      reorderCardChecklistItems({
        checklistId,
        itemIds: reordered.map(entry => entry.id)
      })
    )
    if (reorderCardChecklistItems.rejected.match(result)) {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleDeleteItem = async (checklistId: string, itemId: string) => {
    const result = await dispatch(deleteCardChecklistItem({ checklistId, itemId }))
    if (deleteCardChecklistItem.rejected.match(result)) {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  if (checklists.length === 0 && !autoFocusNewChecklist) {
    return null
  }

  return (
    <section className="tk-card-section" aria-label={t('card.checklists.sectionTitle')}>
      {checklists.map(checklist => {
        const total = checklist.items.length
        const completed = checklist.items.filter(item => item.isCompleted).length
        const percent = total === 0 ? 0 : Math.round((completed / total) * 100)

        return (
          <div key={checklist.id} className="tk-checklist">
            <div className="tk-checklist__header">
              <div className="tk-checklist__title-wrap">
                <FiCheckSquare aria-hidden="true" />
                {editingChecklistId === checklist.id && canWrite ? (
                  <input
                    type="text"
                    className="tk-card-inline-input"
                    value={checklistTitleDraft}
                    maxLength={180}
                    autoFocus
                    onChange={event => setChecklistTitleDraft(event.target.value)}
                    onBlur={() => void handleRenameChecklist(checklist.id)}
                    onKeyDown={event => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        void handleRenameChecklist(checklist.id)
                      } else if (event.key === 'Escape') {
                        setEditingChecklistId(null)
                      }
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    className="tk-checklist__title-btn"
                    disabled={!canWrite}
                    onClick={() => {
                      if (canWrite) {
                        setEditingChecklistId(checklist.id)
                        setChecklistTitleDraft(checklist.title)
                      }
                    }}
                  >
                    {checklist.title}
                  </button>
                )}
              </div>

              {canWrite && (
                <Btn
                  variant="ghost"
                  size="sm"
                  onClick={() => void handleDeleteChecklist(checklist.id)}
                >
                  {t('common.delete')}
                </Btn>
              )}
            </div>

            <div className="tk-checklist__progress-row">
              <span className="tk-checklist__percent">{percent}%</span>
              <progress
                className="tk-checklist__progress"
                value={percent}
                max={100}
                aria-label={t('card.checklists.progressAria', {
                  title: checklist.title,
                  percent
                })}
              />
            </div>

            <ul className="tk-checklist__items">
              {checklist.items.map((item, idx) => (
                <li
                  key={item.id}
                  className={[
                    'tk-checklist__item',
                    item.isCompleted ? 'tk-checklist__item--completed' : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <input
                    type="checkbox"
                    className="tk-checklist__checkbox"
                    checked={item.isCompleted}
                    disabled={!canWrite}
                    aria-label={item.title}
                    onChange={() => void handleToggleItem(checklist.id, item)}
                  />

                  <div className="tk-checklist__item-body">
                    {editingItemId === item.id && canWrite ? (
                      <input
                        type="text"
                        className="tk-card-inline-input"
                        value={editingItemTitle}
                        maxLength={255}
                        autoFocus
                        onChange={event => setEditingItemTitle(event.target.value)}
                        onBlur={() => void handleSaveItemTitle(checklist.id, item)}
                        onKeyDown={event => {
                          if (event.key === 'Enter') {
                            event.preventDefault()
                            void handleSaveItemTitle(checklist.id, item)
                          } else if (event.key === 'Escape') {
                            setEditingItemId(null)
                          }
                        }}
                      />
                    ) : (
                      <button
                        type="button"
                        className="tk-checklist__item-title"
                        disabled={!canWrite}
                        onClick={() => {
                          if (canWrite) {
                            setEditingItemId(item.id)
                            setEditingItemTitle(item.title)
                          }
                        }}
                      >
                        {item.title}
                      </button>
                    )}

                    <div className="tk-checklist__item-meta">
                      {canWrite ? (
                        <>
                          <label className="tk-checklist__meta-control">
                            <FiUser aria-hidden="true" />
                            <select
                              aria-label={t('card.checklists.assigneeAria', { item: item.title })}
                              className="tk-checklist__meta-select"
                              value={item.assigneeId ?? ''}
                              onChange={event =>
                                void handleUpdateItemMeta(checklist.id, item.id, {
                                  assigneeId: event.target.value || null
                                })
                              }
                            >
                              <option value="">{t('card.checklists.unassigned')}</option>
                              {boardMembers.map(member => (
                                <option key={member.userId} value={member.userId}>
                                  {member.fullName}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label className="tk-checklist__meta-control">
                            <FiCalendar aria-hidden="true" />
                            <input
                              type="date"
                              aria-label={t('card.checklists.dueDateAria', { item: item.title })}
                              className="tk-checklist__meta-date"
                              value={toDateInputValue(item.dueDate)}
                              onChange={event =>
                                void handleUpdateItemMeta(checklist.id, item.id, {
                                  dueDate: toIsoFromDateInput(event.target.value)
                                })
                              }
                            />
                          </label>
                        </>
                      ) : (
                        <>
                          {item.assigneeFullName && (
                            <span className="tk-checklist__meta-badge">
                              <FiUser aria-hidden="true" />
                              <span>{item.assigneeFullName}</span>
                            </span>
                          )}
                          {item.dueDate && (
                            <span className="tk-checklist__meta-badge">
                              <FiCalendar aria-hidden="true" />
                              <span>{formatShortCardDate(item.dueDate, language)}</span>
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {canWrite && (
                    <div className="tk-checklist__item-actions">
                      <button
                        type="button"
                        className="tk-list__icon-btn"
                        aria-label={t('card.checklists.moveUp')}
                        disabled={idx === 0}
                        onClick={() => void handleMoveItem(checklist.id, checklist.items, idx, -1)}
                      >
                        <FiArrowUp aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="tk-list__icon-btn"
                        aria-label={t('card.checklists.moveDown')}
                        disabled={idx === checklist.items.length - 1}
                        onClick={() => void handleMoveItem(checklist.id, checklist.items, idx, 1)}
                      >
                        <FiArrowDown aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="tk-list__icon-btn"
                        aria-label={t('common.delete')}
                        onClick={() => void handleDeleteItem(checklist.id, item.id)}
                      >
                        <FiTrash2 aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>

            {canWrite && (
              <div className="tk-checklist__add-item">
                <input
                  type="text"
                  className="tk-card-field-input"
                  placeholder={t('card.checklists.newItemPlaceholder')}
                  value={newItemByChecklist[checklist.id] ?? ''}
                  maxLength={255}
                  onChange={event =>
                    setNewItemByChecklist(prev => ({
                      ...prev,
                      [checklist.id]: event.target.value
                    }))
                  }
                  onKeyDown={event => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      void handleAddItem(checklist.id)
                    }
                  }}
                />
                <div className="tk-checklist__add-item-meta">
                  <select
                    aria-label={t('card.checklists.newItemAssignee')}
                    className="tk-card-field-select"
                    value={newItemAssigneeByChecklist[checklist.id] ?? ''}
                    onChange={event =>
                      setNewItemAssigneeByChecklist(prev => ({
                        ...prev,
                        [checklist.id]: event.target.value
                      }))
                    }
                  >
                    <option value="">{t('card.checklists.unassigned')}</option>
                    {boardMembers.map(member => (
                      <option key={member.userId} value={member.userId}>
                        {member.fullName}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    aria-label={t('card.checklists.newItemDueDate')}
                    className="tk-card-field-input"
                    value={newItemDueByChecklist[checklist.id] ?? ''}
                    onChange={event =>
                      setNewItemDueByChecklist(prev => ({
                        ...prev,
                        [checklist.id]: event.target.value
                      }))
                    }
                  />
                  <Btn
                    variant="secondary"
                    size="sm"
                    leftIcon={<FiPlus />}
                    onClick={() => void handleAddItem(checklist.id)}
                  >
                    {t('card.checklists.addItem')}
                  </Btn>
                </div>
              </div>
            )}
          </div>
        )
      })}

      {canWrite && autoFocusNewChecklist && (
        <div className="tk-checklist__create-box">
          <input
            ref={newChecklistInputRef}
            type="text"
            className="tk-card-field-input"
            placeholder={t('card.checklists.newChecklistPlaceholder')}
            value={newChecklistTitle}
            maxLength={180}
            onChange={event => setNewChecklistTitle(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void handleCreateChecklist()
              }
            }}
          />
          <Btn
            variant="primary"
            size="sm"
            loading={creatingChecklist}
            onClick={() => void handleCreateChecklist()}
          >
            {t('card.checklists.createSubmit')}
          </Btn>
        </div>
      )}
    </section>
  )
}
