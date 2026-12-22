import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import {
  type KeyboardEvent as ReactKeyboardEvent,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import {
  FiAlertTriangle,
  FiBookmark,
  FiCopy,
  FiEye,
  FiLink2,
  FiMaximize2,
  FiMinimize2,
  FiMove,
  FiPlus,
  FiX
} from 'react-icons/fi'
import { toast } from 'react-toastify'
import { Btn } from '@/components/General/Btn'
import { KanbanCardPreview } from '@/components/Kanban/KanbanCardPreview'
import { ListActionsMenu } from '@/components/Kanban/ListActionsMenu'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import {
  createKanbanCard,
  createKanbanCardFromTemplate,
  updateKanbanList
} from '@/store/slices/kanbanSlice'
import type { DragItemData, KanbanListColumnProps, ListTemplatePickerProps } from '@/types/kanban'
import { extractHttpUrlFromText, resolveListColorClass } from '@/utils/kanbanPalette'

const initialVisibleCardsLimit = 50

const ListTemplatePicker = ({ disabled, onSelectTemplate }: ListTemplatePickerProps) => {
  const { t } = useTranslate()
  const boardLists = useAppSelector(state => state.kanban.lists)
  const templateCards = useMemo(
    () => boardLists.flatMap(item => item.cards.filter(card => card.cardType === 'template')),
    [boardLists]
  )

  return (
    <div className="tk-list__template-picker">
      {templateCards.length === 0 ? (
        <span className="tk-board-drawer__meta-text">{t('kanban.list.noCardTemplates')}</span>
      ) : (
        templateCards.map(templateCard => (
          <button
            key={templateCard.id}
            type="button"
            className="tk-list__template-option"
            disabled={disabled}
            onClick={() => onSelectTemplate(templateCard.id, templateCard.title)}
          >
            {templateCard.title}
          </button>
        ))
      )}
    </div>
  )
}

const KanbanListColumnInner = ({
  list,
  visibleCards,
  labelsById,
  customFields,
  workspaces,
  workspacePlanTier,
  previousPlanTier,
  showCardCovers,
  isCollapsed,
  isPinned,
  canWrite,
  hasActiveFilter = false,
  isOverlay = false,
  onToggleCollapse,
  onTogglePin,
  onOpenAutomation,
  onRequestUpgrade,
  onArchivedWithUndo,
  onSelectCard,
  focusedCardId = null,
  reduceMotion = false,
  openAddCardSignal = 0,
  onFocusCard,
  onQuickEditCard,
  onToggleCardDone
}: KanbanListColumnProps) => {
  const dispatch = useAppDispatch()
  const { t } = useTranslate()

  const [editingTitle, setEditingTitle] = useState(false)
  const [draftTitle, setDraftTitle] = useState(list.title)
  const [addingCard, setAddingCard] = useState(false)
  const [cardTitle, setCardTitle] = useState('')
  const [creatingCard, setCreatingCard] = useState(false)
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false)
  const [showAllCards, setShowAllCards] = useState(false)

  const titleInputRef = useRef<HTMLInputElement | null>(null)
  const cardInputRef = useRef<HTMLTextAreaElement | null>(null)

  const dragData: DragItemData = useMemo(
    () => ({
      type: 'list',
      listId: list.id
    }),
    [list.id]
  )

  const { attributes, listeners, setNodeRef, isDragging, isOver } = useSortable({
    id: list.id,
    data: dragData,
    disabled: !canWrite || isOverlay
  })

  useEffect(() => {
    setDraftTitle(list.title)
  }, [list.title])

  useEffect(() => {
    setShowAllCards(false)
  }, [list.id])

  useEffect(() => {
    if (editingTitle) {
      titleInputRef.current?.focus()
      titleInputRef.current?.select()
    }
  }, [editingTitle])

  useEffect(() => {
    if (addingCard) {
      cardInputRef.current?.focus()
    }
  }, [addingCard])

  useEffect(() => {
    if (openAddCardSignal > 0 && canWrite && !isCollapsed && !isOverlay) {
      setAddingCard(true)
    }
  }, [canWrite, isCollapsed, isOverlay, openAddCardSignal])

  const shouldWindowCards =
    !hasActiveFilter &&
    !showAllCards &&
    !isOverlay &&
    visibleCards.length > initialVisibleCardsLimit
  const renderedCards = useMemo(
    () => (shouldWindowCards ? visibleCards.slice(0, initialVisibleCardsLimit) : visibleCards),
    [shouldWindowCards, visibleCards]
  )
  const hiddenCardsCount = shouldWindowCards ? visibleCards.length - renderedCards.length : 0
  const cardIds = useMemo(() => renderedCards.map(card => card.id), [renderedCards])
  const colorClass = resolveListColorClass(list.colorKey)
  const totalActiveCards = list.cards.length
  const wipExceeded = list.wipLimit !== null && totalActiveCards > list.wipLimit
  const detectedLinkUrl = extractHttpUrlFromText(cardTitle)

  const commitTitle = async () => {
    const trimmed = draftTitle.trim()
    setEditingTitle(false)
    if (!trimmed || trimmed === list.title) {
      setDraftTitle(list.title)
      return
    }
    const result = await dispatch(updateKanbanList({ listId: list.id, title: trimmed }))
    if (updateKanbanList.rejected.match(result)) {
      setDraftTitle(list.title)
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleTitleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      void commitTitle()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      setDraftTitle(list.title)
      setEditingTitle(false)
    }
  }

  const handleCreateCard = async () => {
    const trimmed = cardTitle.trim()
    if (!trimmed) {
      return
    }
    setCreatingCard(true)
    const result = await dispatch(
      createKanbanCard({
        listId: list.id,
        title: trimmed,
        cardType: detectedLinkUrl ? 'link' : 'standard',
        linkUrl: detectedLinkUrl
      })
    )
    setCreatingCard(false)
    if (createKanbanCard.fulfilled.match(result)) {
      setCardTitle('')
      cardInputRef.current?.focus()
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleOpenAddCard = useCallback(() => {
    setAddingCard(true)
  }, [])

  const handleTogglePinList = useCallback(() => {
    onTogglePin(list.id)
  }, [list.id, onTogglePin])

  const handleCreateFromTemplate = useCallback(
    async (templateCardId: string, templateTitle: string) => {
      setCreatingCard(true)
      const result = await dispatch(
        createKanbanCardFromTemplate({
          templateCardId,
          targetListId: list.id,
          newTitle: templateTitle
        })
      )
      setCreatingCard(false)
      if (createKanbanCardFromTemplate.fulfilled.match(result)) {
        setTemplatePickerOpen(false)
      } else {
        toast.error(result.payload?.message ?? t('errors.generic'))
      }
    },
    [dispatch, list.id, t]
  )

  const columnClassName = [
    'tk-list',
    colorClass,
    isPinned ? 'tk-list--pinned' : '',
    isCollapsed ? 'tk-list--collapsed' : '',
    wipExceeded ? 'tk-list--wip-exceeded' : '',
    isDragging ? 'tk-list--dragging' : '',
    isOver ? 'tk-list--over' : '',
    isOverlay ? 'tk-drag-overlay-list' : ''
  ]
    .filter(Boolean)
    .join(' ')

  if (isCollapsed && !isOverlay) {
    return (
      <section ref={setNodeRef} className={columnClassName} aria-label={list.title}>
        <button
          type="button"
          className="tk-list__collapsed-body"
          aria-label={t('kanban.list.expandAria', { title: list.title })}
          onClick={() => onToggleCollapse(list.id)}
        >
          <FiMaximize2 aria-hidden="true" />
          <span
            className={['tk-list__count', wipExceeded ? 'tk-list__count--exceeded' : '']
              .filter(Boolean)
              .join(' ')}
          >
            {list.wipLimit !== null ? `${totalActiveCards}/${list.wipLimit}` : totalActiveCards}
          </span>
          <span className="tk-list__collapsed-title">{list.title}</span>
        </button>
      </section>
    )
  }

  return (
    <section
      ref={isOverlay ? undefined : setNodeRef}
      className={columnClassName}
      aria-label={list.title}
    >
      <div className="tk-list__header">
        {canWrite && !isOverlay && (
          <button
            type="button"
            className="tk-list__drag-handle"
            aria-label={t('kanban.list.dragAria', { title: list.title })}
            {...attributes}
            {...listeners}
          >
            <FiMove aria-hidden="true" />
          </button>
        )}

        <div className="tk-list__title-wrap">
          {editingTitle && canWrite ? (
            <input
              ref={titleInputRef}
              type="text"
              className="tk-list__title-input"
              aria-label={t('kanban.list.renameAria')}
              value={draftTitle}
              maxLength={180}
              onChange={event => setDraftTitle(event.target.value)}
              onBlur={() => void commitTitle()}
              onKeyDown={handleTitleKeyDown}
            />
          ) : (
            <button
              type="button"
              className="tk-list__title-btn"
              disabled={!canWrite || isOverlay}
              onClick={() => {
                if (canWrite && !isOverlay) {
                  setEditingTitle(true)
                }
              }}
            >
              {list.title}
            </button>
          )}
        </div>

        <div className="tk-list__meta">
          {list.isWatching && (
            <span title={t('kanban.list.watching')} aria-label={t('kanban.list.watching')}>
              <FiEye aria-hidden="true" />
            </span>
          )}

          <span
            className={['tk-list__count', wipExceeded ? 'tk-list__count--exceeded' : '']
              .filter(Boolean)
              .join(' ')}
          >
            {list.wipLimit !== null ? `${totalActiveCards}/${list.wipLimit}` : totalActiveCards}
          </span>

          {!isOverlay && (
            <>
              <button
                type="button"
                className={['tk-list__icon-btn', isPinned ? 'tk-list__icon-btn--pinned' : '']
                  .filter(Boolean)
                  .join(' ')}
                aria-pressed={isPinned}
                aria-label={
                  isPinned
                    ? t('kanban.list.unpinAria', { title: list.title })
                    : t('kanban.list.pinAria', { title: list.title })
                }
                onClick={() => onTogglePin(list.id)}
              >
                <FiBookmark aria-hidden="true" />
              </button>

              <button
                type="button"
                className="tk-list__icon-btn"
                aria-label={t('kanban.list.collapseAria', { title: list.title })}
                onClick={() => onToggleCollapse(list.id)}
              >
                <FiMinimize2 aria-hidden="true" />
              </button>

              <ListActionsMenu
                list={list}
                workspaces={workspaces}
                customFields={customFields}
                workspacePlanTier={workspacePlanTier}
                previousPlanTier={previousPlanTier}
                isPinned={isPinned}
                canWrite={canWrite}
                onAddCard={handleOpenAddCard}
                onTogglePin={handleTogglePinList}
                onOpenAutomation={onOpenAutomation}
                onRequestUpgrade={onRequestUpgrade}
                onArchivedWithUndo={onArchivedWithUndo}
              />
            </>
          )}
        </div>
      </div>

      {wipExceeded && list.wipLimit !== null && (
        <div className="tk-list__wip-alert" role="status">
          <FiAlertTriangle aria-hidden="true" />
          <span>
            {t('kanban.list.wipExceeded', {
              current: totalActiveCards,
              limit: list.wipLimit
            })}
          </span>
        </div>
      )}

      <SortableContext items={cardIds} strategy={verticalListSortingStrategy}>
        <div className="tk-list__cards">
          {renderedCards.map(card => (
            <KanbanCardPreview
              key={card.id}
              card={card}
              labelsById={labelsById}
              customFields={customFields}
              showCardCovers={showCardCovers}
              canWrite={canWrite}
              isFocused={focusedCardId === card.id}
              reduceMotion={reduceMotion}
              onSelectCard={onSelectCard}
              onFocusCard={onFocusCard}
              onQuickEditCard={onQuickEditCard}
              onToggleCardDone={onToggleCardDone}
            />
          ))}
          {hiddenCardsCount > 0 && (
            <button
              type="button"
              className="tk-list__show-more-btn"
              onClick={() => setShowAllCards(true)}
            >
              {t('kanban.list.showAllCards', { count: hiddenCardsCount })}
            </button>
          )}
        </div>
      </SortableContext>

      {canWrite && !isOverlay && (
        <div className="tk-list__footer">
          {addingCard ? (
            <div className="tk-list__composer">
              <textarea
                ref={cardInputRef}
                className="tk-list__composer-textarea"
                placeholder={t('kanban.list.cardTitlePlaceholder')}
                value={cardTitle}
                maxLength={255}
                onChange={event => setCardTitle(event.target.value)}
                onKeyDown={event => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault()
                    void handleCreateCard()
                  } else if (event.key === 'Escape') {
                    setAddingCard(false)
                    setCardTitle('')
                  }
                }}
              />

              {detectedLinkUrl && (
                <span className="tk-list__composer-hint">
                  <FiLink2 aria-hidden="true" />
                  <span>{t('kanban.list.linkDetected')}</span>
                </span>
              )}

              <div className="tk-list__composer-actions">
                <Btn
                  variant="primary"
                  size="sm"
                  loading={creatingCard}
                  onClick={() => void handleCreateCard()}
                >
                  {t('kanban.list.createCardSubmit')}
                </Btn>
                <button
                  type="button"
                  className="tk-list__icon-btn"
                  aria-label={t('common.cancel')}
                  onClick={() => {
                    setAddingCard(false)
                    setCardTitle('')
                  }}
                >
                  <FiX aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : (
            <div className="tk-list__footer-row">
              <button
                type="button"
                className="tk-list__add-card-btn"
                onClick={() => setAddingCard(true)}
              >
                <FiPlus aria-hidden="true" />
                <span>{t('kanban.list.addCard')}</span>
              </button>

              <button
                type="button"
                className="tk-list__icon-btn"
                aria-label={t('kanban.list.fromTemplate')}
                title={t('kanban.list.fromTemplate')}
                onClick={() => setTemplatePickerOpen(prev => !prev)}
              >
                <FiCopy aria-hidden="true" />
              </button>
            </div>
          )}

          {templatePickerOpen && (
            <ListTemplatePicker
              disabled={creatingCard}
              onSelectTemplate={(templateCardId, templateTitle) =>
                void handleCreateFromTemplate(templateCardId, templateTitle)
              }
            />
          )}
        </div>
      )}
    </section>
  )
}

export const KanbanListColumn = memo(KanbanListColumnInner)
