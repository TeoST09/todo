import { memo, useMemo, useState } from 'react'
import { FiArrowDown, FiArrowUp, FiTable } from 'react-icons/fi'
import { Badge } from '@/components/General/Badge'
import { EmptyState } from '@/components/General/EmptyState'
import { useAppSelector, useTranslate } from '@/store/hooks'
import type {
  BoardTableViewProps,
  TableSortDirection,
  TableSortField
} from '@/types/viewsAndSearch'
import { resolveLabelColorClass } from '@/utils/kanbanPalette'
import { formatTableCustomFieldValue, sortTableRows } from '@/utils/viewsAndSearchHelpers'

export const BoardTableView = memo(
  ({ data, filteredCardIds, onOpenCard, showBoardColumn = false }: BoardTableViewProps) => {
    const { t } = useTranslate()
    const language = useAppSelector(state => state.ui.language)

    const [sortField, setSortField] = useState<TableSortField>('dueDate')
    const [sortDirection, setSortDirection] = useState<TableSortDirection>('asc')

    const sortedFieldDefs = useMemo(
      () => [...data.customFieldDefinitions].sort((left, right) => left.position - right.position),
      [data.customFieldDefinitions]
    )

    const visibleRows = useMemo(
      () =>
        filteredCardIds ? data.rows.filter(row => filteredCardIds.has(row.cardId)) : data.rows,
      [data.rows, filteredCardIds]
    )

    const sortedRows = useMemo(
      () => sortTableRows(visibleRows, sortField, sortDirection),
      [sortDirection, sortField, visibleRows]
    )

    const dateFormatter = useMemo(
      () =>
        new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'es-ES', {
          month: 'short',
          day: 'numeric',
          year: 'numeric'
        }),
      [language]
    )

    const handleToggleSort = (field: TableSortField) => {
      if (sortField === field) {
        setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'))
        return
      }
      setSortField(field)
      setSortDirection('asc')
    }

    const renderSortIcon = (field: TableSortField) => {
      if (sortField !== field) {
        return null
      }
      return sortDirection === 'asc' ? (
        <FiArrowUp aria-hidden="true" />
      ) : (
        <FiArrowDown aria-hidden="true" />
      )
    }

    if (sortedRows.length === 0) {
      return (
        <div className="tk-view-surface">
          <EmptyState
            icon={<FiTable />}
            title={t('views.table.emptyTitle')}
            description={t('views.table.emptyDescription')}
          />
        </div>
      )
    }

    return (
      <div className="tk-view-surface tk-table-view">
        <div className="tk-table-scroll">
          <table className="tk-data-table">
            <thead>
              <tr>
                <th>
                  <button
                    type="button"
                    className="tk-data-table__sort-btn"
                    onClick={() => handleToggleSort('title')}
                  >
                    <span>{t('views.table.colCard')}</span>
                    {renderSortIcon('title')}
                  </button>
                </th>
                {showBoardColumn && <th>{t('views.table.colBoard')}</th>}
                <th>
                  <button
                    type="button"
                    className="tk-data-table__sort-btn"
                    onClick={() => handleToggleSort('list')}
                  >
                    <span>{t('views.table.colList')}</span>
                    {renderSortIcon('list')}
                  </button>
                </th>
                <th>{t('views.table.colLabels')}</th>
                <th>{t('views.table.colMembers')}</th>
                <th>
                  <button
                    type="button"
                    className="tk-data-table__sort-btn"
                    onClick={() => handleToggleSort('dueDate')}
                  >
                    <span>{t('views.table.colDueDate')}</span>
                    {renderSortIcon('dueDate')}
                  </button>
                </th>
                <th>
                  <button
                    type="button"
                    className="tk-data-table__sort-btn"
                    onClick={() => handleToggleSort('votes')}
                  >
                    <span>{t('views.table.colVotes')}</span>
                    {renderSortIcon('votes')}
                  </button>
                </th>
                <th>
                  <button
                    type="button"
                    className="tk-data-table__sort-btn"
                    onClick={() => handleToggleSort('status')}
                  >
                    <span>{t('views.table.colStatus')}</span>
                    {renderSortIcon('status')}
                  </button>
                </th>
                {sortedFieldDefs.map(def => (
                  <th key={def.id}>{def.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sortedRows.map(row => (
                <tr key={row.cardId}>
                  <td>
                    <button
                      type="button"
                      className="tk-data-table__card-link"
                      onClick={() => onOpenCard(row.cardId, row.boardId)}
                    >
                      {row.title}
                    </button>
                  </td>
                  {showBoardColumn && <td>{row.boardTitle}</td>}
                  <td>
                    <Badge tone="neutral" size="sm">
                      {row.listTitle}
                    </Badge>
                  </td>
                  <td>
                    <div className="tk-data-table__chips">
                      {row.labels.length > 0 ? (
                        row.labels.map(label => (
                          <span
                            key={label.id}
                            className={`tk-label-chip ${resolveLabelColorClass(label.colorKey)}`}
                          >
                            {label.name || label.colorKey}
                          </span>
                        ))
                      ) : (
                        <span className="tk-data-table__muted">—</span>
                      )}
                    </div>
                  </td>
                  <td>
                    {row.members.length > 0 ? (
                      <span className="tk-data-table__members">
                        {row.members.map(member => member.fullName || member.username).join(', ')}
                      </span>
                    ) : (
                      <span className="tk-data-table__muted">—</span>
                    )}
                  </td>
                  <td>
                    {row.dueDate ? (
                      dateFormatter.format(new Date(row.dueDate))
                    ) : (
                      <span className="tk-data-table__muted">—</span>
                    )}
                  </td>
                  <td>{row.votesCount}</td>
                  <td>
                    <Badge tone={row.isDone ? 'success' : 'brand'} size="sm">
                      {row.isDone ? t('views.statusDone') : t('views.statusActive')}
                    </Badge>
                  </td>
                  {sortedFieldDefs.map(def => {
                    const value = row.customFields.find(item => item.fieldId === def.id)
                    return (
                      <td key={def.id}>
                        {formatTableCustomFieldValue(
                          value,
                          t('common.yes'),
                          t('common.no'),
                          language
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    )
  }
)
