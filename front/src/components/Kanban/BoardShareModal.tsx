import { useEffect, useMemo, useState } from 'react'
import { FiCopy, FiLink2, FiTrash2, FiUserPlus } from 'react-icons/fi'
import { toast } from 'react-toastify'
import { Badge } from '@/components/General/Badge'
import { Btn } from '@/components/General/Btn'
import { Modal } from '@/components/General/Modal'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import {
  addKanbanBoardMember,
  fetchKanbanBoardMembers,
  removeKanbanBoardMember,
  revokeKanbanBoardShareLink,
  updateKanbanBoardMemberRole
} from '@/store/slices/kanbanSlice'
import { fetchWorkspaceDetail } from '@/store/slices/workspaceSlice'
import type { BoardShareModalProps } from '@/types/kanban'
import type { BoardRole } from '@/types/workspace'

export const BoardShareModal = ({
  open,
  board,
  members,
  canManageBoard,
  onClose
}: BoardShareModalProps) => {
  const dispatch = useAppDispatch()
  const { t } = useTranslate()
  const activeWorkspace = useAppSelector(
    state => state.workspaces.workspaceDetails[board.workspaceId] ?? null
  )

  const [selectedUserId, setSelectedUserId] = useState('')
  const [selectedRole, setSelectedRole] = useState<BoardRole>('member')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!open) {
      return
    }
    const membersRequest = dispatch(fetchKanbanBoardMembers(board.id))
    return () => {
      membersRequest.abort()
    }
  }, [board.id, dispatch, open])

  useEffect(() => {
    if (!open || activeWorkspace?.id === board.workspaceId) {
      return
    }
    const workspaceRequest = dispatch(fetchWorkspaceDetail(board.workspaceId))
    return () => {
      workspaceRequest.abort()
    }
  }, [activeWorkspace?.id, board.workspaceId, dispatch, open])

  const shareUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : ''
    if (board.visibility === 'public' && board.publicShareToken) {
      return `${origin}/boards/public/${board.publicShareToken}`
    }
    return `${origin}/boards/${board.id}`
  }, [board.id, board.publicShareToken, board.visibility])

  const candidateMembers = useMemo(() => {
    if (!activeWorkspace || activeWorkspace.id !== board.workspaceId) {
      return []
    }
    const existingIds = new Set(members.map(member => member.userId))
    return activeWorkspace.members.filter(member => !existingIds.has(member.userId))
  }, [activeWorkspace, board.workspaceId, members])

  useEffect(() => {
    if (candidateMembers.length > 0 && !selectedUserId) {
      setSelectedUserId(candidateMembers[0].userId)
    }
  }, [candidateMembers, selectedUserId])

  const handleCopyLink = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl)
      }
      toast.success(t('kanban.share.copied'))
    } catch {
      toast.error(t('errors.generic'))
    }
  }

  const handleRevokePublicLink = async () => {
    setSubmitting(true)
    const result = await dispatch(
      revokeKanbanBoardShareLink({ boardId: board.id, disablePublic: true })
    )
    setSubmitting(false)
    if (revokeKanbanBoardShareLink.fulfilled.match(result)) {
      toast.success(t('kanban.share.revoked'))
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleAddMember = async () => {
    if (!selectedUserId) {
      return
    }
    setSubmitting(true)
    const result = await dispatch(
      addKanbanBoardMember({
        boardId: board.id,
        userId: selectedUserId,
        role: selectedRole
      })
    )
    setSubmitting(false)
    if (addKanbanBoardMember.fulfilled.match(result)) {
      setSelectedUserId('')
      toast.success(t('kanban.toast.boardUpdated'))
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleUpdateRole = async (memberUserId: string, role: BoardRole) => {
    const result = await dispatch(
      updateKanbanBoardMemberRole({ boardId: board.id, memberUserId, role })
    )
    if (updateKanbanBoardMemberRole.rejected.match(result)) {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleRemoveMember = async (memberUserId: string) => {
    const result = await dispatch(removeKanbanBoardMember({ boardId: board.id, memberUserId }))
    if (removeKanbanBoardMember.rejected.match(result)) {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('kanban.share.title')}
      description={t('kanban.share.description')}
      closeLabel={t('common.close')}
      size="md"
    >
      <div className="tk-modal-stack">
        <div>
          <label className="tk-list-menu__field-label" htmlFor="tk-board-share-url">
            {t('kanban.share.linkLabel')}
          </label>
          <div className="tk-share-link-box">
            <input
              id="tk-board-share-url"
              type="text"
              readOnly
              className="tk-share-link-box__input"
              value={shareUrl}
            />
            <Btn
              variant="secondary"
              size="sm"
              leftIcon={<FiCopy />}
              onClick={() => void handleCopyLink()}
            >
              {t('kanban.share.copyLink')}
            </Btn>
          </div>
        </div>

        {canManageBoard && board.visibility === 'public' && (
          <div>
            <Btn
              variant="danger"
              size="sm"
              leftIcon={<FiLink2 />}
              loading={submitting}
              onClick={() => void handleRevokePublicLink()}
            >
              {t('kanban.share.revokeLink')}
            </Btn>
          </div>
        )}

        {canManageBoard && (
          <div className="tk-board-drawer__item-card">
            <span className="tk-list-menu__field-label">{t('kanban.share.addMemberLabel')}</span>
            {candidateMembers.length === 0 ? (
              <span className="tk-board-drawer__meta-text">{t('kanban.share.noMembersToAdd')}</span>
            ) : (
              <div className="tk-board-drawer__item-row">
                <select
                  className="tk-list-menu__select"
                  value={selectedUserId}
                  onChange={event => setSelectedUserId(event.target.value)}
                >
                  {candidateMembers.map(member => (
                    <option key={member.userId} value={member.userId}>
                      {member.fullName} ({member.email})
                    </option>
                  ))}
                </select>
                <select
                  className="tk-list-menu__select"
                  value={selectedRole}
                  onChange={event => setSelectedRole(event.target.value as BoardRole)}
                >
                  <option value="member">{t('role.member')}</option>
                  <option value="admin">{t('role.admin')}</option>
                  <option value="observer">{t('role.observer')}</option>
                </select>
                <Btn
                  variant="primary"
                  size="sm"
                  leftIcon={<FiUserPlus />}
                  loading={submitting}
                  onClick={() => void handleAddMember()}
                >
                  {t('kanban.share.addMemberAction')}
                </Btn>
              </div>
            )}
          </div>
        )}

        <div className="tk-board-drawer__section">
          <span className="tk-list-menu__field-label">{t('kanban.share.membersTitle')}</span>
          {members.map(member => (
            <div key={member.userId} className="tk-board-drawer__item-card">
              <div className="tk-board-drawer__item-row">
                <div>
                  <strong>{member.fullName}</strong>
                  <div className="tk-board-drawer__meta-text">@{member.username}</div>
                </div>

                <div className="tk-board-drawer__item-row">
                  {canManageBoard ? (
                    <>
                      <select
                        className="tk-list-menu__select"
                        aria-label={member.fullName}
                        value={member.role}
                        onChange={event =>
                          void handleUpdateRole(member.userId, event.target.value as BoardRole)
                        }
                      >
                        <option value="admin">{t('role.admin')}</option>
                        <option value="member">{t('role.member')}</option>
                        <option value="observer">{t('role.observer')}</option>
                      </select>
                      <button
                        type="button"
                        className="tk-list__icon-btn"
                        aria-label={t('common.delete')}
                        onClick={() => void handleRemoveMember(member.userId)}
                      >
                        <FiTrash2 aria-hidden="true" />
                      </button>
                    </>
                  ) : (
                    <Badge tone="neutral" size="sm">
                      {t(`role.${member.role}`)}
                    </Badge>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  )
}
