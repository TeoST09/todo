import { memo, useEffect, useMemo, useState } from 'react'
import { FiMapPin, FiMaximize2, FiZoomIn, FiZoomOut } from 'react-icons/fi'
import { Badge } from '@/components/General/Badge'
import { Btn } from '@/components/General/Btn'
import { Card } from '@/components/General/Card'
import { EmptyState } from '@/components/General/EmptyState'
import { useAppSelector, useTranslate } from '@/store/hooks'
import type { BoardMapViewProps } from '@/types/viewsAndSearch'
import { resolveLabelColorClass } from '@/utils/kanbanPalette'
import { projectMapPins } from '@/utils/viewsAndSearchHelpers'

const zoomSteps = [1, 1.5, 2.25]

export const BoardMapView = memo(({ data, filteredCardIds, onOpenCard }: BoardMapViewProps) => {
  const { t } = useTranslate()
  const language = useAppSelector(state => state.ui.language)

  const visibleItems = useMemo(
    () =>
      filteredCardIds ? data.items.filter(item => filteredCardIds.has(item.cardId)) : data.items,
    [data.items, filteredCardIds]
  )

  const projectedPins = useMemo(() => projectMapPins(visibleItems), [visibleItems])

  const [selectedCardId, setSelectedCardId] = useState<string | null>(
    projectedPins[0]?.item.cardId ?? null
  )
  const [zoomIndex, setZoomIndex] = useState(0)

  useEffect(() => {
    if (projectedPins.length === 0) {
      setSelectedCardId(null)
      return
    }
    if (!selectedCardId || !projectedPins.some(pin => pin.item.cardId === selectedCardId)) {
      setSelectedCardId(projectedPins[0].item.cardId)
    }
  }, [projectedPins, selectedCardId])

  const selectedPin = useMemo(
    () => projectedPins.find(pin => pin.item.cardId === selectedCardId) ?? projectedPins[0] ?? null,
    [projectedPins, selectedCardId]
  )

  const zoom = zoomSteps[zoomIndex] ?? 1
  const viewWidth = 1000 / zoom
  const viewHeight = 520 / zoom
  const focusX = selectedPin ? selectedPin.xPercent * 10 : 500
  const focusY = selectedPin ? selectedPin.yPercent * 5.2 : 260
  const viewMinX = Math.max(0, Math.min(1000 - viewWidth, focusX - viewWidth / 2))
  const viewMinY = Math.max(0, Math.min(520 - viewHeight, focusY - viewHeight / 2))

  const dateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'es-ES', {
        month: 'short',
        day: 'numeric'
      }),
    [language]
  )

  if (projectedPins.length === 0) {
    return (
      <div className="tk-view-surface">
        <EmptyState
          icon={<FiMapPin />}
          title={t('views.map.emptyTitle')}
          description={t('views.map.emptyDescription')}
        />
      </div>
    )
  }

  return (
    <div className="tk-view-surface tk-map-view">
      <div className="tk-map-canvas-panel">
        <div className="tk-map-toolbar">
          <div className="tk-map-toolbar__meta">
            <Badge tone="brand" size="sm">
              <FiMapPin aria-hidden="true" />
              <span>{t('views.map.pinsCount', { count: projectedPins.length })}</span>
            </Badge>
          </div>
          <div className="tk-map-toolbar__controls">
            <Btn
              variant="secondary"
              size="sm"
              aria-label={t('views.map.zoomOut')}
              disabled={zoomIndex === 0}
              onClick={() => setZoomIndex(prev => Math.max(0, prev - 1))}
            >
              <FiZoomOut aria-hidden="true" />
            </Btn>
            <Btn
              variant="secondary"
              size="sm"
              aria-label={t('views.map.resetZoom')}
              disabled={zoomIndex === 0}
              onClick={() => setZoomIndex(0)}
            >
              <FiMaximize2 aria-hidden="true" />
            </Btn>
            <Btn
              variant="secondary"
              size="sm"
              aria-label={t('views.map.zoomIn')}
              disabled={zoomIndex === zoomSteps.length - 1}
              onClick={() => setZoomIndex(prev => Math.min(zoomSteps.length - 1, prev + 1))}
            >
              <FiZoomIn aria-hidden="true" />
            </Btn>
          </div>
        </div>

        <svg
          className="tk-map-svg"
          viewBox={`${viewMinX} ${viewMinY} ${viewWidth} ${viewHeight}`}
          role="img"
          aria-label={t('views.map.canvasAria')}
        >
          <rect x="0" y="0" width="1000" height="520" className="tk-map-svg__ocean" />

          {[100, 200, 300, 400, 500, 600, 700, 800, 900].map(x => (
            <line key={`lon-${x}`} x1={x} y1="0" x2={x} y2="520" className="tk-map-svg__grid" />
          ))}
          {[104, 208, 260, 312, 416].map(y => (
            <line key={`lat-${y}`} x1="0" y1={y} x2="1000" y2={y} className="tk-map-svg__grid" />
          ))}

          <path
            d="M 110 95 L 255 85 L 295 165 L 235 235 L 150 215 Z"
            className="tk-map-svg__land"
          />
          <path
            d="M 245 255 L 335 265 L 350 375 L 285 450 L 245 360 Z"
            className="tk-map-svg__land"
          />
          <path d="M 445 85 L 595 75 L 620 155 L 470 165 Z" className="tk-map-svg__land" />
          <path
            d="M 465 185 L 595 190 L 605 335 L 520 390 L 455 290 Z"
            className="tk-map-svg__land"
          />
          <path
            d="M 615 95 L 870 90 L 900 225 L 755 265 L 630 205 Z"
            className="tk-map-svg__land"
          />
          <path d="M 760 325 L 895 330 L 905 425 L 785 430 Z" className="tk-map-svg__land" />

          {projectedPins.map(pin => {
            const cx = pin.xPercent * 10
            const cy = pin.yPercent * 5.2
            const isSelected = selectedPin?.item.cardId === pin.item.cardId
            const pinLabel = pin.item.locationName
              ? `${pin.item.title} (${pin.item.locationName})`
              : pin.item.title

            return (
              <g
                key={pin.item.cardId}
                transform={`translate(${cx}, ${cy})`}
                role="button"
                tabIndex={0}
                aria-label={pinLabel}
                aria-pressed={isSelected}
                className={isSelected ? 'tk-map-pin tk-map-pin--selected' : 'tk-map-pin'}
                onClick={() => setSelectedCardId(pin.item.cardId)}
                onKeyDown={event => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    setSelectedCardId(pin.item.cardId)
                  }
                }}
              >
                {isSelected && <circle cx="0" cy="0" r="16" className="tk-map-pin__halo" />}
                <circle cx="0" cy="0" r="9" className="tk-map-pin__dot" />
                <circle cx="0" cy="0" r="3.5" className="tk-map-pin__core" />
              </g>
            )
          })}
        </svg>
      </div>

      <aside className="tk-map-sidebar">
        {selectedPin && (
          <Card padding="md" className="tk-map-detail-card">
            <div className="tk-map-detail-card__head">
              <Badge tone="neutral" size="sm">
                {selectedPin.item.listTitle}
              </Badge>
              {selectedPin.item.dueDate && (
                <Badge tone={selectedPin.item.isDone ? 'success' : 'info'} size="sm">
                  {dateFormatter.format(new Date(selectedPin.item.dueDate))}
                </Badge>
              )}
            </div>
            <h3 className="tk-map-detail-card__title">{selectedPin.item.title}</h3>
            <p className="tk-map-detail-card__location">
              <FiMapPin aria-hidden="true" />
              <span>
                {selectedPin.item.locationName ??
                  `${selectedPin.item.locationLat.toFixed(4)}, ${selectedPin.item.locationLng.toFixed(4)}`}
              </span>
            </p>
            <p className="tk-map-detail-card__coords">
              {selectedPin.item.locationLat.toFixed(4)}, {selectedPin.item.locationLng.toFixed(4)}
            </p>
            {selectedPin.item.labels.length > 0 && (
              <div className="tk-map-detail-card__labels">
                {selectedPin.item.labels.map(label => (
                  <span
                    key={label.id}
                    className={`tk-label-chip ${resolveLabelColorClass(label.colorKey)}`}
                  >
                    {label.name || label.colorKey}
                  </span>
                ))}
              </div>
            )}
            <Btn variant="primary" size="sm" onClick={() => onOpenCard(selectedPin.item.cardId)}>
              {t('views.openCard')}
            </Btn>
          </Card>
        )}

        <div className="tk-map-pin-list" role="list" aria-label={t('views.map.listAria')}>
          {projectedPins.map(pin => {
            const isSelected = selectedPin?.item.cardId === pin.item.cardId
            return (
              <button
                key={pin.item.cardId}
                type="button"
                role="listitem"
                className={
                  isSelected
                    ? 'tk-map-pin-list__item tk-map-pin-list__item--active'
                    : 'tk-map-pin-list__item'
                }
                onClick={() => setSelectedCardId(pin.item.cardId)}
              >
                <FiMapPin aria-hidden="true" />
                <div className="tk-map-pin-list__text">
                  <strong>{pin.item.title}</strong>
                  <span>{pin.item.locationName ?? pin.item.listTitle}</span>
                </div>
              </button>
            )
          })}
        </div>
      </aside>
    </div>
  )
})
