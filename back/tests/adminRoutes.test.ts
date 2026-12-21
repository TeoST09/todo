import http from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Pool, PoolConnection, ResultSetHeader } from 'mysql2/promise'
import { describe, expect, it, vi } from 'vitest'
import { createApp } from '@/app'
import { parseEnvConfig } from '@/config/env'
import {
  changeAdminWorkspacePlan,
  getAdminPlatformStats,
  listAdminAuditLogs,
  listAdminBoards,
  listAdminWorkspaces,
  updateAdminBoard,
  updateAdminUser
} from '@/services/adminService'
import type { ApiErrorResponse, ApiSuccessResponse } from '@/types/api'
import type { AuthUser, SessionAuthRow } from '@/types/auth'
import type {
  AdminAttachmentStatsRow,
  AdminAuditLogRow,
  AdminBoardAggregateRow,
  AdminBoardLockRow,
  AdminBoardRow,
  AdminBoardStatsRow,
  AdminCardStatsRow,
  AdminCountValueRow,
  AdminPlatformStatsResponse,
  AdminUserRow,
  AdminUserStatsRow,
  AdminWorkspaceAggregateRow,
  AdminWorkspacePlanCountRow,
  AdminWorkspacePlanRow,
  AdminWorkspaceRow,
  NumericAggregateRow,
  TestSqlQueryHandler
} from '@/types/realtimeAndAdmin'
import { hashTokenSha256 } from '@/utils/security'

const adminId = '11111111-1111-4111-8111-111111111111'
const regularUserId = '11111111-1111-4111-8111-222222222222'
const workspaceId = '22222222-2222-4222-8222-222222222222'
const boardId = '44444444-4444-4444-8444-444444444444'
const now = new Date('2026-12-15T14:00:00.000Z')

const adminUser: AuthUser = {
  id: adminId,
  email: 'admin@todokanban.dev',
  username: 'admin',
  fullName: 'Administrador Global',
  avatarUrl: null,
  role: 'admin',
  isActive: true,
  hasPassword: true,
  googleLinked: false
}

const regularUser: AuthUser = {
  id: regularUserId,
  email: 'sofia@ejemplo.com',
  username: 'sofiadev',
  fullName: 'Sofía Mendoza',
  avatarUrl: null,
  role: 'user',
  isActive: true,
  hasPassword: true,
  googleLinked: false
}

const adminToken = 'admin-session-token'
const userToken = 'user-session-token'
const adminTokenHash = hashTokenSha256(adminToken)

const createTestConfig = () =>
  parseEnvConfig({
    APP_ENV: 'dev',
    PORT: '4000',
    CORS_ORIGIN: 'http://localhost:5173',
    DB_HOST: '127.0.0.1',
    DB_USER: 'root',
    DB_NAME: 'todokanban',
    JWT_SECRET: 'dev-secret-key-for-unit-tests-1234',
    UPLOAD_DIR: 'uploads'
  })

const buildSessionRow = (user: AuthUser): SessionAuthRow =>
  ({
    session_id: `sess-${user.id}`,
    session_last_seen_at: now,
    user_id: user.id,
    email: user.email,
    username: user.username,
    full_name: user.fullName,
    avatar_url: null,
    role: user.role,
    is_active: 1,
    has_password: 1,
    google_linked: 0
  }) as SessionAuthRow

const createMockPool = (handler: TestSqlQueryHandler, connHandler?: TestSqlQueryHandler) => {
  const executeMock = vi.fn(async (sql: string, params?: unknown[]) => handler(sql, params))
  const connExecuteMock = vi.fn(async (sql: string, params?: unknown[]) =>
    connHandler ? connHandler(sql, params) : handler(sql, params)
  )
  const beginTransaction = vi.fn(async () => undefined)
  const commit = vi.fn(async () => undefined)
  const rollback = vi.fn(async () => undefined)
  const release = vi.fn(() => undefined)

  const connection = {
    execute: connExecuteMock,
    beginTransaction,
    commit,
    rollback,
    release
  } as unknown as PoolConnection

  const getConnection = vi.fn(async () => connection)
  const pool = { execute: executeMock, getConnection } as unknown as Pool
  return { pool, executeMock, connExecuteMock, commit, rollback, release }
}

describe('Panel de Administrador (/api/admin)', () => {
  it('rechaza con 401 sin sesión y con 403 FORBIDDEN a usuarios no administradores', async () => {
    const { pool } = createMockPool((sql, params) => {
      if (sql.includes('FROM user_sessions s')) {
        const hash = String(params?.[0] ?? '')
        return [[buildSessionRow(hash === adminTokenHash ? adminUser : regularUser)], []]
      }
      return [[], []]
    })

    const app = createApp(createTestConfig(), pool)
    const server = http.createServer(app)
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address() as AddressInfo
    const baseUrl = `http://127.0.0.1:${port}`

    try {
      const unauthRes = await fetch(`${baseUrl}/api/admin/stats`)
      expect(unauthRes.status).toBe(401)

      const endpoints = [
        { method: 'GET', path: '/api/admin/stats' },
        { method: 'GET', path: '/api/admin/users' },
        { method: 'PATCH', path: `/api/admin/users/${regularUserId}` },
        { method: 'GET', path: '/api/admin/workspaces' },
        { method: 'PATCH', path: `/api/admin/workspaces/${workspaceId}/plan` },
        { method: 'DELETE', path: `/api/admin/workspaces/${workspaceId}` },
        { method: 'GET', path: '/api/admin/boards' },
        { method: 'PATCH', path: `/api/admin/boards/${boardId}` },
        { method: 'GET', path: '/api/admin/audit-logs' }
      ]

      for (const ep of endpoints) {
        const res = await fetch(`${baseUrl}${ep.path}`, {
          method: ep.method,
          headers: {
            Authorization: `Bearer ${userToken}`,
            'Content-Type': 'application/json'
          },
          body: ep.method === 'PATCH' ? JSON.stringify({ isActive: false }) : undefined
        })
        expect(res.status).toBe(403)
        const body = (await res.json()) as ApiErrorResponse
        expect(body.error.code).toBe('FORBIDDEN')
      }
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()))
    }
  })

  it('calcula estadísticas globales de plataforma en /api/admin/stats', async () => {
    const { pool } = createMockPool((sql, params) => {
      if (sql.includes('FROM user_sessions s')) {
        const hash = String(params?.[0] ?? '')
        return [[buildSessionRow(hash === adminTokenHash ? adminUser : regularUser)], []]
      }
      if (sql.includes('total_users')) {
        return [[{ total_users: 25, active_users: 22, active_admins: 2 } as AdminUserStatsRow], []]
      }
      if (sql.includes('GROUP BY plan_tier')) {
        return [
          [
            { plan_tier: 'free', plan_count: 8 } as AdminWorkspacePlanCountRow,
            { plan_tier: 'premium', plan_count: 3 } as AdminWorkspacePlanCountRow
          ],
          []
        ]
      }
      if (sql.includes('total_boards')) {
        return [[{ total_boards: 19, open_boards: 17, closed_boards: 2 } as AdminBoardStatsRow], []]
      }
      if (sql.includes('total_cards')) {
        return [
          [{ total_cards: 140, completed_cards: 65, archived_cards: 12 } as AdminCardStatsRow],
          []
        ]
      }
      if (sql.includes('total_attachments')) {
        return [
          [
            {
              total_attachments: 18,
              total_storage_bytes: 5242880
            } as AdminAttachmentStatsRow
          ],
          []
        ]
      }
      if (sql.includes('FROM automation_runs')) {
        return [[{ total_value: 94 } as AdminCountValueRow], []]
      }
      if (sql.includes('FROM user_sessions')) {
        return [[{ total_value: 14 } as AdminCountValueRow], []]
      }
      return [[], []]
    })

    const stats = await getAdminPlatformStats(adminUser, { pool })
    expect(stats.users).toEqual({ total: 25, active: 22, admins: 2 })
    expect(stats.workspaces.total).toBe(11)
    expect(stats.workspaces.byPlan).toEqual({ free: 8, standard: 0, premium: 3, enterprise: 0 })
    expect(stats.automationRunsThisMonth).toBe(94)
    expect(stats.activeSessions).toBe(14)

    const app = createApp(createTestConfig(), pool)
    const server = http.createServer(app)
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address() as AddressInfo

    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/admin/stats`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      })
      expect(res.status).toBe(200)
      const json = (await res.json()) as ApiSuccessResponse<AdminPlatformStatsResponse>
      expect(json.data.cards.completed).toBe(65)
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()))
    }
  })

  it('revoca sesiones al desactivar usuario, protege último admin y registra en admin_audit_logs', async () => {
    const { pool, connExecuteMock, commit, release } = createMockPool(
      () => [[], []],
      (sql, params) => {
        if (sql.includes('FROM users') && sql.includes('WHERE id = ?')) {
          const targetId = String(params?.[0] ?? '')
          const source = targetId === adminId ? adminUser : regularUser
          return [
            [
              {
                id: source.id,
                email: source.email,
                username: source.username,
                full_name: source.fullName,
                avatar_url: null,
                role: source.role,
                is_active: 1,
                created_at: now,
                updated_at: now
              } as AdminUserRow
            ],
            []
          ]
        }
        if (sql.includes('COUNT(*) AS active_admins')) {
          return [[{ active_admins: 0 } as NumericAggregateRow], []]
        }
        if (sql.includes('UPDATE users')) {
          return [{ affectedRows: 1 } as ResultSetHeader, []]
        }
        if (sql.includes('UPDATE user_sessions')) {
          return [{ affectedRows: 3 } as ResultSetHeader, []]
        }
        if (sql.includes('INSERT INTO admin_audit_logs')) {
          return [{ affectedRows: 1 } as ResultSetHeader, []]
        }
        return [[], []]
      }
    )

    const result = await updateAdminUser(regularUserId, adminUser, { isActive: false }, { pool })
    expect(result.user.isActive).toBe(false)
    expect(result.revokedSessionsCount).toBe(3)
    expect(commit).toHaveBeenCalledTimes(1)
    expect(release).toHaveBeenCalledTimes(1)

    const auditCall = connExecuteMock.mock.calls.find(c =>
      String(c[0]).includes('INSERT INTO admin_audit_logs')
    )
    expect(auditCall).toBeDefined()
    expect(String(auditCall?.[0])).toContain('UTC_TIMESTAMP(3)')

    await expect(
      updateAdminUser(adminId, adminUser, { isActive: false }, { pool })
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'CANNOT_DEACTIVATE_SELF'
    })

    await expect(
      updateAdminUser(adminId, adminUser, { role: 'user' }, { pool })
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'LAST_ADMIN_REQUIRED'
    })
  })

  it('guarda previous_plan_tier al bajar plan de workspace y administra boards + audit logs', async () => {
    const { pool, connExecuteMock, release } = createMockPool(
      sql => {
        if (sql.includes('FROM workspaces w')) {
          return [
            [
              {
                id: workspaceId,
                name: 'Equipo Core',
                slug: 'equipo-core',
                description: null,
                visibility: 'private',
                plan_tier: 'premium',
                previous_plan_tier: null,
                owner_id: regularUserId,
                owner_email: regularUser.email,
                owner_full_name: regularUser.fullName,
                created_at: now,
                updated_at: now
              } as AdminWorkspaceRow
            ],
            []
          ]
        }
        if (sql.includes('FROM boards') && sql.includes('GROUP BY workspace_id')) {
          return [[{ workspace_id: workspaceId, item_count: 4 } as AdminWorkspaceAggregateRow], []]
        }
        if (sql.includes('FROM workspace_members') && sql.includes('GROUP BY workspace_id')) {
          return [[{ workspace_id: workspaceId, item_count: 6 } as AdminWorkspaceAggregateRow], []]
        }
        if (sql.includes('FROM boards b')) {
          return [
            [
              {
                id: boardId,
                workspace_id: workspaceId,
                workspace_name: 'Equipo Core',
                workspace_plan_tier: 'premium',
                title: 'Roadmap Global',
                description: null,
                visibility: 'workspace',
                is_closed: 0,
                closed_at: null,
                is_template: 0,
                created_by: regularUserId,
                creator_full_name: regularUser.fullName,
                created_at: now,
                updated_at: now
              } as AdminBoardRow
            ],
            []
          ]
        }
        if (sql.includes('GROUP BY board_id')) {
          return [[{ board_id: boardId, item_count: 3 } as AdminBoardAggregateRow], []]
        }
        if (sql.includes('FROM admin_audit_logs al')) {
          return [
            [
              {
                id: 'audit-1',
                admin_user_id: adminId,
                admin_email: adminUser.email,
                admin_full_name: adminUser.fullName,
                action_type: 'workspace.plan_changed',
                target_type: 'workspace',
                target_id: workspaceId,
                details_json: JSON.stringify({ previousPlan: 'premium', newPlan: 'free' }),
                created_at: now
              } as AdminAuditLogRow
            ],
            []
          ]
        }
        if (sql.includes('COUNT(*) AS total_count')) {
          return [[{ total_count: 1 } as NumericAggregateRow], []]
        }
        return [[], []]
      },
      sql => {
        if (sql.includes('FROM workspaces')) {
          return [
            [
              {
                id: workspaceId,
                name: 'Equipo Core',
                slug: 'equipo-core',
                plan_tier: 'premium',
                previous_plan_tier: null,
                owner_id: regularUserId
              } as AdminWorkspacePlanRow
            ],
            []
          ]
        }
        if (sql.includes('FROM boards')) {
          return [
            [
              {
                id: boardId,
                workspace_id: workspaceId,
                title: 'Roadmap Global',
                visibility: 'workspace',
                is_closed: 0,
                closed_at: null
              } as AdminBoardLockRow
            ],
            []
          ]
        }
        if (sql.includes('UPDATE') || sql.includes('INSERT INTO admin_audit_logs')) {
          return [{ affectedRows: 1 } as ResultSetHeader, []]
        }
        return [[], []]
      }
    )

    const wsList = await listAdminWorkspaces(adminUser, {}, { pool })
    expect(wsList.workspaces[0].boardsCount).toBe(4)
    expect(wsList.workspaces[0].membersCount).toBe(6)

    const downgraded = await changeAdminWorkspacePlan(
      workspaceId,
      adminUser,
      { planTier: 'free', reason: 'Fin de periodo de prueba' },
      { pool }
    )
    expect(downgraded.isDowngrade).toBe(true)
    expect(downgraded.planTier).toBe('free')
    expect(downgraded.previousPlanTier).toBe('premium')

    const boardsList = await listAdminBoards(adminUser, {}, { pool })
    expect(boardsList.boards[0].cardsCount).toBe(3)

    const updatedBoard = await updateAdminBoard(boardId, adminUser, { isClosed: true }, { pool })
    expect(updatedBoard.isClosed).toBe(true)
    expect(updatedBoard.closedAt).not.toBeNull()

    const logs = await listAdminAuditLogs(adminUser, {}, { pool })
    expect(logs.logs).toHaveLength(1)
    expect(logs.logs[0].details).toEqual({ previousPlan: 'premium', newPlan: 'free' })
    expect(release).toHaveBeenCalledTimes(2)

    const planUpdateCall = connExecuteMock.mock.calls.find(c =>
      String(c[0]).includes('UPDATE workspaces')
    )
    expect(planUpdateCall?.[1]).toEqual(['free', 'premium', workspaceId])
  })
})
