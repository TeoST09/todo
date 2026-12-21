import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import type { ResultSetHeader } from 'mysql2/promise'
import { loadAppConfig } from '@/config/env'
import { getPool } from '@/db/pool'
import { emitBoardUpdate } from '@/realtime/socketServer'
import { toIsoDateString } from '@/services/authService'
import { notifyWatchedEntitiesBestEffort } from '@/services/notificationService'
import { evaluateFeatureAccess } from '@/services/planService'
import type { AuthUser } from '@/types/auth'
import type { BoardLabelItem } from '@/types/board'
import type {
  ArchiveAllCardsResult,
  ArchiveListResult,
  BoardFullCardItem,
  BoardFullListItem,
  BoardFullResponse,
  CardAttachmentPathRow,
  CardChecklistProgressRow,
  CardCountGroupRow,
  CardFrontCounters,
  CardLabelRelationRow,
  CardMemberJoinRow,
  CardMemberSummary,
  CardMirrorJoinRow,
  CardRecordRow,
  CardStickerItem,
  CardStickerJoinRow,
  CardSummaryItem,
  CopyListInput,
  CopyListResult,
  CreateLabelInput,
  CreateListInput,
  CustomFieldDefRecordRow,
  CustomFieldDefinitionItem,
  CustomFieldOptionItem,
  CustomFieldValJoinRow,
  CustomFieldValueItem,
  KanbanServiceDependencies,
  LabelRecordRow,
  ListCardSortRow,
  ListRecordRow,
  ListSummaryItem,
  MaxPositionRow,
  MoveAllCardsInput,
  MoveAllCardsResult,
  MoveListInput,
  PremiumListColorKey,
  PublicBoardIdRow,
  ReorderListsInput,
  SortListCardsInput,
  SortListCardsResult,
  UndoActionPayload,
  UpdateLabelInput,
  UpdateListInput,
  WatcherEntityIdRow
} from '@/types/kanban'
import type { QueryExecutor, SqlParamValue } from '@/types/workspace'
import { assertBoardAccess, assertBoardWriteAccess } from '@/utils/accessControl'
import { recordActivityLog } from '@/utils/activityLogger'
import { AppError } from '@/utils/appError'

export const allowedPremiumListColors: PremiumListColorKey[] = [
  'green',
  'yellow',
  'orange',
  'red',
  'purple',
  'blue',
  'turquoise',
  'olive',
  'pink',
  'gray'
]

const defaultListColorStorageValue = 'default'
const defaultPositionStep = 1000
const maxListsPerBoardQuery = 200
const maxCardsPerBoardQuery = 2000
const maxMirrorsPerBoardQuery = 500
const maxLabelsPerBoardQuery = 200
const maxCustomFieldsPerBoardQuery = 100
const maxBatchCardsOperation = 1000

export const buildInPlaceholders = (count: number): string =>
  Array.from({ length: count }, () => '?').join(', ')

export const toNullableNumber = (value: number | string | null | undefined): number | null => {
  if (value === null || value === undefined) {
    return null
  }
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

export const parseCustomFieldOptions = (
  raw: string | CustomFieldOptionItem[] | null | undefined
): CustomFieldOptionItem[] => {
  if (!raw) {
    return []
  }
  if (Array.isArray(raw)) {
    return raw
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      return []
    }
    return parsed.filter(
      (item): item is CustomFieldOptionItem =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as CustomFieldOptionItem).id === 'string' &&
        typeof (item as CustomFieldOptionItem).label === 'string'
    )
  } catch {
    return []
  }
}

export const safeUnlinkFile = async (filePath: string): Promise<void> => {
  try {
    await fs.unlink(filePath)
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code
    if (code !== 'ENOENT') {
      console.error(`[storage] No se pudo limpiar archivo local ${path.basename(filePath)}`)
    }
  }
}

export const resolveStoredFilePath = (uploadDir: string, storagePath: string): string | null => {
  const normalizedRoot = path.resolve(uploadDir)
  const candidate = path.resolve(normalizedRoot, storagePath)
  if (!candidate.startsWith(`${normalizedRoot}${path.sep}`)) {
    return null
  }
  return candidate
}

export const mapListRowToSummary = (row: ListRecordRow): ListSummaryItem => ({
  id: row.id,
  boardId: row.board_id,
  title: row.title,
  position: Number(row.position),
  colorKey: row.color_key === defaultListColorStorageValue ? null : row.color_key,
  wipLimit: row.wip_limit === null ? null : Number(row.wip_limit),
  isArchived: row.is_archived === 1,
  archivedAt: row.archived_at ? toIsoDateString(row.archived_at) : null,
  createdAt: toIsoDateString(row.created_at),
  updatedAt: toIsoDateString(row.updated_at)
})

export const mapCardRowToSummary = (row: CardRecordRow): CardSummaryItem => ({
  id: row.id,
  boardId: row.board_id,
  listId: row.list_id,
  title: row.title,
  description: row.description,
  position: Number(row.position),
  cardType: row.card_type,
  linkUrl: row.link_url,
  isSeparator: row.is_separator === 1,
  isDone: row.is_done === 1,
  doneAt: row.done_at ? toIsoDateString(row.done_at) : null,
  startDate: row.start_date ? toIsoDateString(row.start_date) : null,
  dueDate: row.due_date ? toIsoDateString(row.due_date) : null,
  dueReminderMinutes: row.due_reminder_minutes === null ? null : Number(row.due_reminder_minutes),
  coverType: row.cover_type,
  coverValue: row.cover_value,
  coverSize: row.cover_size,
  locationName: row.location_name,
  locationLat: toNullableNumber(row.location_lat),
  locationLng: toNullableNumber(row.location_lng),
  isArchived: row.is_archived === 1,
  archivedAt: row.archived_at ? toIsoDateString(row.archived_at) : null,
  version: Number(row.version),
  createdBy: row.created_by,
  createdAt: toIsoDateString(row.created_at),
  updatedAt: toIsoDateString(row.updated_at)
})

export const mapLabelRow = (row: LabelRecordRow): BoardLabelItem => ({
  id: row.id,
  boardId: row.board_id,
  name: row.name,
  colorKey: row.color_key,
  createdAt: toIsoDateString(row.created_at)
})

export const mapCustomFieldDefRow = (row: CustomFieldDefRecordRow): CustomFieldDefinitionItem => ({
  id: row.id,
  boardId: row.board_id,
  name: row.name,
  fieldType: row.field_type,
  options: parseCustomFieldOptions(row.options_json),
  showOnFront: row.show_on_front === 1,
  position: Number(row.position),
  createdAt: toIsoDateString(row.created_at)
})

export const mapCustomFieldValueRow = (row: CustomFieldValJoinRow): CustomFieldValueItem => ({
  cardId: row.card_id,
  fieldId: row.field_id,
  fieldType: row.field_type,
  valueText: row.value_text,
  valueNumber: toNullableNumber(row.value_number),
  valueDate: row.value_date ? toIsoDateString(row.value_date) : null,
  valueBoolean: row.value_boolean === null ? null : row.value_boolean === 1,
  updatedAt: toIsoDateString(row.updated_at)
})

export const mapCardStickerRow = (row: CardStickerJoinRow): CardStickerItem => ({
  id: row.id,
  cardId: row.card_id,
  stickerId: row.sticker_id,
  name: row.name,
  assetUrl: row.asset_url,
  isAnimated: row.is_animated === 1,
  posX: Number(row.pos_x),
  posY: Number(row.pos_y),
  rotation: Number(row.rotation),
  zIndex: Number(row.z_index),
  createdAt: toIsoDateString(row.created_at)
})

const getListRowOrThrow = async (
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

const getLabelRowOrThrow = async (
  labelId: string,
  executor: QueryExecutor
): Promise<LabelRecordRow> => {
  const [rows] = await executor.execute<LabelRecordRow[]>(
    `SELECT id, board_id, name, color_key, created_at
     FROM labels
     WHERE id = ?
     LIMIT 1`,
    [labelId]
  )
  const row = rows[0]
  if (!row) {
    throw new AppError({
      statusCode: 404,
      code: 'LABEL_NOT_FOUND',
      message: 'La etiqueta solicitada no existe.'
    })
  }
  return row
}

const getNextListPosition = async (boardId: string, executor: QueryExecutor): Promise<number> => {
  const [rows] = await executor.execute<MaxPositionRow[]>(
    'SELECT MAX(position) AS max_position FROM lists WHERE board_id = ? AND is_archived = 0',
    [boardId]
  )
  const currentMax = toNullableNumber(rows[0]?.max_position)
  return (currentMax ?? 0) + defaultPositionStep
}

const assertPremiumListColorAllowed = (
  planTier: BoardFullResponse['workspace']['planTier'],
  previousPlanTier: BoardFullResponse['workspace']['previousPlanTier'],
  colorKey: PremiumListColorKey
): void => {
  if (!allowedPremiumListColors.includes(colorKey)) {
    throw new AppError({
      statusCode: 400,
      code: 'INVALID_LIST_COLOR',
      message: 'El color de lista seleccionado no es válido.'
    })
  }

  const featureAccess = evaluateFeatureAccess(planTier, 'listColors', { previousPlanTier })
  if (!featureAccess.allowed) {
    throw new AppError({
      statusCode: 403,
      code: 'PLAN_UPGRADE_REQUIRED',
      message: 'Los colores personalizados de listas requieren el plan Premium o superior.',
      requiredPlan: featureAccess.requiredPlan
    })
  }
}

export const getBoardFull = async (
  boardId: string,
  user: AuthUser | null,
  shareToken?: string,
  deps?: KanbanServiceDependencies
): Promise<BoardFullResponse> => {
  const pool = deps?.pool ?? getPool()
  const access = await assertBoardAccess(
    boardId,
    user,
    shareToken ? { shareToken } : undefined,
    pool
  )

  const [
    listsResult,
    cardsResult,
    mirrorsResult,
    labelsResult,
    customFieldsResult,
    watchersResult
  ] = await Promise.all([
    pool.execute<ListRecordRow[]>(
      `SELECT id, board_id, title, position, color_key, wip_limit, is_archived, archived_at, created_at, updated_at
         FROM lists
         WHERE board_id = ? AND is_archived = 0
         ORDER BY position ASC
         LIMIT ${maxListsPerBoardQuery}`,
      [boardId]
    ),
    pool.execute<CardRecordRow[]>(
      `SELECT id, board_id, list_id, title, description, position, card_type, link_url,
                is_separator, is_done, done_at, start_date, due_date, due_reminder_minutes,
                cover_type, cover_value, cover_size, location_name, location_lat, location_lng,
                is_archived, archived_at, version, created_by, created_at, updated_at
         FROM cards
         WHERE board_id = ? AND is_archived = 0
         ORDER BY position ASC
         LIMIT ${maxCardsPerBoardQuery}`,
      [boardId]
    ),
    pool.execute<CardMirrorJoinRow[]>(
      `SELECT c.id, c.board_id, c.list_id, c.title, c.description, c.position, c.card_type, c.link_url,
                c.is_separator, c.is_done, c.done_at, c.start_date, c.due_date, c.due_reminder_minutes,
                c.cover_type, c.cover_value, c.cover_size, c.location_name, c.location_lat, c.location_lng,
                c.is_archived, c.archived_at, c.version, c.created_by, c.created_at, c.updated_at,
                cm.id AS mirror_id,
                cm.target_board_id AS mirror_target_board_id,
                cm.target_list_id AS mirror_target_list_id,
                cm.position AS mirror_position
         FROM card_mirrors cm
         INNER JOIN cards c ON c.id = cm.source_card_id
         WHERE cm.target_board_id = ?
         ORDER BY cm.position ASC
         LIMIT ${maxMirrorsPerBoardQuery}`,
      [boardId]
    ),
    pool.execute<LabelRecordRow[]>(
      `SELECT id, board_id, name, color_key, created_at
         FROM labels
         WHERE board_id = ?
         ORDER BY created_at ASC
         LIMIT ${maxLabelsPerBoardQuery}`,
      [boardId]
    ),
    pool.execute<CustomFieldDefRecordRow[]>(
      `SELECT id, board_id, name, field_type, options_json, show_on_front, position, created_at
         FROM custom_field_definitions
         WHERE board_id = ?
         ORDER BY position ASC
         LIMIT ${maxCustomFieldsPerBoardQuery}`,
      [boardId]
    ),
    user
      ? pool.execute<WatcherEntityIdRow[]>(
          `SELECT w.entity_id
             FROM watchers w
             INNER JOIN lists l ON l.id = w.entity_id
             WHERE w.user_id = ? AND w.entity_type = 'list' AND l.board_id = ?
             LIMIT ${maxListsPerBoardQuery}`,
          [user.id, boardId]
        )
      : Promise.resolve([[] as WatcherEntityIdRow[], []] as const)
  ])

  const listRows = listsResult[0]
  const cardRows = cardsResult[0]
  const mirrorRows = mirrorsResult[0]
  const labelRows = labelsResult[0]
  const customFieldRows = customFieldsResult[0]
  const watchedListIds = new Set(watchersResult[0].map(item => item.entity_id))

  const allCardIdsSet = new Set<string>()
  for (const card of cardRows) {
    allCardIdsSet.add(card.id)
  }
  for (const mirror of mirrorRows) {
    allCardIdsSet.add(mirror.id)
  }
  const allCardIds = Array.from(allCardIdsSet)

  const labelIdsByCard = new Map<string, string[]>()
  const membersByCard = new Map<string, CardMemberSummary[]>()
  const stickersByCard = new Map<string, CardStickerItem[]>()
  const customFieldValuesByCard = new Map<string, CustomFieldValueItem[]>()
  const commentsCountByCard = new Map<string, number>()
  const attachmentsCountByCard = new Map<string, number>()
  const votesCountByCard = new Map<string, number>()
  const checklistProgressByCard = new Map<string, { total: number; completed: number }>()

  if (allCardIds.length > 0) {
    const placeholders = buildInPlaceholders(allCardIds.length)
    const [
      cardLabelsRes,
      cardMembersRes,
      cardStickersRes,
      cfValuesRes,
      commentCountsRes,
      attachmentCountsRes,
      voteCountsRes,
      checklistProgressRes
    ] = await Promise.all([
      pool.execute<CardLabelRelationRow[]>(
        `SELECT card_id, label_id
         FROM card_labels
         WHERE card_id IN (${placeholders})
         LIMIT 10000`,
        allCardIds
      ),
      pool.execute<CardMemberJoinRow[]>(
        `SELECT cm.card_id, cm.user_id, u.username, u.full_name, u.avatar_url
         FROM card_members cm
         INNER JOIN users u ON u.id = cm.user_id
         WHERE cm.card_id IN (${placeholders})
         ORDER BY cm.assigned_at ASC
         LIMIT 10000`,
        allCardIds
      ),
      pool.execute<CardStickerJoinRow[]>(
        `SELECT cs.id, cs.card_id, cs.sticker_id, s.name, s.asset_url, s.is_animated,
                cs.pos_x, cs.pos_y, cs.rotation, cs.z_index, cs.created_at
         FROM card_stickers cs
         INNER JOIN stickers s ON s.id = cs.sticker_id
         WHERE cs.card_id IN (${placeholders})
         ORDER BY cs.z_index ASC, cs.created_at ASC
         LIMIT 5000`,
        allCardIds
      ),
      pool.execute<CustomFieldValJoinRow[]>(
        `SELECT cfv.card_id, cfv.field_id, cfd.field_type, cfv.value_text, cfv.value_number,
                cfv.value_date, cfv.value_boolean, cfv.updated_at
         FROM custom_field_values cfv
         INNER JOIN custom_field_definitions cfd ON cfd.id = cfv.field_id
         WHERE cfv.card_id IN (${placeholders})
         LIMIT 10000`,
        allCardIds
      ),
      pool.execute<CardCountGroupRow[]>(
        `SELECT card_id, COUNT(*) AS total
         FROM comments
         WHERE card_id IN (${placeholders})
         GROUP BY card_id`,
        allCardIds
      ),
      pool.execute<CardCountGroupRow[]>(
        `SELECT card_id, COUNT(*) AS total
         FROM attachments
         WHERE card_id IN (${placeholders})
         GROUP BY card_id`,
        allCardIds
      ),
      pool.execute<CardCountGroupRow[]>(
        `SELECT card_id, COUNT(*) AS total
         FROM card_votes
         WHERE card_id IN (${placeholders})
         GROUP BY card_id`,
        allCardIds
      ),
      pool.execute<CardChecklistProgressRow[]>(
        `SELECT ch.card_id,
                COUNT(ci.id) AS total_items,
                SUM(CASE WHEN ci.is_completed = 1 THEN 1 ELSE 0 END) AS completed_items
         FROM checklists ch
         INNER JOIN checklist_items ci ON ci.checklist_id = ch.id
         WHERE ch.card_id IN (${placeholders})
         GROUP BY ch.card_id`,
        allCardIds
      )
    ])

    for (const row of cardLabelsRes[0]) {
      const existing = labelIdsByCard.get(row.card_id) ?? []
      existing.push(row.label_id)
      labelIdsByCard.set(row.card_id, existing)
    }

    for (const row of cardMembersRes[0]) {
      const existing = membersByCard.get(row.card_id) ?? []
      existing.push({
        userId: row.user_id,
        username: row.username,
        fullName: row.full_name,
        avatarUrl: row.avatar_url
      })
      membersByCard.set(row.card_id, existing)
    }

    for (const row of cardStickersRes[0]) {
      const existing = stickersByCard.get(row.card_id) ?? []
      existing.push(mapCardStickerRow(row))
      stickersByCard.set(row.card_id, existing)
    }

    for (const row of cfValuesRes[0]) {
      const existing = customFieldValuesByCard.get(row.card_id) ?? []
      existing.push(mapCustomFieldValueRow(row))
      customFieldValuesByCard.set(row.card_id, existing)
    }

    for (const row of commentCountsRes[0]) {
      commentsCountByCard.set(row.card_id, Number(row.total))
    }

    for (const row of attachmentCountsRes[0]) {
      attachmentsCountByCard.set(row.card_id, Number(row.total))
    }

    for (const row of voteCountsRes[0]) {
      votesCountByCard.set(row.card_id, Number(row.total))
    }

    for (const row of checklistProgressRes[0]) {
      checklistProgressByCard.set(row.card_id, {
        total: Number(row.total_items),
        completed: Number(row.completed_items ?? 0)
      })
    }
  }

  const buildCounters = (cardId: string): CardFrontCounters => {
    const progress = checklistProgressByCard.get(cardId)
    return {
      commentsCount: commentsCountByCard.get(cardId) ?? 0,
      attachmentsCount: attachmentsCountByCard.get(cardId) ?? 0,
      votesCount: votesCountByCard.get(cardId) ?? 0,
      checklistItemsTotal: progress?.total ?? 0,
      checklistItemsCompleted: progress?.completed ?? 0
    }
  }

  const cardsByListId = new Map<string, BoardFullCardItem[]>()

  for (const row of cardRows) {
    const summary = mapCardRowToSummary(row)
    const item: BoardFullCardItem = {
      ...summary,
      labelIds: labelIdsByCard.get(row.id) ?? [],
      members: membersByCard.get(row.id) ?? [],
      stickers: stickersByCard.get(row.id) ?? [],
      customFieldValues: customFieldValuesByCard.get(row.id) ?? [],
      counters: buildCounters(row.id),
      isMirror: false,
      mirrorId: null,
      sourceBoardId: null,
      sourceListId: null,
      sourceCardArchived: false
    }
    const bucket = cardsByListId.get(row.list_id) ?? []
    bucket.push(item)
    cardsByListId.set(row.list_id, bucket)
  }

  for (const row of mirrorRows) {
    const summary = mapCardRowToSummary(row)
    const mirrorItem: BoardFullCardItem = {
      ...summary,
      boardId: row.mirror_target_board_id,
      listId: row.mirror_target_list_id,
      position: Number(row.mirror_position),
      labelIds: labelIdsByCard.get(row.id) ?? [],
      members: membersByCard.get(row.id) ?? [],
      stickers: stickersByCard.get(row.id) ?? [],
      customFieldValues: customFieldValuesByCard.get(row.id) ?? [],
      counters: buildCounters(row.id),
      isMirror: true,
      mirrorId: row.mirror_id,
      sourceBoardId: row.board_id,
      sourceListId: row.list_id,
      sourceCardArchived: row.is_archived === 1
    }
    const bucket = cardsByListId.get(row.mirror_target_list_id) ?? []
    bucket.push(mirrorItem)
    cardsByListId.set(row.mirror_target_list_id, bucket)
  }

  const lists: BoardFullListItem[] = listRows.map(listRow => {
    const listCards = cardsByListId.get(listRow.id) ?? []
    listCards.sort((a, b) => a.position - b.position)
    return {
      ...mapListRowToSummary(listRow),
      isWatching: watchedListIds.has(listRow.id),
      cards: listCards
    }
  })

  const customFields = customFieldRows.map(mapCustomFieldDefRow)
  const cfPlanAccess = evaluateFeatureAccess(access.workspace.planTier, 'customFields', {
    previousPlanTier: access.workspace.previousPlanTier,
    hasExistingData: customFields.length > 0
  })

  return {
    board: access.board,
    workspace: {
      id: access.workspace.id,
      name: access.workspace.name,
      slug: access.workspace.slug,
      planTier: access.workspace.planTier,
      previousPlanTier: access.workspace.previousPlanTier
    },
    effectiveRole: access.effectiveRole,
    readOnly: access.readOnly,
    canWrite: access.canWrite,
    canManageBoard: access.canManageBoard,
    customFieldsReadOnly: !cfPlanAccess.allowed || access.readOnly,
    lists,
    labels: labelRows.map(mapLabelRow),
    customFields
  }
}

export const getPublicBoardFullByShareToken = async (
  shareToken: string,
  deps?: KanbanServiceDependencies
): Promise<BoardFullResponse> => {
  const pool = deps?.pool ?? getPool()
  const [rows] = await pool.execute<PublicBoardIdRow[]>(
    `SELECT id
     FROM boards
     WHERE public_share_token = ? AND visibility = 'public' AND is_closed = 0
     LIMIT 1`,
    [shareToken]
  )
  const row = rows[0]
  if (!row) {
    throw new AppError({
      statusCode: 404,
      code: 'BOARD_NOT_FOUND',
      message: 'El tablero público solicitado no está disponible.'
    })
  }
  return getBoardFull(row.id, null, shareToken, deps)
}

export const createList = async (
  boardId: string,
  user: AuthUser,
  input: CreateListInput,
  deps?: KanbanServiceDependencies
): Promise<ListSummaryItem> => {
  const pool = deps?.pool ?? getPool()
  const access = await assertBoardWriteAccess(boardId, user, undefined, pool)

  if (input.colorKey !== undefined && input.colorKey !== null) {
    assertPremiumListColorAllowed(
      access.workspace.planTier,
      access.workspace.previousPlanTier,
      input.colorKey
    )
  }

  const listId = crypto.randomUUID()
  const position = input.position ?? (await getNextListPosition(boardId, pool))
  const storedColorKey = input.colorKey ?? defaultListColorStorageValue
  const wipLimit = input.wipLimit ?? null

  await pool.execute(
    `INSERT INTO lists (
       id, board_id, title, position, color_key, wip_limit, is_archived, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, 0, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [listId, boardId, input.title.trim(), position, storedColorKey, wipLimit]
  )

  await recordActivityLog(
    {
      workspaceId: access.workspace.id,
      boardId,
      actorId: user.id,
      actionType: 'list.created',
      summary: `${user.fullName} creó la lista "${input.title.trim()}".`,
      metadata: { listId }
    },
    pool
  )

  const created = await getListRowOrThrow(listId, pool)
  const summary = mapListRowToSummary(created)

  emitBoardUpdate({
    boardId,
    entity: 'list',
    action: 'created',
    entityId: listId,
    actorId: user.id,
    timestamp: new Date().toISOString()
  })

  await notifyWatchedEntitiesBestEffort(
    {
      entities: [{ entityType: 'board', entityId: boardId }],
      actorId: user.id,
      entityType: 'list',
      entityId: listId,
      boardId,
      title: `Nueva lista "${summary.title}"`,
      body: `${user.fullName} creó una nueva lista en el tablero.`,
      linkPath: `/boards/${boardId}`
    },
    deps
  )

  return summary
}

export const updateList = async (
  listId: string,
  user: AuthUser,
  input: UpdateListInput,
  deps?: KanbanServiceDependencies
): Promise<ListSummaryItem> => {
  const pool = deps?.pool ?? getPool()
  const existing = await getListRowOrThrow(listId, pool)
  const access = await assertBoardWriteAccess(existing.board_id, user, undefined, pool)

  const setClauses: string[] = []
  const params: SqlParamValue[] = []

  if (input.title !== undefined) {
    setClauses.push('title = ?')
    params.push(input.title.trim())
  }

  if (input.wipLimit !== undefined) {
    setClauses.push('wip_limit = ?')
    params.push(input.wipLimit)
  }

  if (input.colorKey !== undefined) {
    if (input.colorKey !== null) {
      assertPremiumListColorAllowed(
        access.workspace.planTier,
        access.workspace.previousPlanTier,
        input.colorKey
      )
      setClauses.push('color_key = ?')
      params.push(input.colorKey)
    } else {
      setClauses.push('color_key = ?')
      params.push(defaultListColorStorageValue)
    }
  }

  if (setClauses.length === 0) {
    return mapListRowToSummary(existing)
  }

  setClauses.push('updated_at = UTC_TIMESTAMP(3)')
  params.push(listId)

  await pool.execute(`UPDATE lists SET ${setClauses.join(', ')} WHERE id = ?`, params)

  const updated = await getListRowOrThrow(listId, pool)

  emitBoardUpdate({
    boardId: existing.board_id,
    entity: 'list',
    action: 'updated',
    entityId: listId,
    actorId: user.id,
    timestamp: new Date().toISOString()
  })

  return mapListRowToSummary(updated)
}

export const reorderLists = async (
  boardId: string,
  user: AuthUser,
  input: ReorderListsInput,
  deps?: KanbanServiceDependencies
): Promise<ListSummaryItem[]> => {
  const pool = deps?.pool ?? getPool()
  await assertBoardWriteAccess(boardId, user, undefined, pool)

  const normalizedItems =
    input.items && input.items.length > 0
      ? input.items
      : (input.listIds ?? []).map((id, idx) => ({
          id,
          position: (idx + 1) * defaultPositionStep
        }))

  if (normalizedItems.length === 0) {
    throw new AppError({
      statusCode: 400,
      code: 'EMPTY_REORDER_PAYLOAD',
      message: 'Debes indicar al menos una lista para reordenar.'
    })
  }

  const uniqueIds = Array.from(new Set(normalizedItems.map(item => item.id)))
  if (uniqueIds.length !== normalizedItems.length) {
    throw new AppError({
      statusCode: 400,
      code: 'DUPLICATE_LIST_IDS',
      message: 'La lista de ordenación contiene identificadores duplicados.'
    })
  }

  const placeholders = buildInPlaceholders(uniqueIds.length)
  const [existingRows] = await pool.execute<ListRecordRow[]>(
    `SELECT id, board_id, title, position, color_key, wip_limit, is_archived, archived_at, created_at, updated_at
     FROM lists
     WHERE board_id = ? AND id IN (${placeholders})`,
    [boardId, ...uniqueIds]
  )

  if (existingRows.length !== uniqueIds.length) {
    throw new AppError({
      statusCode: 404,
      code: 'LIST_NOT_FOUND',
      message: 'Una o más listas no pertenecen a este tablero.'
    })
  }

  const caseSegments: string[] = []
  const updateParams: SqlParamValue[] = []
  for (const item of normalizedItems) {
    caseSegments.push('WHEN ? THEN ?')
    updateParams.push(item.id, item.position)
  }
  updateParams.push(boardId, ...uniqueIds)

  await pool.execute(
    `UPDATE lists
     SET position = CASE id ${caseSegments.join(' ')} END,
         updated_at = UTC_TIMESTAMP(3)
     WHERE board_id = ? AND id IN (${placeholders})`,
    updateParams
  )

  const [reorderedRows] = await pool.execute<ListRecordRow[]>(
    `SELECT id, board_id, title, position, color_key, wip_limit, is_archived, archived_at, created_at, updated_at
     FROM lists
     WHERE board_id = ? AND is_archived = 0
     ORDER BY position ASC
     LIMIT ${maxListsPerBoardQuery}`,
    [boardId]
  )

  emitBoardUpdate({
    boardId,
    entity: 'list',
    action: 'moved',
    entityId: boardId,
    actorId: user.id,
    timestamp: new Date().toISOString()
  })

  return reorderedRows.map(mapListRowToSummary)
}

export const copyList = async (
  listId: string,
  user: AuthUser,
  input: CopyListInput,
  deps?: KanbanServiceDependencies
): Promise<CopyListResult> => {
  const pool = deps?.pool ?? getPool()
  const sourceList = await getListRowOrThrow(listId, pool)
  const sourceAccess = await assertBoardWriteAccess(sourceList.board_id, user, undefined, pool)

  const targetBoardId = input.targetBoardId ?? sourceList.board_id
  const targetAccess =
    targetBoardId === sourceList.board_id
      ? sourceAccess
      : await assertBoardWriteAccess(targetBoardId, user, undefined, pool)

  let copyResult: CopyListResult
  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()

    const newListId = crypto.randomUUID()
    const newTitle = (input.title ?? `${sourceList.title} (copia)`).trim().slice(0, 180)
    const position = input.position ?? (await getNextListPosition(targetBoardId, connection))
    const canKeepColor =
      sourceList.color_key !== defaultListColorStorageValue &&
      evaluateFeatureAccess(targetAccess.workspace.planTier, 'listColors').allowed
    const copiedColorKey = canKeepColor ? sourceList.color_key : defaultListColorStorageValue

    await connection.execute(
      `INSERT INTO lists (
         id, board_id, title, position, color_key, wip_limit, is_archived, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, 0, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [newListId, targetBoardId, newTitle, position, copiedColorKey, sourceList.wip_limit]
    )

    const [sourceCards] = await connection.execute<CardRecordRow[]>(
      `SELECT id, board_id, list_id, title, description, position, card_type, link_url,
              is_separator, is_done, done_at, start_date, due_date, due_reminder_minutes,
              cover_type, cover_value, cover_size, location_name, location_lat, location_lng,
              is_archived, archived_at, version, created_by, created_at, updated_at
       FROM cards
       WHERE list_id = ? AND is_archived = 0
       ORDER BY position ASC
       LIMIT ${maxBatchCardsOperation}`,
      [listId]
    )

    if (sourceCards.length > 0) {
      const cardIdMap = new Map<string, string>()
      const cardRowPlaceholders: string[] = []
      const cardInsertParams: SqlParamValue[] = []

      for (const card of sourceCards) {
        const newCardId = crypto.randomUUID()
        cardIdMap.set(card.id, newCardId)
        cardRowPlaceholders.push(
          '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, 1, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))'
        )
        cardInsertParams.push(
          newCardId,
          targetBoardId,
          newListId,
          card.title,
          card.description,
          Number(card.position),
          card.card_type,
          card.link_url,
          card.is_separator,
          card.is_done,
          card.done_at ? new Date(card.done_at) : null,
          card.start_date ? new Date(card.start_date) : null,
          card.due_date ? new Date(card.due_date) : null,
          card.due_reminder_minutes,
          card.cover_type === 'attachment' ? 'none' : card.cover_type,
          card.cover_type === 'attachment' ? null : card.cover_value,
          card.cover_size,
          card.location_name,
          toNullableNumber(card.location_lat),
          toNullableNumber(card.location_lng),
          user.id
        )
      }

      await connection.execute(
        `INSERT INTO cards (
           id, board_id, list_id, title, description, position, card_type, link_url,
           is_separator, is_done, done_at, start_date, due_date, due_reminder_minutes,
           cover_type, cover_value, cover_size, location_name, location_lat, location_lng,
           is_archived, archived_at, version, created_by, created_at, updated_at
         ) VALUES ${cardRowPlaceholders.join(', ')}`,
        cardInsertParams
      )

      if (targetBoardId === sourceList.board_id) {
        const oldCardIds = sourceCards.map(c => c.id)
        const [labelLinks] = await connection.execute<CardLabelRelationRow[]>(
          `SELECT card_id, label_id
           FROM card_labels
           WHERE card_id IN (${buildInPlaceholders(oldCardIds.length)})
           LIMIT 5000`,
          oldCardIds
        )

        if (labelLinks.length > 0) {
          const linkPlaceholders: string[] = []
          const linkParams: SqlParamValue[] = []
          for (const link of labelLinks) {
            const mappedCardId = cardIdMap.get(link.card_id)
            if (mappedCardId) {
              linkPlaceholders.push('(?, ?)')
              linkParams.push(mappedCardId, link.label_id)
            }
          }
          if (linkPlaceholders.length > 0) {
            await connection.execute(
              `INSERT IGNORE INTO card_labels (card_id, label_id) VALUES ${linkPlaceholders.join(', ')}`,
              linkParams
            )
          }
        }
      }
    }

    await recordActivityLog(
      {
        workspaceId: targetAccess.workspace.id,
        boardId: targetBoardId,
        actorId: user.id,
        actionType: 'list.copied',
        summary: `${user.fullName} copió la lista "${sourceList.title}" como "${newTitle}".`,
        metadata: { sourceListId: listId, newListId, copiedCardsCount: sourceCards.length }
      },
      connection
    )

    const createdList = await getListRowOrThrow(newListId, connection)
    await connection.commit()

    copyResult = {
      list: mapListRowToSummary(createdList),
      copiedCardsCount: sourceCards.length
    }
  } catch (err) {
    await connection.rollback()
    throw err
  } finally {
    connection.release()
  }

  emitBoardUpdate({
    boardId: targetBoardId,
    entity: 'list',
    action: 'created',
    entityId: copyResult.list.id,
    actorId: user.id,
    timestamp: new Date().toISOString()
  })

  return copyResult
}

export const moveList = async (
  listId: string,
  user: AuthUser,
  input: MoveListInput,
  deps?: KanbanServiceDependencies
): Promise<ListSummaryItem> => {
  const pool = deps?.pool ?? getPool()
  const sourceList = await getListRowOrThrow(listId, pool)
  const sourceAccess = await assertBoardWriteAccess(sourceList.board_id, user, undefined, pool)

  const targetBoardId = input.targetBoardId ?? sourceList.board_id
  const isCrossBoard = targetBoardId !== sourceList.board_id
  const targetAccess = isCrossBoard
    ? await assertBoardWriteAccess(targetBoardId, user, undefined, pool)
    : sourceAccess

  let movedSummary: ListSummaryItem
  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()

    const position = input.position ?? (await getNextListPosition(targetBoardId, connection))

    await connection.execute(
      `UPDATE lists
       SET board_id = ?, position = ?, updated_at = UTC_TIMESTAMP(3)
       WHERE id = ?`,
      [targetBoardId, position, listId]
    )

    if (isCrossBoard) {
      await connection.execute(
        `UPDATE cards
         SET board_id = ?, updated_at = UTC_TIMESTAMP(3)
         WHERE list_id = ?`,
        [targetBoardId, listId]
      )

      await connection.execute(
        `DELETE cl FROM card_labels cl
         INNER JOIN cards c ON c.id = cl.card_id
         WHERE c.list_id = ?`,
        [listId]
      )

      await connection.execute(
        `DELETE cfv FROM custom_field_values cfv
         INNER JOIN cards c ON c.id = cfv.card_id
         WHERE c.list_id = ?`,
        [listId]
      )
    }

    await recordActivityLog(
      {
        workspaceId: targetAccess.workspace.id,
        boardId: targetBoardId,
        actorId: user.id,
        actionType: 'list.moved',
        summary: `${user.fullName} movió la lista "${sourceList.title}".`,
        metadata: {
          listId,
          sourceBoardId: sourceList.board_id,
          targetBoardId,
          position
        }
      },
      connection
    )

    const updated = await getListRowOrThrow(listId, connection)
    await connection.commit()
    movedSummary = mapListRowToSummary(updated)
  } catch (err) {
    await connection.rollback()
    throw err
  } finally {
    connection.release()
  }

  const eventTimestamp = new Date().toISOString()
  emitBoardUpdate({
    boardId: targetBoardId,
    entity: 'list',
    action: 'moved',
    entityId: listId,
    actorId: user.id,
    timestamp: eventTimestamp
  })
  if (isCrossBoard) {
    emitBoardUpdate({
      boardId: sourceList.board_id,
      entity: 'list',
      action: 'moved',
      entityId: listId,
      actorId: user.id,
      timestamp: eventTimestamp
    })
  }

  return movedSummary
}

export const sortListCards = async (
  listId: string,
  user: AuthUser,
  input: SortListCardsInput,
  deps?: KanbanServiceDependencies
): Promise<SortListCardsResult> => {
  const pool = deps?.pool ?? getPool()
  const list = await getListRowOrThrow(listId, pool)
  const access = await assertBoardWriteAccess(list.board_id, user, undefined, pool)

  let customFieldType: 'number' | 'date' | null = null
  if (input.sortBy === 'custom_field') {
    const cfAccess = evaluateFeatureAccess(access.workspace.planTier, 'customFields', {
      previousPlanTier: access.workspace.previousPlanTier
    })
    if (!cfAccess.allowed) {
      throw new AppError({
        statusCode: 403,
        code: 'PLAN_UPGRADE_REQUIRED',
        message: 'Ordenar por campos personalizados requiere el plan Standard o superior.',
        requiredPlan: cfAccess.requiredPlan
      })
    }

    if (!input.customFieldId) {
      throw new AppError({
        statusCode: 400,
        code: 'CUSTOM_FIELD_ID_REQUIRED',
        message: 'Debes indicar el campo personalizado para ordenar.'
      })
    }

    const [fieldRows] = await pool.execute<CustomFieldDefRecordRow[]>(
      `SELECT id, board_id, name, field_type, options_json, show_on_front, position, created_at
       FROM custom_field_definitions
       WHERE id = ? AND board_id = ?
       LIMIT 1`,
      [input.customFieldId, list.board_id]
    )
    const fieldRow = fieldRows[0]
    if (!fieldRow) {
      throw new AppError({
        statusCode: 404,
        code: 'CUSTOM_FIELD_NOT_FOUND',
        message: 'El campo personalizado indicado no pertenece a este tablero.'
      })
    }
    if (fieldRow.field_type !== 'number' && fieldRow.field_type !== 'date') {
      throw new AppError({
        statusCode: 400,
        code: 'INVALID_CUSTOM_FIELD_SORT',
        message: 'Solo se puede ordenar por campos personalizados de tipo número o fecha.'
      })
    }
    customFieldType = fieldRow.field_type
  }

  const queryParams: SqlParamValue[] = []
  let votesJoin = ''
  let votesSelect = '0 AS votes_count'
  let customFieldJoin = ''
  let customFieldSelect = 'NULL AS cf_number, NULL AS cf_date'

  if (input.sortBy === 'votes') {
    votesSelect = 'COALESCE(v.votes_count, 0) AS votes_count'
    votesJoin = `LEFT JOIN (
       SELECT cv.card_id, COUNT(*) AS votes_count
       FROM card_votes cv
       INNER JOIN cards cvc ON cvc.id = cv.card_id
       WHERE cvc.list_id = ? AND cvc.is_archived = 0
       GROUP BY cv.card_id
     ) v ON v.card_id = c.id`
    queryParams.push(listId)
  }

  if (input.sortBy === 'custom_field' && input.customFieldId) {
    customFieldJoin = 'LEFT JOIN custom_field_values cfv ON cfv.card_id = c.id AND cfv.field_id = ?'
    customFieldSelect = 'cfv.value_number AS cf_number, cfv.value_date AS cf_date'
    queryParams.push(input.customFieldId)
  }
  queryParams.push(listId)

  const [cardRows] = await pool.execute<ListCardSortRow[]>(
    `SELECT c.id,
            c.title,
            c.created_at,
            c.due_date,
            ${votesSelect},
            ${customFieldSelect}
     FROM cards c
     ${votesJoin}
     ${customFieldJoin}
     WHERE c.list_id = ? AND c.is_archived = 0
     LIMIT ${maxBatchCardsOperation}`,
    queryParams
  )

  if (cardRows.length === 0) {
    return { listId, orderedCardIds: [] }
  }

  const multiplier = input.direction === 'desc' ? -1 : 1

  const compareNullableNumbers = (a: number | null, b: number | null): number => {
    if (a === null && b === null) {
      return 0
    }
    if (a === null) {
      return 1
    }
    if (b === null) {
      return -1
    }
    return (a - b) * multiplier
  }

  const compareNullableDates = (a: Date | string | null, b: Date | string | null): number => {
    const timeA = a ? new Date(a).getTime() : null
    const timeB = b ? new Date(b).getTime() : null
    return compareNullableNumbers(timeA, timeB)
  }

  const sorted = [...cardRows].sort((a, b) => {
    if (input.sortBy === 'title') {
      return a.title.localeCompare(b.title, 'es', { sensitivity: 'base' }) * multiplier
    }
    if (input.sortBy === 'created_at') {
      return compareNullableDates(a.created_at, b.created_at)
    }
    if (input.sortBy === 'due_date') {
      return compareNullableDates(a.due_date, b.due_date)
    }
    if (input.sortBy === 'votes') {
      return (Number(a.votes_count) - Number(b.votes_count)) * multiplier
    }
    if (customFieldType === 'number') {
      return compareNullableNumbers(toNullableNumber(a.cf_number), toNullableNumber(b.cf_number))
    }
    return compareNullableDates(a.cf_date, b.cf_date)
  })

  const orderedCardIds = sorted.map(card => card.id)
  const caseSegments: string[] = []
  const updateParams: SqlParamValue[] = []

  orderedCardIds.forEach((cardId, idx) => {
    caseSegments.push('WHEN ? THEN ?')
    updateParams.push(cardId, (idx + 1) * defaultPositionStep)
  })

  updateParams.push(listId, ...orderedCardIds)

  await pool.execute(
    `UPDATE cards
     SET position = CASE id ${caseSegments.join(' ')} END,
         updated_at = UTC_TIMESTAMP(3)
     WHERE list_id = ? AND is_archived = 0 AND id IN (${buildInPlaceholders(orderedCardIds.length)})`,
    updateParams
  )

  return { listId, orderedCardIds }
}

export const moveAllCardsInList = async (
  listId: string,
  user: AuthUser,
  input: MoveAllCardsInput,
  deps?: KanbanServiceDependencies
): Promise<MoveAllCardsResult> => {
  const pool = deps?.pool ?? getPool()
  const sourceList = await getListRowOrThrow(listId, pool)
  const targetList = await getListRowOrThrow(input.targetListId, pool)

  if (targetList.is_archived === 1) {
    throw new AppError({
      statusCode: 409,
      code: 'TARGET_LIST_ARCHIVED',
      message: 'No puedes mover tarjetas a una lista archivada.'
    })
  }

  const sourceAccess = await assertBoardWriteAccess(sourceList.board_id, user, undefined, pool)
  const isCrossBoard = sourceList.board_id !== targetList.board_id
  const targetAccess = isCrossBoard
    ? await assertBoardWriteAccess(targetList.board_id, user, undefined, pool)
    : sourceAccess

  if (sourceList.id === targetList.id) {
    return {
      sourceListId: listId,
      targetListId: targetList.id,
      targetBoardId: targetList.board_id,
      movedCount: 0
    }
  }

  let moveAllResult: MoveAllCardsResult
  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()

    const [sourceCards] = await connection.execute<CardRecordRow[]>(
      `SELECT id
       FROM cards
       WHERE list_id = ? AND is_archived = 0
       ORDER BY position ASC
       LIMIT ${maxBatchCardsOperation}`,
      [listId]
    )

    if (sourceCards.length === 0) {
      await connection.commit()
      return {
        sourceListId: listId,
        targetListId: targetList.id,
        targetBoardId: targetList.board_id,
        movedCount: 0
      }
    }

    const [maxRows] = await connection.execute<MaxPositionRow[]>(
      'SELECT MAX(position) AS max_position FROM cards WHERE list_id = ? AND is_archived = 0',
      [targetList.id]
    )
    const basePosition = toNullableNumber(maxRows[0]?.max_position) ?? 0

    const cardIds = sourceCards.map(c => c.id)
    const caseSegments: string[] = []
    const updateParams: SqlParamValue[] = [targetList.board_id, targetList.id]

    cardIds.forEach((cardId, idx) => {
      caseSegments.push('WHEN ? THEN ?')
      updateParams.push(cardId, basePosition + (idx + 1) * defaultPositionStep)
    })
    updateParams.push(listId, ...cardIds)

    const placeholders = buildInPlaceholders(cardIds.length)
    await connection.execute(
      `UPDATE cards
       SET board_id = ?,
           list_id = ?,
           position = CASE id ${caseSegments.join(' ')} END,
           updated_at = UTC_TIMESTAMP(3)
       WHERE list_id = ? AND is_archived = 0 AND id IN (${placeholders})`,
      updateParams
    )

    if (isCrossBoard) {
      await connection.execute(
        `DELETE FROM card_labels WHERE card_id IN (${placeholders})`,
        cardIds
      )
      await connection.execute(
        `DELETE FROM custom_field_values WHERE card_id IN (${placeholders})`,
        cardIds
      )
    }

    await recordActivityLog(
      {
        workspaceId: targetAccess.workspace.id,
        boardId: targetList.board_id,
        actorId: user.id,
        actionType: 'list.cards_moved_all',
        summary: `${user.fullName} movió ${cardIds.length} tarjeta(s) hacia "${targetList.title}".`,
        metadata: { sourceListId: listId, targetListId: targetList.id, movedCount: cardIds.length }
      },
      connection
    )

    await connection.commit()
    moveAllResult = {
      sourceListId: listId,
      targetListId: targetList.id,
      targetBoardId: targetList.board_id,
      movedCount: cardIds.length
    }
  } catch (err) {
    await connection.rollback()
    throw err
  } finally {
    connection.release()
  }

  if (moveAllResult.movedCount > 0) {
    const eventTimestamp = new Date().toISOString()
    emitBoardUpdate({
      boardId: targetList.board_id,
      entity: 'card',
      action: 'moved',
      entityId: targetList.id,
      actorId: user.id,
      timestamp: eventTimestamp
    })
    if (isCrossBoard) {
      emitBoardUpdate({
        boardId: sourceList.board_id,
        entity: 'card',
        action: 'moved',
        entityId: listId,
        actorId: user.id,
        timestamp: eventTimestamp
      })
    }
  }

  return moveAllResult
}

export const archiveAllCardsInList = async (
  listId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<ArchiveAllCardsResult> => {
  const pool = deps?.pool ?? getPool()
  const list = await getListRowOrThrow(listId, pool)
  const access = await assertBoardWriteAccess(list.board_id, user, undefined, pool)

  const [result] = await pool.execute<ResultSetHeader>(
    `UPDATE cards
     SET is_archived = 1, archived_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3)
     WHERE list_id = ? AND is_archived = 0`,
    [listId]
  )

  const archivedCount = result.affectedRows ?? 0
  if (archivedCount > 0) {
    await recordActivityLog(
      {
        workspaceId: access.workspace.id,
        boardId: list.board_id,
        actorId: user.id,
        actionType: 'list.cards_archived_all',
        summary: `${user.fullName} archivó ${archivedCount} tarjeta(s) de la lista "${list.title}".`,
        metadata: { listId, archivedCount }
      },
      pool
    )

    emitBoardUpdate({
      boardId: list.board_id,
      entity: 'card',
      action: 'archived',
      entityId: listId,
      actorId: user.id,
      timestamp: new Date().toISOString()
    })
  }

  return { listId, archivedCount }
}

export const archiveList = async (
  listId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<ArchiveListResult> => {
  const pool = deps?.pool ?? getPool()
  const list = await getListRowOrThrow(listId, pool)
  const access = await assertBoardWriteAccess(list.board_id, user, undefined, pool)

  await pool.execute(
    `UPDATE lists
     SET is_archived = 1, archived_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3)
     WHERE id = ?`,
    [listId]
  )

  const undoPayload: UndoActionPayload = {
    type: 'archive_list',
    listId,
    boardId: list.board_id
  }

  const activityId = await recordActivityLog(
    {
      workspaceId: access.workspace.id,
      boardId: list.board_id,
      actorId: user.id,
      actionType: 'list.archived',
      summary: `${user.fullName} archivó la lista "${list.title}".`,
      metadata: { listId },
      undoPayload
    },
    pool
  )

  const updated = await getListRowOrThrow(listId, pool)

  emitBoardUpdate({
    boardId: list.board_id,
    entity: 'list',
    action: 'archived',
    entityId: listId,
    actorId: user.id,
    timestamp: new Date().toISOString()
  })

  return { list: mapListRowToSummary(updated), activityId }
}

export const restoreList = async (
  listId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<ListSummaryItem> => {
  const pool = deps?.pool ?? getPool()
  const list = await getListRowOrThrow(listId, pool)
  const access = await assertBoardWriteAccess(list.board_id, user, undefined, pool)

  await pool.execute(
    `UPDATE lists
     SET is_archived = 0, archived_at = NULL, updated_at = UTC_TIMESTAMP(3)
     WHERE id = ?`,
    [listId]
  )

  await recordActivityLog(
    {
      workspaceId: access.workspace.id,
      boardId: list.board_id,
      actorId: user.id,
      actionType: 'list.restored',
      summary: `${user.fullName} envió la lista "${list.title}" al tablero.`,
      metadata: { listId }
    },
    pool
  )

  const restored = await getListRowOrThrow(listId, pool)

  emitBoardUpdate({
    boardId: list.board_id,
    entity: 'list',
    action: 'restored',
    entityId: listId,
    actorId: user.id,
    timestamp: new Date().toISOString()
  })

  return mapListRowToSummary(restored)
}

export const deleteListPermanently = async (
  listId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<{ listId: string; deleted: true }> => {
  const pool = deps?.pool ?? getPool()
  const config = deps?.config ?? loadAppConfig()
  const list = await getListRowOrThrow(listId, pool)
  const access = await assertBoardWriteAccess(list.board_id, user, undefined, pool)

  if (list.is_archived !== 1 && !access.canManageBoard) {
    throw new AppError({
      statusCode: 403,
      code: 'ARCHIVE_REQUIRED_FOR_DELETE',
      message:
        'Debes archivar la lista o ser administrador del tablero para eliminarla permanentemente.'
    })
  }

  const connection = await pool.getConnection()
  let attachmentPaths: string[] = []
  try {
    await connection.beginTransaction()

    const [attachmentRows] = await connection.execute<CardAttachmentPathRow[]>(
      `SELECT a.storage_path
       FROM attachments a
       INNER JOIN cards c ON c.id = a.card_id
       WHERE c.list_id = ?
       LIMIT ${maxBatchCardsOperation}`,
      [listId]
    )
    attachmentPaths = attachmentRows.map(row => row.storage_path)

    await connection.execute('DELETE FROM lists WHERE id = ?', [listId])

    await recordActivityLog(
      {
        workspaceId: access.workspace.id,
        boardId: list.board_id,
        actorId: user.id,
        actionType: 'list.deleted',
        summary: `${user.fullName} eliminó permanentemente la lista "${list.title}".`,
        metadata: { listId }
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
    boardId: list.board_id,
    entity: 'list',
    action: 'deleted',
    entityId: listId,
    actorId: user.id,
    timestamp: new Date().toISOString()
  })

  return { listId, deleted: true }
}

export const watchList = async (
  listId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<{ listId: string; isWatching: true }> => {
  const pool = deps?.pool ?? getPool()
  const list = await getListRowOrThrow(listId, pool)
  await assertBoardAccess(list.board_id, user, undefined, pool)

  await pool.execute(
    `INSERT IGNORE INTO watchers (id, user_id, entity_type, entity_id, created_at)
     VALUES (?, ?, 'list', ?, UTC_TIMESTAMP(3))`,
    [crypto.randomUUID(), user.id, listId]
  )

  return { listId, isWatching: true }
}

export const unwatchList = async (
  listId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<{ listId: string; isWatching: false }> => {
  const pool = deps?.pool ?? getPool()
  const list = await getListRowOrThrow(listId, pool)
  await assertBoardAccess(list.board_id, user, undefined, pool)

  await pool.execute(
    `DELETE FROM watchers
     WHERE user_id = ? AND entity_type = 'list' AND entity_id = ?`,
    [user.id, listId]
  )

  return { listId, isWatching: false }
}

export const listBoardLabels = async (
  boardId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<BoardLabelItem[]> => {
  const pool = deps?.pool ?? getPool()
  await assertBoardAccess(boardId, user, undefined, pool)

  const [rows] = await pool.execute<LabelRecordRow[]>(
    `SELECT id, board_id, name, color_key, created_at
     FROM labels
     WHERE board_id = ?
     ORDER BY created_at ASC
     LIMIT ${maxLabelsPerBoardQuery}`,
    [boardId]
  )

  return rows.map(mapLabelRow)
}

export const createBoardLabel = async (
  boardId: string,
  user: AuthUser,
  input: CreateLabelInput,
  deps?: KanbanServiceDependencies
): Promise<BoardLabelItem> => {
  const pool = deps?.pool ?? getPool()
  await assertBoardWriteAccess(boardId, user, undefined, pool)

  const labelId = crypto.randomUUID()
  const name = (input.name ?? '').trim().slice(0, 80)

  await pool.execute(
    `INSERT INTO labels (id, board_id, name, color_key, created_at)
     VALUES (?, ?, ?, ?, UTC_TIMESTAMP(3))`,
    [labelId, boardId, name, input.colorKey.trim()]
  )

  const created = await getLabelRowOrThrow(labelId, pool)
  return mapLabelRow(created)
}

export const updateBoardLabel = async (
  labelId: string,
  user: AuthUser,
  input: UpdateLabelInput,
  deps?: KanbanServiceDependencies
): Promise<BoardLabelItem> => {
  const pool = deps?.pool ?? getPool()
  const existing = await getLabelRowOrThrow(labelId, pool)
  await assertBoardWriteAccess(existing.board_id, user, undefined, pool)

  const setClauses: string[] = []
  const params: SqlParamValue[] = []

  if (input.name !== undefined) {
    setClauses.push('name = ?')
    params.push(input.name.trim().slice(0, 80))
  }
  if (input.colorKey !== undefined) {
    setClauses.push('color_key = ?')
    params.push(input.colorKey.trim())
  }

  if (setClauses.length === 0) {
    return mapLabelRow(existing)
  }

  params.push(labelId)
  await pool.execute(`UPDATE labels SET ${setClauses.join(', ')} WHERE id = ?`, params)

  const updated = await getLabelRowOrThrow(labelId, pool)
  return mapLabelRow(updated)
}

export const deleteBoardLabel = async (
  labelId: string,
  user: AuthUser,
  deps?: KanbanServiceDependencies
): Promise<{ labelId: string; deleted: true }> => {
  const pool = deps?.pool ?? getPool()
  const existing = await getLabelRowOrThrow(labelId, pool)
  await assertBoardWriteAccess(existing.board_id, user, undefined, pool)

  await pool.execute('DELETE FROM labels WHERE id = ?', [labelId])
  return { labelId, deleted: true }
}
