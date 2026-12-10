import { useEffect, useState } from 'react'
import { FiArchive, FiRotateCcw } from 'react-icons/fi'
import { toast } from 'react-toastify'
import { Btn } from '@/components/General/Btn'
import { EmptyState } from '@/components/General/EmptyState'
import { Loader } from '@/components/General/Loader'
import { Modal } from '@/components/General/Modal'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import { fetchClosedBoards, reopenBoard } from '@/store/slices/workspaceSlice'
import type { ClosedBoardsModalProps } from '@/types/workspace'
import { resolveBoardBackground } from '@/utils/backgrounds'
import { formatShortDate } from '@/utils/mixins'

export const ClosedBoardsModal = ({ open, workspaceId, onClose }: ClosedBoardsModalProps) => {
  const dispatch = useAppDispatch()
  const { language, t } = useTranslate()

  const closedBoards = useAppSelector(state => state.workspaces.closedBoards)
  const loading = useAppSelector(state => state.workspaces.closedBoardsLoading)
  const [reopeningId, setReopeningId] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      void dispatch(fetchClosedBoards(workspaceId))
    }
  }, [open, workspaceId, dispatch])

  const handleReopen = async (boardId: string) => {
    setReopeningId(boardId)
    const result = await dispatch(reopenBoard(boardId))
    setReopeningId(null)

    if (reopenBoard.fulfilled.match(result)) {
      toast.success(t('boards.reopenedSuccess'))
      return
    }
    toast.error(result.payload?.message ?? t('errors.generic'))
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('boards.closedModalTitle')}
      description={t('boards.closedModalDescription')}
      closeLabel={t('common.close')}
      size="md"
    >
      {loading ? (
        <div className="tk-modal-centered">
          <Loader label={t('common.loading')} />
        </div>
      ) : closedBoards.length === 0 ? (
        <EmptyState
          icon={<FiArchive />}
          title={t('boards.closedEmptyTitle')}
          description={t('boards.closedEmptyDescription')}
        />
      ) : (
        <ul className="tk-closed-list">
          {closedBoards.map(board => {
            const bg = resolveBoardBackground(board.backgroundType, board.backgroundValue)
            return (
              <li key={board.id} className="tk-closed-list__item">
                <span className={`tk-closed-list__thumb ${bg.className}`} aria-hidden="true">
                  {bg.imageUrl && (
                    <img src={bg.imageUrl} alt="" className="tk-closed-list__thumb-img" />
                  )}
                </span>

                <div className="tk-closed-list__meta">
                  <strong className="tk-closed-list__title">{board.title}</strong>
                  <span className="tk-closed-list__sub">
                    {board.workspaceName}
                    {board.closedAt
                      ? ` · ${t('boards.closedAt', {
                          date: formatShortDate(board.closedAt, language)
                        })}`
                      : ''}
                  </span>
                </div>

                <Btn
                  variant="secondary"
                  size="sm"
                  leftIcon={<FiRotateCcw />}
                  loading={reopeningId === board.id}
                  onClick={() => handleReopen(board.id)}
                >
                  {t('boards.reopen')}
                </Btn>
              </li>
            )
          })}
        </ul>
      )}
    </Modal>
  )
}
