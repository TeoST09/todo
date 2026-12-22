import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import type { ResultSetHeader } from 'mysql2/promise'
import { loadAppConfig } from '@/config/env'
import { getPool } from '@/db/pool'
import { toIsoDateString } from '@/services/authService'
import { evaluateFeatureAccess, evaluateQuotaAccess } from '@/services/planService'
import type { AuthUser } from '@/types/auth'
import type {
  ActivityLogRow,
  AddBoardMemberInput,
  ApiBoardBackgroundType,
  ArchivedCardRow,
  BoardActivityItem,
  BoardActivityQuery,
  BoardActivityResponse,
  BoardArchivedQuery,
  BoardArchivedResponse,
  BoardBackgroundUploadResult,
  BoardCardRow,
  BoardChecklistItemRow,
  BoardChecklistRow,
  BoardDetailResponse,
  BoardFlagRow,
  BoardLabelItem,
  BoardLabelRow,
  BoardListRow,
  BoardMemberItem,
  BoardMemberRow,
  BoardServiceDependencies,
  BoardTargetUserRow,
  BoardWorkspaceMemberRoleRow,
  CardLabelLinkRow,
  ClosedBoardItem,
  ClosedBoardRow,
  ClosedBoardsQuery,
  CopyBoardInput,
  CopyBoardResult,
  CreateBoardInput,
  CustomFieldDefinitionRow,
  CustomFieldValueRow,
  DbBoardBackgroundType,
  PublicBoardCardItem,
  PublicBoardHeaderRow,
  PublicBoardListItem,
  PublicBoardResponse,
  RevokeShareLinkInput,
  RevokeShareLinkResult,
  SampleBoardEnsureResult,
  SampleBoardIdRow,
  SampleWorkspaceRow,
  UpdateBoardInput,
  UpdateBoardMemberRoleInput
} from '@/types/board'
import type { BoardRole, BoardVisibility, ListColorKey } from '@/types/db'
import type { QueryExecutor, SqlParamValue, WorkspaceCountResultRow } from '@/types/workspace'
import {
  assertBoardAccess,
  assertBoardWriteAccess,
  assertWorkspaceAccess
} from '@/utils/accessControl'
import { recordActivityLog } from '@/utils/activityLogger'
import { AppError } from '@/utils/appError'
import {
  createPersonalWorkspaceRecord,
  createSampleBoardRecords,
  personalWorkspaceName,
  sampleBoardTitle
} from '@/utils/sampleBoardSeed'
import { generateOpaqueToken } from '@/utils/security'

export const maxBoardBackgroundSizeBytes = 8 * 1024 * 1024
export const allowedBackgroundMimeTypes: string[] = ['image/jpeg', 'image/png', 'image/webp']
const backgroundUrlPrefix = '/api/uploads/backgrounds/'
const defaultBoardGradient = 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 52%, #0284c7 100%)'
const safeBackgroundFileRegex =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/i

const extensionByMimeType: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp'
}

const mimeTypeByExtension: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp'
}

const defaultStarterLists: Array<{ title: string; colorKey: ListColorKey; position: number }> = [
  { title: 'Por hacer', colorKey: 'slate', position: 1000 },
  { title: 'En progreso', colorKey: 'blue', position: 2000 },
  { title: 'Completado', colorKey: 'emerald', position: 3000 }
]

export const normalizeBackgroundType = (
  rawType?: ApiBoardBackgroundType
): DbBoardBackgroundType => {
  if (!rawType) {
    return 'gradient'
  }
  if (rawType === 'color') {
    return 'solid'
  }
  if (rawType === 'gallery') {
    return 'pattern'
  }
  return rawType
}

const detectImageMimeByMagicBytes = (buffer: Buffer): string | null => {
  if (buffer.length < 12) {
    return null
  }

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg'
  }

  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png'
  }

  const riffHeader = buffer.subarray(0, 4).toString('ascii')
  const webpHeader = buffer.subarray(8, 12).toString('ascii')
  if (riffHeader === 'RIFF' && webpHeader === 'WEBP') {
    return 'image/webp'
  }

  return null
}

export const resolveSafeBackgroundFile = (
  filename: string,
  uploadDir: string
): { filePath: string; contentType: string } | null => {
  const match = safeBackgroundFileRegex.exec(filename)
  if (!match) {
    return null
  }

  const extension = match[1].toLowerCase()
  const contentType = mimeTypeByExtension[extension]
  if (!contentType) {
    return null
  }

  const backgroundsRoot = path.resolve(uploadDir, 'backgrounds')
  const resolvedPath = path.resolve(backgroundsRoot, filename)
  if (!resolvedPath.startsWith(`${backgroundsRoot}${path.sep}`)) {
    return null
  }

  return {
    filePath: resolvedPath,
    contentType
  }
}

const deleteLocalBackgroundBestEffort = async (
  backgroundValue: string | null,
  uploadDir: string
): Promise<void> => {
  if (!backgroundValue || !backgroundValue.startsWith(backgroundUrlPrefix)) {
    return
  }

  const filename = backgroundValue.slice(backgroundUrlPrefix.length)
  const resolved = resolveSafeBackgroundFile(filename, uploadDir)
  if (!resolved) {
    return
  }

  await fs.unlink(resolved.filePath).catch(() => undefined)
}

const mapBoardMemberRow = (row: BoardMemberRow): BoardMemberItem => ({
  userId: row.user_id,
  username: row.username,
  fullName: row.full_name,
  avatarUrl: row.avatar_url,
  role: row.role,
  joinedAt: toIsoDateString(row.joined_at)
})

const mapBoardLabelRow = (row: BoardLabelRow): BoardLabelItem => ({
  id: row.id,
  boardId: row.board_id,
  name: row.name,
  colorKey: row.color_key,
  createdAt: toIsoDateString(row.created_at)
})

const parseMetadataJson = (raw: unknown): Record<string, unknown> | null => {
  if (!raw) {
    return null
  }
  if (typeof raw === 'string') {
    try {
      const parsed: unknown = JSON.parse(raw)
      return typeof parsed === 'object' && parsed !== null
        ? (parsed as Record<string, unknown>)
        : null
    } catch {
      return null
    }
  }
  if (typeof raw === 'object') {
    return raw as Record<string, unknown>
  }
  return null
}

const assertWorkspaceOpenBoardsQuota = async (
  workspaceId: string,
  planTier: 'free' | 'standard' | 'premium' | 'enterprise',
  executor: QueryExecutor
): Promise<void> => {
  const [countRows] = await executor.execute<WorkspaceCountResultRow[]>(
    'SELECT COUNT(*) AS total FROM boards WHERE workspace_id = ? AND is_closed = 0',
    [workspaceId]
  )
  const openBoardsCount = Number(countRows[0]?.total ?? 0)
  const quota = evaluateQuotaAccess(planTier, 'boards', openBoardsCount, 1)

  if (!quota.allowed) {
    throw new AppError({
      statusCode: 403,
      code: 'PLAN_UPGRADE_REQUIRED',
      message: quota.reason,
      requiredPlan: quota.requiredPlan ?? 'standard'
    })
  }
}

const assertCollectionAssignable = async (
  workspaceId: string,
  collectionId: string,
  planTier: 'free' | 'standard' | 'premium' | 'enterprise',
  previousPlanTier: 'free' | 'standard' | 'premium' | 'enterprise' | null,
  executor: QueryExecutor
): Promise<void> => {
  const featureAccess = evaluateFeatureAccess(planTier, 'boardCollections', {
    previousPlanTier
  })

  if (!featureAccess.allowed) {
    throw new AppError({
      statusCode: 403,
      code: 'PLAN_UPGRADE_REQUIRED',
      message: featureAccess.reason,
      requiredPlan: featureAccess.requiredPlan
    })
  }

  const [rows] = await executor.execute<WorkspaceCountResultRow[]>(
    'SELECT COUNT(*) AS total FROM board_collections WHERE id = ? AND workspace_id = ?',
    [collectionId, workspaceId]
  )

  if (Number(rows[0]?.total ?? 0) === 0) {
    throw new AppError({
      statusCode: 404,
      code: 'COLLECTION_NOT_FOUND',
      message: 'La colección especificada no existe en este espacio de trabajo.'
    })
  }
}

const countBoardAdmins = async (boardId: string, executor: QueryExecutor): Promise<number> => {
  const [rows] = await executor.execute<WorkspaceCountResultRow[]>(
    `SELECT COUNT(*) AS total
     FROM board_members
     WHERE board_id = ? AND role = 'admin'`,
    [boardId]
  )
  return Number(rows[0]?.total ?? 0)
}

export const listClosedBoards = async (
  user: AuthUser,
  query?: ClosedBoardsQuery,
  deps?: BoardServiceDependencies
): Promise<ClosedBoardItem[]> => {
  const pool = deps?.pool ?? getPool()
  const limit = Math.min(Math.max(1, Math.trunc(query?.limit ?? 50)), 100)
  const offset = Math.min(Math.max(0, Math.trunc(query?.offset ?? 0)), 10000)

  let rows: ClosedBoardRow[] = []

  if (query?.workspaceId) {
    const workspaceAccess = await assertWorkspaceAccess(query.workspaceId, user, undefined, pool)

    if (workspaceAccess.canManageWorkspace) {
      const [resultRows] = await pool.execute<ClosedBoardRow[]>(
        `SELECT
           b.id,
           b.workspace_id,
           w.name AS workspace_name,
           b.title,
           b.description,
           b.visibility,
           b.background_type,
           b.background_value,
           b.closed_at,
           b.updated_at
         FROM boards b
         INNER JOIN workspaces w ON w.id = b.workspace_id
         WHERE b.workspace_id = ? AND b.is_closed = 1
         ORDER BY b.closed_at DESC, b.updated_at DESC
         LIMIT ${limit} OFFSET ${offset}`,
        [query.workspaceId]
      )
      rows = resultRows
    } else {
      const [resultRows] = await pool.execute<ClosedBoardRow[]>(
        `SELECT
           b.id,
           b.workspace_id,
           w.name AS workspace_name,
           b.title,
           b.description,
           b.visibility,
           b.background_type,
           b.background_value,
           b.closed_at,
           b.updated_at
         FROM boards b
         INNER JOIN workspaces w ON w.id = b.workspace_id
         INNER JOIN board_members bm ON bm.board_id = b.id AND bm.user_id = ?
         WHERE b.workspace_id = ? AND b.is_closed = 1
         ORDER BY b.closed_at DESC, b.updated_at DESC
         LIMIT ${limit} OFFSET ${offset}`,
        [user.id, query.workspaceId]
      )
      rows = resultRows
    }
  } else if (user.role === 'admin') {
    const [resultRows] = await pool.execute<ClosedBoardRow[]>(
      `SELECT
         b.id,
         b.workspace_id,
         w.name AS workspace_name,
         b.title,
         b.description,
         b.visibility,
         b.background_type,
         b.background_value,
         b.closed_at,
         b.updated_at
       FROM boards b
       INNER JOIN workspaces w ON w.id = b.workspace_id
       WHERE b.is_closed = 1
       ORDER BY b.closed_at DESC, b.updated_at DESC
       LIMIT ${limit} OFFSET ${offset}`
    )
    rows = resultRows
  } else {
    // Unión acotada por user_id para aprovechar idx_board_members_user e idx_workspace_members_user
    const [resultRows] = await pool.execute<ClosedBoardRow[]>(
      `SELECT
         closed_boards.id,
         closed_boards.workspace_id,
         closed_boards.workspace_name,
         closed_boards.title,
         closed_boards.description,
         closed_boards.visibility,
         closed_boards.background_type,
         closed_boards.background_value,
         closed_boards.closed_at,
         closed_boards.updated_at
       FROM (
         SELECT
           b.id,
           b.workspace_id,
           w.name AS workspace_name,
           b.title,
           b.description,
           b.visibility,
           b.background_type,
           b.background_value,
           b.closed_at,
           b.updated_at
         FROM board_members bm
         INNER JOIN boards b ON b.id = bm.board_id AND b.is_closed = 1
         INNER JOIN workspaces w ON w.id = b.workspace_id
         WHERE bm.user_id = ?
         UNION
         SELECT
           b.id,
           b.workspace_id,
           w.name AS workspace_name,
           b.title,
           b.description,
           b.visibility,
           b.background_type,
           b.background_value,
           b.closed_at,
           b.updated_at
         FROM workspace_members wm
         INNER JOIN boards b ON b.workspace_id = wm.workspace_id AND b.is_closed = 1
         INNER JOIN workspaces w ON w.id = b.workspace_id
         WHERE wm.user_id = ? AND wm.role IN ('owner', 'admin')
       ) AS closed_boards
       ORDER BY closed_boards.closed_at DESC, closed_boards.updated_at DESC
       LIMIT ${limit} OFFSET ${offset}`,
      [user.id, user.id]
    )
    rows = resultRows
  }

  return rows.map(row => ({
    id: row.id,
    workspaceId: row.workspace_id,
    workspaceName: row.workspace_name,
    title: row.title,
    description: row.description,
    visibility: row.visibility,
    backgroundType: row.background_type,
    backgroundValue: row.background_value,
    closedAt: row.closed_at ? toIsoDateString(row.closed_at) : null,
    updatedAt: toIsoDateString(row.updated_at)
  }))
}

export const getBoardDetail = async (
  boardId: string,
  user: AuthUser,
  deps?: BoardServiceDependencies
): Promise<BoardDetailResponse> => {
  const pool = deps?.pool ?? getPool()
  const access = await assertBoardAccess(boardId, user, undefined, pool)

  const [memberRows] = await pool.execute<BoardMemberRow[]>(
    `SELECT
       bm.user_id,
       u.username,
       u.full_name,
       u.avatar_url,
       bm.role,
       bm.joined_at
     FROM board_members bm
     INNER JOIN users u ON u.id = bm.user_id
     WHERE bm.board_id = ?
     ORDER BY FIELD(bm.role, 'admin', 'member', 'observer'), u.full_name ASC`,
    [boardId]
  )

  const [labelRows] = await pool.execute<BoardLabelRow[]>(
    `SELECT id, board_id, name, color_key, created_at
     FROM labels
     WHERE board_id = ?
     ORDER BY created_at ASC`,
    [boardId]
  )

  const [starRows] = await pool.execute<BoardFlagRow[]>(
    'SELECT 1 AS exists_flag FROM board_stars WHERE user_id = ? AND board_id = ? LIMIT 1',
    [user.id, boardId]
  )

  const [watchRows] = await pool.execute<BoardFlagRow[]>(
    `SELECT 1 AS exists_flag
     FROM watchers
     WHERE user_id = ? AND entity_type = 'board' AND entity_id = ?
     LIMIT 1`,
    [user.id, boardId]
  )

  const [muteRows] = await pool.execute<BoardFlagRow[]>(
    `SELECT 1 AS exists_flag
     FROM muted_entities
     WHERE user_id = ? AND entity_type = 'board' AND entity_id = ?
     LIMIT 1`,
    [user.id, boardId]
  )

  const members = memberRows.map(mapBoardMemberRow)
  const admins = members.filter(member => member.role === 'admin')

  return {
    ...access.board,
    publicShareToken: access.canManageBoard ? access.board.publicShareToken : null,
    workspaceName: access.workspace.name,
    effectiveRole: access.effectiveRole,
    readOnly: access.readOnly,
    canWrite: access.canWrite,
    canManageBoard: access.canManageBoard,
    isStarred: starRows.length > 0,
    isWatching: watchRows.length > 0,
    isMuted: muteRows.length > 0,
    members,
    admins,
    labels: labelRows.map(mapBoardLabelRow)
  }
}

export const getPublicBoardByShareToken = async (
  shareToken: string,
  deps?: BoardServiceDependencies
): Promise<PublicBoardResponse> => {
  const pool = deps?.pool ?? getPool()

  const [rows] = await pool.execute<PublicBoardHeaderRow[]>(
    `SELECT
       b.id,
       b.workspace_id,
       w.name AS workspace_name,
       b.title,
       b.description,
       b.visibility,
       b.background_type,
       b.background_value,
       b.show_card_covers,
       b.updated_at
     FROM boards b
     INNER JOIN workspaces w ON w.id = b.workspace_id
     WHERE b.public_share_token = ?
       AND b.visibility = 'public'
       AND b.is_closed = 0
     LIMIT 1`,
    [shareToken]
  )

  const boardRow = rows[0]
  if (!boardRow) {
    throw new AppError({
      statusCode: 404,
      code: 'BOARD_NOT_FOUND',
      message: 'El tablero público solicitado no está disponible.'
    })
  }

  const [labelRows] = await pool.execute<BoardLabelRow[]>(
    'SELECT id, board_id, name, color_key, created_at FROM labels WHERE board_id = ? ORDER BY created_at ASC',
    [boardRow.id]
  )

  const [listRows] = await pool.execute<BoardListRow[]>(
    `SELECT id, board_id, title, position, color_key, wip_limit, archived_at
     FROM lists
     WHERE board_id = ? AND is_archived = 0
     ORDER BY position ASC`,
    [boardRow.id]
  )

  const [cardRows] = await pool.execute<BoardCardRow[]>(
    `SELECT
       id, board_id, list_id, title, description, position, card_type, link_url,
       is_separator, is_done, start_date, due_date, due_reminder_minutes,
       cover_type, cover_value, cover_size, location_name, location_lat, location_lng, archived_at
     FROM cards
     WHERE board_id = ? AND is_archived = 0
     ORDER BY position ASC`,
    [boardRow.id]
  )

  const labelIdsByCard = new Map<string, string[]>()
  if (cardRows.length > 0) {
    const cardIds = cardRows.map(card => card.id)
    const placeholders = cardIds.map(() => '?').join(', ')
    const [cardLabelRows] = await pool.execute<CardLabelLinkRow[]>(
      `SELECT card_id, label_id FROM card_labels WHERE card_id IN (${placeholders})`,
      cardIds
    )
    for (const link of cardLabelRows) {
      const existing = labelIdsByCard.get(link.card_id) ?? []
      existing.push(link.label_id)
      labelIdsByCard.set(link.card_id, existing)
    }
  }

  const cardsByList = new Map<string, PublicBoardCardItem[]>()
  for (const card of cardRows) {
    const bucket = cardsByList.get(card.list_id) ?? []
    bucket.push({
      id: card.id,
      listId: card.list_id,
      title: card.title,
      description: card.description,
      position: Number(card.position),
      isDone: card.is_done === 1,
      dueDate: card.due_date ? toIsoDateString(card.due_date) : null,
      coverType: card.cover_type,
      coverValue: card.cover_value,
      labelIds: labelIdsByCard.get(card.id) ?? []
    })
    cardsByList.set(card.list_id, bucket)
  }

  const lists: PublicBoardListItem[] = listRows.map(list => ({
    id: list.id,
    title: list.title,
    position: Number(list.position),
    colorKey: list.color_key,
    cards: cardsByList.get(list.id) ?? []
  }))

  return {
    id: boardRow.id,
    workspaceId: boardRow.workspace_id,
    workspaceName: boardRow.workspace_name,
    title: boardRow.title,
    description: boardRow.description,
    visibility: 'public',
    backgroundType: boardRow.background_type,
    backgroundValue: boardRow.background_value,
    showCardCovers: boardRow.show_card_covers === 1,
    effectiveRole: 'observer',
    readOnly: true,
    canWrite: false,
    canManageBoard: false,
    labels: labelRows.map(mapBoardLabelRow),
    lists,
    updatedAt: toIsoDateString(boardRow.updated_at)
  }
}

export const createBoard = async (
  user: AuthUser,
  input: CreateBoardInput,
  deps?: BoardServiceDependencies
): Promise<BoardDetailResponse> => {
  const pool = deps?.pool ?? getPool()
  const wsAccess = await assertWorkspaceAccess(input.workspaceId, user, undefined, pool)

  if (!wsAccess.canCreateBoards) {
    throw new AppError({
      statusCode: 403,
      code: 'BOARD_CREATION_RESTRICTED',
      message: 'No tienes permisos para crear tableros en este espacio de trabajo.'
    })
  }

  await assertWorkspaceOpenBoardsQuota(input.workspaceId, wsAccess.workspace.planTier, pool)

  if (input.collectionId) {
    await assertCollectionAssignable(
      input.workspaceId,
      input.collectionId,
      wsAccess.workspace.planTier,
      wsAccess.workspace.previousPlanTier,
      pool
    )
  }

  const boardId = crypto.randomUUID()
  const visibility: BoardVisibility = input.visibility ?? 'workspace'
  const publicShareToken = visibility === 'public' ? generateOpaqueToken(24) : null
  const backgroundType = normalizeBackgroundType(input.backgroundType)
  const backgroundValue = input.backgroundValue?.trim() || defaultBoardGradient
  const cleanTitle = input.title.trim()

  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()

    await connection.execute(
      `INSERT INTO boards (
         id,
         workspace_id,
         collection_id,
         title,
         description,
         visibility,
         public_share_token,
         background_type,
         background_value,
         created_by,
         created_at,
         updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [
        boardId,
        input.workspaceId,
        input.collectionId ?? null,
        cleanTitle,
        input.description ?? null,
        visibility,
        publicShareToken,
        backgroundType,
        backgroundValue,
        user.id
      ]
    )

    await connection.execute(
      `INSERT INTO board_members (board_id, user_id, role, joined_at)
       VALUES (?, ?, 'admin', UTC_TIMESTAMP(3))`,
      [boardId, user.id]
    )

    if (input.createDefaultLists) {
      const listPlaceholders = defaultStarterLists
        .map(() => '(?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))')
        .join(', ')
      const listValues: SqlParamValue[] = []
      for (const starter of defaultStarterLists) {
        listValues.push(
          crypto.randomUUID(),
          boardId,
          starter.title,
          starter.position,
          starter.colorKey
        )
      }

      await connection.execute(
        `INSERT INTO lists (id, board_id, title, position, color_key, created_at, updated_at)
         VALUES ${listPlaceholders}`,
        listValues
      )
    }

    await recordActivityLog(
      {
        workspaceId: input.workspaceId,
        boardId,
        actorId: user.id,
        actionType: 'board.created',
        summary: `${user.fullName} creó el tablero "${cleanTitle}".`,
        metadata: {
          visibility,
          createDefaultLists: Boolean(input.createDefaultLists)
        }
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

  return getBoardDetail(boardId, user, deps)
}

export const ensureSampleBoardForUser = async (
  user: AuthUser,
  deps?: BoardServiceDependencies
): Promise<SampleBoardEnsureResult> => {
  const pool = deps?.pool ?? getPool()

  const [existingRows] = await pool.execute<SampleBoardIdRow[]>(
    `SELECT b.id
     FROM boards b
     INNER JOIN workspaces w ON w.id = b.workspace_id
     LEFT JOIN board_members bm ON bm.board_id = b.id AND bm.user_id = ?
     LEFT JOIN workspace_members wm ON wm.workspace_id = w.id AND wm.user_id = ?
     WHERE b.is_closed = 0
       AND b.is_template = 0
       AND b.title = ?
       AND (
         bm.user_id IS NOT NULL
         OR w.owner_id = ?
         OR wm.role IN ('owner', 'admin')
         OR (b.visibility = 'workspace' AND wm.user_id IS NOT NULL)
       )
     ORDER BY CASE WHEN bm.user_id IS NOT NULL THEN 0 ELSE 1 END, b.created_at ASC
     LIMIT 1`,
    [user.id, user.id, sampleBoardTitle, user.id]
  )

  if (existingRows[0]?.id) {
    const existingBoard = await getBoardDetail(existingRows[0].id, user, deps)
    return {
      board: existingBoard,
      created: false
    }
  }

  const connection = await pool.getConnection()
  let targetWorkspaceId: string
  let targetBoardId: string

  try {
    await connection.beginTransaction()

    const [workspaceRows] = await connection.execute<SampleWorkspaceRow[]>(
      `SELECT w.id, w.plan_tier
       FROM workspaces w
       LEFT JOIN workspace_members wm ON wm.workspace_id = w.id AND wm.user_id = ?
       WHERE w.owner_id = ? OR wm.role = 'owner'
       ORDER BY CASE WHEN w.name = ? THEN 0 ELSE 1 END, w.created_at ASC
       LIMIT 1`,
      [user.id, user.id, personalWorkspaceName]
    )

    if (workspaceRows[0]) {
      targetWorkspaceId = workspaceRows[0].id
      await assertWorkspaceOpenBoardsQuota(
        targetWorkspaceId,
        workspaceRows[0].plan_tier,
        connection
      )
    } else {
      targetWorkspaceId = await createPersonalWorkspaceRecord(connection, user.id, user.fullName)
    }

    targetBoardId = await createSampleBoardRecords(connection, targetWorkspaceId, user.id)

    await recordActivityLog(
      {
        workspaceId: targetWorkspaceId,
        boardId: targetBoardId,
        actorId: user.id,
        actionType: 'board.created',
        summary: `${user.fullName} creó el tablero de ejemplo "${sampleBoardTitle}".`,
        metadata: {
          sampleBoard: true
        }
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

  const createdBoard = await getBoardDetail(targetBoardId, user, deps)
  return {
    board: createdBoard,
    created: true
  }
}

export const updateBoard = async (
  boardId: string,
  user: AuthUser,
  input: UpdateBoardInput,
  deps?: BoardServiceDependencies
): Promise<BoardDetailResponse> => {
  const pool = deps?.pool ?? getPool()

  const requiresAdmin =
    input.visibility !== undefined ||
    input.workspaceId !== undefined ||
    input.allowCommentsScope !== undefined ||
    input.allowMembersScope !== undefined ||
    input.allowInvitationsScope !== undefined ||
    input.votingEnabled !== undefined

  const access = await assertBoardWriteAccess(boardId, user, { requireAdmin: requiresAdmin }, pool)
  let effectiveWorkspaceId = access.board.workspaceId
  let effectivePlanTier = access.workspace.planTier
  let effectivePreviousPlanTier = access.workspace.previousPlanTier

  const fields: string[] = []
  const values: SqlParamValue[] = []

  if (input.workspaceId !== undefined && input.workspaceId !== access.board.workspaceId) {
    const targetWs = await assertWorkspaceAccess(input.workspaceId, user, undefined, pool)
    if (!targetWs.canCreateBoards) {
      throw new AppError({
        statusCode: 403,
        code: 'BOARD_CREATION_RESTRICTED',
        message: 'No tienes permisos para mover tableros al espacio de trabajo destino.'
      })
    }
    if (!access.board.isClosed) {
      await assertWorkspaceOpenBoardsQuota(input.workspaceId, targetWs.workspace.planTier, pool)
    }

    effectiveWorkspaceId = input.workspaceId
    effectivePlanTier = targetWs.workspace.planTier
    effectivePreviousPlanTier = targetWs.workspace.previousPlanTier
    fields.push('workspace_id = ?')
    values.push(input.workspaceId)

    if (input.collectionId === undefined) {
      fields.push('collection_id = NULL')
    }
  }

  if (input.collectionId !== undefined) {
    if (input.collectionId === null) {
      fields.push('collection_id = NULL')
    } else {
      await assertCollectionAssignable(
        effectiveWorkspaceId,
        input.collectionId,
        effectivePlanTier,
        effectivePreviousPlanTier,
        pool
      )
      fields.push('collection_id = ?')
      values.push(input.collectionId)
    }
  }

  if (input.title !== undefined) {
    fields.push('title = ?')
    values.push(input.title.trim())
  }
  if (input.description !== undefined) {
    fields.push('description = ?')
    values.push(input.description)
  }
  if (input.visibility !== undefined) {
    fields.push('visibility = ?')
    values.push(input.visibility)

    if (input.visibility === 'public' && !access.board.publicShareToken) {
      fields.push('public_share_token = ?')
      values.push(generateOpaqueToken(24))
    }
  }
  if (input.backgroundType !== undefined) {
    fields.push('background_type = ?')
    values.push(normalizeBackgroundType(input.backgroundType))
  }
  if (input.backgroundValue !== undefined) {
    fields.push('background_value = ?')
    values.push(input.backgroundValue.trim())
  }
  if (input.allowCommentsScope !== undefined) {
    fields.push('allow_comments_scope = ?')
    values.push(input.allowCommentsScope)
  }
  if (input.allowMembersScope !== undefined) {
    fields.push('allow_members_scope = ?')
    values.push(input.allowMembersScope)
  }
  if (input.allowInvitationsScope !== undefined) {
    fields.push('allow_invitations_scope = ?')
    values.push(input.allowInvitationsScope)
  }
  if (input.showCardCovers !== undefined) {
    fields.push('show_card_covers = ?')
    values.push(input.showCardCovers ? 1 : 0)
  }
  if (input.votingEnabled !== undefined) {
    fields.push('voting_enabled = ?')
    values.push(input.votingEnabled ? 1 : 0)
  }

  if (fields.length > 0) {
    fields.push('updated_at = UTC_TIMESTAMP(3)')
    values.push(boardId)

    await pool.execute(`UPDATE boards SET ${fields.join(', ')} WHERE id = ?`, values)

    await recordActivityLog(
      {
        workspaceId: effectiveWorkspaceId,
        boardId,
        actorId: user.id,
        actionType: 'board.updated',
        summary: `${user.fullName} actualizó el tablero "${input.title?.trim() ?? access.board.title}".`,
        metadata: {
          updatedFields: Object.keys(input)
        }
      },
      pool
    )
  }

  return getBoardDetail(boardId, user, deps)
}

export const revokeBoardShareLink = async (
  boardId: string,
  user: AuthUser,
  input: RevokeShareLinkInput,
  deps?: BoardServiceDependencies
): Promise<RevokeShareLinkResult> => {
  const pool = deps?.pool ?? getPool()
  const access = await assertBoardWriteAccess(boardId, user, { requireAdmin: true }, pool)

  const disablePublic = Boolean(input.disablePublic)
  const nextVisibility: BoardVisibility = disablePublic ? 'workspace' : 'public'
  const nextShareToken = disablePublic ? null : generateOpaqueToken(24)

  await pool.execute(
    `UPDATE boards
     SET visibility = ?, public_share_token = ?, updated_at = UTC_TIMESTAMP(3)
     WHERE id = ?`,
    [nextVisibility, nextShareToken, boardId]
  )

  await recordActivityLog(
    {
      workspaceId: access.board.workspaceId,
      boardId,
      actorId: user.id,
      actionType: 'board.share_link_revoked',
      summary: disablePublic
        ? `${user.fullName} desactivó el enlace público del tablero.`
        : `${user.fullName} regeneró el enlace público del tablero.`,
      metadata: { disablePublic }
    },
    pool
  )

  return {
    boardId,
    visibility: nextVisibility,
    publicShareToken: nextShareToken
  }
}

export const uploadBoardBackground = async (
  boardId: string,
  user: AuthUser,
  fileBuffer: Buffer,
  declaredMimeType: string,
  deps?: BoardServiceDependencies
): Promise<BoardBackgroundUploadResult> => {
  const pool = deps?.pool ?? getPool()
  const config = deps?.config ?? loadAppConfig()
  const access = await assertBoardWriteAccess(boardId, user, undefined, pool)

  if (!fileBuffer || fileBuffer.length === 0) {
    throw new AppError({
      statusCode: 400,
      code: 'BACKGROUND_FILE_REQUIRED',
      message: 'Debes seleccionar una imagen para el fondo del tablero.'
    })
  }

  if (fileBuffer.length > maxBoardBackgroundSizeBytes) {
    throw new AppError({
      statusCode: 413,
      code: 'BACKGROUND_TOO_LARGE',
      message: 'La imagen de fondo supera el tamaño máximo permitido de 8 MB.'
    })
  }

  if (!allowedBackgroundMimeTypes.includes(declaredMimeType)) {
    throw new AppError({
      statusCode: 400,
      code: 'INVALID_BACKGROUND_TYPE',
      message: 'Formato no permitido. Usa únicamente imágenes JPG, PNG o WebP.'
    })
  }

  const detectedMime = detectImageMimeByMagicBytes(fileBuffer)
  if (!detectedMime || detectedMime !== declaredMimeType) {
    throw new AppError({
      statusCode: 400,
      code: 'INVALID_BACKGROUND_CONTENT',
      message: 'El contenido del archivo no corresponde a una imagen válida.'
    })
  }

  const extension = extensionByMimeType[detectedMime]
  const backgroundsDir = path.resolve(config.uploadDir, 'backgrounds')
  await fs.mkdir(backgroundsDir, { recursive: true })

  const safeFileName = `${crypto.randomUUID()}.${extension}`
  const targetPath = path.resolve(backgroundsDir, safeFileName)
  await fs.writeFile(targetPath, fileBuffer)

  const backgroundUrl = `${backgroundUrlPrefix}${safeFileName}`
  try {
    await pool.execute(
      `UPDATE boards
       SET background_type = 'image', background_value = ?, updated_at = UTC_TIMESTAMP(3)
       WHERE id = ?`,
      [backgroundUrl, boardId]
    )
  } catch (err) {
    await fs.unlink(targetPath).catch(() => undefined)
    throw err
  }

  if (access.board.backgroundType === 'image') {
    await deleteLocalBackgroundBestEffort(access.board.backgroundValue, config.uploadDir)
  }

  await recordActivityLog(
    {
      workspaceId: access.board.workspaceId,
      boardId,
      actorId: user.id,
      actionType: 'board.background_updated',
      summary: `${user.fullName} actualizó la imagen de fondo del tablero.`
    },
    pool
  )

  return {
    boardId,
    backgroundType: 'image',
    backgroundValue: backgroundUrl
  }
}

export const starBoard = async (
  boardId: string,
  user: AuthUser,
  deps?: BoardServiceDependencies
): Promise<{ boardId: string; isStarred: true }> => {
  const pool = deps?.pool ?? getPool()
  await assertBoardAccess(boardId, user, undefined, pool)

  await pool.execute(
    `INSERT IGNORE INTO board_stars (user_id, board_id, created_at)
     VALUES (?, ?, UTC_TIMESTAMP(3))`,
    [user.id, boardId]
  )

  return { boardId, isStarred: true }
}

export const unstarBoard = async (
  boardId: string,
  user: AuthUser,
  deps?: BoardServiceDependencies
): Promise<{ boardId: string; isStarred: false }> => {
  const pool = deps?.pool ?? getPool()
  await assertBoardAccess(boardId, user, undefined, pool)

  await pool.execute('DELETE FROM board_stars WHERE user_id = ? AND board_id = ?', [
    user.id,
    boardId
  ])

  return { boardId, isStarred: false }
}

export const watchBoard = async (
  boardId: string,
  user: AuthUser,
  deps?: BoardServiceDependencies
): Promise<{ boardId: string; isWatching: true }> => {
  const pool = deps?.pool ?? getPool()
  await assertBoardAccess(boardId, user, undefined, pool)

  await pool.execute(
    `INSERT IGNORE INTO watchers (id, user_id, entity_type, entity_id, created_at)
     VALUES (?, ?, 'board', ?, UTC_TIMESTAMP(3))`,
    [crypto.randomUUID(), user.id, boardId]
  )

  return { boardId, isWatching: true }
}

export const unwatchBoard = async (
  boardId: string,
  user: AuthUser,
  deps?: BoardServiceDependencies
): Promise<{ boardId: string; isWatching: false }> => {
  const pool = deps?.pool ?? getPool()
  await assertBoardAccess(boardId, user, undefined, pool)

  await pool.execute(
    "DELETE FROM watchers WHERE user_id = ? AND entity_type = 'board' AND entity_id = ?",
    [user.id, boardId]
  )

  return { boardId, isWatching: false }
}

export const muteBoard = async (
  boardId: string,
  user: AuthUser,
  deps?: BoardServiceDependencies
): Promise<{ boardId: string; isMuted: true }> => {
  const pool = deps?.pool ?? getPool()
  await assertBoardAccess(boardId, user, undefined, pool)

  await pool.execute(
    `INSERT IGNORE INTO muted_entities (id, user_id, entity_type, entity_id, created_at)
     VALUES (?, ?, 'board', ?, UTC_TIMESTAMP(3))`,
    [crypto.randomUUID(), user.id, boardId]
  )

  return { boardId, isMuted: true }
}

export const unmuteBoard = async (
  boardId: string,
  user: AuthUser,
  deps?: BoardServiceDependencies
): Promise<{ boardId: string; isMuted: false }> => {
  const pool = deps?.pool ?? getPool()
  await assertBoardAccess(boardId, user, undefined, pool)

  await pool.execute(
    "DELETE FROM muted_entities WHERE user_id = ? AND entity_type = 'board' AND entity_id = ?",
    [user.id, boardId]
  )

  return { boardId, isMuted: false }
}

export const closeBoard = async (
  boardId: string,
  user: AuthUser,
  deps?: BoardServiceDependencies
): Promise<BoardDetailResponse> => {
  const pool = deps?.pool ?? getPool()
  const access = await assertBoardWriteAccess(boardId, user, { requireAdmin: true }, pool)

  await pool.execute(
    `UPDATE boards
     SET is_closed = 1, closed_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3)
     WHERE id = ?`,
    [boardId]
  )

  await recordActivityLog(
    {
      workspaceId: access.board.workspaceId,
      boardId,
      actorId: user.id,
      actionType: 'board.closed',
      summary: `${user.fullName} cerró el tablero "${access.board.title}".`
    },
    pool
  )

  return getBoardDetail(boardId, user, deps)
}

export const reopenBoard = async (
  boardId: string,
  user: AuthUser,
  deps?: BoardServiceDependencies
): Promise<BoardDetailResponse> => {
  const pool = deps?.pool ?? getPool()
  const access = await assertBoardWriteAccess(
    boardId,
    user,
    { requireAdmin: true, allowClosed: true },
    pool
  )

  if (!access.board.isClosed) {
    return getBoardDetail(boardId, user, deps)
  }

  await assertWorkspaceOpenBoardsQuota(access.board.workspaceId, access.workspace.planTier, pool)

  await pool.execute(
    `UPDATE boards
     SET is_closed = 0, closed_at = NULL, updated_at = UTC_TIMESTAMP(3)
     WHERE id = ?`,
    [boardId]
  )

  await recordActivityLog(
    {
      workspaceId: access.board.workspaceId,
      boardId,
      actorId: user.id,
      actionType: 'board.reopened',
      summary: `${user.fullName} reabrió el tablero "${access.board.title}".`
    },
    pool
  )

  return getBoardDetail(boardId, user, deps)
}

export const copyBoard = async (
  boardId: string,
  user: AuthUser,
  input: CopyBoardInput,
  deps?: BoardServiceDependencies
): Promise<CopyBoardResult> => {
  const pool = deps?.pool ?? getPool()
  const sourceAccess = await assertBoardAccess(boardId, user, undefined, pool)
  const targetWorkspaceId = input.targetWorkspaceId ?? sourceAccess.board.workspaceId
  const targetWsAccess = await assertWorkspaceAccess(targetWorkspaceId, user, undefined, pool)

  if (!targetWsAccess.canCreateBoards) {
    throw new AppError({
      statusCode: 403,
      code: 'BOARD_CREATION_RESTRICTED',
      message: 'No tienes permisos para crear tableros en el espacio de trabajo destino.'
    })
  }

  await assertWorkspaceOpenBoardsQuota(targetWorkspaceId, targetWsAccess.workspace.planTier, pool)

  const copyLists = input.copyLists ?? true
  const copyCards = copyLists && (input.copyCards ?? true)
  const copyLabels = input.copyLabels ?? true
  const copyChecklists = copyCards && (input.copyChecklists ?? true)
  const copyCustomFields = input.copyCustomFields ?? false
  const keepMembers = input.keepMembers ?? false

  const newBoardId = crypto.randomUUID()
  const cleanTitle = input.newTitle.trim()
  const visibility: BoardVisibility = input.visibility ?? sourceAccess.board.visibility
  const publicShareToken = visibility === 'public' ? generateOpaqueToken(24) : null

  const copiedCounts = {
    lists: 0,
    cards: 0,
    labels: 0,
    checklists: 0,
    customFields: 0,
    members: 1
  }

  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()

    await connection.execute(
      `INSERT INTO boards (
         id,
         workspace_id,
         collection_id,
         title,
         description,
         visibility,
         public_share_token,
         background_type,
         background_value,
         allow_comments_scope,
         allow_members_scope,
         allow_invitations_scope,
         show_card_covers,
         voting_enabled,
         created_by,
         created_at,
         updated_at
       ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [
        newBoardId,
        targetWorkspaceId,
        cleanTitle,
        sourceAccess.board.description,
        visibility,
        publicShareToken,
        sourceAccess.board.backgroundType,
        sourceAccess.board.backgroundValue,
        sourceAccess.board.settings.allowCommentsScope,
        sourceAccess.board.settings.allowMembersScope,
        sourceAccess.board.settings.allowInvitationsScope,
        sourceAccess.board.settings.showCardCovers ? 1 : 0,
        sourceAccess.board.settings.votingEnabled ? 1 : 0,
        user.id
      ]
    )

    const membersToInsert: Array<{ userId: string; role: BoardRole }> = [
      { userId: user.id, role: 'admin' }
    ]

    if (keepMembers) {
      const [sourceMembers] = await connection.execute<BoardMemberRow[]>(
        `SELECT bm.user_id, u.username, u.full_name, u.avatar_url, bm.role, bm.joined_at
         FROM board_members bm
         INNER JOIN users u ON u.id = bm.user_id
         INNER JOIN workspace_members wm
           ON wm.workspace_id = ? AND wm.user_id = bm.user_id
         WHERE bm.board_id = ? AND bm.user_id <> ?`,
        [targetWorkspaceId, boardId, user.id]
      )
      for (const member of sourceMembers) {
        membersToInsert.push({ userId: member.user_id, role: member.role })
      }
    }

    const memberPlaceholders = membersToInsert.map(() => '(?, ?, ?, UTC_TIMESTAMP(3))').join(', ')
    const memberValues: SqlParamValue[] = []
    for (const member of membersToInsert) {
      memberValues.push(newBoardId, member.userId, member.role)
    }
    await connection.execute(
      `INSERT IGNORE INTO board_members (board_id, user_id, role, joined_at)
       VALUES ${memberPlaceholders}`,
      memberValues
    )
    copiedCounts.members = membersToInsert.length

    const labelIdMap = new Map<string, string>()
    if (copyLabels) {
      const [sourceLabels] = await connection.execute<BoardLabelRow[]>(
        'SELECT id, board_id, name, color_key, created_at FROM labels WHERE board_id = ?',
        [boardId]
      )
      if (sourceLabels.length > 0) {
        const labelPlaceholders = sourceLabels
          .map(() => '(?, ?, ?, ?, UTC_TIMESTAMP(3))')
          .join(', ')
        const labelValues: SqlParamValue[] = []
        for (const label of sourceLabels) {
          const nextId = crypto.randomUUID()
          labelIdMap.set(label.id, nextId)
          labelValues.push(nextId, newBoardId, label.name, label.color_key)
        }
        await connection.execute(
          `INSERT INTO labels (id, board_id, name, color_key, created_at)
           VALUES ${labelPlaceholders}`,
          labelValues
        )
        copiedCounts.labels = sourceLabels.length
      }
    }

    const fieldIdMap = new Map<string, string>()
    if (copyCustomFields) {
      const [sourceFields] = await connection.execute<CustomFieldDefinitionRow[]>(
        `SELECT id, board_id, name, field_type, options_json, show_on_front, position
         FROM custom_field_definitions
         WHERE board_id = ?
         ORDER BY position ASC`,
        [boardId]
      )
      if (sourceFields.length > 0) {
        const fieldPlaceholders = sourceFields
          .map(() => '(?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))')
          .join(', ')
        const fieldValues: SqlParamValue[] = []
        for (const field of sourceFields) {
          const nextId = crypto.randomUUID()
          fieldIdMap.set(field.id, nextId)
          const serializedOptions =
            field.options_json === null || field.options_json === undefined
              ? null
              : typeof field.options_json === 'string'
                ? field.options_json
                : JSON.stringify(field.options_json)
          fieldValues.push(
            nextId,
            newBoardId,
            field.name,
            field.field_type,
            serializedOptions,
            field.show_on_front,
            field.position
          )
        }
        await connection.execute(
          `INSERT INTO custom_field_definitions
             (id, board_id, name, field_type, options_json, show_on_front, position, created_at)
           VALUES ${fieldPlaceholders}`,
          fieldValues
        )
        copiedCounts.customFields = sourceFields.length
      }
    }

    if (copyLists) {
      const [sourceLists] = await connection.execute<BoardListRow[]>(
        `SELECT id, board_id, title, position, color_key, wip_limit, archived_at
         FROM lists
         WHERE board_id = ? AND is_archived = 0
         ORDER BY position ASC`,
        [boardId]
      )

      const listIdMap = new Map<string, string>()
      if (sourceLists.length > 0) {
        const listPlaceholders = sourceLists
          .map(() => '(?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))')
          .join(', ')
        const listValues: SqlParamValue[] = []
        for (const list of sourceLists) {
          const nextId = crypto.randomUUID()
          listIdMap.set(list.id, nextId)
          listValues.push(
            nextId,
            newBoardId,
            list.title,
            list.position,
            list.color_key,
            list.wip_limit
          )
        }
        await connection.execute(
          `INSERT INTO lists (id, board_id, title, position, color_key, wip_limit, created_at, updated_at)
           VALUES ${listPlaceholders}`,
          listValues
        )
        copiedCounts.lists = sourceLists.length
      }

      if (copyCards && listIdMap.size > 0) {
        const sourceListIds = Array.from(listIdMap.keys())
        const listInPlaceholders = sourceListIds.map(() => '?').join(', ')
        const [sourceCards] = await connection.execute<BoardCardRow[]>(
          `SELECT
             id, board_id, list_id, title, description, position, card_type, link_url,
             is_separator, is_done, start_date, due_date, due_reminder_minutes,
             cover_type, cover_value, cover_size, location_name, location_lat, location_lng, archived_at
           FROM cards
           WHERE board_id = ? AND is_archived = 0 AND list_id IN (${listInPlaceholders})
           ORDER BY position ASC`,
          [boardId, ...sourceListIds]
        )

        const cardIdMap = new Map<string, string>()
        if (sourceCards.length > 0) {
          const cardPlaceholders = sourceCards
            .map(
              () =>
                '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))'
            )
            .join(', ')
          const cardValues: SqlParamValue[] = []
          for (const card of sourceCards) {
            const nextCardId = crypto.randomUUID()
            const targetListId = listIdMap.get(card.list_id)
            if (!targetListId) {
              continue
            }
            cardIdMap.set(card.id, nextCardId)
            const copiedCoverType = card.cover_type === 'color' ? 'color' : 'none'
            const copiedCoverValue = card.cover_type === 'color' ? card.cover_value : null
            cardValues.push(
              nextCardId,
              newBoardId,
              targetListId,
              card.title,
              card.description,
              card.position,
              card.card_type,
              card.link_url,
              card.is_separator,
              card.is_done,
              card.start_date,
              card.due_date,
              card.due_reminder_minutes,
              copiedCoverType,
              copiedCoverValue,
              card.cover_size,
              card.location_name,
              card.location_lat,
              card.location_lng,
              user.id
            )
          }

          if (cardIdMap.size > 0) {
            await connection.execute(
              `INSERT INTO cards (
                 id, board_id, list_id, title, description, position, card_type, link_url,
                 is_separator, is_done, start_date, due_date, due_reminder_minutes,
                 cover_type, cover_value, cover_size, location_name, location_lat, location_lng,
                 created_by, created_at, updated_at
               ) VALUES ${cardPlaceholders}`,
              cardValues
            )
            copiedCounts.cards = cardIdMap.size
          }
        }

        const sourceCardIds = Array.from(cardIdMap.keys())
        if (sourceCardIds.length > 0) {
          const cardInPlaceholders = sourceCardIds.map(() => '?').join(', ')

          if (copyLabels && labelIdMap.size > 0) {
            const [sourceCardLabels] = await connection.execute<CardLabelLinkRow[]>(
              `SELECT card_id, label_id FROM card_labels WHERE card_id IN (${cardInPlaceholders})`,
              sourceCardIds
            )
            const mappedCardLabels = sourceCardLabels
              .map(link => ({
                cardId: cardIdMap.get(link.card_id),
                labelId: labelIdMap.get(link.label_id)
              }))
              .filter(
                (entry): entry is { cardId: string; labelId: string } =>
                  Boolean(entry.cardId) && Boolean(entry.labelId)
              )

            if (mappedCardLabels.length > 0) {
              const clPlaceholders = mappedCardLabels.map(() => '(?, ?)').join(', ')
              const clValues: SqlParamValue[] = []
              for (const pair of mappedCardLabels) {
                clValues.push(pair.cardId, pair.labelId)
              }
              await connection.execute(
                `INSERT IGNORE INTO card_labels (card_id, label_id) VALUES ${clPlaceholders}`,
                clValues
              )
            }
          }

          if (copyChecklists) {
            const [sourceChecklists] = await connection.execute<BoardChecklistRow[]>(
              `SELECT id, card_id, title, position
               FROM checklists
               WHERE card_id IN (${cardInPlaceholders})
               ORDER BY position ASC`,
              sourceCardIds
            )
            const checklistIdMap = new Map<string, string>()
            if (sourceChecklists.length > 0) {
              const chkPlaceholders = sourceChecklists
                .map(() => '(?, ?, ?, ?, UTC_TIMESTAMP(3))')
                .join(', ')
              const chkValues: SqlParamValue[] = []
              for (const chk of sourceChecklists) {
                const nextChkId = crypto.randomUUID()
                const targetCardId = cardIdMap.get(chk.card_id)
                if (!targetCardId) {
                  continue
                }
                checklistIdMap.set(chk.id, nextChkId)
                chkValues.push(nextChkId, targetCardId, chk.title, chk.position)
              }

              if (checklistIdMap.size > 0) {
                await connection.execute(
                  `INSERT INTO checklists (id, card_id, title, position, created_at)
                   VALUES ${chkPlaceholders}`,
                  chkValues
                )
                copiedCounts.checklists = checklistIdMap.size

                const sourceChecklistIds = Array.from(checklistIdMap.keys())
                const chkInPlaceholders = sourceChecklistIds.map(() => '?').join(', ')
                const [sourceItems] = await connection.execute<BoardChecklistItemRow[]>(
                  `SELECT id, checklist_id, title, is_completed, position, assignee_id, due_date
                   FROM checklist_items
                   WHERE checklist_id IN (${chkInPlaceholders})
                   ORDER BY position ASC`,
                  sourceChecklistIds
                )

                if (sourceItems.length > 0) {
                  const itemPlaceholders = sourceItems
                    .map(() => '(?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))')
                    .join(', ')
                  const itemValues: SqlParamValue[] = []
                  for (const item of sourceItems) {
                    const targetChecklistId = checklistIdMap.get(item.checklist_id)
                    if (!targetChecklistId) {
                      continue
                    }
                    itemValues.push(
                      crypto.randomUUID(),
                      targetChecklistId,
                      item.title,
                      item.is_completed,
                      item.position,
                      keepMembers ? item.assignee_id : null,
                      item.due_date
                    )
                  }
                  if (itemValues.length > 0) {
                    await connection.execute(
                      `INSERT INTO checklist_items
                         (id, checklist_id, title, is_completed, position, assignee_id, due_date, created_at, updated_at)
                       VALUES ${itemPlaceholders}`,
                      itemValues
                    )
                  }
                }
              }
            }
          }

          if (copyCustomFields && fieldIdMap.size > 0) {
            const [sourceFieldValues] = await connection.execute<CustomFieldValueRow[]>(
              `SELECT card_id, field_id, value_text, value_number, value_date, value_boolean
               FROM custom_field_values
               WHERE card_id IN (${cardInPlaceholders})`,
              sourceCardIds
            )
            const mappedFieldValues = sourceFieldValues
              .map(val => ({
                cardId: cardIdMap.get(val.card_id),
                fieldId: fieldIdMap.get(val.field_id),
                val
              }))
              .filter(
                (entry): entry is { cardId: string; fieldId: string; val: CustomFieldValueRow } =>
                  Boolean(entry.cardId) && Boolean(entry.fieldId)
              )

            if (mappedFieldValues.length > 0) {
              const fvPlaceholders = mappedFieldValues
                .map(() => '(?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))')
                .join(', ')
              const fvParams: SqlParamValue[] = []
              for (const entry of mappedFieldValues) {
                fvParams.push(
                  entry.cardId,
                  entry.fieldId,
                  entry.val.value_text,
                  entry.val.value_number,
                  entry.val.value_date,
                  entry.val.value_boolean
                )
              }
              await connection.execute(
                `INSERT INTO custom_field_values
                   (card_id, field_id, value_text, value_number, value_date, value_boolean, updated_at)
                 VALUES ${fvPlaceholders}`,
                fvParams
              )
            }
          }
        }
      }
    }

    await recordActivityLog(
      {
        workspaceId: targetWorkspaceId,
        boardId: newBoardId,
        actorId: user.id,
        actionType: 'board.copied',
        summary: `${user.fullName} copió el tablero "${sourceAccess.board.title}" como "${cleanTitle}".`,
        metadata: {
          sourceBoardId: boardId,
          copiedCounts
        }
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

  const board = await getBoardDetail(newBoardId, user, deps)
  return {
    board,
    copiedCounts
  }
}

export const listBoardMembers = async (
  boardId: string,
  user: AuthUser,
  deps?: BoardServiceDependencies
): Promise<BoardMemberItem[]> => {
  const pool = deps?.pool ?? getPool()
  await assertBoardAccess(boardId, user, undefined, pool)

  const [rows] = await pool.execute<BoardMemberRow[]>(
    `SELECT
       bm.user_id,
       u.username,
       u.full_name,
       u.avatar_url,
       bm.role,
       bm.joined_at
     FROM board_members bm
     INNER JOIN users u ON u.id = bm.user_id
     WHERE bm.board_id = ?
     ORDER BY FIELD(bm.role, 'admin', 'member', 'observer'), u.full_name ASC`,
    [boardId]
  )

  return rows.map(mapBoardMemberRow)
}

export const addBoardMember = async (
  boardId: string,
  user: AuthUser,
  input: AddBoardMemberInput,
  deps?: BoardServiceDependencies
): Promise<BoardMemberItem> => {
  const pool = deps?.pool ?? getPool()
  const access = await assertBoardWriteAccess(boardId, user, undefined, pool)

  if (access.board.settings.allowMembersScope === 'admins_only' && !access.canManageBoard) {
    throw new AppError({
      statusCode: 403,
      code: 'BOARD_MEMBERS_RESTRICTED',
      message: 'Solo los administradores pueden añadir miembros a este tablero.'
    })
  }

  const assignedRole: BoardRole = input.role ?? 'member'
  if (assignedRole === 'admin' && !access.canManageBoard) {
    throw new AppError({
      statusCode: 403,
      code: 'BOARD_ADMIN_REQUIRED',
      message: 'Solo un administrador puede asignar el rol de administrador del tablero.'
    })
  }

  const [targetUserRows] = await pool.execute<BoardTargetUserRow[]>(
    'SELECT id, is_active FROM users WHERE id = ? LIMIT 1',
    [input.userId]
  )
  const targetUser = targetUserRows[0]
  if (!targetUser || targetUser.is_active !== 1) {
    throw new AppError({
      statusCode: 404,
      code: 'USER_NOT_FOUND',
      message: 'El usuario indicado no existe o no está activo.'
    })
  }

  const [workspaceMemberRows] = await pool.execute<BoardWorkspaceMemberRoleRow[]>(
    'SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ? LIMIT 1',
    [access.board.workspaceId, input.userId]
  )
  if (!workspaceMemberRows[0]) {
    throw new AppError({
      statusCode: 403,
      code: 'WORKSPACE_MEMBERSHIP_REQUIRED',
      message: 'El usuario debe pertenecer al espacio de trabajo antes de agregarse al tablero.'
    })
  }

  await pool.execute(
    `INSERT INTO board_members (board_id, user_id, role, joined_at)
     VALUES (?, ?, ?, UTC_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE role = VALUES(role)`,
    [boardId, input.userId, assignedRole]
  )

  await recordActivityLog(
    {
      workspaceId: access.board.workspaceId,
      boardId,
      actorId: user.id,
      actionType: 'board.member_added',
      summary: `${user.fullName} añadió un miembro al tablero con rol ${assignedRole}.`,
      metadata: {
        targetUserId: input.userId,
        role: assignedRole
      }
    },
    pool
  )

  const [memberRows] = await pool.execute<BoardMemberRow[]>(
    `SELECT
       bm.user_id,
       u.username,
       u.full_name,
       u.avatar_url,
       bm.role,
       bm.joined_at
     FROM board_members bm
     INNER JOIN users u ON u.id = bm.user_id
     WHERE bm.board_id = ? AND bm.user_id = ?
     LIMIT 1`,
    [boardId, input.userId]
  )

  if (!memberRows[0]) {
    throw new AppError({
      statusCode: 404,
      code: 'BOARD_MEMBER_NOT_FOUND',
      message: 'No se encontró el miembro del tablero.'
    })
  }

  return mapBoardMemberRow(memberRows[0])
}

export const updateBoardMemberRole = async (
  boardId: string,
  memberUserId: string,
  input: UpdateBoardMemberRoleInput,
  user: AuthUser,
  deps?: BoardServiceDependencies
): Promise<BoardMemberItem> => {
  const pool = deps?.pool ?? getPool()
  const access = await assertBoardWriteAccess(boardId, user, { requireAdmin: true }, pool)

  const [targetRows] = await pool.execute<BoardMemberRow[]>(
    `SELECT
       bm.user_id,
       u.username,
       u.full_name,
       u.avatar_url,
       bm.role,
       bm.joined_at
     FROM board_members bm
     INNER JOIN users u ON u.id = bm.user_id
     WHERE bm.board_id = ? AND bm.user_id = ?
     LIMIT 1`,
    [boardId, memberUserId]
  )

  const target = targetRows[0]
  if (!target) {
    throw new AppError({
      statusCode: 404,
      code: 'BOARD_MEMBER_NOT_FOUND',
      message: 'El miembro especificado no pertenece a este tablero.'
    })
  }

  if (target.role === 'admin' && input.role !== 'admin') {
    const adminsCount = await countBoardAdmins(boardId, pool)
    if (adminsCount <= 1) {
      throw new AppError({
        statusCode: 409,
        code: 'LAST_BOARD_ADMIN_PROTECTED',
        message: 'No puedes degradar al último administrador del tablero.'
      })
    }
  }

  await pool.execute('UPDATE board_members SET role = ? WHERE board_id = ? AND user_id = ?', [
    input.role,
    boardId,
    memberUserId
  ])

  await recordActivityLog(
    {
      workspaceId: access.board.workspaceId,
      boardId,
      actorId: user.id,
      actionType: 'board.member_role_updated',
      summary: `${user.fullName} actualizó el rol de ${target.full_name} a ${input.role}.`,
      metadata: {
        targetUserId: memberUserId,
        previousRole: target.role,
        nextRole: input.role
      }
    },
    pool
  )

  return {
    ...mapBoardMemberRow(target),
    role: input.role
  }
}

export const removeBoardMember = async (
  boardId: string,
  memberUserId: string,
  user: AuthUser,
  deps?: BoardServiceDependencies
): Promise<void> => {
  const pool = deps?.pool ?? getPool()
  const access = await assertBoardWriteAccess(boardId, user, undefined, pool)
  const isSelfRemoval = user.id === memberUserId

  if (
    !isSelfRemoval &&
    !access.canManageBoard &&
    access.board.settings.allowMembersScope !== 'all_members'
  ) {
    throw new AppError({
      statusCode: 403,
      code: 'BOARD_MEMBERS_RESTRICTED',
      message: 'Solo los administradores pueden retirar miembros de este tablero.'
    })
  }

  const [targetRows] = await pool.execute<BoardMemberRow[]>(
    `SELECT
       bm.user_id,
       u.username,
       u.full_name,
       u.avatar_url,
       bm.role,
       bm.joined_at
     FROM board_members bm
     INNER JOIN users u ON u.id = bm.user_id
     WHERE bm.board_id = ? AND bm.user_id = ?
     LIMIT 1`,
    [boardId, memberUserId]
  )

  const target = targetRows[0]
  if (!target) {
    throw new AppError({
      statusCode: 404,
      code: 'BOARD_MEMBER_NOT_FOUND',
      message: 'El miembro especificado no pertenece a este tablero.'
    })
  }

  if (target.role === 'admin') {
    if (!isSelfRemoval && !access.canManageBoard) {
      throw new AppError({
        statusCode: 403,
        code: 'BOARD_ADMIN_REQUIRED',
        message: 'Solo un administrador puede retirar a otro administrador del tablero.'
      })
    }

    const adminsCount = await countBoardAdmins(boardId, pool)
    if (adminsCount <= 1) {
      throw new AppError({
        statusCode: 409,
        code: 'LAST_BOARD_ADMIN_PROTECTED',
        message: 'No puedes retirar al último administrador del tablero.'
      })
    }
  }

  const [result] = await pool.execute<ResultSetHeader>(
    'DELETE FROM board_members WHERE board_id = ? AND user_id = ?',
    [boardId, memberUserId]
  )

  if (result.affectedRows > 0) {
    await recordActivityLog(
      {
        workspaceId: access.board.workspaceId,
        boardId,
        actorId: user.id,
        actionType: 'board.member_removed',
        summary: isSelfRemoval
          ? `${user.fullName} salió del tablero.`
          : `${user.fullName} retiró a ${target.full_name} del tablero.`,
        metadata: { targetUserId: memberUserId }
      },
      pool
    )
  }
}

export const getBoardActivity = async (
  boardId: string,
  user: AuthUser,
  query: BoardActivityQuery,
  deps?: BoardServiceDependencies
): Promise<BoardActivityResponse> => {
  const pool = deps?.pool ?? getPool()
  await assertBoardAccess(boardId, user, undefined, pool)

  const limit = Math.min(Math.max(1, Math.trunc(query.limit ?? 30)), 100)
  const offset = Math.max(0, Math.trunc(query.offset ?? 0))

  const whereClauses: string[] = ['al.board_id = ?']
  const filterParams: SqlParamValue[] = [boardId]

  if (query.onlyComments) {
    whereClauses.push("al.action_type LIKE 'comment.%'")
  }
  if (query.actorId) {
    whereClauses.push('al.actor_id = ?')
    filterParams.push(query.actorId)
  }
  if (query.actionType) {
    whereClauses.push('al.action_type = ?')
    filterParams.push(query.actionType)
  }
  if (query.from) {
    whereClauses.push('al.created_at >= ?')
    filterParams.push(new Date(query.from))
  }
  if (query.to) {
    whereClauses.push('al.created_at <= ?')
    filterParams.push(new Date(query.to))
  }

  const whereSql = whereClauses.join(' AND ')

  const [countRows] = await pool.execute<WorkspaceCountResultRow[]>(
    `SELECT COUNT(*) AS total FROM activity_logs al WHERE ${whereSql}`,
    filterParams
  )

  const [rows] = await pool.execute<ActivityLogRow[]>(
    `SELECT
       al.id,
       al.workspace_id,
       al.board_id,
       al.card_id,
       al.actor_id,
       al.action_type,
       al.summary,
       al.metadata_json,
       al.created_at,
       u.username AS actor_username,
       u.full_name AS actor_full_name,
       u.avatar_url AS actor_avatar_url
     FROM activity_logs al
     LEFT JOIN users u ON u.id = al.actor_id
     WHERE ${whereSql}
     ORDER BY al.created_at DESC
     LIMIT ${limit} OFFSET ${offset}`,
    filterParams
  )

  const items: BoardActivityItem[] = rows.map(row => ({
    id: row.id,
    workspaceId: row.workspace_id,
    boardId: row.board_id,
    cardId: row.card_id,
    actionType: row.action_type,
    summary: row.summary,
    metadata: parseMetadataJson(row.metadata_json),
    actor:
      row.actor_id && row.actor_username && row.actor_full_name
        ? {
            id: row.actor_id,
            username: row.actor_username,
            fullName: row.actor_full_name,
            avatarUrl: row.actor_avatar_url
          }
        : null,
    createdAt: toIsoDateString(row.created_at)
  }))

  return {
    items,
    pagination: {
      limit,
      offset,
      total: Number(countRows[0]?.total ?? 0)
    }
  }
}

export const getBoardArchivedItems = async (
  boardId: string,
  user: AuthUser,
  query?: BoardArchivedQuery,
  deps?: BoardServiceDependencies
): Promise<BoardArchivedResponse> => {
  const pool = deps?.pool ?? getPool()
  await assertBoardAccess(boardId, user, undefined, pool)

  const limit = Math.min(Math.max(1, Math.trunc(query?.limit ?? 100)), 200)
  const offset = Math.min(Math.max(0, Math.trunc(query?.offset ?? 0)), 10000)

  const [listRows] = await pool.execute<BoardListRow[]>(
    `SELECT id, board_id, title, position, color_key, wip_limit, archived_at
     FROM lists
     WHERE board_id = ? AND is_archived = 1
     ORDER BY archived_at DESC
     LIMIT ${limit} OFFSET ${offset}`,
    [boardId]
  )

  const [cardRows] = await pool.execute<ArchivedCardRow[]>(
    `SELECT
       c.id,
       c.list_id,
       l.title AS list_title,
       c.title,
       c.position,
       c.due_date,
       c.is_done,
       c.archived_at
     FROM cards c
     INNER JOIN lists l ON l.id = c.list_id
     WHERE c.board_id = ? AND c.is_archived = 1
     ORDER BY c.archived_at DESC
     LIMIT ${limit} OFFSET ${offset}`,
    [boardId]
  )

  return {
    lists: listRows.map(list => ({
      id: list.id,
      title: list.title,
      position: Number(list.position),
      colorKey: list.color_key,
      wipLimit: list.wip_limit,
      archivedAt: list.archived_at ? toIsoDateString(list.archived_at) : null
    })),
    cards: cardRows.map(card => ({
      id: card.id,
      listId: card.list_id,
      listTitle: card.list_title,
      title: card.title,
      position: Number(card.position),
      dueDate: card.due_date ? toIsoDateString(card.due_date) : null,
      isDone: card.is_done === 1,
      archivedAt: card.archived_at ? toIsoDateString(card.archived_at) : null
    }))
  }
}
