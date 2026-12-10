import { FiLock, FiSliders } from 'react-icons/fi'
import { toast } from 'react-toastify'
import { Badge } from '@/components/General/Badge'
import { Btn } from '@/components/General/Btn'
import { useAppDispatch, useTranslate } from '@/store/hooks'
import { upsertCardCustomFieldValue } from '@/store/slices/cardDetailSlice'
import type { CardCustomFieldsSectionProps, CustomFieldValuePatch } from '@/types/cardDetail'
import type { CustomFieldDefinitionItem } from '@/types/kanban'
import { toDateInputValue, toIsoFromDateInput } from '@/utils/cardHelpers'
import { isPlanAtLeast } from '@/utils/kanbanPalette'

export const CardCustomFieldsSection = ({
  cardId,
  definitions,
  values,
  customFieldsReadOnly,
  workspacePlanTier,
  canWrite,
  onRequestUpgrade
}: CardCustomFieldsSectionProps) => {
  const dispatch = useAppDispatch()
  const { t } = useTranslate()

  if (definitions.length === 0) {
    return null
  }

  const hasPlanAccess = isPlanAtLeast(workspacePlanTier, 'standard')
  const editable = canWrite && !customFieldsReadOnly && hasPlanAccess

  const valueByFieldId = new Map(values.map(entry => [entry.fieldId, entry]))

  const saveField = async (field: CustomFieldDefinitionItem, patch: CustomFieldValuePatch) => {
    const result = await dispatch(
      upsertCardCustomFieldValue({
        cardId,
        fieldId: field.id,
        ...patch
      })
    )
    if (upsertCardCustomFieldValue.rejected.match(result)) {
      toast.error(result.payload?.message ?? t('errors.generic'))
    }
  }

  return (
    <section className="tk-card-section" aria-label={t('card.customFields.title')}>
      <div className="tk-card-section__header">
        <span className="tk-card-section__title">
          <FiSliders aria-hidden="true" />
          <span>{t('card.customFields.title')}</span>
        </span>
        {(customFieldsReadOnly || !hasPlanAccess) && (
          <div className="tk-card-inline-group">
            <Badge tone="warning" size="sm">
              <FiLock aria-hidden="true" />
              <span>{t('card.customFields.readOnlyBadge')}</span>
            </Badge>
            <Btn
              variant="ghost"
              size="sm"
              onClick={() => onRequestUpgrade(t('card.customFields.title'), 'standard')}
            >
              {t('plan.upgrade')}
            </Btn>
          </div>
        )}
      </div>

      <div className="tk-custom-fields-grid">
        {definitions.map(field => {
          const existing = valueByFieldId.get(field.id)

          return (
            <div key={field.id} className="tk-custom-field-card">
              <label className="tk-custom-field-card__label" htmlFor={`cf-${cardId}-${field.id}`}>
                {field.name}
              </label>

              {field.fieldType === 'text' && (
                <input
                  id={`cf-${cardId}-${field.id}`}
                  type="text"
                  className="tk-card-field-input"
                  defaultValue={existing?.valueText ?? ''}
                  disabled={!editable}
                  placeholder={t('card.customFields.emptyValue')}
                  onBlur={event => {
                    const nextVal = event.target.value.trim() || null
                    if (nextVal !== (existing?.valueText ?? null)) {
                      void saveField(field, { valueText: nextVal })
                    }
                  }}
                />
              )}

              {field.fieldType === 'number' && (
                <input
                  id={`cf-${cardId}-${field.id}`}
                  type="number"
                  className="tk-card-field-input"
                  defaultValue={existing?.valueNumber ?? ''}
                  disabled={!editable}
                  placeholder="0"
                  onBlur={event => {
                    const raw = event.target.value.trim()
                    const parsed = raw === '' ? null : Number(raw)
                    if (parsed !== null && Number.isNaN(parsed)) {
                      return
                    }
                    if (parsed !== (existing?.valueNumber ?? null)) {
                      void saveField(field, { valueNumber: parsed })
                    }
                  }}
                />
              )}

              {field.fieldType === 'date' && (
                <input
                  id={`cf-${cardId}-${field.id}`}
                  type="date"
                  className="tk-card-field-input"
                  value={toDateInputValue(existing?.valueDate ?? null)}
                  disabled={!editable}
                  onChange={event => {
                    void saveField(field, { valueDate: toIsoFromDateInput(event.target.value) })
                  }}
                />
              )}

              {field.fieldType === 'dropdown' && (
                <select
                  id={`cf-${cardId}-${field.id}`}
                  className="tk-card-field-select"
                  value={existing?.valueText ?? ''}
                  disabled={!editable}
                  onChange={event => {
                    void saveField(field, { valueText: event.target.value || null })
                  }}
                >
                  <option value="">{t('card.customFields.selectOption')}</option>
                  {field.options.map(option => (
                    <option key={option.id || option.label} value={option.label}>
                      {option.label}
                    </option>
                  ))}
                </select>
              )}

              {field.fieldType === 'checkbox' && (
                <label className="tk-custom-field-card__checkbox">
                  <input
                    id={`cf-${cardId}-${field.id}`}
                    type="checkbox"
                    checked={Boolean(existing?.valueBoolean)}
                    disabled={!editable}
                    onChange={event => {
                      void saveField(field, { valueBoolean: event.target.checked })
                    }}
                  />
                  <span>{existing?.valueBoolean ? t('common.yes') : t('common.no')}</span>
                </label>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
