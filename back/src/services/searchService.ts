import crypto from 'node:crypto'
import type { ResultSetHeader } from 'mysql2/promise'
import { getPool } from '@/db/pool'
import { toIsoDateString } from '@/services/authService'
import { buildInPlaceholders } from '@/services/listService'
import type { AuthUser } from '@/types/auth'
import type {
  CardLabelJoinRow,
  CardMembersCountRow,
  CountResultRow,
  CreateSavedSearchInput,
  DeleteSavedSearchResult,
  DueFilterType,
  GlobalSearchBoardHit,
  GlobalSearchCardHit,
  GlobalSearchInput,
  GlobalSearchResponse,
  MyCardItem,
  MyCardsInput,
  MyCardsResponse,
  SavedSearchItem,
  SavedSearchQuery,
  SavedSearchRow,
  SearchBoardRow,
  SearchCardRow,
  SearchServiceDependencies,
  SqlFilterClause,
  ViewCardLabelBadge
} from '@/types/searchAndViews'
import type { QueryExecutor, SqlParamValue } from '@/types/workspace'
import { assertBoardAccess, assertWorkspaceAccess } from '@/utils/accessControl'
import { AppError } from '@/utils/appError'

const defaultSearchLimit = 20
const maxSearchLimit = 50
const defaultMyCardsLimit = 50
const maxMyCardsLimit = 100
const maxSavedSearchesPerUser = 50

export const escapeLikePattern = (rawValue: string): string =>
  rawValue.replace(/[\\%_]/g, matched => `\\${matched}`)

const buildBoardVisibilityClause = (user: AuthUser): SqlFilterClause => {
  if (user.role === 'admin') {
    return { sql: '1 = 1', params: [] }
  }

  return {
    sql: `(
      (b.is_closed = 1 AND (bm.user_id IS NOT NULL OR wm.role IN ('owner', 'admin')))
      OR (b.is_closed = 0 AND b.visibility = 'private' AND (bm.user_id IS NOT NULL OR wm.role IN ('owner', 'admin')))
      OR (b.is_closed = 0 AND b.visibility IN ('workspace', 'public') AND (bm.user_id IS NOT NULL OR wm.user_id IS NOT NULL))
    )`,
    params: []
  }
}

const buildDueFilterClause = (
  dueFilter: DueFilterType | undefined,
  columnRef: string
): string | null => {
  if (!dueFilter) {
    return null
  }
  if (dueFilter === 'overdue') {
    return `(${columnRef} IS NOT NULL AND c.is_done = 0 AND ${columnRef} < UTC_TIMESTAMP(3))`
  }
  if (dueFilter === 'today') {
    return `(${columnRef} IS NOT NULL AND ${columnRef} >= DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%d 00:00:00') AND ${columnRef} < DATE_ADD(DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%d 00:00:00'), INTERVAL 1 DAY))`
  }
  if (dueFilter === 'week') {
    return `(${columnRef} IS NOT NULL AND ${columnRef} >= UTC_TIMESTAMP(3) AND ${columnRef} <= DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 7 DAY))`
  }
  return `(${columnRef} IS NULL)`
}

const loadLabelsByCardIds = async (
  cardIds: string[],
  executor: QueryExecutor
): Promise<Map<string, ViewCardLabelBadge[]>> => {
  const labelsMap = new Map<string, ViewCardLabelBadge[]>()
  if (cardIds.length === 0) {
    return labelsMap
  }

  const maxRows = Math.min(cardIds.length * 20, 2000)
  const [rows] = await executor.execute<CardLabelJoinRow[]>(
    `SELECT cl.card_id, lb.id AS label_id, lb.name, lb.color_key
     FROM card_labels cl
     INNER JOIN labels lb ON lb.id = cl.label_id
     WHERE cl.card_id IN (${buildInPlaceholders(cardIds.length)})
     LIMIT ${maxRows}`,
    cardIds
  )

  for (const row of rows) {
    const existing = labelsMap.get(row.card_id) ?? []
    existing.push({
      id: row.label_id,
      name: row.name,
      colorKey: row.color_key
    })
    labelsMap.set(row.card_id, existing)
  }

  return labelsMap
}

const loadMembersCountByCardIds = async (
  cardIds: string[],
  executor: QueryExecutor
): Promise<Map<string, number>> => {
  const countsMap = new Map<string, number>()
  if (cardIds.length === 0) {
    return countsMap
  }

  const [rows] = await executor.execute<CardMembersCountRow[]>(
    `SELECT card_id, COUNT(*) AS members_count
     FROM card_members
     WHERE card_id IN (${buildInPlaceholders(cardIds.length)})
     GROUP BY card_id
     LIMIT ${cardIds.length}`,
    cardIds
  )

  for (const row of rows) {
    countsMap.set(row.card_id, Number(row.members_count ?? 0))
  }

  return countsMap
}

const parseSavedSearchQuery = (raw: string | Record<string, unknown>): SavedSearchQuery => {
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as unknown
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as SavedSearchQuery
      }
      return {}
    } catch {
      return {}
    }
  }
  return raw as SavedSearchQuery
}

const mapSavedSearchRow = (row: SavedSearchRow): SavedSearchItem => ({
  id: row.id,
  name: row.name,
  query: parseSavedSearchQuery(row.query_json),
  createdAt: toIsoDateString(row.created_at)
})

export const searchGlobal = async (
  user: AuthUser,
  input: GlobalSearchInput,
  deps?: SearchServiceDependencies
): Promise<GlobalSearchResponse> => {
  const pool = deps?.pool ?? getPool()

  if (input.workspaceId) {
    await assertWorkspaceAccess(input.workspaceId, user, undefined, pool)
  }
  if (input.boardId) {
    await assertBoardAccess(input.boardId, user, undefined, pool)
  }

  const limit = Math.min(Math.max(input.limit ?? defaultSearchLimit, 1), maxSearchLimit)
  const rawQuery = (input.q ?? '').trim()
  const escapedPattern = rawQuery.length > 0 ? `%${escapeLikePattern(rawQuery)}%` : null
  const includeClosed = Boolean(input.includeClosed)
  const visibilityClause = buildBoardVisibilityClause(user)

  // Consulta de tableros accesibles
  const boardWhere: string[] = [visibilityClause.sql]
  const boardParams: SqlParamValue[] = [user.id, user.id, ...visibilityClause.params]

  if (!includeClosed) {
    boardWhere.push('b.is_closed = 0')
  }
  if (input.workspaceId) {
    boardWhere.push('b.workspace_id = ?')
    boardParams.push(input.workspaceId)
  }
  if (input.boardId) {
    boardWhere.push('b.id = ?')
    boardParams.push(input.boardId)
  }
  if (escapedPattern) {
    boardWhere.push("(b.title LIKE ? ESCAPE '\\\\' OR b.description LIKE ? ESCAPE '\\\\')")
    boardParams.push(escapedPattern, escapedPattern)
  }

  const [boardRows] = await pool.execute<SearchBoardRow[]>(
    `SELECT b.id, b.workspace_id, w.name AS workspace_name, b.title, b.description,
            b.visibility, b.background_type, b.background_value, b.is_closed, b.updated_at
     FROM boards b
     INNER JOIN workspaces w ON w.id = b.workspace_id
     LEFT JOIN board_members bm ON bm.board_id = b.id AND bm.user_id = ?
     LEFT JOIN workspace_members wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ?
     WHERE ${boardWhere.join(' AND ')}
     ORDER BY b.updated_at DESC
     LIMIT ${limit}`,
    boardParams
  )

  const boards: GlobalSearchBoardHit[] = boardRows.map(row => ({
    id: row.id,
    workspaceId: row.workspace_id,
    workspaceName: row.workspace_name,
    title: row.title,
    description: row.description,
    visibility: row.visibility,
    backgroundType: row.background_type,
    backgroundValue: row.background_value,
    isClosed: row.is_closed === 1,
    updatedAt: toIsoDateString(row.updated_at)
  }))

  // Consulta de tarjetas accesibles
  const cardWhere: string[] = [visibilityClause.sql, 'c.is_archived = 0', 'l.is_archived = 0']
  const cardParams: SqlParamValue[] = [user.id, user.id, ...visibilityClause.params]

  if (!includeClosed) {
    cardWhere.push('b.is_closed = 0')
  }
  if (input.workspaceId) {
    cardWhere.push('b.workspace_id = ?')
    cardParams.push(input.workspaceId)
  }
  if (input.boardId) {
    cardWhere.push('c.board_id = ?')
    cardParams.push(input.boardId)
  }
  if (escapedPattern) {
    cardWhere.push("(c.title LIKE ? ESCAPE '\\\\' OR c.description LIKE ? ESCAPE '\\\\')")
    cardParams.push(escapedPattern, escapedPattern)
  }
  if (input.labelName && input.labelName.trim().length > 0) {
    const labelPattern = `%${escapeLikePattern(input.labelName.trim())}%`
    cardWhere.push(
      `EXISTS (
        SELECT 1
        FROM card_labels cl
        INNER JOIN labels lb ON lb.id = cl.label_id
        WHERE cl.card_id = c.id AND LOWER(lb.name) LIKE LOWER(?) ESCAPE '\\\\'
      )`
    )
    cardParams.push(labelPattern)
  }

  const targetMemberId = input.onlyMine ? user.id : input.memberId
  if (targetMemberId) {
    cardWhere.push(
      'EXISTS (SELECT 1 FROM card_members cm WHERE cm.card_id = c.id AND cm.user_id = ?)'
    )
    cardParams.push(targetMemberId)
  }

  const dueClause = buildDueFilterClause(input.dueFilter, 'c.due_date')
  if (dueClause) {
    cardWhere.push(dueClause)
  }

  const [cardRows] = await pool.execute<SearchCardRow[]>(
    `SELECT c.id, c.board_id, b.title AS board_title, b.workspace_id, w.name AS workspace_name,
            c.list_id, l.title AS list_title, c.title, c.description, c.is_done,
            c.start_date, c.due_date, c.updated_at
     FROM cards c
     INNER JOIN lists l ON l.id = c.list_id
     INNER JOIN boards b ON b.id = c.board_id
     INNER JOIN workspaces w ON w.id = b.workspace_id
     LEFT JOIN board_members bm ON bm.board_id = b.id AND bm.user_id = ?
     LEFT JOIN workspace_members wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ?
     WHERE ${cardWhere.join(' AND ')}
     ORDER BY c.updated_at DESC
     LIMIT ${limit}`,
    cardParams
  )

  const cardIds = cardRows.map(row => row.id)
  const [labelsMap, membersCountMap] = await Promise.all([
    loadLabelsByCardIds(cardIds, pool),
    loadMembersCountByCardIds(cardIds, pool)
  ])

  const cards: GlobalSearchCardHit[] = cardRows.map(row => ({
    id: row.id,
    boardId: row.board_id,
    boardTitle: row.board_title,
    workspaceId: row.workspace_id,
    workspaceName: row.workspace_name,
    listId: row.list_id,
    listTitle: row.list_title,
    title: row.title,
    description: row.description,
    isDone: row.is_done === 1,
    dueDate: row.due_date ? toIsoDateString(row.due_date) : null,
    labels: labelsMap.get(row.id) ?? [],
    membersCount: membersCountMap.get(row.id) ?? 0,
    updatedAt: toIsoDateString(row.updated_at)
  }))

  return {
    query: rawQuery,
    boards,
    cards
  }
}

export const listMyCards = async (
  user: AuthUser,
  input: MyCardsInput,
  deps?: SearchServiceDependencies
): Promise<MyCardsResponse> => {
  const pool = deps?.pool ?? getPool()

  if (input.workspaceId) {
    await assertWorkspaceAccess(input.workspaceId, user, undefined, pool)
  }

  const limit = Math.min(Math.max(input.limit ?? defaultMyCardsLimit, 1), maxMyCardsLimit)
  const offset = Math.max(input.offset ?? 0, 0)
  const visibilityClause = buildBoardVisibilityClause(user)

  const whereClauses: string[] = [
    'cm.user_id = ?',
    'c.is_archived = 0',
    'l.is_archived = 0',
    'b.is_closed = 0',
    visibilityClause.sql
  ]
  const baseParams: SqlParamValue[] = [user.id, user.id, user.id, ...visibilityClause.params]

  if (input.workspaceId) {
    whereClauses.push('b.workspace_id = ?')
    baseParams.push(input.workspaceId)
  }
  if (input.onlyIncomplete) {
    whereClauses.push('c.is_done = 0')
  }
  const dueClause = buildDueFilterClause(input.dueFilter, 'c.due_date')
  if (dueClause) {
    whereClauses.push(dueClause)
  }

  const whereSql = whereClauses.join(' AND ')

  const [countRows] = await pool.execute<CountResultRow[]>(
    `SELECT COUNT(*) AS total
     FROM card_members cm
     INNER JOIN cards c ON c.id = cm.card_id
     INNER JOIN lists l ON l.id = c.list_id
     INNER JOIN boards b ON b.id = c.board_id
     LEFT JOIN board_members bm ON bm.board_id = b.id AND bm.user_id = ?
     LEFT JOIN workspace_members wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ?
     WHERE ${whereSql}
     LIMIT 1`,
    baseParams
  )
  const total = Number(countRows[0]?.total ?? 0)

  const [cardRows] = await pool.execute<SearchCardRow[]>(
    `SELECT c.id, c.board_id, b.title AS board_title, b.workspace_id, w.name AS workspace_name,
            c.list_id, l.title AS list_title, c.title, c.description, c.is_done,
            c.start_date, c.due_date, c.updated_at
     FROM card_members cm
     INNER JOIN cards c ON c.id = cm.card_id
     INNER JOIN lists l ON l.id = c.list_id
     INNER JOIN boards b ON b.id = c.board_id
     INNER JOIN workspaces w ON w.id = b.workspace_id
     LEFT JOIN board_members bm ON bm.board_id = b.id AND bm.user_id = ?
     LEFT JOIN workspace_members wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ?
     WHERE ${whereSql}
     ORDER BY CASE WHEN c.due_date IS NULL THEN 1 ELSE 0 END ASC, c.due_date ASC, c.updated_at DESC
     LIMIT ${limit} OFFSET ${offset}`,
    baseParams
  )

  const labelsMap = await loadLabelsByCardIds(
    cardRows.map(row => row.id),
    pool
  )

  const cards: MyCardItem[] = cardRows.map(row => ({
    id: row.id,
    boardId: row.board_id,
    boardTitle: row.board_title,
    workspaceId: row.workspace_id,
    workspaceName: row.workspace_name,
    listId: row.list_id,
    listTitle: row.list_title,
    title: row.title,
    description: row.description,
    isDone: row.is_done === 1,
    startDate: row.start_date ? toIsoDateString(row.start_date) : null,
    dueDate: row.due_date ? toIsoDateString(row.due_date) : null,
    labels: labelsMap.get(row.id) ?? [],
    updatedAt: toIsoDateString(row.updated_at)
  }))

  return { cards, total, limit, offset }
}

export const listSavedSearches = async (
  user: AuthUser,
  deps?: SearchServiceDependencies
): Promise<SavedSearchItem[]> => {
  const pool = deps?.pool ?? getPool()
  const [rows] = await pool.execute<SavedSearchRow[]>(
    `SELECT id, user_id, name, query_json, created_at
     FROM saved_searches
     WHERE user_id = ?
     ORDER BY created_at DESC
     LIMIT ${maxSavedSearchesPerUser}`,
    [user.id]
  )
  return rows.map(mapSavedSearchRow)
}

export const createSavedSearch = async (
  user: AuthUser,
  input: CreateSavedSearchInput,
  deps?: SearchServiceDependencies
): Promise<SavedSearchItem> => {
  const pool = deps?.pool ?? getPool()

  const [countRows] = await pool.execute<CountResultRow[]>(
    'SELECT COUNT(*) AS total FROM saved_searches WHERE user_id = ? LIMIT 1',
    [user.id]
  )
  if (Number(countRows[0]?.total ?? 0) >= maxSavedSearchesPerUser) {
    throw new AppError({
      statusCode: 400,
      code: 'SAVED_SEARCHES_LIMIT_REACHED',
      message: `Puedes guardar como máximo ${maxSavedSearchesPerUser} búsquedas.`
    })
  }

  const searchId = crypto.randomUUID()
  const trimmedName = input.name.trim()

  await pool.execute(
    `INSERT INTO saved_searches (id, user_id, name, query_json, created_at)
     VALUES (?, ?, ?, ?, UTC_TIMESTAMP(3))`,
    [searchId, user.id, trimmedName, JSON.stringify(input.query)]
  )

  const [rows] = await pool.execute<SavedSearchRow[]>(
    `SELECT id, user_id, name, query_json, created_at
     FROM saved_searches
     WHERE id = ? AND user_id = ?
     LIMIT 1`,
    [searchId, user.id]
  )

  const created = rows[0]
  if (!created) {
    throw new AppError({
      statusCode: 500,
      code: 'SAVED_SEARCH_CREATE_FAILED',
      message: 'No se pudo guardar la búsqueda.'
    })
  }

  return mapSavedSearchRow(created)
}

export const deleteSavedSearch = async (
  searchId: string,
  user: AuthUser,
  deps?: SearchServiceDependencies
): Promise<DeleteSavedSearchResult> => {
  const pool = deps?.pool ?? getPool()

  const [result] = await pool.execute<ResultSetHeader>(
    'DELETE FROM saved_searches WHERE id = ? AND user_id = ?',
    [searchId, user.id]
  )

  if ((result.affectedRows ?? 0) === 0) {
    throw new AppError({
      statusCode: 404,
      code: 'SAVED_SEARCH_NOT_FOUND',
      message: 'La búsqueda guardada solicitada no existe.'
    })
  }

  return { id: searchId, deleted: true }
}
