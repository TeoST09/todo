import { type ChangeEvent, useEffect, useRef, useState } from 'react'
import { FiDownload, FiImage, FiPaperclip, FiTrash2, FiUpload } from 'react-icons/fi'
import { toast } from 'react-toastify'
import { Badge } from '@/components/General/Badge'
import { Btn } from '@/components/General/Btn'
import { useAppDispatch, useTranslate } from '@/store/hooks'
import {
  deleteCardAttachment,
  updateCardAttachmentCover,
  uploadCardAttachment
} from '@/store/slices/cardDetailSlice'
import type { CardAttachmentsSectionProps } from '@/types/cardDetail'
import { formatFileSize, resolveAttachmentLimitMb } from '@/utils/cardHelpers'

export const CardAttachmentsSection = ({
  cardId,
  attachments,
  workspacePlanTier,
  canWrite,
  openPickerSignal = 0,
  onCoverChanged
}: CardAttachmentsSectionProps) => {
  const dispatch = useAppDispatch()
  const { t } = useTranslate()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const lastHandledSignalRef = useRef(openPickerSignal)
  const [uploading, setUploading] = useState(false)

  useEffect(() => {
    if (canWrite && openPickerSignal > 0 && openPickerSignal !== lastHandledSignalRef.current) {
      lastHandledSignalRef.current = openPickerSignal
      fileInputRef.current?.click()
    }
  }, [canWrite, openPickerSignal])

  const maxLimitMb = resolveAttachmentLimitMb(workspacePlanTier)

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) {
      return
    }
    const maxBytes = maxLimitMb * 1024 * 1024
    if (file.size > maxBytes) {
      toast.error(t('card.attachments.limitExceeded', { limitMb: maxLimitMb }))
      return
    }
    setUploading(true)
    const result = await dispatch(uploadCardAttachment({ cardId, file }))
    setUploading(false)
    if (uploadCardAttachment.fulfilled.match(result)) {
      toast.success(t('card.attachments.uploaded'))
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleToggleCover = async (attachmentId: string, currentlyCover: boolean) => {
    const result = await dispatch(
      updateCardAttachmentCover({ attachmentId, isCover: !currentlyCover })
    )
    if (updateCardAttachmentCover.fulfilled.match(result)) {
      onCoverChanged(attachmentId, !currentlyCover)
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleDelete = async (attachmentId: string) => {
    const result = await dispatch(deleteCardAttachment(attachmentId))
    if (deleteCardAttachment.fulfilled.match(result)) {
      toast.success(t('card.attachments.deleted'))
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  if (attachments.length === 0 && !canWrite) {
    return null
  }

  return (
    <section className="tk-card-section" aria-label={t('card.attachments.title')}>
      <div className="tk-card-section__header">
        <span className="tk-card-section__title">
          <FiPaperclip aria-hidden="true" />
          <span>{t('card.attachments.title')}</span>
        </span>
        {canWrite && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              className="tk-visually-hidden"
              aria-label={t('card.attachments.upload')}
              onChange={event => void handleFileChange(event)}
            />
            <Btn
              variant="secondary"
              size="sm"
              loading={uploading}
              leftIcon={<FiUpload />}
              onClick={() => fileInputRef.current?.click()}
            >
              {t('card.attachments.upload')}
            </Btn>
          </>
        )}
      </div>

      {canWrite && (
        <p className="tk-card-muted-text">
          {t('card.attachments.limitHint', { limitMb: maxLimitMb })}
        </p>
      )}

      {attachments.length > 0 && (
        <ul className="tk-attachments-list">
          {attachments.map(att => {
            const isImage = att.mimeType.startsWith('image/')
            return (
              <li key={att.id} className="tk-attachment-row">
                <div className="tk-attachment-row__thumb">
                  {isImage ? (
                    <img
                      src={att.downloadUrl}
                      alt={att.fileName}
                      className="tk-attachment-row__img"
                    />
                  ) : (
                    <FiPaperclip aria-hidden="true" />
                  )}
                </div>

                <div className="tk-attachment-row__info">
                  <div className="tk-attachment-row__name-row">
                    <span className="tk-attachment-row__name">{att.fileName}</span>
                    {att.isCover && (
                      <Badge tone="brand" size="sm">
                        {t('card.attachments.coverBadge')}
                      </Badge>
                    )}
                  </div>
                  <span className="tk-attachment-row__meta">{formatFileSize(att.sizeBytes)}</span>
                </div>

                <div className="tk-attachment-row__actions">
                  <a
                    href={att.downloadUrl}
                    download={att.fileName}
                    rel="noopener noreferrer"
                    className="tk-list__icon-btn"
                    aria-label={t('card.attachments.downloadAria', { name: att.fileName })}
                    title={t('card.attachments.download')}
                  >
                    <FiDownload aria-hidden="true" />
                  </a>

                  {canWrite && isImage && (
                    <button
                      type="button"
                      className="tk-list__icon-btn"
                      aria-label={
                        att.isCover
                          ? t('card.attachments.removeCover')
                          : t('card.attachments.makeCover')
                      }
                      title={
                        att.isCover
                          ? t('card.attachments.removeCover')
                          : t('card.attachments.makeCover')
                      }
                      onClick={() => void handleToggleCover(att.id, att.isCover)}
                    >
                      <FiImage aria-hidden="true" />
                    </button>
                  )}

                  {canWrite && (
                    <button
                      type="button"
                      className="tk-list__icon-btn"
                      aria-label={t('common.delete')}
                      onClick={() => void handleDelete(att.id)}
                    >
                      <FiTrash2 aria-hidden="true" />
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
