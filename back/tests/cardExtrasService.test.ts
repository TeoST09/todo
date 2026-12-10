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
  createBoardCustomField,
  createCardComment,
  getAttachmentForDownload,
  getMyChecklistItems,
  listBoardCustomFields,
  removeCommentReaction,
  undoActivity,
  updateCardComment,
  uploadCardAttachment,
  uploadCustomSticker,
  upsertCardCustomFieldValue
} from '@/services/cardExtrasService'
import type { ApiErrorResponse } from '@/types/api'
import type { AuthUser, SessionAuthRow } from '@/types/auth'
import type { BoardAccessRow } from '@/types/board'
import type {
  ActivityUndoRow,
  AttachmentWithBoardRow,
  CardRecordRow,
  ChecklistItemWithCardBoardRow,
  CommentJoinRow,
  CommentWithBoardRow,
  CustomFieldDefRecordRow,
  ListRecordRow,
  MyChecklistItemJoinRow,
  StickerRecordRow
} from '@/types/kanban'

const userId = '11111111-1111-4111-8111-111111111111'
const otherUserId = '11111111-1111-4111-8111-222222222222'
const workspaceId = '22222222-2222-4222-8222-222222222222'
const boardId = '44444444-4444-4444-8444-444444444444'
const listId = '66666666-6666-4666-8666-666666666661'
const cardId = '77777777-7777-4777-8777-777777777771'
const fieldId = '88888888-8888-4888-8888-888888888881'
const attachmentId = '99999999-9999-4999-8999-999999999991'
const commentId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'
const activityId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'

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

const now = new Date('2026-12-10T03:00:00.000Z')
const validPngBuffer = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52
])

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

const buildBoardRow = (overrides?: Partial<BoardAccessRow>): BoardAccessRow =>
  ({
    id: boardId,
    workspace_id: workspaceId,
    collection_id: null,
    title: 'Tablero Principal',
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
    voting_enabled: 1,
    created_by: userId,
    created_at: now,
    updated_at: now,
    workspace_name: 'Equipo Core',
    workspace_slug: 'equipo-core',
    workspace_visibility: 'private',
    workspace_who_can_create_boards: 'any_member',
    workspace_plan_tier: 'free',
    workspace_previous_plan_tier: null,
    board_role: 'member',
    workspace_role: 'member',
    ...overrides
  }) as BoardAccessRow

const buildCardRow = (overrides?: Partial<CardRecordRow>): CardRecordRow =>
  ({
    id: cardId,
    board_id: boardId,
    list_id: listId,
    title: 'Tarjeta Base',
    description: null,
    position: 1000,
    card_type: 'standard',
    link_url: null,
    is_separator: 0,
    is_done: 0,
    done_at: null,
    start_date: null,
    due_date: null,
    due_reminder_minutes: null,
    cover_type: 'none',
    cover_value: null,
    cover_size: 'header',
    location_name: null,
    location_lat: null,
    location_lng: null,
    is_archived: 0,
    archived_at: null,
    version: 4,
    created_by: userId,
    created_at: now,
    updated_at: now,
    ...overrides
  }) as CardRecordRow

const createMockPool = (
  handler: (sql: string, params?: unknown[]) => Promise<[unknown, unknown]> | [unknown, unknown]
) => {
  const executeMock = vi.fn(async (sql: string, params?: unknown[]) => handler(sql, params))
  const releaseMock = vi.fn()
  const commitMock = vi.fn(async () => undefined)
  const rollbackMock = vi.fn(async () => undefined)

  const connection = {
    execute: executeMock,
    beginTransaction: vi.fn(async () => undefined),
    commit: commitMock,
    rollback: rollbackMock,
    release: releaseMock
  } as unknown as PoolConnection

  const pool = {
    execute: executeMock,
    getConnection: vi.fn(async () => connection)
  } as unknown as Pool

  return { pool, executeMock, releaseMock, commitMock, rollbackMock }
}

const invokeExpress = async (
  app: Express,
  method: string,
  urlPath: string,
  options?: { cookie?: string; body?: unknown; headers?: Record<string, string> }
): Promise<{ status: number; headers: http.OutgoingHttpHeaders; text: string }> => {
  const reqSocket = new PassThrough() as unknown as Socket
  const resSocket = new PassThrough() as unknown as Socket
  Object.assign(reqSocket, { remoteAddress: '127.0.0.1' })

  const req = new http.IncomingMessage(reqSocket)
  req.method = method
  req.url = urlPath

  const rawBody = options?.body !== undefined ? JSON.stringify(options.body) : null
  const bodyBuffer = rawBody !== null ? Buffer.from(rawBody, 'utf8') : null
  req.headers = {
    host: 'localhost:4000',
    ...(options?.cookie ? { cookie: options.cookie } : {}),
    ...(bodyBuffer
      ? {
          'content-type': 'application/json',
          'content-length': String(bodyBuffer.byteLength)
        }
      : {}),
    ...(options?.headers ?? {})
  }

  const res = new http.ServerResponse(req)
  res.assignSocket(resSocket)

  const chunks: Buffer[] = []
  const origWrite = res.write.bind(res)
  const origEnd = res.end.bind(res)

  const capture = (chunk: unknown): void => {
    if (typeof chunk === 'string') {
      chunks.push(Buffer.from(chunk, 'utf8'))
    } else if (Buffer.isBuffer(chunk)) {
      chunks.push(chunk)
    } else if (chunk instanceof Uint8Array) {
      chunks.push(Buffer.from(chunk))
    }
  }

  return new Promise((resolve, reject) => {
    res.write = ((chunk: unknown, ...rest: unknown[]) => {
      capture(chunk)
      return (origWrite as (...args: unknown[]) => boolean)(chunk, ...rest)
    }) as typeof res.write

    res.end = ((chunk?: unknown, ...rest: unknown[]) => {
      if (chunk !== undefined) {
        capture(chunk)
      }
      const result = (origEnd as (...args: unknown[]) => http.ServerResponse)(chunk, ...rest)
      resolve({
        status: res.statusCode,
        headers: res.getHeaders(),
        text: Buffer.concat(chunks).toString('utf8')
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

describe('cardExtrasService', () => {
  it('devuelve «Mis ítems» con filtro de acceso vigente, lista activa y LIMIT defensivo', async () => {
    const { pool, executeMock } = createMockPool(sql => {
      if (sql.includes('FROM checklist_items ci')) {
        return [
          [
            {
              id: 'item-1',
              checklist_id: 'ch-1',
              checklist_title: 'Entrega',
              card_id: cardId,
              card_title: 'Desplegar v1',
              board_id: boardId,
              board_title: 'Tablero Principal',
              title: 'Revisar migraciones',
              is_completed: 0,
              due_date: now,
              updated_at: now
            } as MyChecklistItemJoinRow
          ],
          []
        ]
      }
      return [[], []]
    })

    const items = await getMyChecklistItems(authUser, { limit: 25 }, { pool })
    expect(items).toHaveLength(1)
    expect(items[0].title).toBe('Revisar migraciones')
    const querySql = String(executeMock.mock.calls[0]?.[0] ?? '')
    const queryParams = executeMock.mock.calls[0]?.[1] as unknown[]
    expect(querySql).toContain('INNER JOIN lists l ON l.id = c.list_id AND l.is_archived = 0')
    expect(querySql).toContain('LEFT JOIN board_members bm')
    expect(querySql).toContain('LEFT JOIN workspace_members wm')
    expect(querySql).toContain('bm.user_id IS NOT NULL')
    expect(querySql).toContain("b.visibility = 'workspace' AND wm.user_id IS NOT NULL")
    expect(querySql).toContain("wm.role IN ('owner', 'admin')")
    expect(querySql).toContain("b.visibility = 'public'")
    expect(querySql).toContain('LIMIT 25 OFFSET 0')
    expect(querySql).toContain('ci.assignee_id = ?')
    expect(queryParams).toEqual([userId, userId, userId])

    const adminUser: AuthUser = { ...authUser, role: 'admin' }
    await getMyChecklistItems(adminUser, { limit: 10 }, { pool })
    const adminSql = String(executeMock.mock.calls[1]?.[0] ?? '')
    expect(adminSql).toContain('INNER JOIN lists l ON l.id = c.list_id AND l.is_archived = 0')
    expect(adminSql).not.toContain('bm.user_id IS NOT NULL')
  })

  it('aplica cuotas de adjuntos (10 MB Free vs 250 MB Standard), magic bytes y limpia archivo si falla BD', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'todokanban-att-'))
    const config = createTestConfig(tmpDir)

    const freePool = createMockPool(sql => {
      if (sql.includes('FROM cards')) {
        return [[buildCardRow()], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow({ workspace_plan_tier: 'free' })], []]
      }
      return [[], []]
    })

    await expect(
      uploadCardAttachment(
        cardId,
        authUser,
        {
          originalName: 'grande.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 12 * 1024 * 1024,
          buffer: Buffer.from('%PDF-1.7 test')
        },
        { pool: freePool.pool, config }
      )
    ).rejects.toMatchObject({
      statusCode: 413,
      code: 'ATTACHMENT_TOO_LARGE',
      requiredPlan: 'standard'
    })

    const stdBadMagicPool = createMockPool(sql => {
      if (sql.includes('FROM cards')) {
        return [[buildCardRow()], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow({ workspace_plan_tier: 'standard' })], []]
      }
      return [[], []]
    })

    await expect(
      uploadCardAttachment(
        cardId,
        authUser,
        {
          originalName: 'falso.png',
          mimeType: 'image/png',
          sizeBytes: 32,
          buffer: Buffer.from('not-a-real-png-file-at-all')
        },
        { pool: stdBadMagicPool.pool, config }
      )
    ).rejects.toMatchObject({
      statusCode: 400,
      code: 'INVALID_ATTACHMENT_CONTENT'
    })

    const dbFailPool = createMockPool(sql => {
      if (sql.includes('FROM cards')) {
        return [[buildCardRow()], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow({ workspace_plan_tier: 'standard' })], []]
      }
      if (sql.includes('INSERT INTO attachments')) {
        throw new Error('ER_LOCK_WAIT_TIMEOUT')
      }
      return [[], []]
    })

    await expect(
      uploadCardAttachment(
        cardId,
        authUser,
        {
          originalName: 'captura.png',
          mimeType: 'image/png',
          sizeBytes: validPngBuffer.length,
          buffer: validPngBuffer
        },
        { pool: dbFailPool.pool, config }
      )
    ).rejects.toThrow()

    const remainingFiles = await fs.readdir(path.join(tmpDir, 'attachments'))
    expect(remainingFiles).toHaveLength(0)

    const idorDownloadPool = createMockPool(sql => {
      if (sql.includes('FROM attachments a')) {
        return [
          [
            {
              id: attachmentId,
              card_id: cardId,
              board_id: boardId,
              uploaded_by: otherUserId,
              file_name: 'secreto.pdf',
              mime_type: 'application/pdf',
              size_bytes: 100,
              storage_path: 'attachments/secreto.pdf',
              is_cover: 0,
              created_at: now
            } as AttachmentWithBoardRow
          ],
          []
        ]
      }
      if (sql.includes('FROM boards b')) {
        return [
          [
            buildBoardRow({
              visibility: 'private',
              board_role: null,
              workspace_role: null
            })
          ],
          []
        ]
      }
      return [[], []]
    })

    await expect(
      getAttachmentForDownload(attachmentId, authUser, { pool: idorDownloadPool.pool, config })
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'BOARD_ACCESS_DENIED'
    })

    await fs.rm(tmpDir, { recursive: true, force: true })
  })

  it('respeta allow_comments_scope, resuelve menciones @username y protege edición al autor', async () => {
    const disabledPool = createMockPool(sql => {
      if (sql.includes('FROM cards')) {
        return [[buildCardRow()], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow({ allow_comments_scope: 'disabled' })], []]
      }
      return [[], []]
    })

    await expect(
      createCardComment(cardId, authUser, { body: 'Hola equipo' }, { pool: disabledPool.pool })
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'COMMENTS_NOT_ALLOWED'
    })

    const mentionPool = createMockPool(sql => {
      if (sql.includes('FROM cards')) {
        return [[buildCardRow()], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow({ allow_comments_scope: 'members' })], []]
      }
      if (sql.includes('FROM users u')) {
        return [
          [
            {
              user_id: otherUserId,
              username: 'carlosqa',
              full_name: 'Carlos QA'
            }
          ],
          []
        ]
      }
      if (sql.includes('FROM comments c')) {
        return [
          [
            {
              id: commentId,
              card_id: cardId,
              user_id: userId,
              username: authUser.username,
              full_name: authUser.fullName,
              avatar_url: null,
              body: 'Por favor revisa esto @carlosqa',
              edited_at: null,
              created_at: now
            } as CommentJoinRow
          ],
          []
        ]
      }
      return [{ affectedRows: 1 } as ResultSetHeader, []]
    })

    const created = await createCardComment(
      cardId,
      authUser,
      { body: 'Por favor revisa esto @carlosqa' },
      { pool: mentionPool.pool }
    )
    expect(created.mentions).toHaveLength(1)
    expect(created.mentions[0].username).toBe('carlosqa')

    const editForbiddenPool = createMockPool(sql => {
      if (sql.includes('FROM comments co')) {
        return [
          [
            {
              id: commentId,
              card_id: cardId,
              board_id: boardId,
              user_id: otherUserId,
              body: 'Comentario ajeno',
              edited_at: null,
              created_at: now
            } as CommentWithBoardRow
          ],
          []
        ]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow()], []]
      }
      return [[], []]
    })

    await expect(
      updateCardComment(
        commentId,
        authUser,
        { body: 'Intento editar' },
        { pool: editForbiddenPool.pool }
      )
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'COMMENT_EDIT_FORBIDDEN'
    })
  })

  it('aplica gating Standard+ y degradación solo lectura en Custom Fields y valida tipos de valor', async () => {
    const downgradedPool = createMockPool(sql => {
      if (sql.includes('FROM boards b')) {
        return [
          [
            buildBoardRow({
              workspace_plan_tier: 'free',
              workspace_previous_plan_tier: 'standard'
            })
          ],
          []
        ]
      }
      if (sql.includes('FROM custom_field_definitions')) {
        return [
          [
            {
              id: fieldId,
              board_id: boardId,
              name: 'Prioridad',
              field_type: 'dropdown',
              options_json: JSON.stringify([{ id: 'high', label: 'Alta' }]),
              show_on_front: 1,
              position: 1000,
              created_at: now
            } as CustomFieldDefRecordRow
          ],
          []
        ]
      }
      if (sql.includes('FROM cards')) {
        return [[buildCardRow()], []]
      }
      return [[], []]
    })

    const readRes = await listBoardCustomFields(boardId, authUser, { pool: downgradedPool.pool })
    expect(readRes.fields).toHaveLength(1)
    expect(readRes.readOnly).toBe(true)
    expect(readRes.requiredPlan).toBe('standard')

    await expect(
      createBoardCustomField(
        boardId,
        authUser,
        { name: 'Nuevo', fieldType: 'text' },
        { pool: downgradedPool.pool }
      )
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'PLAN_UPGRADE_REQUIRED',
      requiredPlan: 'standard'
    })

    await expect(
      upsertCardCustomFieldValue(
        cardId,
        fieldId,
        authUser,
        { valueText: 'high' },
        { pool: downgradedPool.pool }
      )
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'PLAN_UPGRADE_REQUIRED'
    })

    const standardPool = createMockPool(sql => {
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow({ workspace_plan_tier: 'standard' })], []]
      }
      if (sql.includes('FROM cards')) {
        return [[buildCardRow()], []]
      }
      if (sql.includes('FROM custom_field_definitions')) {
        return [
          [
            {
              id: fieldId,
              board_id: boardId,
              name: 'Prioridad',
              field_type: 'dropdown',
              options_json: JSON.stringify([{ id: 'high', label: 'Alta' }]),
              show_on_front: 1,
              position: 1000,
              created_at: now
            } as CustomFieldDefRecordRow
          ],
          []
        ]
      }
      return [[], []]
    })

    await expect(
      upsertCardCustomFieldValue(
        cardId,
        fieldId,
        authUser,
        { valueText: 'inexistente' },
        { pool: standardPool.pool }
      )
    ).rejects.toMatchObject({
      statusCode: 400,
      code: 'INVALID_CUSTOM_FIELD_VALUE'
    })
  })

  it('bloquea SVG en stickers propios y guarda PNG válido', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'todokanban-stickers-'))
    const config = createTestConfig(tmpDir)

    const { pool } = createMockPool(sql => {
      if (sql.includes('FROM stickers')) {
        return [
          [
            {
              id: 'sticker-1',
              workspace_id: null,
              user_id: userId,
              name: 'Cohete',
              category: 'custom',
              asset_url: '/api/uploads/stickers/sticker-1.png',
              is_animated: 0,
              is_system: 0,
              created_at: now
            } as StickerRecordRow
          ],
          []
        ]
      }
      return [{ affectedRows: 1 } as ResultSetHeader, []]
    })

    await expect(
      uploadCustomSticker(
        authUser,
        { name: 'XSS' },
        Buffer.from('<svg onload="alert(1)"></svg>'),
        'image/svg+xml',
        { pool, config }
      )
    ).rejects.toMatchObject({
      statusCode: 400,
      code: 'INVALID_STICKER_TYPE'
    })

    const saved = await uploadCustomSticker(
      authUser,
      { name: 'Cohete' },
      validPngBuffer,
      'image/png',
      { pool, config }
    )
    expect(saved.name).toBe('Cohete')
    await fs.rm(tmpDir, { recursive: true, force: true })
  })

  it('deshace acciones recientes elegibles y rechaza doble undo (409 ACTIVITY_ALREADY_UNDONE)', async () => {
    const undoMock = createMockPool(sql => {
      if (sql.includes('FROM activity_logs')) {
        return [
          [
            {
              id: activityId,
              workspace_id: workspaceId,
              board_id: boardId,
              card_id: cardId,
              actor_id: userId,
              action_type: 'card.moved',
              undo_payload_json: JSON.stringify({
                type: 'move_card',
                cardId,
                previousBoardId: boardId,
                previousListId: listId,
                previousPosition: 1000
              }),
              undone_at: null,
              created_at: now
            } as ActivityUndoRow
          ],
          []
        ]
      }
      if (sql.includes('FROM cards')) {
        return [[buildCardRow()], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow()], []]
      }
      if (sql.includes('FROM lists')) {
        return [
          [
            {
              id: listId,
              board_id: boardId,
              title: 'Por hacer',
              position: 1000,
              color_key: 'default',
              wip_limit: null,
              is_archived: 0,
              archived_at: null,
              created_at: now,
              updated_at: now
            } as ListRecordRow
          ],
          []
        ]
      }
      return [{ affectedRows: 1 } as ResultSetHeader, []]
    })

    const undone = await undoActivity(activityId, authUser, { pool: undoMock.pool })
    expect(undone.undoType).toBe('move_card')
    expect(undoMock.commitMock).toHaveBeenCalledTimes(1)
    expect(undoMock.releaseMock).toHaveBeenCalledTimes(1)

    const alreadyUndoneMock = createMockPool(sql => {
      if (sql.includes('FROM activity_logs')) {
        return [
          [
            {
              id: activityId,
              workspace_id: workspaceId,
              board_id: boardId,
              card_id: cardId,
              actor_id: userId,
              action_type: 'card.moved',
              undo_payload_json: JSON.stringify({
                type: 'archive_card',
                cardId,
                boardId
              }),
              undone_at: now,
              created_at: now
            } as ActivityUndoRow
          ],
          []
        ]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow()], []]
      }
      return [[], []]
    })

    await expect(
      undoActivity(activityId, authUser, { pool: alreadyUndoneMock.pool })
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'ACTIVITY_ALREADY_UNDONE'
    })

    // Anti-IDOR: usuario sin acceso al tablero debe recibir 403/404 ANTES de revelar undone_at o undo_payload_json.
    const idorMock = createMockPool(sql => {
      if (sql.includes('FROM activity_logs')) {
        return [
          [
            {
              id: activityId,
              workspace_id: workspaceId,
              board_id: boardId,
              card_id: cardId,
              actor_id: otherUserId,
              action_type: 'card.moved',
              undo_payload_json: JSON.stringify({
                type: 'archive_card',
                cardId,
                boardId
              }),
              undone_at: now,
              created_at: now
            } as ActivityUndoRow
          ],
          []
        ]
      }
      if (sql.includes('FROM boards b')) {
        return [
          [
            buildBoardRow({
              visibility: 'private',
              board_role: null,
              workspace_role: null
            })
          ],
          []
        ]
      }
      return [[], []]
    })

    await expect(undoActivity(activityId, authUser, { pool: idorMock.pool })).rejects.toMatchObject(
      {
        statusCode: 403
      }
    )

    // Si board_id es nulo, valida acceso al workspace y rechaza con 400 ACTIVITY_NOT_UNDOABLE.
    const workspaceOnlyMock = createMockPool(sql => {
      if (sql.includes('FROM activity_logs')) {
        return [
          [
            {
              id: activityId,
              workspace_id: workspaceId,
              board_id: null,
              card_id: null,
              actor_id: userId,
              action_type: 'workspace.updated',
              undo_payload_json: null,
              undone_at: null,
              created_at: now
            } as ActivityUndoRow
          ],
          []
        ]
      }
      if (sql.includes('FROM workspaces w')) {
        return [
          [
            {
              id: workspaceId,
              name: 'Equipo Core',
              slug: 'equipo-core',
              description: null,
              visibility: 'private',
              who_can_create_boards: 'any_member',
              plan_tier: 'free',
              previous_plan_tier: null,
              owner_id: userId,
              created_at: now,
              updated_at: now,
              member_role: 'member'
            }
          ],
          []
        ]
      }
      return [[], []]
    })

    await expect(
      undoActivity(activityId, authUser, { pool: workspaceOnlyMock.pool })
    ).rejects.toMatchObject({
      statusCode: 400,
      code: 'ACTIVITY_NOT_UNDOABLE'
    })

    // En move_card, rechaza si la lista previa está archivada o pertenece a otro tablero.
    const archivedListUndoMock = createMockPool(sql => {
      if (sql.includes('FROM activity_logs')) {
        return [
          [
            {
              id: activityId,
              workspace_id: workspaceId,
              board_id: boardId,
              card_id: cardId,
              actor_id: userId,
              action_type: 'card.moved',
              undo_payload_json: JSON.stringify({
                type: 'move_card',
                cardId,
                previousBoardId: boardId,
                previousListId: listId,
                previousPosition: 1000
              }),
              undone_at: null,
              created_at: now
            } as ActivityUndoRow
          ],
          []
        ]
      }
      if (sql.includes('FROM cards')) {
        return [[buildCardRow()], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow()], []]
      }
      if (sql.includes('FROM lists')) {
        return [
          [
            {
              id: listId,
              board_id: boardId,
              title: 'Archivada',
              position: 1000,
              color_key: 'default',
              wip_limit: null,
              is_archived: 1,
              archived_at: now,
              created_at: now,
              updated_at: now
            } as ListRecordRow
          ],
          []
        ]
      }
      return [{ affectedRows: 1 } as ResultSetHeader, []]
    })

    await expect(
      undoActivity(activityId, authUser, { pool: archivedListUndoMock.pool })
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'UNDO_TARGET_MISSING'
    })
  })

  it('pre-valida subida de adjuntos antes de disco, bloquea reacciones en tablero cerrado y valida rutas anidadas', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'todokanban-preval-'))
    const attachmentsDir = path.join(tmpDir, 'attachments')
    const otherChecklistId = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc9'
    const checklistId = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1'
    const itemId = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1'
    const otherBoardId = '55555555-5555-4555-8555-555555555555'

    const { pool } = createMockPool(sql => {
      if (sql.includes('FROM user_sessions')) {
        return [[sessionRow], []]
      }
      if (sql.includes('UPDATE user_sessions')) {
        return [{ affectedRows: 1 } as ResultSetHeader, []]
      }
      if (sql.includes('FROM cards') && sql.includes('WHERE id = ?')) {
        return [[buildCardRow()], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow({ workspace_plan_tier: 'free' })], []]
      }
      if (sql.includes('FROM checklist_items ci')) {
        return [
          [
            {
              id: itemId,
              checklist_id: checklistId,
              card_id: cardId,
              board_id: boardId,
              title: 'Ítem real',
              is_completed: 0,
              position: 1000,
              assignee_id: null,
              due_date: null,
              created_at: now,
              updated_at: now
            } as ChecklistItemWithCardBoardRow
          ],
          []
        ]
      }
      if (sql.includes('FROM custom_field_definitions')) {
        return [
          [
            {
              id: fieldId,
              board_id: boardId,
              name: 'Prioridad',
              field_type: 'number',
              options_json: null,
              show_on_front: 1,
              position: 1000,
              created_at: now
            } as CustomFieldDefRecordRow
          ],
          []
        ]
      }
      return [[], []]
    })

    const app = createApp(createTestConfig(tmpDir), pool)

    // 1. :cardId inválido rechazado con 400 antes de tocar disco.
    const invalidCardRes = await invokeExpress(app, 'POST', '/api/cards/not-a-uuid/attachments', {
      cookie: 'tk_session=valid-session-token',
      headers: {
        'content-type': 'multipart/form-data; boundary=----test',
        'content-length': '200'
      }
    })
    expect(invalidCardRes.status).toBe(400)

    // 2. Content-Length mayor a 10 MB en plan Free rechazado con 413 antes de crear archivos en disco.
    const quotaExceededRes = await invokeExpress(app, 'POST', `/api/cards/${cardId}/attachments`, {
      cookie: 'tk_session=valid-session-token',
      headers: {
        'content-type': 'multipart/form-data; boundary=----test',
        'content-length': String(12 * 1024 * 1024)
      }
    })
    expect(quotaExceededRes.status).toBe(413)
    const quotaError = JSON.parse(quotaExceededRes.text) as ApiErrorResponse
    expect(quotaError.error.code).toBe('ATTACHMENT_TOO_LARGE')
    await expect(fs.access(attachmentsDir)).rejects.toThrow()

    // 3. Rutas anidadas: :checklistId ajeno o inválido y :boardId ajeno en custom-fields.
    const wrongChecklistRes = await invokeExpress(
      app,
      'PATCH',
      `/api/checklists/${otherChecklistId}/items/${itemId}`,
      {
        cookie: 'tk_session=valid-session-token',
        body: { title: 'Intento cruzado' }
      }
    )
    expect(wrongChecklistRes.status).toBe(404)

    const wrongBoardFieldRes = await invokeExpress(
      app,
      'DELETE',
      `/api/boards/${otherBoardId}/custom-fields/${fieldId}`,
      {
        cookie: 'tk_session=valid-session-token'
      }
    )
    expect(wrongBoardFieldRes.status).toBe(404)

    // 4. removeCommentReaction en tablero cerrado lanza 409 BOARD_CLOSED.
    const closedBoardPool = createMockPool(sql => {
      if (sql.includes('FROM comments co')) {
        return [
          [
            {
              id: commentId,
              card_id: cardId,
              board_id: boardId,
              user_id: userId,
              body: 'Comentario',
              edited_at: null,
              created_at: now
            } as CommentWithBoardRow
          ],
          []
        ]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow({ is_closed: 1 })], []]
      }
      return [[], []]
    })

    await expect(
      removeCommentReaction(commentId, authUser, '👍', { pool: closedBoardPool.pool })
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'BOARD_CLOSED'
    })

    await fs.rm(tmpDir, { recursive: true, force: true })
  })

  it('expone HTTP 409 CARD_VERSION_CONFLICT con latestCard y GET /api/boards/public/:shareToken/full sin login', async () => {
    const { pool } = createMockPool(sql => {
      if (sql.includes('FROM user_sessions')) {
        return [[sessionRow], []]
      }
      if (sql.includes('UPDATE user_sessions')) {
        return [{ affectedRows: 1 } as ResultSetHeader, []]
      }
      if (sql.includes('WHERE public_share_token = ?')) {
        return [[{ id: boardId }], []]
      }
      if (sql.includes('FROM cards') && sql.includes('WHERE id = ?')) {
        return [[buildCardRow({ version: 7, title: 'Versión 7' })], []]
      }
      if (sql.includes('FROM boards b')) {
        return [
          [
            buildBoardRow({
              visibility: 'public',
              public_share_token: 'public-token-12345'
            })
          ],
          []
        ]
      }
      if (sql.includes('COUNT(*) AS total')) {
        return [[{ total: 0 }], []]
      }
      return [[], []]
    })

    const app = createApp(createTestConfig(), pool)

    const publicRes = await invokeExpress(app, 'GET', '/api/boards/public/public-token-12345/full')
    expect(publicRes.status).toBe(200)
    expect(JSON.parse(publicRes.text).ok).toBe(true)

    const conflictRes = await invokeExpress(app, 'PATCH', `/api/cards/${cardId}`, {
      cookie: 'tk_session=valid-session-token',
      body: { title: 'Desactualizado', expectedVersion: 1 }
    })
    expect(conflictRes.status).toBe(409)
    const errorPayload = JSON.parse(conflictRes.text) as ApiErrorResponse
    expect(errorPayload.error.code).toBe('CARD_VERSION_CONFLICT')
    expect((errorPayload.error.latestCard as { version: number }).version).toBe(7)
  })
})
