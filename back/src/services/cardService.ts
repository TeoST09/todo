import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import type { PoolConnection, ResultSetHeader } from 'mysql2/promise'
import { loadAppConfig } from '@/config/env'
import { getPool } from '@/db/pool'
import { emitBoardUpdate } from '@/realtime/socketServer'
import { toIsoDateString } from '@/services/authService'
import { triggerBoardAutomations } from '@/services/automationService'
import {
  dispatchNotificationBestEffort,
  notifyWatchedEntitiesBestEffort
} from '@/services/notificationService'
import {
  buildInPlaceholders,
  mapCardRowToSummary,
  mapCardStickerRow,
  mapCustomFieldValueRow,
  mapLabelRow,
  resolveStoredFilePath,
  safeUnlinkFile,
  toNullableNumber
} from '@/services/listService'
import { evaluateFeatureAccess } from '@/services/planService'
import type { AuthUser } from '@/types/auth'
import type { BoardAccessContext } from '@/types/board'
import type {
  ArchiveCardResult,
  AttachmentItem,
  AttachmentRecordRow,
  BoardMemberEligibilityRow,
  CardAttachmentPathRow,
  CardDetailResponse,
  CardLabelRelationRow,
  CardMemberJoinRow,
  CardMemberSummary,
  CardMirrorItem,
  CardMirrorRow,
  CardRecordRow,
  CardStickerJoinRow,
  CardStickerRecordRow,
  CardSummaryItem,
  CardType,
  ChecklistItemJoinRow,
  ChecklistItemRecord,
  ChecklistRecordRow,
  ChecklistWithItems,
  CommentItem,
  CommentJoinRow,
  CommentReactionRow,
  CommentReactionSummary,
  CopyCardCounts,
  CopyCardInput,
  CopyCardResult,
  CreateCardInput,
  CreateCardMirrorInput,
  CustomFieldValJoinRow,
  KanbanServiceDependencies,
  LabelRecordRow,
  ListRecordRow,
  MaxPositionRow,
  MoveCardInput,
  MoveCardResult,
  PreparedAttachmentCopy,
  UndoActionPayload,
  UpdateCardInput
} from '@/types/kanban'
import type { QueryExecutor, SqlParamValue, WorkspaceCountResultRow } from '@/types/workspace'
import { assertBoardAccess, assertBoardWriteAccess } from '@/utils/accessControl'
import { recordActivityLog } from '@/utils/activityLogger'
import { AppError } from '@/utils/appError'

const defaultPositionStep = 1000
const maxLinkUrlLength = 1000
const maxCopyBatchRows = 500

export const sanitizeHttpLinkUrl = (rawValue: string): string | null => {
  const trimmed = rawValue.trim()
  if (trimmed.length === 0 || trimmed.length > maxLinkUrlLength * 2) {
    return null
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    return null
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null
    }
    if (!parsed.hostname) {
      return null
    }
    parsed.username = ''
    parsed.password = ''
    return parsed.toString().slice(0, maxLinkUrlLength)
  } catch {
    return null
  }
}

export const canUserCommentOnBoard = (access: BoardAccessContext): boolean => {
  if (access.board.isClosed) {
    return false
  }
  const scope = access.board.settings.allowCommentsScope as string
  if (scope === 'disabled') {
    return false
  }
  if (scope === 'admins') {
    return access.canManageBoard
  }
  if (scope === 'members') {
    return access.canWrite
  }
  if (scope === 'workspace') {
    return access.canWrite || access.workspaceRole !== null
  }
  return true
}

export const getCardRowOrThrow = async (
  cardId: string,
  executor: QueryExecutor
): Promise<CardRecordRow> => {
  const [rows] = await executor.execute<CardRecordRow[]>(
    `SELECT id, board_id, list_id, title, description, position, card_type, link_url,
            is_separator, is_done, done_at, start_date, due_date, due_reminder_minutes,
            cover_type, cover_value, cover_size, location_name, location_lat, location_lng,
            is_archived, archived_at, version, created_by, created_at, updated_at
     FROM cards
     WHERE id = ?
     LIMIT 1`,
    [cardId]
  )
  const row = rows[0]
  if (!row) {
    throw new AppError({
      statusCode: 404,
      code: 'CARD_NOT_FOUND',
      message: 'La tarjeta solicitada no existe.'
    })
  }
  return row
}

const getListForCardOpOrThrow = async (
  listId: string,
  executor: QueryExecutor
): Promise<ListRecordRow> => {
  const [rows] = await executor.execute<ListRecordRow[]>(
    `SELECT id, board_id, title, position, color_key, wip_limit, is_archived, archived_at, created_at, updated_at
     FROM lists
     WHERE id = ?
     LIMIT 1`,
    [listId]
  )
  const row = rows[0]
  if (!row) {
    throw new AppError({
      statusCode: 404,
      code: 'LIST_NOT_FOUND',
      message: 'La lista solicitada no existe.'
    })
  }
  return row
}

const getNextCardPosition = async (listId: string, executor: QueryExecutor): Promise<number> => {
  const [rows] = await executor.execute<MaxPositionRow[]>(
    'SELECT MAX(position) AS max_position FROM cards WHERE list_id = ? AND is_archived = 0',
    [listId]
  )
  const currentMax = toNullableNumber(rows[0]?.max_position)
  return (currentMax ?? 0) + defaultPositionStep
}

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

export const mapAttachmentRow = (row: AttachmentRecordRow): AttachmentItem => ({
  id: row.id,
  cardId: row.card_id,
  uploadedBy: row.uploaded_by,
  fileName: row.file_name,
  mimeType: row.mime_type,
  sizeBytes: Number(row.size_bytes),
  isCover: row.is_cover === 1,
  downloadUrl: `/api/attachments/${row.id}/download`,
  createdAt: toIsoDateString(row.created_at)
})

export const mapCardMirrorRow = (row: CardMirrorRow): CardMirrorItem => ({
  id: row.id,
  sourceCardId: row.source_card_id,
  targetBoardId: row.target_board_id,
  targetListId: row.target_list_id,
  position: Number(row.position),
  createdBy: row.created_by,
  createdAt: toIsoDateString(row.created_at)
})

export const buildCommentReactionsMap = (
  rows: CommentReactionRow[],
  currentUserId: string
): Map<string, CommentReactionSummary[]> => {
  const grouped = new Map<string, Map<string, string[]>>()
  for (const row of rows) {
    let emojiMap = grouped.get(row.comment_id)
    if (!emojiMap) {
      emojiMap = new Map<string, string[]>()
      grouped.set(row.comment_id, emojiMap)
    }
    const users = emojiMap.get(row.emoji) ?? []
    users.push(row.user_id)
    emojiMap.set(row.emoji, users)
  }

  const result = new Map<string, CommentReactionSummary[]>()
  for (const [commentId, emojiMap] of grouped.entries()) {
    const summaries: CommentReactionSummary[] = []
    for (const [emoji, userIds] of emojiMap.entries()) {
      summaries.push({
        emoji,
        count: userIds.length,
        userIds,
        reactedByMe: userIds.includes(currentUserId)
      })
    }
    result.set(commentId, summaries)
  }
  return result
}

export const createCard = async (
  listId: string,
  user: AuthUser,
  input: CreateCardInput,
  deps?: KanbanServiceDependencies
): Promise<CardSummaryItem> => {
  const pool = deps?.pool ?? getPool()
  const list = await getListForCardOpOrThrow(listId, pool)
  if (list.is_archived === 1) {
    throw new AppError({
      statusCode: 409,
      code: 'LIST_ARCHIVED',
      message: 'No puedes crear tarjetas en una lista archivada.'
    })
  }

  const access = await assertBoardWriteAccess(list.board_id, user, undefined, pool)

  const trimmedTitle = input.title.trim()
  const detectedTitleUrl = sanitizeHttpLinkUrl(trimmedTitle)
  let resolvedCardType: CardType = input.cardType ?? 'standard'
  let resolvedLinkUrl: string | null = null

  if (resolvedCardType === 'link' || detectedTitleUrl !== null) {
    resolvedCardType = 'link'
    resolvedLinkUrl = sanitizeHttpLinkUrl(input.linkUrl ?? trimmedTitle)
    if (!resolvedLinkUrl) {
      throw new AppError({
        statusCode: 400,
        code: 'INVALID_LINK_URL',
        message: 'Las tarjetas de enlace requieren una URL http:// o https:// válida.'
      })
    }
  } else if (input.linkUrl) {
    const sanitized = sanitizeHttpLinkUrl(input.linkUrl)
    if (!sanitized) {
      throw new AppError({
        statusCode: 400,
        code: 'INVALID_LINK_URL',
        message: 'La URL proporcionada debe usar protocolo http:// o https://.'
      })
    }
    resolvedLinkUrl = sanitized
  }

  const cardId = crypto.randomUUID()
  const position = input.position ?? (await getNextCardPosition(listId, pool))

  await pool.execute(
    `INSERT INTO cards (
       id, board_id, list_id, title, description, position, card_type, link_url,
       is_separator, is_done, done_at, start_date, due_date, due_reminder_minutes,
       cover_type, cover_value, cover_size, location_name, location_lat, location_lng,
       is_archived, archived_at, version, created_by, created_at, updated_at
     ) VALUES (
       ?, ?, ?, ?, ?, ?, ?, ?,
       ?, 0, NULL, ?, ?, ?,
       ?, ?, ?, ?, ?, ?,
       0, NULL, 1, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)
     )`,
    [
      cardId,
      list.board_id,
      listId,
      trimmedTitle,
      input.description ?? null,
      position,
      resolvedCardType,
      resolvedLinkUrl,
      input.isSeparator ? 1 : 0,
      toNullableSqlDate(input.startDate),
      toNullableSqlDate(input.dueDate),
      input.dueReminderMinutes ?? null,
      input.coverType ?? 'none',
      input.coverValue ?? null,
      input.coverSize ?? 'header',
      input.locationName ?? null,
      input.locationLat ?? null,
      input.locationLng ?? null,
      user.id
    ]
  )

  await recordActivityLog(
    {
      workspaceId: access.workspace.id,
      boardId: list.board_id,
      cardId,
      actorId: user.id,
      actionType: 'card.created',
      summary: `${user.fullName} creó la tarjeta "${trimmedTitle}".`,
      metadata: { listId, cardType: resolvedCardType }
    },
    pool
  )

  await triggerBoardAutomations(
    {
      boardId: list.board_id,
      workspaceId: access.workspace.id,
      triggerType: 'card_added_to_list',
      cardId,
      listId,
      actorId: user.id
    },
    deps
  )

  const created = await getCardRowOrThrow(cardId, pool)

  emitBoardUpdate({
    boardId: list.board_id,
    entity: 'card',
    action: 'created',
    entityId: cardId,
    actorId: user.id,
    timestamp: new Date().toISOString()
  })

  await notifyWatchedEntitiesBestEffort(
    {
      entities: [
        { entityType: 'list', entityId: listId },
        { entityType: 'board', entityId: list.board_id }
      ],
      actorId: user.id,
      entityType: 'card',
      entityId: cardId,
      boardId: list.board_id,
      cardId,
      title: `Nueva tarjeta "${trimmedTitle}"`,
      body: `${user.fullName} creó una tarjeta en "${list.title}".`,
      linkPath: `/boards/${list.board_id}?card=${cardId}`
    },
    deps
  )

  return mapCardRowToSummary(created)
}

export const getCardDetail = async (
  cardId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<CardDetailResponse> => {
  const pool = deps?.pool ?? getPool()
  const cardRow = await getCardRowOrThrow(cardId, pool)
  const access = await assertBoardAccess(cardRow.board_id, user, undefined, pool)

  const [
    membersRes,
    labelsRes,
    checklistsRes,
    checklistItemsRes,
    attachmentsRes,
    commentsRes,
    votesCountRes,
    userVoteRes,
    cfValuesRes,
    cfDefCountRes,
    stickersRes,
    mirrorsRes,
    watcherRes,
    mutedRes
  ] = await Promise.all([
    pool.execute<CardMemberJoinRow[]>(
      `SELECT cm.card_id, cm.user_id, u.username, u.full_name, u.avatar_url
       FROM card_members cm
       INNER JOIN users u ON u.id = cm.user_id
       WHERE cm.card_id = ?
       ORDER BY cm.assigned_at ASC
       LIMIT 100`,
      [cardId]
    ),
    pool.execute<LabelRecordRow[]>(
      `SELECT l.id, l.board_id, l.name, l.color_key, l.created_at
       FROM card_labels cl
       INNER JOIN labels l ON l.id = cl.label_id
       WHERE cl.card_id = ?
       ORDER BY l.created_at ASC
       LIMIT 100`,
      [cardId]
    ),
    pool.execute<ChecklistRecordRow[]>(
      `SELECT id, card_id, title, position, created_at
       FROM checklists
       WHERE card_id = ?
       ORDER BY position ASC
       LIMIT 100`,
      [cardId]
    ),
    pool.execute<ChecklistItemJoinRow[]>(
      `SELECT ci.id, ci.checklist_id, ci.title, ci.is_completed, ci.position,
              ci.assignee_id, u.username AS assignee_username, u.full_name AS assignee_full_name,
              u.avatar_url AS assignee_avatar_url, ci.due_date, ci.created_at, ci.updated_at
       FROM checklist_items ci
       INNER JOIN checklists ch ON ch.id = ci.checklist_id
       LEFT JOIN users u ON u.id = ci.assignee_id
       WHERE ch.card_id = ?
       ORDER BY ci.position ASC
       LIMIT 1000`,
      [cardId]
    ),
    pool.execute<AttachmentRecordRow[]>(
      `SELECT id, card_id, uploaded_by, file_name, mime_type, size_bytes, storage_path, is_cover, created_at
       FROM attachments
       WHERE card_id = ?
       ORDER BY created_at DESC
       LIMIT 200`,
      [cardId]
    ),
    pool.execute<CommentJoinRow[]>(
      `SELECT c.id, c.card_id, c.user_id, u.username, u.full_name, u.avatar_url,
              c.body, c.edited_at, c.created_at
       FROM comments c
       INNER JOIN users u ON u.id = c.user_id
       WHERE c.card_id = ?
       ORDER BY c.created_at DESC
       LIMIT 100`,
      [cardId]
    ),
    pool.execute<WorkspaceCountResultRow[]>(
      'SELECT COUNT(*) AS total FROM card_votes WHERE card_id = ?',
      [cardId]
    ),
    pool.execute<WorkspaceCountResultRow[]>(
      'SELECT COUNT(*) AS total FROM card_votes WHERE card_id = ? AND user_id = ?',
      [cardId, user.id]
    ),
    pool.execute<CustomFieldValJoinRow[]>(
      `SELECT cfv.card_id, cfv.field_id, cfd.field_type, cfv.value_text, cfv.value_number,
              cfv.value_date, cfv.value_boolean, cfv.updated_at
       FROM custom_field_values cfv
       INNER JOIN custom_field_definitions cfd ON cfd.id = cfv.field_id
       WHERE cfv.card_id = ?
       ORDER BY cfd.position ASC
       LIMIT 100`,
      [cardId]
    ),
    pool.execute<WorkspaceCountResultRow[]>(
      'SELECT COUNT(*) AS total FROM custom_field_definitions WHERE board_id = ?',
      [cardRow.board_id]
    ),
    pool.execute<CardStickerJoinRow[]>(
      `SELECT cs.id, cs.card_id, cs.sticker_id, s.name, s.asset_url, s.is_animated,
              cs.pos_x, cs.pos_y, cs.rotation, cs.z_index, cs.created_at
       FROM card_stickers cs
       INNER JOIN stickers s ON s.id = cs.sticker_id
       WHERE cs.card_id = ?
       ORDER BY cs.z_index ASC, cs.created_at ASC
       LIMIT 100`,
      [cardId]
    ),
    pool.execute<CardMirrorRow[]>(
      `SELECT id, source_card_id, target_board_id, target_list_id, position, created_by, created_at
       FROM card_mirrors
       WHERE source_card_id = ?
       ORDER BY created_at ASC
       LIMIT 100`,
      [cardId]
    ),
    pool.execute<WorkspaceCountResultRow[]>(
      `SELECT COUNT(*) AS total
       FROM watchers
       WHERE user_id = ? AND entity_type = 'card' AND entity_id = ?`,
      [user.id, cardId]
    ),
    pool.execute<WorkspaceCountResultRow[]>(
      `SELECT COUNT(*) AS total
       FROM muted_entities
       WHERE user_id = ? AND entity_type = 'card' AND entity_id = ?`,
      [user.id, cardId]
    )
  ])

  const commentRows = commentsRes[0]
  let reactionsMap = new Map<string, CommentReactionSummary[]>()
  if (commentRows.length > 0) {
    const commentIds = commentRows.map(c => c.id)
    const [reactionRows] = await pool.execute<CommentReactionRow[]>(
      `SELECT comment_id, user_id, emoji
       FROM comment_reactions
       WHERE comment_id IN (${buildInPlaceholders(commentIds.length)})
       LIMIT 2000`,
      commentIds
    )
    reactionsMap = buildCommentReactionsMap(reactionRows, user.id)
  }

  const itemsByChecklist = new Map<string, ChecklistItemRecord[]>()
  for (const row of checklistItemsRes[0]) {
    const bucket = itemsByChecklist.get(row.checklist_id) ?? []
    bucket.push({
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
    itemsByChecklist.set(row.checklist_id, bucket)
  }

  const checklists: ChecklistWithItems[] = checklistsRes[0].map(row => ({
    id: row.id,
    cardId: row.card_id,
    title: row.title,
    position: Number(row.position),
    createdAt: toIsoDateString(row.created_at),
    items: itemsByChecklist.get(row.id) ?? []
  }))

  const comments: CommentItem[] = commentRows.map(row => ({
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

  const members: CardMemberSummary[] = membersRes[0].map(row => ({
    userId: row.user_id,
    username: row.username,
    fullName: row.full_name,
    avatarUrl: row.avatar_url
  }))

  const cfDefCount = Number(cfDefCountRes[0][0]?.total ?? 0)
  const cfPlanAccess = evaluateFeatureAccess(access.workspace.planTier, 'customFields', {
    previousPlanTier: access.workspace.previousPlanTier,
    hasExistingData: cfDefCount > 0
  })

  return {
    ...mapCardRowToSummary(cardRow),
    members,
    labels: labelsRes[0].map(mapLabelRow),
    checklists,
    attachments: attachmentsRes[0].map(mapAttachmentRow),
    comments,
    votesCount: Number(votesCountRes[0][0]?.total ?? 0),
    hasVoted: Number(userVoteRes[0][0]?.total ?? 0) > 0,
    customFieldValues: cfValuesRes[0].map(mapCustomFieldValueRow),
    customFieldsReadOnly: !cfPlanAccess.allowed || access.readOnly,
    stickers: stickersRes[0].map(mapCardStickerRow),
    mirrors: mirrorsRes[0].map(mapCardMirrorRow),
    isWatched: Number(watcherRes[0][0]?.total ?? 0) > 0,
    isMuted: Number(mutedRes[0][0]?.total ?? 0) > 0,
    permissions: {
      effectiveRole: access.effectiveRole,
      readOnly: access.readOnly,
      canWrite: access.canWrite,
      canManageBoard: access.canManageBoard,
      canComment: canUserCommentOnBoard(access)
    }
  }
}

export const updateCard = async (
  cardId: string,
  user: AuthUser,
  input: UpdateCardInput,
  deps?: KanbanServiceDependencies
): Promise<CardSummaryItem> => {
  const pool = deps?.pool ?? getPool()
  const existing = await getCardRowOrThrow(cardId, pool)
  const access = await assertBoardWriteAccess(existing.board_id, user, undefined, pool)

  if (input.expectedVersion !== undefined && Number(existing.version) !== input.expectedVersion) {
    const latestCard = await getCardDetail(cardId, user, deps)
    throw new AppError({
      statusCode: 409,
      code: 'CARD_VERSION_CONFLICT',
      message:
        'La tarjeta fue modificada recientemente por otra persona. Revisa la versión actual.',
      latestCard
    })
  }

  const setClauses: string[] = []
  const params: SqlParamValue[] = []

  if (input.title !== undefined) {
    const trimmed = input.title.trim()
    setClauses.push('title = ?')
    params.push(trimmed)
    if (input.cardType === undefined && input.linkUrl === undefined) {
      const detectedUrl = sanitizeHttpLinkUrl(trimmed)
      if (detectedUrl) {
        setClauses.push('card_type = ?')
        params.push('link')
        setClauses.push('link_url = ?')
        params.push(detectedUrl)
      }
    }
  }

  if (input.description !== undefined) {
    setClauses.push('description = ?')
    params.push(input.description)
  }

  if (input.cardType !== undefined) {
    setClauses.push('card_type = ?')
    params.push(input.cardType)
  }

  if (input.linkUrl !== undefined) {
    if (input.linkUrl === null) {
      setClauses.push('link_url = NULL')
    } else {
      const sanitized = sanitizeHttpLinkUrl(input.linkUrl)
      if (!sanitized) {
        throw new AppError({
          statusCode: 400,
          code: 'INVALID_LINK_URL',
          message: 'La URL proporcionada debe usar protocolo http:// o https://.'
        })
      }
      setClauses.push('link_url = ?')
      params.push(sanitized)
    }
  }

  if (input.isSeparator !== undefined) {
    setClauses.push('is_separator = ?')
    params.push(input.isSeparator ? 1 : 0)
  }

  const isDoneChanged = input.isDone !== undefined && (input.isDone ? 1 : 0) !== existing.is_done
  if (input.isDone !== undefined) {
    setClauses.push('is_done = ?')
    params.push(input.isDone ? 1 : 0)
    if (input.isDone) {
      setClauses.push('done_at = UTC_TIMESTAMP(3)')
    } else {
      setClauses.push('done_at = NULL')
    }
  }

  if (input.startDate !== undefined) {
    setClauses.push('start_date = ?')
    params.push(toNullableSqlDate(input.startDate))
  }

  if (input.dueDate !== undefined) {
    setClauses.push('due_date = ?')
    params.push(toNullableSqlDate(input.dueDate))
  }

  if (input.dueReminderMinutes !== undefined) {
    setClauses.push('due_reminder_minutes = ?')
    params.push(input.dueReminderMinutes)
  }

  if (input.coverType !== undefined) {
    setClauses.push('cover_type = ?')
    params.push(input.coverType)
  }

  if (input.coverValue !== undefined) {
    setClauses.push('cover_value = ?')
    params.push(input.coverValue)
  }

  if (input.coverSize !== undefined) {
    setClauses.push('cover_size = ?')
    params.push(input.coverSize)
  }

  if (input.locationName !== undefined) {
    setClauses.push('location_name = ?')
    params.push(input.locationName)
  }

  if (input.locationLat !== undefined) {
    setClauses.push('location_lat = ?')
    params.push(input.locationLat)
  }

  if (input.locationLng !== undefined) {
    setClauses.push('location_lng = ?')
    params.push(input.locationLng)
  }

  if (setClauses.length === 0) {
    return mapCardRowToSummary(existing)
  }

  setClauses.push('version = version + 1')
  setClauses.push('updated_at = UTC_TIMESTAMP(3)')

  if (input.expectedVersion !== undefined) {
    params.push(cardId, input.expectedVersion)
    const [result] = await pool.execute<ResultSetHeader>(
      `UPDATE cards SET ${setClauses.join(', ')} WHERE id = ? AND version = ?`,
      params
    )
    if ((result.affectedRows ?? 0) === 0) {
      const latestCard = await getCardDetail(cardId, user, deps)
      throw new AppError({
        statusCode: 409,
        code: 'CARD_VERSION_CONFLICT',
        message:
          'La tarjeta fue modificada recientemente por otra persona. Revisa la versión actual.',
        latestCard
      })
    }
  } else {
    params.push(cardId)
    await pool.execute(`UPDATE cards SET ${setClauses.join(', ')} WHERE id = ?`, params)
  }

  if (isDoneChanged) {
    const undoPayload: UndoActionPayload = {
      type: 'toggle_card_done',
      cardId,
      boardId: existing.board_id,
      previousIsDone: existing.is_done === 1,
      previousDoneAt: existing.done_at ? toIsoDateString(existing.done_at) : null
    }
    await recordActivityLog(
      {
        workspaceId: access.workspace.id,
        boardId: existing.board_id,
        cardId,
        actorId: user.id,
        actionType: input.isDone ? 'card.marked_done' : 'card.marked_undone',
        summary: input.isDone
          ? `${user.fullName} marcó como completada la tarjeta "${existing.title}".`
          : `${user.fullName} reabrió la tarjeta "${existing.title}".`,
        undoPayload
      },
      pool
    )

    if (input.isDone) {
      await triggerBoardAutomations(
        {
          boardId: existing.board_id,
          workspaceId: access.workspace.id,
          triggerType: 'card_marked_done',
          cardId,
          listId: existing.list_id,
          actorId: user.id
        },
        deps
      )
    }
  }

  const updated = await getCardRowOrThrow(cardId, pool)

  emitBoardUpdate({
    boardId: existing.board_id,
    entity: 'card',
    action: 'updated',
    entityId: cardId,
    actorId: user.id,
    timestamp: new Date().toISOString()
  })

  await notifyWatchedEntitiesBestEffort(
    {
      entities: [
        { entityType: 'card', entityId: cardId },
        { entityType: 'list', entityId: existing.list_id },
        { entityType: 'board', entityId: existing.board_id }
      ],
      actorId: user.id,
      entityType: 'card',
      entityId: cardId,
      boardId: existing.board_id,
      cardId,
      title: `Tarjeta actualizada: "${updated.title}"`,
      body: `${user.fullName} realizó cambios en esta tarjeta.`,
      linkPath: `/boards/${existing.board_id}?card=${cardId}`
    },
    deps
  )

  return mapCardRowToSummary(updated)
}

export const moveCard = async (
  cardId: string,
  user: AuthUser,
  input: MoveCardInput,
  deps?: KanbanServiceDependencies
): Promise<MoveCardResult> => {
  const pool = deps?.pool ?? getPool()
  const card = await getCardRowOrThrow(cardId, pool)
  const sourceAccess = await assertBoardWriteAccess(card.board_id, user, undefined, pool)

  const targetList = await getListForCardOpOrThrow(input.targetListId, pool)
  if (targetList.is_archived === 1) {
    throw new AppError({
      statusCode: 409,
      code: 'TARGET_LIST_ARCHIVED',
      message: 'No puedes mover la tarjeta a una lista archivada.'
    })
  }

  if (input.targetBoardId && input.targetBoardId !== targetList.board_id) {
    throw new AppError({
      statusCode: 400,
      code: 'TARGET_LIST_BOARD_MISMATCH',
      message: 'La lista de destino no pertenece al tablero indicado.'
    })
  }

  const isCrossBoard = targetList.board_id !== card.board_id
  const targetAccess = isCrossBoard
    ? await assertBoardWriteAccess(targetList.board_id, user, undefined, pool)
    : sourceAccess

  let activityId: string
  let updated: CardRecordRow
  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()

    const position = input.position ?? (await getNextCardPosition(targetList.id, connection))

    await connection.execute(
      `UPDATE cards
       SET board_id = ?, list_id = ?, position = ?, version = version + 1, updated_at = UTC_TIMESTAMP(3)
       WHERE id = ?`,
      [targetList.board_id, targetList.id, position, cardId]
    )

    if (isCrossBoard) {
      await connection.execute('DELETE FROM card_labels WHERE card_id = ?', [cardId])
      await connection.execute('DELETE FROM custom_field_values WHERE card_id = ?', [cardId])
    }

    const undoPayload: UndoActionPayload = {
      type: 'move_card',
      cardId,
      previousBoardId: card.board_id,
      previousListId: card.list_id,
      previousPosition: Number(card.position)
    }

    activityId = await recordActivityLog(
      {
        workspaceId: targetAccess.workspace.id,
        boardId: targetList.board_id,
        cardId,
        actorId: user.id,
        actionType: 'card.moved',
        summary: `${user.fullName} movió la tarjeta "${card.title}" a "${targetList.title}".`,
        metadata: {
          sourceBoardId: card.board_id,
          sourceListId: card.list_id,
          targetBoardId: targetList.board_id,
          targetListId: targetList.id,
          position
        },
        undoPayload
      },
      connection
    )

    updated = await getCardRowOrThrow(cardId, connection)
    await connection.commit()
  } catch (err) {
    await connection.rollback()
    throw err
  } finally {
    connection.release()
  }

  await triggerBoardAutomations(
    {
      boardId: targetList.board_id,
      workspaceId: targetAccess.workspace.id,
      triggerType: 'card_moved_to_list',
      cardId,
      listId: targetList.id,
      actorId: user.id
    },
    deps
  )

  const eventTimestamp = new Date().toISOString()
  emitBoardUpdate({
    boardId: targetList.board_id,
    entity: 'card',
    action: 'moved',
    entityId: cardId,
    actorId: user.id,
    timestamp: eventTimestamp
  })
  if (isCrossBoard) {
    emitBoardUpdate({
      boardId: card.board_id,
      entity: 'card',
      action: 'moved',
      entityId: cardId,
      actorId: user.id,
      timestamp: eventTimestamp
    })
  }

  await notifyWatchedEntitiesBestEffort(
    {
      entities: [
        { entityType: 'card', entityId: cardId },
        { entityType: 'list', entityId: targetList.id },
        { entityType: 'board', entityId: targetList.board_id }
      ],
      actorId: user.id,
      entityType: 'card',
      entityId: cardId,
      boardId: targetList.board_id,
      cardId,
      title: `Tarjeta movida: "${card.title}"`,
      body: `${user.fullName} movió la tarjeta a "${targetList.title}".`,
      linkPath: `/boards/${targetList.board_id}?card=${cardId}`
    },
    deps
  )

  return { card: mapCardRowToSummary(updated), activityId }
}

export const copyCard = async (
  cardId: string,
  user: AuthUser,
  input: CopyCardInput,
  deps?: KanbanServiceDependencies
): Promise<CopyCardResult> => {
  const pool = deps?.pool ?? getPool()
  const config = deps?.config ?? loadAppConfig()
  const sourceCard = await getCardRowOrThrow(cardId, pool)
  const sourceAccess = await assertBoardWriteAccess(sourceCard.board_id, user, undefined, pool)

  const targetListId = input.targetListId ?? sourceCard.list_id
  const targetList = await getListForCardOpOrThrow(targetListId, pool)
  if (targetList.is_archived === 1) {
    throw new AppError({
      statusCode: 409,
      code: 'TARGET_LIST_ARCHIVED',
      message: 'No puedes copiar tarjetas hacia una lista archivada.'
    })
  }

  const isSameBoard = targetList.board_id === sourceCard.board_id
  const targetAccess = isSameBoard
    ? sourceAccess
    : await assertBoardWriteAccess(targetList.board_id, user, undefined, pool)

  const copiedDiskFiles: string[] = []
  const preparedAttachments: PreparedAttachmentCopy[] = []
  let newCoverAttachmentId: string | null = null
  const copiedCounts: CopyCardCounts = {
    checklists: 0,
    checklistItems: 0,
    members: 0,
    attachments: 0,
    labels: 0,
    stickers: 0,
    customFields: 0
  }

  // Copia física previa para no mantener abierta la transacción MySQL durante I/O de disco.
  if (input.copyAttachments) {
    try {
      const [attRows] = await pool.execute<AttachmentRecordRow[]>(
        `SELECT id, card_id, uploaded_by, file_name, mime_type, size_bytes, storage_path, is_cover, created_at
         FROM attachments
         WHERE card_id = ?
         LIMIT 100`,
        [cardId]
      )
      if (attRows.length > 0) {
        const attachmentsDir = path.resolve(config.uploadDir, 'attachments')
        await fs.mkdir(attachmentsDir, { recursive: true })

        for (const row of attRows) {
          const newAttId = crypto.randomUUID()
          const ext = path.extname(row.storage_path).toLowerCase()
          const newRelativePath = path.posix.join('attachments', `${newAttId}${ext}`)
          const sourceAbs = resolveStoredFilePath(config.uploadDir, row.storage_path)
          const targetAbs = resolveStoredFilePath(config.uploadDir, newRelativePath)

          if (sourceAbs && targetAbs) {
            try {
              await fs.copyFile(sourceAbs, targetAbs)
              copiedDiskFiles.push(targetAbs)
            } catch {
              continue
            }

            const matchesSourceCover =
              sourceCard.cover_type === 'attachment' &&
              (row.is_cover === 1 ||
                sourceCard.cover_value === `/api/attachments/${row.id}/download`)
            if (matchesSourceCover && newCoverAttachmentId === null) {
              newCoverAttachmentId = newAttId
            }

            preparedAttachments.push({
              id: newAttId,
              fileName: row.file_name,
              mimeType: row.mime_type,
              sizeBytes: Number(row.size_bytes),
              storagePath: newRelativePath,
              isCover: matchesSourceCover && newCoverAttachmentId === newAttId ? 1 : 0
            })
          }
        }
      }
    } catch (err) {
      for (const filePath of copiedDiskFiles) {
        await safeUnlinkFile(filePath)
      }
      throw err
    }
  }

  let copiedCardSummary: CardSummaryItem
  let connection: PoolConnection | null = null
  try {
    connection = await pool.getConnection()
    await connection.beginTransaction()

    const newCardId = crypto.randomUUID()
    const newTitle = (input.newTitle ?? sourceCard.title).trim().slice(0, 255)
    const position = input.position ?? (await getNextCardPosition(targetList.id, connection))
    const newCardType: CardType =
      sourceCard.card_type === 'template' ? 'standard' : sourceCard.card_type

    const copiedCoverType =
      sourceCard.cover_type === 'attachment'
        ? input.copyAttachments && newCoverAttachmentId
          ? 'attachment'
          : 'none'
        : sourceCard.cover_type
    const copiedCoverValue =
      sourceCard.cover_type === 'attachment'
        ? input.copyAttachments && newCoverAttachmentId
          ? `/api/attachments/${newCoverAttachmentId}/download`
          : null
        : sourceCard.cover_value

    await connection.execute(
      `INSERT INTO cards (
         id, board_id, list_id, title, description, position, card_type, link_url,
         is_separator, is_done, done_at, start_date, due_date, due_reminder_minutes,
         cover_type, cover_value, cover_size, location_name, location_lat, location_lng,
         is_archived, archived_at, version, created_by, created_at, updated_at
       ) VALUES (
         ?, ?, ?, ?, ?, ?, ?, ?,
         ?, 0, NULL, ?, ?, ?,
         ?, ?, ?, ?, ?, ?,
         0, NULL, 1, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)
       )`,
      [
        newCardId,
        targetList.board_id,
        targetList.id,
        newTitle,
        sourceCard.description,
        position,
        newCardType,
        sourceCard.link_url,
        sourceCard.is_separator,
        sourceCard.start_date ? new Date(sourceCard.start_date) : null,
        sourceCard.due_date ? new Date(sourceCard.due_date) : null,
        sourceCard.due_reminder_minutes,
        copiedCoverType,
        copiedCoverValue,
        sourceCard.cover_size,
        sourceCard.location_name,
        toNullableNumber(sourceCard.location_lat),
        toNullableNumber(sourceCard.location_lng),
        user.id
      ]
    )

    if (input.copyLabels && isSameBoard) {
      const [labelRows] = await connection.execute<CardLabelRelationRow[]>(
        `SELECT card_id, label_id FROM card_labels WHERE card_id = ? LIMIT ${maxCopyBatchRows}`,
        [cardId]
      )
      if (labelRows.length > 0) {
        const placeholders = labelRows.map(() => '(?, ?)').join(', ')
        const params: SqlParamValue[] = []
        for (const row of labelRows) {
          params.push(newCardId, row.label_id)
        }
        await connection.execute(
          `INSERT IGNORE INTO card_labels (card_id, label_id) VALUES ${placeholders}`,
          params
        )
        copiedCounts.labels = labelRows.length
      }
    }

    if (input.copyMembers) {
      const [memberRows] = await connection.execute<CardMemberJoinRow[]>(
        `SELECT cm.card_id, cm.user_id, u.username, u.full_name, u.avatar_url
         FROM card_members cm
         INNER JOIN users u ON u.id = cm.user_id
         WHERE cm.card_id = ?
         LIMIT ${maxCopyBatchRows}`,
        [cardId]
      )
      if (memberRows.length > 0) {
        const placeholders = memberRows.map(() => '(?, ?, UTC_TIMESTAMP(3))').join(', ')
        const params: SqlParamValue[] = []
        for (const row of memberRows) {
          params.push(newCardId, row.user_id)
        }
        await connection.execute(
          `INSERT IGNORE INTO card_members (card_id, user_id, assigned_at) VALUES ${placeholders}`,
          params
        )
        copiedCounts.members = memberRows.length
      }
    }

    if (input.copyChecklists) {
      const [checklists] = await connection.execute<ChecklistRecordRow[]>(
        `SELECT id, card_id, title, position, created_at
         FROM checklists
         WHERE card_id = ?
         ORDER BY position ASC
         LIMIT ${maxCopyBatchRows}`,
        [cardId]
      )
      if (checklists.length > 0) {
        const checklistIdMap = new Map<string, string>()
        const chPlaceholders: string[] = []
        const chParams: SqlParamValue[] = []
        for (const ch of checklists) {
          const newChecklistId = crypto.randomUUID()
          checklistIdMap.set(ch.id, newChecklistId)
          chPlaceholders.push('(?, ?, ?, ?, UTC_TIMESTAMP(3))')
          chParams.push(newChecklistId, newCardId, ch.title, Number(ch.position))
        }
        await connection.execute(
          `INSERT INTO checklists (id, card_id, title, position, created_at) VALUES ${chPlaceholders.join(', ')}`,
          chParams
        )
        copiedCounts.checklists = checklists.length

        const oldChecklistIds = checklists.map(ch => ch.id)
        const [items] = await connection.execute<ChecklistItemJoinRow[]>(
          `SELECT id, checklist_id, title, is_completed, position, assignee_id,
                  NULL AS assignee_username, NULL AS assignee_full_name, NULL AS assignee_avatar_url,
                  due_date, created_at, updated_at
           FROM checklist_items
           WHERE checklist_id IN (${buildInPlaceholders(oldChecklistIds.length)})
           ORDER BY position ASC
           LIMIT 1000`,
          oldChecklistIds
        )
        if (items.length > 0) {
          const itemPlaceholders: string[] = []
          const itemParams: SqlParamValue[] = []
          for (const item of items) {
            const mappedChecklistId = checklistIdMap.get(item.checklist_id)
            if (mappedChecklistId) {
              itemPlaceholders.push('(?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))')
              itemParams.push(
                crypto.randomUUID(),
                mappedChecklistId,
                item.title,
                sourceCard.card_type === 'template' ? 0 : item.is_completed,
                Number(item.position),
                item.assignee_id,
                item.due_date ? new Date(item.due_date) : null
              )
            }
          }
          if (itemPlaceholders.length > 0) {
            await connection.execute(
              `INSERT INTO checklist_items (
                 id, checklist_id, title, is_completed, position, assignee_id, due_date, created_at, updated_at
               ) VALUES ${itemPlaceholders.join(', ')}`,
              itemParams
            )
            copiedCounts.checklistItems = itemPlaceholders.length
          }
        }
      }
    }

    if (input.copyStickers) {
      const [stickerRows] = await connection.execute<CardStickerRecordRow[]>(
        `SELECT id, card_id, sticker_id, pos_x, pos_y, rotation, z_index, created_at
         FROM card_stickers
         WHERE card_id = ?
         LIMIT ${maxCopyBatchRows}`,
        [cardId]
      )
      if (stickerRows.length > 0) {
        const placeholders = stickerRows
          .map(() => '(?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))')
          .join(', ')
        const params: SqlParamValue[] = []
        for (const row of stickerRows) {
          params.push(
            crypto.randomUUID(),
            newCardId,
            row.sticker_id,
            Number(row.pos_x),
            Number(row.pos_y),
            Number(row.rotation),
            Number(row.z_index)
          )
        }
        await connection.execute(
          `INSERT INTO card_stickers (id, card_id, sticker_id, pos_x, pos_y, rotation, z_index, created_at)
           VALUES ${placeholders}`,
          params
        )
        copiedCounts.stickers = stickerRows.length
      }
    }

    if (input.copyCustomFields && isSameBoard) {
      const [cfRows] = await connection.execute<CustomFieldValJoinRow[]>(
        `SELECT cfv.card_id, cfv.field_id, cfd.field_type, cfv.value_text, cfv.value_number,
                cfv.value_date, cfv.value_boolean, cfv.updated_at
         FROM custom_field_values cfv
         INNER JOIN custom_field_definitions cfd ON cfd.id = cfv.field_id
         WHERE cfv.card_id = ?
         LIMIT ${maxCopyBatchRows}`,
        [cardId]
      )
      if (cfRows.length > 0) {
        const placeholders = cfRows.map(() => '(?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))').join(', ')
        const params: SqlParamValue[] = []
        for (const row of cfRows) {
          params.push(
            newCardId,
            row.field_id,
            row.value_text,
            toNullableNumber(row.value_number),
            row.value_date ? new Date(row.value_date) : null,
            row.value_boolean
          )
        }
        await connection.execute(
          `INSERT INTO custom_field_values (
             card_id, field_id, value_text, value_number, value_date, value_boolean, updated_at
           ) VALUES ${placeholders}`,
          params
        )
        copiedCounts.customFields = cfRows.length
      }
    }

    if (preparedAttachments.length > 0) {
      const attPlaceholders: string[] = []
      const attParams: SqlParamValue[] = []

      for (const att of preparedAttachments) {
        attPlaceholders.push('(?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))')
        attParams.push(
          att.id,
          newCardId,
          user.id,
          att.fileName,
          att.mimeType,
          att.sizeBytes,
          att.storagePath,
          att.isCover
        )
      }

      await connection.execute(
        `INSERT INTO attachments (
           id, card_id, uploaded_by, file_name, mime_type, size_bytes, storage_path, is_cover, created_at
         ) VALUES ${attPlaceholders.join(', ')}`,
        attParams
      )
      copiedCounts.attachments = preparedAttachments.length
    }

    await recordActivityLog(
      {
        workspaceId: targetAccess.workspace.id,
        boardId: targetList.board_id,
        cardId: newCardId,
        actorId: user.id,
        actionType: 'card.copied',
        summary: `${user.fullName} copió la tarjeta "${sourceCard.title}" como "${newTitle}".`,
        metadata: { sourceCardId: cardId, newCardId, copiedCounts }
      },
      connection
    )

    const createdCard = await getCardRowOrThrow(newCardId, connection)
    await connection.commit()
    copiedCardSummary = mapCardRowToSummary(createdCard)
  } catch (err) {
    if (connection) {
      await connection.rollback()
    }
    for (const filePath of copiedDiskFiles) {
      await safeUnlinkFile(filePath)
    }
    throw err
  } finally {
    if (connection) {
      connection.release()
    }
  }

  emitBoardUpdate({
    boardId: targetList.board_id,
    entity: 'card',
    action: 'created',
    entityId: copiedCardSummary.id,
    actorId: user.id,
    timestamp: new Date().toISOString()
  })

  return { card: copiedCardSummary, copiedCounts }
}

export const convertCardToTemplate = async (
  cardId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<CardSummaryItem> => {
  const pool = deps?.pool ?? getPool()
  const card = await getCardRowOrThrow(cardId, pool)
  await assertBoardWriteAccess(card.board_id, user, undefined, pool)

  await pool.execute(
    `UPDATE cards
     SET card_type = 'template', version = version + 1, updated_at = UTC_TIMESTAMP(3)
     WHERE id = ?`,
    [cardId]
  )

  const updated = await getCardRowOrThrow(cardId, pool)

  emitBoardUpdate({
    boardId: card.board_id,
    entity: 'card',
    action: 'updated',
    entityId: cardId,
    actorId: user.id,
    timestamp: new Date().toISOString()
  })

  await notifyWatchedEntitiesBestEffort(
    {
      entities: [
        { entityType: 'card', entityId: cardId },
        { entityType: 'list', entityId: card.list_id },
        { entityType: 'board', entityId: card.board_id }
      ],
      actorId: user.id,
      entityType: 'card',
      entityId: cardId,
      boardId: card.board_id,
      cardId,
      title: `Tarjeta actualizada: "${updated.title}"`,
      body: `${user.fullName} realizó cambios en esta tarjeta.`,
      linkPath: `/boards/${card.board_id}?card=${cardId}`
    },
    deps
  )

  return mapCardRowToSummary(updated)
}

export const revertCardFromTemplate = async (
  cardId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<CardSummaryItem> => {
  const pool = deps?.pool ?? getPool()
  const card = await getCardRowOrThrow(cardId, pool)
  await assertBoardWriteAccess(card.board_id, user, undefined, pool)

  await pool.execute(
    `UPDATE cards
     SET card_type = 'standard', version = version + 1, updated_at = UTC_TIMESTAMP(3)
     WHERE id = ?`,
    [cardId]
  )

  const updated = await getCardRowOrThrow(cardId, pool)

  emitBoardUpdate({
    boardId: card.board_id,
    entity: 'card',
    action: 'updated',
    entityId: cardId,
    actorId: user.id,
    timestamp: new Date().toISOString()
  })

  await notifyWatchedEntitiesBestEffort(
    {
      entities: [
        { entityType: 'card', entityId: cardId },
        { entityType: 'list', entityId: card.list_id },
        { entityType: 'board', entityId: card.board_id }
      ],
      actorId: user.id,
      entityType: 'card',
      entityId: cardId,
      boardId: card.board_id,
      cardId,
      title: `Tarjeta actualizada: "${updated.title}"`,
      body: `${user.fullName} realizó cambios en esta tarjeta.`,
      linkPath: `/boards/${card.board_id}?card=${cardId}`
    },
    deps
  )

  return mapCardRowToSummary(updated)
}

export const createCardMirror = async (
  cardId: string,
  user: AuthUser,
  input: CreateCardMirrorInput,
  deps?: KanbanServiceDependencies
): Promise<CardMirrorItem> => {
  const pool = deps?.pool ?? getPool()
  const sourceCard = await getCardRowOrThrow(cardId, pool)
  const sourceAccess = await assertBoardWriteAccess(sourceCard.board_id, user, undefined, pool)

  const targetList = await getListForCardOpOrThrow(input.targetListId, pool)
  if (targetList.is_archived === 1) {
    throw new AppError({
      statusCode: 409,
      code: 'TARGET_LIST_ARCHIVED',
      message: 'No puedes crear una tarjeta espejo en una lista archivada.'
    })
  }

  if (input.targetBoardId && input.targetBoardId !== targetList.board_id) {
    throw new AppError({
      statusCode: 400,
      code: 'TARGET_LIST_BOARD_MISMATCH',
      message: 'La lista de destino no pertenece al tablero indicado.'
    })
  }

  const targetAccess =
    targetList.board_id === sourceCard.board_id
      ? sourceAccess
      : await assertBoardWriteAccess(targetList.board_id, user, undefined, pool)

  const sourceFeature = evaluateFeatureAccess(sourceAccess.workspace.planTier, 'mirrorCards', {
    previousPlanTier: sourceAccess.workspace.previousPlanTier
  })
  if (!sourceFeature.allowed) {
    throw new AppError({
      statusCode: 403,
      code: 'PLAN_UPGRADE_REQUIRED',
      message: 'Las tarjetas espejo requieren el plan Standard o superior.',
      requiredPlan: sourceFeature.requiredPlan
    })
  }

  if (targetAccess.workspace.id !== sourceAccess.workspace.id) {
    const targetFeature = evaluateFeatureAccess(targetAccess.workspace.planTier, 'mirrorCards', {
      previousPlanTier: targetAccess.workspace.previousPlanTier
    })
    if (!targetFeature.allowed) {
      throw new AppError({
        statusCode: 403,
        code: 'PLAN_UPGRADE_REQUIRED',
        message:
          'El espacio de trabajo de destino requiere el plan Standard o superior para tarjetas espejo.',
        requiredPlan: targetFeature.requiredPlan
      })
    }
  }

  const [existingRows] = await pool.execute<CardMirrorRow[]>(
    `SELECT id, source_card_id, target_board_id, target_list_id, position, created_by, created_at
     FROM card_mirrors
     WHERE source_card_id = ? AND target_list_id = ?
     LIMIT 1`,
    [cardId, targetList.id]
  )
  if (existingRows.length > 0) {
    throw new AppError({
      statusCode: 409,
      code: 'MIRROR_ALREADY_EXISTS',
      message: 'Ya existe una tarjeta espejo de esta tarjeta en la lista de destino.'
    })
  }

  const mirrorId = crypto.randomUUID()
  const position = input.position ?? (await getNextCardPosition(targetList.id, pool))

  await pool.execute(
    `INSERT INTO card_mirrors (
       id, source_card_id, target_board_id, target_list_id, position, created_by, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
    [mirrorId, cardId, targetList.board_id, targetList.id, position, user.id]
  )

  await recordActivityLog(
    {
      workspaceId: targetAccess.workspace.id,
      boardId: targetList.board_id,
      cardId,
      actorId: user.id,
      actionType: 'card.mirrored',
      summary: `${user.fullName} creó una tarjeta espejo de "${sourceCard.title}" en "${targetList.title}".`,
      metadata: { mirrorId, targetBoardId: targetList.board_id, targetListId: targetList.id }
    },
    pool
  )

  const [createdRows] = await pool.execute<CardMirrorRow[]>(
    `SELECT id, source_card_id, target_board_id, target_list_id, position, created_by, created_at
     FROM card_mirrors
     WHERE id = ?
     LIMIT 1`,
    [mirrorId]
  )
  return mapCardMirrorRow(createdRows[0])
}

export const deleteCardMirror = async (
  mirrorId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<{ mirrorId: string; deleted: true }> => {
  const pool = deps?.pool ?? getPool()
  const [rows] = await pool.execute<CardMirrorRow[]>(
    `SELECT id, source_card_id, target_board_id, target_list_id, position, created_by, created_at
     FROM card_mirrors
     WHERE id = ?
     LIMIT 1`,
    [mirrorId]
  )
  const mirror = rows[0]
  if (!mirror) {
    throw new AppError({
      statusCode: 404,
      code: 'CARD_MIRROR_NOT_FOUND',
      message: 'La tarjeta espejo solicitada no existe.'
    })
  }

  await assertBoardWriteAccess(mirror.target_board_id, user, undefined, pool)
  await pool.execute('DELETE FROM card_mirrors WHERE id = ?', [mirrorId])
  return { mirrorId, deleted: true }
}

export const archiveCard = async (
  cardId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<ArchiveCardResult> => {
  const pool = deps?.pool ?? getPool()
  const card = await getCardRowOrThrow(cardId, pool)
  const access = await assertBoardWriteAccess(card.board_id, user, undefined, pool)

  // Archivar la tarjeta origen preserva intactos todos los registros de card_mirrors
  await pool.execute(
    `UPDATE cards
     SET is_archived = 1, archived_at = UTC_TIMESTAMP(3), version = version + 1, updated_at = UTC_TIMESTAMP(3)
     WHERE id = ?`,
    [cardId]
  )

  const undoPayload: UndoActionPayload = {
    type: 'archive_card',
    cardId,
    boardId: card.board_id
  }

  const activityId = await recordActivityLog(
    {
      workspaceId: access.workspace.id,
      boardId: card.board_id,
      cardId,
      actorId: user.id,
      actionType: 'card.archived',
      summary: `${user.fullName} archivó la tarjeta "${card.title}".`,
      undoPayload
    },
    pool
  )

  const updated = await getCardRowOrThrow(cardId, pool)

  emitBoardUpdate({
    boardId: card.board_id,
    entity: 'card',
    action: 'archived',
    entityId: cardId,
    actorId: user.id,
    timestamp: new Date().toISOString()
  })

  return { card: mapCardRowToSummary(updated), activityId }
}

export const restoreCard = async (
  cardId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<CardSummaryItem> => {
  const pool = deps?.pool ?? getPool()
  const card = await getCardRowOrThrow(cardId, pool)
  const access = await assertBoardWriteAccess(card.board_id, user, undefined, pool)

  await pool.execute(
    `UPDATE cards
     SET is_archived = 0, archived_at = NULL, version = version + 1, updated_at = UTC_TIMESTAMP(3)
     WHERE id = ?`,
    [cardId]
  )

  await recordActivityLog(
    {
      workspaceId: access.workspace.id,
      boardId: card.board_id,
      cardId,
      actorId: user.id,
      actionType: 'card.restored',
      summary: `${user.fullName} restauró la tarjeta "${card.title}" al tablero.`
    },
    pool
  )

  const restored = await getCardRowOrThrow(cardId, pool)

  emitBoardUpdate({
    boardId: card.board_id,
    entity: 'card',
    action: 'restored',
    entityId: cardId,
    actorId: user.id,
    timestamp: new Date().toISOString()
  })

  return mapCardRowToSummary(restored)
}

export const deleteCardPermanently = async (
  cardId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<{ cardId: string; deleted: true }> => {
  const pool = deps?.pool ?? getPool()
  const config = deps?.config ?? loadAppConfig()
  const card = await getCardRowOrThrow(cardId, pool)
  const access = await assertBoardWriteAccess(card.board_id, user, undefined, pool)

  if (card.is_archived !== 1 && !access.canManageBoard) {
    throw new AppError({
      statusCode: 403,
      code: 'ARCHIVE_REQUIRED_FOR_DELETE',
      message:
        'Debes archivar la tarjeta o ser administrador del tablero para eliminarla permanentemente.'
    })
  }

  const connection = await pool.getConnection()
  let attachmentPaths: string[] = []
  try {
    await connection.beginTransaction()

    const [attRows] = await connection.execute<CardAttachmentPathRow[]>(
      'SELECT storage_path FROM attachments WHERE card_id = ? LIMIT 200',
      [cardId]
    )
    attachmentPaths = attRows.map(row => row.storage_path)

    await connection.execute('DELETE FROM cards WHERE id = ?', [cardId])

    await recordActivityLog(
      {
        workspaceId: access.workspace.id,
        boardId: card.board_id,
        actorId: user.id,
        actionType: 'card.deleted',
        summary: `${user.fullName} eliminó permanentemente la tarjeta "${card.title}".`,
        metadata: { deletedCardId: cardId }
      },
      connection
    )

    await connection.commit()
  } catch (err) {
    await connection.rollback()
    throw err
  } finally {
    connection.release()
  }

  for (const relativePath of attachmentPaths) {
    const resolved = resolveStoredFilePath(config.uploadDir, relativePath)
    if (resolved) {
      await safeUnlinkFile(resolved)
    }
  }

  emitBoardUpdate({
    boardId: card.board_id,
    entity: 'card',
    action: 'deleted',
    entityId: cardId,
    actorId: user.id,
    timestamp: new Date().toISOString()
  })

  return { cardId, deleted: true }
}

export const assignLabelToCard = async (
  cardId: string,
  labelId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<{ cardId: string; labelId: string; assigned: true }> => {
  const pool = deps?.pool ?? getPool()
  const card = await getCardRowOrThrow(cardId, pool)
  const access = await assertBoardWriteAccess(card.board_id, user, undefined, pool)

  const [labelRows] = await pool.execute<LabelRecordRow[]>(
    'SELECT id, board_id, name, color_key, created_at FROM labels WHERE id = ? LIMIT 1',
    [labelId]
  )
  const label = labelRows[0]
  if (!label) {
    throw new AppError({
      statusCode: 404,
      code: 'LABEL_NOT_FOUND',
      message: 'La etiqueta solicitada no existe.'
    })
  }
  if (label.board_id !== card.board_id) {
    throw new AppError({
      statusCode: 400,
      code: 'LABEL_BOARD_MISMATCH',
      message: 'La etiqueta no pertenece al mismo tablero de la tarjeta.'
    })
  }

  await pool.execute('INSERT IGNORE INTO card_labels (card_id, label_id) VALUES (?, ?)', [
    cardId,
    labelId
  ])

  await triggerBoardAutomations(
    {
      boardId: card.board_id,
      workspaceId: access.workspace.id,
      triggerType: 'card_label_added',
      cardId,
      listId: card.list_id,
      labelId,
      actorId: user.id
    },
    deps
  )

  return { cardId, labelId, assigned: true }
}

export const removeLabelFromCard = async (
  cardId: string,
  labelId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<{ cardId: string; labelId: string; assigned: false }> => {
  const pool = deps?.pool ?? getPool()
  const card = await getCardRowOrThrow(cardId, pool)
  await assertBoardWriteAccess(card.board_id, user, undefined, pool)

  await pool.execute('DELETE FROM card_labels WHERE card_id = ? AND label_id = ?', [
    cardId,
    labelId
  ])

  return { cardId, labelId, assigned: false }
}

export const assignMemberToCard = async (
  cardId: string,
  memberUserId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<{ cardId: string; member: CardMemberSummary }> => {
  const pool = deps?.pool ?? getPool()
  const card = await getCardRowOrThrow(cardId, pool)
  const access = await assertBoardWriteAccess(card.board_id, user, undefined, pool)

  const [rows] = await pool.execute<BoardMemberEligibilityRow[]>(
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
    [card.board_id, access.workspace.id, memberUserId]
  )
  const target = rows[0]
  if (!target || target.is_active !== 1) {
    throw new AppError({
      statusCode: 404,
      code: 'USER_NOT_FOUND',
      message: 'El usuario indicado no existe o no está activo.'
    })
  }

  if (target.has_board_membership !== 1 && target.has_workspace_membership !== 1) {
    throw new AppError({
      statusCode: 403,
      code: 'MEMBER_NOT_IN_BOARD',
      message:
        'Solo puedes asignar a la tarjeta usuarios que pertenezcan al tablero o espacio de trabajo.'
    })
  }

  await pool.execute(
    'INSERT IGNORE INTO card_members (card_id, user_id, assigned_at) VALUES (?, ?, UTC_TIMESTAMP(3))',
    [cardId, memberUserId]
  )

  emitBoardUpdate({
    boardId: card.board_id,
    entity: 'card',
    action: 'assigned',
    entityId: cardId,
    actorId: user.id,
    timestamp: new Date().toISOString()
  })

  await dispatchNotificationBestEffort(
    {
      eventType: 'card_assigned',
      actorId: user.id,
      recipientUserIds: [memberUserId],
      entityType: 'card',
      entityId: cardId,
      boardId: card.board_id,
      cardId,
      title: `Te asignaron a "${card.title}"`,
      body: `${user.fullName} te asignó a esta tarjeta.`,
      linkPath: `/boards/${card.board_id}?card=${cardId}`
    },
    deps
  )

  return {
    cardId,
    member: {
      userId: target.user_id,
      username: target.username,
      fullName: target.full_name,
      avatarUrl: target.avatar_url
    }
  }
}

export const removeMemberFromCard = async (
  cardId: string,
  memberUserId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<{ cardId: string; memberUserId: string; removed: true }> => {
  const pool = deps?.pool ?? getPool()
  const card = await getCardRowOrThrow(cardId, pool)
  await assertBoardWriteAccess(card.board_id, user, undefined, pool)

  await pool.execute('DELETE FROM card_members WHERE card_id = ? AND user_id = ?', [
    cardId,
    memberUserId
  ])

  emitBoardUpdate({
    boardId: card.board_id,
    entity: 'card',
    action: 'updated',
    entityId: cardId,
    actorId: user.id,
    timestamp: new Date().toISOString()
  })

  return { cardId, memberUserId, removed: true }
}

export const voteCard = async (
  cardId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<{ cardId: string; hasVoted: true; votesCount: number }> => {
  const pool = deps?.pool ?? getPool()
  const card = await getCardRowOrThrow(cardId, pool)
  const access = await assertBoardAccess(card.board_id, user, undefined, pool)

  if (access.board.isClosed) {
    throw new AppError({
      statusCode: 409,
      code: 'BOARD_CLOSED',
      message: 'Este tablero está cerrado. Reábrelo para votar.'
    })
  }

  if (!access.board.settings.votingEnabled) {
    throw new AppError({
      statusCode: 403,
      code: 'VOTING_DISABLED',
      message: 'La votación está deshabilitada en este tablero.'
    })
  }

  await pool.execute(
    'INSERT IGNORE INTO card_votes (card_id, user_id, created_at) VALUES (?, ?, UTC_TIMESTAMP(3))',
    [cardId, user.id]
  )

  const [countRows] = await pool.execute<WorkspaceCountResultRow[]>(
    'SELECT COUNT(*) AS total FROM card_votes WHERE card_id = ?',
    [cardId]
  )

  return { cardId, hasVoted: true, votesCount: Number(countRows[0]?.total ?? 0) }
}

export const unvoteCard = async (
  cardId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<{ cardId: string; hasVoted: false; votesCount: number }> => {
  const pool = deps?.pool ?? getPool()
  const card = await getCardRowOrThrow(cardId, pool)
  const access = await assertBoardAccess(card.board_id, user, undefined, pool)

  if (access.board.isClosed) {
    throw new AppError({
      statusCode: 409,
      code: 'BOARD_CLOSED',
      message: 'Este tablero está cerrado.'
    })
  }

  if (!access.board.settings.votingEnabled) {
    throw new AppError({
      statusCode: 403,
      code: 'VOTING_DISABLED',
      message: 'La votación está deshabilitada en este tablero.'
    })
  }

  await pool.execute('DELETE FROM card_votes WHERE card_id = ? AND user_id = ?', [cardId, user.id])

  const [countRows] = await pool.execute<WorkspaceCountResultRow[]>(
    'SELECT COUNT(*) AS total FROM card_votes WHERE card_id = ?',
    [cardId]
  )

  return { cardId, hasVoted: false, votesCount: Number(countRows[0]?.total ?? 0) }
}

export const watchCard = async (
  cardId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<{ cardId: string; isWatched: true }> => {
  const pool = deps?.pool ?? getPool()
  const card = await getCardRowOrThrow(cardId, pool)
  await assertBoardAccess(card.board_id, user, undefined, pool)

  await pool.execute(
    `INSERT IGNORE INTO watchers (id, user_id, entity_type, entity_id, created_at)
     VALUES (?, ?, 'card', ?, UTC_TIMESTAMP(3))`,
    [crypto.randomUUID(), user.id, cardId]
  )

  return { cardId, isWatched: true }
}

export const unwatchCard = async (
  cardId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<{ cardId: string; isWatched: false }> => {
  const pool = deps?.pool ?? getPool()
  const card = await getCardRowOrThrow(cardId, pool)
  await assertBoardAccess(card.board_id, user, undefined, pool)

  await pool.execute(
    `DELETE FROM watchers
     WHERE user_id = ? AND entity_type = 'card' AND entity_id = ?`,
    [user.id, cardId]
  )

  return { cardId, isWatched: false }
}

export const muteCard = async (
  cardId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<{ cardId: string; isMuted: true }> => {
  const pool = deps?.pool ?? getPool()
  const card = await getCardRowOrThrow(cardId, pool)
  await assertBoardAccess(card.board_id, user, undefined, pool)

  await pool.execute(
    `INSERT IGNORE INTO muted_entities (id, user_id, entity_type, entity_id, created_at)
     VALUES (?, ?, 'card', ?, UTC_TIMESTAMP(3))`,
    [crypto.randomUUID(), user.id, cardId]
  )

  return { cardId, isMuted: true }
}

export const unmuteCard = async (
  cardId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<{ cardId: string; isMuted: false }> => {
  const pool = deps?.pool ?? getPool()
  const card = await getCardRowOrThrow(cardId, pool)
  await assertBoardAccess(card.board_id, user, undefined, pool)

  await pool.execute(
    `DELETE FROM muted_entities
     WHERE user_id = ? AND entity_type = 'card' AND entity_id = ?`,
    [user.id, cardId]
  )

  return { cardId, isMuted: false }
}
