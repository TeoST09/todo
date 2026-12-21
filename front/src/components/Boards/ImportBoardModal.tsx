import { type ChangeEvent, type FormEvent, useEffect, useState } from 'react'
import { FiFileText, FiUpload } from 'react-icons/fi'
import { toast } from 'react-toastify'
import { Btn } from '@/components/General/Btn'
import { Input } from '@/components/General/Input'
import { Modal } from '@/components/General/Modal'
import { useTranslate } from '@/store/hooks'
import type { ApiSuccessEnvelope } from '@/types/auth'
import type {
  BoardExportFormat,
  BoardJsonExportPayload,
  ImportBoardInput,
  ImportBoardModalProps,
  ImportBoardResult
} from '@/types/inboxPlannerAutomation'
import type { BoardVisibility } from '@/types/workspace'
import { api, extractApiError } from '@/utils/api'

const extractBoardJsonPayload = (rawText: string): BoardJsonExportPayload | null => {
  try {
    const parsed = JSON.parse(rawText) as unknown
    if (!parsed || typeof parsed !== 'object') {
      return null
    }
    const candidate =
      'data' in parsed &&
      parsed.data &&
      typeof parsed.data === 'object' &&
      'schemaVersion' in parsed.data
        ? (parsed.data as Record<string, unknown>)
        : (parsed as Record<string, unknown>)

    if (
      candidate.schemaVersion !== '1.0' ||
      !candidate.board ||
      typeof candidate.board !== 'object' ||
      !Array.isArray(candidate.lists)
    ) {
      return null
    }
    return candidate as unknown as BoardJsonExportPayload
  } catch {
    return null
  }
}

export const ImportBoardModal = ({
  open,
  workspaces,
  defaultWorkspaceId = null,
  onClose,
  onImported
}: ImportBoardModalProps) => {
  const { t } = useTranslate()

  const fallbackWorkspaceId = defaultWorkspaceId || workspaces[0]?.id || ''
  const [workspaceId, setWorkspaceId] = useState(fallbackWorkspaceId)
  const [format, setFormat] = useState<BoardExportFormat>('json')
  const [titleOverride, setTitleOverride] = useState('')
  const [visibility, setVisibility] = useState<BoardVisibility | ''>('')
  const [rawContent, setRawContent] = useState('')
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!open) {
      return
    }
    setWorkspaceId(defaultWorkspaceId || workspaces[0]?.id || '')
    setFormat('json')
    setTitleOverride('')
    setVisibility('')
    setRawContent('')
    setSelectedFileName(null)
    setErrorMessage(null)
  }, [defaultWorkspaceId, open, workspaces])

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) {
      return
    }
    setSelectedFileName(file.name)
    setErrorMessage(null)
    try {
      const text = await file.text()
      setRawContent(text)
      if (file.name.toLowerCase().endsWith('.csv')) {
        setFormat('csv')
      } else if (file.name.toLowerCase().endsWith('.json')) {
        setFormat('json')
      }
    } catch {
      setErrorMessage(t('importBoard.fileReadError'))
    }
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setErrorMessage(null)

    if (!workspaceId) {
      setErrorMessage(t('importBoard.missingWorkspace'))
      return
    }
    const trimmed = rawContent.trim()
    if (!trimmed) {
      setErrorMessage(t('importBoard.missingContent'))
      return
    }

    let payload: ImportBoardInput
    const cleanTitle = titleOverride.trim() || undefined
    const cleanVisibility = visibility || undefined

    if (format === 'json') {
      const parsedJson = extractBoardJsonPayload(trimmed)
      if (!parsedJson) {
        setErrorMessage(t('importBoard.invalidJsonError'))
        return
      }
      payload = {
        format: 'json',
        ...(cleanTitle ? { title: cleanTitle } : {}),
        ...(cleanVisibility ? { visibility: cleanVisibility } : {}),
        data: parsedJson
      }
    } else {
      payload = {
        format: 'csv',
        ...(cleanTitle ? { title: cleanTitle } : {}),
        ...(cleanVisibility ? { visibility: cleanVisibility } : {}),
        csvContent: trimmed
      }
    }

    setSubmitting(true)
    try {
      const response = await api.post<ApiSuccessEnvelope<ImportBoardResult>>(
        `/workspaces/${workspaceId}/boards/import`,
        payload
      )
      const result = response.data.data
      toast.success(
        t('importBoard.successToast', {
          title: result.board.title,
          cards: result.cardsCreated
        })
      )
      onImported(result)
    } catch (error) {
      const apiError = extractApiError(error, t('errors.generic'))
      setErrorMessage(apiError.message)
      toast.error(apiError.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('importBoard.title')}
      description={t('importBoard.description')}
      closeLabel={t('common.close')}
      size="md"
      footer={
        <div className="tk-form-actions">
          <Btn variant="ghost" onClick={onClose} disabled={submitting}>
            {t('common.cancel')}
          </Btn>
          <Btn
            variant="primary"
            type="submit"
            form="import-board-form"
            loading={submitting}
            leftIcon={<FiUpload />}
          >
            {t('importBoard.submitBtn')}
          </Btn>
        </div>
      }
    >
      <form
        id="import-board-form"
        className="tk-import-form"
        onSubmit={event => void handleSubmit(event)}
      >
        <div className="tk-import-form__field">
          <label className="tk-field__label" htmlFor="import-board-workspace">
            {t('importBoard.workspaceLabel')}
          </label>
          <select
            id="import-board-workspace"
            className="tk-list-menu__select"
            value={workspaceId}
            onChange={event => setWorkspaceId(event.target.value)}
          >
            {workspaces.map(workspace => (
              <option key={workspace.id} value={workspace.id}>
                {workspace.name}
              </option>
            ))}
          </select>
        </div>

        <div className="tk-import-form__row">
          <div className="tk-import-form__field">
            <span className="tk-field__label">{t('importBoard.formatLabel')}</span>
            <div
              className="tk-planner-toolbar__modes"
              role="tablist"
              aria-label={t('importBoard.formatLabel')}
            >
              <button
                type="button"
                role="tab"
                aria-selected={format === 'json'}
                className={[
                  'tk-planner-mode-btn',
                  format === 'json' ? 'tk-planner-mode-btn--active' : ''
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => setFormat('json')}
              >
                JSON
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={format === 'csv'}
                className={[
                  'tk-planner-mode-btn',
                  format === 'csv' ? 'tk-planner-mode-btn--active' : ''
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => setFormat('csv')}
              >
                CSV
              </button>
            </div>
          </div>

          <div className="tk-import-form__field">
            <label className="tk-field__label" htmlFor="import-board-visibility">
              {t('importBoard.visibilityLabel')}
            </label>
            <select
              id="import-board-visibility"
              className="tk-list-menu__select"
              value={visibility}
              onChange={event => setVisibility(event.target.value as BoardVisibility | '')}
            >
              <option value="">{t('importBoard.visibilityDefault')}</option>
              <option value="private">{t('visibility.private')}</option>
              <option value="workspace">{t('visibility.workspace')}</option>
              <option value="public">{t('visibility.public')}</option>
            </select>
          </div>
        </div>

        <Input
          id="import-board-title"
          label={t('importBoard.titleOverrideLabel')}
          placeholder={t('importBoard.titleOverridePlaceholder')}
          maxLength={180}
          value={titleOverride}
          onChange={event => setTitleOverride(event.target.value)}
        />

        <div className="tk-import-form__field">
          <label className="tk-field__label" htmlFor="import-board-file">
            {t('importBoard.fileLabel')}
          </label>
          <div className="tk-import-form__file-row">
            <input
              id="import-board-file"
              type="file"
              accept=".json,.csv,application/json,text/csv"
              className="tk-import-form__file-input"
              onChange={event => void handleFileChange(event)}
            />
            {selectedFileName && (
              <span className="tk-import-form__file-name">
                <FiFileText aria-hidden="true" />
                <span>{selectedFileName}</span>
              </span>
            )}
          </div>
        </div>

        <div className="tk-import-form__field">
          <label className="tk-field__label" htmlFor="import-board-content">
            {t('importBoard.contentLabel')}
          </label>
          <textarea
            id="import-board-content"
            className="tk-dock-pane__input tk-import-form__textarea"
            rows={7}
            placeholder={
              format === 'json' ? t('importBoard.jsonPlaceholder') : t('importBoard.csvPlaceholder')
            }
            value={rawContent}
            onChange={event => setRawContent(event.target.value)}
          />
        </div>

        {errorMessage && (
          <div className="tk-automation-error" role="alert">
            {errorMessage}
          </div>
        )}
      </form>
    </Modal>
  )
}
