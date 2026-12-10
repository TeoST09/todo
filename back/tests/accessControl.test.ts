import type { Pool } from 'mysql2/promise'
import { describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '@/types/auth'
import type { BoardAccessRow } from '@/types/board'
import type { WorkspaceAccessRow } from '@/types/workspace'
import {
  assertBoardAccess,
  assertBoardWriteAccess,
  assertWorkspaceAccess
} from '@/utils/accessControl'
import { AppError } from '@/utils/appError'

const regularUser: AuthUser = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'ana@ejemplo.com',
  username: 'anadev',
  fullName: 'Ana Torres',
  avatarUrl: null,
  role: 'user',
  isActive: true,
  hasPassword: true,
  googleLinked: false
}

const adminUser: AuthUser = {
  ...regularUser,
  id: '99999999-9999-4999-8999-999999999999',
  email: 'admin@ejemplo.com',
  username: 'adminuser',
  role: 'admin'
}

const buildWorkspaceRow = (overrides?: Partial<WorkspaceAccessRow>): WorkspaceAccessRow =>
  ({
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Equipo Producto',
    slug: 'equipo-producto',
    description: 'Espacio principal',
    visibility: 'private',
    who_can_create_boards: 'any_member',
    plan_tier: 'free',
    previous_plan_tier: null,
    owner_id: '33333333-3333-4333-8333-333333333333',
    created_at: new Date('2026-01-01T10:00:00.000Z'),
    updated_at: new Date('2026-01-02T10:00:00.000Z'),
    member_role: 'member',
    ...overrides
  }) as WorkspaceAccessRow

const buildBoardRow = (overrides?: Partial<BoardAccessRow>): BoardAccessRow =>
  ({
    id: '44444444-4444-4444-8444-444444444444',
    workspace_id: '22222222-2222-4222-8222-222222222222',
    collection_id: null,
    title: 'Roadmap Q3',
    description: 'Plan de producto',
    visibility: 'workspace',
    public_share_token: null,
    background_type: 'gradient',
    background_value: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
    is_closed: 0,
    closed_at: null,
    is_template: 0,
    template_category: null,
    template_visibility: null,
    allow_comments_scope: 'members',
    allow_members_scope: 'all_members',
    allow_invitations_scope: 'admins_only',
    show_card_covers: 1,
    voting_enabled: 0,
    created_by: '33333333-3333-4333-8333-333333333333',
    created_at: new Date('2026-01-01T10:00:00.000Z'),
    updated_at: new Date('2026-01-02T10:00:00.000Z'),
    workspace_name: 'Equipo Producto',
    workspace_slug: 'equipo-producto',
    workspace_visibility: 'private',
    workspace_who_can_create_boards: 'any_member',
    workspace_plan_tier: 'free',
    workspace_previous_plan_tier: null,
    board_role: null,
    workspace_role: 'member',
    ...overrides
  }) as BoardAccessRow

const createPoolReturning = (rows: unknown[]): Pool =>
  ({
    execute: vi.fn().mockResolvedValue([rows, []])
  }) as unknown as Pool

describe('accessControl anti-IDOR y permisos por visibilidad y rol', () => {
  it('bloquea acceso a workspace cuando el usuario no es miembro', async () => {
    const pool = createPoolReturning([buildWorkspaceRow({ member_role: null })])

    await expect(
      assertWorkspaceAccess('22222222-2222-4222-8222-222222222222', regularUser, undefined, pool)
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'WORKSPACE_ACCESS_DENIED'
    })
  })

  it('permite a un administrador global acceder a cualquier workspace', async () => {
    const pool = createPoolReturning([buildWorkspaceRow({ member_role: null })])

    const ctx = await assertWorkspaceAccess(
      '22222222-2222-4222-8222-222222222222',
      adminUser,
      { allowedRoles: ['owner'] },
      pool
    )

    expect(ctx.isGlobalAdmin).toBe(true)
    expect(ctx.canManageWorkspace).toBe(true)
  })

  it('rechaza a un miembro común del workspace al intentar entrar a un board privado sin ser miembro del board', async () => {
    const pool = createPoolReturning([
      buildBoardRow({
        visibility: 'private',
        workspace_role: 'member',
        board_role: null
      })
    ])

    await expect(
      assertBoardAccess('44444444-4444-4444-8444-444444444444', regularUser, undefined, pool)
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'BOARD_ACCESS_DENIED'
    })
  })

  it('permite acceso de solo lectura a usuarios anónimos en tableros públicos con shareToken válido', async () => {
    const pool = createPoolReturning([
      buildBoardRow({
        visibility: 'public',
        public_share_token: 'public-token-12345',
        is_closed: 0,
        board_role: null,
        workspace_role: null
      })
    ])

    const ctx = await assertBoardAccess(
      '44444444-4444-4444-8444-444444444444',
      null,
      { shareToken: 'public-token-12345' },
      pool
    )

    expect(ctx.readOnly).toBe(true)
    expect(ctx.canWrite).toBe(false)
    expect(ctx.effectiveRole).toBe('observer')
  })

  it('rechaza acceso público a tableros cerrados o con token incorrecto', async () => {
    const closedPool = createPoolReturning([
      buildBoardRow({
        visibility: 'public',
        public_share_token: 'public-token-12345',
        is_closed: 1
      })
    ])

    await expect(
      assertBoardAccess(
        '44444444-4444-4444-8444-444444444444',
        null,
        { shareToken: 'public-token-12345' },
        closedPool
      )
    ).rejects.toMatchObject({
      statusCode: 404,
      code: 'BOARD_NOT_FOUND'
    })

    const revokedPool = createPoolReturning([
      buildBoardRow({
        visibility: 'public',
        public_share_token: 'new-rotated-token',
        is_closed: 0,
        board_role: null,
        workspace_role: null
      })
    ])

    await expect(
      assertBoardAccess('44444444-4444-4444-8444-444444444444', null, undefined, revokedPool)
    ).rejects.toMatchObject({
      statusCode: 401,
      code: 'UNAUTHORIZED'
    })

    await expect(
      assertBoardAccess(
        '44444444-4444-4444-8444-444444444444',
        null,
        { shareToken: 'old-revoked-token' },
        revokedPool
      )
    ).rejects.toMatchObject({
      statusCode: 404,
      code: 'BOARD_NOT_FOUND'
    })
  })

  it('exige shareToken coincidente a usuarios autenticados externos en tableros publicos', async () => {
    const publicPool = createPoolReturning([
      buildBoardRow({
        visibility: 'public',
        public_share_token: 'valid-public-token',
        is_closed: 0,
        board_role: null,
        workspace_role: null
      })
    ])

    await expect(
      assertBoardAccess('44444444-4444-4444-8444-444444444444', regularUser, undefined, publicPool)
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'BOARD_ACCESS_DENIED'
    })

    await expect(
      assertBoardAccess(
        '44444444-4444-4444-8444-444444444444',
        regularUser,
        { shareToken: 'revoked-token' },
        publicPool
      )
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'BOARD_ACCESS_DENIED'
    })

    const allowedCtx = await assertBoardAccess(
      '44444444-4444-4444-8444-444444444444',
      regularUser,
      { shareToken: 'valid-public-token' },
      publicPool
    )
    expect(allowedCtx.effectiveRole).toBe('observer')
    expect(allowedCtx.readOnly).toBe(true)
    expect(allowedCtx.canManageBoard).toBe(false)
  })

  it('asigna modo solo lectura a un observador y bloquea escrituras en assertBoardWriteAccess', async () => {
    const pool = createPoolReturning([
      buildBoardRow({
        visibility: 'workspace',
        workspace_role: 'member',
        board_role: 'observer'
      })
    ])

    await expect(
      assertBoardWriteAccess('44444444-4444-4444-8444-444444444444', regularUser, undefined, pool)
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'BOARD_READ_ONLY'
    })
  })

  it('bloquea cambios en tableros cerrados salvo reapertura por administrador con allowClosed', async () => {
    const pool = createPoolReturning([
      buildBoardRow({
        is_closed: 1,
        board_role: 'admin',
        workspace_role: 'owner'
      })
    ])

    await expect(
      assertBoardWriteAccess('44444444-4444-4444-8444-444444444444', regularUser, undefined, pool)
    ).rejects.toBeInstanceOf(AppError)

    const reopenCtx = await assertBoardWriteAccess(
      '44444444-4444-4444-8444-444444444444',
      regularUser,
      { allowClosed: true, requireAdmin: true },
      pool
    )
    expect(reopenCtx.canManageBoard).toBe(true)
    expect(reopenCtx.board.isClosed).toBe(true)
  })
})
