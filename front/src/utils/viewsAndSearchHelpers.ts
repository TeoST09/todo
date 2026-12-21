import type {
  BoardFullListItem,
  CustomFieldDefinitionItem,
  KanbanBoardFilterState
} from '@/types/kanban'
import type {
  BoardViewPayloadData,
  BoardViewType,
  CalendarDayCell,
  CalendarDisplayMode,
  CalendarViewData,
  CalendarViewItem,
  DashboardDueStatusStats,
  DashboardLabelStat,
  DashboardListStat,
  DashboardMemberStat,
  DashboardViewData,
  LocalBoardCardFilterContext,
  MapProjectedPin,
  MapViewData,
  MapViewItem,
  TableSortDirection,
  TableSortField,
  TableViewData,
  TableViewRowItem,
  TimelineGroup,
  TimelineGroupedResult,
  TimelineViewData,
  TimelineViewItem,
  ViewCustomFieldValue,
  ViewDateRangeInput
} from '@/types/viewsAndSearch'
import type { BoardLabelItem, BoardMemberItem } from '@/types/workspace'
import type { LanguageCode } from '@/types/ui'

const msPerDay = 24 * 60 * 60 * 1000

const activityWindowMsMap: Record<string, number> = {
  '24h': msPerDay,
  '7d': 7 * msPerDay,
  '30d': 30 * msPerDay
}

export const countActiveBoardFilters = (filters: KanbanBoardFilterState): number => {
  let count = 0
  if (filters.query.trim()) {
    count += 1
  }
  if (filters.labelId) {
    count += 1
  }
  if (filters.memberId) {
    count += 1
  }
  if (filters.dueFilter !== 'all') {
    count += 1
  }
  if (filters.activityWindow !== 'all') {
    count += 1
  }
  if (filters.onlyMine) {
    count += 1
  }
  if (filters.onlyTemplates) {
    count += 1
  }
  return count
}

export const matchesBoardCardFilters = ({
  card,
  filters,
  currentUserId,
  nowMs
}: LocalBoardCardFilterContext): boolean => {
  const queryLower = filters.query.trim().toLowerCase()
  if (queryLower) {
    const inTitle = card.title.toLowerCase().includes(queryLower)
    const inDesc = (card.description ?? '').toLowerCase().includes(queryLower)
    if (!inTitle && !inDesc) {
      return false
    }
  }

  if (filters.labelId && !card.labelIds.includes(filters.labelId)) {
    return false
  }

  if (filters.memberId && !card.members.some(member => member.userId === filters.memberId)) {
    return false
  }

  if (filters.onlyMine) {
    if (!currentUserId || !card.members.some(member => member.userId === currentUserId)) {
      return false
    }
  }

  if (filters.onlyTemplates && card.cardType !== 'template') {
    return false
  }

  if (filters.dueFilter !== 'all') {
    const dueMs = card.dueDate ? new Date(card.dueDate).getTime() : NaN
    const todayStart = new Date(nowMs)
    todayStart.setHours(0, 0, 0, 0)
    const todayEnd = new Date(todayStart)
    todayEnd.setHours(23, 59, 59, 999)
    const weekEnd = new Date(todayStart.getTime() + 7 * msPerDay)

    if (filters.dueFilter === 'none') {
      if (card.dueDate) {
        return false
      }
    } else if (filters.dueFilter === 'overdue') {
      if (!card.dueDate || card.isDone || Number.isNaN(dueMs) || dueMs >= nowMs) {
        return false
      }
    } else if (filters.dueFilter === 'today') {
      if (
        !card.dueDate ||
        Number.isNaN(dueMs) ||
        dueMs < todayStart.getTime() ||
        dueMs > todayEnd.getTime()
      ) {
        return false
      }
    } else if (filters.dueFilter === 'week') {
      if (
        !card.dueDate ||
        Number.isNaN(dueMs) ||
        dueMs < todayStart.getTime() ||
        dueMs > weekEnd.getTime()
      ) {
        return false
      }
    }
  }

  if (filters.activityWindow !== 'all') {
    const maxAgeMs = activityWindowMsMap[filters.activityWindow]
    const updatedMs = new Date(card.updatedAt).getTime()
    if (Number.isNaN(updatedMs) || nowMs - updatedMs > maxAgeMs) {
      return false
    }
  }

  return true
}

export const toIsoDateKey = (value: Date | string): string => {
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) {
    return ''
  }
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export const toNoonIsoFromDateKey = (dateKey: string): string => {
  const [year, month, day] = dateKey.split('-').map(Number)
  const localNoon = new Date(year, (month || 1) - 1, day || 1, 12, 0, 0, 0)
  return localNoon.toISOString()
}

export const getCalendarRangeParams = (
  anchorDate: Date,
  displayMode: CalendarDisplayMode
): ViewDateRangeInput => {
  if (displayMode === 'week') {
    const start = new Date(anchorDate)
    const weekday = (start.getDay() + 6) % 7
    start.setDate(start.getDate() - weekday)
    start.setHours(0, 0, 0, 0)
    const end = new Date(start)
    end.setDate(end.getDate() + 6)
    end.setHours(23, 59, 59, 999)
    return {
      from: start.toISOString(),
      to: end.toISOString()
    }
  }

  const monthStart = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1)
  const startOffset = (monthStart.getDay() + 6) % 7
  const gridStart = new Date(monthStart)
  gridStart.setDate(gridStart.getDate() - startOffset)
  gridStart.setHours(0, 0, 0, 0)

  const gridEnd = new Date(gridStart)
  gridEnd.setDate(gridEnd.getDate() + 41)
  gridEnd.setHours(23, 59, 59, 999)

  return {
    from: gridStart.toISOString(),
    to: gridEnd.toISOString()
  }
}

export const buildCalendarCells = (
  anchorDate: Date,
  displayMode: CalendarDisplayMode,
  items: CalendarViewItem[]
): CalendarDayCell[] => {
  const todayKey = toIsoDateKey(new Date())
  const itemsByDate = new Map<string, CalendarViewItem[]>()

  for (const item of items) {
    const key = toIsoDateKey(item.dueDate)
    if (!key) {
      continue
    }
    const bucket = itemsByDate.get(key)
    if (bucket) {
      bucket.push(item)
    } else {
      itemsByDate.set(key, [item])
    }
  }

  const cells: CalendarDayCell[] = []

  if (displayMode === 'week') {
    const start = new Date(anchorDate)
    const weekday = (start.getDay() + 6) % 7
    start.setDate(start.getDate() - weekday)
    for (let offset = 0; offset < 7; offset += 1) {
      const current = new Date(start)
      current.setDate(start.getDate() + offset)
      const isoDate = toIsoDateKey(current)
      cells.push({
        isoDate,
        dayNumber: current.getDate(),
        inCurrentMonth: current.getMonth() === anchorDate.getMonth(),
        isToday: isoDate === todayKey,
        items: itemsByDate.get(isoDate) ?? []
      })
    }
    return cells
  }

  const monthStart = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1)
  const startOffset = (monthStart.getDay() + 6) % 7
  const gridStart = new Date(monthStart)
  gridStart.setDate(gridStart.getDate() - startOffset)

  for (let offset = 0; offset < 42; offset += 1) {
    const current = new Date(gridStart)
    current.setDate(gridStart.getDate() + offset)
    const isoDate = toIsoDateKey(current)
    cells.push({
      isoDate,
      dayNumber: current.getDate(),
      inCurrentMonth: current.getMonth() === anchorDate.getMonth(),
      isToday: isoDate === todayKey,
      items: itemsByDate.get(isoDate) ?? []
    })
  }

  return cells
}

export const groupTimelineItemsByMonth = (
  items: TimelineViewItem[],
  language: LanguageCode
): TimelineGroupedResult => {
  const scheduled: TimelineViewItem[] = []
  const unscheduled: TimelineViewItem[] = []

  for (const item of items) {
    if (item.startDate || item.dueDate) {
      scheduled.push(item)
    } else {
      unscheduled.push(item)
    }
  }

  scheduled.sort((left, right) => {
    const leftDate = left.startDate ?? left.dueDate ?? ''
    const rightDate = right.startDate ?? right.dueDate ?? ''
    return leftDate.localeCompare(rightDate)
  })

  const locale = language === 'en' ? 'en-US' : 'es-ES'
  const formatter = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric'
  })

  const groupsMap = new Map<string, TimelineGroup>()
  for (const item of scheduled) {
    const anchorIso = item.startDate ?? item.dueDate
    const parsed = anchorIso ? new Date(anchorIso) : null
    if (!parsed || Number.isNaN(parsed.getTime())) {
      unscheduled.push(item)
      continue
    }
    const key = `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}`
    const existing = groupsMap.get(key)
    if (existing) {
      existing.items.push(item)
    } else {
      const rawLabel = formatter.format(parsed)
      const label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1)
      groupsMap.set(key, {
        key,
        label,
        items: [item]
      })
    }
  }

  return {
    groups: Array.from(groupsMap.values()),
    unscheduled
  }
}

export const sortTableRows = (
  rows: TableViewRowItem[],
  sortField: TableSortField,
  sortDirection: TableSortDirection
): TableViewRowItem[] => {
  const factor = sortDirection === 'asc' ? 1 : -1
  return [...rows].sort((left, right) => {
    if (sortField === 'title') {
      return left.title.localeCompare(right.title) * factor
    }
    if (sortField === 'list') {
      return left.listTitle.localeCompare(right.listTitle) * factor
    }
    if (sortField === 'votes') {
      return (left.votesCount - right.votesCount) * factor
    }
    if (sortField === 'status') {
      return (Number(left.isDone) - Number(right.isDone)) * factor
    }
    const leftTime = left.dueDate ? new Date(left.dueDate).getTime() : Number.MAX_SAFE_INTEGER
    const rightTime = right.dueDate ? new Date(right.dueDate).getTime() : Number.MAX_SAFE_INTEGER
    return (leftTime - rightTime) * factor
  })
}

export const formatTableCustomFieldValue = (
  value: ViewCustomFieldValue | undefined,
  yesLabel: string,
  noLabel: string,
  language: LanguageCode
): string => {
  if (!value) {
    return '—'
  }
  if (value.fieldType === 'checkbox') {
    if (value.valueBoolean === null) {
      return '—'
    }
    return value.valueBoolean ? yesLabel : noLabel
  }
  if (value.fieldType === 'number') {
    return value.valueNumber !== null ? String(value.valueNumber) : '—'
  }
  if (value.fieldType === 'date') {
    if (!value.valueDate) {
      return '—'
    }
    const parsed = new Date(value.valueDate)
    if (Number.isNaN(parsed.getTime())) {
      return '—'
    }
    return new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'es-ES', {
      month: 'short',
      day: 'numeric'
    }).format(parsed)
  }
  return value.valueText && value.valueText.trim() ? value.valueText : '—'
}

export const projectMapPins = (items: MapViewItem[]): MapProjectedPin[] => {
  return items.map(item => {
    const clampedLng = Math.max(-180, Math.min(180, item.locationLng))
    const clampedLat = Math.max(-85, Math.min(85, item.locationLat))
    const xPercent = ((clampedLng + 180) / 360) * 100
    const yPercent = ((90 - clampedLat) / 180) * 100
    return {
      item,
      xPercent: Math.max(4, Math.min(96, xPercent)),
      yPercent: Math.max(6, Math.min(94, yPercent))
    }
  })
}

export const buildLocalBoardViewData = (
  viewType: BoardViewType,
  boardId: string,
  boardTitle: string,
  lists: BoardFullListItem[],
  labels: BoardLabelItem[],
  customFields: CustomFieldDefinitionItem[],
  members: BoardMemberItem[]
): BoardViewPayloadData => {
  const labelsById = new Map(labels.map(label => [label.id, label]))

  if (viewType === 'timeline') {
    const items: TimelineViewItem[] = lists.flatMap(list =>
      list.cards.map(card => ({
        cardId: card.id,
        boardId,
        listId: list.id,
        listTitle: list.title,
        title: card.title,
        startDate: card.startDate,
        dueDate: card.dueDate,
        isDone: card.isDone,
        labels: card.labelIds
          .map(id => labelsById.get(id))
          .filter((item): item is BoardLabelItem => Boolean(item))
          .map(item => ({ id: item.id, name: item.name, colorKey: item.colorKey })),
        members: card.members
      }))
    )
    const data: TimelineViewData = { items }
    return data
  }

  if (viewType === 'calendar') {
    const items: CalendarViewItem[] = lists.flatMap(list =>
      list.cards
        .filter(card => Boolean(card.dueDate))
        .map(card => ({
          itemType: 'card' as const,
          id: card.id,
          cardId: card.id,
          boardId,
          boardTitle,
          listId: list.id,
          listTitle: list.title,
          checklistId: null,
          checklistTitle: null,
          title: card.title,
          startDate: card.startDate,
          dueDate: card.dueDate as string,
          isDone: card.isDone,
          assigneeId: null,
          labels: card.labelIds
            .map(id => labelsById.get(id))
            .filter((item): item is BoardLabelItem => Boolean(item))
            .map(item => ({ id: item.id, name: item.name, colorKey: item.colorKey })),
          members: card.members
        }))
    )
    const data: CalendarViewData = {
      items,
      cardsCount: items.length,
      checklistItemsCount: 0
    }
    return data
  }

  if (viewType === 'table') {
    const definitionsMap = new Map(customFields.map(field => [field.id, field]))
    const rows: TableViewRowItem[] = lists.flatMap(list =>
      list.cards.map(card => ({
        cardId: card.id,
        boardId,
        boardTitle,
        listId: list.id,
        listTitle: list.title,
        title: card.title,
        isDone: card.isDone,
        startDate: card.startDate,
        dueDate: card.dueDate,
        votesCount: card.counters.votesCount,
        labels: card.labelIds
          .map(id => labelsById.get(id))
          .filter((item): item is BoardLabelItem => Boolean(item))
          .map(item => ({ id: item.id, name: item.name, colorKey: item.colorKey })),
        members: card.members,
        customFields: card.customFieldValues.map(val => {
          const def = definitionsMap.get(val.fieldId)
          return {
            fieldId: val.fieldId,
            fieldName: def?.name ?? val.fieldId,
            fieldType: val.fieldType,
            valueText: val.valueText,
            valueNumber: val.valueNumber,
            valueDate: val.valueDate,
            valueBoolean: val.valueBoolean
          }
        }),
        updatedAt: card.updatedAt
      }))
    )
    const data: TableViewData = {
      rows,
      customFieldDefinitions: customFields.map(field => ({
        id: field.id,
        boardId: field.boardId,
        name: field.name,
        fieldType: field.fieldType,
        options: field.options,
        showOnFront: field.showOnFront,
        position: field.position
      }))
    }
    return data
  }

  if (viewType === 'map') {
    const items: MapViewItem[] = lists.flatMap(list =>
      list.cards
        .filter(card => card.locationLat !== null && card.locationLng !== null)
        .map(card => ({
          cardId: card.id,
          boardId,
          listId: list.id,
          listTitle: list.title,
          title: card.title,
          locationName: card.locationName,
          locationLat: card.locationLat as number,
          locationLng: card.locationLng as number,
          dueDate: card.dueDate,
          isDone: card.isDone,
          labels: card.labelIds
            .map(id => labelsById.get(id))
            .filter((item): item is BoardLabelItem => Boolean(item))
            .map(item => ({ id: item.id, name: item.name, colorKey: item.colorKey }))
        }))
    )
    const data: MapViewData = { items }
    return data
  }

  const nowMs = Date.now()
  const dueSoonThresholdMs = nowMs + 48 * 60 * 60 * 1000
  const byDueStatus: DashboardDueStatusStats = {
    overdue: 0,
    dueSoon: 0,
    upcoming: 0,
    completed: 0,
    noDueDate: 0
  }
  const byList: DashboardListStat[] = []
  const memberStatsMap = new Map<string, DashboardMemberStat>()
  const labelStatsMap = new Map<string, DashboardLabelStat>()

  let totalCards = 0
  let completedCards = 0

  for (const list of lists) {
    let listCompleted = 0
    for (const card of list.cards) {
      totalCards += 1
      if (card.isDone) {
        completedCards += 1
        listCompleted += 1
        byDueStatus.completed += 1
      } else if (!card.dueDate) {
        byDueStatus.noDueDate += 1
      } else {
        const dueMs = new Date(card.dueDate).getTime()
        if (dueMs < nowMs) {
          byDueStatus.overdue += 1
        } else if (dueMs <= dueSoonThresholdMs) {
          byDueStatus.dueSoon += 1
        } else {
          byDueStatus.upcoming += 1
        }
      }

      for (const member of card.members) {
        const existing = memberStatsMap.get(member.userId)
        if (existing) {
          existing.totalCards += 1
          if (card.isDone) {
            existing.completedCards += 1
          }
        } else {
          memberStatsMap.set(member.userId, {
            userId: member.userId,
            username: member.username,
            fullName: member.fullName,
            avatarUrl: member.avatarUrl,
            totalCards: 1,
            completedCards: card.isDone ? 1 : 0
          })
        }
      }

      for (const labelId of card.labelIds) {
        const label = labelsById.get(labelId)
        if (!label) {
          continue
        }
        const existing = labelStatsMap.get(label.id)
        if (existing) {
          existing.totalCards += 1
        } else {
          labelStatsMap.set(label.id, {
            labelId: label.id,
            name: label.name,
            colorKey: label.colorKey,
            totalCards: 1
          })
        }
      }
    }

    byList.push({
      listId: list.id,
      listTitle: list.title,
      totalCards: list.cards.length,
      completedCards: listCompleted
    })
  }

  const data: DashboardViewData = {
    totals: {
      totalCards,
      completedCards,
      activeCards: totalCards - completedCards,
      listsCount: lists.length,
      membersCount: members.length
    },
    byList,
    byMember: Array.from(memberStatsMap.values()),
    byLabel: Array.from(labelStatsMap.values()),
    byDueStatus
  }
  return data
}
