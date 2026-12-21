import crypto from 'node:crypto'
import type { ResultSetHeader } from 'mysql2/promise'
import { getPool } from '@/db/pool'
import { emitBoardUpdate } from '@/realtime/socketServer'
import { toIsoDateString } from '@/services/authService'
import { buildInPlaceholders } from '@/services/listService'
import { escapeLikePattern } from '@/services/searchService'
import type { AuthUser } from '@/types/auth'
import type { PlanTier } from '@/types/plan'
import type {
  AdminAttachmentStatsRow,
  AdminAuditLogInsertParams,
  AdminAuditLogItem,
  AdminAuditLogRow,
  AdminAuditLogsListResponse,
  AdminAuditLogsQuery,
  AdminBoardAggregateRow,
  AdminBoardItem,
  AdminBoardLockRow,
  AdminBoardRow,
  AdminBoardsListResponse,
  AdminBoardsQuery,
  AdminBoardStatsRow,
  AdminCardStatsRow,
  AdminChangeWorkspacePlanInput,
  AdminChangeWorkspacePlanResult,
  AdminCountValueRow,
  AdminDeleteWorkspaceResult,
  AdminPlatformStatsResponse,
  AdminUpdateBoardInput,
  AdminUpdateBoardResult,
  AdminUpdateUserInput,
  AdminUpdateUserResult,
  AdminUserItem,
  AdminUserRow,
  AdminUsersListResponse,
  AdminUsersQuery,
  AdminUserStatsRow,
  AdminWorkspaceAggregateRow,
  AdminWorkspaceItem,
  AdminWorkspacePlanCountRow,
  AdminWorkspacePlanRow,
  AdminWorkspaceRow,
  AdminWorkspacesListResponse,
  AdminWorkspacesQuery,
  IdOnlyRow,
  NumericAggregateRow,
  RealtimeServiceDependencies
} from '@/types/realtimeAndAdmin'
import type { QueryExecutor, SqlParamValue } from '@/types/workspace'
import { AppError } from '@/utils/appError'

const defaultAdminLimit = 25
const defaultAuditLogsLimit = 40
const maxAdminLimit = 100
const maxAdminOffset = 10000

const planTierRank: Record<PlanTier, number> = {
  free: 0,
  standard: 1,
  premium: 2,
  enterprise: 3
}

const assertAdminRole = (user: AuthUser): void => {
  if (user.role !== 'admin') {
    throw new AppError({
      statusCode: 403,
      code: 'FORBIDDEN',
      message: 'No tienes permisos suficientes para acceder al panel de administración.'
    })
  }
}

const clampLimit = (raw: number | undefined, fallback = defaultAdminLimit): number =>
  Math.min(Math.max(1, Math.trunc(raw ?? fallback)), maxAdminLimit)

const clampOffset = (raw: number | undefined): number =>
  Math.min(Math.max(0, Math.trunc(raw ?? 0)), maxAdminOffset)

const parseAuditDetails = (
  raw: string | Record<string, unknown> | null
): Record<string, unknown> | null => {
  if (!raw) {
    return null
  }
  if (typeof raw === 'object') {
    return raw
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
    return null
  } catch {
    return null
  }
}

const mapAdminUserRow = (row: AdminUserRow): AdminUserItem => ({
  id: row.id,
  email: row.email,
  username: row.username,
  fullName: row.full_name,
  avatarUrl: row.avatar_url,
  role: row.role,
  isActive: row.is_active === 1,
  createdAt: toIsoDateString(row.created_at),
  updatedAt: toIsoDateString(row.updated_at)
})

const insertAdminAuditLog = async (
  executor: QueryExecutor,
  params: AdminAuditLogInsertParams
): Promise<void> => {
  await executor.execute(
    `INSERT INTO admin_audit_logs (
       id, admin_user_id, action_type, target_type, target_id, details_json, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
    [
      crypto.randomUUID(),
      params.adminUserId,
      params.actionType,
      params.targetType,
      params.targetId,
      params.details ? JSON.stringify(params.details) : null
    ]
  )
}

export const getAdminPlatformStats = async (
  adminUser: AuthUser,
  deps?: RealtimeServiceDependencies
): Promise<AdminPlatformStatsResponse> => {
  assertAdminRole(adminUser)
  const pool = deps?.pool ?? getPool()

  const [
    [userRows],
    [workspacePlanRows],
    [boardRows],
    [cardRows],
    [attachmentRows],
    [automationRows],
    [sessionRows]
  ] = await Promise.all([
    pool.execute<AdminUserStatsRow[]>(
      `SELECT
         COUNT(*) AS total_users,
         SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active_users,
         SUM(CASE WHEN is_active = 1 AND role = 'admin' THEN 1 ELSE 0 END) AS active_admins
       FROM users`
    ),
    pool.execute<AdminWorkspacePlanCountRow[]>(
      `SELECT plan_tier, COUNT(*) AS plan_count
       FROM workspaces
       GROUP BY plan_tier`
    ),
    pool.execute<AdminBoardStatsRow[]>(
      `SELECT
         COUNT(*) AS total_boards,
         SUM(CASE WHEN is_closed = 0 THEN 1 ELSE 0 END) AS open_boards,
         SUM(CASE WHEN is_closed = 1 THEN 1 ELSE 0 END) AS closed_boards
       FROM boards`
    ),
    pool.execute<AdminCardStatsRow[]>(
      `SELECT
         COUNT(*) AS total_cards,
         SUM(CASE WHEN is_done = 1 THEN 1 ELSE 0 END) AS completed_cards,
         SUM(CASE WHEN is_archived = 1 THEN 1 ELSE 0 END) AS archived_cards
       FROM cards`
    ),
    pool.execute<AdminAttachmentStatsRow[]>(
      `SELECT
         COUNT(*) AS total_attachments,
         COALESCE(SUM(size_bytes), 0) AS total_storage_bytes
       FROM attachments`
    ),
    pool.execute<AdminCountValueRow[]>(
      `SELECT COUNT(*) AS total_value
       FROM automation_runs
       WHERE executed_at >= DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-01 00:00:00')`
    ),
    pool.execute<AdminCountValueRow[]>(
      `SELECT COUNT(*) AS total_value
       FROM user_sessions
       WHERE revoked_at IS NULL AND expires_at > UTC_TIMESTAMP(3)`
    )
  ])

  const byPlan: Record<PlanTier, number> = {
    free: 0,
    standard: 0,
    premium: 0,
    enterprise: 0
  }
  let totalWorkspaces = 0
  for (const row of workspacePlanRows) {
    const count = Number(row.plan_count ?? 0)
    if (row.plan_tier in byPlan) {
      byPlan[row.plan_tier] = count
    }
    totalWorkspaces += count
  }

  const userStats = userRows[0]
  const boardStats = boardRows[0]
  const cardStats = cardRows[0]
  const attachmentStats = attachmentRows[0]

  return {
    users: {
      total: Number(userStats?.total_users ?? 0),
      active: Number(userStats?.active_users ?? 0),
      admins: Number(userStats?.active_admins ?? 0)
    },
    workspaces: {
      total: totalWorkspaces,
      byPlan
    },
    boards: {
      total: Number(boardStats?.total_boards ?? 0),
      open: Number(boardStats?.open_boards ?? 0),
      closed: Number(boardStats?.closed_boards ?? 0)
    },
    cards: {
      total: Number(cardStats?.total_cards ?? 0),
      completed: Number(cardStats?.completed_cards ?? 0),
      archived: Number(cardStats?.archived_cards ?? 0)
    },
    attachments: {
      total: Number(attachmentStats?.total_attachments ?? 0),
      storageBytes: Number(attachmentStats?.total_storage_bytes ?? 0)
    },
    automationRunsThisMonth: Number(automationRows[0]?.total_value ?? 0),
    activeSessions: Number(sessionRows[0]?.total_value ?? 0),
    generatedAt: new Date().toISOString()
  }
}

export const listAdminUsers = async (
  adminUser: AuthUser,
  query: AdminUsersQuery,
  deps?: RealtimeServiceDependencies
): Promise<AdminUsersListResponse> => {
  assertAdminRole(adminUser)
  const pool = deps?.pool ?? getPool()

  const limit = clampLimit(query.limit)
  const offset = clampOffset(query.offset)
  const conditions: string[] = ['1 = 1']
  const params: SqlParamValue[] = []

  if (query.q && query.q.trim().length > 0) {
    const escaped = `%${escapeLikePattern(query.q.trim())}%`
    conditions.push('(email LIKE ? OR username LIKE ? OR full_name LIKE ?)')
    params.push(escaped, escaped, escaped)
  }

  if (query.role !== undefined) {
    conditions.push('role = ?')
    params.push(query.role)
  }

  if (query.isActive !== undefined) {
    conditions.push('is_active = ?')
    params.push(query.isActive ? 1 : 0)
  }

  const whereSql = conditions.join(' AND ')

  const [countRows] = await pool.execute<NumericAggregateRow[]>(
    `SELECT COUNT(*) AS total_count
     FROM users
     WHERE ${whereSql}
     LIMIT 1`,
    params
  )

  const [rows] = await pool.execute<AdminUserRow[]>(
    `SELECT id, email, username, full_name, avatar_url, role, is_active, created_at, updated_at
     FROM users
     WHERE ${whereSql}
     ORDER BY created_at DESC
     LIMIT ${limit} OFFSET ${offset}`,
    params
  )

  return {
    users: rows.map(mapAdminUserRow),
    total: Number(countRows[0]?.total_count ?? 0),
    limit,
    offset
  }
}

export const updateAdminUser = async (
  targetUserId: string,
  adminUser: AuthUser,
  input: AdminUpdateUserInput,
  deps?: RealtimeServiceDependencies
): Promise<AdminUpdateUserResult> => {
  assertAdminRole(adminUser)
  const pool = deps?.pool ?? getPool()

  if (input.role === undefined && input.isActive === undefined) {
    throw new AppError({
      statusCode: 400,
      code: 'EMPTY_UPDATE_PAYLOAD',
      message: 'Debes especificar al menos un cambio para el usuario.'
    })
  }

  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()

    const [rows] = await connection.execute<AdminUserRow[]>(
      `SELECT id, email, username, full_name, avatar_url, role, is_active, created_at, updated_at
       FROM users
       WHERE id = ?
       LIMIT 1`,
      [targetUserId]
    )

    const existing = rows[0]
    if (!existing) {
      throw new AppError({
        statusCode: 404,
        code: 'USER_NOT_FOUND',
        message: 'El usuario solicitado no existe.'
      })
    }

    const nextRole = input.role ?? existing.role
    const nextIsActive = input.isActive !== undefined ? input.isActive : existing.is_active === 1

    if (existing.id === adminUser.id && !nextIsActive) {
      throw new AppError({
        statusCode: 409,
        code: 'CANNOT_DEACTIVATE_SELF',
        message: 'No puedes desactivar tu propia cuenta de administrador.'
      })
    }

    const wasActiveAdmin = existing.role === 'admin' && existing.is_active === 1
    const remainsActiveAdmin = nextRole === 'admin' && nextIsActive

    if (wasActiveAdmin && !remainsActiveAdmin) {
      const [adminCountRows] = await connection.execute<NumericAggregateRow[]>(
        `SELECT COUNT(*) AS active_admins
         FROM users
         WHERE role = 'admin' AND is_active = 1 AND id <> ?
         LIMIT 1`,
        [existing.id]
      )
      const otherAdmins = Number(adminCountRows[0]?.active_admins ?? 0)
      if (otherAdmins === 0) {
        throw new AppError({
          statusCode: 409,
          code: 'LAST_ADMIN_REQUIRED',
          message: 'Debe permanecer al menos un administrador activo en la plataforma.'
        })
      }
    }

    await connection.execute(
      `UPDATE users
       SET role = ?,
           is_active = ?,
           updated_at = UTC_TIMESTAMP(3)
       WHERE id = ?`,
      [nextRole, nextIsActive ? 1 : 0, existing.id]
    )

    let revokedSessionsCount = 0
    if (!nextIsActive) {
      const [revokeResult] = await connection.execute<ResultSetHeader>(
        `UPDATE user_sessions
         SET revoked_at = UTC_TIMESTAMP(3)
         WHERE user_id = ? AND revoked_at IS NULL`,
        [existing.id]
      )
      revokedSessionsCount = revokeResult.affectedRows
    }

    await insertAdminAuditLog(connection, {
      adminUserId: adminUser.id,
      actionType: 'user.updated',
      targetType: 'user',
      targetId: existing.id,
      details: {
        previousRole: existing.role,
        nextRole,
        previousIsActive: existing.is_active === 1,
        nextIsActive,
        revokedSessionsCount
      }
    })

    await connection.commit()

    return {
      user: {
        id: existing.id,
        email: existing.email,
        username: existing.username,
        fullName: existing.full_name,
        avatarUrl: existing.avatar_url,
        role: nextRole,
        isActive: nextIsActive,
        createdAt: toIsoDateString(existing.created_at),
        updatedAt: new Date().toISOString()
      },
      revokedSessionsCount
    }
  } catch (err) {
    await connection.rollback()
    throw err
  } finally {
    connection.release()
  }
}

export const listAdminWorkspaces = async (
  adminUser: AuthUser,
  query: AdminWorkspacesQuery,
  deps?: RealtimeServiceDependencies
): Promise<AdminWorkspacesListResponse> => {
  assertAdminRole(adminUser)
  const pool = deps?.pool ?? getPool()

  const limit = clampLimit(query.limit)
  const offset = clampOffset(query.offset)
  const conditions: string[] = ['1 = 1']
  const params: SqlParamValue[] = []

  if (query.q && query.q.trim().length > 0) {
    const escaped = `%${escapeLikePattern(query.q.trim())}%`
    conditions.push('(w.name LIKE ? OR w.slug LIKE ? OR u.email LIKE ? OR u.full_name LIKE ?)')
    params.push(escaped, escaped, escaped, escaped)
  }

  if (query.planTier !== undefined) {
    conditions.push('w.plan_tier = ?')
    params.push(query.planTier)
  }

  const whereSql = conditions.join(' AND ')

  const [countRows] = await pool.execute<NumericAggregateRow[]>(
    `SELECT COUNT(*) AS total_count
     FROM workspaces w
     INNER JOIN users u ON u.id = w.owner_id
     WHERE ${whereSql}
     LIMIT 1`,
    params
  )

  const [rows] = await pool.execute<AdminWorkspaceRow[]>(
    `SELECT
       w.id,
       w.name,
       w.slug,
       w.description,
       w.visibility,
       w.plan_tier,
       w.previous_plan_tier,
       w.owner_id,
       u.email AS owner_email,
       u.full_name AS owner_full_name,
       w.created_at,
       w.updated_at
     FROM workspaces w
     INNER JOIN users u ON u.id = w.owner_id
     WHERE ${whereSql}
     ORDER BY w.created_at DESC
     LIMIT ${limit} OFFSET ${offset}`,
    params
  )

  const workspaceIds = rows.map(row => row.id)
  const boardsCountMap = new Map<string, number>()
  const membersCountMap = new Map<string, number>()

  if (workspaceIds.length > 0) {
    const placeholders = buildInPlaceholders(workspaceIds.length)
    const [[boardAggRows], [memberAggRows]] = await Promise.all([
      pool.execute<AdminWorkspaceAggregateRow[]>(
        `SELECT workspace_id, COUNT(*) AS item_count
         FROM boards
         WHERE workspace_id IN (${placeholders})
         GROUP BY workspace_id
         LIMIT ${workspaceIds.length}`,
        workspaceIds
      ),
      pool.execute<AdminWorkspaceAggregateRow[]>(
        `SELECT workspace_id, COUNT(*) AS item_count
         FROM workspace_members
         WHERE workspace_id IN (${placeholders})
         GROUP BY workspace_id
         LIMIT ${workspaceIds.length}`,
        workspaceIds
      )
    ])

    for (const row of boardAggRows) {
      boardsCountMap.set(row.workspace_id, Number(row.item_count ?? 0))
    }
    for (const row of memberAggRows) {
      membersCountMap.set(row.workspace_id, Number(row.item_count ?? 0))
    }
  }

  const workspaces: AdminWorkspaceItem[] = rows.map(row => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    visibility: row.visibility,
    planTier: row.plan_tier,
    previousPlanTier: row.previous_plan_tier,
    ownerId: row.owner_id,
    ownerEmail: row.owner_email,
    ownerFullName: row.owner_full_name,
    boardsCount: boardsCountMap.get(row.id) ?? 0,
    membersCount: membersCountMap.get(row.id) ?? 0,
    createdAt: toIsoDateString(row.created_at),
    updatedAt: toIsoDateString(row.updated_at)
  }))

  return {
    workspaces,
    total: Number(countRows[0]?.total_count ?? 0),
    limit,
    offset
  }
}

export const changeAdminWorkspacePlan = async (
  workspaceId: string,
  adminUser: AuthUser,
  input: AdminChangeWorkspacePlanInput,
  deps?: RealtimeServiceDependencies
): Promise<AdminChangeWorkspacePlanResult> => {
  assertAdminRole(adminUser)
  const pool = deps?.pool ?? getPool()

  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()

    const [rows] = await connection.execute<AdminWorkspacePlanRow[]>(
      `SELECT id, name, slug, plan_tier, previous_plan_tier, owner_id
       FROM workspaces
       WHERE id = ?
       LIMIT 1`,
      [workspaceId]
    )

    const existing = rows[0]
    if (!existing) {
      throw new AppError({
        statusCode: 404,
        code: 'WORKSPACE_NOT_FOUND',
        message: 'El espacio de trabajo solicitado no existe.'
      })
    }

    const currentRank = planTierRank[existing.plan_tier]
    const nextRank = planTierRank[input.planTier]
    const isDowngrade = nextRank < currentRank

    let nextPreviousPlanTier: PlanTier | null = existing.previous_plan_tier
    if (isDowngrade) {
      nextPreviousPlanTier = existing.plan_tier
    } else if (nextRank > currentRank) {
      nextPreviousPlanTier = null
    }

    await connection.execute(
      `UPDATE workspaces
       SET plan_tier = ?,
           previous_plan_tier = ?,
           updated_at = UTC_TIMESTAMP(3)
       WHERE id = ?`,
      [input.planTier, nextPreviousPlanTier, existing.id]
    )

    await insertAdminAuditLog(connection, {
      adminUserId: adminUser.id,
      actionType: 'workspace.plan_changed',
      targetType: 'workspace',
      targetId: existing.id,
      details: {
        workspaceName: existing.name,
        previousPlan: existing.plan_tier,
        newPlan: input.planTier,
        previousPlanTierStored: nextPreviousPlanTier,
        isDowngrade,
        reason: input.reason ?? null
      }
    })

    await connection.commit()

    return {
      workspaceId: existing.id,
      name: existing.name,
      planTier: input.planTier,
      previousPlanTier: nextPreviousPlanTier,
      isDowngrade
    }
  } catch (err) {
    await connection.rollback()
    throw err
  } finally {
    connection.release()
  }
}

export const deleteAdminWorkspace = async (
  workspaceId: string,
  adminUser: AuthUser,
  deps?: RealtimeServiceDependencies
): Promise<AdminDeleteWorkspaceResult> => {
  assertAdminRole(adminUser)
  const pool = deps?.pool ?? getPool()

  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()

    const [rows] = await connection.execute<IdOnlyRow[]>(
      'SELECT id FROM workspaces WHERE id = ? LIMIT 1',
      [workspaceId]
    )
    if (rows.length === 0) {
      throw new AppError({
        statusCode: 404,
        code: 'WORKSPACE_NOT_FOUND',
        message: 'El espacio de trabajo solicitado no existe.'
      })
    }

    await connection.execute('DELETE FROM workspaces WHERE id = ?', [workspaceId])

    await insertAdminAuditLog(connection, {
      adminUserId: adminUser.id,
      actionType: 'workspace.deleted',
      targetType: 'workspace',
      targetId: workspaceId,
      details: { workspaceId }
    })

    await connection.commit()

    return {
      deleted: true,
      workspaceId
    }
  } catch (err) {
    await connection.rollback()
    throw err
  } finally {
    connection.release()
  }
}

export const listAdminBoards = async (
  adminUser: AuthUser,
  query: AdminBoardsQuery,
  deps?: RealtimeServiceDependencies
): Promise<AdminBoardsListResponse> => {
  assertAdminRole(adminUser)
  const pool = deps?.pool ?? getPool()

  const limit = clampLimit(query.limit)
  const offset = clampOffset(query.offset)
  const conditions: string[] = ['1 = 1']
  const params: SqlParamValue[] = []

  if (query.q && query.q.trim().length > 0) {
    const escaped = `%${escapeLikePattern(query.q.trim())}%`
    conditions.push('(b.title LIKE ? OR w.name LIKE ?)')
    params.push(escaped, escaped)
  }

  if (query.workspaceId) {
    conditions.push('b.workspace_id = ?')
    params.push(query.workspaceId)
  }

  if (query.status === 'open') {
    conditions.push('b.is_closed = 0')
  } else if (query.status === 'closed') {
    conditions.push('b.is_closed = 1')
  }

  const whereSql = conditions.join(' AND ')

  const [countRows] = await pool.execute<NumericAggregateRow[]>(
    `SELECT COUNT(*) AS total_count
     FROM boards b
     INNER JOIN workspaces w ON w.id = b.workspace_id
     WHERE ${whereSql}
     LIMIT 1`,
    params
  )

  const [rows] = await pool.execute<AdminBoardRow[]>(
    `SELECT
       b.id,
       b.workspace_id,
       w.name AS workspace_name,
       w.plan_tier AS workspace_plan_tier,
       b.title,
       b.description,
       b.visibility,
       b.is_closed,
       b.closed_at,
       b.is_template,
       b.created_by,
       u.full_name AS creator_full_name,
       b.created_at,
       b.updated_at
     FROM boards b
     INNER JOIN workspaces w ON w.id = b.workspace_id
     LEFT JOIN users u ON u.id = b.created_by
     WHERE ${whereSql}
     ORDER BY b.updated_at DESC
     LIMIT ${limit} OFFSET ${offset}`,
    params
  )

  const boardIds = rows.map(row => row.id)
  const listsCountMap = new Map<string, number>()
  const cardsCountMap = new Map<string, number>()
  const membersCountMap = new Map<string, number>()

  if (boardIds.length > 0) {
    const placeholders = buildInPlaceholders(boardIds.length)
    const [[listAggRows], [cardAggRows], [memberAggRows]] = await Promise.all([
      pool.execute<AdminBoardAggregateRow[]>(
        `SELECT board_id, COUNT(*) AS item_count
         FROM lists
         WHERE board_id IN (${placeholders}) AND is_archived = 0
         GROUP BY board_id
         LIMIT ${boardIds.length}`,
        boardIds
      ),
      pool.execute<AdminBoardAggregateRow[]>(
        `SELECT board_id, COUNT(*) AS item_count
         FROM cards
         WHERE board_id IN (${placeholders}) AND is_archived = 0
         GROUP BY board_id
         LIMIT ${boardIds.length}`,
        boardIds
      ),
      pool.execute<AdminBoardAggregateRow[]>(
        `SELECT board_id, COUNT(*) AS item_count
         FROM board_members
         WHERE board_id IN (${placeholders})
         GROUP BY board_id
         LIMIT ${boardIds.length}`,
        boardIds
      )
    ])

    for (const row of listAggRows) {
      listsCountMap.set(row.board_id, Number(row.item_count ?? 0))
    }
    for (const row of cardAggRows) {
      cardsCountMap.set(row.board_id, Number(row.item_count ?? 0))
    }
    for (const row of memberAggRows) {
      membersCountMap.set(row.board_id, Number(row.item_count ?? 0))
    }
  }

  const boards: AdminBoardItem[] = rows.map(row => ({
    id: row.id,
    workspaceId: row.workspace_id,
    workspaceName: row.workspace_name,
    workspacePlanTier: row.workspace_plan_tier,
    title: row.title,
    description: row.description,
    visibility: row.visibility,
    isClosed: row.is_closed === 1,
    closedAt: row.closed_at ? toIsoDateString(row.closed_at) : null,
    isTemplate: row.is_template === 1,
    createdBy: row.created_by,
    creatorFullName: row.creator_full_name,
    listsCount: listsCountMap.get(row.id) ?? 0,
    cardsCount: cardsCountMap.get(row.id) ?? 0,
    membersCount: membersCountMap.get(row.id) ?? 0,
    createdAt: toIsoDateString(row.created_at),
    updatedAt: toIsoDateString(row.updated_at)
  }))

  return {
    boards,
    total: Number(countRows[0]?.total_count ?? 0),
    limit,
    offset
  }
}

export const updateAdminBoard = async (
  boardId: string,
  adminUser: AuthUser,
  input: AdminUpdateBoardInput,
  deps?: RealtimeServiceDependencies
): Promise<AdminUpdateBoardResult> => {
  assertAdminRole(adminUser)
  const pool = deps?.pool ?? getPool()

  if (input.isClosed === undefined && input.visibility === undefined && input.title === undefined) {
    throw new AppError({
      statusCode: 400,
      code: 'EMPTY_UPDATE_PAYLOAD',
      message: 'Debes especificar al menos un campo para actualizar el tablero.'
    })
  }

  let resultPayload: AdminUpdateBoardResult | null = null
  const connection = await pool.getConnection()

  try {
    await connection.beginTransaction()

    const [rows] = await connection.execute<AdminBoardLockRow[]>(
      `SELECT id, workspace_id, title, visibility, is_closed, closed_at
       FROM boards
       WHERE id = ?
       LIMIT 1`,
      [boardId]
    )

    const existing = rows[0]
    if (!existing) {
      throw new AppError({
        statusCode: 404,
        code: 'BOARD_NOT_FOUND',
        message: 'El tablero solicitado no existe.'
      })
    }

    const nextTitle = input.title !== undefined ? input.title.trim() : existing.title
    const nextVisibility = input.visibility ?? existing.visibility
    const nextIsClosed = input.isClosed !== undefined ? input.isClosed : existing.is_closed === 1
    const closedAtSql =
      input.isClosed === undefined
        ? 'closed_at'
        : nextIsClosed
          ? 'COALESCE(closed_at, UTC_TIMESTAMP(3))'
          : 'NULL'

    await connection.execute(
      `UPDATE boards
       SET title = ?,
           visibility = ?,
           is_closed = ?,
           closed_at = ${closedAtSql},
           updated_at = UTC_TIMESTAMP(3)
       WHERE id = ?`,
      [nextTitle, nextVisibility, nextIsClosed ? 1 : 0, existing.id]
    )

    await insertAdminAuditLog(connection, {
      adminUserId: adminUser.id,
      actionType: 'board.updated',
      targetType: 'board',
      targetId: existing.id,
      details: {
        previousTitle: existing.title,
        nextTitle,
        previousVisibility: existing.visibility,
        nextVisibility,
        previousIsClosed: existing.is_closed === 1,
        nextIsClosed
      }
    })

    await connection.commit()

    const closedAtIso =
      input.isClosed === undefined
        ? existing.closed_at
          ? toIsoDateString(existing.closed_at)
          : null
        : nextIsClosed
          ? existing.closed_at
            ? toIsoDateString(existing.closed_at)
            : new Date().toISOString()
          : null

    resultPayload = {
      id: existing.id,
      workspaceId: existing.workspace_id,
      title: nextTitle,
      visibility: nextVisibility,
      isClosed: nextIsClosed,
      closedAt: closedAtIso
    }
  } catch (err) {
    await connection.rollback()
    throw err
  } finally {
    connection.release()
  }

  emitBoardUpdate({
    boardId,
    entity: 'board',
    action: input.isClosed !== undefined ? (input.isClosed ? 'archived' : 'restored') : 'updated',
    entityId: boardId,
    actorId: adminUser.id,
    timestamp: new Date().toISOString()
  })

  return resultPayload
}

export const listAdminAuditLogs = async (
  adminUser: AuthUser,
  query: AdminAuditLogsQuery,
  deps?: RealtimeServiceDependencies
): Promise<AdminAuditLogsListResponse> => {
  assertAdminRole(adminUser)
  const pool = deps?.pool ?? getPool()

  const limit = clampLimit(query.limit, defaultAuditLogsLimit)
  const offset = clampOffset(query.offset)
  const conditions: string[] = ['1 = 1']
  const params: SqlParamValue[] = []

  if (query.actionType && query.actionType.trim().length > 0) {
    conditions.push('al.action_type = ?')
    params.push(query.actionType.trim())
  }

  if (query.adminUserId) {
    conditions.push('al.admin_user_id = ?')
    params.push(query.adminUserId)
  }

  if (query.targetType && query.targetType.trim().length > 0) {
    conditions.push('al.target_type = ?')
    params.push(query.targetType.trim())
  }

  const whereSql = conditions.join(' AND ')

  const [countRows] = await pool.execute<NumericAggregateRow[]>(
    `SELECT COUNT(*) AS total_count
     FROM admin_audit_logs al
     WHERE ${whereSql}
     LIMIT 1`,
    params
  )

  const [rows] = await pool.execute<AdminAuditLogRow[]>(
    `SELECT
       al.id,
       al.admin_user_id,
       u.email AS admin_email,
       u.full_name AS admin_full_name,
       al.action_type,
       al.target_type,
       al.target_id,
       al.details_json,
       al.created_at
     FROM admin_audit_logs al
     LEFT JOIN users u ON u.id = al.admin_user_id
     WHERE ${whereSql}
     ORDER BY al.created_at DESC
     LIMIT ${limit} OFFSET ${offset}`,
    params
  )

  const logs: AdminAuditLogItem[] = rows.map(row => ({
    id: row.id,
    adminUserId: row.admin_user_id,
    adminEmail: row.admin_email,
    adminFullName: row.admin_full_name,
    actionType: row.action_type,
    targetType: row.target_type,
    targetId: row.target_id,
    details: parseAuditDetails(row.details_json),
    createdAt: toIsoDateString(row.created_at)
  }))

  return {
    logs,
    total: Number(countRows[0]?.total_count ?? 0),
    limit,
    offset
  }
}
