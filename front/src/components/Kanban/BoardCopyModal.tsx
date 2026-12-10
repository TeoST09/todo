import { type FormEvent, useEffect, useState } from 'react'
import { toast } from 'react-toastify'
import { Btn } from '@/components/General/Btn'
import { Input } from '@/components/General/Input'
import { Modal } from '@/components/General/Modal'
import { useAppDispatch, useTranslate } from '@/store/hooks'
import { copyKanbanBoard } from '@/store/slices/kanbanSlice'
import { fetchWorkspaces } from '@/store/slices/workspaceSlice'
import type { BoardCopyModalProps } from '@/types/kanban'

export const BoardCopyModal = ({
  open,
  board,
  workspaces,
  onClose,
  onCopied
}: BoardCopyModalProps) => {
  const dispatch = useAppDispatch()
  const { t } = useTranslate()

  const [newTitle, setNewTitle] = useState(t('kanban.copy.defaultTitle', { title: board.title }))
  const [targetWorkspaceId, setTargetWorkspaceId] = useState(board.workspaceId)
  const [copyLists, setCopyLists] = useState(true)
  const [copyCards, setCopyCards] = useState(true)
  const [copyLabels, setCopyLabels] = useState(true)
  const [copyChecklists, setCopyChecklists] = useState(true)
  const [copyCustomFields, setCopyCustomFields] = useState(true)
  const [keepMembers, setKeepMembers] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (open) {
      setNewTitle(t('kanban.copy.defaultTitle', { title: board.title }))
      setTargetWorkspaceId(board.workspaceId)
    }
  }, [board.title, board.workspaceId, open, t])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmed = newTitle.trim()
    if (!trimmed) {
      return
    }
    setSubmitting(true)
    const result = await dispatch(
      copyKanbanBoard({
        boardId: board.id,
        newTitle: trimmed,
        targetWorkspaceId,
        copyLists,
        copyCards: copyLists && copyCards,
        copyLabels,
        copyChecklists: copyLists && copyCards && copyChecklists,
        copyCustomFields,
        keepMembers
      })
    )
    setSubmitting(false)

    if (copyKanbanBoard.fulfilled.match(result)) {
      toast.success(t('kanban.copy.success'))
      void dispatch(fetchWorkspaces())
      onClose()
      onCopied(result.payload.board.id)
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('kanban.copy.title')}
      description={t('kanban.copy.description')}
      closeLabel={t('common.close')}
      size="md"
    >
      <form className="tk-modal-stack" onSubmit={event => void handleSubmit(event)}>
        <Input
          id="tk-copy-board-title"
          label={t('kanban.copy.newTitleLabel')}
          value={newTitle}
          maxLength={180}
          required
          onChange={event => setNewTitle(event.target.value)}
        />

        <div>
          <label className="tk-list-menu__field-label" htmlFor="tk-copy-board-ws">
            {t('kanban.copy.workspaceLabel')}
          </label>
          <select
            id="tk-copy-board-ws"
            className="tk-list-menu__select"
            value={targetWorkspaceId}
            onChange={event => setTargetWorkspaceId(event.target.value)}
          >
            {workspaces.map(ws => (
              <option key={ws.id} value={ws.id}>
                {ws.name}
              </option>
            ))}
          </select>
        </div>

        <label className="tk-board-drawer__checkbox-row">
          <input
            type="checkbox"
            checked={copyLists}
            onChange={event => setCopyLists(event.target.checked)}
          />
          <span>{t('kanban.copy.copyLists')}</span>
        </label>

        <label className="tk-board-drawer__checkbox-row">
          <input
            type="checkbox"
            checked={copyCards}
            disabled={!copyLists}
            onChange={event => setCopyCards(event.target.checked)}
          />
          <span>{t('kanban.copy.copyCards')}</span>
        </label>

        <label className="tk-board-drawer__checkbox-row">
          <input
            type="checkbox"
            checked={copyLabels}
            onChange={event => setCopyLabels(event.target.checked)}
          />
          <span>{t('kanban.copy.copyLabels')}</span>
        </label>

        <label className="tk-board-drawer__checkbox-row">
          <input
            type="checkbox"
            checked={copyChecklists}
            disabled={!copyLists || !copyCards}
            onChange={event => setCopyChecklists(event.target.checked)}
          />
          <span>{t('kanban.copy.copyChecklists')}</span>
        </label>

        <label className="tk-board-drawer__checkbox-row">
          <input
            type="checkbox"
            checked={copyCustomFields}
            onChange={event => setCopyCustomFields(event.target.checked)}
          />
          <span>{t('kanban.copy.copyCustomFields')}</span>
        </label>

        <label className="tk-board-drawer__checkbox-row">
          <input
            type="checkbox"
            checked={keepMembers}
            onChange={event => setKeepMembers(event.target.checked)}
          />
          <span>{t('kanban.copy.keepMembers')}</span>
        </label>

        <div className="tk-board-drawer__item-row">
          <Btn type="button" variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Btn>
          <Btn type="submit" variant="primary" loading={submitting}>
            {t('kanban.copy.submit')}
          </Btn>
        </div>
      </form>
    </Modal>
  )
}
