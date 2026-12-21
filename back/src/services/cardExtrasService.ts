import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import type { ResultSetHeader } from 'mysql2/promise'
import { loadAppConfig } from '@/config/env'
import { getPool } from '@/db/pool'
import { emitBoardUpdate } from '@/realtime/socketServer'
import { toIsoDateString } from '@/services/authService'
import {
  dispatchNotificationBestEffort,
  notifyWatchedEntitiesBestEffort
} from '@/services/notificationService'
import {
  buildCommentReactionsMap,
  canUserCommentOnBoard,
  getCardRowOrThrow,
  mapAttachmentRow
} from '@/services/cardService'
import {
  buildInPlaceholders,
  mapCardStickerRow,
  mapCustomFieldDefRow,
  mapCustomFieldValueRow,
  resolveStoredFilePath,
  safeUnlinkFile,
  toNullableNumber
} from '@/services/listService'
import { evaluateFeatureAccess, evaluateQuotaAccess } from '@/services/planService'
import type { AuthUser } from '@/types/auth'
import type {
  ActivityUndoRow,
  ApplyCardStickerInput,
  AttachmentDownloadInfo,
  AttachmentItem,
  AttachmentRecordRow,
  AttachmentUploadInput,
  AttachmentWithBoardRow,
  BoardCustomFieldsResponse,
  BoardMemberEligibilityRow,
  CardStickerItem,
  CardStickerJoinRow,
  CardStickerRecordRow,
  ChecklistItemJoinRow,
  ChecklistItemRecord,
  ChecklistItemWithCardBoardRow,
  ChecklistRecordRow,
  ChecklistSummary,
  ChecklistWithCardBoardRow,
  ChecklistWithItems,
  CommentItem,
  CommentJoinRow,
  CommentMentionSummary,
  CommentReactionRow,
  CommentsQuery,
  CommentWithBoardRow,
  CreateChecklistInput,
  CreateChecklistItemInput,
  CreateCommentInput,
  CreateCommentResult,
  CreateCustomFieldInput,
  CreateStickerInput,
  CustomFieldDefRecordRow,
  CustomFieldDefinitionItem,
  CustomFieldOptionItem,
  CustomFieldValJoinRow,
  CustomFieldValueItem,
  KanbanServiceDependencies,
  ListRecordRow,
  MaxPositionRow,
  MentionUserRow,
  MyChecklistItem,
  MyChecklistItemJoinRow,
  MyChecklistItemsQuery,
  ReorderChecklistItemsInput,
  SafeFileResolution,
  StickerItem,
  StickerRecordRow,
  StickersQuery,
  UndoActionPayload,
  UndoActivityResult,
  UpdateAttachmentInput,
  UpdateCardStickerInput,
  UpdateChecklistInput,
  UpdateChecklistItemInput,
  UpdateCommentInput,
  UpdateCustomFieldInput,
  UpsertCustomFieldValueInput
} from '@/types/kanban'
import type { QueryExecutor, SqlParamValue } from '@/types/workspace'
import {
  assertBoardAccess,
  assertBoardWriteAccess,
  assertWorkspaceAccess
} from '@/utils/accessControl'
import { recordActivityLog } from '@/utils/activityLogger'
import { AppError } from '@/utils/appError'

export const maxAttachmentHardLimitBytes = 250 * 1024 * 1024
export const maxStickerSizeBytes = 2 * 1024 * 1024

export const allowedAttachmentMimeTypes: string[] = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/csv',
  'text/markdown',
  'application/json',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip',
  'application/x-zip-compressed'
]

export const allowedStickerMimeTypes: string[] = ['image/png', 'image/webp', 'image/gif']

const attachmentExtensionByMime: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
  'text/csv': 'csv',
  'text/markdown': 'md',
  'application/json': 'json',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-powerpoint': 'ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'application/zip': 'zip',
  'application/x-zip-compressed': 'zip'
}

const stickerExtensionByMime: Record<string, string> = {
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif'
}

const stickerMimeByExtension: Record<string, string> = {
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif'
}

const safeStickerFileRegex =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|webp|gif)$/i

const defaultPositionStep = 1000
const maxCommentsPageLimit = 100
const maxMyChecklistItemsLimit = 100
const maxStickersLimit = 100
const maxMentionsPerComment = 50
const mentionRegex = /(?:^|[\s(])@([a-zA-Z0-9._-]{2,80})/g

const detectBinaryMagicMime = (header: Buffer): string | null => {
  if (header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
    return 'image/jpeg'
  }
  if (
    header.length >= 8 &&
    header[0] === 0x89 &&
    header[1] === 0x50 &&
    header[2] === 0x4e &&
    header[3] === 0x47 &&
    header[4] === 0x0d &&
    header[5] === 0x0a &&
    header[6] === 0x1a &&
    header[7] === 0x0a
  ) {
    return 'image/png'
  }
  if (
    header.length >= 12 &&
    header.subarray(0, 4).toString('ascii') === 'RIFF' &&
    header.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp'
  }
  if (
    header.length >= 6 &&
    (header.subarray(0, 6).toString('ascii') === 'GIF87a' ||
      header.subarray(0, 6).toString('ascii') === 'GIF89a')
  ) {
    return 'image/gif'
  }
  if (header.length >= 5 && header.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'application/pdf'
  }
  return null
}

const readHeaderBytes = async (fileBuffer?: Buffer, filePath?: string): Promise<Buffer> => {
  if (fileBuffer) {
    return fileBuffer.subarray(0, 16)
  }
  if (!filePath) {
    return Buffer.alloc(0)
  }
  const handle = await fs.open(filePath, 'r')
  try {
    const chunk = Buffer.alloc(16)
    const { bytesRead } = await handle.read(chunk, 0, 16, 0)
    return chunk.subarray(0, bytesRead)
  } finally {
    await handle.close()
  }
}

const mapChecklistItemRow = (row: ChecklistItemJoinRow): ChecklistItemRecord => ({
  id: row.id,
  checklistId: row.checklist_id,
  title: row.title,
  isCompleted: row.is_completed === 1,
  position: Number(row.position),
  assigneeId: row.assignee_id,
  assigneeUsername: row.assignee_username,
  assigneeFullName: row.assignee_full_name,
  assigneeAvatarUrl: row.assignee_avatar_url,
  dueDate: row.due_date ? toIsoDateString(row.due_date) : null,
  createdAt: toIsoDateString(row.created_at),
  updatedAt: toIsoDateString(row.updated_at)
})

const mapStickerRow = (row: StickerRecordRow): StickerItem => ({
  id: row.id,
  workspaceId: row.workspace_id,
  userId: row.user_id,
  name: row.name,
  category: row.category,
  assetUrl: row.asset_url,
  isAnimated: row.is_animated === 1,
  isSystem: row.is_system === 1,
  createdAt: toIsoDateString(row.created_at)
})

const getChecklistWithBoardOrThrow = async (
  checklistId: string,
  executor: QueryExecutor
): Promise<ChecklistWithCardBoardRow> => {
  const [rows] = await executor.execute<ChecklistWithCardBoardRow[]>(
    `SELECT ch.id, ch.card_id, c.board_id, ch.title, ch.position, ch.created_at
     FROM checklists ch
     INNER JOIN cards c ON c.id = ch.card_id
     WHERE ch.id = ?
     LIMIT 1`,
    [checklistId]
  )
  const row = rows[0]
  if (!row) {
    throw new AppError({
      statusCode: 404,
      code: 'CHECKLIST_NOT_FOUND',
      message: 'La checklist solicitada no existe.'
    })
  }
  return row
}

const getChecklistItemWithBoardOrThrow = async (
  itemId: string,
  executor: QueryExecutor
): Promise<ChecklistItemWithCardBoardRow> => {
  const [rows] = await executor.execute<ChecklistItemWithCardBoardRow[]>(
    `SELECT ci.id, ci.checklist_id, ch.card_id, c.board_id, ci.title, ci.is_completed,
            ci.position, ci.assignee_id, ci.due_date, ci.created_at, ci.updated_at
     FROM checklist_items ci
     INNER JOIN checklists ch ON ch.id = ci.checklist_id
     INNER JOIN cards c ON c.id = ch.card_id
     WHERE ci.id = ?
     LIMIT 1`,
    [itemId]
  )
  const row = rows[0]
  if (!row) {
    throw new AppError({
      statusCode: 404,
      code: 'CHECKLIST_ITEM_NOT_FOUND',
      message: 'El ítem de checklist solicitado no existe.'
    })
  }
  return row
}

const assertAssigneeEligibleForBoard = async (
  assigneeId: string,
  boardId: string,
  workspaceId: string,
  executor: QueryExecutor
): Promise<void> => {
  const [rows] = await executor.execute<BoardMemberEligibilityRow[]>(
    `SELECT u.id AS user_id,
            u.username,
            u.full_name,
            u.avatar_url,
            u.is_active,
            CASE WHEN bm.user_id IS NOT NULL THEN 1 ELSE 0 END AS has_board_membership,
            CASE WHEN wm.user_id IS NOT NULL THEN 1 ELSE 0 END AS has_workspace_membership
     FROM users u
     LEFT JOIN board_members bm ON bm.user_id = u.id AND bm.board_id = ?
     LEFT JOIN workspace_members wm ON wm.user_id = u.id AND wm.workspace_id = ?
     WHERE u.id = ?
     LIMIT 1`,
    [boardId, workspaceId, assigneeId]
  )
  const target = rows[0]
  if (!target || target.is_active !== 1) {
    throw new AppError({
      statusCode: 404,
      code: 'USER_NOT_FOUND',
      message: 'El usuario asignado no existe o no está activo.'
    })
  }
  if (target.has_board_membership !== 1 && target.has_workspace_membership !== 1) {
    throw new AppError({
      statusCode: 403,
      code: 'MEMBER_NOT_IN_BOARD',
      message: 'Solo puedes asignar ítems a miembros del tablero o espacio de trabajo.'
    })
  }
}

const parseOptionalSqlDate = (raw: string | null | undefined): Date | null => {
  if (!raw) {
    return null
  }
  const parsed = new Date(raw)
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError({
      statusCode: 400,
      code: 'INVALID_DATE_VALUE',
      message: 'La fecha proporcionada no es válida.'
    })
  }
  return parsed
}

const getChecklistItemDetailOrThrow = async (
  itemId: string,
  executor: QueryExecutor
): Promise<ChecklistItemRecord> => {
  const [rows] = await executor.execute<ChecklistItemJoinRow[]>(
    `SELECT ci.id, ci.checklist_id, ci.title, ci.is_completed, ci.position,
            ci.assignee_id, u.username AS assignee_username, u.full_name AS assignee_full_name,
            u.avatar_url AS assignee_avatar_url, ci.due_date, ci.created_at, ci.updated_at
     FROM checklist_items ci
     LEFT JOIN users u ON u.id = ci.assignee_id
     WHERE ci.id = ?
     LIMIT 1`,
    [itemId]
  )
  return mapChecklistItemRow(rows[0])
}

export const createChecklist = async (
  cardId: string,
  user: AuthUser,
  input: CreateChecklistInput,
  deps?: KanbanServiceDependencies
): Promise<ChecklistWithItems> => {
  const pool = deps?.pool ?? getPool()
  const card = await getCardRowOrThrow(cardId, pool)
  await assertBoardWriteAccess(card.board_id, user, undefined, pool)

  const [maxRows] = await pool.execute<MaxPositionRow[]>(
    'SELECT MAX(position) AS max_position FROM checklists WHERE card_id = ?',
    [cardId]
  )
  const position =
    input.position ?? (toNullableNumber(maxRows[0]?.max_position) ?? 0) + defaultPositionStep
  const checklistId = crypto.randomUUID()

  await pool.execute(
    `INSERT INTO checklists (id, card_id, title, position, created_at)
     VALUES (?, ?, ?, ?, UTC_TIMESTAMP(3))`,
    [checklistId, cardId, input.title.trim(), position]
  )

  const [rows] = await pool.execute<ChecklistRecordRow[]>(
    'SELECT id, card_id, title, position, created_at FROM checklists WHERE id = ? LIMIT 1',
    [checklistId]
  )
  const created = rows[0]
  return {
    id: created.id,
    cardId: created.card_id,
    title: created.title,
    position: Number(created.position),
    createdAt: toIsoDateString(created.created_at),
    items: []
  }
}

export const updateChecklist = async (
  checklistId: string,
  user: AuthUser,
  input: UpdateChecklistInput,
  deps?: KanbanServiceDependencies
): Promise<ChecklistSummary> => {
  const pool = deps?.pool ?? getPool()
  const checklist = await getChecklistWithBoardOrThrow(checklistId, pool)
  await assertBoardWriteAccess(checklist.board_id, user, undefined, pool)

  const setClauses: string[] = []
  const params: SqlParamValue[] = []
  if (input.title !== undefined) {
    setClauses.push('title = ?')
    params.push(input.title.trim())
  }
  if (input.position !== undefined) {
    setClauses.push('position = ?')
    params.push(input.position)
  }

  if (setClauses.length > 0) {
    params.push(checklistId)
    await pool.execute(`UPDATE checklists SET ${setClauses.join(', ')} WHERE id = ?`, params)
  }

  const [rows] = await pool.execute<ChecklistRecordRow[]>(
    'SELECT id, card_id, title, position, created_at FROM checklists WHERE id = ? LIMIT 1',
    [checklistId]
  )
  const updated = rows[0]
  return {
    id: updated.id,
    cardId: updated.card_id,
    title: updated.title,
    position: Number(updated.position),
    createdAt: toIsoDateString(updated.created_at)
  }
}

export const deleteChecklist = async (
  checklistId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<{ checklistId: string; deleted: true }> => {
  const pool = deps?.pool ?? getPool()
  const checklist = await getChecklistWithBoardOrThrow(checklistId, pool)
  await assertBoardWriteAccess(checklist.board_id, user, undefined, pool)

  await pool.execute('DELETE FROM checklists WHERE id = ?', [checklistId])
  return { checklistId, deleted: true }
}

export const createChecklistItem = async (
  checklistId: string,
  user: AuthUser,
  input: CreateChecklistItemInput,
  deps?: KanbanServiceDependencies
): Promise<ChecklistItemRecord> => {
  const pool = deps?.pool ?? getPool()
  const checklist = await getChecklistWithBoardOrThrow(checklistId, pool)
  const access = await assertBoardWriteAccess(checklist.board_id, user, undefined, pool)

  if (input.assigneeId) {
    await assertAssigneeEligibleForBoard(
      input.assigneeId,
      checklist.board_id,
      access.workspace.id,
      pool
    )
  }

  const [maxRows] = await pool.execute<MaxPositionRow[]>(
    'SELECT MAX(position) AS max_position FROM checklist_items WHERE checklist_id = ?',
    [checklistId]
  )
  const position =
    input.position ?? (toNullableNumber(maxRows[0]?.max_position) ?? 0) + defaultPositionStep
  const itemId = crypto.randomUUID()

  await pool.execute(
    `INSERT INTO checklist_items (
       id, checklist_id, title, is_completed, position, assignee_id, due_date, created_at, updated_at
     ) VALUES (?, ?, ?, 0, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [
      itemId,
      checklistId,
      input.title.trim(),
      position,
      input.assigneeId ?? null,
      parseOptionalSqlDate(input.dueDate)
    ]
  )

  const createdItem = await getChecklistItemDetailOrThrow(itemId, pool)

  emitBoardUpdate({
    boardId: checklist.board_id,
    entity: 'checklist',
    action: 'created',
    entityId: itemId,
    actorId: user.id,
    timestamp: new Date().toISOString()
  })

  if (input.assigneeId) {
    await dispatchNotificationBestEffort(
      {
        eventType: 'checklist_item_assigned',
        actorId: user.id,
        recipientUserIds: [input.assigneeId],
        entityType: 'checklist_item',
        entityId: itemId,
        boardId: checklist.board_id,
        cardId: checklist.card_id,
        title: 'Te asignaron un ítem de checklist',
        body: `${user.fullName} te asignó "${createdItem.title}".`,
        linkPath: `/boards/${checklist.board_id}?card=${checklist.card_id}`
      },
      deps
    )
  }

  return createdItem
}

export const updateChecklistItem = async (
  itemId: string,
  user: AuthUser,
  input: UpdateChecklistItemInput,
  deps?: KanbanServiceDependencies,
  expectedChecklistId?: string
): Promise<ChecklistItemRecord> => {
  const pool = deps?.pool ?? getPool()
  const existing = await getChecklistItemWithBoardOrThrow(itemId, pool)
  if (expectedChecklistId && existing.checklist_id !== expectedChecklistId) {
    throw new AppError({
      statusCode: 404,
      code: 'CHECKLIST_ITEM_NOT_FOUND',
      message: 'El ítem de checklist solicitado no existe.'
    })
  }
  const access = await assertBoardWriteAccess(existing.board_id, user, undefined, pool)

  if (input.assigneeId !== undefined && input.assigneeId !== null) {
    await assertAssigneeEligibleForBoard(
      input.assigneeId,
      existing.board_id,
      access.workspace.id,
      pool
    )
  }

  const setClauses: string[] = []
  const params: SqlParamValue[] = []

  if (input.title !== undefined) {
    setClauses.push('title = ?')
    params.push(input.title.trim())
  }
  if (input.isCompleted !== undefined) {
    setClauses.push('is_completed = ?')
    params.push(input.isCompleted ? 1 : 0)
  }
  if (input.position !== undefined) {
    setClauses.push('position = ?')
    params.push(input.position)
  }
  if (input.assigneeId !== undefined) {
    setClauses.push('assignee_id = ?')
    params.push(input.assigneeId)
  }
  if (input.dueDate !== undefined) {
    setClauses.push('due_date = ?')
    params.push(parseOptionalSqlDate(input.dueDate))
  }

  if (setClauses.length > 0) {
    setClauses.push('updated_at = UTC_TIMESTAMP(3)')
    params.push(itemId)
    await pool.execute(`UPDATE checklist_items SET ${setClauses.join(', ')} WHERE id = ?`, params)
  }

  const updatedItem = await getChecklistItemDetailOrThrow(itemId, pool)

  emitBoardUpdate({
    boardId: existing.board_id,
    entity: 'checklist',
    action: 'updated',
    entityId: itemId,
    actorId: user.id,
    timestamp: new Date().toISOString()
  })

  if (
    input.assigneeId !== undefined &&
    input.assigneeId !== null &&
    input.assigneeId !== existing.assignee_id
  ) {
    await dispatchNotificationBestEffort(
      {
        eventType: 'checklist_item_assigned',
        actorId: user.id,
        recipientUserIds: [input.assigneeId],
        entityType: 'checklist_item',
        entityId: itemId,
        boardId: existing.board_id,
        cardId: existing.card_id,
        title: 'Te asignaron un ítem de checklist',
        body: `${user.fullName} te asignó "${updatedItem.title}".`,
        linkPath: `/boards/${existing.board_id}?card=${existing.card_id}`
      },
      deps
    )
  }

  return updatedItem
}

export const deleteChecklistItem = async (
  itemId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies,
  expectedChecklistId?: string
): Promise<{ itemId: string; deleted: true }> => {
  const pool = deps?.pool ?? getPool()
  const existing = await getChecklistItemWithBoardOrThrow(itemId, pool)
  if (expectedChecklistId && existing.checklist_id !== expectedChecklistId) {
    throw new AppError({
      statusCode: 404,
      code: 'CHECKLIST_ITEM_NOT_FOUND',
      message: 'El ítem de checklist solicitado no existe.'
    })
  }
  await assertBoardWriteAccess(existing.board_id, user, undefined, pool)

  await pool.execute('DELETE FROM checklist_items WHERE id = ?', [itemId])
  return { itemId, deleted: true }
}

export const reorderChecklistItems = async (
  checklistId: string,
  user: AuthUser,
  input: ReorderChecklistItemsInput,
  deps?: KanbanServiceDependencies
): Promise<ChecklistItemRecord[]> => {
  const pool = deps?.pool ?? getPool()
  const checklist = await getChecklistWithBoardOrThrow(checklistId, pool)
  await assertBoardWriteAccess(checklist.board_id, user, undefined, pool)

  const normalized =
    input.items && input.items.length > 0
      ? input.items
      : (input.itemIds ?? []).map((id, idx) => ({
          id,
          position: (idx + 1) * defaultPositionStep
        }))

  if (normalized.length === 0) {
    throw new AppError({
      statusCode: 400,
      code: 'EMPTY_REORDER_PAYLOAD',
      message: 'Debes enviar al menos un ítem para reordenar.'
    })
  }

  const uniqueIds = Array.from(new Set(normalized.map(item => item.id)))
  if (uniqueIds.length !== normalized.length) {
    throw new AppError({
      statusCode: 400,
      code: 'DUPLICATE_ITEM_IDS',
      message: 'Existen identificadores duplicados al reordenar ítems.'
    })
  }

  const placeholders = buildInPlaceholders(uniqueIds.length)
  const [existingRows] = await pool.execute<ChecklistItemJoinRow[]>(
    `SELECT id, checklist_id, title, is_completed, position, assignee_id,
            NULL AS assignee_username, NULL AS assignee_full_name, NULL AS assignee_avatar_url,
            due_date, created_at, updated_at
     FROM checklist_items
     WHERE checklist_id = ? AND id IN (${placeholders})`,
    [checklistId, ...uniqueIds]
  )

  if (existingRows.length !== uniqueIds.length) {
    throw new AppError({
      statusCode: 404,
      code: 'CHECKLIST_ITEM_NOT_FOUND',
      message: 'Uno o más ítems no pertenecen a esta checklist.'
    })
  }

  const caseSegments: string[] = []
  const params: SqlParamValue[] = []
  for (const item of normalized) {
    caseSegments.push('WHEN ? THEN ?')
    params.push(item.id, item.position)
  }
  params.push(checklistId, ...uniqueIds)

  await pool.execute(
    `UPDATE checklist_items
     SET position = CASE id ${caseSegments.join(' ')} END,
         updated_at = UTC_TIMESTAMP(3)
     WHERE checklist_id = ? AND id IN (${placeholders})`,
    params
  )

  const [updatedRows] = await pool.execute<ChecklistItemJoinRow[]>(
    `SELECT ci.id, ci.checklist_id, ci.title, ci.is_completed, ci.position,
            ci.assignee_id, u.username AS assignee_username, u.full_name AS assignee_full_name,
            u.avatar_url AS assignee_avatar_url, ci.due_date, ci.created_at, ci.updated_at
     FROM checklist_items ci
     LEFT JOIN users u ON u.id = ci.assignee_id
     WHERE ci.checklist_id = ?
     ORDER BY ci.position ASC
     LIMIT 500`,
    [checklistId]
  )

  return updatedRows.map(mapChecklistItemRow)
}

export const getMyChecklistItems = async (
  user: AuthUser,
  query: MyChecklistItemsQuery,
  deps?: KanbanServiceDependencies
): Promise<MyChecklistItem[]> => {
  const pool = deps?.pool ?? getPool()
  const limit = Math.min(Math.max(query.limit ?? 50, 1), maxMyChecklistItemsLimit)
  const offset = Math.max(query.offset ?? 0, 0)
  const completedClause = query.includeCompleted ? '' : 'AND ci.is_completed = 0'
  const accessClause =
    user.role === 'admin'
      ? ''
      : `AND (
           bm.user_id IS NOT NULL
           OR (b.visibility = 'workspace' AND wm.user_id IS NOT NULL)
           OR wm.role IN ('owner', 'admin')
           OR b.visibility = 'public'
         )`

  const [rows] = await pool.execute<MyChecklistItemJoinRow[]>(
    `SELECT ci.id,
            ci.checklist_id,
            ch.title AS checklist_title,
            c.id AS card_id,
            c.title AS card_title,
            b.id AS board_id,
            b.title AS board_title,
            ci.title,
            ci.is_completed,
            ci.due_date,
            ci.updated_at
     FROM checklist_items ci
     INNER JOIN checklists ch ON ch.id = ci.checklist_id
     INNER JOIN cards c ON c.id = ch.card_id
     INNER JOIN lists l ON l.id = c.list_id AND l.is_archived = 0
     INNER JOIN boards b ON b.id = c.board_id
     LEFT JOIN board_members bm ON bm.board_id = b.id AND bm.user_id = ?
     LEFT JOIN workspace_members wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ?
     WHERE ci.assignee_id = ?
       AND c.is_archived = 0
       AND b.is_closed = 0
       ${accessClause}
       ${completedClause}
     ORDER BY (ci.due_date IS NULL) ASC, ci.due_date ASC, ci.updated_at DESC
     LIMIT ${limit} OFFSET ${offset}`,
    [user.id, user.id, user.id]
  )

  return rows.map(row => ({
    id: row.id,
    checklistId: row.checklist_id,
    checklistTitle: row.checklist_title,
    cardId: row.card_id,
    cardTitle: row.card_title,
    boardId: row.board_id,
    boardTitle: row.board_title,
    title: row.title,
    isCompleted: row.is_completed === 1,
    dueDate: row.due_date ? toIsoDateString(row.due_date) : null,
    updatedAt: toIsoDateString(row.updated_at)
  }))
}

export const preValidateAttachmentUpload = async (
  cardId: string,
  user: AuthUser,
  contentLengthBytes?: number | null,
  deps?: KanbanServiceDependencies
): Promise<void> => {
  const pool = deps?.pool ?? getPool()
  const card = await getCardRowOrThrow(cardId, pool)
  const access = await assertBoardWriteAccess(card.board_id, user, undefined, pool)

  if (
    contentLengthBytes !== undefined &&
    contentLengthBytes !== null &&
    Number.isFinite(contentLengthBytes) &&
    contentLengthBytes > 0
  ) {
    const quota = evaluateQuotaAccess(
      access.workspace.planTier,
      'attachmentSizeBytes',
      0,
      contentLengthBytes
    )
    if (!quota.allowed) {
      throw new AppError({
        statusCode: 413,
        code: 'ATTACHMENT_TOO_LARGE',
        message: quota.reason,
        requiredPlan: quota.requiredPlan ?? undefined
      })
    }
  }
}

export const uploadCardAttachment = async (
  cardId: string,
  user: AuthUser,
  fileInput: AttachmentUploadInput,
  deps?: KanbanServiceDependencies
): Promise<AttachmentItem> => {
  const pool = deps?.pool ?? getPool()
  const config = deps?.config ?? loadAppConfig()
  let writtenFilePath: string | null = null

  try {
    const card = await getCardRowOrThrow(cardId, pool)
    const access = await assertBoardWriteAccess(card.board_id, user, undefined, pool)

    if (!allowedAttachmentMimeTypes.includes(fileInput.mimeType)) {
      throw new AppError({
        statusCode: 400,
        code: 'INVALID_ATTACHMENT_TYPE',
        message: 'Tipo de archivo no permitido para adjuntos.'
      })
    }

    const quota = evaluateQuotaAccess(
      access.workspace.planTier,
      'attachmentSizeBytes',
      0,
      fileInput.sizeBytes
    )
    if (!quota.allowed) {
      throw new AppError({
        statusCode: 413,
        code: 'ATTACHMENT_TOO_LARGE',
        message: quota.reason,
        requiredPlan: quota.requiredPlan ?? undefined
      })
    }

    const requiresMagicCheck =
      fileInput.mimeType.startsWith('image/') || fileInput.mimeType === 'application/pdf'
    if (requiresMagicCheck) {
      const header = await readHeaderBytes(fileInput.buffer, fileInput.tempFilePath)
      const detectedMime = detectBinaryMagicMime(header)
      if (!detectedMime || detectedMime !== fileInput.mimeType) {
        throw new AppError({
          statusCode: 400,
          code: 'INVALID_ATTACHMENT_CONTENT',
          message: 'El contenido del archivo no coincide con el formato declarado.'
        })
      }
    }

    const attachmentId = crypto.randomUUID()
    const safeExtension = attachmentExtensionByMime[fileInput.mimeType] ?? 'bin'
    const relativePath = path.posix.join('attachments', `${attachmentId}.${safeExtension}`)
    const attachmentsDir = path.resolve(config.uploadDir, 'attachments')
    await fs.mkdir(attachmentsDir, { recursive: true })

    const targetAbsPath = resolveStoredFilePath(config.uploadDir, relativePath)
    if (!targetAbsPath) {
      throw new AppError({
        statusCode: 500,
        code: 'STORAGE_PATH_INVALID',
        message: 'No se pudo preparar la ubicación del adjunto.'
      })
    }

    if (fileInput.buffer) {
      await fs.writeFile(targetAbsPath, fileInput.buffer)
      writtenFilePath = targetAbsPath
    } else if (fileInput.tempFilePath) {
      await fs.rename(fileInput.tempFilePath, targetAbsPath)
      writtenFilePath = targetAbsPath
    } else {
      throw new AppError({
        statusCode: 400,
        code: 'ATTACHMENT_FILE_REQUIRED',
        message: 'Debes adjuntar un archivo válido.'
      })
    }

    const safeDisplayName = path.basename(fileInput.originalName).trim().slice(0, 255) || 'adjunto'

    await pool.execute(
      `INSERT INTO attachments (
         id, card_id, uploaded_by, file_name, mime_type, size_bytes, storage_path, is_cover, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, UTC_TIMESTAMP(3))`,
      [
        attachmentId,
        cardId,
        user.id,
        safeDisplayName,
        fileInput.mimeType,
        fileInput.sizeBytes,
        relativePath
      ]
    )

    await recordActivityLog(
      {
        workspaceId: access.workspace.id,
        boardId: card.board_id,
        cardId,
        actorId: user.id,
        actionType: 'card.attachment_added',
        summary: `${user.fullName} adjuntó "${safeDisplayName}" a la tarjeta.`,
        metadata: { attachmentId, sizeBytes: fileInput.sizeBytes }
      },
      pool
    )

    const [rows] = await pool.execute<AttachmentRecordRow[]>(
      `SELECT id, card_id, uploaded_by, file_name, mime_type, size_bytes, storage_path, is_cover, created_at
       FROM attachments
       WHERE id = ?
       LIMIT 1`,
      [attachmentId]
    )
    return mapAttachmentRow(rows[0])
  } catch (err) {
    if (writtenFilePath) {
      await safeUnlinkFile(writtenFilePath)
    } else if (fileInput.tempFilePath) {
      await safeUnlinkFile(fileInput.tempFilePath)
    }
    throw err
  }
}

export const getAttachmentForDownload = async (
  attachmentId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<AttachmentDownloadInfo> => {
  const pool = deps?.pool ?? getPool()
  const config = deps?.config ?? loadAppConfig()

  const [rows] = await pool.execute<AttachmentWithBoardRow[]>(
    `SELECT a.id, a.card_id, a.uploaded_by, a.file_name, a.mime_type, a.size_bytes,
            a.storage_path, a.is_cover, a.created_at, c.board_id
     FROM attachments a
     INNER JOIN cards c ON c.id = a.card_id
     WHERE a.id = ?
     LIMIT 1`,
    [attachmentId]
  )
  const attachment = rows[0]
  if (!attachment) {
    throw new AppError({
      statusCode: 404,
      code: 'ATTACHMENT_NOT_FOUND',
      message: 'El adjunto solicitado no existe.'
    })
  }

  await assertBoardAccess(attachment.board_id, user, undefined, pool)

  const resolvedPath = resolveStoredFilePath(config.uploadDir, attachment.storage_path)
  if (!resolvedPath) {
    throw new AppError({
      statusCode: 404,
      code: 'ATTACHMENT_NOT_FOUND',
      message: 'El archivo adjunto no está disponible.'
    })
  }

  try {
    await fs.access(resolvedPath)
  } catch {
    throw new AppError({
      statusCode: 404,
      code: 'ATTACHMENT_NOT_FOUND',
      message: 'El archivo adjunto no fue encontrado.'
    })
  }

  return {
    id: attachment.id,
    fileName: attachment.file_name,
    mimeType: attachment.mime_type,
    filePath: resolvedPath
  }
}

export const updateAttachment = async (
  attachmentId: string,
  user: AuthUser,
  input: UpdateAttachmentInput,
  deps?: KanbanServiceDependencies
): Promise<AttachmentItem> => {
  const pool = deps?.pool ?? getPool()
  const [rows] = await pool.execute<AttachmentWithBoardRow[]>(
    `SELECT a.id, a.card_id, a.uploaded_by, a.file_name, a.mime_type, a.size_bytes,
            a.storage_path, a.is_cover, a.created_at, c.board_id
     FROM attachments a
     INNER JOIN cards c ON c.id = a.card_id
     WHERE a.id = ?
     LIMIT 1`,
    [attachmentId]
  )
  const attachment = rows[0]
  if (!attachment) {
    throw new AppError({
      statusCode: 404,
      code: 'ATTACHMENT_NOT_FOUND',
      message: 'El adjunto solicitado no existe.'
    })
  }

  await assertBoardWriteAccess(attachment.board_id, user, undefined, pool)

  if (input.isCover && !attachment.mime_type.startsWith('image/')) {
    throw new AppError({
      statusCode: 400,
      code: 'COVER_REQUIRES_IMAGE',
      message: 'Solo puedes establecer una imagen como portada de tarjeta.'
    })
  }

  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()

    if (input.isCover) {
      await connection.execute('UPDATE attachments SET is_cover = 0 WHERE card_id = ?', [
        attachment.card_id
      ])
      await connection.execute('UPDATE attachments SET is_cover = 1 WHERE id = ?', [attachmentId])
      await connection.execute(
        `UPDATE cards
         SET cover_type = 'attachment', cover_value = ?, version = version + 1, updated_at = UTC_TIMESTAMP(3)
         WHERE id = ?`,
        [`/api/attachments/${attachmentId}/download`, attachment.card_id]
      )
    } else {
      await connection.execute('UPDATE attachments SET is_cover = 0 WHERE id = ?', [attachmentId])
      await connection.execute(
        `UPDATE cards
         SET cover_type = 'none', cover_value = NULL, version = version + 1, updated_at = UTC_TIMESTAMP(3)
         WHERE id = ? AND cover_type = 'attachment' AND cover_value = ?`,
        [attachment.card_id, `/api/attachments/${attachmentId}/download`]
      )
    }

    const [updatedRows] = await connection.execute<AttachmentRecordRow[]>(
      `SELECT id, card_id, uploaded_by, file_name, mime_type, size_bytes, storage_path, is_cover, created_at
       FROM attachments
       WHERE id = ?
       LIMIT 1`,
      [attachmentId]
    )
    await connection.commit()
    return mapAttachmentRow(updatedRows[0])
  } catch (err) {
    await connection.rollback()
    throw err
  } finally {
    connection.release()
  }
}

export const deleteAttachment = async (
  attachmentId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<{ attachmentId: string; deleted: true }> => {
  const pool = deps?.pool ?? getPool()
  const config = deps?.config ?? loadAppConfig()
  const [rows] = await pool.execute<AttachmentWithBoardRow[]>(
    `SELECT a.id, a.card_id, a.uploaded_by, a.file_name, a.mime_type, a.size_bytes,
            a.storage_path, a.is_cover, a.created_at, c.board_id
     FROM attachments a
     INNER JOIN cards c ON c.id = a.card_id
     WHERE a.id = ?
     LIMIT 1`,
    [attachmentId]
  )
  const attachment = rows[0]
  if (!attachment) {
    throw new AppError({
      statusCode: 404,
      code: 'ATTACHMENT_NOT_FOUND',
      message: 'El adjunto solicitado no existe.'
    })
  }

  await assertBoardWriteAccess(attachment.board_id, user, undefined, pool)

  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()
    await connection.execute('DELETE FROM attachments WHERE id = ?', [attachmentId])
    if (attachment.is_cover === 1) {
      await connection.execute(
        `UPDATE cards
         SET cover_type = 'none', cover_value = NULL, version = version + 1, updated_at = UTC_TIMESTAMP(3)
         WHERE id = ?`,
        [attachment.card_id]
      )
    }
    await connection.commit()
  } catch (err) {
    await connection.rollback()
    throw err
  } finally {
    connection.release()
  }

  const resolvedPath = resolveStoredFilePath(config.uploadDir, attachment.storage_path)
  if (resolvedPath) {
    await safeUnlinkFile(resolvedPath)
  }

  return { attachmentId, deleted: true }
}

export const extractMentionUsernames = (body: string): string[] => {
  const found = new Set<string>()
  const matcher = new RegExp(mentionRegex.source, 'g')
  let match = matcher.exec(body)
  while (match !== null) {
    const username = match[1]?.toLowerCase()
    if (username) {
      found.add(username)
      if (found.size >= maxMentionsPerComment) {
        break
      }
    }
    match = matcher.exec(body)
  }
  return Array.from(found)
}

export const listCardComments = async (
  cardId: string,
  user: AuthUser,
  query: CommentsQuery,
  deps?: KanbanServiceDependencies
): Promise<CommentItem[]> => {
  const pool = deps?.pool ?? getPool()
  const card = await getCardRowOrThrow(cardId, pool)
  await assertBoardAccess(card.board_id, user, undefined, pool)

  const limit = Math.min(Math.max(query.limit ?? 50, 1), maxCommentsPageLimit)
  const offset = Math.max(query.offset ?? 0, 0)

  const [commentRows] = await pool.execute<CommentJoinRow[]>(
    `SELECT c.id, c.card_id, c.user_id, u.username, u.full_name, u.avatar_url,
            c.body, c.edited_at, c.created_at
     FROM comments c
     INNER JOIN users u ON u.id = c.user_id
     WHERE c.card_id = ?
     ORDER BY c.created_at DESC
     LIMIT ${limit} OFFSET ${offset}`,
    [cardId]
  )

  if (commentRows.length === 0) {
    return []
  }

  const commentIds = commentRows.map(row => row.id)
  const [reactionRows] = await pool.execute<CommentReactionRow[]>(
    `SELECT comment_id, user_id, emoji
     FROM comment_reactions
     WHERE comment_id IN (${buildInPlaceholders(commentIds.length)})
     LIMIT 2000`,
    commentIds
  )
  const reactionsMap = buildCommentReactionsMap(reactionRows, user.id)

  return commentRows.map(row => ({
    id: row.id,
    cardId: row.card_id,
    userId: row.user_id,
    username: row.username,
    fullName: row.full_name,
    avatarUrl: row.avatar_url,
    body: row.body,
    editedAt: row.edited_at ? toIsoDateString(row.edited_at) : null,
    createdAt: toIsoDateString(row.created_at),
    reactions: reactionsMap.get(row.id) ?? []
  }))
}

export const createCardComment = async (
  cardId: string,
  user: AuthUser,
  input: CreateCommentInput,
  deps?: KanbanServiceDependencies
): Promise<CreateCommentResult> => {
  const pool = deps?.pool ?? getPool()
  const card = await getCardRowOrThrow(cardId, pool)
  const access = await assertBoardAccess(card.board_id, user, undefined, pool)

  if (!canUserCommentOnBoard(access)) {
    throw new AppError({
      statusCode: 403,
      code: 'COMMENTS_NOT_ALLOWED',
      message: 'No tienes permiso para comentar en este tablero.'
    })
  }

  const commentId = crypto.randomUUID()
  const trimmedBody = input.body.trim()

  await pool.execute(
    `INSERT INTO comments (id, card_id, user_id, body, edited_at, created_at)
     VALUES (?, ?, ?, ?, NULL, UTC_TIMESTAMP(3))`,
    [commentId, cardId, user.id, trimmedBody]
  )

  const rawMentionUsernames = extractMentionUsernames(trimmedBody)
  let mentions: CommentMentionSummary[] = []

  if (rawMentionUsernames.length > 0) {
    const [mentionRows] = await pool.execute<MentionUserRow[]>(
      `SELECT u.id AS user_id, u.username, u.full_name
       FROM users u
       INNER JOIN workspace_members wm ON wm.user_id = u.id AND wm.workspace_id = ?
       WHERE LOWER(u.username) IN (${buildInPlaceholders(rawMentionUsernames.length)})
         AND u.is_active = 1
       LIMIT ${maxMentionsPerComment}`,
      [access.workspace.id, ...rawMentionUsernames]
    )
    mentions = mentionRows.map(row => ({
      userId: row.user_id,
      username: row.username,
      fullName: row.full_name
    }))
  }

  await recordActivityLog(
    {
      workspaceId: access.workspace.id,
      boardId: card.board_id,
      cardId,
      actorId: user.id,
      actionType: 'card.commented',
      summary: `${user.fullName} comentó en la tarjeta "${card.title}".`,
      metadata: { commentId, mentionUserIds: mentions.map(m => m.userId) }
    },
    pool
  )

  const [createdRows] = await pool.execute<CommentJoinRow[]>(
    `SELECT c.id, c.card_id, c.user_id, u.username, u.full_name, u.avatar_url,
            c.body, c.edited_at, c.created_at
     FROM comments c
     INNER JOIN users u ON u.id = c.user_id
     WHERE c.id = ?
     LIMIT 1`,
    [commentId]
  )
  const row = createdRows[0]
  const mentionUserIds = mentions.map(m => m.userId)
  const bodySnippet = trimmedBody.slice(0, 140)

  emitBoardUpdate({
    boardId: card.board_id,
    entity: 'comment',
    action: 'commented',
    entityId: commentId,
    actorId: user.id,
    timestamp: new Date().toISOString()
  })

  if (mentionUserIds.length > 0) {
    await dispatchNotificationBestEffort(
      {
        eventType: 'mention',
        actorId: user.id,
        recipientUserIds: mentionUserIds,
        entityType: 'card',
        entityId: cardId,
        boardId: card.board_id,
        cardId,
        title: `Te mencionaron en "${card.title}"`,
        body: `${user.fullName}: ${bodySnippet}`,
        linkPath: `/boards/${card.board_id}?card=${cardId}`
      },
      deps
    )
  }

  await notifyWatchedEntitiesBestEffort(
    {
      entities: [
        { entityType: 'card', entityId: cardId },
        { entityType: 'list', entityId: card.list_id },
        { entityType: 'board', entityId: card.board_id }
      ],
      actorId: user.id,
      eventType: 'card_comment',
      entityType: 'card',
      entityId: cardId,
      boardId: card.board_id,
      cardId,
      title: `Nuevo comentario en "${card.title}"`,
      body: `${user.fullName}: ${bodySnippet}`,
      linkPath: `/boards/${card.board_id}?card=${cardId}`,
      excludeUserIds: mentionUserIds
    },
    deps
  )

  return {
    comment: {
      id: row.id,
      cardId: row.card_id,
      userId: row.user_id,
      username: row.username,
      fullName: row.full_name,
      avatarUrl: row.avatar_url,
      body: row.body,
      editedAt: row.edited_at ? toIsoDateString(row.edited_at) : null,
      createdAt: toIsoDateString(row.created_at),
      reactions: []
    },
    mentions
  }
}

export const updateCardComment = async (
  commentId: string,
  user: AuthUser,
  input: UpdateCommentInput,
  deps?: KanbanServiceDependencies
): Promise<CommentItem> => {
  const pool = deps?.pool ?? getPool()
  const [rows] = await pool.execute<CommentWithBoardRow[]>(
    `SELECT co.id, co.card_id, c.board_id, co.user_id, co.body, co.edited_at, co.created_at
     FROM comments co
     INNER JOIN cards c ON c.id = co.card_id
     WHERE co.id = ?
     LIMIT 1`,
    [commentId]
  )
  const existing = rows[0]
  if (!existing) {
    throw new AppError({
      statusCode: 404,
      code: 'COMMENT_NOT_FOUND',
      message: 'El comentario solicitado no existe.'
    })
  }

  const access = await assertBoardAccess(existing.board_id, user, undefined, pool)
  if (access.board.isClosed) {
    throw new AppError({
      statusCode: 409,
      code: 'BOARD_CLOSED',
      message: 'Este tablero está cerrado.'
    })
  }
  if (existing.user_id !== user.id) {
    throw new AppError({
      statusCode: 403,
      code: 'COMMENT_EDIT_FORBIDDEN',
      message: 'Solo el autor del comentario puede editarlo.'
    })
  }

  await pool.execute('UPDATE comments SET body = ?, edited_at = UTC_TIMESTAMP(3) WHERE id = ?', [
    input.body.trim(),
    commentId
  ])

  const [updatedRows] = await pool.execute<CommentJoinRow[]>(
    `SELECT c.id, c.card_id, c.user_id, u.username, u.full_name, u.avatar_url,
            c.body, c.edited_at, c.created_at
     FROM comments c
     INNER JOIN users u ON u.id = c.user_id
     WHERE c.id = ?
     LIMIT 1`,
    [commentId]
  )
  const [reactionRows] = await pool.execute<CommentReactionRow[]>(
    'SELECT comment_id, user_id, emoji FROM comment_reactions WHERE comment_id = ? LIMIT 500',
    [commentId]
  )
  const reactionsMap = buildCommentReactionsMap(reactionRows, user.id)
  const row = updatedRows[0]

  emitBoardUpdate({
    boardId: existing.board_id,
    entity: 'comment',
    action: 'updated',
    entityId: commentId,
    actorId: user.id,
    timestamp: new Date().toISOString()
  })

  return {
    id: row.id,
    cardId: row.card_id,
    userId: row.user_id,
    username: row.username,
    fullName: row.full_name,
    avatarUrl: row.avatar_url,
    body: row.body,
    editedAt: row.edited_at ? toIsoDateString(row.edited_at) : null,
    createdAt: toIsoDateString(row.created_at),
    reactions: reactionsMap.get(row.id) ?? []
  }
}

export const deleteCardComment = async (
  commentId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<{ commentId: string; deleted: true }> => {
  const pool = deps?.pool ?? getPool()
  const [rows] = await pool.execute<CommentWithBoardRow[]>(
    `SELECT co.id, co.card_id, c.board_id, co.user_id, co.body, co.edited_at, co.created_at
     FROM comments co
     INNER JOIN cards c ON c.id = co.card_id
     WHERE co.id = ?
     LIMIT 1`,
    [commentId]
  )
  const existing = rows[0]
  if (!existing) {
    throw new AppError({
      statusCode: 404,
      code: 'COMMENT_NOT_FOUND',
      message: 'El comentario solicitado no existe.'
    })
  }

  const access = await assertBoardAccess(existing.board_id, user, undefined, pool)
  if (access.board.isClosed) {
    throw new AppError({
      statusCode: 409,
      code: 'BOARD_CLOSED',
      message: 'Este tablero está cerrado.'
    })
  }
  if (existing.user_id !== user.id && !access.canManageBoard) {
    throw new AppError({
      statusCode: 403,
      code: 'COMMENT_DELETE_FORBIDDEN',
      message: 'Solo el autor o un administrador del tablero puede eliminar este comentario.'
    })
  }

  await pool.execute('DELETE FROM comments WHERE id = ?', [commentId])

  emitBoardUpdate({
    boardId: existing.board_id,
    entity: 'comment',
    action: 'deleted',
    entityId: commentId,
    actorId: user.id,
    timestamp: new Date().toISOString()
  })

  return { commentId, deleted: true }
}

export const addCommentReaction = async (
  commentId: string,
  user: AuthUser,
  emoji: string,
  deps?: KanbanServiceDependencies
): Promise<{ commentId: string; emoji: string; added: true }> => {
  const pool = deps?.pool ?? getPool()
  const [rows] = await pool.execute<CommentWithBoardRow[]>(
    `SELECT co.id, co.card_id, c.board_id, co.user_id, co.body, co.edited_at, co.created_at
     FROM comments co
     INNER JOIN cards c ON c.id = co.card_id
     WHERE co.id = ?
     LIMIT 1`,
    [commentId]
  )
  const existing = rows[0]
  if (!existing) {
    throw new AppError({
      statusCode: 404,
      code: 'COMMENT_NOT_FOUND',
      message: 'El comentario solicitado no existe.'
    })
  }

  const access = await assertBoardAccess(existing.board_id, user, undefined, pool)
  if (access.board.isClosed) {
    throw new AppError({
      statusCode: 409,
      code: 'BOARD_CLOSED',
      message: 'Este tablero está cerrado.'
    })
  }

  const trimmedEmoji = emoji.trim().slice(0, 32)
  await pool.execute(
    `INSERT IGNORE INTO comment_reactions (id, comment_id, user_id, emoji, created_at)
     VALUES (?, ?, ?, ?, UTC_TIMESTAMP(3))`,
    [crypto.randomUUID(), commentId, user.id, trimmedEmoji]
  )

  return { commentId, emoji: trimmedEmoji, added: true }
}

export const removeCommentReaction = async (
  commentId: string,
  user: AuthUser,
  emoji: string,
  deps?: KanbanServiceDependencies
): Promise<{ commentId: string; emoji: string; removed: true }> => {
  const pool = deps?.pool ?? getPool()
  const [rows] = await pool.execute<CommentWithBoardRow[]>(
    `SELECT co.id, co.card_id, c.board_id, co.user_id, co.body, co.edited_at, co.created_at
     FROM comments co
     INNER JOIN cards c ON c.id = co.card_id
     WHERE co.id = ?
     LIMIT 1`,
    [commentId]
  )
  const existing = rows[0]
  if (!existing) {
    throw new AppError({
      statusCode: 404,
      code: 'COMMENT_NOT_FOUND',
      message: 'El comentario solicitado no existe.'
    })
  }

  const access = await assertBoardAccess(existing.board_id, user, undefined, pool)
  if (access.board.isClosed) {
    throw new AppError({
      statusCode: 409,
      code: 'BOARD_CLOSED',
      message: 'Este tablero está cerrado.'
    })
  }

  const trimmedEmoji = emoji.trim().slice(0, 32)
  await pool.execute(
    'DELETE FROM comment_reactions WHERE comment_id = ? AND user_id = ? AND emoji = ?',
    [commentId, user.id, trimmedEmoji]
  )

  return { commentId, emoji: trimmedEmoji, removed: true }
}

export const listBoardCustomFields = async (
  boardId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<BoardCustomFieldsResponse> => {
  const pool = deps?.pool ?? getPool()
  const access = await assertBoardAccess(boardId, user, undefined, pool)

  const [rows] = await pool.execute<CustomFieldDefRecordRow[]>(
    `SELECT id, board_id, name, field_type, options_json, show_on_front, position, created_at
     FROM custom_field_definitions
     WHERE board_id = ?
     ORDER BY position ASC
     LIMIT 100`,
    [boardId]
  )
  const fields = rows.map(mapCustomFieldDefRow)
  const featureAccess = evaluateFeatureAccess(access.workspace.planTier, 'customFields', {
    previousPlanTier: access.workspace.previousPlanTier,
    hasExistingData: fields.length > 0
  })

  if (!featureAccess.allowed && !featureAccess.readOnly) {
    return {
      fields: [],
      readOnly: true,
      requiredPlan: featureAccess.requiredPlan
    }
  }

  return {
    fields,
    readOnly: !featureAccess.allowed || access.readOnly,
    requiredPlan: featureAccess.allowed ? null : featureAccess.requiredPlan
  }
}

export const createBoardCustomField = async (
  boardId: string,
  user: AuthUser,
  input: CreateCustomFieldInput,
  deps?: KanbanServiceDependencies
): Promise<CustomFieldDefinitionItem> => {
  const pool = deps?.pool ?? getPool()
  const access = await assertBoardWriteAccess(boardId, user, undefined, pool)

  const featureAccess = evaluateFeatureAccess(access.workspace.planTier, 'customFields', {
    previousPlanTier: access.workspace.previousPlanTier
  })
  if (!featureAccess.allowed) {
    throw new AppError({
      statusCode: 403,
      code: 'PLAN_UPGRADE_REQUIRED',
      message: 'Los campos personalizados requieren el plan Standard o superior.',
      requiredPlan: featureAccess.requiredPlan
    })
  }

  let normalizedOptions: CustomFieldOptionItem[] | null = null
  if (input.fieldType === 'dropdown') {
    if (!input.options || input.options.length === 0) {
      throw new AppError({
        statusCode: 400,
        code: 'DROPDOWN_OPTIONS_REQUIRED',
        message: 'Los campos de lista desplegable requieren al menos una opción.'
      })
    }
    normalizedOptions = input.options.map(opt => ({
      id: opt.id.trim() || crypto.randomUUID(),
      label: opt.label.trim(),
      ...(opt.color !== undefined ? { color: opt.color } : {})
    }))
  }

  const [maxRows] = await pool.execute<MaxPositionRow[]>(
    'SELECT MAX(position) AS max_position FROM custom_field_definitions WHERE board_id = ?',
    [boardId]
  )
  const position =
    input.position ?? (toNullableNumber(maxRows[0]?.max_position) ?? 0) + defaultPositionStep
  const fieldId = crypto.randomUUID()

  await pool.execute(
    `INSERT INTO custom_field_definitions (
       id, board_id, name, field_type, options_json, show_on_front, position, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
    [
      fieldId,
      boardId,
      input.name.trim(),
      input.fieldType,
      normalizedOptions ? JSON.stringify(normalizedOptions) : null,
      input.showOnFront === false ? 0 : 1,
      position
    ]
  )

  const [rows] = await pool.execute<CustomFieldDefRecordRow[]>(
    `SELECT id, board_id, name, field_type, options_json, show_on_front, position, created_at
     FROM custom_field_definitions
     WHERE id = ?
     LIMIT 1`,
    [fieldId]
  )
  return mapCustomFieldDefRow(rows[0])
}

export const updateBoardCustomField = async (
  fieldId: string,
  user: AuthUser,
  input: UpdateCustomFieldInput,
  deps?: KanbanServiceDependencies,
  expectedBoardId?: string
): Promise<CustomFieldDefinitionItem> => {
  const pool = deps?.pool ?? getPool()
  const [defRows] = await pool.execute<CustomFieldDefRecordRow[]>(
    `SELECT id, board_id, name, field_type, options_json, show_on_front, position, created_at
     FROM custom_field_definitions
     WHERE id = ?
     LIMIT 1`,
    [fieldId]
  )
  const existing = defRows[0]
  if (!existing || (expectedBoardId && existing.board_id !== expectedBoardId)) {
    throw new AppError({
      statusCode: 404,
      code: 'CUSTOM_FIELD_NOT_FOUND',
      message: 'El campo personalizado solicitado no existe.'
    })
  }

  const access = await assertBoardWriteAccess(existing.board_id, user, undefined, pool)
  const featureAccess = evaluateFeatureAccess(access.workspace.planTier, 'customFields', {
    previousPlanTier: access.workspace.previousPlanTier,
    hasExistingData: true
  })
  if (!featureAccess.allowed) {
    throw new AppError({
      statusCode: 403,
      code: 'PLAN_UPGRADE_REQUIRED',
      message:
        'Los campos personalizados están en modo solo lectura. Actualiza al plan Standard o superior para editarlos.',
      requiredPlan: featureAccess.requiredPlan
    })
  }

  const setClauses: string[] = []
  const params: SqlParamValue[] = []

  if (input.name !== undefined) {
    setClauses.push('name = ?')
    params.push(input.name.trim())
  }
  if (input.options !== undefined) {
    if (existing.field_type !== 'dropdown') {
      throw new AppError({
        statusCode: 400,
        code: 'OPTIONS_NOT_SUPPORTED',
        message: 'Solo los campos de tipo lista desplegable admiten opciones.'
      })
    }
    setClauses.push('options_json = ?')
    params.push(JSON.stringify(input.options))
  }
  if (input.showOnFront !== undefined) {
    setClauses.push('show_on_front = ?')
    params.push(input.showOnFront ? 1 : 0)
  }
  if (input.position !== undefined) {
    setClauses.push('position = ?')
    params.push(input.position)
  }

  if (setClauses.length > 0) {
    params.push(fieldId)
    await pool.execute(
      `UPDATE custom_field_definitions SET ${setClauses.join(', ')} WHERE id = ?`,
      params
    )
  }

  const [updatedRows] = await pool.execute<CustomFieldDefRecordRow[]>(
    `SELECT id, board_id, name, field_type, options_json, show_on_front, position, created_at
     FROM custom_field_definitions
     WHERE id = ?
     LIMIT 1`,
    [fieldId]
  )
  return mapCustomFieldDefRow(updatedRows[0])
}

export const deleteBoardCustomField = async (
  fieldId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies,
  expectedBoardId?: string
): Promise<{ fieldId: string; deleted: true }> => {
  const pool = deps?.pool ?? getPool()
  const [defRows] = await pool.execute<CustomFieldDefRecordRow[]>(
    `SELECT id, board_id, name, field_type, options_json, show_on_front, position, created_at
     FROM custom_field_definitions
     WHERE id = ?
     LIMIT 1`,
    [fieldId]
  )
  const existing = defRows[0]
  if (!existing || (expectedBoardId && existing.board_id !== expectedBoardId)) {
    throw new AppError({
      statusCode: 404,
      code: 'CUSTOM_FIELD_NOT_FOUND',
      message: 'El campo personalizado solicitado no existe.'
    })
  }

  const access = await assertBoardWriteAccess(existing.board_id, user, undefined, pool)
  const featureAccess = evaluateFeatureAccess(access.workspace.planTier, 'customFields', {
    previousPlanTier: access.workspace.previousPlanTier,
    hasExistingData: true
  })
  if (!featureAccess.allowed) {
    throw new AppError({
      statusCode: 403,
      code: 'PLAN_UPGRADE_REQUIRED',
      message:
        'Los campos personalizados están en modo solo lectura. Actualiza al plan Standard o superior para eliminarlos.',
      requiredPlan: featureAccess.requiredPlan
    })
  }

  await pool.execute('DELETE FROM custom_field_definitions WHERE id = ?', [fieldId])
  return { fieldId, deleted: true }
}

export const upsertCardCustomFieldValue = async (
  cardId: string,
  fieldId: string,
  user: AuthUser,
  input: UpsertCustomFieldValueInput,
  deps?: KanbanServiceDependencies
): Promise<CustomFieldValueItem> => {
  const pool = deps?.pool ?? getPool()
  const card = await getCardRowOrThrow(cardId, pool)
  const access = await assertBoardWriteAccess(card.board_id, user, undefined, pool)

  const [defRows] = await pool.execute<CustomFieldDefRecordRow[]>(
    `SELECT id, board_id, name, field_type, options_json, show_on_front, position, created_at
     FROM custom_field_definitions
     WHERE id = ?
     LIMIT 1`,
    [fieldId]
  )
  const fieldDef = defRows[0]
  if (!fieldDef) {
    throw new AppError({
      statusCode: 404,
      code: 'CUSTOM_FIELD_NOT_FOUND',
      message: 'El campo personalizado solicitado no existe.'
    })
  }
  if (fieldDef.board_id !== card.board_id) {
    throw new AppError({
      statusCode: 400,
      code: 'CUSTOM_FIELD_BOARD_MISMATCH',
      message: 'El campo personalizado no pertenece al tablero de la tarjeta.'
    })
  }

  const featureAccess = evaluateFeatureAccess(access.workspace.planTier, 'customFields', {
    previousPlanTier: access.workspace.previousPlanTier,
    hasExistingData: true
  })
  if (!featureAccess.allowed) {
    throw new AppError({
      statusCode: 403,
      code: 'PLAN_UPGRADE_REQUIRED',
      message:
        'Los campos personalizados están en modo solo lectura. Actualiza al plan Standard o superior para modificar valores.',
      requiredPlan: featureAccess.requiredPlan
    })
  }

  const mappedDef = mapCustomFieldDefRow(fieldDef)
  let valueText: string | null = null
  let valueNumber: number | null = null
  let valueDate: Date | null = null
  let valueBoolean: number | null = null

  if (mappedDef.fieldType === 'text') {
    if (
      input.valueNumber !== undefined ||
      input.valueDate !== undefined ||
      input.valueBoolean !== undefined
    ) {
      throw new AppError({
        statusCode: 400,
        code: 'INVALID_CUSTOM_FIELD_VALUE',
        message: 'Este campo personalizado solo acepta valores de texto.'
      })
    }
    valueText = input.valueText !== undefined && input.valueText !== null ? input.valueText : null
  } else if (mappedDef.fieldType === 'number') {
    if (
      input.valueText !== undefined ||
      input.valueDate !== undefined ||
      input.valueBoolean !== undefined
    ) {
      throw new AppError({
        statusCode: 400,
        code: 'INVALID_CUSTOM_FIELD_VALUE',
        message: 'Este campo personalizado solo acepta valores numéricos.'
      })
    }
    if (input.valueNumber !== undefined && input.valueNumber !== null) {
      if (!Number.isFinite(input.valueNumber)) {
        throw new AppError({
          statusCode: 400,
          code: 'INVALID_CUSTOM_FIELD_VALUE',
          message: 'El valor numérico no es válido.'
        })
      }
      valueNumber = input.valueNumber
    }
  } else if (mappedDef.fieldType === 'date') {
    if (
      input.valueText !== undefined ||
      input.valueNumber !== undefined ||
      input.valueBoolean !== undefined
    ) {
      throw new AppError({
        statusCode: 400,
        code: 'INVALID_CUSTOM_FIELD_VALUE',
        message: 'Este campo personalizado solo acepta valores de fecha.'
      })
    }
    valueDate = parseOptionalSqlDate(input.valueDate)
  } else if (mappedDef.fieldType === 'checkbox') {
    if (
      input.valueText !== undefined ||
      input.valueNumber !== undefined ||
      input.valueDate !== undefined
    ) {
      throw new AppError({
        statusCode: 400,
        code: 'INVALID_CUSTOM_FIELD_VALUE',
        message: 'Este campo personalizado solo acepta valores booleanos.'
      })
    }
    if (input.valueBoolean !== undefined && input.valueBoolean !== null) {
      valueBoolean = input.valueBoolean ? 1 : 0
    }
  } else if (mappedDef.fieldType === 'dropdown') {
    if (
      input.valueNumber !== undefined ||
      input.valueDate !== undefined ||
      input.valueBoolean !== undefined
    ) {
      throw new AppError({
        statusCode: 400,
        code: 'INVALID_CUSTOM_FIELD_VALUE',
        message: 'Este campo personalizado solo acepta una opción válida de la lista.'
      })
    }
    if (input.valueText !== undefined && input.valueText !== null) {
      const matched = mappedDef.options.find(
        opt => opt.id === input.valueText || opt.label === input.valueText
      )
      if (!matched) {
        throw new AppError({
          statusCode: 400,
          code: 'INVALID_CUSTOM_FIELD_VALUE',
          message: 'La opción seleccionada no forma parte de este campo desplegable.'
        })
      }
      valueText = matched.id
    }
  }

  await pool.execute(
    `INSERT INTO custom_field_values (
       card_id, field_id, value_text, value_number, value_date, value_boolean, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE
       value_text = VALUES(value_text),
       value_number = VALUES(value_number),
       value_date = VALUES(value_date),
       value_boolean = VALUES(value_boolean),
       updated_at = UTC_TIMESTAMP(3)`,
    [cardId, fieldId, valueText, valueNumber, valueDate, valueBoolean]
  )

  const [valRows] = await pool.execute<CustomFieldValJoinRow[]>(
    `SELECT cfv.card_id, cfv.field_id, cfd.field_type, cfv.value_text, cfv.value_number,
            cfv.value_date, cfv.value_boolean, cfv.updated_at
     FROM custom_field_values cfv
     INNER JOIN custom_field_definitions cfd ON cfd.id = cfv.field_id
     WHERE cfv.card_id = ? AND cfv.field_id = ?
     LIMIT 1`,
    [cardId, fieldId]
  )
  return mapCustomFieldValueRow(valRows[0])
}

export const listStickers = async (
  user: AuthUser,
  query: StickersQuery,
  deps?: KanbanServiceDependencies
): Promise<StickerItem[]> => {
  const pool = deps?.pool ?? getPool()
  const limit = Math.min(Math.max(query.limit ?? maxStickersLimit, 1), maxStickersLimit)

  if (query.workspaceId) {
    await assertWorkspaceAccess(query.workspaceId, user, undefined, pool)
    const [rows] = await pool.execute<StickerRecordRow[]>(
      `SELECT id, workspace_id, user_id, name, category, asset_url, is_animated, is_system, created_at
       FROM stickers
       WHERE is_system = 1 OR user_id = ? OR workspace_id = ?
       ORDER BY is_system DESC, created_at DESC
       LIMIT ${limit}`,
      [user.id, query.workspaceId]
    )
    return rows.map(mapStickerRow)
  }

  const [rows] = await pool.execute<StickerRecordRow[]>(
    `SELECT id, workspace_id, user_id, name, category, asset_url, is_animated, is_system, created_at
     FROM stickers
     WHERE is_system = 1 OR user_id = ?
     ORDER BY is_system DESC, created_at DESC
     LIMIT ${limit}`,
    [user.id]
  )
  return rows.map(mapStickerRow)
}

export const resolveSafeStickerFile = (
  rawFilename: string,
  uploadDir: string
): SafeFileResolution | null => {
  if (!safeStickerFileRegex.test(rawFilename)) {
    return null
  }
  const ext = path.extname(rawFilename).slice(1).toLowerCase()
  const contentType = stickerMimeByExtension[ext]
  if (!contentType) {
    return null
  }
  const filePath = resolveStoredFilePath(uploadDir, path.posix.join('stickers', rawFilename))
  if (!filePath) {
    return null
  }
  return { filePath, contentType }
}

export const uploadCustomSticker = async (
  user: AuthUser,
  input: CreateStickerInput,
  fileBuffer: Buffer,
  mimeType: string,
  deps?: KanbanServiceDependencies
): Promise<StickerItem> => {
  const pool = deps?.pool ?? getPool()
  const config = deps?.config ?? loadAppConfig()

  if (input.workspaceId) {
    await assertWorkspaceAccess(input.workspaceId, user, undefined, pool)
  }

  if (fileBuffer.length === 0 || fileBuffer.length > maxStickerSizeBytes) {
    throw new AppError({
      statusCode: 413,
      code: 'STICKER_TOO_LARGE',
      message: 'El sticker supera el tamaño máximo permitido de 2 MB.'
    })
  }

  if (!allowedStickerMimeTypes.includes(mimeType)) {
    throw new AppError({
      statusCode: 400,
      code: 'INVALID_STICKER_TYPE',
      message: 'Solo se permiten stickers en formato PNG, WebP o GIF.'
    })
  }

  const detectedMime = detectBinaryMagicMime(fileBuffer.subarray(0, 16))
  if (!detectedMime || detectedMime !== mimeType) {
    throw new AppError({
      statusCode: 400,
      code: 'INVALID_STICKER_CONTENT',
      message: 'El contenido del archivo no corresponde a una imagen PNG, WebP o GIF válida.'
    })
  }

  const stickerId = crypto.randomUUID()
  const ext = stickerExtensionByMime[detectedMime]
  const fileName = `${stickerId}.${ext}`
  const stickersDir = path.resolve(config.uploadDir, 'stickers')
  await fs.mkdir(stickersDir, { recursive: true })

  const absPath = resolveStoredFilePath(config.uploadDir, path.posix.join('stickers', fileName))
  if (!absPath) {
    throw new AppError({
      statusCode: 500,
      code: 'STORAGE_PATH_INVALID',
      message: 'No se pudo almacenar el sticker.'
    })
  }

  await fs.writeFile(absPath, fileBuffer)

  try {
    const assetUrl = `/api/uploads/stickers/${fileName}`
    await pool.execute(
      `INSERT INTO stickers (
         id, workspace_id, user_id, name, category, asset_url, is_animated, is_system, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, UTC_TIMESTAMP(3))`,
      [
        stickerId,
        input.workspaceId ?? null,
        user.id,
        input.name.trim(),
        (input.category ?? 'custom').trim().slice(0, 64),
        assetUrl,
        detectedMime === 'image/gif' ? 1 : 0
      ]
    )

    const [rows] = await pool.execute<StickerRecordRow[]>(
      `SELECT id, workspace_id, user_id, name, category, asset_url, is_animated, is_system, created_at
       FROM stickers
       WHERE id = ?
       LIMIT 1`,
      [stickerId]
    )
    return mapStickerRow(rows[0])
  } catch (err) {
    await safeUnlinkFile(absPath)
    throw err
  }
}

export const applyStickerToCard = async (
  cardId: string,
  user: AuthUser,
  input: ApplyCardStickerInput,
  deps?: KanbanServiceDependencies
): Promise<CardStickerItem> => {
  const pool = deps?.pool ?? getPool()
  const card = await getCardRowOrThrow(cardId, pool)
  const access = await assertBoardWriteAccess(card.board_id, user, undefined, pool)

  const [stickerRows] = await pool.execute<StickerRecordRow[]>(
    `SELECT id, workspace_id, user_id, name, category, asset_url, is_animated, is_system, created_at
     FROM stickers
     WHERE id = ?
     LIMIT 1`,
    [input.stickerId]
  )
  const sticker = stickerRows[0]
  if (!sticker) {
    throw new AppError({
      statusCode: 404,
      code: 'STICKER_NOT_FOUND',
      message: 'El sticker solicitado no existe.'
    })
  }

  const canUseSticker =
    sticker.is_system === 1 ||
    sticker.user_id === user.id ||
    (sticker.workspace_id !== null && sticker.workspace_id === access.workspace.id)
  if (!canUseSticker) {
    throw new AppError({
      statusCode: 403,
      code: 'STICKER_ACCESS_DENIED',
      message: 'No tienes acceso para aplicar este sticker.'
    })
  }

  const cardStickerId = crypto.randomUUID()
  await pool.execute(
    `INSERT INTO card_stickers (id, card_id, sticker_id, pos_x, pos_y, rotation, z_index, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
    [
      cardStickerId,
      cardId,
      input.stickerId,
      input.posX ?? 50,
      input.posY ?? 50,
      input.rotation ?? 0,
      input.zIndex ?? 1
    ]
  )

  const [rows] = await pool.execute<CardStickerJoinRow[]>(
    `SELECT cs.id, cs.card_id, cs.sticker_id, s.name, s.asset_url, s.is_animated,
            cs.pos_x, cs.pos_y, cs.rotation, cs.z_index, cs.created_at
     FROM card_stickers cs
     INNER JOIN stickers s ON s.id = cs.sticker_id
     WHERE cs.id = ?
     LIMIT 1`,
    [cardStickerId]
  )
  return mapCardStickerRow(rows[0])
}

export const updateCardSticker = async (
  cardId: string,
  cardStickerId: string,
  user: AuthUser,
  input: UpdateCardStickerInput,
  deps?: KanbanServiceDependencies
): Promise<CardStickerItem> => {
  const pool = deps?.pool ?? getPool()
  const card = await getCardRowOrThrow(cardId, pool)
  await assertBoardWriteAccess(card.board_id, user, undefined, pool)

  const [existingRows] = await pool.execute<CardStickerRecordRow[]>(
    `SELECT id, card_id, sticker_id, pos_x, pos_y, rotation, z_index, created_at
     FROM card_stickers
     WHERE id = ? AND card_id = ?
     LIMIT 1`,
    [cardStickerId, cardId]
  )
  if (existingRows.length === 0) {
    throw new AppError({
      statusCode: 404,
      code: 'CARD_STICKER_NOT_FOUND',
      message: 'El sticker aplicado a la tarjeta no existe.'
    })
  }

  const setClauses: string[] = []
  const params: SqlParamValue[] = []

  if (input.posX !== undefined) {
    setClauses.push('pos_x = ?')
    params.push(input.posX)
  }
  if (input.posY !== undefined) {
    setClauses.push('pos_y = ?')
    params.push(input.posY)
  }
  if (input.rotation !== undefined) {
    setClauses.push('rotation = ?')
    params.push(input.rotation)
  }
  if (input.zIndex !== undefined) {
    setClauses.push('z_index = ?')
    params.push(input.zIndex)
  }

  if (setClauses.length > 0) {
    params.push(cardStickerId, cardId)
    await pool.execute(
      `UPDATE card_stickers SET ${setClauses.join(', ')} WHERE id = ? AND card_id = ?`,
      params
    )
  }

  const [rows] = await pool.execute<CardStickerJoinRow[]>(
    `SELECT cs.id, cs.card_id, cs.sticker_id, s.name, s.asset_url, s.is_animated,
            cs.pos_x, cs.pos_y, cs.rotation, cs.z_index, cs.created_at
     FROM card_stickers cs
     INNER JOIN stickers s ON s.id = cs.sticker_id
     WHERE cs.id = ?
     LIMIT 1`,
    [cardStickerId]
  )
  return mapCardStickerRow(rows[0])
}

export const removeCardSticker = async (
  cardId: string,
  cardStickerId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<{ cardStickerId: string; deleted: true }> => {
  const pool = deps?.pool ?? getPool()
  const card = await getCardRowOrThrow(cardId, pool)
  await assertBoardWriteAccess(card.board_id, user, undefined, pool)

  const [result] = await pool.execute<ResultSetHeader>(
    'DELETE FROM card_stickers WHERE id = ? AND card_id = ?',
    [cardStickerId, cardId]
  )
  if ((result.affectedRows ?? 0) === 0) {
    throw new AppError({
      statusCode: 404,
      code: 'CARD_STICKER_NOT_FOUND',
      message: 'El sticker aplicado a la tarjeta no existe.'
    })
  }
  return { cardStickerId, deleted: true }
}

const parseUndoPayload = (raw: string | UndoActionPayload | null): UndoActionPayload | null => {
  if (!raw) {
    return null
  }
  const parsed: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw
  if (typeof parsed !== 'object' || parsed === null || !('type' in parsed)) {
    return null
  }
  const candidate = parsed as UndoActionPayload
  if (
    candidate.type === 'move_card' ||
    candidate.type === 'archive_card' ||
    candidate.type === 'archive_list' ||
    candidate.type === 'toggle_card_done'
  ) {
    return candidate
  }
  return null
}

export const undoActivity = async (
  activityId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<UndoActivityResult> => {
  const pool = deps?.pool ?? getPool()
  const [rows] = await pool.execute<ActivityUndoRow[]>(
    `SELECT id, workspace_id, board_id, card_id, actor_id, action_type,
            undo_payload_json, undone_at, created_at
     FROM activity_logs
     WHERE id = ?
     LIMIT 1`,
    [activityId]
  )
  const activity = rows[0]
  if (!activity) {
    throw new AppError({
      statusCode: 404,
      code: 'ACTIVITY_NOT_FOUND',
      message: 'La acción solicitada no existe.'
    })
  }

  if (activity.board_id) {
    await assertBoardWriteAccess(activity.board_id, user, undefined, pool)
  } else {
    await assertWorkspaceAccess(activity.workspace_id, user, undefined, pool)
    throw new AppError({
      statusCode: 400,
      code: 'ACTIVITY_NOT_UNDOABLE',
      message: 'Esta acción no admite deshacer.'
    })
  }

  if (activity.undone_at !== null) {
    throw new AppError({
      statusCode: 409,
      code: 'ACTIVITY_ALREADY_UNDONE',
      message: 'Esta acción ya fue deshecha anteriormente.'
    })
  }

  let payload: UndoActionPayload | null = null
  try {
    payload = parseUndoPayload(activity.undo_payload_json)
  } catch {
    payload = null
  }

  if (!payload) {
    throw new AppError({
      statusCode: 400,
      code: 'ACTIVITY_NOT_UNDOABLE',
      message: 'Esta acción no admite deshacer.'
    })
  }

  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()

    let entityId = ''
    if (payload.type === 'move_card') {
      const card = await getCardRowOrThrow(payload.cardId, connection)
      await assertBoardWriteAccess(card.board_id, user, undefined, connection)
      if (payload.previousBoardId !== card.board_id) {
        await assertBoardWriteAccess(payload.previousBoardId, user, undefined, connection)
      }
      const [listRows] = await connection.execute<ListRecordRow[]>(
        `SELECT id, board_id, title, position, color_key, wip_limit, is_archived, archived_at, created_at, updated_at
         FROM lists
         WHERE id = ?
         LIMIT 1`,
        [payload.previousListId]
      )
      const previousList = listRows[0]
      if (
        !previousList ||
        previousList.board_id !== payload.previousBoardId ||
        previousList.is_archived === 1
      ) {
        throw new AppError({
          statusCode: 409,
          code: 'UNDO_TARGET_MISSING',
          message: 'La lista original ya no está disponible y no se puede deshacer el movimiento.'
        })
      }

      const [claimResult] = await connection.execute<ResultSetHeader>(
        `UPDATE activity_logs
         SET undone_at = UTC_TIMESTAMP(3)
         WHERE id = ? AND undone_at IS NULL`,
        [activityId]
      )
      if ((claimResult.affectedRows ?? 0) === 0) {
        throw new AppError({
          statusCode: 409,
          code: 'ACTIVITY_ALREADY_UNDONE',
          message: 'Esta acción ya fue deshecha anteriormente.'
        })
      }

      await connection.execute(
        `UPDATE cards
         SET board_id = ?, list_id = ?, position = ?, version = version + 1, updated_at = UTC_TIMESTAMP(3)
         WHERE id = ?`,
        [payload.previousBoardId, payload.previousListId, payload.previousPosition, payload.cardId]
      )
      entityId = payload.cardId
    } else if (payload.type === 'archive_card') {
      const card = await getCardRowOrThrow(payload.cardId, connection)
      await assertBoardWriteAccess(card.board_id, user, undefined, connection)

      const [claimResult] = await connection.execute<ResultSetHeader>(
        `UPDATE activity_logs
         SET undone_at = UTC_TIMESTAMP(3)
         WHERE id = ? AND undone_at IS NULL`,
        [activityId]
      )
      if ((claimResult.affectedRows ?? 0) === 0) {
        throw new AppError({
          statusCode: 409,
          code: 'ACTIVITY_ALREADY_UNDONE',
          message: 'Esta acción ya fue deshecha anteriormente.'
        })
      }

      await connection.execute(
        `UPDATE cards
         SET is_archived = 0, archived_at = NULL, version = version + 1, updated_at = UTC_TIMESTAMP(3)
         WHERE id = ?`,
        [payload.cardId]
      )
      entityId = payload.cardId
    } else if (payload.type === 'archive_list') {
      const [listRows] = await connection.execute<ListRecordRow[]>(
        `SELECT id, board_id, title, position, color_key, wip_limit, is_archived, archived_at, created_at, updated_at
         FROM lists
         WHERE id = ?
         LIMIT 1`,
        [payload.listId]
      )
      const list = listRows[0]
      if (!list) {
        throw new AppError({
          statusCode: 404,
          code: 'LIST_NOT_FOUND',
          message: 'La lista original ya no existe.'
        })
      }
      await assertBoardWriteAccess(list.board_id, user, undefined, connection)

      const [claimResult] = await connection.execute<ResultSetHeader>(
        `UPDATE activity_logs
         SET undone_at = UTC_TIMESTAMP(3)
         WHERE id = ? AND undone_at IS NULL`,
        [activityId]
      )
      if ((claimResult.affectedRows ?? 0) === 0) {
        throw new AppError({
          statusCode: 409,
          code: 'ACTIVITY_ALREADY_UNDONE',
          message: 'Esta acción ya fue deshecha anteriormente.'
        })
      }

      await connection.execute(
        `UPDATE lists
         SET is_archived = 0, archived_at = NULL, updated_at = UTC_TIMESTAMP(3)
         WHERE id = ?`,
        [payload.listId]
      )
      entityId = payload.listId
    } else {
      const card = await getCardRowOrThrow(payload.cardId, connection)
      await assertBoardWriteAccess(card.board_id, user, undefined, connection)

      const [claimResult] = await connection.execute<ResultSetHeader>(
        `UPDATE activity_logs
         SET undone_at = UTC_TIMESTAMP(3)
         WHERE id = ? AND undone_at IS NULL`,
        [activityId]
      )
      if ((claimResult.affectedRows ?? 0) === 0) {
        throw new AppError({
          statusCode: 409,
          code: 'ACTIVITY_ALREADY_UNDONE',
          message: 'Esta acción ya fue deshecha anteriormente.'
        })
      }

      await connection.execute(
        `UPDATE cards
         SET is_done = ?, done_at = ?, version = version + 1, updated_at = UTC_TIMESTAMP(3)
         WHERE id = ?`,
        [
          payload.previousIsDone ? 1 : 0,
          payload.previousDoneAt ? new Date(payload.previousDoneAt) : null,
          payload.cardId
        ]
      )
      entityId = payload.cardId
    }

    await connection.commit()
    return {
      activityId,
      undoneAt: new Date().toISOString(),
      undoType: payload.type,
      entityId
    }
  } catch (err) {
    await connection.rollback()
    throw err
  } finally {
    connection.release()
  }
}
