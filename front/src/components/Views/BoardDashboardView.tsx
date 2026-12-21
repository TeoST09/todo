import { memo, useMemo } from 'react'
import { FiBarChart2 } from 'react-icons/fi'
import { Card } from '@/components/General/Card'
import { EmptyState } from '@/components/General/EmptyState'
import { useTranslate } from '@/store/hooks'
import type { BoardDashboardViewProps, DashboardStatusSlice } from '@/types/viewsAndSearch'

const resolveChartFillClass = (colorKey?: string | null): string => {
  const normalized = (colorKey ?? 'indigo').trim().toLowerCase()
  const allowed = new Set([
    'emerald',
    'amber',
    'orange',
    'rose',
    'indigo',
    'sky',
    'violet',
    'slate'
  ])
  return allowed.has(normalized) ? `tk-chart-fill--${normalized}` : 'tk-chart-fill--indigo'
}

const truncateChartLabel = (label: string, maxLength = 18): string => {
  if (label.length <= maxLength) {
    return label
  }
  return `${label.slice(0, maxLength - 1)}…`
}

export const BoardDashboardView = memo(({ data }: BoardDashboardViewProps) => {
  const { t } = useTranslate()

  const dueSlices: DashboardStatusSlice[] = useMemo(
    () => [
      {
        key: 'overdue',
        label: t('views.dashboard.dueOverdue'),
        count: data.byDueStatus.overdue,
        colorClass: 'tk-donut-segment--danger',
        strokeColor: 'var(--tk-danger)'
      },
      {
        key: 'dueSoon',
        label: t('views.dashboard.dueSoon'),
        count: data.byDueStatus.dueSoon,
        colorClass: 'tk-donut-segment--warning',
        strokeColor: 'var(--tk-warning)'
      },
      {
        key: 'upcoming',
        label: t('views.dashboard.dueUpcoming'),
        count: data.byDueStatus.upcoming,
        colorClass: 'tk-donut-segment--info',
        strokeColor: 'var(--tk-info)'
      },
      {
        key: 'completed',
        label: t('views.dashboard.dueCompleted'),
        count: data.byDueStatus.completed,
        colorClass: 'tk-donut-segment--success',
        strokeColor: 'var(--tk-success)'
      },
      {
        key: 'noDueDate',
        label: t('views.dashboard.dueNone'),
        count: data.byDueStatus.noDueDate,
        colorClass: 'tk-donut-segment--neutral',
        strokeColor: 'var(--tk-border-strong)'
      }
    ],
    [data.byDueStatus, t]
  )

  const donutTotal = useMemo(
    () => dueSlices.reduce((sum, slice) => sum + slice.count, 0),
    [dueSlices]
  )

  const radius = 44
  const circumference = 2 * Math.PI * radius
  let accumulatedArc = 0

  if (data.totals.totalCards === 0 && data.byList.length === 0) {
    return (
      <div className="tk-view-surface">
        <EmptyState
          icon={<FiBarChart2 />}
          title={t('views.dashboard.emptyTitle')}
          description={t('views.dashboard.emptyDescription')}
        />
      </div>
    )
  }

  const maxListCount = Math.max(1, ...data.byList.map(item => item.totalCards))
  const maxMemberCount = Math.max(1, ...data.byMember.map(item => item.totalCards))
  const maxLabelCount = Math.max(1, ...data.byLabel.map(item => item.totalCards))

  const listChartHeight = Math.max(140, data.byList.length * 34 + 16)
  const memberChartHeight = Math.max(140, data.byMember.length * 34 + 16)
  const labelChartHeight = Math.max(140, data.byLabel.length * 34 + 16)

  return (
    <div className="tk-view-surface tk-dashboard-view">
      <div className="tk-dashboard-kpis">
        <Card padding="md" className="tk-kpi-card">
          <span className="tk-kpi-card__label">{t('views.dashboard.kpiTotal')}</span>
          <strong className="tk-kpi-card__value">{data.totals.totalCards}</strong>
        </Card>
        <Card padding="md" className="tk-kpi-card">
          <span className="tk-kpi-card__label">{t('views.dashboard.kpiActive')}</span>
          <strong className="tk-kpi-card__value">{data.totals.activeCards}</strong>
        </Card>
        <Card padding="md" className="tk-kpi-card">
          <span className="tk-kpi-card__label">{t('views.dashboard.kpiCompleted')}</span>
          <strong className="tk-kpi-card__value">{data.totals.completedCards}</strong>
        </Card>
        <Card padding="md" className="tk-kpi-card">
          <span className="tk-kpi-card__label">{t('views.dashboard.kpiLists')}</span>
          <strong className="tk-kpi-card__value">{data.totals.listsCount}</strong>
        </Card>
        <Card padding="md" className="tk-kpi-card">
          <span className="tk-kpi-card__label">{t('views.dashboard.kpiMembers')}</span>
          <strong className="tk-kpi-card__value">{data.totals.membersCount}</strong>
        </Card>
      </div>

      <div className="tk-dashboard-grid">
        <Card padding="md" className="tk-chart-card">
          <h3 className="tk-chart-card__title">{t('views.dashboard.chartByList')}</h3>
          {data.byList.length === 0 ? (
            <p className="tk-chart-card__empty">{t('views.dashboard.noData')}</p>
          ) : (
            <svg
              className="tk-chart-svg"
              viewBox={`0 0 360 ${listChartHeight}`}
              role="img"
              aria-label={t('views.dashboard.chartByList')}
            >
              {data.byList.map((item, index) => {
                const y = index * 34 + 10
                const barWidth = Math.max(4, (item.totalCards / maxListCount) * 185)
                const doneWidth =
                  item.totalCards > 0 ? (item.completedCards / item.totalCards) * barWidth : 0
                return (
                  <g key={item.listId} transform={`translate(0, ${y})`}>
                    <text x="0" y="15" className="tk-chart-svg__label">
                      {truncateChartLabel(item.listTitle)}
                    </text>
                    <rect x="128" y="4" width="185" height="14" rx="4" className="tk-chart-track" />
                    <rect
                      x="128"
                      y="4"
                      width={barWidth}
                      height="14"
                      rx="4"
                      className="tk-chart-fill--brand"
                    />
                    {doneWidth > 0 && (
                      <rect
                        x="128"
                        y="4"
                        width={doneWidth}
                        height="14"
                        rx="4"
                        className="tk-chart-fill--emerald"
                      />
                    )}
                    <text x="322" y="15" className="tk-chart-svg__count">
                      {item.totalCards}
                    </text>
                  </g>
                )
              })}
            </svg>
          )}
        </Card>

        <Card padding="md" className="tk-chart-card">
          <h3 className="tk-chart-card__title">{t('views.dashboard.chartByMember')}</h3>
          {data.byMember.length === 0 ? (
            <p className="tk-chart-card__empty">{t('views.dashboard.noMembersData')}</p>
          ) : (
            <svg
              className="tk-chart-svg"
              viewBox={`0 0 360 ${memberChartHeight}`}
              role="img"
              aria-label={t('views.dashboard.chartByMember')}
            >
              {data.byMember.map((item, index) => {
                const y = index * 34 + 10
                const barWidth = Math.max(4, (item.totalCards / maxMemberCount) * 185)
                const doneWidth =
                  item.totalCards > 0 ? (item.completedCards / item.totalCards) * barWidth : 0
                return (
                  <g key={item.userId} transform={`translate(0, ${y})`}>
                    <text x="0" y="15" className="tk-chart-svg__label">
                      {truncateChartLabel(item.fullName || item.username)}
                    </text>
                    <rect x="128" y="4" width="185" height="14" rx="4" className="tk-chart-track" />
                    <rect
                      x="128"
                      y="4"
                      width={barWidth}
                      height="14"
                      rx="4"
                      className="tk-chart-fill--sky"
                    />
                    {doneWidth > 0 && (
                      <rect
                        x="128"
                        y="4"
                        width={doneWidth}
                        height="14"
                        rx="4"
                        className="tk-chart-fill--emerald"
                      />
                    )}
                    <text x="322" y="15" className="tk-chart-svg__count">
                      {item.totalCards}
                    </text>
                  </g>
                )
              })}
            </svg>
          )}
        </Card>

        <Card padding="md" className="tk-chart-card">
          <h3 className="tk-chart-card__title">{t('views.dashboard.chartByLabel')}</h3>
          {data.byLabel.length === 0 ? (
            <p className="tk-chart-card__empty">{t('views.dashboard.noLabelsData')}</p>
          ) : (
            <svg
              className="tk-chart-svg"
              viewBox={`0 0 360 ${labelChartHeight}`}
              role="img"
              aria-label={t('views.dashboard.chartByLabel')}
            >
              {data.byLabel.map((item, index) => {
                const y = index * 34 + 10
                const barWidth = Math.max(4, (item.totalCards / maxLabelCount) * 185)
                return (
                  <g key={item.labelId} transform={`translate(0, ${y})`}>
                    <text x="0" y="15" className="tk-chart-svg__label">
                      {truncateChartLabel(item.name || item.colorKey)}
                    </text>
                    <rect x="128" y="4" width="185" height="14" rx="4" className="tk-chart-track" />
                    <rect
                      x="128"
                      y="4"
                      width={barWidth}
                      height="14"
                      rx="4"
                      className={resolveChartFillClass(item.colorKey)}
                    />
                    <text x="322" y="15" className="tk-chart-svg__count">
                      {item.totalCards}
                    </text>
                  </g>
                )
              })}
            </svg>
          )}
        </Card>

        <Card padding="md" className="tk-chart-card">
          <h3 className="tk-chart-card__title">{t('views.dashboard.chartByDueStatus')}</h3>
          <div className="tk-donut-layout">
            <svg
              className="tk-donut-svg"
              viewBox="0 0 140 140"
              role="img"
              aria-label={t('views.dashboard.chartByDueStatus')}
            >
              <circle cx="70" cy="70" r={radius} className="tk-donut-track" />
              {donutTotal > 0 &&
                dueSlices.map(slice => {
                  if (slice.count <= 0) {
                    return null
                  }
                  const arcLength = (slice.count / donutTotal) * circumference
                  const offset = -accumulatedArc
                  accumulatedArc += arcLength
                  return (
                    <circle
                      key={slice.key}
                      cx="70"
                      cy="70"
                      r={radius}
                      className={`tk-donut-segment ${slice.colorClass}`}
                      strokeDasharray={`${arcLength} ${circumference}`}
                      strokeDashoffset={offset}
                      transform="rotate(-90 70 70)"
                    />
                  )
                })}
              <text x="70" y="68" textAnchor="middle" className="tk-donut-svg__total">
                {donutTotal}
              </text>
              <text x="70" y="84" textAnchor="middle" className="tk-donut-svg__caption">
                {t('views.dashboard.cardsUnit')}
              </text>
            </svg>

            <ul className="tk-donut-legend">
              {dueSlices.map(slice => (
                <li key={slice.key} className="tk-donut-legend__item">
                  <span className={`tk-donut-legend__dot ${slice.colorClass}`} aria-hidden="true" />
                  <span className="tk-donut-legend__label">{slice.label}</span>
                  <strong className="tk-donut-legend__count">{slice.count}</strong>
                </li>
              ))}
            </ul>
          </div>
        </Card>
      </div>
    </div>
  )
})
