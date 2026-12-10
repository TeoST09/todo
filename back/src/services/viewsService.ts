import { getPool } from '@/db/pool'
import { toIsoDateString } from '@/services/authService'
import {
  buildInPlaceholders,
  parseCustomFieldOptions,
  toNullableNumber
} from '@/services/listService'
import { evaluateFeatureAccess } from '@/services/planService'
import type { AuthUser } from '@/types/auth'
import type { PlanFeatureKey, PlanTier } from '@/types/plan'
import type {
  AccessibleBoardIdRow,
  BoardCustomFieldsBundle,
  BoardViewResponse,
  BoardViewType,
  CalendarChecklistItemRow,
  CalendarViewData,
  CalendarViewItem,
  CardLabelJoinRow,
  CardMemberJoinRow,
  CardVotesCountRow,
  CountResultRow,
  DashboardDueSummaryRow,
  DashboardLabelStatRow,
  DashboardListStatRow,
  DashboardMemberStatRow,
  DashboardViewData,
  MapViewData,
  MapViewItem,
  ResolvedPremiumViewAccess,
  TableViewData,
  TableViewRowItem,
  TimelineViewData,
  TimelineViewItem,
  ViewCardLabelBadge,
  ViewCardMemberBadge,
  ViewCustomFieldDefRow,
  ViewCustomFieldDefinition,
  ViewCustomFieldValRow,
  ViewCustomFieldValue,
  ViewDateRangeInput,
  ViewCardRow,
  ViewsServiceDependencies,
  WorkspaceViewResponse,
  WorkspaceViewType
} from '@/types/searchAndViews'
import type { QueryExecutor, SqlParamValue } from '@/types/workspace'
import { assertBoardAccess, assertWorkspaceAccess } from '@/utils/accessControl'
import { AppError } from '@/utils/appError'

const maxViewCards = 500
const maxViewBoards = 200
const maxDashboardGroups = 200
const maxCustomFieldDefs = 200

const featureKeyByBoardView: Record<BoardViewType, PlanFeatureKey> = {
  timeline: 'timelineView',
  calendar: 'calendarView',
  table: 'tableView',
  dashboard: 'dashboardView',
  map: 'mapView'
}

const resolvePremiumViewAccess = (
  planTier: PlanTier,
  previousPlanTier: PlanTier | null,
  featureKey: PlanFeatureKey
): ResolvedPremiumViewAccess => {
  const access = evaluateFeatureAccess(planTier, featureKey, {
    previousPlanTier
  })

  if (access.allowed) {
    return { accessMode: 'full', requiredPlan: null }
  }

  if (access.readOnly) {
    return { accessMode: 'read_only', requiredPlan: access.requiredPlan }
  }

  throw new AppError({
    statusCode: 403,
    code: 'PLAN_UPGRADE_REQUIRED',
    message: 'Esta vista avanzada requiere el plan Premium o superior.',
    requiredPlan: 'premium'
  })
}

const toNullableSqlDate = (value?: string): Date | null => {
  if (!value) {
    return null
  }
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError({
      statusCode: 400,
      code: 'INVALID_DATE_RANGE',
      message: 'El rango de fechas proporcionado no es válido.'
    })
  }
  return parsed
}

const batchLoadCardLabels = async (
  cardIds: string[],
  executor: QueryExecutor
): Promise<Map<string, ViewCardLabelBadge[]>> => {
  const map = new Map<string, ViewCardLabelBadge[]>()
  if (cardIds.length === 0) {
    return map
  }
  const maxRows = Math.min(cardIds.length * 20, 5000)
  const [rows] = await executor.execute<CardLabelJoinRow[]>(
    `SELECT cl.card_id, lb.id AS label_id, lb.name, lb.color_key
     FROM card_labels cl
     INNER JOIN labels lb ON lb.id = cl.label_id
     WHERE cl.card_id IN (${buildInPlaceholders(cardIds.length)})
     LIMIT ${maxRows}`,
    cardIds
  )
  for (const row of rows) {
    const list = map.get(row.card_id) ?? []
    list.push({ id: row.label_id, name: row.name, colorKey: row.color_key })
    map.set(row.card_id, list)
  }
  return map
}

const batchLoadCardMembers = async (
  cardIds: string[],
  executor: QueryExecutor
): Promise<Map<string, ViewCardMemberBadge[]>> => {
  const map = new Map<string, ViewCardMemberBadge[]>()
  if (cardIds.length === 0) {
    return map
  }
  const maxRows = Math.min(cardIds.length * 20, 5000)
  const [rows] = await executor.execute<CardMemberJoinRow[]>(
    `SELECT cm.card_id, u.id AS user_id, u.username, u.full_name, u.avatar_url
     FROM card_members cm
     INNER JOIN users u ON u.id = cm.user_id
     WHERE cm.card_id IN (${buildInPlaceholders(cardIds.length)})
     LIMIT ${maxRows}`,
    cardIds
  )
  for (const row of rows) {
    const list = map.get(row.card_id) ?? []
    list.push({
      userId: row.user_id,
      username: row.username,
      fullName: row.full_name,
      avatarUrl: row.avatar_url
    })
    map.set(row.card_id, list)
  }
  return map
}

const batchLoadCardVotes = async (
  cardIds: string[],
  executor: QueryExecutor
): Promise<Map<string, number>> => {
  const map = new Map<string, number>()
  if (cardIds.length === 0) {
    return map
  }
  const [rows] = await executor.execute<CardVotesCountRow[]>(
    `SELECT card_id, COUNT(*) AS votes_count
     FROM card_votes
     WHERE card_id IN (${buildInPlaceholders(cardIds.length)})
     GROUP BY card_id
     LIMIT ${cardIds.length}`,
    cardIds
  )
  for (const row of rows) {
    map.set(row.card_id, Number(row.votes_count ?? 0))
  }
  return map
}

const batchLoadCustomFieldsForBoards = async (
  boardIds: string[],
  cardIds: string[],
  executor: QueryExecutor
): Promise<BoardCustomFieldsBundle> => {
  const valuesByCard = new Map<string, ViewCustomFieldValue[]>()
  if (boardIds.length === 0) {
    return { definitions: [], valuesByCard }
  }

  const [defRows] = await executor.execute<ViewCustomFieldDefRow[]>(
    `SELECT id, board_id, name, field_type, options_json, show_on_front, position
     FROM custom_field_definitions
     WHERE board_id IN (${buildInPlaceholders(boardIds.length)})
     ORDER BY position ASC
     LIMIT ${maxCustomFieldDefs}`,
    boardIds
  )

  const definitions: ViewCustomFieldDefinition[] = defRows.map(row => ({
    id: row.id,
    boardId: row.board_id,
    name: row.name,
    fieldType: row.field_type,
    options: parseCustomFieldOptions(row.options_json),
    showOnFront: row.show_on_front === 1,
    position: Number(row.position)
  }))

  if (cardIds.length === 0 || definitions.length === 0) {
    return { definitions, valuesByCard }
  }

  const maxValRows = Math.min(cardIds.length * 30, 10000)
  const [valRows] = await executor.execute<ViewCustomFieldValRow[]>(
    `SELECT cfv.card_id, cfv.field_id, cfd.name AS field_name, cfd.field_type,
            cfv.value_text, cfv.value_number, cfv.value_date, cfv.value_boolean
     FROM custom_field_values cfv
     INNER JOIN custom_field_definitions cfd ON cfd.id = cfv.field_id
     WHERE cfv.card_id IN (${buildInPlaceholders(cardIds.length)})
     LIMIT ${maxValRows}`,
    cardIds
  )

  for (const row of valRows) {
    const list = valuesByCard.get(row.card_id) ?? []
    list.push({
      fieldId: row.field_id,
      fieldName: row.field_name,
      fieldType: row.field_type,
      valueText: row.value_text,
      valueNumber: toNullableNumber(row.value_number),
      valueDate: row.value_date ? toIsoDateString(row.value_date) : null,
      valueBoolean: row.value_boolean === null ? null : row.value_boolean === 1
    })
    valuesByCard.set(row.card_id, list)
  }

  return { definitions, valuesByCard }
}

const buildTimelineData = async (
  boardId: string,
  executor: QueryExecutor
): Promise<TimelineViewData> => {
  const [cardRows] = await executor.execute<ViewCardRow[]>(
    `SELECT c.id, c.board_id, b.title AS board_title, c.list_id, l.title AS list_title,
            c.title, c.is_done, c.start_date, c.due_date,
            c.location_name, c.location_lat, c.location_lng, c.updated_at
     FROM cards c
     INNER JOIN lists l ON l.id = c.list_id
     INNER JOIN boards b ON b.id = c.board_id
     WHERE c.board_id = ?
       AND c.is_archived = 0
       AND l.is_archived = 0
       AND (c.start_date IS NOT NULL OR c.due_date IS NOT NULL)
     ORDER BY COALESCE(c.start_date, c.due_date) ASC, c.position ASC
     LIMIT ${maxViewCards}`,
    [boardId]
  )

  const cardIds = cardRows.map(row => row.id)
  const [labelsMap, membersMap] = await Promise.all([
    batchLoadCardLabels(cardIds, executor),
    batchLoadCardMembers(cardIds, executor)
  ])

  const items: TimelineViewItem[] = cardRows.map(row => ({
    cardId: row.id,
    boardId: row.board_id,
    listId: row.list_id,
    listTitle: row.list_title,
    title: row.title,
    startDate: row.start_date ? toIsoDateString(row.start_date) : null,
    dueDate: row.due_date ? toIsoDateString(row.due_date) : null,
    isDone: row.is_done === 1,
    labels: labelsMap.get(row.id) ?? [],
    members: membersMap.get(row.id) ?? []
  }))

  return { items }
}

const buildCalendarDataForBoards = async (
  boardIds: string[],
  range: ViewDateRangeInput | undefined,
  executor: QueryExecutor
): Promise<CalendarViewData> => {
  if (boardIds.length === 0) {
    return { items: [], cardsCount: 0, checklistItemsCount: 0 }
  }

  const fromDate = toNullableSqlDate(range?.from)
  const toDate = toNullableSqlDate(range?.to)
  const boardPlaceholders = buildInPlaceholders(boardIds.length)

  const cardWhere: string[] = [
    `c.board_id IN (${boardPlaceholders})`,
    'c.is_archived = 0',
    'l.is_archived = 0',
    'c.due_date IS NOT NULL'
  ]
  const cardParams: SqlParamValue[] = [...boardIds]
  if (fromDate) {
    cardWhere.push('c.due_date >= ?')
    cardParams.push(fromDate)
  }
  if (toDate) {
    cardWhere.push('c.due_date <= ?')
    cardParams.push(toDate)
  }

  const [cardRows] = await executor.execute<ViewCardRow[]>(
    `SELECT c.id, c.board_id, b.title AS board_title, c.list_id, l.title AS list_title,
            c.title, c.is_done, c.start_date, c.due_date,
            c.location_name, c.location_lat, c.location_lng, c.updated_at
     FROM cards c
     INNER JOIN lists l ON l.id = c.list_id
     INNER JOIN boards b ON b.id = c.board_id
     WHERE ${cardWhere.join(' AND ')}
     ORDER BY c.due_date ASC
     LIMIT ${maxViewCards}`,
    cardParams
  )

  const itemWhere: string[] = [
    `c.board_id IN (${boardPlaceholders})`,
    'c.is_archived = 0',
    'l.is_archived = 0',
    'ci.due_date IS NOT NULL'
  ]
  const itemParams: SqlParamValue[] = [...boardIds]
  if (fromDate) {
    itemWhere.push('ci.due_date >= ?')
    itemParams.push(fromDate)
  }
  if (toDate) {
    itemWhere.push('ci.due_date <= ?')
    itemParams.push(toDate)
  }

  const [checklistItemRows] = await executor.execute<CalendarChecklistItemRow[]>(
    `SELECT ci.id, ci.checklist_id, ch.title AS checklist_title, ch.card_id,
            c.board_id, b.title AS board_title, c.list_id, l.title AS list_title,
            ci.title, ci.is_completed, ci.assignee_id, ci.due_date
     FROM checklist_items ci
     INNER JOIN checklists ch ON ch.id = ci.checklist_id
     INNER JOIN cards c ON c.id = ch.card_id
     INNER JOIN lists l ON l.id = c.list_id
     INNER JOIN boards b ON b.id = c.board_id
     WHERE ${itemWhere.join(' AND ')}
     ORDER BY ci.due_date ASC
     LIMIT ${maxViewCards}`,
    itemParams
  )

  const allCardIds = Array.from(
    new Set([...cardRows.map(row => row.id), ...checklistItemRows.map(row => row.card_id)])
  )
  const [labelsMap, membersMap] = await Promise.all([
    batchLoadCardLabels(allCardIds, executor),
    batchLoadCardMembers(allCardIds, executor)
  ])

  const cardItems: CalendarViewItem[] = cardRows.map(row => ({
    itemType: 'card',
    id: row.id,
    cardId: row.id,
    boardId: row.board_id,
    boardTitle: row.board_title,
    listId: row.list_id,
    listTitle: row.list_title,
    checklistId: null,
    checklistTitle: null,
    title: row.title,
    startDate: row.start_date ? toIsoDateString(row.start_date) : null,
    dueDate: toIsoDateString(row.due_date as Date | string),
    isDone: row.is_done === 1,
    assigneeId: null,
    labels: labelsMap.get(row.id) ?? [],
    members: membersMap.get(row.id) ?? []
  }))

  const checklistItems: CalendarViewItem[] = checklistItemRows.map(row => ({
    itemType: 'checklist_item',
    id: row.id,
    cardId: row.card_id,
    boardId: row.board_id,
    boardTitle: row.board_title,
    listId: row.list_id,
    listTitle: row.list_title,
    checklistId: row.checklist_id,
    checklistTitle: row.checklist_title,
    title: row.title,
    startDate: null,
    dueDate: toIsoDateString(row.due_date),
    isDone: row.is_completed === 1,
    assigneeId: row.assignee_id,
    labels: labelsMap.get(row.card_id) ?? [],
    members: membersMap.get(row.card_id) ?? []
  }))

  const combined = [...cardItems, ...checklistItems].sort(
    (a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime()
  )

  return {
    items: combined,
    cardsCount: cardItems.length,
    checklistItemsCount: checklistItems.length
  }
}

const buildTableDataForBoards = async (
  boardIds: string[],
  executor: QueryExecutor
): Promise<TableViewData> => {
  if (boardIds.length === 0) {
    return { rows: [], customFieldDefinitions: [] }
  }

  const [cardRows] = await executor.execute<ViewCardRow[]>(
    `SELECT c.id, c.board_id, b.title AS board_title, c.list_id, l.title AS list_title,
            c.title, c.is_done, c.start_date, c.due_date,
            c.location_name, c.location_lat, c.location_lng, c.updated_at
     FROM cards c
     INNER JOIN lists l ON l.id = c.list_id
     INNER JOIN boards b ON b.id = c.board_id
     WHERE c.board_id IN (${buildInPlaceholders(boardIds.length)})
       AND c.is_archived = 0
       AND l.is_archived = 0
     ORDER BY l.position ASC, c.position ASC
     LIMIT ${maxViewCards}`,
    boardIds
  )

  const cardIds = cardRows.map(row => row.id)
  const [labelsMap, membersMap, votesMap, customFieldsBundle] = await Promise.all([
    batchLoadCardLabels(cardIds, executor),
    batchLoadCardMembers(cardIds, executor),
    batchLoadCardVotes(cardIds, executor),
    batchLoadCustomFieldsForBoards(boardIds, cardIds, executor)
  ])

  const rows: TableViewRowItem[] = cardRows.map(row => ({
    cardId: row.id,
    boardId: row.board_id,
    boardTitle: row.board_title,
    listId: row.list_id,
    listTitle: row.list_title,
    title: row.title,
    isDone: row.is_done === 1,
    startDate: row.start_date ? toIsoDateString(row.start_date) : null,
    dueDate: row.due_date ? toIsoDateString(row.due_date) : null,
    votesCount: votesMap.get(row.id) ?? 0,
    labels: labelsMap.get(row.id) ?? [],
    members: membersMap.get(row.id) ?? [],
    customFields: customFieldsBundle.valuesByCard.get(row.id) ?? [],
    updatedAt: toIsoDateString(row.updated_at)
  }))

  return {
    rows,
    customFieldDefinitions: customFieldsBundle.definitions
  }
}

const buildDashboardData = async (
  boardId: string,
  executor: QueryExecutor
): Promise<DashboardViewData> => {
  const [listRows] = await executor.execute<DashboardListStatRow[]>(
    `SELECT l.id AS list_id,
            l.title AS list_title,
            COUNT(c.id) AS total_cards,
            COALESCE(SUM(CASE WHEN c.is_done = 1 THEN 1 ELSE 0 END), 0) AS completed_cards
     FROM lists l
     LEFT JOIN cards c ON c.list_id = l.id AND c.is_archived = 0
     WHERE l.board_id = ? AND l.is_archived = 0
     GROUP BY l.id, l.title, l.position
     ORDER BY l.position ASC
     LIMIT ${maxDashboardGroups}`,
    [boardId]
  )

  const [memberRows] = await executor.execute<DashboardMemberStatRow[]>(
    `SELECT u.id AS user_id,
            u.username,
            u.full_name,
            u.avatar_url,
            COUNT(c.id) AS total_cards,
            COALESCE(SUM(CASE WHEN c.is_done = 1 THEN 1 ELSE 0 END), 0) AS completed_cards
     FROM card_members cm
     INNER JOIN cards c ON c.id = cm.card_id AND c.board_id = ? AND c.is_archived = 0
     INNER JOIN lists l ON l.id = c.list_id AND l.is_archived = 0
     INNER JOIN users u ON u.id = cm.user_id
     GROUP BY u.id, u.username, u.full_name, u.avatar_url
     ORDER BY total_cards DESC
     LIMIT ${maxDashboardGroups}`,
    [boardId]
  )

  const [labelRows] = await executor.execute<DashboardLabelStatRow[]>(
    `SELECT lb.id AS label_id,
            lb.name,
            lb.color_key,
            COUNT(c.id) AS total_cards
     FROM labels lb
     LEFT JOIN card_labels cl ON cl.label_id = lb.id
     LEFT JOIN cards c ON c.id = cl.card_id AND c.board_id = ? AND c.is_archived = 0
     LEFT JOIN lists l ON l.id = c.list_id AND l.is_archived = 0
     WHERE lb.board_id = ?
     GROUP BY lb.id, lb.name, lb.color_key
     ORDER BY total_cards DESC
     LIMIT ${maxDashboardGroups}`,
    [boardId, boardId]
  )

  const [dueRows] = await executor.execute<DashboardDueSummaryRow[]>(
    `SELECT COUNT(*) AS total_cards,
            COALESCE(SUM(CASE WHEN c.is_done = 1 THEN 1 ELSE 0 END), 0) AS completed_cards,
            COALESCE(SUM(CASE WHEN c.is_done = 0 AND c.due_date IS NOT NULL AND c.due_date < UTC_TIMESTAMP(3) THEN 1 ELSE 0 END), 0) AS overdue_cards,
            COALESCE(SUM(CASE WHEN c.is_done = 0 AND c.due_date IS NOT NULL AND c.due_date >= UTC_TIMESTAMP(3) AND c.due_date <= DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 24 HOUR) THEN 1 ELSE 0 END), 0) AS due_soon_cards,
            COALESCE(SUM(CASE WHEN c.is_done = 0 AND c.due_date IS NOT NULL AND c.due_date > DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 24 HOUR) THEN 1 ELSE 0 END), 0) AS upcoming_cards,
            COALESCE(SUM(CASE WHEN c.is_done = 0 AND c.due_date IS NULL THEN 1 ELSE 0 END), 0) AS no_due_date_cards
     FROM cards c
     INNER JOIN lists l ON l.id = c.list_id AND l.is_archived = 0
     WHERE c.board_id = ? AND c.is_archived = 0
     LIMIT 1`,
    [boardId]
  )

  const [boardMembersCountRows] = await executor.execute<CountResultRow[]>(
    'SELECT COUNT(*) AS total FROM board_members WHERE board_id = ? LIMIT 1',
    [boardId]
  )

  const dueSummary = dueRows[0]
  const totalCards = Number(dueSummary?.total_cards ?? 0)
  const completedCards = Number(dueSummary?.completed_cards ?? 0)

  return {
    totals: {
      totalCards,
      completedCards,
      activeCards: Math.max(0, totalCards - completedCards),
      listsCount: listRows.length,
      membersCount: Number(boardMembersCountRows[0]?.total ?? 0)
    },
    byList: listRows.map(row => ({
      listId: row.list_id,
      listTitle: row.list_title,
      totalCards: Number(row.total_cards ?? 0),
      completedCards: Number(row.completed_cards ?? 0)
    })),
    byMember: memberRows.map(row => ({
      userId: row.user_id,
      username: row.username,
      fullName: row.full_name,
      avatarUrl: row.avatar_url,
      totalCards: Number(row.total_cards ?? 0),
      completedCards: Number(row.completed_cards ?? 0)
    })),
    byLabel: labelRows.map(row => ({
      labelId: row.label_id,
      name: row.name,
      colorKey: row.color_key,
      totalCards: Number(row.total_cards ?? 0)
    })),
    byDueStatus: {
      overdue: Number(dueSummary?.overdue_cards ?? 0),
      dueSoon: Number(dueSummary?.due_soon_cards ?? 0),
      upcoming: Number(dueSummary?.upcoming_cards ?? 0),
      completed: completedCards,
      noDueDate: Number(dueSummary?.no_due_date_cards ?? 0)
    }
  }
}

const buildMapData = async (boardId: string, executor: QueryExecutor): Promise<MapViewData> => {
  const [cardRows] = await executor.execute<ViewCardRow[]>(
    `SELECT c.id, c.board_id, b.title AS board_title, c.list_id, l.title AS list_title,
            c.title, c.is_done, c.start_date, c.due_date,
            c.location_name, c.location_lat, c.location_lng, c.updated_at
     FROM cards c
     INNER JOIN lists l ON l.id = c.list_id
     INNER JOIN boards b ON b.id = c.board_id
     WHERE c.board_id = ?
       AND c.is_archived = 0
       AND l.is_archived = 0
       AND c.location_lat IS NOT NULL
       AND c.location_lng IS NOT NULL
     ORDER BY c.updated_at DESC
     LIMIT ${maxViewCards}`,
    [boardId]
  )

  const labelsMap = await batchLoadCardLabels(
    cardRows.map(row => row.id),
    executor
  )

  const items: MapViewItem[] = cardRows.map(row => ({
    cardId: row.id,
    boardId: row.board_id,
    listId: row.list_id,
    listTitle: row.list_title,
    title: row.title,
    locationName: row.location_name,
    locationLat: Number(row.location_lat),
    locationLng: Number(row.location_lng),
    dueDate: row.due_date ? toIsoDateString(row.due_date) : null,
    isDone: row.is_done === 1,
    labels: labelsMap.get(row.id) ?? []
  }))

  return { items }
}

export const getBoardPremiumView = async (
  boardId: string,
  viewType: BoardViewType,
  user: AuthUser,
  range?: ViewDateRangeInput,
  deps?: ViewsServiceDependencies
): Promise<BoardViewResponse> => {
  const pool = deps?.pool ?? getPool()
  const access = await assertBoardAccess(boardId, user, undefined, pool)

  const featureKey = featureKeyByBoardView[viewType]
  const { accessMode, requiredPlan } = resolvePremiumViewAccess(
    access.workspace.planTier,
    access.workspace.previousPlanTier,
    featureKey
  )

  if (viewType === 'timeline') {
    const data = await buildTimelineData(boardId, pool)
    return { viewType, boardId, accessMode, requiredPlan, data }
  }
  if (viewType === 'calendar') {
    const data = await buildCalendarDataForBoards([boardId], range, pool)
    return { viewType, boardId, accessMode, requiredPlan, data }
  }
  if (viewType === 'table') {
    const data = await buildTableDataForBoards([boardId], pool)
    return { viewType, boardId, accessMode, requiredPlan, data }
  }
  if (viewType === 'dashboard') {
    const data = await buildDashboardData(boardId, pool)
    return { viewType, boardId, accessMode, requiredPlan, data }
  }

  const data = await buildMapData(boardId, pool)
  return { viewType, boardId, accessMode, requiredPlan, data }
}

export const getWorkspacePremiumView = async (
  workspaceId: string,
  viewType: WorkspaceViewType,
  user: AuthUser,
  range?: ViewDateRangeInput,
  deps?: ViewsServiceDependencies
): Promise<WorkspaceViewResponse> => {
  const pool = deps?.pool ?? getPool()
  const wsAccess = await assertWorkspaceAccess(workspaceId, user, undefined, pool)

  const { accessMode, requiredPlan } = resolvePremiumViewAccess(
    wsAccess.workspace.planTier,
    wsAccess.workspace.previousPlanTier,
    'multiBoardViews'
  )

  const visibilitySql = wsAccess.canManageWorkspace
    ? '1 = 1'
    : "(b.visibility IN ('workspace', 'public') OR bm.user_id IS NOT NULL)"

  const [boardRows] = await pool.execute<AccessibleBoardIdRow[]>(
    `SELECT b.id
     FROM boards b
     LEFT JOIN board_members bm ON bm.board_id = b.id AND bm.user_id = ?
     WHERE b.workspace_id = ?
       AND b.is_closed = 0
       AND ${visibilitySql}
     ORDER BY b.updated_at DESC
     LIMIT ${maxViewBoards}`,
    [user.id, workspaceId]
  )

  const boardIds = boardRows.map(row => row.id)

  if (viewType === 'calendar') {
    const data = await buildCalendarDataForBoards(boardIds, range, pool)
    return { viewType, workspaceId, accessMode, requiredPlan, data }
  }

  const data = await buildTableDataForBoards(boardIds, pool)
  return { viewType, workspaceId, accessMode, requiredPlan, data }
}
