import type { Pool, PoolConnection, ResultSetHeader } from 'mysql2/promise'
import { describe, expect, it, vi } from 'vitest'
import {
  exportBoardData,
  importBoardToWorkspace,
  sanitizeCsvCell
} from '@/services/importExportService'
import type { AuthUser } from '@/types/auth'
import type { BoardAccessRow } from '@/types/board'
import type {
  ExportCardRow,
  ExportChecklistItemRow,
  ExportChecklistRow,
  ExportLabelRow,
  ExportListRow
} from '@/types/searchAndViews'
import type { WorkspaceAccessRow } from '@/types/workspace'
import { AppError } from '@/utils/appError'

const userId = '11111111-1111-4111-8111-111111111111'
const workspaceId = '22222222-2222-4222-8222-222222222222'
const boardId = '44444444-4444-4444-8444-444444444444'
const listId = '66666666-6666-4666-8666-666666666661'
const cardId = '77777777-7777-4777-8777-777777777771'
const checklistId = '88888888-8888-4888-8888-888888888881'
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

const buildBoardRow = (overrides?: Partial<BoardAccessRow>): BoardAccessRow =>
  ({
    id: boardId,
    workspace_id: workspaceId,
    collection_id: null,
    title: 'Sprint Lanzamiento',
    description: 'Tablero principal',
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
    board_role: 'admin',
    workspace_role: 'owner',
    ...overrides
  }) as BoardAccessRow

const buildWorkspaceRow = (overrides?: Partial<WorkspaceAccessRow>): WorkspaceAccessRow =>
  ({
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
    member_role: 'owner',
    ...overrides
  }) as WorkspaceAccessRow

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

describe('importExportService', () => {
  it('protege celdas CSV contra formula injection y escapa comillas/comas según RFC 4180', () => {
    expect(sanitizeCsvCell('=CMD|"/C calc"!A0')).toBe('"\'=CMD|""/C calc""!A0"')
    expect(sanitizeCsvCell('+1+2')).toBe("'+1+2")
    expect(sanitizeCsvCell('-5')).toBe("'-5")
    expect(sanitizeCsvCell('@SUM(A1:A5)')).toBe("'@SUM(A1:A5)")
    expect(sanitizeCsvCell('\t=1')).toBe("'\t=1")
    expect(sanitizeCsvCell('Texto normal, con coma')).toBe('"Texto normal, con coma"')
  })

  it('exporta tablero a JSON propio v1.0 y CSV seguro sin exponer correos ni secretos', async () => {
    const { pool } = createMockPool(sql => {
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow()], []]
      }
      if (sql.includes('FROM labels')) {
        return [[{ id: 'lb-1', name: 'Urgente', color_key: 'red' } as ExportLabelRow], []]
      }
      if (sql.includes('FROM custom_field_definitions')) {
        return [[], []]
      }
      if (sql.includes('FROM lists')) {
        return [
          [
            {
              id: listId,
              title: 'Por hacer',
              position: 1000,
              color_key: 'default',
              wip_limit: null,
              is_archived: 0
            } as ExportListRow
          ],
          []
        ]
      }
      if (sql.includes('FROM cards')) {
        return [
          [
            {
              id: cardId,
              list_id: listId,
              title: '=HYPERLINK("http://evil.invalid","Click")',
              description: 'Detalle seguro',
              position: 1000,
              is_done: 0,
              start_date: null,
              due_date: new Date('2026-12-20T10:00:00.000Z'),
              location_name: null,
              location_lat: null,
              location_lng: null,
              is_archived: 0
            } as ExportCardRow
          ],
          []
        ]
      }
      if (sql.includes('FROM card_labels cl')) {
        return [[{ card_id: cardId, label_id: 'lb-1', name: 'Urgente', color_key: 'red' }], []]
      }
      if (sql.includes('FROM checklists')) {
        return [
          [
            {
              id: checklistId,
              card_id: cardId,
              title: 'Pasos',
              position: 1000
            } as ExportChecklistRow
          ],
          []
        ]
      }
      if (sql.includes('FROM checklist_items')) {
        return [
          [
            {
              id: 'item-1',
              checklist_id: checklistId,
              title: 'Confirmar backup',
              is_completed: 1,
              position: 1000,
              due_date: null
            } as ExportChecklistItemRow
          ],
          []
        ]
      }
      return [[], []]
    })

    const jsonExport = await exportBoardData(boardId, 'json', authUser, { pool })
    expect(jsonExport.json?.schemaVersion).toBe('1.0')
    expect(jsonExport.json?.lists[0]?.cards[0]?.checklists[0]?.items[0]?.title).toBe(
      'Confirmar backup'
    )
    expect(JSON.stringify(jsonExport.json)).not.toContain('sofia@ejemplo.com')

    const csvExport = await exportBoardData(boardId, 'csv', authUser, { pool })
    expect(csvExport.csv).toContain("'=HYPERLINK")
    expect(csvExport.csv).toContain('Urgente')
  })

  it('bloquea importación al alcanzar cuota de 10 tableros en Free o sin permiso de creación', async () => {
    const { pool: quotaPool } = createMockPool(sql => {
      if (sql.includes('FROM workspaces w')) {
        return [[buildWorkspaceRow({ plan_tier: 'free' })], []]
      }
      if (sql.includes('COUNT(*) AS total FROM boards')) {
        return [[{ total: 10 }], []]
      }
      return [[], []]
    })

    let quotaErr: unknown = null
    try {
      await importBoardToWorkspace(
        workspaceId,
        authUser,
        {
          format: 'csv',
          csvContent: 'listTitle,cardTitle\nPor hacer,Tarea 1'
        },
        { pool: quotaPool }
      )
    } catch (err) {
      quotaErr = err
    }

    expect(quotaErr).toBeInstanceOf(AppError)
    expect((quotaErr as AppError).statusCode).toBe(403)
    expect((quotaErr as AppError).code).toBe('PLAN_UPGRADE_REQUIRED')

    const { pool: forbiddenPool } = createMockPool(sql => {
      if (sql.includes('FROM workspaces w')) {
        return [
          [buildWorkspaceRow({ member_role: 'member', who_can_create_boards: 'admins_only' })],
          []
        ]
      }
      return [[], []]
    })

    await expect(
      importBoardToWorkspace(
        workspaceId,
        authUser,
        {
          format: 'csv',
          csvContent: 'listTitle,cardTitle\nPor hacer,Tarea 1'
        },
        { pool: forbiddenPool }
      )
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'BOARD_CREATION_FORBIDDEN'
    })
  })

  it('importa JSON y CSV en una sola transacción con INSERT multi-fila y libera conexión en finally', async () => {
    const { pool, executeMock, commitMock, releaseMock } = createMockPool(sql => {
      if (sql.includes('FROM workspaces w')) {
        return [[buildWorkspaceRow({ plan_tier: 'standard' })], []]
      }
      if (sql.includes('COUNT(*) AS total FROM boards')) {
        return [[{ total: 2 }], []]
      }
      return [{ affectedRows: 1 } as ResultSetHeader, []]
    })

    const csvImport = await importBoardToWorkspace(
      workspaceId,
      authUser,
      {
        format: 'csv',
        title: 'Importado CSV',
        csvContent: [
          'listTitle,cardTitle,description,dueDate,isDone,labels',
          'Por hacer,Diseñar API,"Endpoints REST, validación",2026-12-25T10:00:00.000Z,false,Backend|API',
          'En progreso,Escribir tests,Pruebas unitarias,,true,QA'
        ].join('\n')
      },
      { pool }
    )

    expect(csvImport.board.title).toBe('Importado CSV')
    expect(csvImport.listsCreated).toBe(2)
    expect(csvImport.cardsCreated).toBe(2)
    expect(csvImport.labelsCreated).toBe(3)
    expect(commitMock).toHaveBeenCalledTimes(1)
    expect(releaseMock).toHaveBeenCalledTimes(1)

    const cardsInsertCalls = executeMock.mock.calls.filter(([sql]) =>
      String(sql).includes('INSERT INTO cards')
    )
    expect(cardsInsertCalls).toHaveLength(1)
    expect(String(cardsInsertCalls[0]?.[0])).toContain('UTC_TIMESTAMP(3)')

    const jsonImport = await importBoardToWorkspace(
      workspaceId,
      authUser,
      {
        format: 'json',
        data: {
          schemaVersion: '1.0',
          exportedAt: now.toISOString(),
          board: {
            title: 'Importado JSON',
            description: 'Desde backup',
            visibility: 'private',
            backgroundType: 'solid',
            backgroundValue: '#0f172a'
          },
          labels: [{ name: 'Core', colorKey: 'blue' }],
          customFieldDefinitions: [
            {
              name: 'Puntos',
              fieldType: 'number',
              options: null,
              showOnFront: true,
              position: 1000
            }
          ],
          lists: [
            {
              title: 'Backlog',
              position: 1000,
              colorKey: 'default',
              wipLimit: null,
              isArchived: false,
              cards: [
                {
                  title: 'Historia 1',
                  description: null,
                  position: 1000,
                  isDone: false,
                  startDate: null,
                  dueDate: null,
                  locationName: null,
                  locationLat: null,
                  locationLng: null,
                  isArchived: false,
                  labelNames: ['Core'],
                  checklists: [
                    {
                      title: 'Definición de terminado',
                      position: 1000,
                      items: [
                        { title: 'Lint verde', isCompleted: true, position: 1000, dueDate: null }
                      ]
                    }
                  ],
                  customFields: [
                    {
                      fieldName: 'Puntos',
                      valueText: null,
                      valueNumber: 5,
                      valueDate: null,
                      valueBoolean: null
                    }
                  ]
                }
              ]
            }
          ]
        }
      },
      { pool }
    )

    expect(jsonImport.listsCreated).toBe(1)
    expect(jsonImport.cardsCreated).toBe(1)
    expect(jsonImport.checklistsCreated).toBe(1)
    expect(jsonImport.checklistItemsCreated).toBe(1)
    expect(releaseMock).toHaveBeenCalledTimes(2)
  })
})
