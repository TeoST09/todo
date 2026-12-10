import type { Request } from 'express'
import { getPool } from '@/db/pool'
import { toIsoDateString } from '@/services/authService'
import type { AuthenticatedRequest, AuthUser } from '@/types/auth'
import type {
  BoardAccessContext,
  BoardAccessOptions,
  BoardAccessRow,
  BoardRecordSummary
} from '@/types/board'
import type { BoardRole } from '@/types/db'
import type {
  QueryExecutor,
  WorkspaceAccessContext,
  WorkspaceAccessOptions,
  WorkspaceAccessRow
} from '@/types/workspace'
import { AppError } from '@/utils/appError'

export const requireAuthenticatedUser = (req: Request): AuthUser => {
  const authReq = req as AuthenticatedRequest
  if (!authReq.authUser) {
    throw new AppError({
      statusCode: 401,
      code: 'UNAUTHORIZED',
      message: 'Debes iniciar sesión para continuar.'
    })
  }
  return authReq.authUser
}

export const mapBoardRowToSummary = (row: BoardAccessRow): BoardRecordSummary => ({
  id: row.id,
  workspaceId: row.workspace_id,
  collectionId: row.collection_id,
  title: row.title,
  description: row.description,
  visibility: row.visibility,
  publicShareToken: row.public_share_token,
  backgroundType: row.background_type,
  backgroundValue: row.background_value,
  isClosed: row.is_closed === 1,
  closedAt: row.closed_at ? toIsoDateString(row.closed_at) : null,
  isTemplate: row.is_template === 1,
  templateCategory: row.template_category,
  templateVisibility: row.template_visibility,
  settings: {
    allowCommentsScope: row.allow_comments_scope,
    allowMembersScope: row.allow_members_scope,
    allowInvitationsScope: row.allow_invitations_scope,
    showCardCovers: row.show_card_covers === 1,
    votingEnabled: row.voting_enabled === 1
  },
  createdBy: row.created_by,
  createdAt: toIsoDateString(row.created_at),
  updatedAt: toIsoDateString(row.updated_at)
})

export const assertWorkspaceAccess = async (
  workspaceId: string,
  user: AuthUser,
  options?: WorkspaceAccessOptions,
  executor?: QueryExecutor
): Promise<WorkspaceAccessContext> => {
  const db = executor ?? getPool()
  const [rows] = await db.execute<WorkspaceAccessRow[]>(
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
       w.created_at,
       w.updated_at,
       wm.role AS member_role
     FROM workspaces w
     LEFT JOIN workspace_members wm
       ON wm.workspace_id = w.id AND wm.user_id = ?
     WHERE w.id = ?
     LIMIT 1`,
    [user.id, workspaceId]
  )

  const row = rows[0]
  if (!row) {
    throw new AppError({
      statusCode: 404,
      code: 'WORKSPACE_NOT_FOUND',
      message: 'El espacio de trabajo solicitado no existe.'
    })
  }

  const isGlobalAdmin = user.role === 'admin'
  const allowGlobalAdmin = options?.allowGlobalAdmin ?? true
  const workspaceRole = row.member_role ?? null
  const hasGlobalBypass = isGlobalAdmin && allowGlobalAdmin

  if (!workspaceRole && !hasGlobalBypass) {
    throw new AppError({
      statusCode: 403,
      code: 'WORKSPACE_ACCESS_DENIED',
      message: 'No tienes acceso a este espacio de trabajo.'
    })
  }

  if (options?.allowedRoles && options.allowedRoles.length > 0 && !hasGlobalBypass) {
    if (!workspaceRole || !options.allowedRoles.includes(workspaceRole)) {
      throw new AppError({
        statusCode: 403,
        code: 'WORKSPACE_FORBIDDEN',
        message: 'No tienes permisos suficientes en este espacio de trabajo.'
      })
    }
  }

  const canManageWorkspace = isGlobalAdmin || workspaceRole === 'owner' || workspaceRole === 'admin'
  const canCreateBoards =
    canManageWorkspace || (workspaceRole === 'member' && row.who_can_create_boards === 'any_member')

  return {
    workspace: {
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description,
      visibility: row.visibility,
      whoCanCreateBoards: row.who_can_create_boards,
      planTier: row.plan_tier,
      previousPlanTier: row.previous_plan_tier,
      ownerId: row.owner_id,
      createdAt: toIsoDateString(row.created_at),
      updatedAt: toIsoDateString(row.updated_at)
    },
    workspaceRole,
    isGlobalAdmin,
    canManageWorkspace,
    canCreateBoards
  }
}

export const assertBoardAccess = async (
  boardId: string,
  user: AuthUser | null,
  options?: BoardAccessOptions,
  executor?: QueryExecutor
): Promise<BoardAccessContext> => {
  const db = executor ?? getPool()
  const userIdParam = user?.id ?? ''

  const [rows] = await db.execute<BoardAccessRow[]>(
    `SELECT
       b.id,
       b.workspace_id,
       b.collection_id,
       b.title,
       b.description,
       b.visibility,
       b.public_share_token,
       b.background_type,
       b.background_value,
       b.is_closed,
       b.closed_at,
       b.is_template,
       b.template_category,
       b.template_visibility,
       b.allow_comments_scope,
       b.allow_members_scope,
       b.allow_invitations_scope,
       b.show_card_covers,
       b.voting_enabled,
       b.created_by,
       b.created_at,
       b.updated_at,
       w.name AS workspace_name,
       w.slug AS workspace_slug,
       w.visibility AS workspace_visibility,
       w.who_can_create_boards AS workspace_who_can_create_boards,
       w.plan_tier AS workspace_plan_tier,
       w.previous_plan_tier AS workspace_previous_plan_tier,
       bm.role AS board_role,
       wm.role AS workspace_role
     FROM boards b
     INNER JOIN workspaces w ON w.id = b.workspace_id
     LEFT JOIN board_members bm ON bm.board_id = b.id AND bm.user_id = ?
     LEFT JOIN workspace_members wm ON wm.workspace_id = b.workspace_id AND wm.user_id = ?
     WHERE b.id = ?
     LIMIT 1`,
    [userIdParam, userIdParam, boardId]
  )

  const row = rows[0]
  if (!row) {
    throw new AppError({
      statusCode: 404,
      code: 'BOARD_NOT_FOUND',
      message: 'El tablero solicitado no existe.'
    })
  }

  const board = mapBoardRowToSummary(row)
  const workspace = {
    id: row.workspace_id,
    name: row.workspace_name,
    slug: row.workspace_slug,
    visibility: row.workspace_visibility,
    whoCanCreateBoards: row.workspace_who_can_create_boards,
    planTier: row.workspace_plan_tier,
    previousPlanTier: row.workspace_previous_plan_tier
  }

  if (!user) {
    const tokenMatches =
      options?.shareToken !== undefined &&
      board.publicShareToken !== null &&
      board.publicShareToken === options.shareToken

    if (board.visibility !== 'public' || board.isClosed || !tokenMatches) {
      throw new AppError({
        statusCode: options?.shareToken !== undefined ? 404 : 401,
        code: options?.shareToken !== undefined ? 'BOARD_NOT_FOUND' : 'UNAUTHORIZED',
        message:
          options?.shareToken !== undefined
            ? 'El tablero público solicitado no está disponible.'
            : 'Debes iniciar sesión para acceder a este tablero.'
      })
    }

    return {
      board,
      workspace,
      boardRole: null,
      workspaceRole: null,
      effectiveRole: 'observer',
      isGlobalAdmin: false,
      readOnly: true,
      canWrite: false,
      canManageBoard: false
    }
  }

  const isGlobalAdmin = user.role === 'admin'
  const boardRole = row.board_role ?? null
  const workspaceRole = row.workspace_role ?? null
  const isWorkspaceManager = workspaceRole === 'owner' || workspaceRole === 'admin'

  if (board.isClosed) {
    const canViewClosed = isGlobalAdmin || boardRole !== null || isWorkspaceManager
    if (!canViewClosed) {
      throw new AppError({
        statusCode: 403,
        code: 'BOARD_ACCESS_DENIED',
        message: 'No tienes acceso a este tablero cerrado.'
      })
    }
  } else if (board.visibility === 'private') {
    const canViewPrivate = isGlobalAdmin || boardRole !== null || isWorkspaceManager
    if (!canViewPrivate) {
      throw new AppError({
        statusCode: 403,
        code: 'BOARD_ACCESS_DENIED',
        message: 'No tienes acceso a este tablero privado.'
      })
    }
  } else if (board.visibility === 'workspace') {
    const canViewWorkspace = isGlobalAdmin || boardRole !== null || workspaceRole !== null
    if (!canViewWorkspace) {
      throw new AppError({
        statusCode: 403,
        code: 'BOARD_ACCESS_DENIED',
        message: 'No tienes acceso a este tablero del espacio de trabajo.'
      })
    }
  } else if (board.visibility === 'public') {
    const hasMembership = isGlobalAdmin || boardRole !== null || workspaceRole !== null
    if (!hasMembership) {
      const tokenMatches =
        options?.shareToken !== undefined &&
        board.publicShareToken !== null &&
        board.publicShareToken === options.shareToken
      if (!tokenMatches) {
        throw new AppError({
          statusCode: 403,
          code: 'BOARD_ACCESS_DENIED',
          message: 'No tienes acceso a este tablero público.'
        })
      }
    }
  }

  let effectiveRole: BoardRole = 'observer'
  let canManageBoard = false
  let canWrite = false

  if (isGlobalAdmin || boardRole === 'admin' || isWorkspaceManager) {
    effectiveRole = 'admin'
    canManageBoard = true
    canWrite = !board.isClosed
  } else if (boardRole === 'observer') {
    effectiveRole = 'observer'
    canManageBoard = false
    canWrite = false
  } else if (
    boardRole === 'member' ||
    ((board.visibility === 'workspace' || board.visibility === 'public') &&
      workspaceRole === 'member')
  ) {
    effectiveRole = 'member'
    canManageBoard = false
    canWrite = !board.isClosed
  }

  return {
    board,
    workspace,
    boardRole,
    workspaceRole,
    effectiveRole,
    isGlobalAdmin,
    readOnly: !canWrite,
    canWrite,
    canManageBoard
  }
}

export const assertBoardWriteAccess = async (
  boardId: string,
  user: AuthUser,
  options?: BoardAccessOptions,
  executor?: QueryExecutor
): Promise<BoardAccessContext> => {
  const accessContext = await assertBoardAccess(boardId, user, options, executor)

  if (accessContext.board.isClosed && !options?.allowClosed) {
    throw new AppError({
      statusCode: 409,
      code: 'BOARD_CLOSED',
      message: 'Este tablero está cerrado. Reábrelo para realizar cambios.'
    })
  }

  if (options?.requireAdmin && !accessContext.canManageBoard) {
    throw new AppError({
      statusCode: 403,
      code: 'BOARD_ADMIN_REQUIRED',
      message: 'Solo un administrador del tablero o espacio de trabajo puede realizar esta acción.'
    })
  }

  const canActOnClosed =
    accessContext.board.isClosed && Boolean(options?.allowClosed) && accessContext.canManageBoard
  if (!accessContext.canWrite && !canActOnClosed) {
    throw new AppError({
      statusCode: 403,
      code: 'BOARD_READ_ONLY',
      message: 'Solo tienes acceso de lectura en este tablero.'
    })
  }

  return accessContext
}
