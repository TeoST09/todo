import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppShell } from '@/components/Layout/AppShell'
import { forceSignOut, loginUser, logoutUser } from '@/store/slices/authSlice'
import { fetchBoardView, fetchGlobalSearch } from '@/store/slices/viewsAndSearchSlice'
import { createAppStore } from '@/store/store'
import type { UserProfile } from '@/types/auth'
import type { CatalogMetaResponse } from '@/types/catalog'
import type { BoardFullResponse } from '@/types/kanban'
import type { PlanTier } from '@/types/ui'
import type {
  BoardViewResponse,
  CalendarViewData,
  DashboardViewData,
  GlobalSearchResponse,
  MapViewData,
  MyCardsResponse,
  MyChecklistItem,
  SavedSearchItem,
  TableViewData,
  TimelineViewData,
  WorkspaceViewResponse
} from '@/types/viewsAndSearch'
import type { WorkspaceListItem, BoardDetailResponse } from '@/types/workspace'
import { api } from '@/utils/api'
import { fallbackBackgroundCatalog } from '@/utils/backgrounds'
import { readBoardActiveViewPref, readBoardFiltersPref } from '@/utils/storage'
import { BoardsShow } from '@/views/Boards/Show'
import { MyCardsIndex } from '@/views/MyCards/Index'
import { SearchIndex } from '@/views/Search/Index'
import { WorkspaceViewsIndex } from '@/views/Workspaces/Views'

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

const buildSampleWorkspaces = (
  planTier: PlanTier = 'premium',
  previousPlanTier: PlanTier | null = null
): WorkspaceListItem[] => [
  {
    id: 'ws-1',
    name: 'Equipo Producto',
    slug: 'equipo-producto',
    description: 'Espacio principal',
    visibility: 'private',
    whoCanCreateBoards: 'any_member',
    planTier,
    previousPlanTier,
    ownerId: 'user-1',
    userRole: 'owner',
    membersCount: 2,
    openBoardsCount: 1,
    collections: [],
    boards: [
      {
        id: 'board-1',
        workspaceId: 'ws-1',
        collectionId: null,
        title: 'Tablero Producto',
        description: null,
        visibility: 'workspace',
        backgroundType: 'gradient',
        backgroundValue: 'grad-ocean',
        isClosed: false,
        isTemplate: false,
        isStarred: true,
        updatedAt: '2026-12-20T00:00:00.000Z'
      }
    ],
    createdAt: '2026-12-10T00:00:00.000Z',
    updatedAt: '2026-12-10T00:00:00.000Z'
  }
]

const sampleCatalogMeta: CatalogMetaResponse = {
  backgrounds: fallbackBackgroundCatalog,
  stickers: [],
  changelog: [],
  templateCategoriesCount: 6,
  templatesCount: 6,
  plans: []
}

const buildBoardFullMock = (
  planTier: PlanTier = 'premium',
  previousPlanTier: PlanTier | null = null
): BoardFullResponse => ({
  board: {
    id: 'board-1',
    workspaceId: 'ws-1',
    collectionId: null,
    title: 'Tablero Producto',
    description: 'Planificación del trimestre',
    visibility: 'workspace',
    publicShareToken: null,
    backgroundType: 'gradient',
    backgroundValue: 'grad-ocean',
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
      votingEnabled: true
    },
    createdBy: 'user-1',
    createdAt: '2026-12-10T00:00:00.000Z',
    updatedAt: '2026-12-10T00:00:00.000Z'
  },
  workspace: {
    id: 'ws-1',
    name: 'Equipo Producto',
    slug: 'equipo-producto',
    planTier,
    previousPlanTier
  },
  effectiveRole: 'admin',
  readOnly: false,
  canWrite: true,
  canManageBoard: true,
  customFieldsReadOnly: planTier === 'free',
  lists: [
    {
      id: 'list-1',
      boardId: 'board-1',
      title: 'En progreso',
      position: 1000,
      colorKey: null,
      wipLimit: null,
      isArchived: false,
      archivedAt: null,
      createdAt: '2026-12-10T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z',
      isWatching: false,
      cards: [
        {
          id: 'card-1',
          boardId: 'board-1',
          listId: 'list-1',
          title: 'Diseñar flujo de pago',
          description: 'Incluye validaciones de checkout',
          position: 1000,
          cardType: 'standard',
          linkUrl: null,
          isSeparator: false,
          isDone: false,
          doneAt: null,
          startDate: '2026-12-10T12:00:00.000Z',
          dueDate: '2026-12-15T12:00:00.000Z',
          dueReminderMinutes: null,
          coverType: 'none',
          coverValue: null,
          coverSize: 'header',
          locationName: 'Oficina Central',
          locationLat: 40.4168,
          locationLng: -3.7038,
          isArchived: false,
          archivedAt: null,
          version: 1,
          createdBy: 'user-1',
          createdAt: '2026-12-10T00:00:00.000Z',
          updatedAt: new Date().toISOString(),
          labelIds: ['label-1'],
          members: [
            {
              userId: 'user-1',
              username: 'sofia-herrera',
              fullName: 'Sofía Herrera',
              avatarUrl: null
            }
          ],
          stickers: [],
          customFieldValues: [],
          counters: {
            commentsCount: 0,
            attachmentsCount: 0,
            votesCount: 5,
            checklistItemsTotal: 1,
            checklistItemsCompleted: 0
          },
          isMirror: false,
          mirrorId: null,
          sourceBoardId: null,
          sourceListId: null,
          sourceCardArchived: false
        },
        {
          id: 'card-2',
          boardId: 'board-1',
          listId: 'list-1',
          title: 'Plantilla de entrega',
          description: null,
          position: 2000,
          cardType: 'template',
          linkUrl: null,
          isSeparator: false,
          isDone: true,
          doneAt: '2026-12-11T00:00:00.000Z',
          startDate: null,
          dueDate: null,
          dueReminderMinutes: null,
          coverType: 'none',
          coverValue: null,
          coverSize: 'header',
          locationName: null,
          locationLat: null,
          locationLng: null,
          isArchived: false,
          archivedAt: null,
          version: 1,
          createdBy: 'user-2',
          createdAt: '2026-10-01T00:00:00.000Z',
          updatedAt: '2026-10-01T00:00:00.000Z',
          labelIds: [],
          members: [],
          stickers: [],
          customFieldValues: [],
          counters: {
            commentsCount: 0,
            attachmentsCount: 0,
            votesCount: 1,
            checklistItemsTotal: 0,
            checklistItemsCompleted: 0
          },
          isMirror: false,
          mirrorId: null,
          sourceBoardId: null,
          sourceListId: null,
          sourceCardArchived: false
        }
      ]
    }
  ],
  labels: [
    {
      id: 'label-1',
      boardId: 'board-1',
      name: 'Urgente',
      colorKey: 'rose',
      createdAt: '2026-12-10T00:00:00.000Z'
    }
  ],
  customFields: [
    {
      id: 'cf-1',
      boardId: 'board-1',
      name: 'Prioridad',
      fieldType: 'text',
      options: [],
      showOnFront: true,
      position: 0,
      createdAt: '2026-12-10T00:00:00.000Z'
    }
  ]
})

const buildBoardDetailMock = (full: BoardFullResponse): BoardDetailResponse => ({
  ...full.board,
  workspaceName: full.workspace.name,
  effectiveRole: full.effectiveRole,
  readOnly: full.readOnly,
  canWrite: full.canWrite,
  canManageBoard: full.canManageBoard,
  isStarred: false,
  isWatching: false,
  isMuted: false,
  members: [
    {
      userId: 'user-1',
      username: 'sofia-herrera',
      fullName: 'Sofía Herrera',
      avatarUrl: null,
      role: 'admin',
      joinedAt: '2026-12-10T00:00:00.000Z'
    },
    {
      userId: 'user-2',
      username: 'carlos-mora',
      fullName: 'Carlos Mora',
      avatarUrl: null,
      role: 'member',
      joinedAt: '2026-12-10T00:00:00.000Z'
    }
  ],
  admins: [],
  labels: full.labels
})

const seedAuthenticatedStore = () => {
  const store = createAppStore()
  store.dispatch({
    type: loginUser.fulfilled.type,
    payload: sampleUser
  })
  return store
}

const LocationProbe = () => {
  const location = useLocation()
  return (
    <div data-testid="location-probe">
      {location.pathname}
      {location.search}
    </div>
  )
}

describe('Scope 11: Vistas Premium, filtros avanzados, búsqueda global y mis tarjetas', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
  })

  it('ejecuta búsqueda rápida debounced en TopBar con secciones Tableros y Tarjetas y navega a /search', async () => {
    const user = userEvent.setup()
    const quickResponse: GlobalSearchResponse = {
      query: 'checkout',
      boards: [
        {
          id: 'board-1',
          workspaceId: 'ws-1',
          workspaceName: 'Equipo Producto',
          title: 'Tablero Checkout',
          description: null,
          visibility: 'workspace',
          backgroundType: 'gradient',
          backgroundValue: 'grad-ocean',
          isClosed: false,
          updatedAt: '2026-12-20T00:00:00.000Z'
        }
      ],
      cards: [
        {
          id: 'card-1',
          boardId: 'board-1',
          boardTitle: 'Tablero Checkout',
          workspaceId: 'ws-1',
          workspaceName: 'Equipo Producto',
          listId: 'list-1',
          listTitle: 'En progreso',
          title: 'Validar checkout móvil',
          description: null,
          isDone: false,
          dueDate: null,
          labels: [],
          membersCount: 1,
          updatedAt: '2026-12-20T00:00:00.000Z'
        }
      ]
    }

    const getSpy = vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/workspaces') {
        return { data: { ok: true, data: { workspaces: buildSampleWorkspaces() } } }
      }
      if (url === '/catalog/meta') {
        return { data: { ok: true, data: sampleCatalogMeta } }
      }
      if (url === '/search') {
        return { data: { ok: true, data: quickResponse } }
      }
      return { data: { ok: true, data: {} } }
    })

    const store = seedAuthenticatedStore()

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/']}>
          <AppShell>
            <LocationProbe />
          </AppShell>
        </MemoryRouter>
      </Provider>
    )

    const searchInput = screen.getByRole('searchbox', {
      name: 'Buscar tableros en tus espacios de trabajo'
    })
    await user.type(searchInput, 'checkout')

    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith(
        '/search',
        expect.objectContaining({
          params: { q: 'checkout', limit: 6 }
        })
      )
    })

    expect(await screen.findByText('Tablero Checkout')).toBeInTheDocument()
    expect(screen.getByText('Validar checkout móvil')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Abrir búsqueda avanzada' }))
    expect(screen.getByTestId('location-probe')).toHaveTextContent('/search?q=checkout')
  })

  it('filtra en /search con filtros combinables, guarda, aplica y elimina búsquedas guardadas', async () => {
    const user = userEvent.setup()
    const initialSaved: SavedSearchItem[] = [
      {
        id: 'saved-1',
        name: 'Vencidas Producto',
        query: { q: 'urgente', dueFilter: 'overdue' },
        createdAt: '2026-12-10T00:00:00.000Z'
      }
    ]
    const searchPayload: GlobalSearchResponse = {
      query: 'urgente',
      boards: [],
      cards: [
        {
          id: 'card-9',
          boardId: 'board-1',
          boardTitle: 'Tablero Producto',
          workspaceId: 'ws-1',
          workspaceName: 'Equipo Producto',
          listId: 'list-1',
          listTitle: 'En progreso',
          title: 'Revisar alerta urgente',
          description: null,
          isDone: false,
          dueDate: '2026-12-20T12:00:00.000Z',
          labels: [{ id: 'label-1', name: 'Urgente', colorKey: 'rose' }],
          membersCount: 1,
          updatedAt: '2026-12-20T00:00:00.000Z'
        }
      ]
    }

    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/workspaces') {
        return { data: { ok: true, data: { workspaces: buildSampleWorkspaces() } } }
      }
      if (url === '/me/saved-searches') {
        return { data: { ok: true, data: initialSaved } }
      }
      if (url === '/search') {
        return { data: { ok: true, data: searchPayload } }
      }
      return { data: { ok: true, data: {} } }
    })

    const postSpy = vi.spyOn(api, 'post').mockResolvedValueOnce({
      data: {
        ok: true,
        data: {
          id: 'saved-2',
          name: 'Mis pendientes',
          query: { onlyMine: true },
          createdAt: '2026-12-21T00:00:00.000Z'
        }
      }
    })
    const deleteSpy = vi.spyOn(api, 'delete').mockResolvedValueOnce({
      data: { ok: true, data: { id: 'saved-1', deleted: true } }
    })

    const store = seedAuthenticatedStore()

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/search?q=urgente']}>
          <Routes>
            <Route path="/search" element={<SearchIndex />} />
            <Route path="/boards/:boardId/cards/:cardId" element={<LocationProbe />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    )

    expect(
      screen.getByText(/Buscar explora todos tus tableros accesibles a la vez/i)
    ).toBeInTheDocument()
    expect(await screen.findByText('Revisar alerta urgente')).toBeInTheDocument()

    await user.click(screen.getByLabelText('Solo mis tarjetas'))
    await user.type(screen.getByLabelText('Nombre para guardar'), 'Mis pendientes')
    await user.click(screen.getByRole('button', { name: 'Guardar búsqueda actual' }))

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(
        '/me/saved-searches',
        expect.objectContaining({
          name: 'Mis pendientes',
          query: expect.objectContaining({ q: 'urgente', onlyMine: true })
        })
      )
    })
    const [, savedSearchPayload] = postSpy.mock.calls[0] as [
      string,
      { query: Record<string, unknown> }
    ]
    expect(savedSearchPayload.query).not.toHaveProperty('limit')
    expect(await screen.findByText('Mis pendientes')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Vencidas Producto' }))
    await user.click(
      screen.getByRole('button', { name: 'Eliminar búsqueda guardada Vencidas Producto' })
    )
    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('/me/saved-searches/saved-1')
    })
  })

  it('muestra Mis tarjetas asignadas y Mis ítems de checklist en /my-cards', async () => {
    const user = userEvent.setup()
    const myCardsData: MyCardsResponse = {
      cards: [
        {
          id: 'card-1',
          boardId: 'board-1',
          boardTitle: 'Tablero Producto',
          workspaceId: 'ws-1',
          workspaceName: 'Equipo Producto',
          listId: 'list-1',
          listTitle: 'En progreso',
          title: 'Tarjeta asignada a Sofía',
          description: null,
          isDone: false,
          startDate: null,
          dueDate: '2026-12-22T12:00:00.000Z',
          labels: [],
          updatedAt: '2026-12-20T00:00:00.000Z'
        }
      ],
      total: 1,
      limit: 25,
      offset: 0
    }
    const checklistData: MyChecklistItem[] = [
      {
        id: 'chk-item-1',
        checklistId: 'chk-1',
        checklistTitle: 'Lanzamiento',
        cardId: 'card-1',
        cardTitle: 'Tarjeta asignada a Sofía',
        boardId: 'board-1',
        boardTitle: 'Tablero Producto',
        title: 'Verificar métricas finales',
        isCompleted: false,
        dueDate: '2026-12-23T12:00:00.000Z',
        updatedAt: '2026-12-20T00:00:00.000Z'
      }
    ]

    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/workspaces') {
        return { data: { ok: true, data: { workspaces: buildSampleWorkspaces() } } }
      }
      if (url === '/me/cards') {
        return { data: { ok: true, data: myCardsData } }
      }
      if (url === '/me/checklist-items') {
        return { data: { ok: true, data: { items: checklistData } } }
      }
      return { data: { ok: true, data: {} } }
    })

    const store = seedAuthenticatedStore()

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/my-cards']}>
          <Routes>
            <Route path="/my-cards" element={<MyCardsIndex />} />
            <Route path="/boards/:boardId/cards/:cardId" element={<LocationProbe />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    )

    expect(await screen.findByText('Tarjeta asignada a Sofía')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Mis ítems de checklist' }))
    expect(await screen.findByText('Verificar métricas finales')).toBeInTheDocument()

    await user.click(screen.getByText('Verificar métricas finales'))
    expect(screen.getByTestId('location-probe')).toHaveTextContent('/boards/board-1/cards/card-1')
  })

  it('persiste filtros completos del tablero y renderiza Timeline, Table, Dashboard y Map en Show.tsx', async () => {
    const user = userEvent.setup()
    const boardMock = buildBoardFullMock('premium')

    const timelineResponse: BoardViewResponse = {
      viewType: 'timeline',
      boardId: 'board-1',
      accessMode: 'full',
      requiredPlan: 'premium',
      data: {
        items: [
          {
            cardId: 'card-1',
            boardId: 'board-1',
            listId: 'list-1',
            listTitle: 'En progreso',
            title: 'Diseñar flujo de pago',
            startDate: '2026-12-10T12:00:00.000Z',
            dueDate: '2026-12-15T12:00:00.000Z',
            isDone: false,
            labels: [{ id: 'label-1', name: 'Urgente', colorKey: 'rose' }],
            members: [
              {
                userId: 'user-1',
                username: 'sofia-herrera',
                fullName: 'Sofía Herrera',
                avatarUrl: null
              }
            ]
          },
          {
            cardId: 'card-2',
            boardId: 'board-1',
            listId: 'list-1',
            listTitle: 'En progreso',
            title: 'Plantilla de entrega',
            startDate: null,
            dueDate: null,
            isDone: true,
            labels: [],
            members: []
          }
        ]
      } satisfies TimelineViewData
    }

    const tableResponse: BoardViewResponse = {
      viewType: 'table',
      boardId: 'board-1',
      accessMode: 'full',
      requiredPlan: 'premium',
      data: {
        rows: [
          {
            cardId: 'card-1',
            boardId: 'board-1',
            boardTitle: 'Tablero Producto',
            listId: 'list-1',
            listTitle: 'En progreso',
            title: 'Diseñar flujo de pago',
            isDone: false,
            startDate: '2026-12-10T12:00:00.000Z',
            dueDate: '2026-12-15T12:00:00.000Z',
            votesCount: 5,
            labels: [{ id: 'label-1', name: 'Urgente', colorKey: 'rose' }],
            members: [],
            customFields: [
              {
                fieldId: 'cf-1',
                fieldName: 'Prioridad',
                fieldType: 'text',
                valueText: 'Alta',
                valueNumber: null,
                valueDate: null,
                valueBoolean: null
              }
            ],
            updatedAt: '2026-12-20T00:00:00.000Z'
          }
        ],
        customFieldDefinitions: [
          {
            id: 'cf-1',
            boardId: 'board-1',
            name: 'Prioridad',
            fieldType: 'text',
            options: [],
            showOnFront: true,
            position: 0
          }
        ]
      } satisfies TableViewData
    }

    const dashboardResponse: BoardViewResponse = {
      viewType: 'dashboard',
      boardId: 'board-1',
      accessMode: 'full',
      requiredPlan: 'premium',
      data: {
        totals: {
          totalCards: 2,
          completedCards: 1,
          activeCards: 1,
          listsCount: 1,
          membersCount: 2
        },
        byList: [{ listId: 'list-1', listTitle: 'En progreso', totalCards: 2, completedCards: 1 }],
        byMember: [
          {
            userId: 'user-1',
            username: 'sofia-herrera',
            fullName: 'Sofía Herrera',
            avatarUrl: null,
            totalCards: 1,
            completedCards: 0
          }
        ],
        byLabel: [{ labelId: 'label-1', name: 'Urgente', colorKey: 'rose', totalCards: 1 }],
        byDueStatus: {
          overdue: 1,
          dueSoon: 0,
          upcoming: 0,
          completed: 1,
          noDueDate: 0
        }
      } satisfies DashboardViewData
    }

    const mapResponse: BoardViewResponse = {
      viewType: 'map',
      boardId: 'board-1',
      accessMode: 'full',
      requiredPlan: 'premium',
      data: {
        items: [
          {
            cardId: 'card-1',
            boardId: 'board-1',
            listId: 'list-1',
            listTitle: 'En progreso',
            title: 'Diseñar flujo de pago',
            locationName: 'Oficina Central',
            locationLat: 40.4168,
            locationLng: -3.7038,
            dueDate: '2026-12-15T12:00:00.000Z',
            isDone: false,
            labels: []
          }
        ]
      } satisfies MapViewData
    }

    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/boards/board-1/full') {
        return { data: { ok: true, data: boardMock } }
      }
      if (url === '/boards/board-1') {
        return { data: { ok: true, data: buildBoardDetailMock(boardMock) } }
      }
      if (url === '/boards/board-1/views/timeline') {
        return { data: { ok: true, data: timelineResponse } }
      }
      if (url === '/boards/board-1/views/table') {
        return { data: { ok: true, data: tableResponse } }
      }
      if (url === '/boards/board-1/views/dashboard') {
        return { data: { ok: true, data: dashboardResponse } }
      }
      if (url === '/boards/board-1/views/map') {
        return { data: { ok: true, data: mapResponse } }
      }
      return { data: { ok: true, data: {} } }
    })

    const store = seedAuthenticatedStore()

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/boards/board-1']}>
          <Routes>
            <Route path="/boards/:boardId" element={<BoardsShow />} />
            <Route path="/boards/:boardId/cards/:cardId" element={<BoardsShow />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    )

    expect(await screen.findByText('Diseñar flujo de pago')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Filtro' }))
    await user.click(screen.getByLabelText('Solo mis tarjetas'))
    expect(screen.queryByText('Plantilla de entrega')).not.toBeInTheDocument()
    expect(readBoardFiltersPref('user-1', 'board-1').onlyMine).toBe(true)

    await user.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
    expect(screen.getByText('Plantilla de entrega')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Línea de tiempo' }))
    expect(await screen.findByText('Tarjetas sin fecha programada')).toBeInTheDocument()
    expect(readBoardActiveViewPref('user-1', 'board-1')).toBe('timeline')

    await user.click(screen.getByRole('tab', { name: 'Tabla' }))
    expect(await screen.findByText('Prioridad')).toBeInTheDocument()
    expect(screen.getByText('Alta')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Panel' }))
    expect(await screen.findByText('Tarjetas por lista')).toBeInTheDocument()
    expect(screen.getByText('Estado de fechas límite')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Mapa' }))
    expect((await screen.findAllByText('Oficina Central')).length).toBeGreaterThan(0)
    expect(
      screen.getByRole('img', { name: 'Mapa interactivo de ubicaciones del tablero' })
    ).toBeInTheDocument()
  })

  it('soporta Calendar con ítems de checklist, reprogramación drag-and-drop, creación rápida y bloqueo read_only tras downgrade', async () => {
    const user = userEvent.setup()
    const now = new Date()
    const year = now.getFullYear()
    const month = String(now.getMonth() + 1).padStart(2, '0')
    const sourceDayKey = `${year}-${month}-10`
    const targetDayKey = `${year}-${month}-12`
    const sourceIso = `${sourceDayKey}T12:00:00.000Z`

    const calendarResponse: BoardViewResponse = {
      viewType: 'calendar',
      boardId: 'board-1',
      accessMode: 'full',
      requiredPlan: 'premium',
      data: {
        items: [
          {
            itemType: 'card',
            id: 'card-1',
            cardId: 'card-1',
            boardId: 'board-1',
            boardTitle: 'Tablero Producto',
            listId: 'list-1',
            listTitle: 'En progreso',
            checklistId: null,
            checklistTitle: null,
            title: 'Diseñar flujo de pago',
            startDate: null,
            dueDate: sourceIso,
            isDone: false,
            assigneeId: null,
            labels: [],
            members: []
          },
          {
            itemType: 'checklist_item',
            id: 'chk-item-1',
            cardId: 'card-1',
            boardId: 'board-1',
            boardTitle: 'Tablero Producto',
            listId: 'list-1',
            listTitle: 'En progreso',
            checklistId: 'chk-1',
            checklistTitle: 'QA',
            title: 'Probar pagos en sandbox',
            startDate: null,
            dueDate: sourceIso,
            isDone: false,
            assigneeId: 'user-1',
            labels: [],
            members: []
          }
        ],
        cardsCount: 1,
        checklistItemsCount: 1
      } satisfies CalendarViewData
    }

    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/boards/board-1/full') {
        return { data: { ok: true, data: buildBoardFullMock('premium') } }
      }
      if (url === '/boards/board-1') {
        return { data: { ok: true, data: buildBoardDetailMock(buildBoardFullMock('premium')) } }
      }
      if (url === '/boards/board-1/views/calendar') {
        return { data: { ok: true, data: calendarResponse } }
      }
      return { data: { ok: true, data: {} } }
    })

    const patchSpy = vi.spyOn(api, 'patch').mockResolvedValueOnce({
      data: {
        ok: true,
        data: {
          card: {
            ...buildBoardFullMock('premium').lists[0].cards[0],
            dueDate: `${targetDayKey}T12:00:00.000Z`
          }
        }
      }
    })
    const postSpy = vi.spyOn(api, 'post').mockResolvedValueOnce({
      data: {
        ok: true,
        data: {
          card: {
            ...buildBoardFullMock('premium').lists[0].cards[0],
            id: 'card-new',
            title: 'Nueva fecha límite'
          }
        }
      }
    })

    const store = seedAuthenticatedStore()

    const { unmount } = render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/boards/board-1']}>
          <Routes>
            <Route path="/boards/:boardId" element={<BoardsShow />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    )

    expect(await screen.findByText('Diseñar flujo de pago')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Calendario' }))

    expect(await screen.findByText('Probar pagos en sandbox')).toBeInTheDocument()

    const cardBtn = screen.getByRole('button', { name: 'Diseñar flujo de pago' })
    const targetCell = screen.getByTestId(`calendar-day-${targetDayKey}`)
    fireEvent.dragStart(cardBtn)
    fireEvent.dragOver(targetCell)
    fireEvent.drop(targetCell)

    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledWith(
        '/cards/card-1',
        expect.objectContaining({ dueDate: expect.any(String) })
      )
    })

    await user.click(screen.getByRole('button', { name: `Crear tarjeta para ${targetDayKey}` }))
    await user.type(await screen.findByLabelText(/Título de la tarjeta/i), 'Nueva fecha límite')
    await user.click(screen.getByRole('button', { name: 'Crear tarjeta' }))

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(
        '/lists/list-1/cards',
        expect.objectContaining({
          title: 'Nueva fecha límite',
          dueDate: expect.any(String)
        })
      )
    })

    unmount()

    vi.restoreAllMocks()
    const downgradedCalendar: BoardViewResponse = {
      ...calendarResponse,
      accessMode: 'read_only'
    }
    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/boards/board-1/full') {
        return { data: { ok: true, data: buildBoardFullMock('free', 'premium') } }
      }
      if (url === '/boards/board-1') {
        return {
          data: { ok: true, data: buildBoardDetailMock(buildBoardFullMock('free', 'premium')) }
        }
      }
      if (url === '/boards/board-1/views/calendar') {
        return { data: { ok: true, data: downgradedCalendar } }
      }
      return { data: { ok: true, data: {} } }
    })

    const downgradedStore = seedAuthenticatedStore()
    render(
      <Provider store={downgradedStore}>
        <MemoryRouter initialEntries={['/boards/board-1']}>
          <Routes>
            <Route path="/boards/:boardId" element={<BoardsShow />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    )

    expect(
      await screen.findByText(
        /Esta vista está en modo de solo lectura porque el espacio de trabajo bajó de plan/i
      )
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: `Crear tarjeta para ${targetDayKey}` })
    ).not.toBeInTheDocument()
  })

  it('renderiza vistas multi-tablero en /workspaces/:workspaceId/views y respeta modo read_only', async () => {
    const user = userEvent.setup()
    const wsTableResponse: WorkspaceViewResponse = {
      viewType: 'table',
      workspaceId: 'ws-1',
      accessMode: 'read_only',
      requiredPlan: 'premium',
      data: {
        rows: [
          {
            cardId: 'card-1',
            boardId: 'board-1',
            boardTitle: 'Tablero Producto',
            listId: 'list-1',
            listTitle: 'En progreso',
            title: 'Consolidado Q4',
            isDone: false,
            startDate: null,
            dueDate: '2026-12-20T12:00:00.000Z',
            votesCount: 2,
            labels: [],
            members: [],
            customFields: [],
            updatedAt: '2026-12-20T00:00:00.000Z'
          }
        ],
        customFieldDefinitions: []
      } satisfies TableViewData
    }
    const wsCalendarResponse: WorkspaceViewResponse = {
      viewType: 'calendar',
      workspaceId: 'ws-1',
      accessMode: 'read_only',
      requiredPlan: 'premium',
      data: {
        items: [],
        cardsCount: 0,
        checklistItemsCount: 0
      } satisfies CalendarViewData
    }

    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/workspaces') {
        return {
          data: { ok: true, data: { workspaces: buildSampleWorkspaces('free', 'premium') } }
        }
      }
      if (url === '/workspaces/ws-1/views/table') {
        return { data: { ok: true, data: wsTableResponse } }
      }
      if (url === '/workspaces/ws-1/views/calendar') {
        return { data: { ok: true, data: wsCalendarResponse } }
      }
      return { data: { ok: true, data: {} } }
    })

    const store = seedAuthenticatedStore()

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/workspaces/ws-1/views']}>
          <Routes>
            <Route path="/workspaces/:workspaceId/views" element={<WorkspaceViewsIndex />} />
            <Route path="/boards/:boardId/cards/:cardId" element={<LocationProbe />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    )

    expect(await screen.findByText('Vistas de Equipo Producto')).toBeInTheDocument()
    expect(screen.getByText('Consolidado Q4')).toBeInTheDocument()
    expect(
      screen.getByText(
        /Esta vista está en modo de solo lectura porque el espacio de trabajo bajó de plan/i
      )
    ).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Calendario' }))
    expect(await screen.findByRole('button', { name: 'Semana' })).toBeInTheDocument()
  })

  it('limpia viewsAndSearchSlice en forceSignOut y logoutUser.fulfilled', async () => {
    const store = seedAuthenticatedStore()
    const searchPayload: GlobalSearchResponse = {
      query: 'urgente',
      boards: [],
      cards: []
    }
    vi.spyOn(api, 'get').mockResolvedValueOnce({
      data: { ok: true, data: searchPayload }
    })

    await store.dispatch(fetchGlobalSearch({ q: 'urgente', limit: 30 }))
    expect(store.getState().viewsAndSearch.globalSearch).toEqual(searchPayload)

    store.dispatch(forceSignOut())
    expect(store.getState().viewsAndSearch.globalSearch).toBeNull()
    expect(store.getState().viewsAndSearch.globalSearchLoading).toBe(false)

    vi.spyOn(api, 'get').mockResolvedValueOnce({
      data: { ok: true, data: searchPayload }
    })
    vi.spyOn(api, 'post').mockResolvedValueOnce({ data: { ok: true, data: {} } })

    await store.dispatch(fetchGlobalSearch({ q: 'urgente', limit: 30 }))
    expect(store.getState().viewsAndSearch.globalSearch).toEqual(searchPayload)

    await store.dispatch(logoutUser())
    expect(store.getState().viewsAndSearch.globalSearch).toBeNull()
    expect(store.getState().viewsAndSearch.savedSearches).toEqual([])
  })

  it('desbloquea loading al abortar petición activa e ignora respuestas obsoletas por requestId', async () => {
    const store = seedAuthenticatedStore()
    const abortedResponse: BoardViewResponse = {
      viewType: 'table',
      boardId: 'board-1',
      accessMode: 'full',
      requiredPlan: 'premium',
      data: { rows: [], customFieldDefinitions: [] } satisfies TableViewData
    }
    const latestResponse: BoardViewResponse = {
      viewType: 'dashboard',
      boardId: 'board-1',
      accessMode: 'full',
      requiredPlan: 'premium',
      data: {
        totals: {
          totalCards: 1,
          completedCards: 0,
          activeCards: 1,
          listsCount: 1,
          membersCount: 1
        },
        byList: [],
        byMember: [],
        byLabel: [],
        byDueStatus: {
          overdue: 0,
          dueSoon: 0,
          upcoming: 1,
          completed: 0,
          noDueDate: 0
        }
      } satisfies DashboardViewData
    }

    const deferredFirst: { resolve: ((value: unknown) => void) | null } = { resolve: null }
    let callCount = 0
    vi.spyOn(api, 'get').mockImplementation(
      () =>
        new Promise(resolve => {
          callCount += 1
          if (callCount === 1) {
            deferredFirst.resolve = resolve
            return
          }
          resolve({ data: { ok: true, data: latestResponse } })
        })
    )

    const firstReq = store.dispatch(fetchBoardView({ boardId: 'board-1', viewType: 'table' }))
    expect(store.getState().viewsAndSearch.boardViewLoading).toBe(true)

    const secondReq = store.dispatch(fetchBoardView({ boardId: 'board-1', viewType: 'dashboard' }))
    await secondReq

    expect(store.getState().viewsAndSearch.boardViewLoading).toBe(false)
    expect(store.getState().viewsAndSearch.boardView?.viewType).toBe('dashboard')

    deferredFirst.resolve?.({ data: { ok: true, data: abortedResponse } })
    await firstReq
    expect(store.getState().viewsAndSearch.boardView?.viewType).toBe('dashboard')

    vi.spyOn(api, 'get').mockImplementation(
      () =>
        new Promise(() => {
          // Simula petición pendiente abortada al desmontar
        })
    )

    const abortableReq = store.dispatch(
      fetchBoardView({ boardId: 'board-1', viewType: 'calendar' })
    )
    expect(store.getState().viewsAndSearch.boardViewLoading).toBe(true)

    abortableReq.abort()
    await abortableReq

    expect(store.getState().viewsAndSearch.boardViewLoading).toBe(false)
    expect(store.getState().viewsAndSearch.boardViewError).toBeNull()
  })
})
