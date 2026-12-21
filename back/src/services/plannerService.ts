import crypto from 'node:crypto'
import type { ResultSetHeader } from 'mysql2/promise'
import { getPool } from '@/db/pool'
import { toIsoDateString } from '@/services/authService'
import { buildInPlaceholders } from '@/services/listService'
import type { AuthUser } from '@/types/auth'
import type {
  CreatePlannerBlockInput,
  DeletePlannerBlockResult,
  IdOnlyRow,
  PlannerBlockLinkInput,
  PlannerBlockLinkRow,
  PlannerBlockLinkSummary,
  PlannerBoardAccessRow,
  PlannerBoardFiltersMap,
  PlannerCardLookupRow,
  PlannerDateRange,
  PlannerDueCardItem,
  PlannerDueCardRow,
  PlannerFocusBlockItem,
  PlannerFocusBlockRow,
  PlannerOverviewResponse,
  PlannerQueryInput,
  RealtimeServiceDependencies,
  UnlinkPlannerBlockInput,
  UnlinkPlannerBlockResult,
  UpdatePlannerBlockInput
} from '@/types/realtimeAndAdmin'
import type { QueryExecutor, SqlParamValue } from '@/types/workspace'
import { assertBoardAccess } from '@/utils/accessControl'
import { AppError } from '@/utils/appError'

const defaultPlannerRangeDays = 7
const maxPlannerBlocksQuery = 200
const maxPlannerLinksQuery = 1000
const maxPlannerDueCardsQuery = 300

const parseRequiredDate = (raw: string): Date => {
  const parsed = new Date(raw)
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError({
      statusCode: 400,
      code: 'INVALID_DATE_VALUE',
      message: 'La fecha proporcionada no tiene un formato válido.'
    })
  }
  return parsed
}

const resolvePlannerRange = (fromRaw?: string, toRaw?: string): PlannerDateRange => {
  const now = new Date()
  const defaultFrom = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0)
  )
  const defaultTo = new Date(defaultFrom.getTime() + defaultPlannerRangeDays * 24 * 60 * 60 * 1000)

  const from = fromRaw ? parseRequiredDate(fromRaw) : defaultFrom
  const to = toRaw ? parseRequiredDate(toRaw) : defaultTo

  if (to.getTime() <= from.getTime()) {
    throw new AppError({
      statusCode: 400,
      code: 'INVALID_DATE_RANGE',
      message: 'La fecha de fin del rango debe ser posterior a la fecha de inicio.'
    })
  }

  return { from, to }
}

const mapPlannerLinkRow = (row: PlannerBlockLinkRow): PlannerBlockLinkSummary => {
  const isCard = row.card_id !== null
  return {
    id: row.id,
    blockId: row.block_id,
    kind: isCard ? 'card' : 'inbox',
    cardId: row.card_id,
    inboxItemId: row.inbox_item_id,
    title: isCard
      ? (row.card_title ?? 'Tarjeta sin título')
      : (row.inbox_title ?? 'Elemento de Inbox'),
    boardId: isCard ? row.card_board_id : null,
    boardTitle: isCard ? row.card_board_title : null,
    dueDate: isCard
      ? row.card_due_date
        ? toIsoDateString(row.card_due_date)
        : null
      : row.inbox_due_date
        ? toIsoDateString(row.inbox_due_date)
        : null,
    isDone: isCard ? row.card_is_done === 1 : row.inbox_is_done === 1,
    createdAt: toIsoDateString(row.created_at)
  }
}

const mapFocusBlockRow = (
  row: PlannerFocusBlockRow,
  links: PlannerBlockLinkSummary[]
): PlannerFocusBlockItem => ({
  id: row.id,
  userId: row.user_id,
  title: row.title,
  startAt: toIsoDateString(row.start_at),
  endAt: toIsoDateString(row.end_at),
  notes: row.notes,
  links,
  createdAt: toIsoDateString(row.created_at),
  updatedAt: toIsoDateString(row.updated_at)
})

const loadBlockLinksByBlockIds = async (
  blockIds: string[],
  executor: QueryExecutor
): Promise<Map<string, PlannerBlockLinkSummary[]>> => {
  const linksMap = new Map<string, PlannerBlockLinkSummary[]>()
  if (blockIds.length === 0) {
    return linksMap
  }

  const [rows] = await executor.execute<PlannerBlockLinkRow[]>(
    `SELECT
       pbc.id,
       pbc.block_id,
       pbc.card_id,
       pbc.inbox_item_id,
       pbc.created_at,
       c.title AS card_title,
       c.board_id AS card_board_id,
       b.title AS card_board_title,
       c.due_date AS card_due_date,
       c.is_done AS card_is_done,
       ii.title AS inbox_title,
       ii.due_date AS inbox_due_date,
       ii.is_done AS inbox_is_done
     FROM planner_block_cards pbc
     LEFT JOIN cards c ON c.id = pbc.card_id
     LEFT JOIN boards b ON b.id = c.board_id
     LEFT JOIN inbox_items ii ON ii.id = pbc.inbox_item_id
     WHERE pbc.block_id IN (${buildInPlaceholders(blockIds.length)})
     ORDER BY pbc.created_at ASC
     LIMIT ${maxPlannerLinksQuery}`,
    blockIds
  )

  for (const row of rows) {
    const existing = linksMap.get(row.block_id) ?? []
    existing.push(mapPlannerLinkRow(row))
    linksMap.set(row.block_id, existing)
  }

  return linksMap
}

const fetchOwnedBlockWithLinksOrThrow = async (
  blockId: string,
  userId: string,
  executor: QueryExecutor
): Promise<PlannerFocusBlockItem> => {
  const [rows] = await executor.execute<PlannerFocusBlockRow[]>(
    `SELECT id, user_id, title, start_at, end_at, notes, created_at, updated_at
     FROM planner_focus_blocks
     WHERE id = ? AND user_id = ?
     LIMIT 1`,
    [blockId, userId]
  )

  const block = rows[0]
  if (!block) {
    throw new AppError({
      statusCode: 404,
      code: 'PLANNER_BLOCK_NOT_FOUND',
      message: 'El bloque de enfoque solicitado no existe.'
    })
  }

  const linksMap = await loadBlockLinksByBlockIds([block.id], executor)
  return mapFocusBlockRow(block, linksMap.get(block.id) ?? [])
}

export const isPlannerReadOnlyForUser = async (
  user: AuthUser,
  executor?: QueryExecutor
): Promise<boolean> => {
  if (user.role === 'admin') {
    return false
  }

  const db = executor ?? getPool()
  const [rows] = await db.execute<IdOnlyRow[]>(
    `SELECT w.id
     FROM workspaces w
     LEFT JOIN workspace_members wm
       ON wm.workspace_id = w.id AND wm.user_id = ?
     WHERE w.plan_tier IN ('standard', 'premium', 'enterprise')
       AND (w.owner_id = ? OR wm.user_id IS NOT NULL)
     LIMIT 1`,
    [user.id, user.id]
  )

  return rows.length === 0
}

const assertPlannerWriteAllowed = async (
  user: AuthUser,
  executor: QueryExecutor
): Promise<void> => {
  const isReadOnly = await isPlannerReadOnlyForUser(user, executor)
  if (isReadOnly) {
    throw new AppError({
      statusCode: 403,
      code: 'PLAN_UPGRADE_REQUIRED',
      requiredPlan: 'standard',
      message:
        'El Planner está en modo solo lectura en el plan Free. Actualiza un espacio de trabajo a Standard o superior para planificar bloques de enfoque.'
    })
  }
}

export const getPlannerOverview = async (
  user: AuthUser,
  query: PlannerQueryInput,
  deps?: RealtimeServiceDependencies
): Promise<PlannerOverviewResponse> => {
  const pool = deps?.pool ?? getPool()
  const { from, to } = resolvePlannerRange(query.from, query.to)
  const boardFilters: PlannerBoardFiltersMap = query.boardFilters ?? {}

  const isReadOnly = await isPlannerReadOnlyForUser(user, pool)

  const [blockRows] = await pool.execute<PlannerFocusBlockRow[]>(
    `SELECT id, user_id, title, start_at, end_at, notes, created_at, updated_at
     FROM planner_focus_blocks
     WHERE user_id = ?
       AND end_at >= ?
       AND start_at <= ?
     ORDER BY start_at ASC
     LIMIT ${maxPlannerBlocksQuery}`,
    [user.id, from, to]
  )

  const blockIds = blockRows.map(row => row.id)
  const linksByBlockId = await loadBlockLinksByBlockIds(blockIds, pool)
  const focusBlocks = blockRows.map(row => mapFocusBlockRow(row, linksByBlockId.get(row.id) ?? []))

  const excludedBoardIds: string[] = []
  const allFilterBoardIds: string[] = []

  for (const [boardId, mode] of Object.entries(boardFilters)) {
    if (mode === 'none') {
      excludedBoardIds.push(boardId)
    } else if (mode === 'all') {
      allFilterBoardIds.push(boardId)
    }
  }

  const dueParams: SqlParamValue[] = [user.id, user.id, user.id, from, to]
  const boardExclusionSql =
    excludedBoardIds.length > 0
      ? `AND c.board_id NOT IN (${buildInPlaceholders(excludedBoardIds.length)})`
      : ''
  if (excludedBoardIds.length > 0) {
    dueParams.push(...excludedBoardIds)
  }

  const ownerOrFilterSql =
    allFilterBoardIds.length > 0
      ? `(cm_me.user_id IS NOT NULL OR w.owner_id = ? OR c.board_id IN (${buildInPlaceholders(allFilterBoardIds.length)}))`
      : '(cm_me.user_id IS NOT NULL OR w.owner_id = ?)'

  dueParams.push(user.id)
  if (allFilterBoardIds.length > 0) {
    dueParams.push(...allFilterBoardIds)
  }

  const [dueRows] = await pool.execute<PlannerDueCardRow[]>(
    `SELECT DISTINCT
       c.id,
       c.board_id,
       b.title AS board_title,
       b.workspace_id,
       w.owner_id AS workspace_owner_id,
       c.list_id,
       l.title AS list_title,
       c.title,
       c.due_date,
       c.is_done,
       CASE WHEN cm_me.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_assigned_to_me
     FROM cards c
     INNER JOIN lists l ON l.id = c.list_id AND l.is_archived = 0
     INNER JOIN boards b ON b.id = c.board_id AND b.is_closed = 0
     INNER JOIN workspaces w ON w.id = b.workspace_id
     LEFT JOIN board_members bm ON bm.board_id = b.id AND bm.user_id = ?
     LEFT JOIN workspace_members wm ON wm.workspace_id = w.id AND wm.user_id = ?
     LEFT JOIN card_members cm_me ON cm_me.card_id = c.id AND cm_me.user_id = ?
     WHERE c.is_archived = 0
       AND c.due_date IS NOT NULL
       AND c.due_date >= ?
       AND c.due_date <= ?
       AND (
         (b.visibility = 'private' AND (bm.user_id IS NOT NULL OR wm.role IN ('owner', 'admin')))
         OR (b.visibility IN ('workspace', 'public') AND (bm.user_id IS NOT NULL OR wm.user_id IS NOT NULL))
       )
       ${boardExclusionSql}
       AND ${ownerOrFilterSql}
     ORDER BY c.due_date ASC
     LIMIT ${maxPlannerDueCardsQuery}`,
    dueParams
  )

  const dueCards: PlannerDueCardItem[] = []
  for (const row of dueRows) {
    const filterMode = boardFilters[row.board_id]
    if (filterMode === 'none') {
      continue
    }
    const assignedToMe = row.is_assigned_to_me === 1
    if (filterMode === 'assigned' && !assignedToMe) {
      continue
    }
    dueCards.push({
      id: row.id,
      boardId: row.board_id,
      boardTitle: row.board_title,
      workspaceId: row.workspace_id,
      listId: row.list_id,
      listTitle: row.list_title,
      title: row.title,
      dueDate: toIsoDateString(row.due_date),
      isDone: row.is_done === 1,
      assignedToMe
    })
  }

  return {
    isReadOnly,
    range: {
      from: from.toISOString(),
      to: to.toISOString()
    },
    focusBlocks,
    dueCards
  }
}

export const createPlannerBlock = async (
  user: AuthUser,
  input: CreatePlannerBlockInput,
  deps?: RealtimeServiceDependencies
): Promise<PlannerFocusBlockItem> => {
  const pool = deps?.pool ?? getPool()
  await assertPlannerWriteAllowed(user, pool)

  const startAt = parseRequiredDate(input.startAt)
  const endAt = parseRequiredDate(input.endAt)
  if (endAt.getTime() <= startAt.getTime()) {
    throw new AppError({
      statusCode: 400,
      code: 'INVALID_TIME_RANGE',
      message: 'La hora de fin del bloque debe ser posterior a la hora de inicio.'
    })
  }

  const cardIds = Array.from(new Set(input.cardIds ?? []))
  const inboxItemIds = Array.from(new Set(input.inboxItemIds ?? []))

  if (cardIds.length > 0) {
    const [cardRows] = await pool.execute<PlannerCardLookupRow[]>(
      `SELECT id, board_id
       FROM cards
       WHERE id IN (${buildInPlaceholders(cardIds.length)})
       LIMIT ${cardIds.length}`,
      cardIds
    )

    if (cardRows.length !== cardIds.length) {
      throw new AppError({
        statusCode: 404,
        code: 'CARD_NOT_FOUND',
        message: 'Una o más tarjetas seleccionadas no existen.'
      })
    }

    const distinctBoardIds = Array.from(new Set(cardRows.map(row => row.board_id)))
    if (user.role !== 'admin' && distinctBoardIds.length > 0) {
      const [boardAccessRows] = await pool.execute<PlannerBoardAccessRow[]>(
        `SELECT
           b.id,
           b.visibility,
           b.is_closed,
           bm.role AS board_role,
           wm.role AS workspace_role
         FROM boards b
         INNER JOIN workspaces w ON w.id = b.workspace_id
         LEFT JOIN board_members bm ON bm.board_id = b.id AND bm.user_id = ?
         LEFT JOIN workspace_members wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ?
         WHERE b.id IN (${buildInPlaceholders(distinctBoardIds.length)})
         LIMIT ${distinctBoardIds.length}`,
        [user.id, user.id, ...distinctBoardIds]
      )

      const boardAccessById = new Map(boardAccessRows.map(row => [row.id, row]))
      for (const boardId of distinctBoardIds) {
        const boardAccess = boardAccessById.get(boardId)
        if (!boardAccess) {
          throw new AppError({
            statusCode: 404,
            code: 'BOARD_NOT_FOUND',
            message: 'El tablero solicitado no existe.'
          })
        }

        const isWorkspaceManager =
          boardAccess.workspace_role === 'owner' || boardAccess.workspace_role === 'admin'
        const hasReadAccess =
          boardAccess.is_closed === 1 || boardAccess.visibility === 'private'
            ? boardAccess.board_role !== null || isWorkspaceManager
            : boardAccess.board_role !== null || boardAccess.workspace_role !== null

        if (!hasReadAccess) {
          throw new AppError({
            statusCode: 403,
            code: 'BOARD_ACCESS_DENIED',
            message: 'No tienes acceso a uno o más tableros de las tarjetas seleccionadas.'
          })
        }
      }
    }
  }

  if (inboxItemIds.length > 0) {
    const [inboxRows] = await pool.execute<IdOnlyRow[]>(
      `SELECT id
       FROM inbox_items
       WHERE id IN (${buildInPlaceholders(inboxItemIds.length)}) AND user_id = ?
       LIMIT ${inboxItemIds.length}`,
      [...inboxItemIds, user.id]
    )

    if (inboxRows.length !== inboxItemIds.length) {
      throw new AppError({
        statusCode: 404,
        code: 'INBOX_ITEM_NOT_FOUND',
        message: 'Uno o más elementos de Inbox seleccionados no existen.'
      })
    }
  }

  const blockId = crypto.randomUUID()
  const trimmedTitle = input.title.trim()
  const notes = input.notes ?? null

  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()

    await connection.execute(
      `INSERT INTO planner_focus_blocks (
         id, user_id, title, start_at, end_at, notes, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [blockId, user.id, trimmedTitle, startAt, endAt, notes]
    )

    const linkValues: SqlParamValue[] = []
    const linkPlaceholders: string[] = []

    for (const cardId of cardIds) {
      linkPlaceholders.push('(?, ?, ?, NULL, UTC_TIMESTAMP(3))')
      linkValues.push(crypto.randomUUID(), blockId, cardId)
    }
    for (const inboxItemId of inboxItemIds) {
      linkPlaceholders.push('(?, ?, NULL, ?, UTC_TIMESTAMP(3))')
      linkValues.push(crypto.randomUUID(), blockId, inboxItemId)
    }

    if (linkPlaceholders.length > 0) {
      await connection.execute(
        `INSERT INTO planner_block_cards (id, block_id, card_id, inbox_item_id, created_at)
         VALUES ${linkPlaceholders.join(', ')}`,
        linkValues
      )
    }

    await connection.commit()
  } catch (err) {
    await connection.rollback()
    throw err
  } finally {
    connection.release()
  }

  return fetchOwnedBlockWithLinksOrThrow(blockId, user.id, pool)
}

export const updatePlannerBlock = async (
  blockId: string,
  user: AuthUser,
  input: UpdatePlannerBlockInput,
  deps?: RealtimeServiceDependencies
): Promise<PlannerFocusBlockItem> => {
  const pool = deps?.pool ?? getPool()
  await assertPlannerWriteAllowed(user, pool)

  const [rows] = await pool.execute<PlannerFocusBlockRow[]>(
    `SELECT id, user_id, title, start_at, end_at, notes, created_at, updated_at
     FROM planner_focus_blocks
     WHERE id = ? AND user_id = ?
     LIMIT 1`,
    [blockId, user.id]
  )

  const existing = rows[0]
  if (!existing) {
    throw new AppError({
      statusCode: 404,
      code: 'PLANNER_BLOCK_NOT_FOUND',
      message: 'El bloque de enfoque solicitado no existe.'
    })
  }

  const nextStart =
    input.startAt !== undefined ? parseRequiredDate(input.startAt) : new Date(existing.start_at)
  const nextEnd =
    input.endAt !== undefined ? parseRequiredDate(input.endAt) : new Date(existing.end_at)
  if (nextEnd.getTime() <= nextStart.getTime()) {
    throw new AppError({
      statusCode: 400,
      code: 'INVALID_TIME_RANGE',
      message: 'La hora de fin del bloque debe ser posterior a la hora de inicio.'
    })
  }

  const assignments: string[] = []
  const params: SqlParamValue[] = []

  if (input.title !== undefined) {
    assignments.push('title = ?')
    params.push(input.title.trim())
  }
  if (input.startAt !== undefined) {
    assignments.push('start_at = ?')
    params.push(nextStart)
  }
  if (input.endAt !== undefined) {
    assignments.push('end_at = ?')
    params.push(nextEnd)
  }
  if (input.notes !== undefined) {
    assignments.push('notes = ?')
    params.push(input.notes)
  }

  if (assignments.length > 0) {
    assignments.push('updated_at = UTC_TIMESTAMP(3)')
    params.push(blockId, user.id)
    await pool.execute(
      `UPDATE planner_focus_blocks
       SET ${assignments.join(', ')}
       WHERE id = ? AND user_id = ?`,
      params
    )
  }

  return fetchOwnedBlockWithLinksOrThrow(blockId, user.id, pool)
}

export const deletePlannerBlock = async (
  blockId: string,
  user: AuthUser,
  deps?: RealtimeServiceDependencies
): Promise<DeletePlannerBlockResult> => {
  const pool = deps?.pool ?? getPool()
  await assertPlannerWriteAllowed(user, pool)

  // Eliminar el bloque jamás modifica ni elimina las tarjetas vinculadas ni sus fechas límite
  const [result] = await pool.execute<ResultSetHeader>(
    'DELETE FROM planner_focus_blocks WHERE id = ? AND user_id = ?',
    [blockId, user.id]
  )

  if (result.affectedRows === 0) {
    throw new AppError({
      statusCode: 404,
      code: 'PLANNER_BLOCK_NOT_FOUND',
      message: 'El bloque de enfoque solicitado no existe.'
    })
  }

  return {
    deleted: true,
    blockId
  }
}

export const linkPlannerBlockItem = async (
  blockId: string,
  user: AuthUser,
  input: PlannerBlockLinkInput,
  deps?: RealtimeServiceDependencies
): Promise<PlannerFocusBlockItem> => {
  const pool = deps?.pool ?? getPool()
  await assertPlannerWriteAllowed(user, pool)

  const [blockRows] = await pool.execute<IdOnlyRow[]>(
    'SELECT id FROM planner_focus_blocks WHERE id = ? AND user_id = ? LIMIT 1',
    [blockId, user.id]
  )

  if (blockRows.length === 0) {
    throw new AppError({
      statusCode: 404,
      code: 'PLANNER_BLOCK_NOT_FOUND',
      message: 'El bloque de enfoque solicitado no existe.'
    })
  }

  if (input.cardId) {
    const [cardRows] = await pool.execute<PlannerCardLookupRow[]>(
      'SELECT id, board_id FROM cards WHERE id = ? LIMIT 1',
      [input.cardId]
    )
    const card = cardRows[0]
    if (!card) {
      throw new AppError({
        statusCode: 404,
        code: 'CARD_NOT_FOUND',
        message: 'La tarjeta solicitada no existe.'
      })
    }

    await assertBoardAccess(card.board_id, user, undefined, pool)

    const [existingLink] = await pool.execute<IdOnlyRow[]>(
      'SELECT id FROM planner_block_cards WHERE block_id = ? AND card_id = ? LIMIT 1',
      [blockId, input.cardId]
    )

    if (existingLink.length === 0) {
      await pool.execute(
        `INSERT INTO planner_block_cards (id, block_id, card_id, inbox_item_id, created_at)
         VALUES (?, ?, ?, NULL, UTC_TIMESTAMP(3))`,
        [crypto.randomUUID(), blockId, input.cardId]
      )
    }
  } else if (input.inboxItemId) {
    const [inboxRows] = await pool.execute<IdOnlyRow[]>(
      'SELECT id FROM inbox_items WHERE id = ? AND user_id = ? LIMIT 1',
      [input.inboxItemId, user.id]
    )
    if (inboxRows.length === 0) {
      throw new AppError({
        statusCode: 404,
        code: 'INBOX_ITEM_NOT_FOUND',
        message: 'El elemento de Inbox solicitado no existe.'
      })
    }

    const [existingLink] = await pool.execute<IdOnlyRow[]>(
      'SELECT id FROM planner_block_cards WHERE block_id = ? AND inbox_item_id = ? LIMIT 1',
      [blockId, input.inboxItemId]
    )

    if (existingLink.length === 0) {
      await pool.execute(
        `INSERT INTO planner_block_cards (id, block_id, card_id, inbox_item_id, created_at)
         VALUES (?, ?, NULL, ?, UTC_TIMESTAMP(3))`,
        [crypto.randomUUID(), blockId, input.inboxItemId]
      )
    }
  } else {
    throw new AppError({
      statusCode: 400,
      code: 'PLANNER_LINK_TARGET_REQUIRED',
      message: 'Debes indicar una tarjeta o un elemento de Inbox para vincular.'
    })
  }

  return fetchOwnedBlockWithLinksOrThrow(blockId, user.id, pool)
}

export const unlinkPlannerBlockItem = async (
  blockId: string,
  user: AuthUser,
  input: UnlinkPlannerBlockInput,
  deps?: RealtimeServiceDependencies
): Promise<UnlinkPlannerBlockResult> => {
  const pool = deps?.pool ?? getPool()
  await assertPlannerWriteAllowed(user, pool)

  const [blockRows] = await pool.execute<IdOnlyRow[]>(
    'SELECT id FROM planner_focus_blocks WHERE id = ? AND user_id = ? LIMIT 1',
    [blockId, user.id]
  )
  if (blockRows.length === 0) {
    throw new AppError({
      statusCode: 404,
      code: 'PLANNER_BLOCK_NOT_FOUND',
      message: 'El bloque de enfoque solicitado no existe.'
    })
  }

  let whereClause = ''
  const params: SqlParamValue[] = [blockId]

  if (input.linkId) {
    whereClause = 'id = ?'
    params.push(input.linkId)
  } else if (input.cardId) {
    whereClause = 'card_id = ?'
    params.push(input.cardId)
  } else if (input.inboxItemId) {
    whereClause = 'inbox_item_id = ?'
    params.push(input.inboxItemId)
  } else {
    throw new AppError({
      statusCode: 400,
      code: 'PLANNER_UNLINK_TARGET_REQUIRED',
      message: 'Debes indicar el vínculo, tarjeta o elemento de Inbox a desvincular.'
    })
  }

  const [result] = await pool.execute<ResultSetHeader>(
    `DELETE FROM planner_block_cards
     WHERE block_id = ? AND ${whereClause}`,
    params
  )

  if (result.affectedRows === 0) {
    throw new AppError({
      statusCode: 404,
      code: 'PLANNER_LINK_NOT_FOUND',
      message: 'El vínculo solicitado no existe en este bloque.'
    })
  }

  const block = await fetchOwnedBlockWithLinksOrThrow(blockId, user.id, pool)
  return {
    deleted: true,
    block
  }
}
