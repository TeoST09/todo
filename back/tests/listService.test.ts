import type { Pool, PoolConnection, ResultSetHeader } from 'mysql2/promise'
import { describe, expect, it, vi } from 'vitest'
import { parseEnvConfig } from '@/config/env'
import {
  archiveList,
  copyList,
  createBoardLabel,
  createList,
  deleteListPermanently,
  getBoardFull,
  getPublicBoardFullByShareToken,
  moveList,
  reorderLists,
  sortListCards,
  updateList
} from '@/services/listService'
import type { AuthUser } from '@/types/auth'
import type { BoardAccessRow } from '@/types/board'
import type {
  CardMirrorJoinRow,
  CardRecordRow,
  CustomFieldDefRecordRow,
  LabelRecordRow,
  ListCardSortRow,
  ListRecordRow
} from '@/types/kanban'
import { AppError } from '@/utils/appError'

const userId = '11111111-1111-4111-8111-111111111111'
const workspaceId = '22222222-2222-4222-8222-222222222222'
const boardId = '44444444-4444-4444-8444-444444444444'
const targetBoardId = '55555555-5555-4555-8555-555555555555'
const listIdOne = '66666666-6666-4666-8666-666666666661'
const listIdTwo = '66666666-6666-4666-8666-666666666662'
const cardIdOne = '77777777-7777-4777-8777-777777777771'
const cardIdTwo = '77777777-7777-4777-8777-777777777772'
const fieldId = '88888888-8888-4888-8888-888888888881'
const labelId = '99999999-9999-4999-8999-999999999991'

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

const testConfig = parseEnvConfig({
  APP_ENV: 'dev',
  PORT: '4000',
  CORS_ORIGIN: 'http://localhost:5173',
  DB_HOST: '127.0.0.1',
  DB_USER: 'root',
  DB_NAME: 'todokanban',
  JWT_SECRET: 'dev-secret-key-for-unit-tests-1234',
  UPLOAD_DIR: 'uploads'
})

const now = new Date('2026-12-10T03:00:00.000Z')

const buildBoardRow = (overrides?: Partial<BoardAccessRow>): BoardAccessRow =>
  ({
    id: boardId,
    workspace_id: workspaceId,
    collection_id: null,
    title: 'Tablero Principal',
    description: 'Descripción',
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

const buildListRow = (overrides?: Partial<ListRecordRow>): ListRecordRow =>
  ({
    id: listIdOne,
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
    id: cardIdOne,
    board_id: boardId,
    list_id: listIdOne,
    title: 'Implementar API',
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
    version: 1,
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
  const beginTransactionMock = vi.fn(async () => undefined)
  const commitMock = vi.fn(async () => undefined)
  const rollbackMock = vi.fn(async () => undefined)

  const connection = {
    execute: executeMock,
    beginTransaction: beginTransactionMock,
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

describe('listService', () => {
  it('deniega createList con 403 PLAN_UPGRADE_REQUIRED al asignar color en plan Free y permite en Premium', async () => {
    const freeMock = createMockPool(sql => {
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow({ workspace_plan_tier: 'free' })], []]
      }
      return [[], []]
    })

    await expect(
      createList(
        boardId,
        authUser,
        { title: 'Prioridad', colorKey: 'blue' },
        { pool: freeMock.pool, config: testConfig }
      )
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'PLAN_UPGRADE_REQUIRED',
      requiredPlan: 'premium'
    })

    const premiumMock = createMockPool(sql => {
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow({ workspace_plan_tier: 'premium' })], []]
      }
      if (sql.includes('MAX(position)')) {
        return [[{ max_position: 2000 }], []]
      }
      if (sql.includes('INSERT INTO lists') || sql.includes('INSERT INTO activity_logs')) {
        return [{ affectedRows: 1 } as ResultSetHeader, []]
      }
      if (sql.includes('FROM lists')) {
        return [[buildListRow({ title: 'Prioridad', position: 3000, color_key: 'blue' })], []]
      }
      return [[], []]
    })

    const created = await createList(
      boardId,
      authUser,
      { title: 'Prioridad', colorKey: 'blue' },
      { pool: premiumMock.pool, config: testConfig }
    )
    expect(created.colorKey).toBe('blue')
    expect(created.position).toBe(3000)
  })

  it('permite quitar color de lista (colorKey: null) incluso en plan Free y bloquea observadores', async () => {
    const freeMock = createMockPool(sql => {
      if (sql.includes('FROM lists')) {
        return [[buildListRow({ color_key: 'default' })], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow({ workspace_plan_tier: 'free', board_role: 'member' })], []]
      }
      if (sql.includes('UPDATE lists')) {
        return [{ affectedRows: 1 } as ResultSetHeader, []]
      }
      return [[], []]
    })

    const updated = await updateList(
      listIdOne,
      authUser,
      { colorKey: null },
      { pool: freeMock.pool, config: testConfig }
    )
    expect(updated.colorKey).toBeNull()

    const observerMock = createMockPool(sql => {
      if (sql.includes('FROM lists')) {
        return [[buildListRow()], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow({ board_role: 'observer', workspace_role: null })], []]
      }
      return [[], []]
    })

    await expect(
      updateList(listIdOne, authUser, { title: 'Editado' }, { pool: observerMock.pool })
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'BOARD_READ_ONLY'
    })
  })

  it('reordena listas en lote con CASE id WHEN y bloquea anti-IDOR si alguna lista no es del board', async () => {
    const { pool, executeMock } = createMockPool(sql => {
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow()], []]
      }
      if (sql.includes('WHERE board_id = ? AND id IN')) {
        return [[buildListRow({ id: listIdOne }), buildListRow({ id: listIdTwo })], []]
      }
      if (sql.includes('UPDATE lists')) {
        return [{ affectedRows: 2 } as ResultSetHeader, []]
      }
      if (sql.includes('ORDER BY position ASC')) {
        return [
          [
            buildListRow({ id: listIdTwo, position: 1000 }),
            buildListRow({ id: listIdOne, position: 2000 })
          ],
          []
        ]
      }
      return [[], []]
    })

    const lists = await reorderLists(
      boardId,
      authUser,
      { listIds: [listIdTwo, listIdOne] },
      { pool }
    )
    expect(lists.map(l => l.id)).toEqual([listIdTwo, listIdOne])

    const batchUpdateCall = executeMock.mock.calls.find(([sql]) =>
      String(sql).includes('SET position = CASE id')
    )
    expect(batchUpdateCall).toBeDefined()
    expect(String(batchUpdateCall?.[0])).toContain('UTC_TIMESTAMP(3)')

    const idorMock = createMockPool(sql => {
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow()], []]
      }
      if (sql.includes('WHERE board_id = ? AND id IN')) {
        return [[buildListRow({ id: listIdOne })], []]
      }
      return [[], []]
    })

    await expect(
      reorderLists(boardId, authUser, { listIds: [listIdOne, listIdTwo] }, { pool: idorMock.pool })
    ).rejects.toMatchObject({
      statusCode: 404,
      code: 'LIST_NOT_FOUND'
    })
  })

  it('copia lista y tarjetas activas en una sola sentencia INSERT en lote y valida escritura en destino', async () => {
    const batchMock = createMockPool((sql, params) => {
      if (sql.includes('FROM lists') && sql.includes('WHERE id = ?')) {
        const requestedId = String(params?.[0] ?? '')
        if (requestedId === listIdOne) {
          return [[buildListRow({ id: listIdOne })], []]
        }
        return [[buildListRow({ id: requestedId, title: 'Por hacer (copia)' })], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow()], []]
      }
      if (sql.includes('MAX(position)')) {
        return [[{ max_position: 1000 }], []]
      }
      if (sql.includes('FROM cards') && sql.includes('WHERE list_id = ?')) {
        return [
          [
            buildCardRow({ id: cardIdOne, title: 'Tarjeta 1' }),
            buildCardRow({ id: cardIdTwo, title: 'Tarjeta 2', position: 2000 })
          ],
          []
        ]
      }
      if (sql.includes('FROM card_labels')) {
        return [[], []]
      }
      return [{ affectedRows: 1 } as ResultSetHeader, []]
    })

    const result = await copyList(listIdOne, authUser, {}, { pool: batchMock.pool })
    expect(result.copiedCardsCount).toBe(2)
    expect(batchMock.commitMock).toHaveBeenCalledTimes(1)
    expect(batchMock.releaseMock).toHaveBeenCalledTimes(1)

    const cardInserts = batchMock.executeMock.mock.calls.filter(([sql]) =>
      String(sql).includes('INSERT INTO cards')
    )
    expect(cardInserts).toHaveLength(1)

    const crossBoardDeniedMock = createMockPool((sql, params) => {
      if (sql.includes('FROM lists')) {
        return [[buildListRow({ id: listIdOne, board_id: boardId })], []]
      }
      if (sql.includes('FROM boards b')) {
        const queriedBoardId = String(params?.[2] ?? '')
        if (queriedBoardId === boardId) {
          return [[buildBoardRow({ id: boardId, board_role: 'member' })], []]
        }
        return [
          [
            buildBoardRow({
              id: targetBoardId,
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
      moveList(listIdOne, authUser, { targetBoardId }, { pool: crossBoardDeniedMock.pool })
    ).rejects.toBeInstanceOf(AppError)
  })

  it('ordena tarjetas por custom_field numérico en plan Standard+ y rechaza en Free', async () => {
    const freeMock = createMockPool(sql => {
      if (sql.includes('FROM lists')) {
        return [[buildListRow()], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow({ workspace_plan_tier: 'free' })], []]
      }
      return [[], []]
    })

    await expect(
      sortListCards(
        listIdOne,
        authUser,
        { sortBy: 'custom_field', customFieldId: fieldId },
        { pool: freeMock.pool }
      )
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'PLAN_UPGRADE_REQUIRED',
      requiredPlan: 'standard'
    })

    const stdMock = createMockPool(sql => {
      if (sql.includes('FROM lists')) {
        return [[buildListRow()], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow({ workspace_plan_tier: 'standard' })], []]
      }
      if (sql.includes('FROM custom_field_definitions')) {
        return [
          [
            {
              id: fieldId,
              board_id: boardId,
              name: 'Puntos',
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
      if (sql.includes('FROM cards c')) {
        return [
          [
            {
              id: cardIdOne,
              title: 'A',
              created_at: now,
              due_date: null,
              votes_count: 1,
              cf_number: 5,
              cf_date: null
            } as ListCardSortRow,
            {
              id: cardIdTwo,
              title: 'B',
              created_at: now,
              due_date: null,
              votes_count: 2,
              cf_number: 20,
              cf_date: null
            } as ListCardSortRow
          ],
          []
        ]
      }
      return [{ affectedRows: 2 } as ResultSetHeader, []]
    })

    const sorted = await sortListCards(
      listIdOne,
      authUser,
      { sortBy: 'custom_field', direction: 'desc', customFieldId: fieldId },
      { pool: stdMock.pool }
    )
    expect(sorted.orderedCardIds).toEqual([cardIdTwo, cardIdOne])

    const customFieldSelectCall = stdMock.executeMock.mock.calls.find(([sql]) =>
      String(sql).includes('FROM cards c')
    )
    expect(String(customFieldSelectCall?.[0] ?? '')).toContain('0 AS votes_count')
    expect(String(customFieldSelectCall?.[0] ?? '')).not.toContain('FROM card_votes')

    const sortedByVotes = await sortListCards(
      listIdOne,
      authUser,
      { sortBy: 'votes', direction: 'desc' },
      { pool: stdMock.pool }
    )
    expect(sortedByVotes.orderedCardIds).toEqual([cardIdTwo, cardIdOne])

    const votesSelectCall = stdMock.executeMock.mock.calls
      .filter(([sql]) => String(sql).includes('FROM cards c'))
      .pop()
    expect(String(votesSelectCall?.[0] ?? '')).toContain(
      'INNER JOIN cards cvc ON cvc.id = cv.card_id'
    )
    expect(String(votesSelectCall?.[0] ?? '')).toContain(
      'WHERE cvc.list_id = ? AND cvc.is_archived = 0'
    )
    expect(votesSelectCall?.[1]).toEqual([listIdOne, listIdOne])
  })

  it('carga tablero completo en lote incluyendo tarjetas espejo y tablero público solo lectura', async () => {
    const mock = createMockPool(sql => {
      if (sql.includes('WHERE public_share_token = ?')) {
        return [[{ id: boardId }], []]
      }
      if (sql.includes('FROM boards b')) {
        return [
          [
            buildBoardRow({
              visibility: 'public',
              public_share_token: 'pub-token-12345678',
              workspace_plan_tier: 'standard'
            })
          ],
          []
        ]
      }
      if (sql.includes('FROM lists')) {
        return [[buildListRow()], []]
      }
      if (sql.includes('FROM card_mirrors cm')) {
        return [
          [
            {
              ...buildCardRow({ id: cardIdTwo, board_id: targetBoardId, is_archived: 1 }),
              mirror_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
              mirror_target_board_id: boardId,
              mirror_target_list_id: listIdOne,
              mirror_position: 2000
            } as CardMirrorJoinRow
          ],
          []
        ]
      }
      if (sql.includes('FROM cards')) {
        return [[buildCardRow({ id: cardIdOne, position: 1000 })], []]
      }
      if (sql.includes('FROM labels')) {
        return [
          [
            {
              id: labelId,
              board_id: boardId,
              name: 'Urgente',
              color_key: 'red',
              created_at: now
            } as LabelRecordRow
          ],
          []
        ]
      }
      return [[], []]
    })

    const fullBoard = await getBoardFull(boardId, authUser, undefined, { pool: mock.pool })
    expect(fullBoard.lists).toHaveLength(1)
    expect(fullBoard.lists[0].cards).toHaveLength(2)
    expect(fullBoard.lists[0].cards[1].isMirror).toBe(true)
    expect(fullBoard.lists[0].cards[1].sourceCardArchived).toBe(true)

    const publicFull = await getPublicBoardFullByShareToken('pub-token-12345678', {
      pool: mock.pool
    })
    expect(publicFull.readOnly).toBe(true)
    expect(publicFull.canWrite).toBe(false)
  })

  it('registra undo al archivar lista y exige lista archivada o admin para borrar permanentemente', async () => {
    const archiveMock = createMockPool(sql => {
      if (sql.includes('FROM lists')) {
        return [[buildListRow({ is_archived: 1, archived_at: now })], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow()], []]
      }
      return [{ affectedRows: 1 } as ResultSetHeader, []]
    })

    const archived = await archiveList(listIdOne, authUser, { pool: archiveMock.pool })
    expect(archived.activityId).toBeTruthy()
    const activityInsert = archiveMock.executeMock.mock.calls.find(([sql]) =>
      String(sql).includes('INSERT INTO activity_logs')
    )
    expect(String(activityInsert?.[1]?.[8])).toContain('archive_list')

    const nonArchivedMock = createMockPool(sql => {
      if (sql.includes('FROM lists')) {
        return [[buildListRow({ is_archived: 0 })], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow({ board_role: 'member', workspace_role: 'member' })], []]
      }
      return [[], []]
    })

    await expect(
      deleteListPermanently(listIdOne, authUser, { pool: nonArchivedMock.pool, config: testConfig })
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'ARCHIVE_REQUIRED_FOR_DELETE'
    })

    const labelMock = createMockPool(sql => {
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow()], []]
      }
      if (sql.includes('FROM labels')) {
        return [
          [
            {
              id: labelId,
              board_id: boardId,
              name: 'Backend',
              color_key: 'blue',
              created_at: now
            } as LabelRecordRow
          ],
          []
        ]
      }
      return [{ affectedRows: 1 } as ResultSetHeader, []]
    })

    const label = await createBoardLabel(
      boardId,
      authUser,
      { name: 'Backend', colorKey: 'blue' },
      { pool: labelMock.pool }
    )
    expect(label.colorKey).toBe('blue')
  })
})
