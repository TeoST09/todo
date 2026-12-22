import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AxiosError, AxiosHeaders } from 'axios'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CardDetailModal } from '@/components/Cards/CardDetailModal'
import { KanbanListColumn } from '@/components/Kanban/KanbanListColumn'
import { AppShell } from '@/components/Layout/AppShell'
import { HelpCenterModal } from '@/components/Layout/HelpCenterModal'
import enDictionary from '@/resources/json/i18n-en.json'
import esDictionary from '@/resources/json/i18n-es.json'
import { forceSignOut, loginUser } from '@/store/slices/authSlice'
import { fetchKanbanBoard } from '@/store/slices/kanbanSlice'
import { setOfflineStatus } from '@/store/slices/uiSlice'
import { createAppStore } from '@/store/store'
import type { UserProfile } from '@/types/auth'
import type { CardDetailResponse } from '@/types/cardDetail'
import type { CatalogMetaResponse } from '@/types/catalog'
import type { BoardFullCardItem, BoardFullListItem, BoardFullResponse } from '@/types/kanban'
import type { BoardDetailResponse, WorkspaceListItem } from '@/types/workspace'
import { api } from '@/utils/api'
import { fallbackBackgroundCatalog } from '@/utils/backgrounds'
import {
  listOfflineBoardSnapshots,
  readOfflineBoardSnapshot,
  saveOfflineBoardSnapshot
} from '@/utils/offlineBoardCache'
import {
  readOnboardingDismissedPref,
  readUiStorage,
  writeOnboardingDismissedPref
} from '@/utils/storage'
import { BoardsShow } from '@/views/Boards/Show'

const createUser = (onboardingCompleted = true): UserProfile => ({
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
  reduceMotion: true,
  keyboardShortcutsEnabled: true,
  onboardingCompleted,
  hasPassword: true,
  googleLinked: false,
  createdAt: '2026-12-10T00:00:00.000Z',
  updatedAt: '2026-12-10T00:00:00.000Z'
})

const buildCard = (boardId: string, listId: string, index: number): BoardFullCardItem => ({
  id: `card-${index}`,
  boardId,
  listId,
  title: `Tarjeta ${index}`,
  description: null,
  position: (index + 1) * 1000,
  cardType: 'standard',
  linkUrl: null,
  isSeparator: false,
  isDone: false,
  doneAt: null,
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
  createdBy: 'user-1',
  createdAt: '2026-12-10T00:00:00.000Z',
  updatedAt: '2026-12-10T00:00:00.000Z',
  labelIds: [],
  members: [],
  stickers: [],
  customFieldValues: [],
  counters: {
    commentsCount: 0,
    attachmentsCount: 0,
    votesCount: 0,
    checklistItemsTotal: 0,
    checklistItemsCompleted: 0
  },
  isMirror: false,
  mirrorId: null,
  sourceBoardId: null,
  sourceListId: null,
  sourceCardArchived: false
})

const buildBoardFull = (
  boardId = 'board-1',
  title = 'Tablero Producto',
  cardCount = 1
): BoardFullResponse => ({
  board: {
    id: boardId,
    workspaceId: 'ws-1',
    collectionId: null,
    title,
    description: 'Planificación del producto',
    visibility: 'workspace',
    publicShareToken: 'secret-share-token-should-not-persist',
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
      votingEnabled: false
    },
    createdBy: 'user-1',
    createdAt: '2026-12-10T00:00:00.000Z',
    updatedAt: '2026-12-10T00:00:00.000Z'
  },
  workspace: {
    id: 'ws-1',
    name: 'Equipo Producto',
    slug: 'equipo-producto',
    planTier: 'free',
    previousPlanTier: null
  },
  effectiveRole: 'admin',
  readOnly: false,
  canWrite: true,
  canManageBoard: true,
  customFieldsReadOnly: true,
  lists: [
    {
      id: 'list-1',
      boardId,
      title: 'Pendientes',
      position: 1000,
      colorKey: null,
      wipLimit: null,
      isArchived: false,
      archivedAt: null,
      createdAt: '2026-12-10T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z',
      isWatching: false,
      cards: Array.from({ length: cardCount }, (_, idx) => buildCard(boardId, 'list-1', idx + 1))
    }
  ],
  labels: [],
  customFields: []
})

const buildBoardDetail = (
  boardId = 'board-1',
  title = 'Tablero Producto'
): BoardDetailResponse => ({
  id: boardId,
  workspaceId: 'ws-1',
  workspaceName: 'Equipo Producto',
  collectionId: null,
  title,
  description: 'Planificación del producto',
  visibility: 'workspace',
  publicShareToken: 'secret-share-token-should-not-persist',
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
})

const buildCardDetail = (boardId: string, cardId: string): CardDetailResponse => ({
  ...buildCard(boardId, 'list-1', 1),
  id: cardId,
  members: [],
  labels: [],
  checklists: [],
  attachments: [],
  comments: [],
  votesCount: 0,
  hasVoted: false,
  customFieldValues: [],
  customFieldsReadOnly: true,
  stickers: [],
  mirrors: [],
  isWatched: false,
  isMuted: false,
  permissions: {
    effectiveRole: 'admin',
    readOnly: false,
    canWrite: true,
    canManageBoard: true,
    canComment: true
  }
})

const sampleWorkspaces: WorkspaceListItem[] = [
  {
    id: 'ws-1',
    name: 'Equipo Producto',
    slug: 'equipo-producto',
    description: null,
    visibility: 'private',
    whoCanCreateBoards: 'any_member',
    planTier: 'free',
    previousPlanTier: null,
    ownerId: 'user-1',
    userRole: 'owner',
    membersCount: 1,
    openBoardsCount: 1,
    collections: [],
    boards: [],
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

const setNavigatorOnline = (online: boolean) => {
  Object.defineProperty(window.navigator, 'onLine', {
    configurable: true,
    value: online
  })
}

const seedStore = (onboardingCompleted = true) => {
  const store = createAppStore()
  store.dispatch({
    type: loginUser.fulfilled.type,
    payload: createUser(onboardingCompleted)
  })
  return store
}

describe('Scope 14: Modo offline solo lectura, rendimiento en listas, onboarding y Centro de Ayuda', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
    setNavigatorOnline(true)
  })

  afterEach(() => {
    setNavigatorOnline(true)
  })

  it('conserva hasta 5 tableros sanitizados por usuario y limpia caché y onboardingDismissed al cerrar sesión', () => {
    for (let i = 1; i <= 6; i += 1) {
      saveOfflineBoardSnapshot(
        'user-1',
        buildBoardFull(`board-${i}`, `Tablero ${i}`),
        buildBoardDetail(`board-${i}`, `Tablero ${i}`)
      )
    }

    const storedForUser1 = listOfflineBoardSnapshots('user-1')
    expect(storedForUser1).toHaveLength(5)
    expect(storedForUser1[0].boardId).toBe('board-6')
    expect(storedForUser1.some(item => item.boardId === 'board-1')).toBe(false)
    expect(storedForUser1[0].full.board.publicShareToken).toBeNull()
    expect(storedForUser1[0].full.readOnly).toBe(true)
    expect(storedForUser1[0].full.canWrite).toBe(false)

    // Aislamiento por usuario
    expect(readOfflineBoardSnapshot('user-2', 'board-6')).toBeNull()

    writeOnboardingDismissedPref('user-1', true)
    expect(readOnboardingDismissedPref('user-1')).toBe(true)

    const store = seedStore(true)
    store.dispatch(forceSignOut())

    expect(readUiStorage('offlineBoards', null)).toBeNull()
    expect(readUiStorage('onboardingDismissed', null)).toBeNull()
    expect(listOfflineBoardSnapshots('user-1')).toHaveLength(0)
    expect(readOnboardingDismissedPref('user-1')).toBe(false)
  })

  it('resuelve desde caché local sin red en solo lectura y resincroniza en segundo plano al volver online', async () => {
    const store = seedStore(true)
    const fullMock = buildBoardFull('board-1', 'Tablero Producto', 2)
    const detailMock = buildBoardDetail('board-1', 'Tablero Producto')

    // Primero guardar snapshot en línea
    saveOfflineBoardSnapshot('user-1', fullMock, detailMock)

    const networkFailure = new AxiosError(
      'Network Error',
      'ERR_NETWORK',
      undefined,
      undefined,
      undefined
    )
    setNavigatorOnline(false)

    const getSpy = vi.spyOn(api, 'get').mockImplementation(async url => {
      if (navigator.onLine === false) {
        throw networkFailure
      }
      if (url === '/boards/board-1/full') {
        return { data: { ok: true, data: fullMock } }
      }
      if (url === '/boards/board-1') {
        return { data: { ok: true, data: { board: detailMock } } }
      }
      if (url === '/automations/boards/board-1') {
        return { data: { ok: true, data: { rules: [] } } }
      }
      return { data: { ok: true, data: {} } }
    })

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/boards/board-1']}>
          <Routes>
            <Route path="/boards/:boardId" element={<BoardsShow />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    )

    expect(
      await screen.findByText(/Modo sin conexión \(solo lectura\)\. Copia guardada/i)
    ).toBeInTheDocument()
    expect(screen.getByText('Tarjeta 1')).toBeInTheDocument()
    expect(store.getState().kanban.isOfflineSnapshot).toBe(true)
    expect(store.getState().kanban.readOnly).toBe(true)
    expect(store.getState().kanban.canWrite).toBe(false)
    // Mutaciones bloqueadas mientras está sin conexión
    expect(screen.queryByRole('button', { name: 'Añade una tarjeta' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Añadir otra lista' })).not.toBeInTheDocument()

    // Recupera conexión: resincroniza automáticamente en segundo plano
    setNavigatorOnline(true)
    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })

    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith(
        '/boards/board-1/full',
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      )
      expect(store.getState().kanban.isOfflineSnapshot).toBe(false)
      expect(store.getState().kanban.canWrite).toBe(true)
    })

    expect(await screen.findByRole('button', { name: 'Añade una tarjeta' })).toBeInTheDocument()
  })

  it('usa fallback de caché en fetchKanbanBoard si falla por error de red sin respuesta HTTP aunque onLine sea true', async () => {
    const store = seedStore(true)
    const fullMock = buildBoardFull('board-net', 'Tablero Resiliente', 1)
    saveOfflineBoardSnapshot(
      'user-1',
      fullMock,
      buildBoardDetail('board-net', 'Tablero Resiliente')
    )

    const noResponseError = new AxiosError(
      'connect ECONNREFUSED',
      'ERR_NETWORK',
      { headers: new AxiosHeaders() },
      {},
      undefined
    )
    vi.spyOn(api, 'get').mockRejectedValueOnce(noResponseError)

    const result = await store.dispatch(fetchKanbanBoard({ boardId: 'board-net' }))
    expect(fetchKanbanBoard.fulfilled.match(result)).toBe(true)
    expect(store.getState().kanban.isOfflineSnapshot).toBe(true)
    expect(store.getState().kanban.board?.title).toBe('Tablero Resiliente')
  })

  it('aplica ventana progresiva en listas con más de 50 tarjetas y permite expandirlas todas', async () => {
    const user = userEvent.setup()
    const store = seedStore(true)
    const largeBoard = buildBoardFull('board-big', 'Tablero Masivo', 75)
    const largeList: BoardFullListItem = largeBoard.lists[0]

    const { rerender } = render(
      <Provider store={store}>
        <KanbanListColumn
          list={largeList}
          visibleCards={largeList.cards}
          labelsById={{}}
          customFields={[]}
          workspaces={sampleWorkspaces}
          workspacePlanTier="free"
          previousPlanTier={null}
          showCardCovers={true}
          isCollapsed={false}
          isPinned={false}
          canWrite={true}
          hasActiveFilter={false}
          onToggleCollapse={vi.fn()}
          onTogglePin={vi.fn()}
          onOpenAutomation={vi.fn()}
          onRequestUpgrade={vi.fn()}
          onArchivedWithUndo={vi.fn()}
        />
      </Provider>
    )

    expect(screen.getByText('Tarjeta 1')).toBeInTheDocument()
    expect(screen.getByText('Tarjeta 50')).toBeInTheDocument()
    expect(screen.queryByText('Tarjeta 51')).not.toBeInTheDocument()

    const showAllBtn = screen.getByRole('button', { name: 'Mostrar todas las tarjetas (+25)' })
    await user.click(showAllBtn)

    expect(screen.getByText('Tarjeta 75')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /Mostrar todas las tarjetas/i })
    ).not.toBeInTheDocument()

    // Con filtro activo muestra todas las tarjetas coincidentes sin truncar
    const filteredList: BoardFullListItem = {
      ...largeList,
      id: 'list-filtered'
    }
    rerender(
      <Provider store={store}>
        <KanbanListColumn
          list={filteredList}
          visibleCards={largeList.cards.slice(0, 60)}
          labelsById={{}}
          customFields={[]}
          workspaces={sampleWorkspaces}
          workspacePlanTier="free"
          previousPlanTier={null}
          showCardCovers={true}
          isCollapsed={false}
          isPinned={false}
          canWrite={true}
          hasActiveFilter={true}
          onToggleCollapse={vi.fn()}
          onTogglePin={vi.fn()}
          onOpenAutomation={vi.fn()}
          onRequestUpgrade={vi.fn()}
          onArchivedWithUndo={vi.fn()}
        />
      </Provider>
    )

    expect(screen.getByText('Tarjeta 60')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /Mostrar todas las tarjetas/i })
    ).not.toBeInTheDocument()
  })

  it('abre el recorrido guiado automáticamente si onboardingCompleted es false, permite abrir el tablero de ejemplo y persistir PATCH /me', async () => {
    const user = userEvent.setup()
    const store = seedStore(false)
    const sampleBoardDetail = buildBoardDetail('board-sample-1', 'Primeros pasos')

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
          board: sampleBoardDetail,
          created: true
        }
      }
    })

    const patchSpy = vi.spyOn(api, 'patch').mockResolvedValue({
      data: {
        ok: true,
        data: createUser(true)
      }
    })

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/" element={<div>Inicio App</div>} />
              <Route path="/boards/:boardId" element={<div>Tablero Ejemplo Abierto</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </Provider>
    )

    const tourDialog = await screen.findByRole('dialog', { name: 'Bienvenido a TodoKanban' })
    expect(within(tourDialog).getByText('Paso 1 de 4')).toBeInTheDocument()

    await user.click(within(tourDialog).getByRole('button', { name: 'Siguiente' }))
    expect(within(tourDialog).getByText('Paso 2 de 4')).toBeInTheDocument()

    await user.click(within(tourDialog).getByRole('button', { name: 'Abrir tablero de ejemplo' }))

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/boards/sample-board')
      expect(patchSpy).toHaveBeenCalledWith('/me', { onboardingCompleted: true })
    })

    expect(await screen.findByText('Tablero Ejemplo Abierto')).toBeInTheDocument()
    expect(readOnboardingDismissedPref('user-1')).toBe(true)
  })

  it('muestra todas las guías temáticas actualizadas en el Centro de Ayuda y mantiene paridad ES/EN', async () => {
    const user = userEvent.setup()
    const store = seedStore(true)

    const esKeys = Object.keys(esDictionary as Record<string, string>).sort()
    const enKeys = Object.keys(enDictionary as Record<string, string>).sort()
    expect(esKeys).toEqual(enKeys)

    render(
      <Provider store={store}>
        <MemoryRouter>
          <HelpCenterModal
            open={true}
            initialTab="guides"
            onClose={vi.fn()}
            onStartOnboardingTour={vi.fn()}
          />
        </MemoryRouter>
      </Provider>
    )

    const dialog = screen.getByRole('dialog', { name: 'Centro de ayuda' })
    const expectedTopics = [
      'Tableros y tarjetas Kanban',
      'Vistas Premium',
      'Bandeja y Planificador',
      'Automatizaciones manuales',
      'Importar y exportar',
      'Modo sin conexión solo lectura',
      'Atajos de teclado (?)'
    ]

    for (const topicTitle of expectedTopics) {
      expect(within(dialog).getByRole('button', { name: topicTitle })).toBeInTheDocument()
    }

    await user.click(within(dialog).getByRole('button', { name: 'Modo sin conexión solo lectura' }))
    expect(
      within(dialog).getByText(/Consulta tus últimos cinco tableros visitados/i)
    ).toBeInTheDocument()
  })

  it('deshabilita estrella, menú watch/mute/copy, atajos z/Shift+z/r/v/s y oculta tk-board-shortcuts-bar en modo offline', async () => {
    const user = userEvent.setup()
    const store = seedStore(true)
    const fullMock = buildBoardFull('board-1', 'Tablero Producto', 1)
    const detailMock = buildBoardDetail('board-1', 'Tablero Producto')
    const cardDetailMock = buildCardDetail('board-1', 'card-1')

    saveOfflineBoardSnapshot('user-1', fullMock, detailMock)

    const postSpy = vi.spyOn(api, 'post').mockResolvedValue({
      data: { ok: true, data: { activityId: 'act-1', card: cardDetailMock } }
    })
    const patchSpy = vi.spyOn(api, 'patch').mockResolvedValue({
      data: { ok: true, data: { card: { ...cardDetailMock, isDone: true } } }
    })
    const deleteSpy = vi.spyOn(api, 'delete').mockResolvedValue({
      data: { ok: true, data: {} }
    })

    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/boards/board-1/full') {
        return { data: { ok: true, data: fullMock } }
      }
      if (url === '/boards/board-1') {
        return { data: { ok: true, data: { board: detailMock } } }
      }
      if (url === '/automations/boards/board-1') {
        return { data: { ok: true, data: { rules: [] } } }
      }
      return { data: { ok: true, data: {} } }
    })

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/boards/board-1']}>
          <Routes>
            <Route path="/boards/:boardId" element={<BoardsShow />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    )

    expect(await screen.findByText('Tarjeta 1')).toBeInTheDocument()

    // Enfocar tarjeta y archivarla en línea con atajo "c" para activar tk-board-shortcuts-bar
    const cardTitleEl = screen.getByText('Tarjeta 1')
    cardTitleEl.focus()
    await user.pointer({ target: cardTitleEl })
    await user.keyboard('c')

    const shortcutsBar = await screen.findByRole('region', {
      name: 'Acciones rápidas de historial y repetición'
    })
    expect(shortcutsBar).toBeInTheDocument()
    expect(postSpy).toHaveBeenCalledWith('/cards/card-1/archive')
    postSpy.mockClear()

    // Pasar a modo offline
    setNavigatorOnline(false)
    await act(async () => {
      store.dispatch(setOfflineStatus(true))
    })

    // La barra de atajos rápidos desaparece en modo offline
    expect(
      screen.queryByRole('region', { name: 'Acciones rápidas de historial y repetición' })
    ).not.toBeInTheDocument()

    // Botón de estrella en BoardHeader deshabilitado
    const starBtn = screen.getByRole('button', { name: 'Marcar tablero como favorito' })
    expect(starBtn).toBeDisabled()

    // Opciones de watch, mute y copy board en BoardMenuDrawer deshabilitadas
    await user.click(screen.getByRole('button', { name: 'Abrir o cerrar menú del tablero' }))
    expect(screen.getByRole('button', { name: 'Seguir tablero' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Silenciar notificaciones' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Copiar tablero' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))

    // Los atajos z, Shift+z, r, v, s no ejecutan mutaciones en modo offline
    await user.keyboard('z')
    await user.keyboard('{Shift>}z{/Shift}')
    await user.keyboard('r')
    await user.keyboard('v')
    await user.keyboard('s')

    expect(postSpy).not.toHaveBeenCalled()
    expect(patchSpy).not.toHaveBeenCalled()
    expect(deleteSpy).not.toHaveBeenCalled()
  })

  it('deshabilita vote, watch y mute en CardDetailModal cuando el modo offline solo lectura está activo', async () => {
    const user = userEvent.setup()
    const store = seedStore(true)
    const fullMock = buildBoardFull('board-1', 'Tablero Producto', 1)
    const cardDetailMock = buildCardDetail('board-1', 'card-1')

    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/cards/card-1') {
        return { data: { ok: true, data: { card: cardDetailMock } } }
      }
      if (url === '/automations/boards/board-1') {
        return { data: { ok: true, data: { rules: [] } } }
      }
      return { data: { ok: true, data: {} } }
    })

    const postSpy = vi.spyOn(api, 'post').mockResolvedValue({ data: { ok: true, data: {} } })
    const deleteSpy = vi.spyOn(api, 'delete').mockResolvedValue({ data: { ok: true, data: {} } })

    store.dispatch(setOfflineStatus(true))

    render(
      <Provider store={store}>
        <MemoryRouter>
          <CardDetailModal
            open={true}
            cardId="card-1"
            boardId="board-1"
            isPublicRoute={false}
            offlineReadOnly={true}
            lists={fullMock.lists}
            boardLabels={[]}
            boardMembers={[]}
            customFields={[]}
            stickers={[]}
            activityItems={[]}
            workspaces={sampleWorkspaces}
            workspaceId="ws-1"
            workspacePlanTier="free"
            onClose={vi.fn()}
            onOpenAutomation={vi.fn()}
            onRequestUpgrade={vi.fn()}
            onRecordUndo={vi.fn()}
            onRecordRepeatable={vi.fn()}
            onNavigateToCard={vi.fn()}
          />
        </MemoryRouter>
      </Provider>
    )

    const actionsTrigger = await screen.findByRole('button', { name: 'Acciones de la tarjeta' })
    await user.click(actionsTrigger)

    const voteItem = await screen.findByRole('menuitem', { name: 'Votar tarjeta' })
    const watchItem = screen.getByRole('menuitem', { name: 'Seguir tarjeta' })
    const muteItem = screen.getByRole('menuitem', { name: 'Silenciar notificaciones' })

    expect(voteItem).toBeDisabled()
    expect(watchItem).toBeDisabled()
    expect(muteItem).toBeDisabled()

    await user.click(voteItem)
    expect(postSpy).not.toHaveBeenCalled()
    expect(deleteSpy).not.toHaveBeenCalled()
  })
})
