import { type FormEvent, useEffect, useState } from 'react'
import { FiCopy, FiLink2, FiMail, FiTrash2, FiUserPlus, FiUsers } from 'react-icons/fi'
import { useNavigate, useParams } from 'react-router-dom'
import { toast } from 'react-toastify'
import { Badge } from '@/components/General/Badge'
import { Btn } from '@/components/General/Btn'
import { Card } from '@/components/General/Card'
import { ConfirmDialog } from '@/components/General/ConfirmDialog'
import { EmptyState } from '@/components/General/EmptyState'
import { Input } from '@/components/General/Input'
import { Loader } from '@/components/General/Loader'
import { PlanBadge } from '@/components/General/PlanBadge'
import { useAppDispatch, useAppSelector, useTranslate } from '@/store/hooks'
import {
  createWorkspaceInvitation,
  fetchWorkspaceDetail,
  removeWorkspaceMember,
  revokeWorkspaceInvitation,
  updateWorkspaceMemberRole
} from '@/store/slices/workspaceSlice'
import type {
  WorkspaceInvitationRole,
  WorkspaceInviteMode,
  WorkspaceMemberItem,
  WorkspaceRouteParams
} from '@/types/workspace'
import { formatShortDate, getUserInitials, isValidEmail } from '@/utils/mixins'

export const WorkspaceMembers = () => {
  const { workspaceId } = useParams<WorkspaceRouteParams>()
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const { language, t } = useTranslate()

  const currentUserId = useAppSelector(state => state.auth.user?.id)
  const detail = useAppSelector(state =>
    workspaceId ? state.workspaces.workspaceDetails[workspaceId] : undefined
  )
  const loading = useAppSelector(state => state.workspaces.workspaceDetailLoading)

  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<WorkspaceInvitationRole>('member')
  const [generatedLink, setGeneratedLink] = useState<string | null>(null)
  const [inviting, setInviting] = useState(false)
  const [upgradeAlert, setUpgradeAlert] = useState<string | null>(null)
  const [inviteError, setInviteError] = useState<string | null>(null)
  const [memberToRemove, setMemberToRemove] = useState<WorkspaceMemberItem | null>(null)
  const [removing, setRemoving] = useState(false)

  useEffect(() => {
    if (!workspaceId) {
      return
    }
    const request = dispatch(fetchWorkspaceDetail(workspaceId))
    return () => {
      request.abort()
    }
  }, [workspaceId, dispatch])

  const submitInvitation = async (mode: WorkspaceInviteMode) => {
    if (!workspaceId) {
      return
    }
    setInviteError(null)
    setUpgradeAlert(null)

    const trimmedEmail = inviteEmail.trim()
    if (mode === 'email' && !isValidEmail(trimmedEmail)) {
      setInviteError(t('workspace.members.emailRequired'))
      return
    }

    setInviting(true)
    const result = await dispatch(
      createWorkspaceInvitation({
        workspaceId,
        email: mode === 'email' ? trimmedEmail : null,
        role: inviteRole
      })
    )
    setInviting(false)

    if (createWorkspaceInvitation.fulfilled.match(result)) {
      setGeneratedLink(result.payload.inviteUrl)
      if (mode === 'email') {
        setInviteEmail('')
      }
      toast.success(t('workspace.members.invitationCreated'))
      return
    }

    const errorPayload = result.payload
    if (errorPayload?.code === 'PLAN_UPGRADE_REQUIRED') {
      setUpgradeAlert(errorPayload.message || t('workspace.members.upgradeRequiredDescription'))
      return
    }
    setInviteError(errorPayload?.message ?? t('errors.generic'))
  }

  const handleEmailSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void submitInvitation('email')
  }

  const handleCopyLink = async () => {
    if (!generatedLink) {
      return
    }
    try {
      await navigator.clipboard.writeText(generatedLink)
      toast.success(t('common.copied'))
    } catch {
      toast.error(t('common.copyFailed'))
    }
  }

  const handleRoleChange = async (memberUserId: string, role: WorkspaceInvitationRole) => {
    if (!workspaceId) {
      return
    }
    const result = await dispatch(updateWorkspaceMemberRole({ workspaceId, memberUserId, role }))
    if (updateWorkspaceMemberRole.fulfilled.match(result)) {
      toast.success(t('workspace.members.roleUpdated'))
      return
    }
    toast.error(result.payload?.message ?? t('errors.generic'))
  }

  const handleConfirmRemove = async () => {
    if (!workspaceId || !memberToRemove) {
      return
    }
    setRemoving(true)
    const result = await dispatch(
      removeWorkspaceMember({ workspaceId, memberUserId: memberToRemove.userId })
    )
    setRemoving(false)

    if (removeWorkspaceMember.fulfilled.match(result)) {
      setMemberToRemove(null)
      toast.success(t('workspace.members.removedSuccess'))
      return
    }
    toast.error(result.payload?.message ?? t('errors.generic'))
  }

  const handleRevoke = async (invitationId: string) => {
    if (!workspaceId) {
      return
    }
    const result = await dispatch(revokeWorkspaceInvitation({ workspaceId, invitationId }))
    if (revokeWorkspaceInvitation.fulfilled.match(result)) {
      toast.success(t('workspace.members.revokedSuccess'))
      return
    }
    toast.error(result.payload?.message ?? t('errors.generic'))
  }

  if (loading && !detail) {
    return (
      <div className="tk-page-loader">
        <Loader label={t('common.loading')} />
      </div>
    )
  }

  if (!detail) {
    return (
      <div className="tk-page">
        <Card padding="lg">
          <EmptyState
            icon={<FiUsers />}
            title={t('workspace.members.title')}
            description={t('errors.generic')}
            action={
              <Btn variant="secondary" onClick={() => navigate('/boards')}>
                {t('boards.showBackToBoards')}
              </Btn>
            }
          />
        </Card>
      </div>
    )
  }

  const collaboratorLimit = detail.quota.limits.maxCollaboratorsPerWorkspace
  const quotaText =
    collaboratorLimit !== null
      ? t('workspace.members.quotaUsage', {
          current: detail.quota.collaboratorsCount,
          limit: collaboratorLimit
        })
      : t('workspace.members.quotaUnlimited', {
          current: detail.quota.collaboratorsCount
        })

  return (
    <div className="tk-page">
      <section className="tk-page-hero">
        <div className="tk-page-hero__text">
          <div className="tk-inline-title">
            <h1 className="tk-page-hero__title">{detail.name}</h1>
            <PlanBadge tier={detail.planTier} />
          </div>
          <p className="tk-page-hero__subtitle">{t('workspace.members.subtitle')}</p>
        </div>

        <div className="tk-quota-pill" aria-label={t('workspace.members.quotaLabel')}>
          <span className="tk-quota-pill__label">{t('workspace.members.quotaLabel')}</span>
          <strong className="tk-quota-pill__value">{quotaText}</strong>
        </div>
      </section>

      {detail.canManageWorkspace ? (
        <Card padding="lg" ariaLabel={t('workspace.members.inviteTitle')}>
          <div className="tk-section-head">
            <h2 className="tk-section-head__title">{t('workspace.members.inviteTitle')}</h2>
          </div>

          {upgradeAlert && (
            <div className="tk-alert tk-alert--danger tk-mb-4" role="alert">
              <strong>{t('workspace.members.upgradeRequiredTitle')}:</strong> {upgradeAlert}
            </div>
          )}

          {inviteError && (
            <div className="tk-alert tk-alert--danger tk-mb-4" role="alert">
              {inviteError}
            </div>
          )}

          <form className="tk-invite-form" onSubmit={handleEmailSubmit} noValidate>
            <div className="tk-invite-form__fields">
              <Input
                id="tk-invite-email"
                label={t('workspace.members.inviteEmailLabel')}
                type="email"
                placeholder={t('workspace.members.inviteEmailPlaceholder')}
                leftIcon={<FiMail />}
                value={inviteEmail}
                onChange={event => setInviteEmail(event.target.value)}
              />

              <div className="tk-field">
                <label htmlFor="tk-invite-role" className="tk-field__label">
                  {t('workspace.members.inviteRoleLabel')}
                </label>
                <select
                  id="tk-invite-role"
                  className="tk-field__input"
                  value={inviteRole}
                  onChange={event => setInviteRole(event.target.value as WorkspaceInvitationRole)}
                >
                  <option value="admin">{t('role.admin')}</option>
                  <option value="member">{t('role.member')}</option>
                  <option value="guest">{t('role.guest')}</option>
                </select>
              </div>
            </div>

            <div className="tk-invite-form__actions">
              <Btn variant="primary" type="submit" leftIcon={<FiUserPlus />} loading={inviting}>
                {t('workspace.members.inviteByEmailBtn')}
              </Btn>
              <Btn
                variant="secondary"
                type="button"
                leftIcon={<FiLink2 />}
                loading={inviting}
                onClick={() => void submitInvitation('link')}
              >
                {t('workspace.members.generateLinkBtn')}
              </Btn>
            </div>
          </form>

          {generatedLink && (
            <div className="tk-generated-link">
              <span className="tk-generated-link__label">
                {t('workspace.members.generatedLinkLabel')}
              </span>
              <div className="tk-generated-link__row">
                <code className="tk-generated-link__code">{generatedLink}</code>
                <Btn
                  variant="secondary"
                  size="sm"
                  leftIcon={<FiCopy />}
                  onClick={() => void handleCopyLink()}
                >
                  {t('common.copyLink')}
                </Btn>
              </div>
            </div>
          )}
        </Card>
      ) : (
        <div className="tk-alert tk-alert--info">{t('workspace.members.noManagePermission')}</div>
      )}

      <Card padding="lg" ariaLabel={t('workspace.members.listTitle')}>
        <div className="tk-section-head">
          <h2 className="tk-section-head__title">{t('workspace.members.listTitle')}</h2>
          <Badge tone="neutral" size="sm">
            {detail.members.length}
          </Badge>
        </div>

        <ul className="tk-members-list">
          {detail.members.map(member => {
            const isOwner = member.role === 'owner'
            const isSelf = member.userId === currentUserId
            const canEditMember = detail.canManageWorkspace && !isOwner && !isSelf

            return (
              <li key={member.userId} className="tk-members-list__row">
                <div className="tk-members-list__identity">
                  <span className="tk-avatar-chip__initials" aria-hidden="true">
                    {getUserInitials(member.fullName)}
                  </span>
                  <div>
                    <strong className="tk-members-list__name">{member.fullName}</strong>
                    <span className="tk-members-list__email">{member.email}</span>
                  </div>
                </div>

                <div className="tk-members-list__controls">
                  {canEditMember ? (
                    <select
                      className="tk-role-select"
                      aria-label={`${t('workspace.members.inviteRoleLabel')} ${member.fullName}`}
                      value={member.role}
                      onChange={event =>
                        void handleRoleChange(
                          member.userId,
                          event.target.value as WorkspaceInvitationRole
                        )
                      }
                    >
                      <option value="admin">{t('role.admin')}</option>
                      <option value="member">{t('role.member')}</option>
                      <option value="guest">{t('role.guest')}</option>
                    </select>
                  ) : (
                    <Badge tone={isOwner ? 'brand' : 'neutral'} size="sm">
                      {t(`role.${member.role}`)}
                    </Badge>
                  )}

                  {canEditMember && (
                    <Btn
                      variant="ghost"
                      size="sm"
                      leftIcon={<FiTrash2 />}
                      onClick={() => setMemberToRemove(member)}
                    >
                      {t('workspace.members.remove')}
                    </Btn>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      </Card>

      <Card padding="lg" ariaLabel={t('workspace.members.pendingTitle')}>
        <div className="tk-section-head">
          <h2 className="tk-section-head__title">{t('workspace.members.pendingTitle')}</h2>
          <Badge tone="neutral" size="sm">
            {detail.pendingInvitations.length}
          </Badge>
        </div>

        {detail.pendingInvitations.length === 0 ? (
          <p className="tk-section-subtitle">{t('workspace.members.pendingEmpty')}</p>
        ) : (
          <ul className="tk-members-list">
            {detail.pendingInvitations.map(invitation => (
              <li key={invitation.id} className="tk-members-list__row">
                <div className="tk-members-list__identity">
                  <div>
                    <strong className="tk-members-list__name">
                      {invitation.email ?? t('workspace.members.openLinkLabel')}
                    </strong>
                    <span className="tk-members-list__email">
                      {t('workspace.members.expiresAt', {
                        date: formatShortDate(invitation.expiresAt, language)
                      })}
                    </span>
                  </div>
                </div>

                <div className="tk-members-list__controls">
                  <Badge tone="info" size="sm">
                    {t(`role.${invitation.role}`)}
                  </Badge>
                  {detail.canManageWorkspace && (
                    <Btn
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleRevoke(invitation.id)}
                    >
                      {t('workspace.members.revoke')}
                    </Btn>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(memberToRemove)}
        title={t('workspace.members.removeConfirmTitle')}
        description={t('workspace.members.removeConfirmDescription', {
          name: memberToRemove?.fullName ?? ''
        })}
        confirmLabel={t('workspace.members.remove')}
        cancelLabel={t('common.cancel')}
        closeLabel={t('common.close')}
        tone="danger"
        loading={removing}
        onConfirm={() => void handleConfirmRemove()}
        onCancel={() => setMemberToRemove(null)}
      />
    </div>
  )
}
