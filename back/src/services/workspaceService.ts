import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import type { ResultSetHeader } from 'mysql2/promise'
import { loadAppConfig } from '@/config/env'
import { getPool } from '@/db/pool'
import { toIsoDateString } from '@/services/authService'
import { sendWorkspaceInvitationEmail } from '@/services/emailService'
import { evaluateFeatureAccess, evaluateQuotaAccess, getPlanLimits } from '@/services/planService'
import type { AuthUser } from '@/types/auth'
import type { WorkspaceRole } from '@/types/db'
import type {
  AcceptWorkspaceInvitationResult,
  AssignBoardCollectionInput,
  BoardBackgroundCleanupRow,
  BoardCollectionRow,
  CollectionBoardLinkRow,
  CreateCollectionInput,
  CreateWorkspaceInput,
  CreateWorkspaceInvitationInput,
  CreateWorkspaceInvitationResult,
  QueryExecutor,
  SqlParamValue,
  UpdateCollectionInput,
  UpdateWorkspaceInput,
  WorkspaceBoardListRow,
  WorkspaceBoardSummary,
  WorkspaceCollectionItem,
  WorkspaceCollectionsResponse,
  WorkspaceCountResultRow,
  WorkspaceDetailResponse,
  WorkspaceGroupedCountRow,
  WorkspaceInvitationAcceptRow,
  WorkspaceInvitationItem,
  WorkspaceInvitationRole,
  WorkspaceInvitationRow,
  WorkspaceListItem,
  WorkspaceListRow,
  WorkspaceMemberItem,
  WorkspaceMemberRow,
  WorkspaceServiceDependencies
} from '@/types/workspace'
import { assertBoardWriteAccess, assertWorkspaceAccess } from '@/utils/accessControl'
import { recordActivityLog } from '@/utils/activityLogger'
import { AppError } from '@/utils/appError'
import {
  buildSlugBase,
  generateOpaqueToken,
  hashTokenSha256,
  normalizeEmail
} from '@/utils/security'

const invitationExpiryDays = 7
const backgroundUrlPrefix = '/api/uploads/backgrounds/'
const safeBackgroundFileRegex =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/i

const isDuplicateEntryError = (err: unknown): boolean => {
  if (typeof err !== 'object' || err === null) {
    return false
  }
  const code = (err as { code?: unknown }).code
  return code === 'ER_DUP_ENTRY'
}

const mapBoardListRow = (row: WorkspaceBoardListRow): WorkspaceBoardSummary => ({
  id: row.id,
  workspaceId: row.workspace_id,
  collectionId: row.collection_id,
  title: row.title,
  description: row.description,
  visibility: row.visibility,
  backgroundType: row.background_type,
  backgroundValue: row.background_value,
  isClosed: row.is_closed === 1,
  isTemplate: row.is_template === 1,
  isStarred: row.is_starred === 1,
  updatedAt: toIsoDateString(row.updated_at)
})

const mapMemberRow = (row: WorkspaceMemberRow): WorkspaceMemberItem => ({
  userId: row.user_id,
  email: row.email,
  username: row.username,
  fullName: row.full_name,
  avatarUrl: row.avatar_url,
  role: row.role,
  joinedAt: toIsoDateString(row.joined_at)
})

const mapInvitationRow = (row: WorkspaceInvitationRow): WorkspaceInvitationItem => ({
  id: row.id,
  workspaceId: row.workspace_id,
  email: row.email.length > 0 ? row.email : null,
  role: row.role,
  invitedBy: row.invited_by,
  expiresAt: toIsoDateString(row.expires_at),
  createdAt: toIsoDateString(row.created_at)
})

const generateUniqueWorkspaceSlug = async (
  name: string,
  executor: QueryExecutor
): Promise<string> => {
  const baseSlug = buildSlugBase(name)
  const [existingRows] = await executor.execute<WorkspaceCountResultRow[]>(
    'SELECT COUNT(*) AS total FROM workspaces WHERE slug = ?',
    [baseSlug]
  )

  if (Number(existingRows[0]?.total ?? 0) === 0) {
    return baseSlug
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = `${baseSlug}-${crypto.randomBytes(3).toString('hex')}`
    const [collisionRows] = await executor.execute<WorkspaceCountResultRow[]>(
      'SELECT COUNT(*) AS total FROM workspaces WHERE slug = ?',
      [candidate]
    )
    if (Number(collisionRows[0]?.total ?? 0) === 0) {
      return candidate
    }
  }

  return `${baseSlug}-${crypto.randomUUID().slice(0, 8)}`
}

const cleanupLocalBackgroundFile = async (
  backgroundValue: string,
  uploadDir: string
): Promise<void> => {
  if (!backgroundValue.startsWith(backgroundUrlPrefix)) {
    return
  }

  const filename = backgroundValue.slice(backgroundUrlPrefix.length)
  if (!safeBackgroundFileRegex.test(filename)) {
    return
  }

  const backgroundsRoot = path.resolve(uploadDir, 'backgrounds')
  const filePath = path.resolve(backgroundsRoot, filename)
  if (!filePath.startsWith(`${backgroundsRoot}${path.sep}`)) {
    return
  }

  await fs.unlink(filePath).catch(() => undefined)
}

const fetchCollectionsWithBoardIds = async (
  workspaceIds: string[],
  executor: QueryExecutor
): Promise<Map<string, WorkspaceCollectionItem[]>> => {
  const grouped = new Map<string, WorkspaceCollectionItem[]>()
  if (workspaceIds.length === 0) {
    return grouped
  }

  const placeholders = workspaceIds.map(() => '?').join(', ')
  const [collectionRows] = await executor.execute<BoardCollectionRow[]>(
    `SELECT id, workspace_id, name, color, created_by, created_at
     FROM board_collections
     WHERE workspace_id IN (${placeholders})
     ORDER BY name ASC`,
    workspaceIds
  )

  const [boardLinkRows] = await executor.execute<CollectionBoardLinkRow[]>(
    `SELECT id, collection_id
     FROM boards
     WHERE workspace_id IN (${placeholders})
       AND collection_id IS NOT NULL
       AND is_closed = 0`,
    workspaceIds
  )

  const boardIdsByCollection = new Map<string, string[]>()
  for (const link of boardLinkRows) {
    if (!link.collection_id) {
      continue
    }
    const existing = boardIdsByCollection.get(link.collection_id) ?? []
    existing.push(link.id)
    boardIdsByCollection.set(link.collection_id, existing)
  }

  for (const row of collectionRows) {
    const items = grouped.get(row.workspace_id) ?? []
    items.push({
      id: row.id,
      workspaceId: row.workspace_id,
      name: row.name,
      color: row.color,
      createdBy: row.created_by,
      createdAt: toIsoDateString(row.created_at),
      boardIds: boardIdsByCollection.get(row.id) ?? []
    })
    grouped.set(row.workspace_id, items)
  }

  return grouped
}

const countWorkspaceOwners = async (
  workspaceId: string,
  executor: QueryExecutor
): Promise<number> => {
  const [rows] = await executor.execute<WorkspaceCountResultRow[]>(
    `SELECT COUNT(*) AS total
     FROM workspace_members
     WHERE workspace_id = ? AND role = 'owner'`,
    [workspaceId]
  )
  return Number(rows[0]?.total ?? 0)
}

export const listUserWorkspaces = async (
  user: AuthUser,
  deps?: WorkspaceServiceDependencies
): Promise<WorkspaceListItem[]> => {
  const pool = deps?.pool ?? getPool()
  const [workspaceRows] = await pool.execute<WorkspaceListRow[]>(
    `SELECT
       w.id,
       w.name,
       w.slug,
       w.description,
       w.visibility,
       w.who_can_create_boards,
       w.plan_tier,
       w.previous_plan_tier,
       w.owner_id,
       wm.role AS user_role,
       w.created_at,
       w.updated_at
     FROM workspaces w
     INNER JOIN workspace_members wm
       ON wm.workspace_id = w.id AND wm.user_id = ?
     ORDER BY w.name ASC
     LIMIT 100`,
    [user.id]
  )

  if (workspaceRows.length === 0) {
    return []
  }

  const workspaceIds = workspaceRows.map(row => row.id)
  const placeholders = workspaceIds.map(() => '?').join(', ')

  const [memberCountRows] = await pool.execute<WorkspaceGroupedCountRow[]>(
    `SELECT workspace_id, COUNT(*) AS total
     FROM workspace_members
     WHERE workspace_id IN (${placeholders})
     GROUP BY workspace_id`,
    workspaceIds
  )

  const [boardCountRows] = await pool.execute<WorkspaceGroupedCountRow[]>(
    `SELECT workspace_id, COUNT(*) AS total
     FROM boards
     WHERE workspace_id IN (${placeholders}) AND is_closed = 0
     GROUP BY workspace_id`,
    workspaceIds
  )

  const [boardRows] = await pool.execute<WorkspaceBoardListRow[]>(
    `SELECT
       b.id,
       b.workspace_id,
       b.collection_id,
       b.title,
       b.description,
       b.visibility,
       b.background_type,
       b.background_value,
       b.is_closed,
       b.is_template,
       (bs.board_id IS NOT NULL) AS is_starred,
       b.updated_at
     FROM boards b
     INNER JOIN workspace_members wm
       ON wm.workspace_id = b.workspace_id AND wm.user_id = ?
     LEFT JOIN board_members bm
       ON bm.board_id = b.id AND bm.user_id = ?
     LEFT JOIN board_stars bs
       ON bs.board_id = b.id AND bs.user_id = ?
     WHERE b.workspace_id IN (${placeholders})
       AND b.is_closed = 0
       AND (
         b.visibility IN ('workspace', 'public')
         OR bm.user_id IS NOT NULL
         OR wm.role IN ('owner', 'admin')
         OR ? = 'admin'
       )
     ORDER BY (bs.board_id IS NOT NULL) DESC, b.updated_at DESC, b.title ASC
     LIMIT 500`,
    [user.id, user.id, user.id, ...workspaceIds, user.role]
  )

  const collectionsByWorkspace = await fetchCollectionsWithBoardIds(workspaceIds, pool)

  const membersCountMap = new Map<string, number>()
  for (const row of memberCountRows) {
    membersCountMap.set(row.workspace_id, Number(row.total))
  }

  const openBoardsCountMap = new Map<string, number>()
  for (const row of boardCountRows) {
    openBoardsCountMap.set(row.workspace_id, Number(row.total))
  }

  const boardsByWorkspace = new Map<string, WorkspaceBoardSummary[]>()
  for (const row of boardRows) {
    const list = boardsByWorkspace.get(row.workspace_id) ?? []
    list.push(mapBoardListRow(row))
    boardsByWorkspace.set(row.workspace_id, list)
  }

  return workspaceRows.map(row => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    visibility: row.visibility,
    whoCanCreateBoards: row.who_can_create_boards,
    planTier: row.plan_tier,
    previousPlanTier: row.previous_plan_tier,
    ownerId: row.owner_id,
    userRole: row.user_role,
    membersCount: membersCountMap.get(row.id) ?? 0,
    openBoardsCount: openBoardsCountMap.get(row.id) ?? 0,
    collections: collectionsByWorkspace.get(row.id) ?? [],
    boards: boardsByWorkspace.get(row.id) ?? [],
    createdAt: toIsoDateString(row.created_at),
    updatedAt: toIsoDateString(row.updated_at)
  }))
}

export const getWorkspaceDetail = async (
  workspaceId: string,
  user: AuthUser,
  deps?: WorkspaceServiceDependencies
): Promise<WorkspaceDetailResponse> => {
  const pool = deps?.pool ?? getPool()
  const access = await assertWorkspaceAccess(workspaceId, user, undefined, pool)

  const [memberRows] = await pool.execute<WorkspaceMemberRow[]>(
    `SELECT
       wm.user_id,
       u.email,
       u.username,
       u.full_name,
       u.avatar_url,
       wm.role,
       wm.joined_at
     FROM workspace_members wm
     INNER JOIN users u ON u.id = wm.user_id
     WHERE wm.workspace_id = ?
     ORDER BY FIELD(wm.role, 'owner', 'admin', 'member', 'guest'), u.full_name ASC`,
    [workspaceId]
  )

  const [invitationRows] = await pool.execute<WorkspaceInvitationRow[]>(
    `SELECT id, workspace_id, email, role, invited_by, expires_at, accepted_at, revoked_at, created_at
     FROM workspace_invitations
     WHERE workspace_id = ?
       AND accepted_at IS NULL
       AND revoked_at IS NULL
       AND expires_at > UTC_TIMESTAMP(3)
     ORDER BY created_at DESC`,
    [workspaceId]
  )

  const [openBoardCountRows] = await pool.execute<WorkspaceCountResultRow[]>(
    `SELECT COUNT(*) AS total
     FROM boards
     WHERE workspace_id = ? AND is_closed = 0`,
    [workspaceId]
  )

  const [boardRows] = await pool.execute<WorkspaceBoardListRow[]>(
    `SELECT
       b.id,
       b.workspace_id,
       b.collection_id,
       b.title,
       b.description,
       b.visibility,
       b.background_type,
       b.background_value,
       b.is_closed,
       b.is_template,
       (bs.board_id IS NOT NULL) AS is_starred,
       b.updated_at
     FROM boards b
     LEFT JOIN board_members bm
       ON bm.board_id = b.id AND bm.user_id = ?
     LEFT JOIN board_stars bs
       ON bs.board_id = b.id AND bs.user_id = ?
     WHERE b.workspace_id = ?
       AND b.is_closed = 0
       AND (
         b.visibility IN ('workspace', 'public')
         OR bm.user_id IS NOT NULL
         OR ? = 1
       )
     ORDER BY (bs.board_id IS NOT NULL) DESC, b.updated_at DESC, b.title ASC
     LIMIT 500`,
    [user.id, user.id, workspaceId, access.canManageWorkspace ? 1 : 0]
  )

  const collectionsMap = await fetchCollectionsWithBoardIds([workspaceId], pool)
  const collections = collectionsMap.get(workspaceId) ?? []
  const collectionsAccess = evaluateFeatureAccess(access.workspace.planTier, 'boardCollections', {
    previousPlanTier: access.workspace.previousPlanTier,
    hasExistingData: collections.length > 0
  })

  const openBoardsCount = Number(openBoardCountRows[0]?.total ?? 0)
  const membersCount = memberRows.length
  const pendingInvitationsCount = invitationRows.length
  const collaboratorsCount = membersCount + pendingInvitationsCount

  return {
    id: access.workspace.id,
    name: access.workspace.name,
    slug: access.workspace.slug,
    description: access.workspace.description,
    visibility: access.workspace.visibility,
    whoCanCreateBoards: access.workspace.whoCanCreateBoards,
    planTier: access.workspace.planTier,
    previousPlanTier: access.workspace.previousPlanTier,
    ownerId: access.workspace.ownerId,
    userRole: access.workspaceRole,
    canManageWorkspace: access.canManageWorkspace,
    canCreateBoards: access.canCreateBoards,
    members: memberRows.map(mapMemberRow),
    pendingInvitations: invitationRows.map(mapInvitationRow),
    collections: collectionsAccess.allowed || collectionsAccess.readOnly ? collections : [],
    collectionsReadOnly: collectionsAccess.readOnly,
    boards: boardRows.map(mapBoardListRow),
    quota: {
      planTier: access.workspace.planTier,
      limits: getPlanLimits(access.workspace.planTier),
      openBoardsCount,
      membersCount,
      pendingInvitationsCount,
      collaboratorsCount,
      boardsQuota: evaluateQuotaAccess(access.workspace.planTier, 'boards', openBoardsCount, 0),
      collaboratorsQuota: evaluateQuotaAccess(
        access.workspace.planTier,
        'collaborators',
        collaboratorsCount,
        0
      )
    },
    createdAt: access.workspace.createdAt,
    updatedAt: access.workspace.updatedAt
  }
}

export const createWorkspace = async (
  user: AuthUser,
  input: CreateWorkspaceInput,
  deps?: WorkspaceServiceDependencies
): Promise<WorkspaceDetailResponse> => {
  const pool = deps?.pool ?? getPool()
  const connection = await pool.getConnection()
  const workspaceId = crypto.randomUUID()

  try {
    await connection.beginTransaction()

    const slug = await generateUniqueWorkspaceSlug(input.name, connection)
    const visibility = input.visibility ?? 'private'
    const whoCanCreateBoards = input.whoCanCreateBoards ?? 'any_member'

    await connection.execute(
      `INSERT INTO workspaces (
         id,
         name,
         slug,
         description,
         visibility,
         who_can_create_boards,
         plan_tier,
         owner_id,
         created_at,
         updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, 'free', ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [
        workspaceId,
        input.name.trim(),
        slug,
        input.description ?? null,
        visibility,
        whoCanCreateBoards,
        user.id
      ]
    )

    await connection.execute(
      `INSERT INTO workspace_members (workspace_id, user_id, role, joined_at)
       VALUES (?, ?, 'owner', UTC_TIMESTAMP(3))`,
      [workspaceId, user.id]
    )

    await recordActivityLog(
      {
        workspaceId,
        actorId: user.id,
        actionType: 'workspace.created',
        summary: `${user.fullName} creó el espacio de trabajo "${input.name.trim()}".`,
        metadata: { slug, visibility }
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

  return getWorkspaceDetail(workspaceId, user, deps)
}

export const updateWorkspace = async (
  workspaceId: string,
  user: AuthUser,
  input: UpdateWorkspaceInput,
  deps?: WorkspaceServiceDependencies
): Promise<WorkspaceDetailResponse> => {
  const pool = deps?.pool ?? getPool()
  await assertWorkspaceAccess(workspaceId, user, { allowedRoles: ['owner', 'admin'] }, pool)

  const fields: string[] = []
  const values: SqlParamValue[] = []

  if (input.name !== undefined) {
    fields.push('name = ?')
    values.push(input.name.trim())
  }
  if (input.description !== undefined) {
    fields.push('description = ?')
    values.push(input.description)
  }
  if (input.visibility !== undefined) {
    fields.push('visibility = ?')
    values.push(input.visibility)
  }
  if (input.whoCanCreateBoards !== undefined) {
    fields.push('who_can_create_boards = ?')
    values.push(input.whoCanCreateBoards)
  }

  if (fields.length > 0) {
    fields.push('updated_at = UTC_TIMESTAMP(3)')
    values.push(workspaceId)

    await pool.execute(`UPDATE workspaces SET ${fields.join(', ')} WHERE id = ?`, values)

    await recordActivityLog(
      {
        workspaceId,
        actorId: user.id,
        actionType: 'workspace.updated',
        summary: `${user.fullName} actualizó la configuración del espacio de trabajo.`,
        metadata: {
          updatedFields: Object.keys(input)
        }
      },
      pool
    )
  }

  return getWorkspaceDetail(workspaceId, user, deps)
}

export const deleteWorkspace = async (
  workspaceId: string,
  user: AuthUser,
  deps?: WorkspaceServiceDependencies
): Promise<void> => {
  const pool = deps?.pool ?? getPool()
  const config = deps?.config ?? loadAppConfig()
  await assertWorkspaceAccess(workspaceId, user, { allowedRoles: ['owner'] }, pool)

  const [bgRows] = await pool.execute<BoardBackgroundCleanupRow[]>(
    `SELECT background_value
     FROM boards
     WHERE workspace_id = ? AND background_type = 'image'`,
    [workspaceId]
  )

  const [result] = await pool.execute<ResultSetHeader>('DELETE FROM workspaces WHERE id = ?', [
    workspaceId
  ])

  if (result.affectedRows === 0) {
    throw new AppError({
      statusCode: 404,
      code: 'WORKSPACE_NOT_FOUND',
      message: 'El espacio de trabajo solicitado no existe.'
    })
  }

  for (const row of bgRows) {
    await cleanupLocalBackgroundFile(row.background_value, config.uploadDir)
  }
}

export const listWorkspaceMembers = async (
  workspaceId: string,
  user: AuthUser,
  deps?: WorkspaceServiceDependencies
): Promise<WorkspaceMemberItem[]> => {
  const pool = deps?.pool ?? getPool()
  await assertWorkspaceAccess(workspaceId, user, undefined, pool)

  const [rows] = await pool.execute<WorkspaceMemberRow[]>(
    `SELECT
       wm.user_id,
       u.email,
       u.username,
       u.full_name,
       u.avatar_url,
       wm.role,
       wm.joined_at
     FROM workspace_members wm
     INNER JOIN users u ON u.id = wm.user_id
     WHERE wm.workspace_id = ?
     ORDER BY FIELD(wm.role, 'owner', 'admin', 'member', 'guest'), u.full_name ASC`,
    [workspaceId]
  )

  return rows.map(mapMemberRow)
}

export const createWorkspaceInvitation = async (
  workspaceId: string,
  user: AuthUser,
  input: CreateWorkspaceInvitationInput,
  deps?: WorkspaceServiceDependencies
): Promise<CreateWorkspaceInvitationResult> => {
  const pool = deps?.pool ?? getPool()
  const config = deps?.config ?? loadAppConfig()
  const access = await assertWorkspaceAccess(
    workspaceId,
    user,
    { allowedRoles: ['owner', 'admin'] },
    pool
  )

  const normalizedEmail = input.email ? normalizeEmail(input.email) : ''
  const role: WorkspaceInvitationRole = input.role ?? 'member'

  if (normalizedEmail.length > 0) {
    const [existingMemberRows] = await pool.execute<WorkspaceCountResultRow[]>(
      `SELECT COUNT(*) AS total
       FROM workspace_members wm
       INNER JOIN users u ON u.id = wm.user_id
       WHERE wm.workspace_id = ? AND u.email = ?`,
      [workspaceId, normalizedEmail]
    )

    if (Number(existingMemberRows[0]?.total ?? 0) > 0) {
      throw new AppError({
        statusCode: 409,
        code: 'ALREADY_WORKSPACE_MEMBER',
        message: 'Este usuario ya forma parte del espacio de trabajo.'
      })
    }
  }

  const [membersCountRows] = await pool.execute<WorkspaceCountResultRow[]>(
    'SELECT COUNT(*) AS total FROM workspace_members WHERE workspace_id = ?',
    [workspaceId]
  )
  const [pendingInvitesRows] = await pool.execute<WorkspaceCountResultRow[]>(
    `SELECT COUNT(*) AS total
     FROM workspace_invitations
     WHERE workspace_id = ?
       AND accepted_at IS NULL
       AND revoked_at IS NULL
       AND expires_at > UTC_TIMESTAMP(3)`,
    [workspaceId]
  )

  const currentCollaborators =
    Number(membersCountRows[0]?.total ?? 0) + Number(pendingInvitesRows[0]?.total ?? 0)
  const quota = evaluateQuotaAccess(
    access.workspace.planTier,
    'collaborators',
    currentCollaborators,
    1
  )

  if (!quota.allowed) {
    throw new AppError({
      statusCode: 403,
      code: 'PLAN_UPGRADE_REQUIRED',
      message: quota.reason,
      requiredPlan: quota.requiredPlan ?? 'standard'
    })
  }

  const invitationId = crypto.randomUUID()
  const rawToken = generateOpaqueToken(32)
  const tokenHash = hashTokenSha256(rawToken)

  await pool.execute(
    `INSERT INTO workspace_invitations (
       id,
       workspace_id,
       email,
       token_hash,
       role,
       invited_by,
       expires_at,
       created_at
     ) VALUES (?, ?, ?, ?, ?, ?, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL ? DAY), UTC_TIMESTAMP(3))`,
    [invitationId, workspaceId, normalizedEmail, tokenHash, role, user.id, invitationExpiryDays]
  )

  const [createdRows] = await pool.execute<WorkspaceInvitationRow[]>(
    `SELECT id, workspace_id, email, role, invited_by, expires_at, accepted_at, revoked_at, created_at
     FROM workspace_invitations
     WHERE id = ?
     LIMIT 1`,
    [invitationId]
  )

  const primaryOrigin = config.corsOrigins[0] ?? 'http://localhost:5173'
  const inviteUrl = `${primaryOrigin.replace(/\/+$/, '')}/invitations/accept?token=${encodeURIComponent(rawToken)}`

  let emailSent = false
  if (normalizedEmail.length > 0) {
    const emailResult = await sendWorkspaceInvitationEmail(
      {
        to: normalizedEmail,
        workspaceName: access.workspace.name,
        inviterName: user.fullName,
        role,
        inviteUrl,
        expiresDays: invitationExpiryDays
      },
      { config, pool }
    )
    emailSent = emailResult.status === 'sent' || emailResult.status === 'dev_captured'
  }

  await recordActivityLog(
    {
      workspaceId,
      actorId: user.id,
      actionType: 'workspace.invitation_created',
      summary:
        normalizedEmail.length > 0
          ? `${user.fullName} invitó a ${normalizedEmail} al espacio de trabajo.`
          : `${user.fullName} generó un enlace de invitación al espacio de trabajo.`,
      metadata: {
        invitationId,
        role,
        hasEmail: normalizedEmail.length > 0
      }
    },
    pool
  )

  const createdRow = createdRows[0]
  const invitationItem: WorkspaceInvitationItem = createdRow
    ? mapInvitationRow(createdRow)
    : {
        id: invitationId,
        workspaceId,
        email: normalizedEmail.length > 0 ? normalizedEmail : null,
        role,
        invitedBy: user.id,
        expiresAt: new Date(Date.now() + invitationExpiryDays * 24 * 60 * 60 * 1000).toISOString(),
        createdAt: new Date().toISOString()
      }

  return {
    invitation: invitationItem,
    inviteToken: rawToken,
    inviteUrl,
    emailSent
  }
}

export const revokeWorkspaceInvitation = async (
  workspaceId: string,
  invitationId: string,
  user: AuthUser,
  deps?: WorkspaceServiceDependencies
): Promise<void> => {
  const pool = deps?.pool ?? getPool()
  await assertWorkspaceAccess(workspaceId, user, { allowedRoles: ['owner', 'admin'] }, pool)

  const [result] = await pool.execute<ResultSetHeader>(
    `UPDATE workspace_invitations
     SET revoked_at = UTC_TIMESTAMP(3)
     WHERE id = ?
       AND workspace_id = ?
       AND revoked_at IS NULL
       AND accepted_at IS NULL`,
    [invitationId, workspaceId]
  )

  if (result.affectedRows === 0) {
    throw new AppError({
      statusCode: 404,
      code: 'INVITATION_NOT_FOUND',
      message: 'La invitación pendiente no existe o ya fue procesada.'
    })
  }

  await recordActivityLog(
    {
      workspaceId,
      actorId: user.id,
      actionType: 'workspace.invitation_revoked',
      summary: `${user.fullName} revocó una invitación pendiente del espacio de trabajo.`,
      metadata: { invitationId }
    },
    pool
  )
}

export const acceptWorkspaceInvitation = async (
  rawToken: string,
  user: AuthUser,
  deps?: WorkspaceServiceDependencies
): Promise<AcceptWorkspaceInvitationResult> => {
  const pool = deps?.pool ?? getPool()
  const tokenHash = hashTokenSha256(rawToken)
  const connection = await pool.getConnection()

  try {
    await connection.beginTransaction()

    const [inviteRows] = await connection.execute<WorkspaceInvitationAcceptRow[]>(
      `SELECT
         wi.id,
         wi.workspace_id,
         wi.email,
         wi.role,
         wi.invited_by,
         wi.expires_at,
         wi.accepted_at,
         wi.revoked_at,
         wi.created_at,
         w.name AS workspace_name,
         w.plan_tier
       FROM workspace_invitations wi
       INNER JOIN workspaces w ON w.id = wi.workspace_id
       WHERE wi.token_hash = ?
         AND wi.accepted_at IS NULL
         AND wi.revoked_at IS NULL
         AND wi.expires_at > UTC_TIMESTAMP(3)
       LIMIT 1
       FOR UPDATE`,
      [tokenHash]
    )

    const invitation = inviteRows[0]
    if (!invitation) {
      throw new AppError({
        statusCode: 400,
        code: 'INVALID_OR_EXPIRED_INVITATION',
        message: 'La invitación no es válida, ya fue utilizada o ha expirado.'
      })
    }

    const [existingMemberRows] = await connection.execute<WorkspaceCountResultRow[]>(
      `SELECT COUNT(*) AS total
       FROM workspace_members
       WHERE workspace_id = ? AND user_id = ?`,
      [invitation.workspace_id, user.id]
    )

    if (Number(existingMemberRows[0]?.total ?? 0) > 0) {
      throw new AppError({
        statusCode: 409,
        code: 'ALREADY_WORKSPACE_MEMBER',
        message: 'Ya eres miembro de este espacio de trabajo.'
      })
    }

    const [membersCountRows] = await connection.execute<WorkspaceCountResultRow[]>(
      'SELECT COUNT(*) AS total FROM workspace_members WHERE workspace_id = ?',
      [invitation.workspace_id]
    )

    const currentMembers = Number(membersCountRows[0]?.total ?? 0)
    const quota = evaluateQuotaAccess(invitation.plan_tier, 'collaborators', currentMembers, 1)

    if (!quota.allowed) {
      throw new AppError({
        statusCode: 403,
        code: 'PLAN_UPGRADE_REQUIRED',
        message: quota.reason,
        requiredPlan: quota.requiredPlan ?? 'standard'
      })
    }

    await connection.execute(
      `UPDATE workspace_invitations
       SET accepted_at = UTC_TIMESTAMP(3)
       WHERE id = ? AND accepted_at IS NULL AND revoked_at IS NULL`,
      [invitation.id]
    )

    await connection.execute(
      `INSERT INTO workspace_members (workspace_id, user_id, role, joined_at)
       VALUES (?, ?, ?, UTC_TIMESTAMP(3))`,
      [invitation.workspace_id, user.id, invitation.role]
    )

    await recordActivityLog(
      {
        workspaceId: invitation.workspace_id,
        actorId: user.id,
        actionType: 'workspace.invitation_accepted',
        summary: `${user.fullName} se unió al espacio de trabajo "${invitation.workspace_name}".`,
        metadata: {
          invitationId: invitation.id,
          role: invitation.role
        }
      },
      connection
    )

    await connection.commit()

    return {
      workspaceId: invitation.workspace_id,
      workspaceName: invitation.workspace_name,
      role: invitation.role,
      joinedAt: new Date().toISOString()
    }
  } catch (err) {
    await connection.rollback()
    throw err
  } finally {
    connection.release()
  }
}

export const updateWorkspaceMemberRole = async (
  workspaceId: string,
  memberUserId: string,
  newRole: WorkspaceInvitationRole,
  user: AuthUser,
  deps?: WorkspaceServiceDependencies
): Promise<WorkspaceMemberItem> => {
  const pool = deps?.pool ?? getPool()
  const access = await assertWorkspaceAccess(
    workspaceId,
    user,
    { allowedRoles: ['owner', 'admin'] },
    pool
  )

  const [targetRows] = await pool.execute<WorkspaceMemberRow[]>(
    `SELECT
       wm.user_id,
       u.email,
       u.username,
       u.full_name,
       u.avatar_url,
       wm.role,
       wm.joined_at
     FROM workspace_members wm
     INNER JOIN users u ON u.id = wm.user_id
     WHERE wm.workspace_id = ? AND wm.user_id = ?
     LIMIT 1`,
    [workspaceId, memberUserId]
  )

  const target = targetRows[0]
  if (!target) {
    throw new AppError({
      statusCode: 404,
      code: 'WORKSPACE_MEMBER_NOT_FOUND',
      message: 'El miembro especificado no pertenece a este espacio de trabajo.'
    })
  }

  if (target.role === 'owner') {
    if (access.workspaceRole !== 'owner' && !access.isGlobalAdmin) {
      throw new AppError({
        statusCode: 403,
        code: 'WORKSPACE_FORBIDDEN',
        message: 'Solo un propietario puede modificar el rol de otro propietario.'
      })
    }

    const ownersCount = await countWorkspaceOwners(workspaceId, pool)
    if (ownersCount <= 1) {
      throw new AppError({
        statusCode: 409,
        code: 'LAST_OWNER_PROTECTED',
        message: 'No puedes degradar al último propietario del espacio de trabajo.'
      })
    }
  }

  await pool.execute(
    'UPDATE workspace_members SET role = ? WHERE workspace_id = ? AND user_id = ?',
    [newRole, workspaceId, memberUserId]
  )

  await recordActivityLog(
    {
      workspaceId,
      actorId: user.id,
      actionType: 'workspace.member_role_updated',
      summary: `${user.fullName} cambió el rol de ${target.full_name} a ${newRole}.`,
      metadata: {
        targetUserId: memberUserId,
        previousRole: target.role,
        nextRole: newRole
      }
    },
    pool
  )

  return {
    ...mapMemberRow(target),
    role: newRole
  }
}

export const removeWorkspaceMember = async (
  workspaceId: string,
  memberUserId: string,
  user: AuthUser,
  deps?: WorkspaceServiceDependencies
): Promise<void> => {
  const pool = deps?.pool ?? getPool()
  const access = await assertWorkspaceAccess(workspaceId, user, undefined, pool)
  const isSelfRemoval = user.id === memberUserId

  if (!isSelfRemoval && !access.canManageWorkspace) {
    throw new AppError({
      statusCode: 403,
      code: 'WORKSPACE_FORBIDDEN',
      message: 'No tienes permisos para retirar miembros de este espacio de trabajo.'
    })
  }

  const [targetRows] = await pool.execute<WorkspaceMemberRow[]>(
    `SELECT
       wm.user_id,
       u.email,
       u.username,
       u.full_name,
       u.avatar_url,
       wm.role,
       wm.joined_at
     FROM workspace_members wm
     INNER JOIN users u ON u.id = wm.user_id
     WHERE wm.workspace_id = ? AND wm.user_id = ?
     LIMIT 1`,
    [workspaceId, memberUserId]
  )

  const target = targetRows[0]
  if (!target) {
    throw new AppError({
      statusCode: 404,
      code: 'WORKSPACE_MEMBER_NOT_FOUND',
      message: 'El miembro especificado no pertenece a este espacio de trabajo.'
    })
  }

  if (target.role === 'owner') {
    if (!isSelfRemoval && access.workspaceRole !== 'owner' && !access.isGlobalAdmin) {
      throw new AppError({
        statusCode: 403,
        code: 'WORKSPACE_FORBIDDEN',
        message: 'Solo un propietario puede retirar a otro propietario del espacio de trabajo.'
      })
    }

    const ownersCount = await countWorkspaceOwners(workspaceId, pool)
    if (ownersCount <= 1) {
      throw new AppError({
        statusCode: 409,
        code: 'LAST_OWNER_PROTECTED',
        message: 'No puedes eliminar al último propietario del espacio de trabajo.'
      })
    }
  }

  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()

    await connection.execute(
      'DELETE FROM workspace_members WHERE workspace_id = ? AND user_id = ?',
      [workspaceId, memberUserId]
    )

    await connection.execute(
      `DELETE bm
       FROM board_members bm
       INNER JOIN boards b ON b.id = bm.board_id
       WHERE b.workspace_id = ? AND bm.user_id = ?`,
      [workspaceId, memberUserId]
    )

    await recordActivityLog(
      {
        workspaceId,
        actorId: user.id,
        actionType: 'workspace.member_removed',
        summary: isSelfRemoval
          ? `${user.fullName} salió del espacio de trabajo.`
          : `${user.fullName} retiró a ${target.full_name} del espacio de trabajo.`,
        metadata: {
          targetUserId: memberUserId,
          removedRole: target.role as WorkspaceRole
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
}

const evaluateWorkspaceCollectionsGate = async (
  workspaceId: string,
  user: AuthUser,
  requireWrite: boolean,
  executor: QueryExecutor
): Promise<{
  readOnly: boolean
  requiredPlan: 'free' | 'standard' | 'premium' | 'enterprise' | null
}> => {
  const access = await assertWorkspaceAccess(
    workspaceId,
    user,
    requireWrite ? { allowedRoles: ['owner', 'admin', 'member'] } : undefined,
    executor
  )

  const [countRows] = await executor.execute<WorkspaceCountResultRow[]>(
    'SELECT COUNT(*) AS total FROM board_collections WHERE workspace_id = ?',
    [workspaceId]
  )
  const hasExistingCollections = Number(countRows[0]?.total ?? 0) > 0

  const featureAccess = evaluateFeatureAccess(access.workspace.planTier, 'boardCollections', {
    previousPlanTier: access.workspace.previousPlanTier,
    hasExistingData: hasExistingCollections
  })

  if (requireWrite && !featureAccess.allowed) {
    throw new AppError({
      statusCode: 403,
      code: 'PLAN_UPGRADE_REQUIRED',
      message: featureAccess.reason,
      requiredPlan: featureAccess.requiredPlan
    })
  }

  if (!requireWrite && !featureAccess.allowed && !featureAccess.readOnly) {
    throw new AppError({
      statusCode: 403,
      code: 'PLAN_UPGRADE_REQUIRED',
      message: featureAccess.reason,
      requiredPlan: featureAccess.requiredPlan
    })
  }

  return {
    readOnly: featureAccess.readOnly,
    requiredPlan: featureAccess.allowed ? null : featureAccess.requiredPlan
  }
}

export const listWorkspaceCollections = async (
  workspaceId: string,
  user: AuthUser,
  deps?: WorkspaceServiceDependencies
): Promise<WorkspaceCollectionsResponse> => {
  const pool = deps?.pool ?? getPool()
  const gate = await evaluateWorkspaceCollectionsGate(workspaceId, user, false, pool)
  const collectionsMap = await fetchCollectionsWithBoardIds([workspaceId], pool)

  return {
    collections: collectionsMap.get(workspaceId) ?? [],
    readOnly: gate.readOnly,
    requiredPlan: gate.requiredPlan
  }
}

export const createWorkspaceCollection = async (
  workspaceId: string,
  user: AuthUser,
  input: CreateCollectionInput,
  deps?: WorkspaceServiceDependencies
): Promise<WorkspaceCollectionItem> => {
  const pool = deps?.pool ?? getPool()
  await evaluateWorkspaceCollectionsGate(workspaceId, user, true, pool)

  const collectionId = crypto.randomUUID()
  const color = input.color?.trim() || 'blue'
  const cleanName = input.name.trim()

  try {
    await pool.execute(
      `INSERT INTO board_collections (id, workspace_id, name, color, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
      [collectionId, workspaceId, cleanName, color, user.id]
    )
  } catch (err) {
    if (isDuplicateEntryError(err)) {
      throw new AppError({
        statusCode: 409,
        code: 'COLLECTION_NAME_TAKEN',
        message: 'Ya existe una colección con ese nombre en este espacio de trabajo.'
      })
    }
    throw err
  }

  await recordActivityLog(
    {
      workspaceId,
      actorId: user.id,
      actionType: 'workspace.collection_created',
      summary: `${user.fullName} creó la colección "${cleanName}".`,
      metadata: { collectionId, color }
    },
    pool
  )

  return {
    id: collectionId,
    workspaceId,
    name: cleanName,
    color,
    createdBy: user.id,
    createdAt: new Date().toISOString(),
    boardIds: []
  }
}

export const updateWorkspaceCollection = async (
  workspaceId: string,
  collectionId: string,
  user: AuthUser,
  input: UpdateCollectionInput,
  deps?: WorkspaceServiceDependencies
): Promise<WorkspaceCollectionItem> => {
  const pool = deps?.pool ?? getPool()
  await evaluateWorkspaceCollectionsGate(workspaceId, user, true, pool)

  const [existingRows] = await pool.execute<BoardCollectionRow[]>(
    `SELECT id, workspace_id, name, color, created_by, created_at
     FROM board_collections
     WHERE id = ? AND workspace_id = ?
     LIMIT 1`,
    [collectionId, workspaceId]
  )

  const existing = existingRows[0]
  if (!existing) {
    throw new AppError({
      statusCode: 404,
      code: 'COLLECTION_NOT_FOUND',
      message: 'La colección solicitada no existe en este espacio de trabajo.'
    })
  }

  const nextName = input.name !== undefined ? input.name.trim() : existing.name
  const nextColor = input.color !== undefined ? input.color.trim() : existing.color

  try {
    await pool.execute(
      'UPDATE board_collections SET name = ?, color = ? WHERE id = ? AND workspace_id = ?',
      [nextName, nextColor, collectionId, workspaceId]
    )
  } catch (err) {
    if (isDuplicateEntryError(err)) {
      throw new AppError({
        statusCode: 409,
        code: 'COLLECTION_NAME_TAKEN',
        message: 'Ya existe una colección con ese nombre en este espacio de trabajo.'
      })
    }
    throw err
  }

  const [boardLinkRows] = await pool.execute<CollectionBoardLinkRow[]>(
    `SELECT id, collection_id
     FROM boards
     WHERE workspace_id = ? AND collection_id = ? AND is_closed = 0`,
    [workspaceId, collectionId]
  )

  return {
    id: existing.id,
    workspaceId: existing.workspace_id,
    name: nextName,
    color: nextColor,
    createdBy: existing.created_by,
    createdAt: toIsoDateString(existing.created_at),
    boardIds: boardLinkRows.map(row => row.id)
  }
}

export const deleteWorkspaceCollection = async (
  workspaceId: string,
  collectionId: string,
  user: AuthUser,
  deps?: WorkspaceServiceDependencies
): Promise<void> => {
  const pool = deps?.pool ?? getPool()
  await evaluateWorkspaceCollectionsGate(workspaceId, user, true, pool)

  const [result] = await pool.execute<ResultSetHeader>(
    'DELETE FROM board_collections WHERE id = ? AND workspace_id = ?',
    [collectionId, workspaceId]
  )

  if (result.affectedRows === 0) {
    throw new AppError({
      statusCode: 404,
      code: 'COLLECTION_NOT_FOUND',
      message: 'La colección solicitada no existe en este espacio de trabajo.'
    })
  }

  await recordActivityLog(
    {
      workspaceId,
      actorId: user.id,
      actionType: 'workspace.collection_deleted',
      summary: `${user.fullName} eliminó una colección de tableros.`,
      metadata: { collectionId }
    },
    pool
  )
}

export const assignBoardToCollection = async (
  workspaceId: string,
  collectionId: string,
  user: AuthUser,
  input: AssignBoardCollectionInput,
  deps?: WorkspaceServiceDependencies
): Promise<{ collectionId: string; boardId: string; assigned: boolean }> => {
  const pool = deps?.pool ?? getPool()
  await evaluateWorkspaceCollectionsGate(workspaceId, user, true, pool)

  const [collectionRows] = await pool.execute<BoardCollectionRow[]>(
    `SELECT id, workspace_id, name, color, created_by, created_at
     FROM board_collections
     WHERE id = ? AND workspace_id = ?
     LIMIT 1`,
    [collectionId, workspaceId]
  )

  if (!collectionRows[0]) {
    throw new AppError({
      statusCode: 404,
      code: 'COLLECTION_NOT_FOUND',
      message: 'La colección solicitada no existe en este espacio de trabajo.'
    })
  }

  const boardAccess = await assertBoardWriteAccess(input.boardId, user, undefined, pool)
  if (boardAccess.board.workspaceId !== workspaceId) {
    throw new AppError({
      statusCode: 404,
      code: 'BOARD_NOT_FOUND',
      message: 'El tablero especificado no pertenece a este espacio de trabajo.'
    })
  }

  if (input.assigned) {
    await pool.execute(
      'UPDATE boards SET collection_id = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND workspace_id = ?',
      [collectionId, input.boardId, workspaceId]
    )
  } else {
    await pool.execute(
      'UPDATE boards SET collection_id = NULL, updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND workspace_id = ? AND collection_id = ?',
      [input.boardId, workspaceId, collectionId]
    )
  }

  return {
    collectionId,
    boardId: input.boardId,
    assigned: input.assigned
  }
}
