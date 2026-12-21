import http from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Pool, PoolConnection, ResultSetHeader } from 'mysql2/promise'
import { describe, expect, it, vi } from 'vitest'
import { createApp } from '@/app'
import { parseEnvConfig } from '@/config/env'
import { resetRealtimeHub } from '@/realtime/socketServer'
import {
  createInboxItem,
  deleteInboxItem,
  listInboxItems,
  moveInboxItemToBoard,
  updateInboxItem
} from '@/services/inboxService'
import {
  createPlannerBlock,
  deletePlannerBlock,
  getPlannerOverview,
  linkPlannerBlockItem,
  unlinkPlannerBlockItem
} from '@/services/plannerService'
import type { ApiErrorResponse, ApiSuccessResponse } from '@/types/api'
import type { AuthUser, SessionAuthRow } from '@/types/auth'
import type { BoardAccessRow } from '@/types/board'
import type {
  IdOnlyRow,
  InboxItemRow,
  InboxItemSummary,
  InboxListResponse,
  InboxTargetListRow,
  MoveInboxToBoardResult,
  NumericAggregateRow,
  PlannerBlockLinkRow,
  PlannerBoardAccessRow,
  PlannerCardLookupRow,
  PlannerDueCardRow,
  PlannerFocusBlockItem,
  PlannerFocusBlockRow,
  PlannerOverviewResponse,
  TestJsonRequestOptions,
  TestJsonResponse,
  TestSqlQueryHandler
} from '@/types/realtimeAndAdmin'
import { AppError } from '@/utils/appError'

const userId = '11111111-1111-4111-8111-111111111111'
const workspaceId = '22222222-2222-4222-8222-222222222222'
const boardId = '44444444-4444-4444-8444-444444444444'
const otherBoardId = '44444444-4444-4444-8444-444444444445'
const listId = '66666666-6666-4666-8666-666666666661'
const cardId = '77777777-7777-4777-8777-777777777771'
const inboxId = '88888888-8888-4888-8888-888888888881'
const blockId = '99999999-9999-4999-8999-999999999991'
const linkId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'
const now = new Date('2026-12-15T10:00:00.000Z')

const authUser: AuthUser = {
  id: userId,
  email: 'sofia@ejemplo.com',
  username: 'sofiadev',
  fullName: 'Sofía Mendoza',
  avatarUrl: null,
  role: 'user',
  isActive: true,
  hasPassword: true,
  googleLinked: false
}

const sessionRow: SessionAuthRow = {
  session_id: '77777777-7777-4777-8777-777777777777',
  session_last_seen_at: now,
  user_id: userId,
  email: authUser.email,
  username: authUser.username,
  full_name: authUser.fullName,
  avatar_url: null,
  role: 'user',
  is_active: 1,
  has_password: 1,
  google_linked: 0
} as SessionAuthRow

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

const buildBoardRow = (overrides?: Partial<BoardAccessRow>): BoardAccessRow =>
  ({
    id: boardId,
    workspace_id: workspaceId,
    collection_id: null,
    title: 'Producto Q4',
    description: null,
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
    created_by: userId,
    created_at: now,
    updated_at: now,
    workspace_name: 'Equipo Core',
    workspace_slug: 'equipo-core',
    workspace_visibility: 'private',
    workspace_who_can_create_boards: 'any_member',
    workspace_plan_tier: 'standard',
    workspace_previous_plan_tier: null,
    board_role: 'member',
    workspace_role: 'member',
    ...overrides
  }) as BoardAccessRow

const buildInboxRow = (overrides?: Partial<InboxItemRow>): InboxItemRow =>
  ({
    id: inboxId,
    user_id: userId,
    title: 'Revisar métricas de lanzamiento',
    description: 'Validar embudo de activación',
    due_date: new Date('2026-12-18T12:00:00.000Z'),
    is_done: 0,
    position: 1000,
    created_at: now,
    updated_at: now,
    ...overrides
  }) as InboxItemRow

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

const requestJson = async <T>(
  baseUrl: string,
  method: string,
  urlPath: string,
  options?: TestJsonRequestOptions
): Promise<TestJsonResponse<T>> => {
  const response = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: {
      ...(options?.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options?.body !== undefined ? { 'Content-Type': 'application/json' } : {})
    },
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined
  })
  const parsed = (await response.json()) as T
  return { status: response.status, body: parsed }
}

describe('Inbox personal y Planner (focus time)', () => {
  it('lista, crea, edita (anti-IDOR) y elimina ítems del Inbox usando UTC_TIMESTAMP(3)', async () => {
    const { pool, executeMock } = createMockPool(sql => {
      if (sql.includes('FROM inbox_items') && sql.includes('ORDER BY position')) {
        return [[buildInboxRow()], []]
      }
      if (sql.includes('COALESCE(MAX(position), 0)')) {
        return [[{ max_position: 1000 } as NumericAggregateRow], []]
      }
      if (sql.includes('INSERT INTO inbox_items')) {
        return [{ affectedRows: 1 } as ResultSetHeader, []]
      }
      if (sql.includes('FROM inbox_items') && sql.includes('WHERE id = ? AND user_id = ?')) {
        return [[], []]
      }
      if (sql.includes('DELETE FROM inbox_items')) {
        return [{ affectedRows: 1 } as ResultSetHeader, []]
      }
      return [[], []]
    })

    const listed = await listInboxItems(authUser, { pool })
    expect(listed.items).toHaveLength(1)
    expect(listed.items[0].title).toBe('Revisar métricas de lanzamiento')

    const created = await createInboxItem(
      authUser,
      { title: 'Preparar demo', description: 'Slides v2' },
      { pool }
    )
    expect(created.position).toBe(2000)

    const insertSql = executeMock.mock.calls.find(call =>
      String(call[0]).includes('INSERT INTO inbox_items')
    )?.[0] as string
    expect(insertSql).toContain('UTC_TIMESTAMP(3)')
    expect(insertSql).not.toContain('NOW(3)')

    await expect(
      updateInboxItem(inboxId, authUser, { title: 'Ajeno' }, { pool })
    ).rejects.toMatchObject({
      statusCode: 404,
      code: 'INBOX_ITEM_NOT_FOUND'
    })

    const deleted = await deleteInboxItem(inboxId, authUser, { pool })
    expect(deleted).toEqual({ deleted: true, itemId: inboxId })
  })

  it('convierte un ítem de Inbox en tarjeta en una sola transacción y libera la conexión en finally', async () => {
    resetRealtimeHub()
    const { pool, connExecuteMock, commit, rollback, release } = createMockPool(
      () => [[], []],
      sql => {
        if (sql.includes('FROM lists')) {
          return [[{ id: listId, board_id: boardId, is_archived: 0 } as InboxTargetListRow], []]
        }
        if (sql.includes('FROM boards b')) {
          return [[buildBoardRow()], []]
        }
        if (sql.includes('FROM inbox_items')) {
          return [[buildInboxRow()], []]
        }
        if (sql.includes('COALESCE(MAX(position), 0)')) {
          return [[{ max_position: 3000 } as NumericAggregateRow], []]
        }
        if (
          sql.includes('INSERT INTO cards') ||
          sql.includes('UPDATE planner_block_cards') ||
          sql.includes('DELETE FROM inbox_items')
        ) {
          return [{ affectedRows: 1 } as ResultSetHeader, []]
        }
        return [[], []]
      }
    )

    const moved: MoveInboxToBoardResult = await moveInboxItemToBoard(
      inboxId,
      authUser,
      { targetListId: listId },
      { pool }
    )

    expect(moved.movedFromInboxItemId).toBe(inboxId)
    expect(moved.card.boardId).toBe(boardId)
    expect(moved.card.listId).toBe(listId)
    expect(moved.card.position).toBe(4000)
    expect(commit).toHaveBeenCalledTimes(1)
    expect(rollback).not.toHaveBeenCalled()
    expect(release).toHaveBeenCalledTimes(1)

    const deleteCall = connExecuteMock.mock.calls.find(call =>
      String(call[0]).includes('DELETE FROM inbox_items')
    )
    expect(deleteCall).toBeDefined()
  })

  it('devuelve Planner en solo lectura para plan Free y bloquea escrituras con 403 PLAN_UPGRADE_REQUIRED', async () => {
    const { pool } = createMockPool(sql => {
      if (sql.includes("plan_tier IN ('standard', 'premium', 'enterprise')")) {
        return [[], []]
      }
      if (sql.includes('FROM planner_focus_blocks')) {
        return [[], []]
      }
      if (sql.includes('FROM cards c')) {
        return [
          [
            {
              id: cardId,
              board_id: boardId,
              board_title: 'Producto Q4',
              workspace_id: workspaceId,
              workspace_owner_id: userId,
              list_id: listId,
              list_title: 'Por hacer',
              title: 'Entregar reporte',
              due_date: new Date('2026-12-16T15:00:00.000Z'),
              is_done: 0,
              is_assigned_to_me: 1
            } as PlannerDueCardRow,
            {
              id: '77777777-7777-4777-8777-777777777772',
              board_id: otherBoardId,
              board_title: 'Otro tablero',
              workspace_id: workspaceId,
              workspace_owner_id: userId,
              list_id: listId,
              list_title: 'Pendiente',
              title: 'No asignada',
              due_date: new Date('2026-12-16T18:00:00.000Z'),
              is_done: 0,
              is_assigned_to_me: 0
            } as PlannerDueCardRow
          ],
          []
        ]
      }
      return [[], []]
    })

    const overview: PlannerOverviewResponse = await getPlannerOverview(
      authUser,
      {
        from: '2026-12-15T00:00:00.000Z',
        to: '2026-12-20T00:00:00.000Z',
        boardFilters: { [otherBoardId]: 'assigned' }
      },
      { pool }
    )

    expect(overview.isReadOnly).toBe(true)
    expect(overview.dueCards).toHaveLength(1)
    expect(overview.dueCards[0].id).toBe(cardId)

    await expect(
      createPlannerBlock(
        authUser,
        {
          title: 'Deep work',
          startAt: '2026-12-16T09:00:00.000Z',
          endAt: '2026-12-16T11:00:00.000Z'
        },
        { pool }
      )
    ).rejects.toSatisfy(
      err =>
        err instanceof AppError &&
        err.statusCode === 403 &&
        err.code === 'PLAN_UPGRADE_REQUIRED' &&
        err.requiredPlan === 'standard'
    )

    await expect(deletePlannerBlock(blockId, authUser, { pool })).rejects.toMatchObject({
      statusCode: 403,
      code: 'PLAN_UPGRADE_REQUIRED'
    })
  })

  it('permite crear, vincular, desvincular y borrar bloques en plan Standard sin modificar jamás cards.due_date', async () => {
    const startAt = new Date('2026-12-16T09:00:00.000Z')
    const endAt = new Date('2026-12-16T11:00:00.000Z')
    const blockRow: PlannerFocusBlockRow = {
      id: blockId,
      user_id: userId,
      title: 'Bloque de código',
      start_at: startAt,
      end_at: endAt,
      notes: 'Sin interrupciones',
      created_at: now,
      updated_at: now
    } as PlannerFocusBlockRow

    const linkRow: PlannerBlockLinkRow = {
      id: linkId,
      block_id: blockId,
      card_id: cardId,
      inbox_item_id: null,
      created_at: now,
      card_title: 'Entregar reporte',
      card_board_id: boardId,
      card_board_title: 'Producto Q4',
      card_due_date: new Date('2026-12-18T12:00:00.000Z'),
      card_is_done: 0,
      inbox_title: null,
      inbox_due_date: null,
      inbox_is_done: null
    } as PlannerBlockLinkRow

    const { pool, executeMock, connExecuteMock, release } = createMockPool(sql => {
      if (sql.includes("plan_tier IN ('standard', 'premium', 'enterprise')")) {
        return [[{ id: workspaceId } as IdOnlyRow], []]
      }
      if (sql.includes('SELECT id, board_id') && sql.includes('FROM cards')) {
        return [[{ id: cardId, board_id: boardId } as PlannerCardLookupRow], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow()], []]
      }
      if (sql.includes('SELECT id') && sql.includes('FROM inbox_items')) {
        return [[{ id: inboxId } as IdOnlyRow], []]
      }
      if (sql.includes('FROM planner_focus_blocks')) {
        return [[blockRow], []]
      }
      if (sql.includes('FROM planner_block_cards pbc')) {
        return [[linkRow], []]
      }
      if (sql.includes('SELECT id FROM planner_block_cards')) {
        return [[], []]
      }
      if (
        sql.includes('INSERT INTO planner_block_cards') ||
        sql.includes('DELETE FROM planner_block_cards') ||
        sql.includes('DELETE FROM planner_focus_blocks')
      ) {
        return [{ affectedRows: 1 } as ResultSetHeader, []]
      }
      return [[], []]
    })

    const created: PlannerFocusBlockItem = await createPlannerBlock(
      authUser,
      {
        title: 'Bloque de código',
        startAt: startAt.toISOString(),
        endAt: endAt.toISOString(),
        cardIds: [cardId],
        inboxItemIds: [inboxId]
      },
      { pool }
    )

    expect(created.links).toHaveLength(1)
    expect(created.links[0].cardId).toBe(cardId)
    expect(release).toHaveBeenCalledTimes(1)

    await linkPlannerBlockItem(blockId, authUser, { cardId }, { pool })
    const unlinked = await unlinkPlannerBlockItem(blockId, authUser, { cardId }, { pool })
    expect(unlinked.deleted).toBe(true)

    const deleted = await deletePlannerBlock(blockId, authUser, { pool })
    expect(deleted).toEqual({ deleted: true, blockId })

    const allExecutedSql = [
      ...executeMock.mock.calls.map(c => String(c[0])),
      ...connExecuteMock.mock.calls.map(c => String(c[0]))
    ]
    const touchedCardDueDate = allExecutedSql.some(
      sql => sql.includes('UPDATE cards') || sql.includes('DELETE FROM cards')
    )
    expect(touchedCardDueDate).toBe(false)
  })

  it('valida acceso de tableros en lote sin N+1 y rechaza con 403 BOARD_ACCESS_DENIED en createPlannerBlock', async () => {
    const secondCardId = '77777777-7777-4777-8777-777777777772'
    const startAt = new Date('2026-12-16T09:00:00.000Z')
    const endAt = new Date('2026-12-16T10:00:00.000Z')

    const blockRow: PlannerFocusBlockRow = {
      id: blockId,
      user_id: userId,
      title: 'Bloque multi-tablero',
      start_at: startAt,
      end_at: endAt,
      notes: null,
      created_at: now,
      updated_at: now
    } as PlannerFocusBlockRow

    const batchMock = createMockPool(sql => {
      if (sql.includes("plan_tier IN ('standard', 'premium', 'enterprise')")) {
        return [[{ id: workspaceId } as IdOnlyRow], []]
      }
      if (sql.includes('SELECT id, board_id') && sql.includes('FROM cards')) {
        return [
          [
            { id: cardId, board_id: boardId } as PlannerCardLookupRow,
            { id: secondCardId, board_id: otherBoardId } as PlannerCardLookupRow
          ],
          []
        ]
      }
      if (sql.includes('FROM boards b')) {
        return [
          [
            {
              id: boardId,
              visibility: 'workspace',
              is_closed: 0,
              board_role: null,
              workspace_role: 'member'
            } as PlannerBoardAccessRow,
            {
              id: otherBoardId,
              visibility: 'private',
              is_closed: 0,
              board_role: 'member',
              workspace_role: null
            } as PlannerBoardAccessRow
          ],
          []
        ]
      }
      if (sql.includes('FROM planner_focus_blocks')) {
        return [[blockRow], []]
      }
      if (sql.includes('FROM planner_block_cards pbc')) {
        return [[], []]
      }
      return [[], []]
    })

    await createPlannerBlock(
      authUser,
      {
        title: 'Bloque multi-tablero',
        startAt: startAt.toISOString(),
        endAt: endAt.toISOString(),
        cardIds: [cardId, secondCardId]
      },
      { pool: batchMock.pool }
    )

    const boardBatchQueries = batchMock.executeMock.mock.calls.filter(call =>
      String(call[0]).includes('FROM boards b')
    )
    expect(boardBatchQueries).toHaveLength(1)

    const deniedMock = createMockPool(sql => {
      if (sql.includes("plan_tier IN ('standard', 'premium', 'enterprise')")) {
        return [[{ id: workspaceId } as IdOnlyRow], []]
      }
      if (sql.includes('SELECT id, board_id') && sql.includes('FROM cards')) {
        return [[{ id: cardId, board_id: boardId } as PlannerCardLookupRow], []]
      }
      if (sql.includes('FROM boards b')) {
        return [
          [
            {
              id: boardId,
              visibility: 'workspace',
              is_closed: 1,
              board_role: null,
              workspace_role: 'member'
            } as PlannerBoardAccessRow
          ],
          []
        ]
      }
      return [[], []]
    })

    await expect(
      createPlannerBlock(
        authUser,
        {
          title: 'Bloque denegado',
          startAt: startAt.toISOString(),
          endAt: endAt.toISOString(),
          cardIds: [cardId]
        },
        { pool: deniedMock.pool }
      )
    ).rejects.toMatchObject({ statusCode: 403, code: 'BOARD_ACCESS_DENIED' })

    const adminMock = createMockPool(sql => {
      if (sql.includes('SELECT id, board_id') && sql.includes('FROM cards')) {
        return [[{ id: cardId, board_id: boardId } as PlannerCardLookupRow], []]
      }
      if (sql.includes('FROM planner_focus_blocks')) {
        return [[blockRow], []]
      }
      if (sql.includes('FROM planner_block_cards pbc')) {
        return [[], []]
      }
      return [[], []]
    })

    await createPlannerBlock(
      { ...authUser, role: 'admin' },
      {
        title: 'Bloque admin',
        startAt: startAt.toISOString(),
        endAt: endAt.toISOString(),
        cardIds: [cardId]
      },
      { pool: adminMock.pool }
    )
    expect(
      adminMock.executeMock.mock.calls.filter(call => String(call[0]).includes('FROM boards b'))
    ).toHaveLength(0)
  })

  it('expone endpoints HTTP /api/inbox y /api/planner con validación Zod y respuestas estándar', async () => {
    const { pool } = createMockPool(sql => {
      if (sql.includes('FROM user_sessions s')) {
        return [[sessionRow], []]
      }
      if (sql.includes('FROM inbox_items')) {
        return [[buildInboxRow()], []]
      }
      if (sql.includes("plan_tier IN ('standard', 'premium', 'enterprise')")) {
        return [[], []]
      }
      return [[], []]
    })

    const app = createApp(createTestConfig(), pool)
    const server = http.createServer(app)
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const address = server.address() as AddressInfo
    const baseUrl = `http://127.0.0.1:${address.port}`

    try {
      const inboxRes = await requestJson<ApiSuccessResponse<InboxListResponse>>(
        baseUrl,
        'GET',
        '/api/inbox',
        { token: 'valid-token' }
      )
      expect(inboxRes.status).toBe(200)
      expect(inboxRes.body.data.items).toHaveLength(1)

      const freeWriteRes = await requestJson<ApiErrorResponse>(
        baseUrl,
        'POST',
        '/api/planner/blocks',
        {
          token: 'valid-token',
          body: {
            title: 'Bloque bloqueado',
            startAt: '2026-12-16T09:00:00.000Z',
            endAt: '2026-12-16T10:00:00.000Z'
          }
        }
      )
      expect(freeWriteRes.status).toBe(403)
      expect(freeWriteRes.body.error.code).toBe('PLAN_UPGRADE_REQUIRED')

      const badInboxBody = await requestJson<ApiErrorResponse>(baseUrl, 'POST', '/api/inbox', {
        token: 'valid-token',
        body: { title: '' }
      })
      expect(badInboxBody.status).toBe(400)
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()))
    }

    const dummyInbox: InboxItemSummary = {
      id: inboxId,
      userId,
      title: 'Test',
      description: null,
      dueDate: null,
      isDone: false,
      position: 1000,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString()
    }
    expect(dummyInbox.id).toBe(inboxId)
  })
})
