import fs from 'node:fs/promises'
import http from 'node:http'
import type { Socket } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { PassThrough } from 'node:stream'
import type { Express } from 'express'
import type { Pool, PoolConnection, ResultSetHeader } from 'mysql2/promise'
import { describe, expect, it, vi } from 'vitest'
import { createApp } from '@/app'
import { parseEnvConfig } from '@/config/env'
import {
  addBoardMember,
  copyBoard,
  getBoardArchivedItems,
  getBoardDetail,
  listClosedBoards,
  revokeBoardShareLink,
  uploadBoardBackground
} from '@/services/boardService'
import {
  acceptWorkspaceInvitation,
  assignBoardToCollection,
  removeWorkspaceMember
} from '@/services/workspaceService'
import type { ApiErrorResponse, ApiSuccessResponse } from '@/types/api'
import type { AuthUser, SessionAuthRow } from '@/types/auth'
import type {
  BoardAccessRow,
  BoardCardRow,
  BoardChecklistItemRow,
  BoardChecklistRow,
  BoardLabelRow,
  BoardListRow,
  CustomFieldDefinitionRow,
  PublicBoardHeaderRow,
  PublicBoardResponse
} from '@/types/board'
import type {
  BoardCollectionRow,
  WorkspaceAccessRow,
  WorkspaceBoardListRow,
  WorkspaceCollectionsResponse,
  WorkspaceInvitationAcceptRow,
  WorkspaceListItem,
  WorkspaceListRow,
  WorkspaceMemberRow
} from '@/types/workspace'

const userId = '11111111-1111-4111-8111-111111111111'
const workspaceId = '22222222-2222-4222-8222-222222222222'
const boardId = '44444444-4444-4444-8444-444444444444'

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
  session_last_seen_at: new Date(),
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

const createTestConfig = (uploadDir = 'uploads') =>
  parseEnvConfig({
    APP_ENV: 'dev',
    PORT: '4000',
    CORS_ORIGIN: 'http://localhost:5173',
    DB_HOST: '127.0.0.1',
    DB_USER: 'root',
    DB_NAME: 'todokanban',
    JWT_SECRET: 'dev-secret-key-for-unit-tests-1234',
    UPLOAD_DIR: uploadDir
  })

const buildWorkspaceRow = (overrides?: Partial<WorkspaceAccessRow>): WorkspaceAccessRow =>
  ({
    id: workspaceId,
    name: 'Equipo Core',
    slug: 'equipo-core',
    description: 'Espacio principal',
    visibility: 'private',
    who_can_create_boards: 'any_member',
    plan_tier: 'free',
    previous_plan_tier: null,
    owner_id: userId,
    created_at: new Date('2026-01-01T10:00:00.000Z'),
    updated_at: new Date('2026-01-02T10:00:00.000Z'),
    member_role: 'owner',
    ...overrides
  }) as WorkspaceAccessRow

const buildBoardAccessRow = (overrides?: Partial<BoardAccessRow>): BoardAccessRow =>
  ({
    id: boardId,
    workspace_id: workspaceId,
    collection_id: null,
    title: 'Sprint Principal',
    description: 'Seguimiento de tareas',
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
    created_at: new Date('2026-01-01T10:00:00.000Z'),
    updated_at: new Date('2026-01-02T10:00:00.000Z'),
    workspace_name: 'Equipo Core',
    workspace_slug: 'equipo-core',
    workspace_visibility: 'private',
    workspace_who_can_create_boards: 'any_member',
    workspace_plan_tier: 'free',
    workspace_previous_plan_tier: null,
    board_role: 'admin',
    workspace_role: 'owner',
    ...overrides
  }) as BoardAccessRow

const injectRequest = async (
  app: Express,
  options: {
    method: string
    url: string
    headers?: Record<string, string>
    body?: unknown
  }
): Promise<{
  status: number
  text: string
  json: <TBody>() => TBody
}> => {
  const reqSocket = new PassThrough() as unknown as Socket
  Object.defineProperty(reqSocket, 'remoteAddress', { value: '127.0.0.1' })

  const resSocket = new PassThrough() as unknown as Socket
  resSocket.resume()

  const req = new http.IncomingMessage(reqSocket)
  req.method = options.method
  req.url = options.url

  const normalizedHeaders: Record<string, string> = {}
  for (const [key, value] of Object.entries(options.headers ?? {})) {
    normalizedHeaders[key.toLowerCase()] = value
  }

  let bodyBuffer: Buffer | null = null
  if (options.body !== undefined) {
    bodyBuffer = Buffer.from(JSON.stringify(options.body), 'utf8')
    if (!normalizedHeaders['content-type']) {
      normalizedHeaders['content-type'] = 'application/json'
    }
    normalizedHeaders['content-length'] = String(bodyBuffer.byteLength)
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
      return (originalWrite as (...args: unknown[]) => boolean)(chunk, ...rest)
    }) as typeof res.write

    res.end = ((chunk?: unknown, ...rest: unknown[]): http.ServerResponse => {
      if (chunk !== undefined) {
        captureChunk(chunk)
      }
      const result = (originalEnd as (...args: unknown[]) => http.ServerResponse)(chunk, ...rest)
      const text = Buffer.concat(responseChunks).toString('utf8')
      resolve({
        status: res.statusCode,
        text,
        json: <TBody>() => JSON.parse(text) as TBody
      })
      return result
    }) as typeof res.end

    res.on('error', reject)
    app(req, res)

    if (bodyBuffer) {
      req.push(bodyBuffer)
    }
    req.push(null)
  })
}

const createValidPngBuffer = (): Buffer =>
  Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52
  ])

describe('Workspaces, Board Collections y Boards — cuotas, anti-IDOR, copia y fondos', () => {
  it('lista workspaces con tableros favoritos primero en consultas por lote', async () => {
    const executeMock = vi.fn(async (sql: string) => {
      if (sql.includes('FROM user_sessions')) {
        return [[sessionRow], []]
      }
      if (sql.includes('FROM workspaces w') && sql.includes('INNER JOIN workspace_members')) {
        const rows: WorkspaceListRow[] = [
          {
            id: workspaceId,
            name: 'Equipo Core',
            slug: 'equipo-core',
            description: 'Espacio principal',
            visibility: 'private',
            who_can_create_boards: 'any_member',
            plan_tier: 'free',
            previous_plan_tier: null,
            owner_id: userId,
            user_role: 'owner',
            created_at: new Date('2026-01-01T10:00:00.000Z'),
            updated_at: new Date('2026-01-02T10:00:00.000Z')
          } as WorkspaceListRow
        ]
        return [rows, []]
      }
      if (sql.includes('FROM workspace_members') && sql.includes('GROUP BY workspace_id')) {
        return [[{ workspace_id: workspaceId, total: 3 }], []]
      }
      if (sql.includes('FROM boards') && sql.includes('GROUP BY workspace_id')) {
        return [[{ workspace_id: workspaceId, total: 2 }], []]
      }
      if (sql.includes('FROM boards b') && sql.includes('LEFT JOIN board_stars')) {
        const rows: WorkspaceBoardListRow[] = [
          {
            id: '55555555-5555-4555-8555-555555555555',
            workspace_id: workspaceId,
            collection_id: null,
            title: 'Favorito Q3',
            description: null,
            visibility: 'workspace',
            background_type: 'gradient',
            background_value: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
            is_closed: 0,
            is_template: 0,
            is_starred: 1,
            updated_at: new Date('2026-01-02T10:00:00.000Z')
          } as WorkspaceBoardListRow,
          {
            id: '66666666-6666-4666-8666-666666666666',
            workspace_id: workspaceId,
            collection_id: null,
            title: 'Backlog Regular',
            description: null,
            visibility: 'workspace',
            background_type: 'solid',
            background_value: '#0f172a',
            is_closed: 0,
            is_template: 0,
            is_starred: 0,
            updated_at: new Date('2026-01-03T10:00:00.000Z')
          } as WorkspaceBoardListRow
        ]
        return [rows, []]
      }
      return [[], []]
    })

    const mockPool = { execute: executeMock } as unknown as Pool
    const app = createApp(createTestConfig(), mockPool)

    const response = await injectRequest(app, {
      method: 'GET',
      url: '/api/workspaces',
      headers: { authorization: 'Bearer test-session-token' }
    })

    expect(response.status).toBe(200)
    const body = response.json<ApiSuccessResponse<{ workspaces: WorkspaceListItem[] }>>()
    expect(body.ok).toBe(true)
    expect(body.data.workspaces[0]?.boards[0]?.isStarred).toBe(true)
    expect(body.data.workspaces[0]?.boards[0]?.title).toBe('Favorito Q3')
    expect(body.data.workspaces[0]?.membersCount).toBe(3)
    const executedSqls = executeMock.mock.calls.map(call => String(call[0]))
    expect(
      executedSqls.some(sql => sql.includes('FROM workspaces w') && sql.includes('LIMIT 100'))
    ).toBe(true)
    expect(
      executedSqls.some(sql => sql.includes('FROM boards b') && sql.includes('LIMIT 500'))
    ).toBe(true)
  })

  it('bloquea invitaciones cuando el plan Free alcanza el tope de 10 colaboradores', async () => {
    const executeMock = vi.fn(async (sql: string) => {
      if (sql.includes('FROM user_sessions')) {
        return [[sessionRow], []]
      }
      if (sql.includes('FROM workspaces w') && sql.includes('LEFT JOIN workspace_members')) {
        return [[buildWorkspaceRow({ plan_tier: 'free' })], []]
      }
      if (sql.includes('FROM workspace_members wm') && sql.includes('u.email = ?')) {
        return [[{ total: 0 }], []]
      }
      if (sql.includes('FROM workspace_members WHERE workspace_id = ?')) {
        return [[{ total: 8 }], []]
      }
      if (sql.includes('FROM workspace_invitations') && sql.includes('COUNT(*)')) {
        return [[{ total: 2 }], []]
      }
      return [[], []]
    })

    const mockPool = { execute: executeMock } as unknown as Pool
    const app = createApp(createTestConfig(), mockPool)

    const response = await injectRequest(app, {
      method: 'POST',
      url: `/api/workspaces/${workspaceId}/invitations`,
      headers: { authorization: 'Bearer test-session-token' },
      body: { email: 'nuevo@ejemplo.com', role: 'member' }
    })

    expect(response.status).toBe(403)
    const body = response.json<ApiErrorResponse>()
    expect(body.error.code).toBe('PLAN_UPGRADE_REQUIRED')
    expect(body.error.requiredPlan).toBe('standard')
  })

  it('permite GET en solo lectura para Board Collections tras downgrade y rechaza POST con PLAN_UPGRADE_REQUIRED', async () => {
    const downgradedWorkspace = buildWorkspaceRow({
      plan_tier: 'free',
      previous_plan_tier: 'premium'
    })

    const executeMock = vi.fn(async (sql: string) => {
      if (sql.includes('FROM user_sessions')) {
        return [[sessionRow], []]
      }
      if (sql.includes('FROM workspaces w') && sql.includes('LEFT JOIN workspace_members')) {
        return [[downgradedWorkspace], []]
      }
      if (sql.includes('COUNT(*) AS total FROM board_collections')) {
        return [[{ total: 1 }], []]
      }
      if (sql.includes('FROM board_collections') && sql.includes('ORDER BY name ASC')) {
        const rows: BoardCollectionRow[] = [
          {
            id: '88888888-8888-4888-8888-888888888888',
            workspace_id: workspaceId,
            name: 'Producto',
            color: 'blue',
            created_by: userId,
            created_at: new Date('2026-01-01T10:00:00.000Z')
          } as BoardCollectionRow
        ]
        return [rows, []]
      }
      return [[], []]
    })

    const mockPool = { execute: executeMock } as unknown as Pool
    const app = createApp(createTestConfig(), mockPool)

    const getRes = await injectRequest(app, {
      method: 'GET',
      url: `/api/workspaces/${workspaceId}/collections`,
      headers: { authorization: 'Bearer test-session-token' }
    })
    expect(getRes.status).toBe(200)
    const getBody = getRes.json<ApiSuccessResponse<WorkspaceCollectionsResponse>>()
    expect(getBody.data.readOnly).toBe(true)
    expect(getBody.data.requiredPlan).toBe('premium')
    expect(getBody.data.collections).toHaveLength(1)

    const postRes = await injectRequest(app, {
      method: 'POST',
      url: `/api/workspaces/${workspaceId}/collections`,
      headers: { authorization: 'Bearer test-session-token' },
      body: { name: 'Nueva Colección', color: 'emerald' }
    })
    expect(postRes.status).toBe(403)
    const postBody = postRes.json<ApiErrorResponse>()
    expect(postBody.error.code).toBe('PLAN_UPGRADE_REQUIRED')
    expect(postBody.error.requiredPlan).toBe('premium')
  })

  it('bloquea creación de tablero cuando el workspace Free ya tiene 10 tableros abiertos', async () => {
    const executeMock = vi.fn(async (sql: string) => {
      if (sql.includes('FROM user_sessions')) {
        return [[sessionRow], []]
      }
      if (sql.includes('FROM workspaces w') && sql.includes('LEFT JOIN workspace_members')) {
        return [[buildWorkspaceRow({ plan_tier: 'free' })], []]
      }
      if (sql.includes('FROM boards WHERE workspace_id = ? AND is_closed = 0')) {
        return [[{ total: 10 }], []]
      }
      return [[], []]
    })

    const mockPool = { execute: executeMock } as unknown as Pool
    const app = createApp(createTestConfig(), mockPool)

    const res = await injectRequest(app, {
      method: 'POST',
      url: '/api/boards',
      headers: { authorization: 'Bearer test-session-token' },
      body: {
        workspaceId,
        title: 'Tablero número 11',
        backgroundType: 'color',
        backgroundValue: '#0f172a'
      }
    })

    expect(res.status).toBe(403)
    const body = res.json<ApiErrorResponse>()
    expect(body.error.code).toBe('PLAN_UPGRADE_REQUIRED')
    expect(body.error.requiredPlan).toBe('standard')
  })

  it('sirve tablero público en solo lectura sin requerir autenticación vía shareToken', async () => {
    const executeMock = vi.fn(async (sql: string) => {
      if (sql.includes('WHERE b.public_share_token = ?')) {
        const rows: PublicBoardHeaderRow[] = [
          {
            id: boardId,
            workspace_id: workspaceId,
            workspace_name: 'Equipo Core',
            title: 'Roadmap Público',
            description: 'Vista abierta',
            visibility: 'public',
            background_type: 'gradient',
            background_value: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
            show_card_covers: 1,
            updated_at: new Date('2026-01-05T10:00:00.000Z')
          } as PublicBoardHeaderRow
        ]
        return [rows, []]
      }
      return [[], []]
    })

    const mockPool = { execute: executeMock } as unknown as Pool
    const app = createApp(createTestConfig(), mockPool)

    const res = await injectRequest(app, {
      method: 'GET',
      url: '/api/boards/public/public-share-token-demo'
    })

    expect(res.status).toBe(200)
    const body = res.json<ApiSuccessResponse<{ board: PublicBoardResponse }>>()
    expect(body.data.board.readOnly).toBe(true)
    expect(body.data.board.canWrite).toBe(false)
    expect(body.data.board.effectiveRole).toBe('observer')
  })

  it('protege al último propietario al intentar eliminarlo del workspace', async () => {
    const executeMock = vi.fn(async (sql: string) => {
      if (sql.includes('FROM workspaces w') && sql.includes('LEFT JOIN workspace_members')) {
        return [[buildWorkspaceRow({ member_role: 'owner' })], []]
      }
      if (sql.includes('FROM workspace_members wm') && sql.includes('INNER JOIN users u')) {
        const rows: WorkspaceMemberRow[] = [
          {
            user_id: userId,
            email: authUser.email,
            username: authUser.username,
            full_name: authUser.fullName,
            avatar_url: null,
            role: 'owner',
            joined_at: new Date('2026-01-01T10:00:00.000Z')
          } as WorkspaceMemberRow
        ]
        return [rows, []]
      }
      if (sql.includes("role = 'owner'")) {
        return [[{ total: 1 }], []]
      }
      return [[], []]
    })

    const mockPool = { execute: executeMock } as unknown as Pool

    await expect(
      removeWorkspaceMember(workspaceId, userId, authUser, { pool: mockPool })
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'LAST_OWNER_PROTECTED'
    })
  })

  it('elimina el archivo de fondo subido mediante fs.unlink si falla la actualización en BD', async () => {
    const tempUploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tk-bg-test-'))

    const executeMock = vi.fn(async (sql: string) => {
      if (sql.includes('FROM boards b')) {
        return [[buildBoardAccessRow()], []]
      }
      if (sql.includes('UPDATE boards')) {
        throw new Error('DB update simulated failure')
      }
      return [[], []]
    })

    const mockPool = { execute: executeMock } as unknown as Pool

    await expect(
      uploadBoardBackground(boardId, authUser, createValidPngBuffer(), 'image/png', {
        pool: mockPool,
        config: createTestConfig(tempUploadDir)
      })
    ).rejects.toThrow('DB update simulated failure')

    const files = await fs.readdir(path.join(tempUploadDir, 'backgrounds'))
    expect(files).toHaveLength(0)

    await fs.rm(tempUploadDir, { recursive: true, force: true })
  })

  it('copia un tablero de forma selectiva usando INSERT multi-fila en transacción y UTC_TIMESTAMP(3)', async () => {
    const executedSqls: string[] = []
    const connectionExecute = vi.fn(async (sql: string) => {
      executedSqls.push(sql)

      if (sql.includes('FROM labels WHERE board_id = ?')) {
        const rows: BoardLabelRow[] = [
          {
            id: 'lbl-1',
            board_id: boardId,
            name: 'Urgente',
            color_key: 'rose',
            created_at: new Date()
          } as BoardLabelRow,
          {
            id: 'lbl-2',
            board_id: boardId,
            name: 'Backend',
            color_key: 'blue',
            created_at: new Date()
          } as BoardLabelRow
        ]
        return [rows, []]
      }
      if (sql.includes('FROM custom_field_definitions')) {
        const rows: CustomFieldDefinitionRow[] = [
          {
            id: 'cf-1',
            board_id: boardId,
            name: 'Prioridad',
            field_type: 'dropdown',
            options_json: ['Alta', 'Media'],
            show_on_front: 1,
            position: 1000
          } as CustomFieldDefinitionRow
        ]
        return [rows, []]
      }
      if (sql.includes('FROM lists') && sql.includes('is_archived = 0')) {
        const rows: BoardListRow[] = [
          {
            id: 'lst-1',
            board_id: boardId,
            title: 'Por hacer',
            position: 1000,
            color_key: 'slate',
            wip_limit: null,
            archived_at: null
          } as BoardListRow,
          {
            id: 'lst-2',
            board_id: boardId,
            title: 'En curso',
            position: 2000,
            color_key: 'blue',
            wip_limit: 5,
            archived_at: null
          } as BoardListRow
        ]
        return [rows, []]
      }
      if (sql.includes('FROM cards') && sql.includes('list_id IN')) {
        const rows: BoardCardRow[] = [
          {
            id: 'crd-1',
            board_id: boardId,
            list_id: 'lst-1',
            title: 'Tarea A',
            description: 'Detalle A',
            position: 1000,
            card_type: 'standard',
            link_url: null,
            is_separator: 0,
            is_done: 0,
            start_date: null,
            due_date: null,
            due_reminder_minutes: null,
            cover_type: 'color',
            cover_value: '#2563eb',
            cover_size: 'header',
            location_name: null,
            location_lat: null,
            location_lng: null,
            archived_at: null
          } as BoardCardRow,
          {
            id: 'crd-2',
            board_id: boardId,
            list_id: 'lst-2',
            title: 'Tarea B',
            description: 'Detalle B',
            position: 1000,
            card_type: 'standard',
            link_url: null,
            is_separator: 0,
            is_done: 0,
            start_date: null,
            due_date: null,
            due_reminder_minutes: null,
            cover_type: 'none',
            cover_value: null,
            cover_size: 'header',
            location_name: null,
            location_lat: null,
            location_lng: null,
            archived_at: null
          } as BoardCardRow
        ]
        return [rows, []]
      }
      if (sql.includes('FROM card_labels')) {
        return [[{ card_id: 'crd-1', label_id: 'lbl-1' }], []]
      }
      if (sql.includes('FROM custom_field_values')) {
        return [
          [
            {
              card_id: 'crd-1',
              field_id: 'cf-1',
              value_text: 'Alta',
              value_number: null,
              value_date: null,
              value_boolean: null
            }
          ],
          []
        ]
      }
      if (sql.includes('FROM checklists')) {
        const rows: BoardChecklistRow[] = [
          {
            id: 'chk-1',
            card_id: 'crd-1',
            title: 'Checklist QA',
            position: 1000
          } as BoardChecklistRow
        ]
        return [rows, []]
      }
      if (sql.includes('FROM checklist_items')) {
        const rows: BoardChecklistItemRow[] = [
          {
            id: 'item-1',
            checklist_id: 'chk-1',
            title: 'Probar endpoints',
            is_completed: 0,
            position: 1000,
            assignee_id: null,
            due_date: null
          } as BoardChecklistItemRow
        ]
        return [rows, []]
      }

      return [{ affectedRows: 1 } as ResultSetHeader, []]
    })

    const mockConnection = {
      beginTransaction: vi.fn().mockResolvedValue(undefined),
      commit: vi.fn().mockResolvedValue(undefined),
      rollback: vi.fn().mockResolvedValue(undefined),
      release: vi.fn(),
      execute: connectionExecute
    } as unknown as PoolConnection

    const poolExecute = vi.fn(async (sql: string) => {
      if (sql.includes('FROM boards b')) {
        return [[buildBoardAccessRow()], []]
      }
      if (sql.includes('FROM workspaces w') && sql.includes('LEFT JOIN workspace_members')) {
        return [[buildWorkspaceRow()], []]
      }
      if (sql.includes('COUNT(*) AS total FROM boards')) {
        return [[{ total: 2 }], []]
      }
      return [[], []]
    })

    const mockPool = {
      execute: poolExecute,
      getConnection: vi.fn().mockResolvedValue(mockConnection)
    } as unknown as Pool

    const result = await copyBoard(
      boardId,
      authUser,
      {
        newTitle: 'Sprint Principal (Copia)',
        copyLists: true,
        copyCards: true,
        copyLabels: true,
        copyChecklists: true,
        copyCustomFields: true
      },
      { pool: mockPool }
    )

    expect(result.copiedCounts).toEqual({
      lists: 2,
      cards: 2,
      labels: 2,
      checklists: 1,
      customFields: 1,
      members: 1
    })

    // Verifica 1 solo INSERT multi-fila por tabla (sin N+1) y cero uso de NOW(3)
    const listInserts = executedSqls.filter(sql => sql.includes('INSERT INTO lists'))
    const cardInserts = executedSqls.filter(sql => sql.includes('INSERT INTO cards'))
    expect(listInserts).toHaveLength(1)
    expect(cardInserts).toHaveLength(1)
    expect(executedSqls.some(sql => /NOW\s*\(/i.test(sql))).toBe(false)
    expect(executedSqls.some(sql => sql.includes('UTC_TIMESTAMP(3)'))).toBe(true)
  })

  it('acepta invitaciones validas y bloquea invitaciones expiradas o cuando se excede la cuota Free', async () => {
    const invitationRow: WorkspaceInvitationAcceptRow = {
      id: '88888888-8888-4888-8888-888888888888',
      workspace_id: workspaceId,
      email: authUser.email,
      role: 'member',
      invited_by: '33333333-3333-4333-8333-333333333333',
      expires_at: new Date('2027-01-01T00:00:00.000Z'),
      accepted_at: null,
      revoked_at: null,
      created_at: new Date('2026-01-01T00:00:00.000Z'),
      workspace_name: 'Equipo Core',
      plan_tier: 'free'
    } as WorkspaceInvitationAcceptRow

    const buildTxPool = (memberCount: number, hasInvite: boolean): Pool => {
      const connectionExecute = vi.fn(async (sql: string) => {
        if (sql.includes('FROM workspace_invitations wi')) {
          return [hasInvite ? [invitationRow] : [], []]
        }
        if (sql.includes('WHERE workspace_id = ? AND user_id = ?')) {
          return [[{ total: 0 }], []]
        }
        if (sql.includes('COUNT(*) AS total FROM workspace_members')) {
          return [[{ total: memberCount }], []]
        }
        return [{ affectedRows: 1 } as ResultSetHeader, []]
      })

      const mockConnection = {
        beginTransaction: vi.fn().mockResolvedValue(undefined),
        commit: vi.fn().mockResolvedValue(undefined),
        rollback: vi.fn().mockResolvedValue(undefined),
        release: vi.fn(),
        execute: connectionExecute
      } as unknown as PoolConnection

      return {
        getConnection: vi.fn().mockResolvedValue(mockConnection)
      } as unknown as Pool
    }

    const accepted = await acceptWorkspaceInvitation('valid-invite-token', authUser, {
      pool: buildTxPool(4, true)
    })
    expect(accepted.workspaceId).toBe(workspaceId)
    expect(accepted.role).toBe('member')

    await expect(
      acceptWorkspaceInvitation('expired-token', authUser, { pool: buildTxPool(4, false) })
    ).rejects.toMatchObject({
      statusCode: 400,
      code: 'INVALID_OR_EXPIRED_INVITATION'
    })

    await expect(
      acceptWorkspaceInvitation('quota-full-token', authUser, { pool: buildTxPool(10, true) })
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'PLAN_UPGRADE_REQUIRED'
    })
  })

  it('revoca y regenera el enlace publico solo para administradores y oculta publicShareToken a no-admins', async () => {
    const adminPool = {
      execute: vi.fn(async (sql: string) => {
        if (sql.includes('FROM boards b')) {
          return [
            [
              buildBoardAccessRow({
                visibility: 'public',
                public_share_token: 'initial-public-token',
                board_role: 'admin',
                workspace_role: 'owner'
              })
            ],
            []
          ]
        }
        return [[], []]
      })
    } as unknown as Pool

    const rotated = await revokeBoardShareLink(boardId, authUser, {}, { pool: adminPool })
    expect(rotated.visibility).toBe('public')
    expect(rotated.publicShareToken).not.toBeNull()
    expect(rotated.publicShareToken).not.toBe('initial-public-token')

    const disabled = await revokeBoardShareLink(
      boardId,
      authUser,
      { disablePublic: true },
      { pool: adminPool }
    )
    expect(disabled.visibility).toBe('workspace')
    expect(disabled.publicShareToken).toBeNull()

    const adminDetail = await getBoardDetail(boardId, authUser, { pool: adminPool })
    expect(adminDetail.publicShareToken).toBe('initial-public-token')

    const memberPool = {
      execute: vi.fn(async (sql: string) => {
        if (sql.includes('FROM boards b')) {
          return [
            [
              buildBoardAccessRow({
                visibility: 'public',
                public_share_token: 'secret-public-token',
                board_role: 'member',
                workspace_role: 'member'
              })
            ],
            []
          ]
        }
        return [[], []]
      })
    } as unknown as Pool

    const memberDetail = await getBoardDetail(boardId, authUser, { pool: memberPool })
    expect(memberDetail.publicShareToken).toBeNull()
    expect(memberDetail.canManageBoard).toBe(false)

    await expect(
      revokeBoardShareLink(boardId, authUser, { disablePublic: true }, { pool: memberPool })
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'BOARD_ADMIN_REQUIRED'
    })
  })

  it('bloquea addBoardMember si el usuario objetivo no pertenece al workspace y permite miembros validos', async () => {
    const targetUserId = '55555555-5555-4555-8555-555555555555'

    const nonMemberExecute = vi.fn(async (sql: string) => {
      if (sql.includes('FROM boards b')) {
        return [[buildBoardAccessRow()], []]
      }
      if (sql.includes('FROM users WHERE id = ?')) {
        return [[{ id: targetUserId, is_active: 1 }], []]
      }
      if (sql.includes('SELECT role FROM workspace_members WHERE workspace_id = ?')) {
        return [[], []]
      }
      return [[], []]
    })

    await expect(
      addBoardMember(
        boardId,
        authUser,
        { userId: targetUserId, role: 'member' },
        { pool: { execute: nonMemberExecute } as unknown as Pool }
      )
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'WORKSPACE_MEMBERSHIP_REQUIRED'
    })
    expect(
      nonMemberExecute.mock.calls.some(call =>
        String(call[0]).includes('INSERT INTO board_members')
      )
    ).toBe(false)

    const validMemberExecute = vi.fn(async (sql: string) => {
      if (sql.includes('FROM boards b')) {
        return [[buildBoardAccessRow()], []]
      }
      if (sql.includes('FROM users WHERE id = ?')) {
        return [[{ id: targetUserId, is_active: 1 }], []]
      }
      if (sql.includes('SELECT role FROM workspace_members WHERE workspace_id = ?')) {
        return [[{ role: 'member' }], []]
      }
      if (sql.includes('FROM board_members bm') && sql.includes('bm.user_id = ?')) {
        return [
          [
            {
              user_id: targetUserId,
              username: 'carlosdev',
              full_name: 'Carlos Ruiz',
              avatar_url: null,
              role: 'member',
              joined_at: new Date('2026-01-05T10:00:00.000Z')
            }
          ],
          []
        ]
      }
      return [{ affectedRows: 1 } as ResultSetHeader, []]
    })

    const added = await addBoardMember(
      boardId,
      authUser,
      { userId: targetUserId, role: 'member' },
      { pool: { execute: validMemberExecute } as unknown as Pool }
    )
    expect(added.userId).toBe(targetUserId)
    expect(added.role).toBe('member')
  })

  it('protege assignBoardToCollection contra IDOR entre workspaces y falta de permiso de escritura', async () => {
    const collectionId = '66666666-6666-4666-8666-666666666666'
    const otherWorkspaceId = '99999999-9999-4999-8999-999999999999'

    const buildCollectionPool = (boardRow: BoardAccessRow): Pool =>
      ({
        execute: vi.fn(async (sql: string) => {
          if (sql.includes('FROM workspaces w') && sql.includes('LEFT JOIN workspace_members')) {
            return [[buildWorkspaceRow({ plan_tier: 'premium', member_role: 'member' })], []]
          }
          if (sql.includes('FROM board_collections')) {
            return [
              [
                {
                  id: collectionId,
                  workspace_id: workspaceId,
                  name: 'Producto',
                  color: 'blue',
                  created_by: userId,
                  created_at: new Date()
                }
              ],
              []
            ]
          }
          if (sql.includes('FROM boards b')) {
            return [[boardRow], []]
          }
          return [{ affectedRows: 1 } as ResultSetHeader, []]
        })
      }) as unknown as Pool

    await expect(
      assignBoardToCollection(
        workspaceId,
        collectionId,
        authUser,
        { boardId, assigned: true },
        { pool: buildCollectionPool(buildBoardAccessRow({ workspace_id: otherWorkspaceId })) }
      )
    ).rejects.toMatchObject({
      statusCode: 404,
      code: 'BOARD_NOT_FOUND'
    })

    await expect(
      assignBoardToCollection(
        workspaceId,
        collectionId,
        authUser,
        { boardId, assigned: true },
        {
          pool: buildCollectionPool(
            buildBoardAccessRow({ board_role: 'observer', workspace_role: 'member' })
          )
        }
      )
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'BOARD_READ_ONLY'
    })

    const assigned = await assignBoardToCollection(
      workspaceId,
      collectionId,
      authUser,
      { boardId, assigned: true },
      {
        pool: buildCollectionPool(
          buildBoardAccessRow({ board_role: 'member', workspace_role: 'member' })
        )
      }
    )
    expect(assigned).toEqual({ collectionId, boardId, assigned: true })
  })

  it('aplica UNION paginado en listClosedBoards y LIMIT/OFFSET en getBoardArchivedItems', async () => {
    const closedSqls: string[] = []
    const closedPool = {
      execute: vi.fn(async (sql: string) => {
        closedSqls.push(sql)
        return [[], []]
      })
    } as unknown as Pool

    await listClosedBoards(authUser, { limit: 25, offset: 5 }, { pool: closedPool })
    expect(closedSqls).toHaveLength(1)
    expect(closedSqls[0]).toContain('UNION')
    expect(closedSqls[0]).toContain('WHERE bm.user_id = ?')
    expect(closedSqls[0]).toContain("WHERE wm.user_id = ? AND wm.role IN ('owner', 'admin')")
    expect(closedSqls[0]).toContain('LIMIT 25 OFFSET 5')

    const archivedSqls: string[] = []
    const archivedPool = {
      execute: vi.fn(async (sql: string) => {
        archivedSqls.push(sql)
        if (sql.includes('FROM boards b')) {
          return [[buildBoardAccessRow()], []]
        }
        return [[], []]
      })
    } as unknown as Pool

    await getBoardArchivedItems(
      boardId,
      authUser,
      { limit: 40, offset: 10 },
      { pool: archivedPool }
    )
    const listQuery = archivedSqls.find(sql => sql.includes('FROM lists'))
    const cardQuery = archivedSqls.find(sql => sql.includes('FROM cards c'))
    expect(listQuery).toContain('LIMIT 40 OFFSET 10')
    expect(cardQuery).toContain('LIMIT 40 OFFSET 10')
  })
})
