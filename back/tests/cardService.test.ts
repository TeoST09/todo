import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { Pool, PoolConnection, ResultSetHeader } from 'mysql2/promise'
import { describe, expect, it, vi } from 'vitest'
import { parseEnvConfig } from '@/config/env'
import {
  archiveCard,
  assignLabelToCard,
  assignMemberToCard,
  copyCard,
  createCard,
  createCardMirror,
  deleteCardPermanently,
  sanitizeHttpLinkUrl,
  updateCard,
  voteCard
} from '@/services/cardService'
import type { AuthUser } from '@/types/auth'
import type { BoardAccessRow } from '@/types/board'
import type {
  AttachmentRecordRow,
  CardMirrorRow,
  CardRecordRow,
  ChecklistItemJoinRow,
  ChecklistRecordRow,
  LabelRecordRow,
  ListRecordRow
} from '@/types/kanban'
import { AppError } from '@/utils/appError'

const userId = '11111111-1111-4111-8111-111111111111'
const outsiderUserId = '11111111-1111-4111-8111-999999999999'
const workspaceId = '22222222-2222-4222-8222-222222222222'
const boardId = '44444444-4444-4444-8444-444444444444'
const targetBoardId = '55555555-5555-4555-8555-555555555555'
const listId = '66666666-6666-4666-8666-666666666661'
const targetListId = '66666666-6666-4666-8666-666666666662'
const cardId = '77777777-7777-4777-8777-777777777771'
const labelId = '99999999-9999-4999-8999-999999999991'
const checklistId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'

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

const now = new Date('2026-12-10T03:00:00.000Z')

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
    voting_enabled: 0,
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

const buildListRow = (overrides?: Partial<ListRecordRow>): ListRecordRow =>
  ({
    id: listId,
    board_id: boardId,
    title: 'Por hacer',
    position: 1000,
    color_key: 'default',
    wip_limit: null,
    is_archived: 0,
    archived_at: null,
    created_at: now,
    updated_at: now,
    ...overrides
  }) as ListRecordRow

const buildCardRow = (overrides?: Partial<CardRecordRow>): CardRecordRow =>
  ({
    id: cardId,
    board_id: boardId,
    list_id: listId,
    title: 'Tarjeta Base',
    description: 'Detalle',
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
    version: 3,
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

describe('cardService', () => {
  it('clasifica Link cards automáticamente sin peticiones HTTP externas y sanitiza credenciales', async () => {
    expect(sanitizeHttpLinkUrl('https://user:secret@docs.ejemplo.com/guia')).toBe(
      'https://docs.ejemplo.com/guia'
    )
    expect(sanitizeHttpLinkUrl('javascript:alert(1)')).toBeNull()

    const { pool, executeMock } = createMockPool((sql, params) => {
      if (sql.includes('FROM lists')) {
        return [[buildListRow()], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow()], []]
      }
      if (sql.includes('MAX(position)')) {
        return [[{ max_position: 1000 }], []]
      }
      if (sql.includes('FROM cards')) {
        return [
          [
            buildCardRow({
              id: String(params?.[0] ?? cardId),
              title: 'https://docs.ejemplo.com/arquitectura',
              card_type: 'link',
              link_url: 'https://docs.ejemplo.com/arquitectura'
            })
          ],
          []
        ]
      }
      return [{ affectedRows: 1 } as ResultSetHeader, []]
    })

    const created = await createCard(
      listId,
      authUser,
      { title: 'https://user:pass@docs.ejemplo.com/arquitectura' },
      { pool }
    )
    expect(created.cardType).toBe('link')
    expect(created.linkUrl).toBe('https://docs.ejemplo.com/arquitectura')

    const insertCall = executeMock.mock.calls.find(([sql]) =>
      String(sql).includes('INSERT INTO cards')
    )
    expect(insertCall?.[1]?.[6]).toBe('link')
    expect(insertCall?.[1]?.[7]).toBe('https://docs.ejemplo.com/arquitectura')
  })

  it('retorna 409 CARD_VERSION_CONFLICT con latestCard cuando expectedVersion difiere', async () => {
    const { pool } = createMockPool(sql => {
      if (sql.includes('FROM cards') && sql.includes('WHERE id = ?')) {
        return [[buildCardRow({ version: 5, title: 'Versión Reciente' })], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow()], []]
      }
      if (sql.includes('COUNT(*) AS total')) {
        return [[{ total: 0 }], []]
      }
      return [[], []]
    })

    let caughtError: unknown = null
    try {
      await updateCard(cardId, authUser, { title: 'Edición vieja', expectedVersion: 2 }, { pool })
    } catch (err) {
      caughtError = err
    }

    expect(caughtError).toBeInstanceOf(AppError)
    const appErr = caughtError as AppError
    expect(appErr.statusCode).toBe(409)
    expect(appErr.code).toBe('CARD_VERSION_CONFLICT')
    expect(appErr.latestCard).toBeDefined()
    expect((appErr.latestCard as { version: number; title: string }).version).toBe(5)
  })

  it('incrementa version y guarda undo_payload al marcar tarjeta como completada', async () => {
    const { pool, executeMock } = createMockPool(sql => {
      if (sql.includes('FROM cards')) {
        return [[buildCardRow({ version: 3, is_done: 0 })], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow()], []]
      }
      return [{ affectedRows: 1 } as ResultSetHeader, []]
    })

    await updateCard(cardId, authUser, { isDone: true, expectedVersion: 3 }, { pool })

    const updateSql = executeMock.mock.calls.find(([sql]) => String(sql).includes('UPDATE cards'))
    expect(String(updateSql?.[0])).toContain('version = version + 1')
    expect(String(updateSql?.[0])).toContain('done_at = UTC_TIMESTAMP(3)')

    const activityCall = executeMock.mock.calls.find(([sql]) =>
      String(sql).includes('INSERT INTO activity_logs')
    )
    expect(String(activityCall?.[1]?.[8])).toContain('toggle_card_done')
  })

  it('valida plan Standard+ y anti-IDOR en Mirror cards y preserva espejos al archivar la tarjeta origen', async () => {
    const freeMock = createMockPool((sql, params) => {
      if (sql.includes('FROM cards')) {
        return [[buildCardRow()], []]
      }
      if (sql.includes('FROM lists')) {
        return [[buildListRow({ id: targetListId, board_id: targetBoardId })], []]
      }
      if (sql.includes('FROM boards b')) {
        const queriedBoard = String(params?.[2] ?? '')
        return [
          [buildBoardRow({ id: queriedBoard, workspace_plan_tier: 'free', board_role: 'member' })],
          []
        ]
      }
      return [[], []]
    })

    await expect(
      createCardMirror(cardId, authUser, { targetBoardId, targetListId }, { pool: freeMock.pool })
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'PLAN_UPGRADE_REQUIRED',
      requiredPlan: 'standard'
    })

    const standardMock = createMockPool((sql, params) => {
      if (sql.includes('FROM cards')) {
        return [[buildCardRow()], []]
      }
      if (sql.includes('FROM lists')) {
        return [[buildListRow({ id: targetListId, board_id: targetBoardId })], []]
      }
      if (sql.includes('FROM boards b')) {
        const queriedBoard = String(params?.[2] ?? '')
        return [
          [
            buildBoardRow({
              id: queriedBoard,
              workspace_plan_tier: 'standard',
              board_role: 'member'
            })
          ],
          []
        ]
      }
      if (sql.includes('FROM card_mirrors') && sql.includes('source_card_id = ?')) {
        return [[], []]
      }
      if (sql.includes('MAX(position)')) {
        return [[{ max_position: 1000 }], []]
      }
      if (sql.includes('FROM card_mirrors') && sql.includes('WHERE id = ?')) {
        return [
          [
            {
              id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
              source_card_id: cardId,
              target_board_id: targetBoardId,
              target_list_id: targetListId,
              position: 2000,
              created_by: userId,
              created_at: now
            } as CardMirrorRow
          ],
          []
        ]
      }
      return [{ affectedRows: 1 } as ResultSetHeader, []]
    })

    const mirror = await createCardMirror(
      cardId,
      authUser,
      { targetBoardId, targetListId },
      { pool: standardMock.pool }
    )
    expect(mirror.sourceCardId).toBe(cardId)
    expect(mirror.targetBoardId).toBe(targetBoardId)

    const archiveMock = createMockPool(sql => {
      if (sql.includes('FROM cards')) {
        return [[buildCardRow({ is_archived: 1, archived_at: now })], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow()], []]
      }
      return [{ affectedRows: 1 } as ResultSetHeader, []]
    })

    const archived = await archiveCard(cardId, authUser, { pool: archiveMock.pool })
    expect(archived.card.isArchived).toBe(true)
    const mirrorMutations = archiveMock.executeMock.mock.calls.filter(([sql]) =>
      String(sql).toLowerCase().includes('card_mirrors')
    )
    expect(mirrorMutations).toHaveLength(0)
  })

  it('copia tarjeta template a standard en lote con checklists e ítems sin N+1', async () => {
    const { pool, executeMock, releaseMock } = createMockPool((sql, params) => {
      if (sql.includes('FROM cards')) {
        const requestedId = String(params?.[0] ?? '')
        if (requestedId === cardId) {
          return [
            [buildCardRow({ id: cardId, card_type: 'template', title: 'Plantilla Release' })],
            []
          ]
        }
        return [[buildCardRow({ id: requestedId, card_type: 'standard', title: 'Release v2' })], []]
      }
      if (sql.includes('FROM lists')) {
        return [[buildListRow()], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow()], []]
      }
      if (sql.includes('MAX(position)')) {
        return [[{ max_position: 1000 }], []]
      }
      if (sql.includes('FROM checklists')) {
        return [
          [
            {
              id: checklistId,
              card_id: cardId,
              title: 'QA Checklist',
              position: 1000,
              created_at: now
            } as ChecklistRecordRow
          ],
          []
        ]
      }
      if (sql.includes('FROM checklist_items')) {
        return [
          [
            {
              id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
              checklist_id: checklistId,
              title: 'Ejecutar pruebas',
              is_completed: 1,
              position: 1000,
              assignee_id: userId,
              assignee_username: null,
              assignee_full_name: null,
              assignee_avatar_url: null,
              due_date: null,
              created_at: now,
              updated_at: now
            } as ChecklistItemJoinRow,
            {
              id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2',
              checklist_id: checklistId,
              title: 'Revisar changelog',
              is_completed: 0,
              position: 2000,
              assignee_id: null,
              assignee_username: null,
              assignee_full_name: null,
              assignee_avatar_url: null,
              due_date: null,
              created_at: now,
              updated_at: now
            } as ChecklistItemJoinRow
          ],
          []
        ]
      }
      return [{ affectedRows: 1 } as ResultSetHeader, []]
    })

    const copied = await copyCard(
      cardId,
      authUser,
      { newTitle: 'Release v2', copyChecklists: true },
      { pool }
    )
    expect(copied.card.cardType).toBe('standard')
    expect(copied.copiedCounts.checklists).toBe(1)
    expect(copied.copiedCounts.checklistItems).toBe(2)
    expect(releaseMock).toHaveBeenCalledTimes(1)

    const itemInserts = executeMock.mock.calls.filter(([sql]) =>
      String(sql).includes('INSERT INTO checklist_items')
    )
    expect(itemInserts).toHaveLength(1)
  })

  it('limpia adjuntos físicos al borrar tarjeta archivada y valida anti-IDOR en etiquetas, miembros y votos', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'todokanban-card-del-'))
    const attDir = path.join(tmpDir, 'attachments')
    await fs.mkdir(attDir, { recursive: true })
    const fileOnDisk = path.join(attDir, '11111111-1111-4111-8111-111111111111.txt')
    await fs.writeFile(fileOnDisk, 'hola')

    const deleteMock = createMockPool(sql => {
      if (sql.includes('FROM cards')) {
        return [[buildCardRow({ is_archived: 1, archived_at: now })], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow()], []]
      }
      if (sql.includes('SELECT storage_path FROM attachments')) {
        return [[{ storage_path: 'attachments/11111111-1111-4111-8111-111111111111.txt' }], []]
      }
      return [{ affectedRows: 1 } as ResultSetHeader, []]
    })

    const deleted = await deleteCardPermanently(cardId, authUser, {
      pool: deleteMock.pool,
      config: createTestConfig(tmpDir)
    })
    expect(deleted.deleted).toBe(true)
    await expect(fs.access(fileOnDisk)).rejects.toThrow()
    await fs.rm(tmpDir, { recursive: true, force: true })

    const mismatchLabelMock = createMockPool(sql => {
      if (sql.includes('FROM cards')) {
        return [[buildCardRow({ board_id: boardId })], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow()], []]
      }
      if (sql.includes('FROM labels')) {
        return [
          [
            {
              id: labelId,
              board_id: targetBoardId,
              name: 'Ajena',
              color_key: 'red',
              created_at: now
            } as LabelRecordRow
          ],
          []
        ]
      }
      return [[], []]
    })

    await expect(
      assignLabelToCard(cardId, labelId, authUser, { pool: mismatchLabelMock.pool })
    ).rejects.toMatchObject({
      statusCode: 400,
      code: 'LABEL_BOARD_MISMATCH'
    })

    const nonMemberMock = createMockPool(sql => {
      if (sql.includes('FROM cards')) {
        return [[buildCardRow()], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow({ voting_enabled: 0 })], []]
      }
      if (sql.includes('FROM users u')) {
        return [
          [
            {
              user_id: outsiderUserId,
              username: 'externo',
              full_name: 'Usuario Externo',
              avatar_url: null,
              is_active: 1,
              has_board_membership: 0,
              has_workspace_membership: 0
            }
          ],
          []
        ]
      }
      return [[], []]
    })

    await expect(
      assignMemberToCard(cardId, outsiderUserId, authUser, { pool: nonMemberMock.pool })
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'MEMBER_NOT_IN_BOARD'
    })

    await expect(voteCard(cardId, authUser, { pool: nonMemberMock.pool })).rejects.toMatchObject({
      statusCode: 403,
      code: 'VOTING_DISABLED'
    })
  })

  it('copia portada de adjunto con nuevo cover_value antes de abrir transacción y limpia cover si no copia adjuntos', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'todokanban-copy-cover-'))
    const attDir = path.join(tmpDir, 'attachments')
    await fs.mkdir(attDir, { recursive: true })
    const sourceAttId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'
    const sourceRelativePath = `attachments/${sourceAttId}.png`
    await fs.writeFile(path.join(tmpDir, sourceRelativePath), Buffer.from('fake-png-bytes'))

    const events: string[] = []
    let insertedCoverType: unknown = null
    let insertedCoverValue: unknown = null
    let insertedAttachmentId: unknown = null

    const executeMock = vi.fn(async (sql: string, params?: unknown[]) => {
      if (sql.includes('FROM cards') && sql.includes('WHERE id = ?')) {
        const queriedId = params?.[0]
        if (queriedId === cardId) {
          return [
            [
              buildCardRow({
                cover_type: 'attachment',
                cover_value: `/api/attachments/${sourceAttId}/download`
              })
            ],
            []
          ]
        }
        return [
          [
            buildCardRow({
              id: String(queriedId),
              cover_type: insertedCoverType === 'attachment' ? 'attachment' : 'none',
              cover_value: typeof insertedCoverValue === 'string' ? insertedCoverValue : null
            })
          ],
          []
        ]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow()], []]
      }
      if (sql.includes('FROM lists')) {
        return [[buildListRow()], []]
      }
      if (sql.includes('FROM attachments')) {
        events.push('select_attachments')
        return [
          [
            {
              id: sourceAttId,
              card_id: cardId,
              uploaded_by: userId,
              file_name: 'portada.png',
              mime_type: 'image/png',
              size_bytes: 14,
              storage_path: sourceRelativePath,
              is_cover: 1,
              created_at: now
            } as AttachmentRecordRow
          ],
          []
        ]
      }
      if (sql.includes('SELECT MAX(position)')) {
        return [[{ max_position: 1000 }], []]
      }
      if (sql.includes('INSERT INTO cards')) {
        insertedCoverType = params?.[12]
        insertedCoverValue = params?.[13]
      }
      if (sql.includes('INSERT INTO attachments')) {
        events.push('insert_attachments')
        insertedAttachmentId = params?.[0]
      }
      return [{ affectedRows: 1 } as ResultSetHeader, []]
    })

    const connection = {
      execute: executeMock,
      beginTransaction: vi.fn(async () => {
        events.push('begin_transaction')
      }),
      commit: vi.fn(async () => undefined),
      rollback: vi.fn(async () => undefined),
      release: vi.fn()
    } as unknown as PoolConnection

    const pool = {
      execute: executeMock,
      getConnection: vi.fn(async () => {
        events.push('get_connection')
        return connection
      })
    } as unknown as Pool

    const copiedWithAtt = await copyCard(
      cardId,
      authUser,
      { newTitle: 'Copia con portada', copyAttachments: true },
      { pool, config: createTestConfig(tmpDir) }
    )

    expect(copiedWithAtt.copiedCounts.attachments).toBe(1)
    expect(typeof insertedAttachmentId).toBe('string')
    expect(insertedAttachmentId).not.toBe(sourceAttId)
    expect(insertedCoverType).toBe('attachment')
    expect(insertedCoverValue).toBe(`/api/attachments/${String(insertedAttachmentId)}/download`)
    expect(copiedWithAtt.card.coverType).toBe('attachment')
    expect(copiedWithAtt.card.coverValue).toBe(
      `/api/attachments/${String(insertedAttachmentId)}/download`
    )
    expect(events.indexOf('select_attachments')).toBeLessThan(events.indexOf('get_connection'))
    expect(events.indexOf('get_connection')).toBeLessThan(events.indexOf('insert_attachments'))

    // Cuando copyAttachments es false, la portada de adjunto se resetea a none/null.
    insertedCoverType = null
    insertedCoverValue = null
    const copiedWithoutAtt = await copyCard(
      cardId,
      authUser,
      { newTitle: 'Copia sin adjuntos', copyAttachments: false },
      { pool, config: createTestConfig(tmpDir) }
    )
    expect(copiedWithoutAtt.copiedCounts.attachments).toBe(0)
    expect(insertedCoverType).toBe('none')
    expect(insertedCoverValue).toBeNull()
    expect(copiedWithoutAtt.card.coverType).toBe('none')
    expect(copiedWithoutAtt.card.coverValue).toBeNull()

    await fs.rm(tmpDir, { recursive: true, force: true })
  })
})
