import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import {
  FiAlignLeft,
  FiBold,
  FiCode,
  FiHelpCircle,
  FiItalic,
  FiLink,
  FiList,
  FiType
} from 'react-icons/fi'
import { Btn } from '@/components/General/Btn'
import { useTranslate } from '@/store/hooks'
import type {
  CardDescriptionEditorProps,
  MarkdownBlockNode,
  MarkdownFormatAction,
  MarkdownInlineNode
} from '@/types/cardDetail'
import {
  applyMarkdownFormat,
  markdownGuideItems,
  parseMarkdownBlocks
} from '@/utils/markdownRenderer'
import {
  clearCardDescriptionDraft,
  readCardDescriptionDraft,
  writeCardDescriptionDraft
} from '@/utils/storage'

const renderInlineNodes = (nodes: MarkdownInlineNode[], keyPrefix: string) => {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-inline-${index}`
    if (node.type === 'bold') {
      return <strong key={key}>{node.value}</strong>
    }
    if (node.type === 'italic') {
      return <em key={key}>{node.value}</em>
    }
    if (node.type === 'code') {
      return (
        <code key={key} className="tk-md-preview__inline-code">
          {node.value}
        </code>
      )
    }
    if (node.type === 'link') {
      return (
        <a
          key={key}
          href={node.href}
          target="_blank"
          rel="noopener noreferrer"
          className="tk-md-preview__link"
        >
          {node.label}
        </a>
      )
    }
    return <Fragment key={key}>{node.value}</Fragment>
  })
}

const renderBlockNode = (block: MarkdownBlockNode, index: number) => {
  const key = `md-block-${index}`
  if (block.type === 'heading') {
    if (block.level === 1) {
      return (
        <h3 key={key} className="tk-md-preview__h1">
          {renderInlineNodes(block.children, key)}
        </h3>
      )
    }
    if (block.level === 2) {
      return (
        <h4 key={key} className="tk-md-preview__h2">
          {renderInlineNodes(block.children, key)}
        </h4>
      )
    }
    return (
      <h5 key={key} className="tk-md-preview__h3">
        {renderInlineNodes(block.children, key)}
      </h5>
    )
  }

  if (block.type === 'list') {
    return (
      <ul key={key} className="tk-md-preview__list">
        {block.items.map((itemNodes, itemIndex) => (
          <li key={`${key}-li-${itemIndex}`}>
            {renderInlineNodes(itemNodes, `${key}-li-${itemIndex}`)}
          </li>
        ))}
      </ul>
    )
  }

  if (block.type === 'quote') {
    return (
      <blockquote key={key} className="tk-md-preview__quote">
        {renderInlineNodes(block.children, key)}
      </blockquote>
    )
  }

  if (block.type === 'codeBlock') {
    return (
      <pre key={key} className="tk-md-preview__code-block">
        <code>{block.content}</code>
      </pre>
    )
  }

  return (
    <p key={key} className="tk-md-preview__paragraph">
      {renderInlineNodes(block.children, key)}
    </p>
  )
}

export const CardDescriptionEditor = ({
  cardId,
  userId,
  description,
  canWrite,
  saving,
  version,
  onSaveDescription
}: CardDescriptionEditorProps) => {
  const { t } = useTranslate()
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const [editing, setEditing] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)
  const [hasDraftNotice, setHasDraftNotice] = useState(false)
  const [draft, setDraft] = useState(description ?? '')

  useEffect(() => {
    const storedDraft = readCardDescriptionDraft(userId, cardId)
    if (storedDraft !== null && storedDraft !== (description ?? '')) {
      setDraft(storedDraft)
      setHasDraftNotice(true)
    } else {
      setDraft(description ?? '')
      setHasDraftNotice(false)
    }
  }, [cardId, description, userId, version])

  const parsedBlocks = useMemo(
    () => parseMarkdownBlocks(editing ? draft : (description ?? '')),
    [description, draft, editing]
  )

  const handleDraftChange = (nextValue: string) => {
    setDraft(nextValue)
    const persisted = description ?? ''
    if (nextValue.trim().length === 0 || nextValue === persisted) {
      clearCardDescriptionDraft(userId, cardId)
      setHasDraftNotice(false)
      return
    }
    writeCardDescriptionDraft(userId, cardId, nextValue, persisted)
    setHasDraftNotice(true)
  }

  const handleFormat = (action: MarkdownFormatAction) => {
    const el = textareaRef.current
    const start = el?.selectionStart ?? draft.length
    const end = el?.selectionEnd ?? draft.length
    const nextValue = applyMarkdownFormat(draft, action, start, end)
    handleDraftChange(nextValue)
    el?.focus()
  }

  const handleSave = async () => {
    const normalized = draft.trim().length === 0 ? null : draft
    const ok = await onSaveDescription(normalized)
    if (ok) {
      clearCardDescriptionDraft(userId, cardId)
      setHasDraftNotice(false)
      setEditing(false)
    }
  }

  const handleCancel = () => {
    clearCardDescriptionDraft(userId, cardId)
    setDraft(description ?? '')
    setHasDraftNotice(false)
    setEditing(false)
  }

  return (
    <section className="tk-card-section" aria-label={t('card.description.title')}>
      <div className="tk-card-section__header">
        <span className="tk-card-section__title">
          <FiAlignLeft aria-hidden="true" />
          <span>{t('card.description.title')}</span>
        </span>
        {canWrite && !editing && (
          <Btn variant="ghost" size="sm" onClick={() => setEditing(true)}>
            {t('common.edit')}
          </Btn>
        )}
      </div>

      {hasDraftNotice && !editing && canWrite && (
        <div className="tk-card-draft-notice" role="status">
          <span>{t('card.description.draftRecovered')}</span>
          <Btn variant="secondary" size="sm" onClick={() => setEditing(true)}>
            {t('card.description.resumeDraft')}
          </Btn>
        </div>
      )}

      {editing && canWrite ? (
        <div className="tk-md-editor">
          <div
            className="tk-md-editor__toolbar"
            role="toolbar"
            aria-label={t('card.markdown.toolbarAria')}
          >
            <button
              type="button"
              className="tk-md-editor__tool-btn"
              aria-label={t('card.markdown.bold')}
              title={t('card.markdown.bold')}
              onClick={() => handleFormat('bold')}
            >
              <FiBold aria-hidden="true" />
            </button>
            <button
              type="button"
              className="tk-md-editor__tool-btn"
              aria-label={t('card.markdown.italic')}
              title={t('card.markdown.italic')}
              onClick={() => handleFormat('italic')}
            >
              <FiItalic aria-hidden="true" />
            </button>
            <button
              type="button"
              className="tk-md-editor__tool-btn"
              aria-label={t('card.markdown.heading')}
              title={t('card.markdown.heading')}
              onClick={() => handleFormat('heading')}
            >
              <FiType aria-hidden="true" />
            </button>
            <button
              type="button"
              className="tk-md-editor__tool-btn"
              aria-label={t('card.markdown.code')}
              title={t('card.markdown.code')}
              onClick={() => handleFormat('code')}
            >
              <FiCode aria-hidden="true" />
            </button>
            <button
              type="button"
              className="tk-md-editor__tool-btn"
              aria-label={t('card.markdown.list')}
              title={t('card.markdown.list')}
              onClick={() => handleFormat('list')}
            >
              <FiList aria-hidden="true" />
            </button>
            <button
              type="button"
              className="tk-md-editor__tool-btn"
              aria-label={t('card.markdown.link')}
              title={t('card.markdown.link')}
              onClick={() => handleFormat('link')}
            >
              <FiLink aria-hidden="true" />
            </button>
            <button
              type="button"
              className="tk-md-editor__guide-toggle"
              aria-expanded={guideOpen}
              onClick={() => setGuideOpen(prev => !prev)}
            >
              <FiHelpCircle aria-hidden="true" />
              <span>{t('card.markdown.formatGuide')}</span>
            </button>
          </div>

          {guideOpen && (
            <div className="tk-md-guide" role="region" aria-label={t('card.markdown.formatGuide')}>
              {markdownGuideItems.map(item => (
                <div key={item.labelKey} className="tk-md-guide__item">
                  <code className="tk-md-guide__syntax">{item.syntax}</code>
                  <span className="tk-md-guide__label">{t(item.labelKey)}</span>
                </div>
              ))}
            </div>
          )}

          <textarea
            ref={textareaRef}
            className="tk-md-editor__textarea"
            aria-label={t('card.description.title')}
            placeholder={t('card.description.placeholder')}
            value={draft}
            rows={5}
            onChange={event => handleDraftChange(event.target.value)}
          />

          {draft.trim().length > 0 && (
            <div className="tk-md-preview tk-md-preview--live">
              <span className="tk-md-preview__caption">{t('card.description.preview')}</span>
              {parsedBlocks.map((block, index) => renderBlockNode(block, index))}
            </div>
          )}

          <div className="tk-card-section__actions">
            <Btn variant="primary" size="sm" loading={saving} onClick={() => void handleSave()}>
              {t('common.save')}
            </Btn>
            <Btn variant="ghost" size="sm" onClick={handleCancel}>
              {t('common.cancel')}
            </Btn>
          </div>
        </div>
      ) : description && description.trim().length > 0 ? (
        <div
          className="tk-md-preview"
          role={canWrite ? 'button' : undefined}
          tabIndex={canWrite ? 0 : undefined}
          onClick={() => {
            if (canWrite) {
              setEditing(true)
            }
          }}
          onKeyDown={event => {
            if (canWrite && (event.key === 'Enter' || event.key === ' ')) {
              event.preventDefault()
              setEditing(true)
            }
          }}
        >
          {parsedBlocks.map((block, index) => renderBlockNode(block, index))}
        </div>
      ) : canWrite ? (
        <button
          type="button"
          className="tk-card-description-empty"
          onClick={() => setEditing(true)}
        >
          {t('card.description.emptyAction')}
        </button>
      ) : (
        <p className="tk-card-muted-text">{t('card.description.emptyReadOnly')}</p>
      )}
    </section>
  )
}
