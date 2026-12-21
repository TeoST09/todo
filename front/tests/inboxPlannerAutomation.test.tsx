import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CardDetailModal } from '@/components/Cards/CardDetailModal'
import { loginUser } from '@/store/slices/authSlice'
import { fetchWorkspaces } from '@/store/slices/workspaceSlice'
import { createAppStore } from '@/store/store'
import type { UserProfile } from '@/types/auth'
import type { CardDetailResponse } from '@/types/cardDetail'
import type {
  AutomationRuleItem,
  BoardAutomationsResponse,
  BoardExportRequestConfig,
  BoardJsonExportPayload,
  CreateInboxItemInput,
  ImportBoardResult,
  InboxItemSummary,
  PlannerFocusBlockItem,
  PlannerOverviewResponse
} from '@/types/inboxPlannerAutomation'
import type { BoardFullResponse } from '@/types/kanban'
import type { PlanTier } from '@/types/ui'
import type { BoardDetailResponse, WorkspaceListItem } from '@/types/workspace'
import { api } from '@/utils/api'
import { BoardsIndex } from '@/views/Boards/Index'
import { BoardsShow } from '@/views/Boards/Show'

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

const buildSampleWorkspaces = (planTier: PlanTier = 'standard'): WorkspaceListItem[] => [
  {
    id: 'ws-1',
    name: 'Equipo Producto',
    slug: 'equipo-producto',
    description: 'Espacio principal',
    visibility: 'private',
    whoCanCreateBoards: 'any_member',
    planTier,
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
        description: 'Planificación trimestral',
        visibility: 'workspace',
        backgroundType: 'gradient',
        backgroundValue: 'grad-ocean',
        isClosed: false,
        isTemplate: false,
        isStarred: false,
        updatedAt: '2026-12-20T00:00:00.000Z'
      }
    ],
    createdAt: '2026-12-10T00:00:00.000Z',
    updatedAt: '2026-12-10T00:00:00.000Z'
  }
]

const buildBoardFullMock = (planTier: PlanTier = 'standard'): BoardFullResponse => ({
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
    planTier,
    previousPlanTier: null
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
      title: 'Pendientes',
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
          title: 'Revisar arquitectura',
          description: null,
          position: 1000,
          cardType: 'standard',
          linkUrl: null,
          isSeparator: false,
          coverType: 'none',
          coverValue: null,
          coverSize: 'header',
          startDate: null,
          dueDate: '2026-12-25T12:00:00.000Z',
          dueReminderMinutes: null,
          isDone: false,
          doneAt: null,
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
    },
    {
      id: 'list-2',
      boardId: 'board-1',
      title: 'Hecho',
      position: 2000,
      colorKey: null,
      wipLimit: null,
      isArchived: false,
      archivedAt: null,
      createdAt: '2026-12-10T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z',
      isWatching: false,
      cards: []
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

const sampleInboxItems: InboxItemSummary[] = [
  {
    id: 'inbox-1',
    userId: 'user-1',
    title: 'Preparar notas de lanzamiento',
    description: 'Revisar cambios con el equipo',
    dueDate: '2026-12-26T12:00:00.000Z',
    isDone: false,
    position: 1000,
    createdAt: '2026-12-10T00:00:00.000Z',
    updatedAt: '2026-12-10T00:00:00.000Z'
  }
]

const todayIso = new Date().toISOString().slice(0, 10)

const buildPlannerOverview = (isReadOnly: boolean): PlannerOverviewResponse => ({
  isReadOnly,
  range: {
    from: `${todayIso}T00:00:00.000Z`,
    to: `${todayIso}T23:59:59.000Z`
  },
  focusBlocks: [
    {
      id: 'block-1',
      userId: 'user-1',
      title: 'Bloque de diseño',
      startAt: `${todayIso}T09:00:00.000Z`,
      endAt: `${todayIso}T10:00:00.000Z`,
      notes: 'Sin interrupciones',
      links: [
        {
          id: 'link-1',
          blockId: 'block-1',
          kind: 'card',
          cardId: 'card-1',
          inboxItemId: null,
          title: 'Revisar arquitectura',
          boardId: 'board-1',
          boardTitle: 'Tablero Producto',
          dueDate: '2026-12-25T12:00:00.000Z',
          isDone: false,
          createdAt: '2026-12-10T00:00:00.000Z'
        }
      ],
      createdAt: '2026-12-10T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z'
    }
  ],
  dueCards: [
    {
      id: 'card-1',
      boardId: 'board-1',
      boardTitle: 'Tablero Producto',
      workspaceId: 'ws-1',
      listId: 'list-1',
      listTitle: 'Pendientes',
      title: 'Revisar arquitectura',
      dueDate: '2026-12-25T12:00:00.000Z',
      isDone: false,
      assignedToMe: true
    }
  ]
})

const sampleAutomationsResponse: BoardAutomationsResponse = {
  rules: [
    {
      id: 'rule-board-1',
      boardId: 'board-1',
      name: 'Mover a Hecho rápido',
      triggerType: 'board_button',
      triggerConfig: { buttonLabel: 'Cerrar pendientes', buttonColor: 'emerald' },
      conditions: [],
      actions: [{ type: 'mark_done', value: true }],
      isActive: true,
      isPausedByQuota: false,
      createdBy: 'user-1',
      createdAt: '2026-12-10T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z'
    },
    {
      id: 'rule-card-1',
      boardId: 'board-1',
      name: 'Aprobar tarjeta',
      triggerType: 'card_button',
      triggerConfig: { buttonLabel: 'Aprobar tarjeta', buttonColor: 'indigo' },
      conditions: [],
      actions: [{ type: 'move_card_to_list', listId: 'list-2' }],
      isActive: true,
      isPausedByQuota: false,
      createdBy: 'user-1',
      createdAt: '2026-12-10T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z'
    },
    {
      id: 'rule-paused-1',
      boardId: 'board-1',
      name: 'Orden diario pausado',
      triggerType: 'schedule_daily_sort',
      triggerConfig: { listId: 'list-1', sortBy: 'due_date', direction: 'asc' },
      conditions: [],
      actions: [{ type: 'sort_list', listId: 'list-1', sortBy: 'due_date', direction: 'asc' }],
      isActive: true,
      isPausedByQuota: true,
      createdBy: 'user-1',
      createdAt: '2026-12-10T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z'
    }
  ],
  quota: {
    automationRunsThisMonth: 250,
    monthlyLimit: 1000,
    remaining: 750,
    isUnlimited: false,
    planTier: 'standard'
  },
  recentRuns: [
    {
      id: 'run-1',
      ruleId: 'rule-board-1',
      workspaceId: 'ws-1',
      boardId: 'board-1',
      cardId: null,
      status: 'success',
      details: null,
      executedAt: '2026-12-21T10:00:00.000Z'
    }
  ]
}

const createAuthenticatedStore = (planTier: PlanTier = 'standard') => {
  const store = createAppStore()
  store.dispatch(
    loginUser.fulfilled(sampleUser, 'req-auth', {
      identifier: sampleUser.email,
      password: 'Password123!'
    })
  )
  store.dispatch(fetchWorkspaces.fulfilled(buildSampleWorkspaces(planTier), 'req-ws', undefined))
  return store
}

describe('Scope 12: Inbox, Planner, Automatizaciones UI, Exportar e Importar', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
  })

  it('permite crear, completar, mover al tablero y eliminar elementos del Inbox', async () => {
    const user = userEvent.setup()
    const full = buildBoardFullMock('standard')
    const detail = buildBoardDetailMock(full)
    let inboxState = [...sampleInboxItems]

    const getSpy = vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url === '/boards/board-1/full') {
        return { data: { ok: true, data: full } }
      }
      if (url === '/boards/board-1') {
        return { data: { ok: true, data: { board: detail } } }
      }
      if (url === '/inbox') {
        return { data: { ok: true, data: { items: inboxState } } }
      }
      if (url === '/planner') {
        return { data: { ok: true, data: buildPlannerOverview(false) } }
      }
      if (url === '/boards/board-1/automations') {
        return { data: { ok: true, data: sampleAutomationsResponse } }
      }
      return { data: { ok: true, data: {} } }
    })

    const postSpy = vi
      .spyOn(api, 'post')
      .mockImplementation(async (url: string, body?: unknown) => {
        if (url === '/inbox') {
          const input = body as CreateInboxItemInput
          const created: InboxItemSummary = {
            id: 'inbox-2',
            userId: 'user-1',
            title: input.title,
            description: null,
            dueDate: null,
            isDone: false,
            position: 2000,
            createdAt: '2026-12-21T00:00:00.000Z',
            updatedAt: '2026-12-21T00:00:00.000Z'
          }
          inboxState = [created, ...inboxState]
          return { data: { ok: true, data: created } }
        }
        if (url === '/inbox/inbox-1/move-to-board') {
          const createdCard = {
            ...full.lists[0].cards[0],
            id: 'card-from-inbox',
            title: 'Preparar notas de lanzamiento'
          }
          full.lists[0].cards = [...full.lists[0].cards, createdCard]
          return {
            data: {
              ok: true,
              data: {
                card: createdCard,
                movedFromInboxItemId: 'inbox-1'
              }
            }
          }
        }
        return { data: { ok: true, data: {} } }
      })

    const patchSpy = vi.spyOn(api, 'patch').mockResolvedValueOnce({
      data: {
        ok: true,
        data: { ...sampleInboxItems[0], isDone: true }
      }
    })

    const deleteSpy = vi.spyOn(api, 'delete').mockResolvedValueOnce({
      data: {
        ok: true,
        data: { deleted: true, itemId: 'inbox-2' }
      }
    })

    const store = createAuthenticatedStore('standard')
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/boards/board-1']}>
          <Routes>
            <Route path="/boards/:boardId" element={<BoardsShow />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    )

    await waitFor(() => {
      expect(screen.getByText('Pendientes')).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: 'Bandeja de entrada' }))

    const inboxPane = screen.getByRole('region', { name: 'Bandeja de entrada' })
    await waitFor(() => {
      expect(within(inboxPane).getByText('Preparar notas de lanzamiento')).toBeInTheDocument()
    })

    const input = within(inboxPane).getByPlaceholderText('Escribe una nota rápida')
    await user.type(input, 'Llamar a cliente')
    await user.click(within(inboxPane).getByRole('button', { name: 'Guardar' }))

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/inbox', {
        title: 'Llamar a cliente'
      })
      expect(within(inboxPane).getByText('Llamar a cliente')).toBeInTheDocument()
    })

    await user.click(
      within(inboxPane).getByRole('button', {
        name: 'Marcar Preparar notas de lanzamiento como completado'
      })
    )
    expect(patchSpy).toHaveBeenCalledWith('/inbox/inbox-1', { isDone: true })

    await user.click(
      within(inboxPane).getByRole('button', {
        name: 'Pasar Preparar notas de lanzamiento al tablero'
      })
    )
    await user.click(within(inboxPane).getByRole('button', { name: 'Convertir en tarjeta' }))

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/inbox/inbox-1/move-to-board', {
        targetListId: 'list-1'
      })
      expect(getSpy).toHaveBeenCalledWith('/boards/board-1/full', expect.anything())
    })

    await user.click(within(inboxPane).getAllByRole('button', { name: 'Eliminar' })[0])
    expect(deleteSpy).toHaveBeenCalledWith('/inbox/inbox-2')
  })

  it('muestra Planner en modo solo lectura en Free y permite crear/vincular bloques en Standard sin alterar dueDate', async () => {
    const user = userEvent.setup()
    const freeFull = buildBoardFullMock('free')
    const freeDetail = buildBoardDetailMock(freeFull)

    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url === '/boards/board-1/full') {
        return { data: { ok: true, data: freeFull } }
      }
      if (url === '/boards/board-1') {
        return { data: { ok: true, data: { board: freeDetail } } }
      }
      if (url === '/planner') {
        return { data: { ok: true, data: buildPlannerOverview(true) } }
      }
      if (url === '/boards/board-1/automations') {
        return { data: { ok: true, data: sampleAutomationsResponse } }
      }
      return { data: { ok: true, data: {} } }
    })

    const freeStore = createAuthenticatedStore('free')
    const { unmount } = render(
      <Provider store={freeStore}>
        <MemoryRouter initialEntries={['/boards/board-1']}>
          <Routes>
            <Route path="/boards/:boardId" element={<BoardsShow />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    )

    await waitFor(() => {
      expect(screen.getByText('Pendientes')).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: 'Planificador' }))

    const freePlanner = screen.getByRole('region', { name: 'Planificador' })
    await waitFor(() => {
      expect(
        within(freePlanner).getByText(
          'El planificador está en modo de solo lectura en el plan Free. Mejora a Standard para crear bloques de enfoque.'
        )
      ).toBeInTheDocument()
    })
    expect(
      within(freePlanner).queryByRole('button', { name: 'Nuevo bloque' })
    ).not.toBeInTheDocument()
    expect(within(freePlanner).getByText('Standard')).toBeInTheDocument()
    unmount()
    window.localStorage.clear()

    const stdFull = buildBoardFullMock('standard')
    const stdDetail = buildBoardDetailMock(stdFull)

    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url === '/boards/board-1/full') {
        return { data: { ok: true, data: stdFull } }
      }
      if (url === '/boards/board-1') {
        return { data: { ok: true, data: { board: stdDetail } } }
      }
      if (url === '/planner') {
        return { data: { ok: true, data: buildPlannerOverview(false) } }
      }
      if (url === '/inbox') {
        return { data: { ok: true, data: { items: sampleInboxItems } } }
      }
      if (url === '/boards/board-1/automations') {
        return { data: { ok: true, data: sampleAutomationsResponse } }
      }
      return { data: { ok: true, data: {} } }
    })

    const createdBlock: PlannerFocusBlockItem = {
      id: 'block-2',
      userId: 'user-1',
      title: 'Enfoque de tarde',
      startAt: `${todayIso}T14:00:00.000Z`,
      endAt: `${todayIso}T15:00:00.000Z`,
      notes: null,
      links: [],
      createdAt: '2026-12-21T00:00:00.000Z',
      updatedAt: '2026-12-21T00:00:00.000Z'
    }

    const postSpy = vi.spyOn(api, 'post').mockImplementation(async (url: string) => {
      if (url === '/planner/blocks') {
        return { data: { ok: true, data: createdBlock } }
      }
      if (url === '/planner/blocks/block-2/links') {
        return {
          data: {
            ok: true,
            data: {
              ...createdBlock,
              links: [
                {
                  id: 'link-2',
                  blockId: 'block-2',
                  kind: 'card',
                  cardId: 'card-1',
                  inboxItemId: null,
                  title: 'Revisar arquitectura',
                  boardId: 'board-1',
                  boardTitle: 'Tablero Producto',
                  dueDate: '2026-12-25T12:00:00.000Z',
                  isDone: false,
                  createdAt: '2026-12-21T00:00:00.000Z'
                }
              ]
            }
          }
        }
      }
      return { data: { ok: true, data: {} } }
    })

    const patchSpy = vi.spyOn(api, 'patch').mockResolvedValue({
      data: {
        ok: true,
        data: { ...stdFull.lists[0].cards[0], isDone: true }
      }
    })

    const stdStore = createAuthenticatedStore('standard')
    render(
      <Provider store={stdStore}>
        <MemoryRouter initialEntries={['/boards/board-1']}>
          <Routes>
            <Route path="/boards/:boardId" element={<BoardsShow />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    )

    await waitFor(() => {
      expect(screen.getByText('Pendientes')).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: 'Planificador' }))

    const stdPlanner = screen.getByRole('region', { name: 'Planificador' })
    await waitFor(() => {
      expect(within(stdPlanner).getByText('Bloque de diseño')).toBeInTheDocument()
    })

    await user.click(within(stdPlanner).getByRole('tab', { name: 'Semana' }))
    expect(
      within(stdPlanner).getByRole('tablist', { name: 'Días de la semana' })
    ).toBeInTheDocument()

    await user.click(within(stdPlanner).getByRole('button', { name: 'Programar a las 14:00' }))
    await user.type(
      within(stdPlanner).getByLabelText('Título del bloque de enfoque'),
      'Enfoque de tarde'
    )
    await user.click(within(stdPlanner).getByRole('button', { name: 'Crear bloque de enfoque' }))

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(
        '/planner/blocks',
        expect.objectContaining({
          title: 'Enfoque de tarde',
          startAt: `${todayIso}T14:00:00.000Z`,
          endAt: `${todayIso}T15:00:00.000Z`
        })
      )
      expect(within(stdPlanner).getByText('Enfoque de tarde')).toBeInTheDocument()
    })

    // Verificar que crear el bloque NO altera dueDate de tarjetas
    expect(patchSpy).not.toHaveBeenCalledWith(
      '/cards/card-1',
      expect.objectContaining({ dueDate: expect.anything() })
    )

    const linkButtons = within(stdPlanner).getAllByRole('button', {
      name: 'Vincular tarjeta o elemento al bloque'
    })
    await user.click(linkButtons[1])
    await user.selectOptions(
      within(stdPlanner).getByLabelText('Elemento para vincular'),
      'card:card-1'
    )
    await user.click(within(stdPlanner).getByRole('button', { name: 'Vincular' }))

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/planner/blocks/block-2/links', { cardId: 'card-1' })
    })
  })

  it('gestiona constructor de automatizaciones, cuota, botones rápidos y exportación JSON/CSV', async () => {
    const user = userEvent.setup()
    const full = buildBoardFullMock('standard')
    const detail = buildBoardDetailMock(full)

    const getSpy = vi
      .spyOn(api, 'get')
      .mockImplementation(async (url: string, config?: unknown) => {
        const formatParam = (config as BoardExportRequestConfig | undefined)?.params?.format
        if (url === '/boards/board-1/full') {
          return { data: { ok: true, data: full } }
        }
        if (url === '/boards/board-1') {
          return { data: { ok: true, data: { board: detail } } }
        }
        if (url === '/boards/board-1/automations') {
          return { data: { ok: true, data: sampleAutomationsResponse } }
        }
        if (url === '/boards/board-1/export' && formatParam === 'json') {
          const exportedPayload: BoardJsonExportPayload = {
            schemaVersion: '1.0',
            exportedAt: '2026-12-21T12:00:00.000Z',
            board: {
              title: 'Tablero Producto',
              description: null,
              visibility: 'workspace',
              backgroundType: 'gradient',
              backgroundValue: 'grad-ocean'
            },
            labels: [],
            customFieldDefinitions: [],
            lists: []
          }
          return { data: { ok: true, data: exportedPayload } }
        }
        if (url === '/boards/board-1/export' && formatParam === 'csv') {
          return { data: 'list,card\nPendientes,Revisar arquitectura\n' }
        }
        return { data: { ok: true, data: {} } }
      })

    const createdRule: AutomationRuleItem = {
      id: 'rule-new-1',
      boardId: 'board-1',
      name: 'Etiquetar al añadir',
      triggerType: 'card_added_to_list',
      triggerConfig: { listId: 'list-1' },
      conditions: [{ type: 'hasDueDate', value: true }],
      actions: [{ type: 'add_label', labelId: 'label-1' }],
      isActive: true,
      isPausedByQuota: false,
      createdBy: 'user-1',
      createdAt: '2026-12-21T00:00:00.000Z',
      updatedAt: '2026-12-21T00:00:00.000Z'
    }

    const postSpy = vi.spyOn(api, 'post').mockImplementation(async (url: string) => {
      if (url === '/boards/board-1/automations') {
        return { data: { ok: true, data: createdRule } }
      }
      if (url.endsWith('/run')) {
        return {
          data: {
            ok: true,
            data: {
              ruleId: 'rule-board-1',
              runId: 'run-new',
              status: 'success',
              executedActions: ['mark_done']
            }
          }
        }
      }
      if (url === '/boards/board-1/automations/run-scheduled') {
        return {
          data: {
            ok: true,
            data: {
              boardId: 'board-1',
              executedCount: 1,
              skippedCount: 0,
              pausedByQuota: false,
              results: []
            }
          }
        }
      }
      return { data: { ok: true, data: {} } }
    })

    const originalCreateObjectUrl = URL.createObjectURL
    const originalRevokeObjectUrl = URL.revokeObjectURL
    const createObjectUrlMock = vi.fn(() => 'blob:mock-url')
    const revokeObjectUrlMock = vi.fn()
    URL.createObjectURL = createObjectUrlMock
    URL.revokeObjectURL = revokeObjectUrlMock
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)

    const store = createAuthenticatedStore('standard')
    const { rendered } = {
      rendered: render(
        <Provider store={store}>
          <MemoryRouter initialEntries={['/boards/board-1']}>
            <Routes>
              <Route path="/boards/:boardId" element={<BoardsShow />} />
            </Routes>
          </MemoryRouter>
        </Provider>
      )
    }

    await waitFor(() => {
      expect(screen.getByText('Pendientes')).toBeInTheDocument()
    })

    // Botón rápido board_button en la barra del tablero
    const boardQuickBtn = await screen.findByRole('button', { name: 'Cerrar pendientes' })
    await user.click(boardQuickBtn)
    expect(postSpy).toHaveBeenCalledWith('/automations/rule-board-1/run', {})

    // Abrir panel de automatizaciones
    await user.click(screen.getByRole('button', { name: 'Automatización' }))

    await waitFor(() => {
      expect(screen.getByText(/250\s*\/\s*1\.?000/)).toBeInTheDocument()
      expect(
        screen.getByText(
          'Algunas reglas están pausadas porque alcanzaste la cuota mensual de tu plan.'
        )
      ).toBeInTheDocument()
      expect(screen.getByText('Ejecuciones recientes')).toBeInTheDocument()
    })

    // Verificar barra de cuota sin estilos inline
    const progressBar = screen.getByRole('progressbar', { name: 'Uso mensual de automatizaciones' })
    expect(progressBar.querySelector('.tk-quota-bar__fill--25')).toBeInTheDocument()
    expect(rendered.container.querySelector('.tk-board-shell [style]:not([id^="Dnd"])')).toBeNull()

    // Crear nueva regla con constructor visual
    await user.click(screen.getByRole('button', { name: 'Nueva regla' }))
    await user.type(screen.getByLabelText(/Nombre de la regla/), 'Etiquetar al añadir')
    await user.click(screen.getByRole('button', { name: 'Añadir condición' }))
    await user.selectOptions(screen.getByLabelText('Tipo de condición'), 'hasDueDate')
    await user.selectOptions(screen.getByLabelText('Tipo de acción'), 'add_label')
    await user.click(screen.getByRole('button', { name: 'Crear regla' }))

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(
        '/boards/board-1/automations',
        expect.objectContaining({
          name: 'Etiquetar al añadir',
          triggerType: 'card_added_to_list'
        })
      )
    })

    // Ir a Exportar e imprimir dentro del menú del tablero
    await user.click(screen.getByRole('button', { name: 'Volver' }))
    await user.click(screen.getByRole('button', { name: 'Imprimir, exportar y compartir' }))

    await user.click(screen.getByRole('button', { name: 'Exportar en formato de datos' }))
    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith('/boards/board-1/export', { params: { format: 'json' } })
      expect(createObjectUrlMock).toHaveBeenCalledTimes(1)
      expect(revokeObjectUrlMock).toHaveBeenCalledWith('blob:mock-url')
    })

    await user.click(screen.getByRole('button', { name: 'Exportar en tabla de texto' }))
    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith('/boards/board-1/export', {
        params: { format: 'csv' },
        responseType: 'text'
      })
      expect(revokeObjectUrlMock).toHaveBeenCalledTimes(2)
    })

    URL.createObjectURL = originalCreateObjectUrl
    URL.revokeObjectURL = originalRevokeObjectUrl
  })

  it('dispara botones rápidos card_button desde CardDetailModal sobre la tarjeta abierta', async () => {
    const user = userEvent.setup()
    const full = buildBoardFullMock('standard')
    const detail = buildBoardDetailMock(full)
    const cardDetail: CardDetailResponse = {
      ...full.lists[0].cards[0],
      members: [],
      labels: [],
      permissions: {
        effectiveRole: 'admin',
        readOnly: false,
        canWrite: true,
        canComment: true,
        canManageBoard: true
      },
      checklists: [],
      attachments: [],
      comments: [],
      votesCount: 0,
      hasVoted: false,
      customFieldValues: [],
      customFieldsReadOnly: false,
      stickers: [],
      mirrors: [],
      isWatched: false,
      isMuted: false
    }

    vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
      if (url === '/cards/card-1') {
        return { data: { ok: true, data: { card: cardDetail } } }
      }
      if (url === '/boards/board-1/automations') {
        return { data: { ok: true, data: sampleAutomationsResponse } }
      }
      if (url === '/boards/board-1/full') {
        return { data: { ok: true, data: full } }
      }
      return { data: { ok: true, data: {} } }
    })

    const postSpy = vi.spyOn(api, 'post').mockResolvedValueOnce({
      data: {
        ok: true,
        data: {
          ruleId: 'rule-card-1',
          runId: 'run-card-1',
          status: 'success',
          executedActions: ['move_card_to_list']
        }
      }
    })

    const store = createAuthenticatedStore('standard')
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/boards/board-1']}>
          <CardDetailModal
            open
            cardId="card-1"
            boardId="board-1"
            isPublicRoute={false}
            lists={full.lists}
            boardLabels={full.labels}
            boardMembers={detail.members}
            customFields={[]}
            stickers={[]}
            activityItems={[]}
            workspaces={buildSampleWorkspaces('standard')}
            workspaceId="ws-1"
            workspacePlanTier="standard"
            onClose={() => undefined}
            onOpenAutomation={() => undefined}
            onRequestUpgrade={() => undefined}
            onRecordUndo={() => undefined}
            onRecordRepeatable={() => undefined}
            onNavigateToCard={() => undefined}
          />
        </MemoryRouter>
      </Provider>
    )

    const cardBtn = await screen.findByRole('button', { name: 'Aprobar tarjeta' })
    await user.click(cardBtn)

    expect(postSpy).toHaveBeenCalledWith('/automations/rule-card-1/run', { cardId: 'card-1' })
  })

  it('importa tablero desde JSON en BoardsIndex y navega al tablero creado', async () => {
    const user = userEvent.setup()
    const importResult: ImportBoardResult = {
      board: {
        id: 'board-imported-1',
        workspaceId: 'ws-1',
        collectionId: null,
        title: 'Tablero Importado',
        description: null,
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
        createdAt: '2026-12-21T00:00:00.000Z',
        updatedAt: '2026-12-21T00:00:00.000Z'
      },
      listsCreated: 1,
      cardsCreated: 2,
      labelsCreated: 0,
      checklistsCreated: 0,
      checklistItemsCreated: 0
    }

    vi.spyOn(api, 'get').mockResolvedValue({
      data: { ok: true, data: { workspaces: buildSampleWorkspaces('standard') } }
    })

    const postSpy = vi.spyOn(api, 'post').mockResolvedValueOnce({
      data: { ok: true, data: importResult }
    })

    const store = createAuthenticatedStore('standard')
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/boards']}>
          <Routes>
            <Route path="/boards" element={<BoardsIndex />} />
            <Route path="/boards/:boardId" element={<div>Tablero destino</div>} />
          </Routes>
        </MemoryRouter>
      </Provider>
    )

    await user.click(screen.getByRole('button', { name: 'Importar tablero' }))

    const validJson = JSON.stringify({
      schemaVersion: '1.0',
      exportedAt: '2026-12-21T00:00:00.000Z',
      board: {
        title: 'Tablero Importado',
        description: null,
        visibility: 'workspace',
        publicShareToken: null,
        backgroundType: 'gradient',
        backgroundValue: 'grad-ocean'
      },
      labels: [],
      customFieldDefinitions: [],
      lists: []
    })

    const contentBox = screen.getByLabelText('Contenido a importar')
    await user.click(contentBox)
    await user.paste(validJson)

    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Importar tablero' }))

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(
        '/workspaces/ws-1/boards/import',
        expect.objectContaining({
          format: 'json'
        })
      )
      expect(screen.getByText('Tablero destino')).toBeInTheDocument()
    })
  })
})
