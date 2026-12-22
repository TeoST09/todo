import http from 'node:http'
import type { Socket } from 'node:net'
import { PassThrough } from 'node:stream'
import type { Express } from 'express'
import type { Pool, PoolConnection } from 'mysql2/promise'
import { describe, expect, it, vi } from 'vitest'
import { createApp } from '@/app'
import { parseEnvConfig } from '@/config/env'
import { scope14PerformanceIndexesMigration } from '@/db/migrations/003_scope14_performance_indexes'
import { allMigrations } from '@/db/migrations/index'
import type {
  ApiErrorResponse,
  ApiSuccessResponse,
  HttpResponseEndFn,
  HttpResponseWriteFn,
  InjectedHttpResponse
} from '@/types/api'
import type { SessionAuthRow } from '@/types/auth'
import type {
  BoardAccessRow,
  BoardMemberRow,
  SampleBoardEnsureResult,
  SampleBoardIdRow,
  SampleWorkspaceRow
} from '@/types/board'
import type { WorkspaceCountResultRow } from '@/types/workspace'

const userId = '11111111-1111-4111-8111-111111111111'
const workspaceId = '22222222-2222-4222-8222-222222222222'
const sampleBoardId = '55555555-5555-4555-8555-555555555555'

const sessionRow: SessionAuthRow = {
  session_id: '77777777-7777-4777-8777-777777777777',
  session_last_seen_at: new Date(),
  user_id: userId,
  email: 'sofia@ejemplo.com',
  username: 'sofiadev',
  full_name: 'Sofía Mendoza',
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

const buildSampleBoardAccessRow = (boardId: string, wsId: string): BoardAccessRow =>
  ({
    id: boardId,
    workspace_id: wsId,
    collection_id: null,
    title: 'Primeros pasos',
    description: 'Tablero de ejemplo para explorar listas, tarjetas y flujos de trabajo.',
    visibility: 'workspace',
    public_share_token: null,
    background_type: 'gradient',
    background_value: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 52%, #0284c7 100%)',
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
    created_at: new Date('2026-01-01T10:00:00.000Z'),
    updated_at: new Date('2026-01-01T10:00:00.000Z'),
    workspace_name: 'Espacio personal',
    workspace_slug: 'sofia-mendoza-demo',
    workspace_visibility: 'private',
    workspace_who_can_create_boards: 'any_member',
    workspace_plan_tier: 'free',
    workspace_previous_plan_tier: null,
    board_role: 'admin',
    workspace_role: 'owner'
  }) as BoardAccessRow

const injectRequest = async (
  app: Express,
  method: string,
  url: string,
  headers?: Record<string, string>
): Promise<InjectedHttpResponse> => {
  const reqSocket = new PassThrough() as unknown as Socket
  Object.defineProperty(reqSocket, 'remoteAddress', { value: '127.0.0.1' })
  const resSocket = new PassThrough() as unknown as Socket
  resSocket.resume()

  const req = new http.IncomingMessage(reqSocket)
  req.method = method
  req.url = url

  const normalizedHeaders: Record<string, string> = {}
  for (const [key, value] of Object.entries(headers ?? {})) {
    normalizedHeaders[key.toLowerCase()] = value
  }
  req.headers = normalizedHeaders

  const res = new http.ServerResponse(req)
  res.assignSocket(resSocket)

  const responseChunks: Buffer[] = []
  const originalWrite = res.write.bind(res)
  const originalEnd = res.end.bind(res)

  const captureChunk = (chunk: unknown): void => {
    if (typeof chunk === 'string') {
      responseChunks.push(Buffer.from(chunk, 'utf8'))
    } else if (Buffer.isBuffer(chunk)) {
      responseChunks.push(chunk)
    } else if (chunk instanceof Uint8Array) {
      responseChunks.push(Buffer.from(chunk))
    }
  }

  return new Promise((resolve, reject) => {
    res.write = ((chunk: unknown, ...rest: unknown[]): boolean => {
      captureChunk(chunk)
      return (originalWrite as HttpResponseWriteFn)(chunk, ...rest)
    }) as typeof res.write

    res.end = ((chunk?: unknown, ...rest: unknown[]): http.ServerResponse => {
      if (chunk !== undefined) {
        captureChunk(chunk)
      }
      const result = (originalEnd as HttpResponseEndFn)(chunk, ...rest)
      resolve({
        status: res.statusCode,
        bodyText: Buffer.concat(responseChunks).toString('utf8')
      })
      return result
    }) as typeof res.end

    res.on('error', reject)
    app(req, res)
    req.push(null)
  })
}

const countChar = (input: string, target: string): number =>
  input.split('').filter(char => char === target).length

describe('Scope 14 — Índices de rendimiento y endpoint de tablero de ejemplo', () => {
  it('registra la migración 003_scope14_performance_indexes con los 3 índices compuestos', () => {
    expect(allMigrations).toContain(scope14PerformanceIndexesMigration)
    expect(scope14PerformanceIndexesMigration.id).toBe('003_scope14_performance_indexes')
    expect(scope14PerformanceIndexesMigration.statements).toEqual([
      'CREATE INDEX idx_cards_board_arch_pos ON cards (board_id, is_archived, position)',
      'CREATE INDEX idx_notifications_user_created ON notifications (user_id, created_at)',
      'CREATE INDEX idx_inbox_items_user_pos ON inbox_items (user_id, position)'
    ])

    for (const statement of scope14PerformanceIndexesMigration.statements) {
      expect(statement.trim().endsWith(';')).toBe(false)
      expect(countChar(statement, '(')).toBe(countChar(statement, ')'))
    }
  })

  it('rechaza POST /api/boards/sample-board con 401 sin sesión autenticada', async () => {
    const pool = {
      execute: vi.fn().mockResolvedValue([[]])
    } as unknown as Pool

    const app = createApp(createTestConfig(), pool)
    const response = await injectRequest(app, 'POST', '/api/boards/sample-board')
    const parsed = JSON.parse(response.bodyText) as ApiErrorResponse

    expect(response.status).toBe(401)
    expect(parsed.ok).toBe(false)
    expect(parsed.error.code).toBe('UNAUTHORIZED')
  })

  it('devuelve 200 de forma idempotente cuando el tablero "Primeros pasos" ya existe abierto', async () => {
    const getConnection = vi.fn()
    const pool = {
      getConnection,
      execute: vi.fn().mockImplementation(async (sql: string) => {
        if (sql.includes('FROM user_sessions')) {
          return [[sessionRow]]
        }
        if (sql.includes('UPDATE user_sessions SET last_seen_at')) {
          return [{ affectedRows: 1 }]
        }
        if (sql.includes('FROM boards b') && sql.includes('AND b.title = ?')) {
          return [[{ id: sampleBoardId } as SampleBoardIdRow]]
        }
        if (sql.includes('FROM boards b') && sql.includes('w.plan_tier AS workspace_plan_tier')) {
          return [[buildSampleBoardAccessRow(sampleBoardId, workspaceId)]]
        }
        if (sql.includes('FROM board_members bm')) {
          return [
            [
              {
                user_id: userId,
                username: 'sofiadev',
                full_name: 'Sofía Mendoza',
                avatar_url: null,
                role: 'admin',
                joined_at: new Date('2026-01-01T10:00:00.000Z')
              } as BoardMemberRow
            ]
          ]
        }
        return [[]]
      })
    } as unknown as Pool

    const app = createApp(createTestConfig(), pool)
    const response = await injectRequest(app, 'POST', '/api/boards/sample-board', {
      authorization: 'Bearer session-token-valido'
    })
    const parsed = JSON.parse(response.bodyText) as ApiSuccessResponse<SampleBoardEnsureResult>

    expect(response.status).toBe(200)
    expect(parsed.ok).toBe(true)
    expect(parsed.data.created).toBe(false)
    expect(parsed.data.board.id).toBe(sampleBoardId)
    expect(parsed.data.board.title).toBe('Primeros pasos')
    expect(getConnection).not.toHaveBeenCalled()
  })

  it('crea "Espacio personal" y "Primeros pasos" con 201 cuando no existen y libera conexión', async () => {
    let createdBoardId = sampleBoardId
    let createdWorkspaceId = workspaceId

    const connExecute = vi.fn().mockImplementation(async (sql: string, params: unknown[]) => {
      if (sql.includes('FROM workspaces w') && sql.includes('w.owner_id = ?')) {
        return [[]]
      }
      if (sql.includes('INSERT INTO workspaces')) {
        createdWorkspaceId = String(params[0])
        return [{ affectedRows: 1 }]
      }
      if (sql.includes('INSERT INTO boards')) {
        createdBoardId = String(params[0])
        return [{ affectedRows: 1 }]
      }
      return [{ affectedRows: 1 }]
    })

    const mockConn = {
      beginTransaction: vi.fn().mockResolvedValue(undefined),
      commit: vi.fn().mockResolvedValue(undefined),
      rollback: vi.fn().mockResolvedValue(undefined),
      release: vi.fn(),
      execute: connExecute
    } as unknown as PoolConnection

    const pool = {
      getConnection: vi.fn().mockResolvedValue(mockConn),
      execute: vi.fn().mockImplementation(async (sql: string) => {
        if (sql.includes('FROM user_sessions')) {
          return [[sessionRow]]
        }
        if (sql.includes('UPDATE user_sessions SET last_seen_at')) {
          return [{ affectedRows: 1 }]
        }
        if (sql.includes('FROM boards b') && sql.includes('AND b.title = ?')) {
          return [[]]
        }
        if (sql.includes('FROM boards b') && sql.includes('w.plan_tier AS workspace_plan_tier')) {
          return [[buildSampleBoardAccessRow(createdBoardId, createdWorkspaceId)]]
        }
        if (sql.includes('FROM board_members bm')) {
          return [
            [
              {
                user_id: userId,
                username: 'sofiadev',
                full_name: 'Sofía Mendoza',
                avatar_url: null,
                role: 'admin',
                joined_at: new Date('2026-01-01T10:00:00.000Z')
              } as BoardMemberRow
            ]
          ]
        }
        return [[]]
      })
    } as unknown as Pool

    const app = createApp(createTestConfig(), pool)
    const response = await injectRequest(app, 'POST', '/api/boards/sample-board', {
      authorization: 'Bearer session-token-valido'
    })
    const parsed = JSON.parse(response.bodyText) as ApiSuccessResponse<SampleBoardEnsureResult>

    expect(response.status).toBe(201)
    expect(parsed.ok).toBe(true)
    expect(parsed.data.created).toBe(true)
    expect(parsed.data.board.id).toBe(createdBoardId)
    expect(parsed.data.board.title).toBe('Primeros pasos')

    const executedSqls = connExecute.mock.calls.map(call => String(call[0]))
    expect(executedSqls.some(sql => sql.includes('INSERT INTO workspaces'))).toBe(true)
    expect(executedSqls.some(sql => sql.includes('INSERT INTO boards'))).toBe(true)
    expect(executedSqls.some(sql => sql.includes('INSERT INTO lists'))).toBe(true)
    expect(executedSqls.some(sql => sql.includes('INSERT INTO cards'))).toBe(true)
    expect(
      executedSqls.every(sql => !sql.includes('INSERT INTO') || sql.includes('UTC_TIMESTAMP(3)'))
    ).toBe(true)
    expect(mockConn.commit).toHaveBeenCalledTimes(1)
    expect(mockConn.release).toHaveBeenCalledTimes(1)
  })

  it('respeta la cuota de tableros abiertos del workspace existente y hace rollback liberando conexión', async () => {
    const connExecute = vi.fn().mockImplementation(async (sql: string) => {
      if (sql.includes('FROM workspaces w') && sql.includes('w.owner_id = ?')) {
        return [[{ id: workspaceId, plan_tier: 'free' } as SampleWorkspaceRow]]
      }
      if (sql.includes('SELECT COUNT(*) AS total FROM boards')) {
        return [[{ total: 10 } as WorkspaceCountResultRow]]
      }
      return [[]]
    })

    const mockConn = {
      beginTransaction: vi.fn().mockResolvedValue(undefined),
      commit: vi.fn().mockResolvedValue(undefined),
      rollback: vi.fn().mockResolvedValue(undefined),
      release: vi.fn(),
      execute: connExecute
    } as unknown as PoolConnection

    const pool = {
      getConnection: vi.fn().mockResolvedValue(mockConn),
      execute: vi.fn().mockImplementation(async (sql: string) => {
        if (sql.includes('FROM user_sessions')) {
          return [[sessionRow]]
        }
        if (sql.includes('UPDATE user_sessions SET last_seen_at')) {
          return [{ affectedRows: 1 }]
        }
        if (sql.includes('FROM boards b') && sql.includes('AND b.title = ?')) {
          return [[]]
        }
        return [[]]
      })
    } as unknown as Pool

    const app = createApp(createTestConfig(), pool)
    const response = await injectRequest(app, 'POST', '/api/boards/sample-board', {
      authorization: 'Bearer session-token-valido'
    })
    const parsed = JSON.parse(response.bodyText) as ApiErrorResponse

    expect(response.status).toBe(403)
    expect(parsed.ok).toBe(false)
    expect(parsed.error.code).toBe('PLAN_UPGRADE_REQUIRED')
    expect(mockConn.rollback).toHaveBeenCalledTimes(1)
    expect(mockConn.commit).not.toHaveBeenCalled()
    expect(mockConn.release).toHaveBeenCalledTimes(1)
  })
})
