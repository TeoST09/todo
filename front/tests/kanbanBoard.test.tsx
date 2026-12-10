import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loginUser } from '@/store/slices/authSlice'
import {
  fetchKanbanBoard,
  fetchKanbanBoardActivity,
  moveKanbanCard
} from '@/store/slices/kanbanSlice'
import { createAppStore } from '@/store/store'
import type { UserProfile } from '@/types/auth'
import type { BoardFullResponse } from '@/types/kanban'
import type { PlanTier } from '@/types/ui'
import type { BoardDetailResponse } from '@/types/workspace'
import { api } from '@/utils/api'
import { resolveCardDropTarget } from '@/utils/kanbanOrdering'
import { readBoardListIdsPref } from '@/utils/storage'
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

const buildBoardFullMock = (planTier: PlanTier = 'free'): BoardFullResponse => ({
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
      title: 'En progreso',
      position: 1000,
      colorKey: null,
      wipLimit: 1,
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
          title: 'Zeta tarea inicial',
          description: null,
          position: 1000,
          cardType: 'standard',
          linkUrl: null,
          isSeparator: false,
          isDone: false,
          doneAt: null,
          startDate: null,
          dueDate: '2026-12-20T12:00:00.000Z',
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
          labelIds: ['label-1'],
          members: [],
          stickers: [],
          customFieldValues: [],
          counters: {
            commentsCount: 2,
            attachmentsCount: 1,
            votesCount: 3,
            checklistItemsTotal: 2,
            checklistItemsCompleted: 1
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
          title: 'Alfa especificación técnica',
          description: null,
          position: 2000,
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
    },
    {
      id: 'list-2',
      boardId: 'board-1',
      title: 'Completado',
      position: 2000,
      colorKey: 'green',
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
      name: 'Prioridad',
      colorKey: 'emerald',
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

const renderBoard = async (planTier: PlanTier = 'free', isPublic = false) => {
  const full = buildBoardFullMock(planTier)
  if (isPublic) {
    full.board.visibility = 'public'
    full.board.publicShareToken = 'tok-public-12345'
    full.readOnly = true
    full.canWrite = false
    full.canManageBoard = false
    full.effectiveRole = 'observer'
  }
  const detail = buildBoardDetailMock(full)

  const store = createAppStore()
  if (!isPublic) {
    store.dispatch(
      loginUser.fulfilled(sampleUser, 'req-auth', {
        identifier: sampleUser.email,
        password: 'Password123!'
      })
    )
  }

  vi.spyOn(api, 'get').mockImplementation(async (url: string) => {
    if (url.includes('/boards/public/')) {
      return { data: { ok: true, data: full } }
    }
    if (url === '/boards/board-1/full') {
      return { data: { ok: true, data: full } }
    }
    if (url === '/boards/board-1') {
      return { data: { ok: true, data: { board: detail } } }
    }
    if (url === '/boards/board-1/archived') {
      return {
        data: {
          ok: true,
          data: {
            lists: [
              {
                id: 'list-arch-1',
                title: 'Ideas descartadas',
                position: 3000,
                colorKey: null,
                wipLimit: null,
                archivedAt: '2026-12-10T00:00:00.000Z'
              }
            ],
            cards: []
          }
        }
      }
    }
    return { data: { ok: true, data: {} } }
  })

  const initialPath = isPublic ? '/boards/public/tok-public-12345' : '/boards/board-1'

  const rendered = render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/boards/:boardId" element={<BoardsShow />} />
          <Route path="/boards/public/:shareToken" element={<BoardsShow isPublicRoute />} />
        </Routes>
      </MemoryRouter>
    </Provider>
  )

  await waitFor(() => {
    expect(screen.getByText('En progreso')).toBeInTheDocument()
  })

  return { rendered, store, full, detail }
}

describe('Tablero Kanban interactivo (scope-07)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
  })

  it('renderiza listas, tarjetas, alerta de límite de trabajo en curso y permite editar título del tablero', async () => {
    const user = userEvent.setup()
    const { detail } = await renderBoard('free')

    expect(screen.getByText('Zeta tarea inicial')).toBeInTheDocument()
    expect(screen.getByText('Alfa especificación técnica')).toBeInTheDocument()
    expect(screen.getByText('Límite de trabajo en curso superado (2/1)')).toBeInTheDocument()

    const patchSpy = vi.spyOn(api, 'patch').mockResolvedValueOnce({
      data: {
        ok: true,
        data: {
          board: {
            ...detail,
            title: 'Tablero Lanzamiento'
          }
        }
      }
    })

    const titleBtn = screen.getByRole('button', { name: 'Renombrar tablero' })
    await user.click(titleBtn)
    const input = screen.getByRole('textbox', { name: 'Renombrar tablero' })
    await user.clear(input)
    await user.type(input, 'Tablero Lanzamiento{Enter}')

    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledWith('/boards/board-1', { title: 'Tablero Lanzamiento' })
      expect(screen.getByText('Tablero Lanzamiento')).toBeInTheDocument()
    })
  })

  it('abre y cierra el menú lateral del tablero con el atajo L', async () => {
    const user = userEvent.setup()
    await renderBoard('free')

    expect(
      screen.queryByRole('complementary', { name: 'Menú del tablero' })
    ).not.toBeInTheDocument()

    await user.keyboard('l')
    expect(screen.getByRole('complementary', { name: 'Menú del tablero' })).toBeInTheDocument()

    await user.keyboard('l')
    expect(
      screen.queryByRole('complementary', { name: 'Menú del tablero' })
    ).not.toBeInTheDocument()
  })

  it('recuerda colapsado y fijado de listas en localStorage por usuario', async () => {
    const user = userEvent.setup()
    await renderBoard('free')

    const pinBtn = screen.getByRole('button', { name: 'Fijar lista En progreso' })
    await user.click(pinBtn)
    expect(readBoardListIdsPref('pinnedLists', 'user-1', 'board-1')).toEqual(['list-1'])
    expect(screen.getByRole('region', { name: 'En progreso' })).toHaveClass('tk-list--pinned')

    const collapseBtn = screen.getByRole('button', { name: 'Colapsar lista En progreso' })
    await user.click(collapseBtn)
    expect(readBoardListIdsPref('collapsedLists', 'user-1', 'board-1')).toEqual(['list-1'])
    expect(screen.getByRole('region', { name: 'En progreso' })).toHaveClass('tk-list--collapsed')
  })

  it('aplica gating Premium en colores de lista y permite ordenar tarjetas desde Enumerar acciones', async () => {
    const user = userEvent.setup()
    await renderBoard('free')

    const actionsBtn = screen.getByRole('button', { name: 'Enumerar acciones de En progreso' })
    await user.click(actionsBtn)

    await user.click(screen.getByRole('menuitem', { name: /Cambiar color de lista/i }))
    await user.click(screen.getByRole('button', { name: 'Verde' }))

    expect(screen.getByText('Mejora tu plan para continuar')).toBeInTheDocument()
    const closeButtons = screen.getAllByRole('button', { name: 'Cerrar' })
    await user.click(closeButtons[0])

    const sortSpy = vi.spyOn(api, 'post').mockResolvedValueOnce({
      data: {
        ok: true,
        data: {
          listId: 'list-1',
          orderedCardIds: ['card-2', 'card-1']
        }
      }
    })

    await user.click(actionsBtn)
    await user.click(screen.getByRole('menuitem', { name: 'Ordenar por' }))
    await user.click(screen.getByRole('button', { name: 'Nombre (alfabético)' }))

    await waitFor(() => {
      expect(sortSpy).toHaveBeenCalledWith('/lists/list-1/sort', {
        sortBy: 'title',
        direction: 'asc',
        customFieldId: undefined
      })
    })

    const listRegion = screen.getByRole('region', { name: 'En progreso' })
    const cards = listRegion.querySelectorAll('.tk-card-preview')
    expect(cards[0]).toHaveTextContent('Alfa especificación técnica')
    expect(cards[1]).toHaveTextContent('Zeta tarea inicial')
  })

  it('permite archivar una lista y restaurarla desde Elementos archivados con Enviar al tablero', async () => {
    const user = userEvent.setup()
    await renderBoard('premium')

    vi.spyOn(api, 'post').mockImplementation(async (url: string) => {
      if (url === '/lists/list-2/archive') {
        return {
          data: {
            ok: true,
            data: {
              list: {
                id: 'list-2',
                boardId: 'board-1',
                title: 'Completado',
                position: 2000,
                colorKey: 'green',
                wipLimit: null,
                isArchived: true,
                archivedAt: '2026-12-10T01:00:00.000Z',
                createdAt: '2026-12-10T00:00:00.000Z',
                updatedAt: '2026-12-10T01:00:00.000Z'
              },
              activityId: 'act-arch-1'
            }
          }
        }
      }
      if (url === '/lists/list-arch-1/restore') {
        return {
          data: {
            ok: true,
            data: {
              list: {
                id: 'list-arch-1',
                boardId: 'board-1',
                title: 'Ideas descartadas',
                position: 3000,
                colorKey: null,
                wipLimit: null,
                isArchived: false,
                archivedAt: null,
                createdAt: '2026-12-10T00:00:00.000Z',
                updatedAt: '2026-12-10T01:05:00.000Z'
              }
            }
          }
        }
      }
      return { data: { ok: true, data: {} } }
    })

    await user.click(screen.getByRole('button', { name: 'Enumerar acciones de Completado' }))
    await user.click(screen.getByRole('menuitem', { name: 'Archivar esta lista' }))

    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Completado' })).not.toBeInTheDocument()
    })

    await user.keyboard('l')
    await user.click(screen.getByRole('button', { name: 'Elementos archivados' }))
    await user.click(screen.getByRole('tab', { name: /Listas/i }))

    await waitFor(() => {
      expect(screen.getByText('Ideas descartadas')).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: 'Enviar al tablero' }))

    await waitFor(() => {
      expect(screen.getByRole('region', { name: 'Ideas descartadas' })).toBeInTheDocument()
    })
  })

  it('activa paneles simultáneos Bandeja de entrada, Planificador y Tablero y redimensiona por teclado', async () => {
    const user = userEvent.setup()
    await renderBoard('free')

    await user.click(screen.getByRole('button', { name: 'Bandeja de entrada' }))
    await user.click(screen.getByRole('button', { name: 'Planificador' }))

    const inboxPane = screen.getByRole('region', { name: 'Bandeja de entrada' })
    const plannerPane = screen.getByRole('region', { name: 'Planificador' })
    expect(inboxPane).toBeInTheDocument()
    expect(plannerPane).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'En progreso' })).toBeInTheDocument()

    expect(inboxPane).toHaveClass('tk-pane-step--28')

    const separator = screen.getByRole('separator', {
      name: 'Redimensionar panel Bandeja de entrada'
    })
    separator.focus()
    await user.keyboard('{ArrowRight}')

    expect(inboxPane).toHaveClass('tk-pane-step--32')
  })

  it('renderiza el tablero público en modo de solo lectura sin acciones de escritura', async () => {
    const { rendered } = await renderBoard('free', true)

    expect(
      screen.getByText('Estás viendo este tablero público en modo de solo lectura.')
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Añadir otra lista' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Añade una tarjeta' })).not.toBeInTheDocument()
    expect(rendered.container.querySelector('.tk-board-shell [style]:not([id^="Dnd"])')).toBeNull()
  })

  it('detecta enlaces al crear tarjeta rápida y envía tipo link', async () => {
    const user = userEvent.setup()
    await renderBoard('free')

    const postSpy = vi.spyOn(api, 'post').mockResolvedValueOnce({
      data: {
        ok: true,
        data: {
          card: {
            id: 'card-link-1',
            boardId: 'board-1',
            listId: 'list-2',
            title: 'https://example.com/docs',
            description: null,
            position: 1000,
            cardType: 'link',
            linkUrl: 'https://example.com/docs',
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
            updatedAt: '2026-12-10T00:00:00.000Z'
          }
        }
      }
    })

    const completedList = screen.getByRole('region', { name: 'Completado' })
    await user.click(within(completedList).getByRole('button', { name: 'Añade una tarjeta' }))
    const textarea = within(completedList).getByPlaceholderText(
      'Escribe un título o pega un enlace para esta tarjeta'
    )
    await user.type(textarea, 'https://example.com/docs')
    expect(within(completedList).getByText('Se creará como tarjeta de enlace')).toBeInTheDocument()
    await user.click(within(completedList).getByRole('button', { name: 'Añadir tarjeta' }))

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/lists/list-2/cards', {
        title: 'https://example.com/docs',
        cardType: 'link',
        linkUrl: 'https://example.com/docs',
        position: undefined
      })
    })
  })

  it('calcula targetIndex y posición al arrastrar tarjetas hacia abajo y arriba dentro de la misma lista', () => {
    const full = buildBoardFullMock('free')
    const baseCards = full.lists[0].cards
    const thirdCard = {
      ...baseCards[1],
      id: 'card-3',
      title: 'Tercera tarea',
      position: 3000
    }
    const threeCards = [baseCards[0], baseCards[1], thirdCard]

    const moveDownMiddle = resolveCardDropTarget({
      cardId: 'card-1',
      sourceListId: 'list-1',
      targetListId: 'list-1',
      overType: 'card',
      overCardId: 'card-2',
      sourceCards: threeCards,
      targetCards: threeCards
    })
    expect(moveDownMiddle).toEqual({ targetIndex: 1, position: 2500 })

    const moveDownBottom = resolveCardDropTarget({
      cardId: 'card-1',
      sourceListId: 'list-1',
      targetListId: 'list-1',
      overType: 'card',
      overCardId: 'card-3',
      sourceCards: threeCards,
      targetCards: threeCards
    })
    expect(moveDownBottom).toEqual({ targetIndex: 2, position: 4000 })

    const moveUp = resolveCardDropTarget({
      cardId: 'card-3',
      sourceListId: 'list-1',
      targetListId: 'list-1',
      overType: 'card',
      overCardId: 'card-1',
      sourceCards: threeCards,
      targetCards: threeCards
    })
    expect(moveUp).toEqual({ targetIndex: 0, position: 500 })

    const dropOnSelf = resolveCardDropTarget({
      cardId: 'card-1',
      sourceListId: 'list-1',
      targetListId: 'list-1',
      overType: 'card',
      overCardId: 'card-1',
      sourceCards: threeCards,
      targetCards: threeCards
    })
    expect(dropOnSelf).toBeNull()
  })

  it('permite mover una lista a una nueva posición dentro del mismo tablero desde Enumerar acciones', async () => {
    const user = userEvent.setup()
    await renderBoard('free')

    const postSpy = vi.spyOn(api, 'post').mockResolvedValueOnce({
      data: {
        ok: true,
        data: {
          list: {
            id: 'list-1',
            boardId: 'board-1',
            title: 'En progreso',
            position: 3000,
            colorKey: null,
            wipLimit: 1,
            isArchived: false,
            archivedAt: null,
            createdAt: '2026-12-10T00:00:00.000Z',
            updatedAt: '2026-12-10T02:00:00.000Z'
          }
        }
      }
    })

    await user.click(screen.getByRole('button', { name: 'Enumerar acciones de En progreso' }))
    await user.click(screen.getByRole('menuitem', { name: 'Mover lista' }))

    const positionSelect = screen.getByLabelText('Posición')
    await user.selectOptions(positionSelect, '2')
    await user.click(screen.getByRole('button', { name: 'Mover lista' }))

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/lists/list-1/move', {
        targetBoardId: 'board-1',
        position: 3000
      })
    })

    const listRegions = screen.getAllByRole('region').filter(el => el.classList.contains('tk-list'))
    expect(listRegions[0]).toHaveAttribute('aria-label', 'Completado')
    expect(listRegions[1]).toHaveAttribute('aria-label', 'En progreso')
  })

  it('revierte quirúrgicamente un movimiento fallido sin afectar operaciones concurrentes ni atascar flags de carga', async () => {
    const { store } = await renderBoard('free')

    // Movimiento optimista simultáneo de dos tarjetas donde falla la primera y la segunda triunfa
    act(() => {
      store.dispatch(
        moveKanbanCard.pending('req-move-1', {
          cardId: 'card-1',
          sourceListId: 'list-1',
          targetListId: 'list-2',
          targetIndex: 0,
          position: 1000
        })
      )
      store.dispatch(
        moveKanbanCard.pending('req-move-2', {
          cardId: 'card-2',
          sourceListId: 'list-1',
          targetListId: 'list-2',
          targetIndex: 1,
          position: 2000
        })
      )

      store.dispatch(
        moveKanbanCard.rejected(
          new Error('Network error'),
          'req-move-1',
          {
            cardId: 'card-1',
            sourceListId: 'list-1',
            targetListId: 'list-2',
            targetIndex: 0,
            position: 1000
          },
          { code: 'SERVER_ERROR', message: 'Error' }
        )
      )
    })

    const stateAfterRollback = store.getState().kanban
    expect(stateAfterRollback.lists[0].cards.map(card => card.id)).toEqual(['card-1'])
    expect(stateAfterRollback.lists[1].cards.map(card => card.id)).toEqual(['card-2'])

    // Refresco en segundo plano no debe activar loading destructivo
    act(() => {
      store.dispatch(fetchKanbanBoard.pending('req-bg', { boardId: 'board-1', background: true }))
    })
    expect(store.getState().kanban.loading).toBe(false)

    // Aborto de la petición activa de actividad debe limpiar activityLoading
    act(() => {
      store.dispatch(fetchKanbanBoardActivity.pending('req-act-1', { boardId: 'board-1' }))
    })
    expect(store.getState().kanban.activityLoading).toBe(true)
    act(() => {
      store.dispatch({
        type: fetchKanbanBoardActivity.rejected.type,
        meta: {
          requestId: 'req-act-1',
          aborted: true,
          arg: { boardId: 'board-1' }
        }
      })
    })
    expect(store.getState().kanban.activityLoading).toBe(false)
  })
})
