import crypto from 'node:crypto'
import type { ResultSetHeader } from 'mysql2/promise'
import { getPool } from '@/db/pool'
import { emitBoardUpdate } from '@/realtime/socketServer'
import { toIsoDateString } from '@/services/authService'
import type { AuthUser } from '@/types/auth'
import type { CardSummaryItem } from '@/types/kanban'
import type {
  CreateInboxItemInput,
  DeleteInboxItemResult,
  InboxItemRow,
  InboxItemSummary,
  InboxListResponse,
  InboxTargetListRow,
  MoveInboxToBoardInput,
  MoveInboxToBoardResult,
  NumericAggregateRow,
  RealtimeServiceDependencies,
  UpdateInboxItemInput
} from '@/types/realtimeAndAdmin'
import type { SqlParamValue } from '@/types/workspace'
import { assertBoardWriteAccess } from '@/utils/accessControl'
import { AppError } from '@/utils/appError'

const defaultPositionStep = 1000
const maxInboxItemsQuery = 200

const toNullableSqlDate = (raw: string | null | undefined): Date | null => {
  if (!raw) {
    return null
  }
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

const mapInboxRowToSummary = (row: InboxItemRow): InboxItemSummary => ({
  id: row.id,
  userId: row.user_id,
  title: row.title,
  description: row.description,
  dueDate: row.due_date ? toIsoDateString(row.due_date) : null,
  isDone: row.is_done === 1,
  position: Number(row.position),
  createdAt: toIsoDateString(row.created_at),
  updatedAt: toIsoDateString(row.updated_at)
})

export const listInboxItems = async (
  user: AuthUser,
  deps?: RealtimeServiceDependencies
): Promise<InboxListResponse> => {
  const pool = deps?.pool ?? getPool()
  const [rows] = await pool.execute<InboxItemRow[]>(
    `SELECT id, user_id, title, description, due_date, is_done, position, created_at, updated_at
     FROM inbox_items
     WHERE user_id = ?
     ORDER BY position ASC, created_at ASC
     LIMIT ${maxInboxItemsQuery}`,
    [user.id]
  )

  return {
    items: rows.map(mapInboxRowToSummary)
  }
}

export const createInboxItem = async (
  user: AuthUser,
  input: CreateInboxItemInput,
  deps?: RealtimeServiceDependencies
): Promise<InboxItemSummary> => {
  const pool = deps?.pool ?? getPool()
  const trimmedTitle = input.title.trim()
  const dueDate = toNullableSqlDate(input.dueDate)
  const description = input.description ?? null

  const [maxRows] = await pool.execute<NumericAggregateRow[]>(
    `SELECT COALESCE(MAX(position), 0) AS max_position
     FROM inbox_items
     WHERE user_id = ?
     LIMIT 1`,
    [user.id]
  )

  const currentMax = Number(maxRows[0]?.max_position ?? 0)
  const nextPosition = (Number.isFinite(currentMax) ? currentMax : 0) + defaultPositionStep
  const itemId = crypto.randomUUID()
  const nowIso = new Date().toISOString()

  await pool.execute(
    `INSERT INTO inbox_items (
       id, user_id, title, description, due_date, is_done, position, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, 0, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [itemId, user.id, trimmedTitle, description, dueDate, nextPosition]
  )

  return {
    id: itemId,
    userId: user.id,
    title: trimmedTitle,
    description,
    dueDate: dueDate ? dueDate.toISOString() : null,
    isDone: false,
    position: nextPosition,
    createdAt: nowIso,
    updatedAt: nowIso
  }
}

export const updateInboxItem = async (
  itemId: string,
  user: AuthUser,
  input: UpdateInboxItemInput,
  deps?: RealtimeServiceDependencies
): Promise<InboxItemSummary> => {
  const pool = deps?.pool ?? getPool()
  const [rows] = await pool.execute<InboxItemRow[]>(
    `SELECT id, user_id, title, description, due_date, is_done, position, created_at, updated_at
     FROM inbox_items
     WHERE id = ? AND user_id = ?
     LIMIT 1`,
    [itemId, user.id]
  )

  const existing = rows[0]
  if (!existing) {
    throw new AppError({
      statusCode: 404,
      code: 'INBOX_ITEM_NOT_FOUND',
      message: 'El elemento de Inbox solicitado no existe.'
    })
  }

  const assignments: string[] = []
  const params: SqlParamValue[] = []

  let nextTitle = existing.title
  let nextDescription = existing.description
  let nextDueDateIso = existing.due_date ? toIsoDateString(existing.due_date) : null
  let nextIsDone = existing.is_done === 1
  let nextPosition = Number(existing.position)

  if (input.title !== undefined) {
    nextTitle = input.title.trim()
    assignments.push('title = ?')
    params.push(nextTitle)
  }

  if (input.description !== undefined) {
    nextDescription = input.description
    assignments.push('description = ?')
    params.push(nextDescription)
  }

  if (input.dueDate !== undefined) {
    const parsedDue = toNullableSqlDate(input.dueDate)
    nextDueDateIso = parsedDue ? parsedDue.toISOString() : null
    assignments.push('due_date = ?')
    params.push(parsedDue)
  }

  if (input.isDone !== undefined) {
    nextIsDone = input.isDone
    assignments.push('is_done = ?')
    params.push(nextIsDone ? 1 : 0)
  }

  if (input.position !== undefined) {
    nextPosition = input.position
    assignments.push('position = ?')
    params.push(nextPosition)
  }

  if (assignments.length === 0) {
    return mapInboxRowToSummary(existing)
  }

  assignments.push('updated_at = UTC_TIMESTAMP(3)')
  params.push(itemId, user.id)

  await pool.execute(
    `UPDATE inbox_items
     SET ${assignments.join(', ')}
     WHERE id = ? AND user_id = ?`,
    params
  )

  return {
    id: existing.id,
    userId: existing.user_id,
    title: nextTitle,
    description: nextDescription,
    dueDate: nextDueDateIso,
    isDone: nextIsDone,
    position: nextPosition,
    createdAt: toIsoDateString(existing.created_at),
    updatedAt: new Date().toISOString()
  }
}

export const deleteInboxItem = async (
  itemId: string,
  user: AuthUser,
  deps?: RealtimeServiceDependencies
): Promise<DeleteInboxItemResult> => {
  const pool = deps?.pool ?? getPool()
  const [result] = await pool.execute<ResultSetHeader>(
    'DELETE FROM inbox_items WHERE id = ? AND user_id = ?',
    [itemId, user.id]
  )

  if (result.affectedRows === 0) {
    throw new AppError({
      statusCode: 404,
      code: 'INBOX_ITEM_NOT_FOUND',
      message: 'El elemento de Inbox solicitado no existe.'
    })
  }

  return {
    deleted: true,
    itemId
  }
}

export const moveInboxItemToBoard = async (
  itemId: string,
  user: AuthUser,
  input: MoveInboxToBoardInput,
  deps?: RealtimeServiceDependencies
): Promise<MoveInboxToBoardResult> => {
  const pool = deps?.pool ?? getPool()
  const connection = await pool.getConnection()

  let createdCard: CardSummaryItem | null = null
  let targetBoardId = ''

  try {
    await connection.beginTransaction()

    const [listRows] = await connection.execute<InboxTargetListRow[]>(
      `SELECT id, board_id, is_archived
       FROM lists
       WHERE id = ?
       LIMIT 1`,
      [input.targetListId]
    )

    const targetList = listRows[0]
    if (!targetList) {
      throw new AppError({
        statusCode: 404,
        code: 'LIST_NOT_FOUND',
        message: 'La lista de destino no existe.'
      })
    }

    if (targetList.is_archived === 1) {
      throw new AppError({
        statusCode: 409,
        code: 'LIST_ARCHIVED',
        message: 'No puedes mover tarjetas a una lista archivada.'
      })
    }

    targetBoardId = targetList.board_id
    await assertBoardWriteAccess(targetBoardId, user, undefined, connection)

    const [inboxRows] = await connection.execute<InboxItemRow[]>(
      `SELECT id, user_id, title, description, due_date, is_done, position, created_at, updated_at
       FROM inbox_items
       WHERE id = ? AND user_id = ?
       LIMIT 1`,
      [itemId, user.id]
    )

    const inboxItem = inboxRows[0]
    if (!inboxItem) {
      throw new AppError({
        statusCode: 404,
        code: 'INBOX_ITEM_NOT_FOUND',
        message: 'El elemento de Inbox solicitado no existe.'
      })
    }

    let nextPosition = input.position
    if (nextPosition === undefined) {
      const [maxRows] = await connection.execute<NumericAggregateRow[]>(
        `SELECT COALESCE(MAX(position), 0) AS max_position
         FROM cards
         WHERE list_id = ? AND is_archived = 0
         LIMIT 1`,
        [targetList.id]
      )
      const currentMax = Number(maxRows[0]?.max_position ?? 0)
      nextPosition = (Number.isFinite(currentMax) ? currentMax : 0) + defaultPositionStep
    }

    const cardId = crypto.randomUUID()
    const dueDate = inboxItem.due_date ? new Date(inboxItem.due_date) : null
    const isDone = inboxItem.is_done === 1
    const nowIso = new Date().toISOString()

    await connection.execute(
      `INSERT INTO cards (
         id, board_id, list_id, title, description, position, card_type,
         is_done, done_at, due_date, created_by, created_at, updated_at
       ) VALUES (
         ?, ?, ?, ?, ?, ?, 'standard',
         ?, ${isDone ? 'UTC_TIMESTAMP(3)' : 'NULL'}, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)
       )`,
      [
        cardId,
        targetBoardId,
        targetList.id,
        inboxItem.title,
        inboxItem.description,
        nextPosition,
        isDone ? 1 : 0,
        dueDate,
        user.id
      ]
    )

    // Preservar cualquier vínculo existente en el Planner al convertir el ítem a tarjeta
    await connection.execute(
      `UPDATE planner_block_cards
       SET card_id = ?, inbox_item_id = NULL
       WHERE inbox_item_id = ?`,
      [cardId, inboxItem.id]
    )

    await connection.execute('DELETE FROM inbox_items WHERE id = ? AND user_id = ?', [
      inboxItem.id,
      user.id
    ])

    await connection.commit()

    createdCard = {
      id: cardId,
      boardId: targetBoardId,
      listId: targetList.id,
      title: inboxItem.title,
      description: inboxItem.description,
      position: nextPosition,
      cardType: 'standard',
      linkUrl: null,
      isSeparator: false,
      isDone,
      doneAt: isDone ? nowIso : null,
      startDate: null,
      dueDate: dueDate ? dueDate.toISOString() : null,
      dueReminderMinutes: null,
      coverType: 'none',
      coverValue: null,
      coverSize: 'header',
      locationName: null,
      locationLat: null,
      locationLng: null,
      isArchived: false,
      archivedAt: null,
      version: 1,
      createdBy: user.id,
      createdAt: nowIso,
      updatedAt: nowIso
    }
  } catch (err) {
    await connection.rollback()
    throw err
  } finally {
    connection.release()
  }

  emitBoardUpdate({
    boardId: targetBoardId,
    entity: 'card',
    action: 'created',
    entityId: createdCard.id,
    actorId: user.id,
    timestamp: new Date().toISOString()
  })

  return {
    card: createdCard,
    movedFromInboxItemId: itemId
  }
}
