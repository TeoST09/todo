import { memo } from 'react'
import { Btn } from '@/components/General/Btn'
import { useTranslate } from '@/store/hooks'
import type { BoardActivityWindow, BoardDueFilter } from '@/types/kanban'
import type { BoardFilterBarProps } from '@/types/viewsAndSearch'

export const BoardFilterBar = memo(
  ({
    filters,
    labels,
    members,
    activeFiltersCount,
    canFilterMine,
    onChangeFilters,
    onClearFilters
  }: BoardFilterBarProps) => {
    const { t } = useTranslate()

    return (
      <div className="tk-board-filterbar" role="region" aria-label={t('kanban.header.filter')}>
        <input
          type="search"
          className="tk-board-filterbar__search"
          placeholder={t('kanban.filter.searchPlaceholder')}
          aria-label={t('kanban.filter.searchPlaceholder')}
          value={filters.query}
          onChange={event => onChangeFilters({ ...filters, query: event.target.value })}
        />

        <select
          className="tk-board-filterbar__select"
          aria-label={t('kanban.menu.labels')}
          value={filters.labelId ?? ''}
          onChange={event =>
            onChangeFilters({
              ...filters,
              labelId: event.target.value || null
            })
          }
        >
          <option value="">{t('kanban.filter.allLabels')}</option>
          {labels.map(label => (
            <option key={label.id} value={label.id}>
              {label.name || t(`kanban.labelColor.${label.colorKey}`)}
            </option>
          ))}
        </select>

        <select
          className="tk-board-filterbar__select"
          aria-label={t('kanban.filter.memberAria')}
          value={filters.memberId ?? ''}
          onChange={event =>
            onChangeFilters({
              ...filters,
              memberId: event.target.value || null
            })
          }
        >
          <option value="">{t('kanban.filter.allMembers')}</option>
          {members.map(member => (
            <option key={member.userId} value={member.userId}>
              {member.fullName || member.username}
            </option>
          ))}
        </select>

        <select
          className="tk-board-filterbar__select"
          aria-label={t('kanban.filter.dueAria')}
          value={filters.dueFilter}
          onChange={event =>
            onChangeFilters({
              ...filters,
              dueFilter: event.target.value as BoardDueFilter
            })
          }
        >
          <option value="all">{t('kanban.filter.dueAll')}</option>
          <option value="overdue">{t('kanban.filter.dueOverdue')}</option>
          <option value="today">{t('kanban.filter.dueToday')}</option>
          <option value="week">{t('kanban.filter.dueWeek')}</option>
          <option value="none">{t('kanban.filter.dueNone')}</option>
        </select>

        <select
          className="tk-board-filterbar__select"
          aria-label={t('kanban.filter.activityAria')}
          value={filters.activityWindow}
          onChange={event =>
            onChangeFilters({
              ...filters,
              activityWindow: event.target.value as BoardActivityWindow
            })
          }
        >
          <option value="all">{t('kanban.filter.activityAll')}</option>
          <option value="24h">{t('kanban.filter.activity24h')}</option>
          <option value="7d">{t('kanban.filter.activity7d')}</option>
          <option value="30d">{t('kanban.filter.activity30d')}</option>
        </select>

        {canFilterMine && (
          <label className="tk-board-filterbar__toggle">
            <input
              type="checkbox"
              checked={filters.onlyMine}
              onChange={event =>
                onChangeFilters({
                  ...filters,
                  onlyMine: event.target.checked
                })
              }
            />
            <span>{t('kanban.filter.onlyMine')}</span>
          </label>
        )}

        <label className="tk-board-filterbar__toggle">
          <input
            type="checkbox"
            checked={filters.onlyTemplates}
            onChange={event =>
              onChangeFilters({
                ...filters,
                onlyTemplates: event.target.checked
              })
            }
          />
          <span>{t('kanban.filter.onlyTemplates')}</span>
        </label>

        {activeFiltersCount > 0 && (
          <Btn variant="ghost" size="sm" onClick={onClearFilters}>
            {t('kanban.filter.clear')}
          </Btn>
        )}
      </div>
    )
  }
)
