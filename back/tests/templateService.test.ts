import type { Pool, PoolConnection, ResultSetHeader } from 'mysql2/promise'
import { describe, expect, it, vi } from 'vitest'
import {
  convertBoardToTemplate,
  getTemplatePreview,
  listTemplates,
  templateCategories,
  useTemplate
} from '@/services/templateService'
import type { AuthUser } from '@/types/auth'
import type {
  BoardAccessRow,
  BoardCardRow,
  BoardLabelRow,
  BoardListRow,
  TemplateBoardRow
} from '@/types/board'
import type { WorkspaceAccessRow } from '@/types/workspace'

const userId = '11111111-1111-4111-8111-111111111111'
const workspaceId = '22222222-2222-4222-8222-222222222222'
const boardId = '44444444-4444-4444-8444-444444444444'

const authUser: AuthUser = {
  id: userId,
  email: 'luis@ejemplo.com',
  username: 'luispm',
  fullName: 'Luis Herrera',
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
    title: 'Plantilla de Sprint',
    description: 'Flujo ágil del equipo',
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
    workspace_name: 'Equipo Producto',
    workspace_slug: 'equipo-producto',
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
    name: 'Equipo Producto',
    slug: 'equipo-producto',
    description: null,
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

describe('templateService — galería, visibilidad por plan y ocultación de comentarios/actividad', () => {
  it('combina plantillas de sistema en 6 categorías y filtra por categoría y búsqueda', async () => {
    const mockPool = {
      execute: vi.fn().mockResolvedValue([[], []])
    } as unknown as Pool

    const allGallery = await listTemplates(null, {}, { pool: mockPool })
    expect(allGallery.categories).toEqual(templateCategories)
    expect(allGallery.categories).toHaveLength(6)
    expect(allGallery.templates.length).toBeGreaterThanOrEqual(6)

    const marketingGallery = await listTemplates(
      null,
      { category: 'marketing', search: 'campañas' },
      { pool: mockPool }
    )
    expect(marketingGallery.templates.length).toBeGreaterThanOrEqual(1)
    expect(marketingGallery.templates.every(item => item.category === 'marketing')).toBe(true)
  })

  it('oculta siempre comentarios y actividad al previsualizar un board convertido en plantilla', async () => {
    const executedSqls: string[] = []
    const mockPool = {
      execute: vi.fn(async (sql: string) => {
        executedSqls.push(sql)

        if (sql.includes('FROM boards b') && sql.includes('b.is_template = 1')) {
          const rows: TemplateBoardRow[] = [
            {
              id: boardId,
              workspace_id: workspaceId,
              title: 'Plantilla de Marketing',
              description: 'Calendario editorial',
              background_type: 'gradient',
              background_value: 'linear-gradient(135deg, #4c1d95 0%, #7c3aed 100%)',
              template_category: 'marketing',
              template_visibility: 'public',
              created_by: userId,
              is_workspace_member: 1
            } as TemplateBoardRow
          ]
          return [rows, []]
        }
        if (sql.includes('FROM labels')) {
          const rows: BoardLabelRow[] = [
            {
              id: 'lbl-1',
              board_id: boardId,
              name: 'Campaña',
              color_key: 'violet',
              created_at: new Date()
            } as BoardLabelRow
          ]
          return [rows, []]
        }
        if (sql.includes('FROM lists')) {
          const rows: BoardListRow[] = [
            {
              id: 'lst-1',
              board_id: boardId,
              title: 'Ideas',
              position: 1000,
              color_key: 'violet',
              wip_limit: null,
              archived_at: null
            } as BoardListRow
          ]
          return [rows, []]
        }
        if (sql.includes('FROM cards')) {
          const rows: BoardCardRow[] = [
            {
              id: 'crd-1',
              board_id: boardId,
              list_id: 'lst-1',
              title: 'Lanzamiento Q4',
              description: 'Checklist de campaña',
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

        return [[], []]
      })
    } as unknown as Pool

    const preview = await getTemplatePreview(boardId, null, { pool: mockPool })

    expect(preview.lists).toHaveLength(1)
    expect(preview.lists[0]?.cards).toHaveLength(1)
    expect('comments' in preview).toBe(false)
    expect('activity' in preview).toBe(false)
    expect(executedSqls.some(sql => /\bcomments\b/i.test(sql))).toBe(false)
    expect(executedSqls.some(sql => /\bactivity_logs\b/i.test(sql))).toBe(false)
  })

  it('exige plan Premium para convertir un board en plantilla privada o de workspace', async () => {
    const freePool = {
      execute: vi.fn(async (sql: string) => {
        if (sql.includes('FROM boards b')) {
          return [[buildBoardAccessRow({ workspace_plan_tier: 'free' })], []]
        }
        return [[{ total: 2 }], []]
      })
    } as unknown as Pool

    await expect(
      convertBoardToTemplate(
        boardId,
        authUser,
        { category: 'software_development', visibility: 'private' },
        { pool: freePool }
      )
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'PLAN_UPGRADE_REQUIRED',
      requiredPlan: 'premium'
    })

    const publicResult = await convertBoardToTemplate(
      boardId,
      authUser,
      { category: 'software_development', visibility: 'public' },
      { pool: freePool }
    )
    expect(publicResult.visibility).toBe('public')

    const premiumPool = {
      execute: vi.fn(async (sql: string) => {
        if (sql.includes('FROM boards b')) {
          return [[buildBoardAccessRow({ workspace_plan_tier: 'premium' })], []]
        }
        return [[{ total: 2 }], []]
      })
    } as unknown as Pool

    const privateResult = await convertBoardToTemplate(
      boardId,
      authUser,
      { category: 'software_development', visibility: 'private' },
      { pool: premiumPool }
    )
    expect(privateResult.visibility).toBe('private')
  })

  it('crea un tablero desde plantilla de sistema en lote sin copiar comentarios ni actividad', async () => {
    const executedSqls: string[] = []
    const connectionExecute = vi.fn(async (sql: string) => {
      executedSqls.push(sql)
      return [{ affectedRows: 1 } as ResultSetHeader, []]
    })

    const mockConnection = {
      beginTransaction: vi.fn().mockResolvedValue(undefined),
      commit: vi.fn().mockResolvedValue(undefined),
      rollback: vi.fn().mockResolvedValue(undefined),
      release: vi.fn(),
      execute: connectionExecute
    } as unknown as PoolConnection

    const mockPool = {
      execute: vi.fn(async (sql: string) => {
        if (sql.includes('FROM workspaces w')) {
          return [[buildWorkspaceRow()], []]
        }
        if (sql.includes('COUNT(*) AS total FROM boards')) {
          return [[{ total: 1 }], []]
        }
        if (sql.includes('FROM boards b')) {
          return [[buildBoardAccessRow({ title: 'Mi Proyecto Ágil' })], []]
        }
        return [[], []]
      }),
      getConnection: vi.fn().mockResolvedValue(mockConnection)
    } as unknown as Pool

    const result = await useTemplate(
      'system:gestion-proyectos-agil',
      authUser,
      { workspaceId, title: 'Mi Proyecto Ágil' },
      { pool: mockPool }
    )

    expect(result.sourceTemplateId).toBe('system:gestion-proyectos-agil')
    expect(result.createdCounts.lists).toBeGreaterThan(0)
    expect(result.createdCounts.cards).toBeGreaterThan(0)
    expect(executedSqls.filter(sql => sql.includes('INSERT INTO lists'))).toHaveLength(1)
    expect(executedSqls.filter(sql => sql.includes('INSERT INTO cards'))).toHaveLength(1)
    expect(executedSqls.some(sql => /INSERT INTO comments/i.test(sql))).toBe(false)
  })

  it('bloquea acceso a plantillas privadas para ex-miembros aunque sean creadores', async () => {
    const exMemberPool = {
      execute: vi.fn(async (sql: string) => {
        if (sql.includes('FROM boards b') && sql.includes('b.is_template = 1')) {
          const rows: TemplateBoardRow[] = [
            {
              id: boardId,
              workspace_id: workspaceId,
              title: 'Plantilla Privada Interna',
              description: 'Confidencial del workspace',
              background_type: 'solid',
              background_value: '#0f172a',
              template_category: 'software_development',
              template_visibility: 'private',
              created_by: userId,
              is_workspace_member: 0
            } as TemplateBoardRow
          ]
          return [rows, []]
        }
        return [[], []]
      })
    } as unknown as Pool

    await expect(
      getTemplatePreview(boardId, authUser, { pool: exMemberPool })
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'TEMPLATE_ACCESS_DENIED'
    })
  })

  it('aplica filtros category, search escapado, limite, offset y membresia privada directamente en SQL', async () => {
    const calls: Array<{ sql: string; params: unknown[] | undefined }> = []
    const mockPool = {
      execute: vi.fn(async (sql: string, params?: unknown[]) => {
        calls.push({ sql, params })
        return [[], []]
      })
    } as unknown as Pool

    await listTemplates(
      authUser,
      {
        category: 'marketing',
        search: '100%_Q4',
        limit: 20,
        offset: 10
      },
      { pool: mockPool }
    )

    expect(calls).toHaveLength(1)
    const firstCall = calls[0]
    expect(firstCall?.sql).toContain(
      "b.template_visibility = 'private' AND wm.user_id IS NOT NULL AND b.created_by = ?"
    )
    expect(firstCall?.sql).toContain('b.template_category = ?')
    expect(firstCall?.sql).toContain('(b.title LIKE ? OR b.description LIKE ?)')
    expect(firstCall?.sql).toContain('LIMIT 20 OFFSET 10')
    expect(firstCall?.params).toContain('marketing')
    expect(firstCall?.params).toContain('%100\\%\\_Q4%')
  })
})
