import { useMemo, useState } from 'react'
import {
  FiActivity,
  FiEdit2,
  FiLink2,
  FiMessageSquare,
  FiSend,
  FiSmile,
  FiTrash2
} from 'react-icons/fi'
import { toast } from 'react-toastify'
import { Btn } from '@/components/General/Btn'
import { useAppDispatch, useTranslate } from '@/store/hooks'
import {
  createCardComment,
  deleteCardComment,
  toggleCommentReaction,
  updateCardComment
} from '@/store/slices/cardDetailSlice'
import type { CardActivityPanelTab, CardCommentsActivitySectionProps } from '@/types/cardDetail'
import { allowedCommentReactions, formatShortCardDate } from '@/utils/cardHelpers'
import { getUserInitials } from '@/utils/mixins'

export const CardCommentsActivitySection = ({
  cardId,
  boardId,
  comments,
  activityItems,
  boardMembers,
  currentUserId,
  canComment,
  canManageBoard,
  highlightedCommentId
}: CardCommentsActivitySectionProps) => {
  const dispatch = useAppDispatch()
  const { language, t } = useTranslate()

  const [activeTab, setActiveTab] = useState<CardActivityPanelTab>('comments')
  const [newCommentBody, setNewCommentBody] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null)
  const [editingBody, setEditingBody] = useState('')
  const [reactionPickerForId, setReactionPickerForId] = useState<string | null>(null)

  const mentionMatch = useMemo(() => {
    const match = /(?:^|\s)@([a-zA-Z0-9._-]*)$/.exec(newCommentBody)
    if (!match) {
      return null
    }
    const query = match[1].toLowerCase()
    const suggestions = boardMembers
      .filter(
        member =>
          member.username.toLowerCase().includes(query) ||
          member.fullName.toLowerCase().includes(query)
      )
      .slice(0, 5)
    return suggestions.length > 0 ? { query, suggestions } : null
  }, [boardMembers, newCommentBody])

  const cardActivity = useMemo(
    () => activityItems.filter(item => item.cardId === cardId),
    [activityItems, cardId]
  )

  const handleInsertMention = (username: string) => {
    setNewCommentBody(prev => prev.replace(/@([a-zA-Z0-9._-]*)$/, `@${username} `))
  }

  const handleSubmitComment = async () => {
    const trimmed = newCommentBody.trim()
    if (!trimmed) {
      return
    }
    setSubmitting(true)
    const result = await dispatch(createCardComment({ cardId, body: trimmed }))
    setSubmitting(false)
    if (createCardComment.fulfilled.match(result)) {
      setNewCommentBody('')
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleSaveEdit = async (commentId: string) => {
    const trimmed = editingBody.trim()
    if (!trimmed) {
      return
    }
    const result = await dispatch(updateCardComment({ commentId, body: trimmed }))
    if (updateCardComment.fulfilled.match(result)) {
      setEditingCommentId(null)
      setEditingBody('')
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleDeleteComment = async (commentId: string) => {
    const result = await dispatch(deleteCardComment(commentId))
    if (deleteCardComment.rejected.match(result)) {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleToggleReaction = async (commentId: string, emoji: string, reactedByMe: boolean) => {
    if (!currentUserId) {
      return
    }
    const result = await dispatch(
      toggleCommentReaction({
        commentId,
        emoji,
        reactedByMe,
        userId: currentUserId
      })
    )
    setReactionPickerForId(null)
    if (toggleCommentReaction.rejected.match(result)) {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleCopyCommentLink = async (commentId: string) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : ''
    const url = `${origin}/boards/${boardId}/cards/${cardId}#comment-${commentId}`
    try {
      await navigator.clipboard.writeText(url)
      toast.success(t('card.comments.linkCopied'))
    } catch {
      toast.info(url)
    }
  }

  return (
    <section className="tk-card-activity-panel" aria-label={t('card.activity.panelTitle')}>
      <div className="tk-card-activity-panel__tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'comments'}
          className={[
            'tk-card-activity-panel__tab',
            activeTab === 'comments' ? 'tk-card-activity-panel__tab--active' : ''
          ]
            .filter(Boolean)
            .join(' ')}
          onClick={() => setActiveTab('comments')}
        >
          <FiMessageSquare aria-hidden="true" />
          <span>{t('card.comments.tabTitle', { count: comments.length })}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'activity'}
          className={[
            'tk-card-activity-panel__tab',
            activeTab === 'activity' ? 'tk-card-activity-panel__tab--active' : ''
          ]
            .filter(Boolean)
            .join(' ')}
          onClick={() => setActiveTab('activity')}
        >
          <FiActivity aria-hidden="true" />
          <span>{t('card.activity.tabTitle')}</span>
        </button>
      </div>

      {activeTab === 'comments' ? (
        <div className="tk-comments-body">
          {canComment && (
            <div className="tk-comment-composer">
              <textarea
                className="tk-comment-composer__textarea"
                aria-label={t('card.comments.inputLabel')}
                placeholder={t('card.comments.placeholder')}
                value={newCommentBody}
                rows={2}
                maxLength={10000}
                onChange={event => setNewCommentBody(event.target.value)}
              />

              {mentionMatch && (
                <div
                  className="tk-mention-suggestions"
                  role="listbox"
                  aria-label={t('card.comments.mentionSuggestions')}
                >
                  {mentionMatch.suggestions.map(member => (
                    <button
                      key={member.userId}
                      type="button"
                      role="option"
                      aria-selected={false}
                      className="tk-mention-suggestions__item"
                      onClick={() => handleInsertMention(member.username)}
                    >
                      <span className="tk-mention-suggestions__name">{member.fullName}</span>
                      <span className="tk-mention-suggestions__handle">@{member.username}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="tk-comment-composer__footer">
                <span className="tk-card-muted-text">{t('card.comments.mentionHint')}</span>
                <Btn
                  variant="primary"
                  size="sm"
                  loading={submitting}
                  leftIcon={<FiSend />}
                  onClick={() => void handleSubmitComment()}
                >
                  {t('card.comments.submit')}
                </Btn>
              </div>
            </div>
          )}

          {comments.length === 0 ? (
            <p className="tk-card-muted-text">{t('card.comments.empty')}</p>
          ) : (
            <ul className="tk-comments-list">
              {comments.map(comment => {
                const isOwn = currentUserId !== null && comment.userId === currentUserId
                const canDelete = isOwn || canManageBoard
                const isHighlighted = highlightedCommentId === comment.id

                return (
                  <li
                    key={comment.id}
                    id={`comment-${comment.id}`}
                    className={[
                      'tk-comment-item',
                      isHighlighted ? 'tk-comment-item--highlighted' : ''
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <span className="tk-comment-item__avatar">
                      {getUserInitials(comment.fullName)}
                    </span>

                    <div className="tk-comment-item__content">
                      <div className="tk-comment-item__header">
                        <span className="tk-comment-item__author">{comment.fullName}</span>
                        <span className="tk-comment-item__handle">@{comment.username}</span>
                        <span className="tk-comment-item__date">
                          {formatShortCardDate(comment.createdAt, language)}
                          {comment.editedAt ? ` · ${t('card.comments.edited')}` : ''}
                        </span>
                      </div>

                      {editingCommentId === comment.id ? (
                        <div className="tk-comment-item__edit">
                          <textarea
                            className="tk-comment-composer__textarea"
                            value={editingBody}
                            rows={2}
                            onChange={event => setEditingBody(event.target.value)}
                          />
                          <div className="tk-card-section__actions">
                            <Btn
                              variant="primary"
                              size="sm"
                              onClick={() => void handleSaveEdit(comment.id)}
                            >
                              {t('common.save')}
                            </Btn>
                            <Btn
                              variant="ghost"
                              size="sm"
                              onClick={() => setEditingCommentId(null)}
                            >
                              {t('common.cancel')}
                            </Btn>
                          </div>
                        </div>
                      ) : (
                        <p className="tk-comment-item__body">{comment.body}</p>
                      )}

                      <div className="tk-comment-item__reactions">
                        {comment.reactions.map(reaction => (
                          <button
                            key={reaction.emoji}
                            type="button"
                            className={[
                              'tk-reaction-pill',
                              reaction.reactedByMe ? 'tk-reaction-pill--active' : ''
                            ]
                              .filter(Boolean)
                              .join(' ')}
                            aria-pressed={reaction.reactedByMe}
                            disabled={!canComment}
                            onClick={() =>
                              void handleToggleReaction(
                                comment.id,
                                reaction.emoji,
                                reaction.reactedByMe
                              )
                            }
                          >
                            <span>{reaction.emoji}</span>
                            <span>{reaction.count}</span>
                          </button>
                        ))}

                        {canComment && (
                          <div className="tk-reaction-picker-wrap">
                            <button
                              type="button"
                              className="tk-comment-item__action-btn"
                              aria-label={t('card.comments.addReaction')}
                              onClick={() =>
                                setReactionPickerForId(prev =>
                                  prev === comment.id ? null : comment.id
                                )
                              }
                            >
                              <FiSmile aria-hidden="true" />
                            </button>

                            {reactionPickerForId === comment.id && (
                              <div
                                className="tk-reaction-picker"
                                role="group"
                                aria-label={t('card.comments.addReaction')}
                              >
                                {allowedCommentReactions.map(option => {
                                  const existing = comment.reactions.find(
                                    entry => entry.emoji === option.emoji
                                  )
                                  return (
                                    <button
                                      key={option.labelKey}
                                      type="button"
                                      className="tk-reaction-picker__btn"
                                      aria-label={t(option.labelKey)}
                                      onClick={() =>
                                        void handleToggleReaction(
                                          comment.id,
                                          option.emoji,
                                          Boolean(existing?.reactedByMe)
                                        )
                                      }
                                    >
                                      {option.emoji}
                                    </button>
                                  )
                                })}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="tk-comment-item__footer">
                        <button
                          type="button"
                          className="tk-comment-item__link-btn"
                          onClick={() => void handleCopyCommentLink(comment.id)}
                        >
                          <FiLink2 aria-hidden="true" />
                          <span>{t('card.comments.copyLink')}</span>
                        </button>

                        {isOwn && editingCommentId !== comment.id && (
                          <button
                            type="button"
                            className="tk-comment-item__link-btn"
                            onClick={() => {
                              setEditingCommentId(comment.id)
                              setEditingBody(comment.body)
                            }}
                          >
                            <FiEdit2 aria-hidden="true" />
                            <span>{t('common.edit')}</span>
                          </button>
                        )}

                        {canDelete && (
                          <button
                            type="button"
                            className="tk-comment-item__link-btn tk-comment-item__link-btn--danger"
                            onClick={() => void handleDeleteComment(comment.id)}
                          >
                            <FiTrash2 aria-hidden="true" />
                            <span>{t('common.delete')}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      ) : (
        <div className="tk-activity-body">
          {cardActivity.length === 0 ? (
            <p className="tk-card-muted-text">{t('card.activity.empty')}</p>
          ) : (
            <ul className="tk-card-activity-list">
              {cardActivity.map(entry => (
                <li key={entry.id} className="tk-card-activity-list__item">
                  <span className="tk-card-activity-list__actor">
                    {entry.actor?.fullName || t('card.activity.systemActor')}
                  </span>
                  <span className="tk-card-activity-list__action">{entry.summary}</span>
                  <span className="tk-card-activity-list__date">
                    {formatShortCardDate(entry.createdAt, language)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
