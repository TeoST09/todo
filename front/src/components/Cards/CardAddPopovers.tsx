import { type ChangeEvent, useEffect, useRef, useState } from 'react'
import { FiCheck, FiMapPin, FiTrash2, FiUpload, FiX } from 'react-icons/fi'
import { toast } from 'react-toastify'
import { Btn } from '@/components/General/Btn'
import { useAppDispatch, useTranslate } from '@/store/hooks'
import {
  applyCardSticker,
  createCardChecklist,
  removeCardSticker,
  toggleCardLabel,
  toggleCardMember,
  updateCardDetail,
  uploadCustomSticker
} from '@/store/slices/cardDetailSlice'
import { fetchKanbanStickers } from '@/store/slices/kanbanSlice'
import type { CardAddPopoversProps } from '@/types/cardDetail'
import type { CardCoverSize } from '@/types/kanban'
import {
  dueReminderOptions,
  locationCityPresets,
  stickerPositionPresets,
  toDateInputValue,
  toIsoFromDateInput
} from '@/utils/cardHelpers'
import { labelColorOptions, resolveLabelColorClass } from '@/utils/kanbanPalette'
import { getUserInitials } from '@/utils/mixins'

export const CardAddPopovers = ({
  card,
  activeTab,
  boardLabels,
  boardMembers,
  stickers,
  workspaceId,
  canWrite,
  onClose,
  onRecordRepeatable
}: CardAddPopoversProps) => {
  const dispatch = useAppDispatch()
  const { t } = useTranslate()

  const [startDateDraft, setStartDateDraft] = useState(toDateInputValue(card.startDate))
  const [dueDateDraft, setDueDateDraft] = useState(toDateInputValue(card.dueDate))
  const [reminderDraft, setReminderDraft] = useState<string>(
    card.dueReminderMinutes === null ? '' : String(card.dueReminderMinutes)
  )
  const [checklistTitle, setChecklistTitle] = useState('')
  const [locationName, setLocationName] = useState(card.locationName ?? '')
  const [locationLat, setLocationLat] = useState(
    card.locationLat !== null ? String(card.locationLat) : ''
  )
  const [locationLng, setLocationLng] = useState(
    card.locationLng !== null ? String(card.locationLng) : ''
  )
  const [stickerPresetId, setStickerPresetId] = useState(stickerPositionPresets[0].id)
  const [customStickerName, setCustomStickerName] = useState('')
  const [uploadingSticker, setUploadingSticker] = useState(false)
  const stickerFileRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    setStartDateDraft(toDateInputValue(card.startDate))
    setDueDateDraft(toDateInputValue(card.dueDate))
    setReminderDraft(card.dueReminderMinutes === null ? '' : String(card.dueReminderMinutes))
    setLocationName(card.locationName ?? '')
    setLocationLat(card.locationLat !== null ? String(card.locationLat) : '')
    setLocationLng(card.locationLng !== null ? String(card.locationLng) : '')
  }, [
    card.dueDate,
    card.dueReminderMinutes,
    card.locationLat,
    card.locationLng,
    card.locationName,
    card.startDate
  ])

  useEffect(() => {
    if (activeTab === 'stickers' && stickers.length === 0) {
      const request = dispatch(fetchKanbanStickers(workspaceId))
      return () => request.abort()
    }
    return undefined
  }, [activeTab, dispatch, stickers.length, workspaceId])

  if (!activeTab || !canWrite) {
    return null
  }

  const assignedLabelIds = new Set(card.labels.map(label => label.id))
  const assignedMemberIds = new Set(card.members.map(member => member.userId))
  const imageAttachments = card.attachments.filter(att => att.mimeType.startsWith('image/'))

  const handleSaveDates = async () => {
    const dueReminderMinutes = reminderDraft === '' ? null : Number(reminderDraft)
    const result = await dispatch(
      updateCardDetail({
        cardId: card.id,
        startDate: toIsoFromDateInput(startDateDraft),
        dueDate: toIsoFromDateInput(dueDateDraft),
        dueReminderMinutes: Number.isNaN(dueReminderMinutes) ? null : dueReminderMinutes,
        expectedVersion: card.version
      })
    )
    if (updateCardDetail.fulfilled.match(result)) {
      toast.success(t('card.dates.saved'))
      onClose()
    } else if (result.payload?.code !== 'CARD_VERSION_CONFLICT') {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleClearDates = async () => {
    const result = await dispatch(
      updateCardDetail({
        cardId: card.id,
        startDate: null,
        dueDate: null,
        dueReminderMinutes: null,
        expectedVersion: card.version
      })
    )
    if (updateCardDetail.fulfilled.match(result)) {
      toast.success(t('card.dates.cleared'))
      onClose()
    } else if (result.payload?.code !== 'CARD_VERSION_CONFLICT') {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleCreateChecklist = async () => {
    const trimmed = checklistTitle.trim() || t('card.checklists.defaultTitle')
    const result = await dispatch(createCardChecklist({ cardId: card.id, title: trimmed }))
    if (createCardChecklist.fulfilled.match(result)) {
      setChecklistTitle('')
      onClose()
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleSaveLocation = async () => {
    const trimmedName = locationName.trim()
    const parsedLat = locationLat.trim() === '' ? null : Number(locationLat.trim())
    const parsedLng = locationLng.trim() === '' ? null : Number(locationLng.trim())
    if (
      (parsedLat !== null && (Number.isNaN(parsedLat) || parsedLat < -90 || parsedLat > 90)) ||
      (parsedLng !== null && (Number.isNaN(parsedLng) || parsedLng < -180 || parsedLng > 180))
    ) {
      toast.error(t('card.location.invalidCoords'))
      return
    }
    const result = await dispatch(
      updateCardDetail({
        cardId: card.id,
        locationName: trimmedName || null,
        locationLat: parsedLat,
        locationLng: parsedLng,
        expectedVersion: card.version
      })
    )
    if (updateCardDetail.fulfilled.match(result)) {
      toast.success(t('card.location.saved'))
      onClose()
    } else if (result.payload?.code !== 'CARD_VERSION_CONFLICT') {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleSetColorCover = async (colorKey: string) => {
    const result = await dispatch(
      updateCardDetail({
        cardId: card.id,
        coverType: 'color',
        coverValue: colorKey,
        coverSize: card.coverSize,
        expectedVersion: card.version
      })
    )
    if (
      updateCardDetail.rejected.match(result) &&
      result.payload?.code !== 'CARD_VERSION_CONFLICT'
    ) {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleSetAttachmentCover = async (downloadUrl: string) => {
    const result = await dispatch(
      updateCardDetail({
        cardId: card.id,
        coverType: 'attachment',
        coverValue: downloadUrl,
        coverSize: card.coverSize,
        expectedVersion: card.version
      })
    )
    if (
      updateCardDetail.rejected.match(result) &&
      result.payload?.code !== 'CARD_VERSION_CONFLICT'
    ) {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleSetCoverSize = async (coverSize: CardCoverSize) => {
    const result = await dispatch(
      updateCardDetail({
        cardId: card.id,
        coverSize,
        expectedVersion: card.version
      })
    )
    if (
      updateCardDetail.rejected.match(result) &&
      result.payload?.code !== 'CARD_VERSION_CONFLICT'
    ) {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleRemoveCover = async () => {
    const result = await dispatch(
      updateCardDetail({
        cardId: card.id,
        coverType: 'none',
        coverValue: null,
        coverSize: 'header',
        expectedVersion: card.version
      })
    )
    if (
      updateCardDetail.rejected.match(result) &&
      result.payload?.code !== 'CARD_VERSION_CONFLICT'
    ) {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleApplySticker = async (stickerId: string) => {
    const preset =
      stickerPositionPresets.find(item => item.id === stickerPresetId) ?? stickerPositionPresets[0]
    const result = await dispatch(
      applyCardSticker({
        cardId: card.id,
        stickerId,
        posX: preset.posX,
        posY: preset.posY,
        rotation: preset.rotation
      })
    )
    if (applyCardSticker.fulfilled.match(result)) {
      toast.success(t('card.stickers.applied'))
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  const handleUploadStickerFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) {
      return
    }
    const name = customStickerName.trim() || file.name.replace(/\.[^.]+$/, '')
    setUploadingSticker(true)
    const result = await dispatch(
      uploadCustomSticker({
        name,
        category: 'custom',
        workspaceId,
        file
      })
    )
    setUploadingSticker(false)
    if (uploadCustomSticker.fulfilled.match(result)) {
      setCustomStickerName('')
      toast.success(t('card.stickers.uploaded'))
    } else {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  return (
    <div className="tk-card-popover" role="region" aria-label={t(`card.add.${activeTab}`)}>
      <div className="tk-card-popover__header">
        <span className="tk-card-popover__title">{t(`card.add.${activeTab}`)}</span>
        <button
          type="button"
          className="tk-list__icon-btn"
          aria-label={t('common.close')}
          onClick={onClose}
        >
          <FiX aria-hidden="true" />
        </button>
      </div>

      {activeTab === 'labels' && (
        <div className="tk-card-popover__body">
          {boardLabels.length === 0 ? (
            <p className="tk-card-muted-text">{t('card.labels.empty')}</p>
          ) : (
            <div className="tk-card-popover__list">
              {boardLabels.map(label => {
                const isAssigned = assignedLabelIds.has(label.id)
                const displayName = label.name || t(`kanban.labelColor.${label.colorKey}`)
                return (
                  <button
                    key={label.id}
                    type="button"
                    className={[
                      'tk-card-popover__option',
                      isAssigned ? 'tk-card-popover__option--active' : ''
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onClick={async () => {
                      const result = await dispatch(
                        toggleCardLabel({
                          cardId: card.id,
                          labelId: label.id,
                          assigned: isAssigned,
                          label
                        })
                      )
                      if (toggleCardLabel.fulfilled.match(result) && !isAssigned) {
                        onRecordRepeatable?.({
                          type: 'assign_label',
                          labelId: label.id,
                          description: t('card.repeat.assignLabel', { name: displayName })
                        })
                      } else if (toggleCardLabel.rejected.match(result)) {
                        toast.error(result.payload?.message ?? t('errors.generic'))
                      }
                    }}
                  >
                    <span className={`tk-label-chip ${resolveLabelColorClass(label.colorKey)}`}>
                      {displayName}
                    </span>
                    {isAssigned && <FiCheck aria-hidden="true" />}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'members' && (
        <div className="tk-card-popover__body">
          {boardMembers.length === 0 ? (
            <p className="tk-card-muted-text">{t('card.members.empty')}</p>
          ) : (
            <div className="tk-card-popover__list">
              {boardMembers.map(member => {
                const isAssigned = assignedMemberIds.has(member.userId)
                return (
                  <button
                    key={member.userId}
                    type="button"
                    className={[
                      'tk-card-popover__option',
                      isAssigned ? 'tk-card-popover__option--active' : ''
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onClick={async () => {
                      const result = await dispatch(
                        toggleCardMember({
                          cardId: card.id,
                          memberUserId: member.userId,
                          assigned: isAssigned
                        })
                      )
                      if (toggleCardMember.fulfilled.match(result) && !isAssigned) {
                        onRecordRepeatable?.({
                          type: 'assign_member',
                          memberUserId: member.userId,
                          description: t('card.repeat.assignMember', { name: member.fullName })
                        })
                      } else if (toggleCardMember.rejected.match(result)) {
                        toast.error(result.payload?.message ?? t('errors.generic'))
                      }
                    }}
                  >
                    <span className="tk-card-popover__member">
                      <span className="tk-card-preview__avatar">
                        {getUserInitials(member.fullName)}
                      </span>
                      <span>{member.fullName}</span>
                    </span>
                    {isAssigned && <FiCheck aria-hidden="true" />}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'dates' && (
        <div className="tk-card-popover__body tk-card-popover__form">
          <label className="tk-card-field-label">
            <span>{t('card.dates.startDate')}</span>
            <input
              type="date"
              className="tk-card-field-input"
              value={startDateDraft}
              onChange={event => setStartDateDraft(event.target.value)}
            />
          </label>

          <label className="tk-card-field-label">
            <span>{t('card.dates.dueDate')}</span>
            <input
              type="date"
              className="tk-card-field-input"
              value={dueDateDraft}
              onChange={event => setDueDateDraft(event.target.value)}
            />
          </label>

          <label className="tk-card-field-label">
            <span>{t('card.dates.reminderLabel')}</span>
            <select
              className="tk-card-field-select"
              value={reminderDraft}
              onChange={event => setReminderDraft(event.target.value)}
            >
              {dueReminderOptions.map(option => (
                <option
                  key={option.labelKey}
                  value={option.minutes === null ? '' : String(option.minutes)}
                >
                  {t(option.labelKey)}
                </option>
              ))}
            </select>
          </label>

          <div className="tk-card-section__actions">
            <Btn variant="primary" size="sm" onClick={() => void handleSaveDates()}>
              {t('common.save')}
            </Btn>
            <Btn variant="ghost" size="sm" onClick={() => void handleClearDates()}>
              {t('card.dates.clear')}
            </Btn>
          </div>
        </div>
      )}

      {activeTab === 'checklist' && (
        <div className="tk-card-popover__body tk-card-popover__form">
          <label className="tk-card-field-label">
            <span>{t('card.checklists.titleLabel')}</span>
            <input
              type="text"
              className="tk-card-field-input"
              placeholder={t('card.checklists.defaultTitle')}
              value={checklistTitle}
              maxLength={180}
              autoFocus
              onChange={event => setChecklistTitle(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  void handleCreateChecklist()
                }
              }}
            />
          </label>
          <Btn variant="primary" size="sm" onClick={() => void handleCreateChecklist()}>
            {t('card.checklists.createSubmit')}
          </Btn>
        </div>
      )}

      {activeTab === 'location' && (
        <div className="tk-card-popover__body tk-card-popover__form">
          <div className="tk-location-presets">
            {locationCityPresets.map(city => (
              <button
                key={city.id}
                type="button"
                className="tk-location-presets__chip"
                onClick={() => {
                  setLocationName(city.name)
                  setLocationLat(String(city.lat))
                  setLocationLng(String(city.lng))
                }}
              >
                <FiMapPin aria-hidden="true" />
                <span>{city.name}</span>
              </button>
            ))}
          </div>

          <label className="tk-card-field-label">
            <span>{t('card.location.nameLabel')}</span>
            <input
              type="text"
              className="tk-card-field-input"
              value={locationName}
              maxLength={255}
              placeholder={t('card.location.namePlaceholder')}
              onChange={event => setLocationName(event.target.value)}
            />
          </label>

          <div className="tk-card-coords-row">
            <label className="tk-card-field-label">
              <span>{t('card.location.latLabel')}</span>
              <input
                type="number"
                step="0.0001"
                className="tk-card-field-input"
                value={locationLat}
                onChange={event => setLocationLat(event.target.value)}
              />
            </label>
            <label className="tk-card-field-label">
              <span>{t('card.location.lngLabel')}</span>
              <input
                type="number"
                step="0.0001"
                className="tk-card-field-input"
                value={locationLng}
                onChange={event => setLocationLng(event.target.value)}
              />
            </label>
          </div>

          <div className="tk-card-section__actions">
            <Btn variant="primary" size="sm" onClick={() => void handleSaveLocation()}>
              {t('common.save')}
            </Btn>
            {card.locationName && (
              <Btn
                variant="ghost"
                size="sm"
                onClick={() => {
                  setLocationName('')
                  setLocationLat('')
                  setLocationLng('')
                  void dispatch(
                    updateCardDetail({
                      cardId: card.id,
                      locationName: null,
                      locationLat: null,
                      locationLng: null,
                      expectedVersion: card.version
                    })
                  )
                  onClose()
                }}
              >
                {t('common.delete')}
              </Btn>
            )}
          </div>
        </div>
      )}

      {activeTab === 'cover' && (
        <div className="tk-card-popover__body tk-card-popover__form">
          <div className="tk-cover-size-toggle">
            <button
              type="button"
              className={[
                'tk-cover-size-toggle__btn',
                card.coverSize === 'header' ? 'tk-cover-size-toggle__btn--active' : ''
              ]
                .filter(Boolean)
                .join(' ')}
              onClick={() => void handleSetCoverSize('header')}
            >
              {t('card.cover.sizeHeader')}
            </button>
            <button
              type="button"
              className={[
                'tk-cover-size-toggle__btn',
                card.coverSize === 'full' ? 'tk-cover-size-toggle__btn--active' : ''
              ]
                .filter(Boolean)
                .join(' ')}
              onClick={() => void handleSetCoverSize('full')}
            >
              {t('card.cover.sizeFull')}
            </button>
          </div>

          <span className="tk-card-field-label">{t('card.cover.colorsTitle')}</span>
          <div className="tk-cover-swatches">
            {labelColorOptions.map(option => (
              <button
                key={option.key}
                type="button"
                aria-label={t(option.labelKey)}
                className={[
                  'tk-cover-swatch',
                  option.swatchClass,
                  card.coverType === 'color' && card.coverValue === option.key
                    ? 'tk-cover-swatch--active'
                    : ''
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => void handleSetColorCover(option.key)}
              />
            ))}
          </div>

          {imageAttachments.length > 0 && (
            <>
              <span className="tk-card-field-label">{t('card.cover.attachmentsTitle')}</span>
              <div className="tk-cover-attachments">
                {imageAttachments.map(att => (
                  <button
                    key={att.id}
                    type="button"
                    className="tk-cover-attachments__item"
                    onClick={() => void handleSetAttachmentCover(att.downloadUrl)}
                  >
                    <img src={att.downloadUrl} alt={att.fileName} />
                  </button>
                ))}
              </div>
            </>
          )}

          {card.coverType !== 'none' && (
            <Btn variant="ghost" size="sm" onClick={() => void handleRemoveCover()}>
              {t('card.cover.remove')}
            </Btn>
          )}
        </div>
      )}

      {activeTab === 'stickers' && (
        <div className="tk-card-popover__body tk-card-popover__form">
          <label className="tk-card-field-label">
            <span>{t('card.stickers.positionLabel')}</span>
            <select
              className="tk-card-field-select"
              value={stickerPresetId}
              onChange={event => setStickerPresetId(event.target.value)}
            >
              {stickerPositionPresets.map(preset => (
                <option key={preset.id} value={preset.id}>
                  {t(preset.labelKey)}
                </option>
              ))}
            </select>
          </label>

          {stickers.length === 0 ? (
            <p className="tk-card-muted-text">{t('kanban.menu.stickersEmpty')}</p>
          ) : (
            <div className="tk-stickers-catalog">
              {stickers.map(sticker => (
                <button
                  key={sticker.id}
                  type="button"
                  className="tk-stickers-catalog__btn"
                  title={sticker.name}
                  onClick={() => void handleApplySticker(sticker.id)}
                >
                  <img
                    src={sticker.assetUrl}
                    alt={sticker.name}
                    className="tk-stickers-catalog__img"
                  />
                  <span>{sticker.name}</span>
                </button>
              ))}
            </div>
          )}

          {card.stickers.length > 0 && (
            <div className="tk-stickers-applied">
              <span className="tk-card-field-label">{t('card.stickers.appliedTitle')}</span>
              {card.stickers.map(applied => (
                <div key={applied.id} className="tk-stickers-applied__row">
                  <span>{applied.name}</span>
                  <button
                    type="button"
                    className="tk-list__icon-btn"
                    aria-label={t('common.delete')}
                    onClick={() =>
                      void dispatch(
                        removeCardSticker({ cardId: card.id, cardStickerId: applied.id })
                      )
                    }
                  >
                    <FiTrash2 aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="tk-stickers-upload">
            <input
              type="text"
              className="tk-card-field-input"
              placeholder={t('card.stickers.uploadNamePlaceholder')}
              value={customStickerName}
              maxLength={120}
              onChange={event => setCustomStickerName(event.target.value)}
            />
            <input
              ref={stickerFileRef}
              type="file"
              accept="image/png,image/webp,image/gif"
              className="tk-visually-hidden"
              onChange={event => void handleUploadStickerFile(event)}
            />
            <Btn
              variant="secondary"
              size="sm"
              loading={uploadingSticker}
              leftIcon={<FiUpload />}
              onClick={() => stickerFileRef.current?.click()}
            >
              {t('card.stickers.uploadCustom')}
            </Btn>
          </div>
        </div>
      )}
    </div>
  )
}
