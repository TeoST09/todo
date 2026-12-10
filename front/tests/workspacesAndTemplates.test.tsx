import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppShell } from '@/components/Layout/AppShell'
import { loginUser } from '@/store/slices/authSlice'
import { createAppStore } from '@/store/store'
import type { UserProfile } from '@/types/auth'
import type { TemplatePreviewResponse, TemplateSummaryItem } from '@/types/template'
import type { ClosedBoardItem, WorkspaceDetailResponse, WorkspaceListItem } from '@/types/workspace'
import { api } from '@/utils/api'
import { BoardsIndex } from '@/views/Boards/Index'
import { TemplatesIndex } from '@/views/Templates/Index'
import { AcceptInvitation } from '@/views/Workspaces/AcceptInvitation'
import { WorkspaceMembers } from '@/views/Workspaces/Members'
import { WorkspaceSettings } from '@/views/Workspaces/Settings'

const sampleUser: UserProfile = {
  id: 'user-1',
  email: 'sofia@todokanban.test',
  username: 'sofia-herrera',
  fullName: 'Sofía Herrera',
  avatarUrl: null,
  bio: null,
  timezone: 'UTC',
  language: 'es',
  role: 'user',
  isActive: true,
  theme: 'light',
  cardDensity: 'comfortable',
  textSize: 'normal',
  reduceMotion: false,
  keyboardShortcutsEnabled: true,
  onboardingCompleted: true,
  hasPassword: true,
  googleLinked: false,
  createdAt: '2026-12-10T00:00:00.000Z',
  updatedAt: '2026-12-10T00:00:00.000Z'
}

const freeWorkspaceWithLegacyCollection: WorkspaceListItem = {
  id: 'ws-free',
  name: 'Equipo Free',
  slug: 'equipo-free',
  description: null,
  visibility: 'private',
  whoCanCreateBoards: 'any_member',
  planTier: 'free',
  previousPlanTier: 'premium',
  ownerId: 'user-1',
  userRole: 'owner',
  membersCount: 10,
  openBoardsCount: 1,
  collections: [
    {
      id: 'col-legacy',
      workspaceId: 'ws-free',
      name: 'Colección Heredada',
      color: 'indigo',
      createdBy: 'user-1',
      createdAt: '2026-12-01T00:00:00.000Z',
      boardIds: ['board-1']
    }
  ],
  boards: [
    {
      id: 'board-1',
      workspaceId: 'ws-free',
      collectionId: 'col-legacy',
      title: 'Roadmap Q1',
      description: null,
      visibility: 'workspace',
      backgroundType: 'gradient',
      backgroundValue: 'grad-ocean',
      isClosed: false,
      isTemplate: false,
      isStarred: true,
      updatedAt: '2026-12-10T00:00:00.000Z'
    }
  ],
  createdAt: '2026-12-10T00:00:00.000Z',
  updatedAt: '2026-12-10T00:00:00.000Z'
}

const closedBoardsMock: ClosedBoardItem[] = [
  {
    id: 'board-closed-1',
    workspaceId: 'ws-free',
    workspaceName: 'Equipo Free',
    title: 'Proyecto Archivado',
    description: null,
    visibility: 'private',
    backgroundType: 'solid',
    backgroundValue: '#0f172a',
    closedAt: '2026-12-09T00:00:00.000Z',
    updatedAt: '2026-12-09T00:00:00.000Z'
  }
]

const sampleTemplates: TemplateSummaryItem[] = [
  {
    id: 'tpl-software',
    source: 'system',
    slug: 'sprint-scrum',
    workspaceId: null,
    category: 'software_development',
    visibility: 'public',
    title: 'Sprint de desarrollo ágil',
    description: 'Planifica historias de usuario, revisiones y despliegues.',
    backgroundType: 'gradient',
    backgroundValue: 'grad-nebula',
    listsCount: 4,
    cardsCount: 8
  }
]

const sampleTemplatePreview: TemplatePreviewResponse = {
  id: 'tpl-software',
  source: 'system',
  slug: 'sprint-scrum',
  workspaceId: null,
  category: 'software_development',
  visibility: 'public',
  title: 'Sprint de desarrollo ágil',
  description: 'Planifica historias de usuario, revisiones y despliegues.',
  backgroundType: 'gradient',
  backgroundValue: 'grad-nebula',
  labels: [{ name: 'Backend', colorKey: 'indigo' }],
  lists: [
    {
      id: 'list-1',
      title: 'Pendientes del sprint',
      colorKey: 'blue',
      cards: [
        {
          id: 'card-1',
          title: 'Diseñar contrato de endpoints',
          description: null,
          labels: ['Backend'],
          checklists: [
            { title: 'Criterios', items: [{ title: 'Validar esquema', isCompleted: false }] }
          ]
        }
      ]
    }
  ]
}

const sampleWorkspaceDetail: WorkspaceDetailResponse = {
  ...freeWorkspaceWithLegacyCollection,
  canManageWorkspace: true,
  canCreateBoards: true,
  collectionsReadOnly: true,
  members: [
    {
      userId: 'user-1',
      email: 'sofia@todokanban.test',
      username: 'sofia-herrera',
      fullName: 'Sofía Herrera',
      avatarUrl: null,
      role: 'owner',
      joinedAt: '2026-12-01T00:00:00.000Z'
    }
  ],
  pendingInvitations: [
    {
      id: 'inv-1',
      workspaceId: 'ws-free',
      email: 'mateo@empresa.com',
      role: 'member',
      invitedBy: 'user-1',
      expiresAt: '2026-12-20T00:00:00.000Z',
      createdAt: '2026-12-10T00:00:00.000Z'
    }
  ],
  quota: {
    planTier: 'free',
    limits: {
      tier: 'free',
      displayName: 'Free',
      maxBoardsPerWorkspace: 10,
      maxCollaboratorsPerWorkspace: 10,
      maxAttachmentSizeBytes: 10485760,
      maxAutomationRunsPerMonth: 250,
      plannerMode: 'read_only',
      features: []
    },
    openBoardsCount: 1,
    membersCount: 9,
    pendingInvitationsCount: 1,
    collaboratorsCount: 10,
    boardsQuota: {
      allowed: true,
      limit: 10,
      current: 1,
      requested: 1,
      remaining: 9,
      requiredPlan: null,
      reason: ''
    },
    collaboratorsQuota: {
      allowed: false,
      limit: 10,
      current: 10,
      requested: 1,
      remaining: 0,
      requiredPlan: 'standard',
      reason: 'Has alcanzado el límite de 10 colaboradores del plan Free.'
    }
  }
}

const seedStore = () => {
  const store = createAppStore()
  store.dispatch({
    type: loginUser.fulfilled.type,
    payload: sampleUser
  })
  return store
}

describe('Tableros, Board Collections Premium, tableros cerrados, Miembros y Plantillas', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
  })

  it('muestra aviso solo lectura y modal de mejora Premium en Board Collections y reabre tableros cerrados', async () => {
    const user = userEvent.setup()

    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/workspaces') {
        return { data: { ok: true, data: { workspaces: [freeWorkspaceWithLegacyCollection] } } }
      }
      if (url === '/boards/closed') {
        return { data: { ok: true, data: { boards: closedBoardsMock } } }
      }
      return { data: { ok: true, data: { changelog: [] } } }
    })

    const postSpy = vi.spyOn(api, 'post').mockResolvedValueOnce({
      data: {
        ok: true,
        data: {
          board: {
            id: 'board-closed-1',
            workspaceId: 'ws-free',
            workspaceName: 'Equipo Free',
            collectionId: null,
            title: 'Proyecto Archivado',
            description: null,
            visibility: 'private',
            publicShareToken: null,
            backgroundType: 'solid',
            backgroundValue: '#0f172a',
            isClosed: false,
            closedAt: null,
            isTemplate: false,
            templateCategory: null,
            templateVisibility: null,
            settings: {
              allowCommentsScope: 'members',
              allowMembersScope: 'admins_only',
              allowInvitationsScope: 'admins_only',
              showCardCovers: true,
              votingEnabled: false
            },
            effectiveRole: 'admin',
            readOnly: false,
            canWrite: true,
            canManageBoard: true,
            isStarred: false,
            isWatching: false,
            isMuted: false,
            members: [],
            admins: [],
            labels: [],
            createdBy: 'user-1',
            createdAt: '2026-12-09T00:00:00.000Z',
            updatedAt: '2026-12-10T00:00:00.000Z'
          }
        }
      }
    })

    const store = seedStore()

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/boards']}>
          <AppShell>
            <BoardsIndex />
          </AppShell>
        </MemoryRouter>
      </Provider>
    )

    expect(
      await screen.findByText(/Tus colecciones heredadas están en modo de solo lectura/i)
    ).toBeInTheDocument()
    expect(screen.getByText('Colección Heredada')).toBeInTheDocument()

    // Intentar crear colección en plan Free muestra modal de mejora Premium
    await user.click(screen.getByRole('button', { name: 'Nueva colección' }))
    expect(
      await screen.findByRole('dialog', { name: 'Función disponible en Premium' })
    ).toBeInTheDocument()
    await user.keyboard('{Escape}')

    // Abrir modal de tableros cerrados y reabrir
    await user.click(screen.getByRole('button', { name: 'Ver todos los tableros cerrados' }))
    const closedDialog = await screen.findByRole('dialog', { name: 'Tableros cerrados' })
    expect(within(closedDialog).getByText('Proyecto Archivado')).toBeInTheDocument()

    await user.click(within(closedDialog).getByRole('button', { name: 'Reabrir' }))
    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/boards/board-closed-1/reopen')
    })
  })

  it('muestra cuota 10 / 10 en Miembros, maneja PLAN_UPGRADE_REQUIRED y revoca invitación', async () => {
    const user = userEvent.setup()

    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/workspaces/ws-free') {
        return { data: { ok: true, data: { workspace: sampleWorkspaceDetail } } }
      }
      if (url === '/workspaces') {
        return { data: { ok: true, data: { workspaces: [freeWorkspaceWithLegacyCollection] } } }
      }
      return { data: { ok: true, data: {} } }
    })

    const upgradeError = new AxiosError(
      'Upgrade required',
      'ERR_BAD_REQUEST',
      {} as InternalAxiosRequestConfig,
      null,
      {
        status: 403,
        statusText: 'Forbidden',
        headers: new AxiosHeaders(),
        config: {} as InternalAxiosRequestConfig,
        data: {
          ok: false,
          error: {
            code: 'PLAN_UPGRADE_REQUIRED',
            message: 'Has alcanzado el límite de 10 colaboradores en el plan Free.',
            requiredPlan: 'standard'
          }
        }
      }
    )

    vi.spyOn(api, 'post').mockRejectedValueOnce(upgradeError)
    const deleteSpy = vi.spyOn(api, 'delete').mockResolvedValueOnce({
      data: { ok: true, data: { revoked: true, invitationId: 'inv-1' } }
    })

    const store = seedStore()

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/workspaces/ws-free/members']}>
          <Routes>
            <Route path="/workspaces/:workspaceId/members" element={<WorkspaceMembers />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    )

    expect(await screen.findByText('10 / 10')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Generar enlace compartible' }))
    expect(
      await screen.findByText(/Has alcanzado el límite de 10 colaboradores en el plan Free/i)
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Revocar' }))
    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('/workspaces/ws-free/invitations/inv-1')
    })
  })

  it('filtra galería de plantillas por categoría, abre vista previa y crea tablero desde plantilla', async () => {
    const user = userEvent.setup()

    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/workspaces') {
        return { data: { ok: true, data: { workspaces: [freeWorkspaceWithLegacyCollection] } } }
      }
      if (url === '/templates') {
        return {
          data: {
            ok: true,
            data: {
              templates: sampleTemplates,
              categories: [
                'project_management',
                'marketing',
                'sales',
                'software_development',
                'education',
                'personal'
              ]
            }
          }
        }
      }
      if (url === '/templates/tpl-software') {
        return { data: { ok: true, data: { template: sampleTemplatePreview } } }
      }
      return { data: { ok: true, data: {} } }
    })

    const postSpy = vi.spyOn(api, 'post').mockResolvedValueOnce({
      data: {
        ok: true,
        data: {
          board: {
            id: 'board-from-tpl',
            workspaceId: 'ws-free',
            workspaceName: 'Equipo Free',
            collectionId: null,
            title: 'Sprint Equipo',
            description: null,
            visibility: 'workspace',
            publicShareToken: null,
            backgroundType: 'gradient',
            backgroundValue: 'grad-nebula',
            isClosed: false,
            closedAt: null,
            isTemplate: false,
            templateCategory: null,
            templateVisibility: null,
            settings: {
              allowCommentsScope: 'members',
              allowMembersScope: 'admins_only',
              allowInvitationsScope: 'admins_only',
              showCardCovers: true,
              votingEnabled: false
            },
            effectiveRole: 'admin',
            readOnly: false,
            canWrite: true,
            canManageBoard: true,
            isStarred: false,
            isWatching: false,
            isMuted: false,
            members: [],
            admins: [],
            labels: [],
            createdBy: 'user-1',
            createdAt: '2026-12-10T00:00:00.000Z',
            updatedAt: '2026-12-10T00:00:00.000Z'
          },
          sourceTemplateId: 'tpl-software',
          createdCounts: { lists: 1, cards: 1, labels: 1, checklists: 1 }
        }
      }
    })

    const store = seedStore()

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/templates']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/templates" element={<TemplatesIndex />} />
              <Route path="/boards/:boardId" element={<div>Tablero Creado Desde Plantilla</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </Provider>
    )

    expect(await screen.findByText('Sprint de desarrollo ágil')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Desarrollo de software' }))
    await user.click(screen.getByRole('button', { name: 'Vista previa' }))

    const previewDialog = await screen.findByRole('dialog', {
      name: 'Sprint de desarrollo ágil'
    })
    expect(within(previewDialog).getByText('Pendientes del sprint')).toBeInTheDocument()
    expect(within(previewDialog).getByText('Diseñar contrato de endpoints')).toBeInTheDocument()

    const titleInput = within(previewDialog).getByLabelText(/Título del nuevo tablero/i)
    await user.clear(titleInput)
    await user.type(titleInput, 'Sprint Equipo')
    await user.click(within(previewDialog).getByRole('button', { name: 'Usar plantilla' }))

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(
        '/templates/tpl-software/use',
        expect.objectContaining({
          workspaceId: 'ws-free',
          title: 'Sprint Equipo'
        })
      )
    })

    expect(await screen.findByText('Tablero Creado Desde Plantilla')).toBeInTheDocument()
  })

  it('actualiza configuración en WorkspaceSettings y elimina el espacio de trabajo tras confirmación', async () => {
    const user = userEvent.setup()

    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/workspaces/ws-free') {
        return { data: { ok: true, data: { workspace: sampleWorkspaceDetail } } }
      }
      return { data: { ok: true, data: {} } }
    })

    const updatedWorkspaceDetail: WorkspaceDetailResponse = {
      ...sampleWorkspaceDetail,
      name: 'Equipo Renovado',
      description: 'Espacio actualizado para el equipo',
      visibility: 'public',
      whoCanCreateBoards: 'admins_only'
    }

    const patchSpy = vi.spyOn(api, 'patch').mockResolvedValueOnce({
      data: { ok: true, data: { workspace: updatedWorkspaceDetail } }
    })

    const deleteSpy = vi.spyOn(api, 'delete').mockResolvedValueOnce({
      data: { ok: true, data: { deleted: true, workspaceId: 'ws-free' } }
    })

    const store = seedStore()

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/workspaces/ws-free/settings']}>
          <Routes>
            <Route path="/workspaces/:workspaceId/settings" element={<WorkspaceSettings />} />
            <Route path="/boards" element={<div>Listado de tableros</div>} />
          </Routes>
        </MemoryRouter>
      </Provider>
    )

    const nameInput = await screen.findByLabelText(/^Nombre del espacio de trabajo/i)
    await waitFor(() => {
      expect(nameInput).toHaveValue('Equipo Free')
    })

    await user.clear(nameInput)
    await user.type(nameInput, 'Equipo Renovado')
    await user.type(screen.getByLabelText('Descripción'), 'Espacio actualizado para el equipo')
    await user.selectOptions(screen.getByLabelText('Visibilidad del espacio de trabajo'), 'public')
    await user.selectOptions(screen.getByLabelText('¿Quién puede crear tableros?'), 'admins_only')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledWith(
        '/workspaces/ws-free',
        expect.objectContaining({
          name: 'Equipo Renovado',
          description: 'Espacio actualizado para el equipo',
          visibility: 'public',
          whoCanCreateBoards: 'admins_only'
        })
      )
    })

    const deleteTrigger = screen.getByRole('button', { name: 'Eliminar espacio de trabajo' })
    expect(deleteTrigger).toBeDisabled()

    const confirmInput = screen.getByLabelText(/Escribe el nombre del espacio de trabajo/i)
    await user.type(confirmInput, 'Equipo Renovado')
    expect(deleteTrigger).toBeEnabled()

    await user.click(deleteTrigger)

    const confirmDialog = await screen.findByRole('dialog', {
      name: 'Eliminar espacio de trabajo de forma permanente'
    })
    await user.click(
      within(confirmDialog).getByRole('button', { name: 'Eliminar espacio de trabajo' })
    )

    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('/workspaces/ws-free')
    })

    expect(await screen.findByText('Listado de tableros')).toBeInTheDocument()
  })

  it('acepta una invitación desde /invitations/accept?token=... y permite navegar a tableros', async () => {
    const user = userEvent.setup()

    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/workspaces') {
        return { data: { ok: true, data: { workspaces: [freeWorkspaceWithLegacyCollection] } } }
      }
      return { data: { ok: true, data: {} } }
    })

    const postSpy = vi.spyOn(api, 'post').mockResolvedValueOnce({
      data: {
        ok: true,
        data: {
          workspaceId: 'ws-joined',
          workspaceName: 'Equipo Diseño',
          role: 'member',
          joinedAt: '2026-12-10T00:00:00.000Z'
        }
      }
    })

    const store = seedStore()

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/invitations/accept?token=inv-token-12345678']}>
          <Routes>
            <Route path="/invitations/accept" element={<AcceptInvitation />} />
            <Route path="/boards" element={<div>Tableros del espacio unido</div>} />
          </Routes>
        </MemoryRouter>
      </Provider>
    )

    const tokenInput = screen.getByLabelText(/Código de invitación/i)
    expect(tokenInput).toHaveValue('inv-token-12345678')

    await user.click(screen.getByRole('button', { name: 'Unirme al espacio de trabajo' }))

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/workspaces/invitations/accept', {
        token: 'inv-token-12345678'
      })
    })

    expect(await screen.findByText('¡Te has unido al espacio de trabajo!')).toBeInTheDocument()
    expect(screen.getByText(/Equipo Diseño/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Ir a tableros' }))
    expect(await screen.findByText('Tableros del espacio unido')).toBeInTheDocument()
  })
})
