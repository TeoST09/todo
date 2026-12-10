import type { Pool, ResultSetHeader } from 'mysql2/promise'
import { describe, expect, it, vi } from 'vitest'
import {
  createSavedSearch,
  deleteSavedSearch,
  escapeLikePattern,
  listMyCards,
  searchGlobal
} from '@/services/searchService'
import { getBoardPremiumView, getWorkspacePremiumView } from '@/services/viewsService'
import type { AuthUser } from '@/types/auth'
import type { BoardAccessRow } from '@/types/board'
import type {
  CalendarChecklistItemRow,
  CalendarViewData,
  DashboardViewData,
  MapViewData,
  SavedSearchRow,
  SearchBoardRow,
  SearchCardRow,
  TableViewData,
  ViewCardRow
} from '@/types/searchAndViews'
import type { WorkspaceAccessRow } from '@/types/workspace'
import { AppError } from '@/utils/appError'

const userId = '11111111-1111-4111-8111-111111111111'
const workspaceId = '22222222-2222-4222-8222-222222222222'
const boardId = '44444444-4444-4444-8444-444444444444'
const listId = '66666666-6666-4666-8666-666666666661'
const cardId = '77777777-7777-4777-8777-777777777771'
const checklistId = '88888888-8888-4888-8888-888888888881'
const checklistItemId = '88888888-8888-4888-8888-888888888882'
const savedSearchId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'
const now = new Date('2026-12-10T12:00:00.000Z')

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

const buildBoardAccessRow = (overrides?: Partial<BoardAccessRow>): BoardAccessRow =>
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
    workspace_plan_tier: 'premium',
    workspace_previous_plan_tier: null,
    board_role: 'member',
    workspace_role: 'member',
    ...overrides
  }) as BoardAccessRow

const buildWorkspaceAccessRow = (overrides?: Partial<WorkspaceAccessRow>): WorkspaceAccessRow =>
  ({
    id: workspaceId,
    name: 'Equipo Core',
    slug: 'equipo-core',
    description: null,
    visibility: 'private',
    who_can_create_boards: 'any_member',
    plan_tier: 'premium',
    previous_plan_tier: null,
    owner_id: userId,
    created_at: now,
    updated_at: now,
    member_role: 'owner',
    ...overrides
  }) as WorkspaceAccessRow

const createMockPool = (
  handler: (sql: string, params?: unknown[]) => Promise<[unknown, unknown]> | [unknown, unknown]
) => {
  const executeMock = vi.fn(async (sql: string, params?: unknown[]) => handler(sql, params))
  const pool = { execute: executeMock } as unknown as Pool
  return { pool, executeMock }
}

describe('searchService y viewsService', () => {
  it('escapa comodines LIKE y aplica filtros de privacidad en búsqueda global y Mis tarjetas', async () => {
    expect(escapeLikePattern('100%_test\\path')).toBe('100\\%\\_test\\\\path')

    const boardHit: SearchBoardRow = {
      id: boardId,
      workspace_id: workspaceId,
      workspace_name: 'Equipo Core',
      title: 'Plan 100%_Q4',
      description: 'Hoja de ruta',
      visibility: 'workspace',
      background_type: 'gradient',
      background_value: '#0f172a',
      is_closed: 0,
      updated_at: now
    } as SearchBoardRow

    const cardHit: SearchCardRow = {
      id: cardId,
      board_id: boardId,
      board_title: 'Plan 100%_Q4',
      workspace_id: workspaceId,
      workspace_name: 'Equipo Core',
      list_id: listId,
      list_title: 'En progreso',
      title: 'Revisar 100%_métricas',
      description: null,
      is_done: 0,
      start_date: null,
      due_date: new Date('2026-12-12T12:00:00.000Z'),
      updated_at: now
    } as SearchCardRow

    const { pool, executeMock } = createMockPool(sql => {
      if (sql.includes('FROM boards b') && sql.includes('ORDER BY b.updated_at DESC')) {
        return [[boardHit], []]
      }
      if (sql.includes('FROM cards c') && sql.includes('ORDER BY c.updated_at DESC')) {
        return [[cardHit], []]
      }
      if (sql.includes('FROM card_labels cl')) {
        return [[{ card_id: cardId, label_id: 'lb-1', name: 'Prioridad', color_key: 'red' }], []]
      }
      if (sql.includes('COUNT(*) AS members_count')) {
        return [[{ card_id: cardId, members_count: 2 }], []]
      }
      if (sql.includes('SELECT COUNT(*) AS total') && sql.includes('FROM card_members cm')) {
        return [[{ total: 1 }], []]
      }
      if (sql.includes('FROM card_members cm') && sql.includes('INNER JOIN cards c')) {
        return [[cardHit], []]
      }
      return [[], []]
    })

    const searchResult = await searchGlobal(
      authUser,
      { q: '100%_Q4', dueFilter: 'week', onlyMine: true },
      { pool }
    )
    expect(searchResult.boards).toHaveLength(1)
    expect(searchResult.cards).toHaveLength(1)
    expect(searchResult.cards[0]?.membersCount).toBe(2)
    expect(searchResult.cards[0]?.labels[0]?.name).toBe('Prioridad')

    const boardSearchCall = executeMock.mock.calls.find(([sql]) =>
      String(sql).includes('FROM boards b')
    )
    expect(String(boardSearchCall?.[0])).toContain("b.visibility = 'private'")
    expect(boardSearchCall?.[1]).toContain('%100\\%\\_Q4%')

    const myCards = await listMyCards(authUser, { onlyIncomplete: true, limit: 25 }, { pool })
    expect(myCards.total).toBe(1)
    expect(myCards.cards[0]?.id).toBe(cardId)
  })

  it('aplica anti-IDOR en búsquedas guardadas (creación y bloqueo al eliminar ajenas)', async () => {
    const savedRow: SavedSearchRow = {
      id: savedSearchId,
      user_id: userId,
      name: 'Vencidas esta semana',
      query_json: JSON.stringify({ dueFilter: 'week', onlyMine: true }),
      created_at: now
    } as SavedSearchRow

    const { pool } = createMockPool(sql => {
      if (sql.includes('COUNT(*) AS total FROM saved_searches')) {
        return [[{ total: 1 }], []]
      }
      if (sql.includes('SELECT id, user_id, name, query_json')) {
        return [[savedRow], []]
      }
      if (sql.includes('DELETE FROM saved_searches WHERE id = ? AND user_id = ?')) {
        return [{ affectedRows: 0 } as ResultSetHeader, []]
      }
      return [{ affectedRows: 1 } as ResultSetHeader, []]
    })

    const created = await createSavedSearch(
      authUser,
      { name: 'Vencidas esta semana', query: { dueFilter: 'week', onlyMine: true } },
      { pool }
    )
    expect(created.name).toBe('Vencidas esta semana')

    await expect(deleteSavedSearch(savedSearchId, authUser, { pool })).rejects.toMatchObject({
      statusCode: 404,
      code: 'SAVED_SEARCH_NOT_FOUND'
    })
  })

  it('bloquea vistas Premium en Free/Standard sin historial y degrada a read_only tras downgrade', async () => {
    const { pool: freePool } = createMockPool(sql => {
      if (sql.includes('FROM boards b')) {
        return [
          [
            buildBoardAccessRow({
              workspace_plan_tier: 'standard',
              workspace_previous_plan_tier: null
            })
          ],
          []
        ]
      }
      return [[], []]
    })

    let caughtError: unknown = null
    try {
      await getBoardPremiumView(boardId, 'dashboard', authUser, undefined, { pool: freePool })
    } catch (err) {
      caughtError = err
    }

    expect(caughtError).toBeInstanceOf(AppError)
    const appErr = caughtError as AppError
    expect(appErr.statusCode).toBe(403)
    expect(appErr.code).toBe('PLAN_UPGRADE_REQUIRED')
    expect(appErr.requiredPlan).toBe('premium')

    const { pool: downgradePool } = createMockPool(sql => {
      if (sql.includes('FROM boards b')) {
        return [
          [
            buildBoardAccessRow({
              workspace_plan_tier: 'free',
              workspace_previous_plan_tier: 'premium'
            })
          ],
          []
        ]
      }
      if (sql.includes('location_lat IS NOT NULL')) {
        return [
          [
            {
              id: cardId,
              board_id: boardId,
              board_title: 'Producto Q4',
              list_id: listId,
              list_title: 'Por hacer',
              title: 'Visita oficina Bogotá',
              is_done: 0,
              start_date: null,
              due_date: null,
              location_name: 'Bogotá',
              location_lat: '4.7110000',
              location_lng: '-74.0721000',
              updated_at: now
            } as ViewCardRow
          ],
          []
        ]
      }
      return [[], []]
    })

    const mapView = await getBoardPremiumView(boardId, 'map', authUser, undefined, {
      pool: downgradePool
    })
    expect(mapView.accessMode).toBe('read_only')
    expect(mapView.requiredPlan).toBe('premium')
    const mapData = mapView.data as MapViewData
    expect(mapData.items).toHaveLength(1)
    expect(mapData.items[0]?.locationLat).toBeCloseTo(4.711)
  })

  it('retorna Dashboard con agregaciones SQL y Calendar combinando tarjetas + ítems de checklist', async () => {
    const { pool } = createMockPool(sql => {
      if (sql.includes('FROM boards b') && sql.includes('w.plan_tier AS workspace_plan_tier')) {
        return [[buildBoardAccessRow({ workspace_plan_tier: 'premium' })], []]
      }
      if (sql.includes('FROM workspaces w')) {
        return [[buildWorkspaceAccessRow({ plan_tier: 'enterprise' })], []]
      }
      if (sql.includes('SELECT b.id') && sql.includes('WHERE b.workspace_id = ?')) {
        return [[{ id: boardId }], []]
      }
      if (sql.includes('GROUP BY l.id, l.title, l.position')) {
        return [
          [{ list_id: listId, list_title: 'En progreso', total_cards: 5, completed_cards: 2 }],
          []
        ]
      }
      if (sql.includes('GROUP BY u.id, u.username')) {
        return [
          [
            {
              user_id: userId,
              username: 'sofiadev',
              full_name: 'Sofía Mendoza',
              avatar_url: null,
              total_cards: 4,
              completed_cards: 2
            }
          ],
          []
        ]
      }
      if (sql.includes('GROUP BY lb.id, lb.name')) {
        return [[{ label_id: 'lb-1', name: 'Backend', color_key: 'blue', total_cards: 3 }], []]
      }
      if (sql.includes('overdue_cards')) {
        return [
          [
            {
              total_cards: 5,
              completed_cards: 2,
              overdue_cards: 1,
              due_soon_cards: 1,
              upcoming_cards: 1,
              no_due_date_cards: 0
            }
          ],
          []
        ]
      }
      if (sql.includes('FROM board_members WHERE board_id = ?')) {
        return [[{ total: 3 }], []]
      }
      if (sql.includes('FROM checklist_items ci')) {
        return [
          [
            {
              id: checklistItemId,
              checklist_id: checklistId,
              checklist_title: 'Checklist Entrega',
              card_id: cardId,
              board_id: boardId,
              board_title: 'Producto Q4',
              list_id: listId,
              list_title: 'En progreso',
              title: 'Subir documentación',
              is_completed: 0,
              assignee_id: userId,
              due_date: new Date('2026-12-11T09:00:00.000Z')
            } as CalendarChecklistItemRow
          ],
          []
        ]
      }
      if (sql.includes('FROM cards c') && sql.includes('c.due_date IS NOT NULL')) {
        return [
          [
            {
              id: cardId,
              board_id: boardId,
              board_title: 'Producto Q4',
              list_id: listId,
              list_title: 'En progreso',
              title: 'Lanzar v1.0',
              is_done: 0,
              start_date: null,
              due_date: new Date('2026-12-12T18:00:00.000Z'),
              location_name: null,
              location_lat: null,
              location_lng: null,
              updated_at: now
            } as ViewCardRow
          ],
          []
        ]
      }
      if (sql.includes('FROM cards c') && sql.includes('ORDER BY l.position ASC')) {
        return [
          [
            {
              id: cardId,
              board_id: boardId,
              board_title: 'Producto Q4',
              list_id: listId,
              list_title: 'En progreso',
              title: 'Lanzar v1.0',
              is_done: 0,
              start_date: null,
              due_date: new Date('2026-12-12T18:00:00.000Z'),
              location_name: null,
              location_lat: null,
              location_lng: null,
              updated_at: now
            } as ViewCardRow
          ],
          []
        ]
      }
      return [[], []]
    })

    const dashboardView = await getBoardPremiumView(boardId, 'dashboard', authUser, undefined, {
      pool
    })
    expect(dashboardView.accessMode).toBe('full')
    const dashboardData = dashboardView.data as DashboardViewData
    expect(dashboardData.totals.totalCards).toBe(5)
    expect(dashboardData.byDueStatus.overdue).toBe(1)
    expect(dashboardData.byList[0]?.listTitle).toBe('En progreso')

    const calendarView = await getWorkspacePremiumView(
      workspaceId,
      'calendar',
      authUser,
      { from: '2026-12-01T00:00:00.000Z', to: '2026-12-31T23:59:59.000Z' },
      { pool }
    )
    expect(calendarView.accessMode).toBe('full')
    const calData = calendarView.data as CalendarViewData
    expect(calData.cardsCount).toBe(1)
    expect(calData.checklistItemsCount).toBe(1)
    expect(calData.items[0]?.itemType).toBe('checklist_item')
    expect(calData.items[1]?.itemType).toBe('card')

    const tableView = await getWorkspacePremiumView(workspaceId, 'table', authUser, undefined, {
      pool
    })
    const tableData = tableView.data as TableViewData
    expect(tableData.rows).toHaveLength(1)
  })
})
