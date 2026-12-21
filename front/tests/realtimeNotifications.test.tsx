import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppShell } from '@/components/Layout/AppShell'
import { disconnectBoardSocket } from '@/realtime/boardSocketClient'
import { loginUser } from '@/store/slices/authSlice'
import { createAppStore } from '@/store/store'
import type { UserProfile } from '@/types/auth'
import type { CardDetailResponse } from '@/types/cardDetail'
import type { CatalogMetaResponse } from '@/types/catalog'
import type { BoardActivityItem, BoardFullResponse } from '@/types/kanban'
import type {
  BoardChangedEventPayload,
  BoardPresencePayload,
  CardEditingPeersPayload,
  NotificationItem,
  NotificationRealtimePayload,
  SocketTestListener
} from '@/types/realtimeAdminSettings'
import type { BoardDetailResponse, WorkspaceListItem } from '@/types/workspace'
import { api } from '@/utils/api'
import { fallbackBackgroundCatalog } from '@/utils/backgrounds'
import { BoardsShow } from '@/views/Boards/Show'
import { HomeIndex } from '@/views/Home/Index'

const socketHandlers = new Map<string, Set<SocketTestListener>>()
const socketEmitMock = vi.fn()
const socketDisconnectMock = vi.fn()
const socketRemoveAllListenersMock = vi.fn(() => {
  socketHandlers.clear()
})

const fakeSocket = {
  connected: true,
  on: vi.fn((eventName: string, listener: SocketTestListener) => {
    const existing = socketHandlers.get(eventName) ?? new Set()
    existing.add(listener)
    socketHandlers.set(eventName, existing)
    return fakeSocket
  }),
  off: vi.fn((eventName: string, listener: SocketTestListener) => {
    socketHandlers.get(eventName)?.delete(listener)
    return fakeSocket
  }),
  emit: socketEmitMock,
  disconnect: socketDisconnectMock,
  removeAllListeners: socketRemoveAllListenersMock
}

vi.mock('socket.io-client', () => ({
  io: vi.fn(() => fakeSocket)
}))

const emitServerSocketEvent = (eventName: string, payload: unknown) => {
  const listeners = socketHandlers.get(eventName)
  if (!listeners) {
    return
  }
  for (const listener of listeners) {
    listener(payload)
  }
}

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
        isStarred: false,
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
  changelog: [],
  templateCategoriesCount: 0,
  templatesCount: 0,
  plans: []
}

const sampleNotifications: NotificationItem[] = [
  {
    id: 'notif-1',
    userId: 'user-1',
    actorId: 'user-2',
    actor: {
      id: 'user-2',
      username: 'mateo-gil',
      fullName: 'Mateo Gil',
      avatarUrl: null
    },
    eventType: 'mention',
    entityType: 'card',
    entityId: 'card-1',
    title: 'Mateo te mencionó',
    body: 'Revisa la tarjeta de entrega',
    linkPath: '/boards/board-1/cards/card-1',
    isRead: false,
    readAt: null,
    createdAt: '2026-12-20T12:00:00.000Z'
  },
  {
    id: 'notif-2',
    userId: 'user-1',
    actorId: 'user-2',
    actor: null,
    eventType: 'card_assigned',
    entityType: 'card',
    entityId: 'card-2',
    title: 'Tarjeta asignada',
    body: null,
    linkPath: '/boards/board-1',
    isRead: true,
    readAt: '2026-12-20T11:00:00.000Z',
    createdAt: '2026-12-20T10:00:00.000Z'
  }
]

const buildBoardFullMock = (): BoardFullResponse => ({
  board: {
    id: 'board-1',
    workspaceId: 'ws-1',
    collectionId: null,
    title: 'Tablero Producto',
    description: 'Planificación trimestral',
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
          title: 'Revisar entrega',
          description: 'Descripción de tarjeta',
          position: 1000,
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
        }
      ]
    }
  ],
  labels: [],
  customFields: []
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
      username: 'mateo-gil',
      fullName: 'Mateo Gil',
      avatarUrl: null,
      role: 'member',
      joinedAt: '2026-12-11T00:00:00.000Z'
    }
  ],
  admins: [
    {
      userId: 'user-1',
      username: 'sofia-herrera',
      fullName: 'Sofía Herrera',
      avatarUrl: null,
      role: 'admin',
      joinedAt: '2026-12-10T00:00:00.000Z'
    }
  ],
  labels: full.labels
})

const buildCardDetailMock = (): CardDetailResponse => ({
  id: 'card-1',
  boardId: 'board-1',
  listId: 'list-1',
  title: 'Revisar entrega',
  description: 'Descripción de tarjeta',
  position: 1000,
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
  members: [],
  stickers: [],
  customFieldValues: [],
  labels: [],
  checklists: [],
  attachments: [],
  comments: [],
  votesCount: 0,
  hasVoted: false,
  customFieldsReadOnly: true,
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

const seedAuthenticatedStore = () => {
  const store = createAppStore()
  store.dispatch({
    type: loginUser.fulfilled.type,
    payload: sampleUser
  })
  return store
}

describe('Scope 13: Tiempo real, notificaciones y actividad en tablero', () => {
  beforeEach(() => {
    disconnectBoardSocket()
    socketHandlers.clear()
    socketEmitMock.mockReset()
    socketDisconnectMock.mockReset()
    socketRemoveAllListenersMock.mockClear()
    vi.restoreAllMocks()
    window.localStorage.clear()
  })

  it('gestiona notificaciones en TopBar, filtro no leídas, marcar leída/todas y notificación de escritorio en vivo', async () => {
    const user = userEvent.setup()

    const notificationConstructorSpy = vi.fn()
    Object.defineProperty(window, 'Notification', {
      configurable: true,
      writable: true,
      value: Object.assign(notificationConstructorSpy, {
        permission: 'granted',
        requestPermission: vi.fn().mockResolvedValue('granted')
      })
    })

    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/workspaces') {
        return { data: { ok: true, data: { workspaces: sampleWorkspaces } } }
      }
      if (url === '/catalog/meta') {
        return { data: { ok: true, data: sampleCatalogMeta } }
      }
      if (url === '/notifications') {
        return {
          data: {
            ok: true,
            data: {
              notifications: sampleNotifications,
              unreadCount: 1,
              limit: 30,
              offset: 0
            }
          }
        }
      }
      return { data: { ok: true, data: {} } }
    })

    const patchSpy = vi.spyOn(api, 'patch').mockResolvedValueOnce({
      data: { ok: true, data: { notificationId: 'notif-1', isRead: true } }
    })
    const postSpy = vi.spyOn(api, 'post').mockResolvedValueOnce({
      data: { ok: true, data: { updatedCount: 1 } }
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

    const notifButton = await screen.findByRole('button', { name: 'Ver notificaciones' })
    expect(within(notifButton).getByText('1')).toBeInTheDocument()

    const livePayload: NotificationRealtimePayload = {
      id: 'notif-live',
      eventType: 'card_comment',
      entityType: 'card',
      entityId: 'card-1',
      title: 'Nuevo comentario en vivo',
      body: 'Actualización importante',
      linkPath: '/boards/board-1',
      desktopEnabled: true,
      createdAt: '2026-12-21T10:00:00.000Z'
    }

    act(() => {
      emitServerSocketEvent('notification:new', livePayload)
    })

    expect(within(notifButton).getByText('2')).toBeInTheDocument()
    expect(notificationConstructorSpy).toHaveBeenCalledWith('Nuevo comentario en vivo', {
      body: 'Actualización importante'
    })

    await user.click(notifButton)

    expect(screen.getByText('Nuevo comentario en vivo')).toBeInTheDocument()
    expect(screen.getByText('Tarjeta asignada')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Solo no leídas' }))
    expect(screen.queryByText('Tarjeta asignada')).not.toBeInTheDocument()
    expect(screen.getByText('Mateo te mencionó')).toBeInTheDocument()

    const markSingleButtons = screen.getAllByRole('button', {
      name: 'Marcar notificación como leída'
    })
    await user.click(markSingleButtons[1])

    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledWith('/notifications/notif-1/read')
    })

    await user.click(screen.getByRole('button', { name: 'Marcar todo como leído' }))
    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/notifications/read-all')
    })
  })

  it('muestra presencia en vivo, refresca en segundo plano ante board:changed ajeno, emite edición simultánea y filtra/deshace actividad con highlight', async () => {
    const user = userEvent.setup()
    const fullMock = buildBoardFullMock()
    const detailMock = buildBoardDetailMock(fullMock)
    const cardDetailMock = buildCardDetailMock()

    const activityItems: BoardActivityItem[] = [
      {
        id: 'act-1',
        workspaceId: 'ws-1',
        boardId: 'board-1',
        cardId: 'card-1',
        actionType: 'card.moved',
        summary: 'Mateo movió Revisar entrega',
        metadata: null,
        undoneAt: null,
        createdAt: '2026-12-20T12:00:00.000Z',
        actor: {
          id: 'user-2',
          username: 'mateo-gil',
          fullName: 'Mateo Gil',
          avatarUrl: null
        }
      }
    ]

    let boardFullFetchCount = 0
    const getSpy = vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/workspaces') {
        return { data: { ok: true, data: { workspaces: sampleWorkspaces } } }
      }
      if (url === '/catalog/meta') {
        return { data: { ok: true, data: sampleCatalogMeta } }
      }
      if (url === '/notifications') {
        return {
          data: { ok: true, data: { notifications: [], unreadCount: 0, limit: 30, offset: 0 } }
        }
      }
      if (url === '/boards/board-1/full') {
        boardFullFetchCount += 1
        return { data: { ok: true, data: fullMock } }
      }
      if (url === '/boards/board-1') {
        return { data: { ok: true, data: { board: detailMock } } }
      }
      if (url === '/boards/board-1/stickers') {
        return { data: { ok: true, data: { stickers: [] } } }
      }
      if (url === '/boards/board-1/activity') {
        return {
          data: {
            ok: true,
            data: {
              items: activityItems,
              pagination: { total: 1, limit: 40, offset: 0 }
            }
          }
        }
      }
      if (url === '/cards/card-1') {
        return { data: { ok: true, data: { card: cardDetailMock } } }
      }
      if (url === '/boards/board-1/views') {
        return { data: { ok: true, data: { cards: [], lists: [], labels: [], members: [] } } }
      }
      return { data: { ok: true, data: {} } }
    })

    const postSpy = vi.spyOn(api, 'post').mockResolvedValueOnce({
      data: {
        ok: true,
        data: {
          activityId: 'act-1',
          undoneAt: '2026-12-21T12:05:00.000Z',
          message: 'Deshecho'
        }
      }
    })

    const store = seedAuthenticatedStore()

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/boards/board-1?activity=act-1']}>
          <Routes>
            <Route
              path="/boards/:boardId"
              element={
                <AppShell>
                  <BoardsShow />
                </AppShell>
              }
            />
            <Route
              path="/boards/:boardId/cards/:cardId"
              element={
                <AppShell>
                  <BoardsShow />
                </AppShell>
              }
            />
          </Routes>
        </MemoryRouter>
      </Provider>
    )

    await screen.findByRole('button', { name: 'Tablero Producto' })

    await waitFor(() => {
      expect(socketEmitMock).toHaveBeenCalledWith(
        'board:join',
        { boardId: 'board-1' },
        expect.any(Function)
      )
    })

    const highlightedCard = await screen.findByText('Mateo movió Revisar entrega')
    expect(highlightedCard.closest('.tk-board-drawer__item-card')).toHaveClass(
      'tk-board-drawer__item-card--highlighted'
    )

    await user.selectOptions(screen.getByLabelText('Filtrar actividad por persona'), 'user-2')
    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith(
        '/boards/board-1/activity',
        expect.objectContaining({
          params: expect.objectContaining({ actorId: 'user-2' })
        })
      )
    })

    await user.click(screen.getByRole('button', { name: 'Deshacer' }))
    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/activity/act-1/undo')
    })

    const presencePayload: BoardPresencePayload = {
      boardId: 'board-1',
      users: [
        { userId: 'user-1', username: 'sofia-herrera', fullName: 'Sofía Herrera', avatarUrl: null },
        { userId: 'user-2', username: 'mateo-gil', fullName: 'Mateo Gil', avatarUrl: null },
        { userId: 'user-2', username: 'mateo-gil', fullName: 'Mateo Gil', avatarUrl: null }
      ]
    }
    act(() => {
      emitServerSocketEvent('board:presence', presencePayload)
    })

    expect(screen.getByText('2 en línea')).toBeInTheDocument()

    const initialFetches = boardFullFetchCount
    const selfChange: BoardChangedEventPayload = {
      boardId: 'board-1',
      entity: 'card',
      action: 'updated',
      entityId: 'card-1',
      actorId: 'user-1',
      timestamp: '2026-12-21T12:00:00.000Z'
    }
    act(() => {
      emitServerSocketEvent('board:changed', selfChange)
    })
    await new Promise(resolve => setTimeout(resolve, 260))
    expect(boardFullFetchCount).toBe(initialFetches)

    const peerChange: BoardChangedEventPayload = {
      boardId: 'board-1',
      entity: 'card',
      action: 'updated',
      entityId: 'card-1',
      actorId: 'user-2',
      timestamp: '2026-12-21T12:01:00.000Z'
    }
    act(() => {
      emitServerSocketEvent('board:changed', peerChange)
    })
    await waitFor(() => {
      expect(boardFullFetchCount).toBeGreaterThan(initialFetches)
    })

    await user.click(screen.getByText('Revisar entrega'))
    await screen.findByText('Descripción de tarjeta')

    await waitFor(() => {
      expect(socketEmitMock).toHaveBeenCalledWith(
        'card:editing:start',
        { boardId: 'board-1', cardId: 'card-1' },
        expect.any(Function)
      )
    })

    const editingPeers: CardEditingPeersPayload = {
      boardId: 'board-1',
      cardId: 'card-1',
      hasConcurrentEditors: true,
      editors: [{ userId: 'user-2', username: 'mateo-gil', fullName: 'Mateo Gil', avatarUrl: null }]
    }
    act(() => {
      emitServerSocketEvent('card:editing:peers', editingPeers)
    })

    expect(screen.getByText('Editando ahora también: Mateo Gil.')).toBeInTheDocument()
  })
})
