import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppShell } from '@/components/Layout/AppShell'
import { loginUser } from '@/store/slices/authSlice'
import { createAppStore } from '@/store/store'
import type { UserProfile } from '@/types/auth'
import type { CatalogMetaResponse } from '@/types/catalog'
import type { WorkspaceListItem } from '@/types/workspace'
import { api } from '@/utils/api'
import { fallbackBackgroundCatalog } from '@/utils/backgrounds'
import { HomeIndex } from '@/views/Home/Index'

const sampleUser: UserProfile = {
  id: 'user-1',
  email: 'sofia@todokanban.test',
  username: 'sofia-herrera',
  fullName: 'Sofía Herrera',
  avatarUrl: null,
  bio: null,
  timezone: 'UTC',
  language: 'es',
  role: 'admin',
  isActive: true,
  theme: 'light',
  cardDensity: 'comfortable',
  textSize: 'normal',
  reduceMotion: false,
  keyboardShortcutsEnabled: true,
  onboardingCompleted: false,
  hasPassword: true,
  googleLinked: false,
  createdAt: '2026-12-10T00:00:00.000Z',
  updatedAt: '2026-12-10T00:00:00.000Z'
}

const sampleWorkspaces: WorkspaceListItem[] = [
  {
    id: 'ws-1',
    name: 'Equipo Producto',
    slug: 'equipo-producto',
    description: 'Tableros del área de producto',
    visibility: 'private',
    whoCanCreateBoards: 'any_member',
    planTier: 'free',
    previousPlanTier: null,
    ownerId: 'user-1',
    userRole: 'owner',
    membersCount: 3,
    openBoardsCount: 2,
    collections: [],
    boards: [
      {
        id: 'board-alpha',
        workspaceId: 'ws-1',
        collectionId: null,
        title: 'Alpha Sin Estrella',
        description: null,
        visibility: 'workspace',
        backgroundType: 'gradient',
        backgroundValue: 'grad-ocean',
        isClosed: false,
        isTemplate: false,
        isStarred: false,
        updatedAt: '2026-12-10T00:00:00.000Z'
      },
      {
        id: 'board-zeta',
        workspaceId: 'ws-1',
        collectionId: null,
        title: 'Zeta Favorito',
        description: null,
        visibility: 'private',
        backgroundType: 'solid',
        backgroundValue: '#1d4ed8',
        isClosed: false,
        isTemplate: false,
        isStarred: true,
        updatedAt: '2026-12-10T00:00:00.000Z'
      }
    ],
    createdAt: '2026-12-10T00:00:00.000Z',
    updatedAt: '2026-12-10T00:00:00.000Z'
  }
]

const sampleCatalogMeta: CatalogMetaResponse = {
  backgrounds: fallbackBackgroundCatalog,
  stickers: [],
  changelog: [
    {
      versionTag: '1.0.1',
      titleEs: 'Mejoras de navegación rápida',
      titleEn: 'Quick navigation improvements',
      summaryEs: 'Ahora puedes usar los atajos B y ? en cualquier vista.',
      summaryEn: 'You can now use shortcuts B and ? on every screen.',
      publishedAt: '2026-12-10T01:00:00.000Z'
    }
  ],
  templateCategoriesCount: 6,
  templatesCount: 6,
  plans: []
}

const seedAuthenticatedStore = () => {
  const store = createAppStore()
  store.dispatch({
    type: loginUser.fulfilled.type,
    payload: sampleUser
  })
  return store
}

describe('Shell global, navegación, Sidebar y atajos de teclado', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
  })

  it('muestra tableros favoritos primero en Sidebar, permite estrella en línea y muestra versión', async () => {
    const user = userEvent.setup()

    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/workspaces') {
        return { data: { ok: true, data: { workspaces: sampleWorkspaces } } }
      }
      if (url === '/catalog/meta') {
        return { data: { ok: true, data: sampleCatalogMeta } }
      }
      return { data: { ok: true, data: {} } }
    })

    const postSpy = vi.spyOn(api, 'post').mockResolvedValueOnce({
      data: { ok: true, data: { boardId: 'board-alpha', isStarred: true } }
    })

    const store = seedAuthenticatedStore()

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/']}>
          <AppShell>
            <HomeIndex />
          </AppShell>
        </MemoryRouter>
      </Provider>
    )

    const sidebar = await screen.findByRole('complementary', { name: 'Espacios de trabajo' })

    await waitFor(() => {
      expect(within(sidebar).getByText('Zeta Favorito')).toBeInTheDocument()
    })

    const boardItems = within(sidebar).getAllByRole('button', {
      name: /Zeta Favorito|Alpha Sin Estrella/
    })
    expect(boardItems[0]).toHaveTextContent('Zeta Favorito')
    expect(boardItems[1]).toHaveTextContent('Alpha Sin Estrella')
    expect(within(sidebar).getByText('v1.0.0')).toBeInTheDocument()

    const starButtons = within(sidebar).getAllByRole('button', {
      name: 'Marcar tablero como favorito'
    })
    await user.click(starButtons[0])

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/boards/board-alpha/star')
    })
  })

  it('responde a los atajos ?, B y /, muestra novedades y crea un espacio de trabajo desde TopBar', async () => {
    const user = userEvent.setup()

    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/workspaces') {
        return { data: { ok: true, data: { workspaces: sampleWorkspaces } } }
      }
      if (url === '/catalog/meta') {
        return { data: { ok: true, data: sampleCatalogMeta } }
      }
      return { data: { ok: true, data: {} } }
    })

    const postSpy = vi.spyOn(api, 'post').mockResolvedValueOnce({
      data: {
        ok: true,
        data: {
          workspace: {
            ...sampleWorkspaces[0],
            id: 'ws-new',
            name: 'Operaciones',
            slug: 'operaciones',
            canManageWorkspace: true,
            canCreateBoards: true,
            members: [],
            pendingInvitations: [],
            collectionsReadOnly: false,
            boards: [],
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
              openBoardsCount: 0,
              membersCount: 1,
              pendingInvitationsCount: 0,
              collaboratorsCount: 1,
              boardsQuota: {
                allowed: true,
                limit: 10,
                current: 0,
                requested: 1,
                remaining: 10,
                requiredPlan: null,
                reason: ''
              },
              collaboratorsQuota: {
                allowed: true,
                limit: 10,
                current: 1,
                requested: 1,
                remaining: 9,
                requiredPlan: null,
                reason: ''
              }
            }
          }
        }
      }
    })

    const store = seedAuthenticatedStore()

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/" element={<HomeIndex />} />
              <Route path="/boards" element={<div>Vista Tableros</div>} />
              <Route path="/boards/:boardId" element={<div>Detalle Tablero</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </Provider>
    )

    await waitFor(() => {
      expect(store.getState().workspaces.workspacesLoaded).toBe(true)
    })

    // Atajo ? abre ventana de atajos de teclado
    await user.keyboard('?')
    expect(await screen.findByRole('dialog', { name: 'Atajos de teclado' })).toBeInTheDocument()
    await user.keyboard('{Escape}')

    // Atajo B abre selector rápido de tableros
    await user.keyboard('b')
    const switcherDialog = await screen.findByRole('dialog', {
      name: 'Selector rápido de tableros'
    })
    expect(within(switcherDialog).getByText('Zeta Favorito')).toBeInTheDocument()
    await user.keyboard('{Escape}')

    // Atajo / enfoca el buscador global y muestra resultados instantáneos
    await user.keyboard('/')
    const searchInput = screen.getByRole('searchbox', {
      name: 'Buscar tableros en tus espacios de trabajo'
    })
    expect(searchInput).toHaveFocus()
    await user.type(searchInput, 'Zeta')
    expect(screen.getByText('Abrir búsqueda avanzada')).toBeInTheDocument()

    // Novedades desde /api/catalog/meta
    await user.click(screen.getByRole('button', { name: 'Ver novedades' }))
    expect(await screen.findByText('Mejoras de navegación rápida')).toBeInTheDocument()
    await user.keyboard('{Escape}')

    // Menú de usuario muestra Panel de administrador para rol admin
    await user.click(screen.getByRole('button', { name: 'Menú de usuario' }))
    expect(screen.getByRole('menuitem', { name: 'Panel de administrador' })).toBeInTheDocument()
    await user.keyboard('{Escape}')

    // Botón Crear -> Crear espacio de trabajo
    await user.click(screen.getByRole('button', { name: 'Abrir menú de creación' }))
    await user.click(screen.getByRole('menuitem', { name: 'Crear espacio de trabajo' }))

    const createDialog = await screen.findByRole('dialog', { name: 'Crear espacio de trabajo' })
    await user.type(
      within(createDialog).getByLabelText(/Nombre del espacio de trabajo/i),
      'Operaciones'
    )
    await user.click(within(createDialog).getByRole('button', { name: 'Crear espacio de trabajo' }))

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(
        '/workspaces',
        expect.objectContaining({ name: 'Operaciones' })
      )
    })
  })

  it('crea un tablero desde CreateMenuModal enviando POST /boards y navega al detalle del tablero', async () => {
    const user = userEvent.setup()

    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/workspaces') {
        return { data: { ok: true, data: { workspaces: sampleWorkspaces } } }
      }
      if (url === '/catalog/meta') {
        return { data: { ok: true, data: sampleCatalogMeta } }
      }
      return { data: { ok: true, data: {} } }
    })

    const postSpy = vi.spyOn(api, 'post').mockResolvedValueOnce({
      data: {
        ok: true,
        data: {
          board: {
            id: 'board-created-1',
            workspaceId: 'ws-1',
            workspaceName: 'Equipo Producto',
            collectionId: null,
            title: 'Planificación Q2',
            description: null,
            visibility: 'private',
            publicShareToken: null,
            backgroundType: 'gradient',
            backgroundValue: fallbackBackgroundCatalog.gradients[0].value,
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
          }
        }
      }
    })

    const store = seedAuthenticatedStore()

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/" element={<HomeIndex />} />
              <Route path="/boards/:boardId" element={<div>Detalle del tablero creado</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </Provider>
    )

    await waitFor(() => {
      expect(store.getState().workspaces.workspacesLoaded).toBe(true)
    })

    await user.click(screen.getByRole('button', { name: 'Abrir menú de creación' }))
    await user.click(screen.getByRole('menuitem', { name: 'Crear tablero' }))

    const createDialog = await screen.findByRole('dialog', { name: 'Crear tablero' })
    await user.type(within(createDialog).getByLabelText(/Título del tablero/i), 'Planificación Q2')
    await user.selectOptions(
      within(createDialog).getByLabelText('Visibilidad del tablero'),
      'private'
    )
    await user.click(within(createDialog).getByRole('button', { name: 'Crear tablero' }))

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(
        '/boards',
        expect.objectContaining({
          workspaceId: 'ws-1',
          title: 'Planificación Q2',
          visibility: 'private',
          createDefaultLists: true
        })
      )
    })

    expect(await screen.findByText('Detalle del tablero creado')).toBeInTheDocument()
  })
})
