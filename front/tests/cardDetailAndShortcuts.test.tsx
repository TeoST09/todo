import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AxiosError, AxiosHeaders } from 'axios'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loginUser } from '@/store/slices/authSlice'
import { setReduceMotion } from '@/store/slices/uiSlice'
import { fetchWorkspaces } from '@/store/slices/workspaceSlice'
import { createAppStore } from '@/store/store'
import type { UserProfile } from '@/types/auth'
import type {
  CardDetailResponse,
  CreateChecklistItemBody,
  CreateCommentBody,
  StoredCardDraftsMap
} from '@/types/cardDetail'
import type { BoardFullResponse } from '@/types/kanban'
import type { PlanTier } from '@/types/ui'
import type { BoardDetailResponse, WorkspaceListItem } from '@/types/workspace'
import { api } from '@/utils/api'
import { parseMarkdownBlocks, sanitizeSafeHref } from '@/utils/markdownRenderer'
import { readCardDescriptionDraft, readUiStorage, writeCardDescriptionDraft } from '@/utils/storage'
import { BoardsShow } from '@/views/Boards/Show'

const sampleUser: UserProfile = {
  id: 'user-1',
  email: 'sofia@todokanban.test',
  username: 'sofia',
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

const buildBoardFullMock = (planTier: PlanTier = 'standard'): BoardFullResponse => ({
  board: {
    id: 'board-1',
    workspaceId: 'ws-1',
    collectionId: null,
    title: 'Tablero Producto',
    description: 'Planificación del equipo',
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
          title: 'Diseñar flujo de tarjetas',
          description: 'Descripción inicial',
          position: 1000,
          cardType: 'standard',
          linkUrl: null,
          isSeparator: false,
          isDone: false,
          doneAt: null,
          startDate: null,
          dueDate: '2026-12-20T17:00:00.000Z',
          dueReminderMinutes: 60,
          coverType: 'color',
          coverValue: 'indigo',
          coverSize: 'header',
          locationName: 'Bogotá, Colombia',
          locationLat: 4.711,
          locationLng: -74.0721,
          isArchived: false,
          archivedAt: null,
          version: 1,
          createdBy: 'user-1',
          createdAt: '2026-12-10T00:00:00.000Z',
          updatedAt: '2026-12-10T00:00:00.000Z',
          labelIds: ['label-1'],
          members: [
            {
              userId: 'user-1',
              username: 'sofia',
              fullName: 'Sofía Herrera',
              avatarUrl: null
            }
          ],
          stickers: [],
          customFieldValues: [
            {
              cardId: 'card-1',
              fieldId: 'cf-1',
              fieldType: 'text',
              valueText: 'Alta',
              valueNumber: null,
              valueDate: null,
              valueBoolean: null,
              updatedAt: '2026-12-10T00:00:00.000Z'
            }
          ],
          counters: {
            commentsCount: 1,
            attachmentsCount: 0,
            votesCount: 2,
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
          id: 'card-link',
          boardId: 'board-1',
          listId: 'list-1',
          title: 'Referencia de diseño',
          description: null,
          position: 2000,
          cardType: 'link',
          linkUrl: 'https://ejemplo.com/guia',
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
          isMirror: true,
          mirrorId: 'mirror-1',
          sourceBoardId: 'board-0',
          sourceListId: 'list-0',
          sourceCardArchived: false
        },
        {
          id: 'card-template',
          boardId: 'board-1',
          listId: 'list-1',
          title: 'Plantilla de entrega',
          description: null,
          position: 3000,
          cardType: 'template',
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
      title: 'Completadas',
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
      name: 'Prioritario',
      colorKey: 'rose',
      createdAt: '2026-12-10T00:00:00.000Z'
    },
    {
      id: 'label-2',
      boardId: 'board-1',
      name: 'Diseño',
      colorKey: 'indigo',
      createdAt: '2026-12-10T00:00:00.000Z'
    }
  ],
  customFields: [
    {
      id: 'cf-1',
      boardId: 'board-1',
      name: 'Impacto',
      fieldType: 'text',
      options: [],
      showOnFront: true,
      position: 1000,
      createdAt: '2026-12-10T00:00:00.000Z'
    }
  ]
})

const buildBoardDetailMock = (): BoardDetailResponse => {
  const full = buildBoardFullMock()
  return {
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
        username: 'sofia',
        fullName: 'Sofía Herrera',
        avatarUrl: null,
        role: 'admin',
        joinedAt: '2026-12-10T00:00:00.000Z'
      },
      {
        userId: 'user-2',
        username: 'mateo',
        fullName: 'Mateo Díaz',
        avatarUrl: null,
        role: 'member',
        joinedAt: '2026-12-10T00:00:00.000Z'
      }
    ],
    admins: [
      {
        userId: 'user-1',
        username: 'sofia',
        fullName: 'Sofía Herrera',
        avatarUrl: null,
        role: 'admin',
        joinedAt: '2026-12-10T00:00:00.000Z'
      }
    ],
    labels: full.labels
  }
}

const buildCardDetailMock = (overrides?: Partial<CardDetailResponse>): CardDetailResponse => ({
  ...buildBoardFullMock().lists[0].cards[0],
  members: [
    {
      userId: 'user-1',
      username: 'sofia',
      fullName: 'Sofía Herrera',
      avatarUrl: null
    }
  ],
  labels: [buildBoardFullMock().labels[0]],
  checklists: [
    {
      id: 'cl-1',
      cardId: 'card-1',
      title: 'Checklist de lanzamiento',
      position: 1000,
      createdAt: '2026-12-10T00:00:00.000Z',
      items: [
        {
          id: 'item-1',
          checklistId: 'cl-1',
          title: 'Validar accesibilidad',
          isCompleted: false,
          position: 1000,
          assigneeId: 'user-2',
          assigneeUsername: 'mateo',
          assigneeFullName: 'Mateo Díaz',
          assigneeAvatarUrl: null,
          dueDate: '2026-12-18T17:00:00.000Z',
          createdAt: '2026-12-10T00:00:00.000Z',
          updatedAt: '2026-12-10T00:00:00.000Z'
        }
      ]
    }
  ],
  attachments: [],
  comments: [
    {
      id: 'comment-1',
      cardId: 'card-1',
      userId: 'user-1',
      username: 'sofia',
      fullName: 'Sofía Herrera',
      avatarUrl: null,
      body: 'Revisemos el avance con @mateo',
      editedAt: null,
      createdAt: '2026-12-10T10:00:00.000Z',
      reactions: []
    }
  ],
  votesCount: 2,
  hasVoted: false,
  customFieldValues: buildBoardFullMock().lists[0].cards[0].customFieldValues,
  customFieldsReadOnly: false,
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
  },
  ...overrides
})

const renderBoardAtRoute = (initialEntry: string, reduceMotion = false) => {
  const store = createAppStore()
  store.dispatch(
    loginUser.fulfilled(sampleUser, 'req-auth', { identifier: 'sofia', password: 'Password1!' })
  )
  store.dispatch(setReduceMotion(reduceMotion))

  const utils = render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/boards/:boardId" element={<BoardsShow />} />
          <Route path="/boards/:boardId/cards/:cardId" element={<BoardsShow />} />
        </Routes>
      </MemoryRouter>
    </Provider>
  )

  return { store, ...utils }
}

describe('Scope 08: Tarjetas, reverso por URL, Markdown seguro, atajos y undo/redo', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
  })

  it('escapa HTML malicioso y bloquea URLs javascript en el parser Markdown seguro', () => {
    expect(sanitizeSafeHref('javascript:alert(1)')).toBeNull()
    expect(sanitizeSafeHref('https://ejemplo.com/doc')).toBe('https://ejemplo.com/doc')

    const blocks = parseMarkdownBlocks(
      '## Título seguro\n\n<script>alert(1)</script> y [clic](javascript:alert(1)) y **negrita**'
    )
    expect(blocks[0].type).toBe('heading')
    expect(blocks[1].type).toBe('paragraph')
    if (blocks[1].type === 'paragraph') {
      expect(blocks[1].children.some(node => node.type === 'link')).toBe(false)
      expect(
        blocks[1].children.some(node => node.type === 'bold' && node.value === 'negrita')
      ).toBe(true)
    }
  })

  it('abre el reverso automáticamente por URL propia, muestra Link/Mirror/Template y editor seguro contra XSS', async () => {
    const user = userEvent.setup()
    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/boards/board-1/full') {
        return { data: { ok: true, data: buildBoardFullMock() } }
      }
      if (url === '/boards/board-1') {
        return { data: { ok: true, data: { board: buildBoardDetailMock() } } }
      }
      if (url === '/cards/card-1') {
        return { data: { ok: true, data: { card: buildCardDetailMock() } } }
      }
      return {
        data: { ok: true, data: { items: [], pagination: { limit: 40, offset: 0, total: 0 } } }
      }
    })

    const patchSpy = vi.spyOn(api, 'patch').mockResolvedValue({
      data: {
        ok: true,
        data: {
          card: {
            ...buildBoardFullMock().lists[0].cards[0],
            description: '<script>alert("xss")</script> **Texto seguro**',
            version: 2
          }
        }
      }
    })

    const { container } = renderBoardAtRoute('/boards/board-1/cards/card-1')

    const dialog = await screen.findByRole('dialog', { name: 'Diseñar flujo de tarjetas' })
    expect(within(dialog).getByText('En la lista Pendientes')).toBeInTheDocument()

    // Verifica frente enriquecido de Link, Mirror y Template en el tablero de fondo
    const externalLink = screen.getByRole('link', { name: /ejemplo\.com/i })
    expect(externalLink).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getByText('Espejo')).toBeInTheDocument()
    expect(screen.getByText('Plantilla')).toBeInTheDocument()

    // Abre editor de descripción y guía de formato
    const editBtn = within(dialog).getByRole('button', { name: 'Editar' })
    await user.click(editBtn)
    await user.click(within(dialog).getByRole('button', { name: 'Guía de formato' }))
    expect(within(dialog).getByText('Texto en negrita')).toBeInTheDocument()

    const textarea = within(dialog).getByRole('textbox', { name: 'Descripción' })
    await user.clear(textarea)
    await user.type(textarea, '<script>alert("xss")</script> **Texto seguro**')

    expect(readCardDescriptionDraft('user-1', 'card-1')).toContain('<script>alert("xss")</script>')
    expect(container.querySelector('script')).toBeNull()

    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(patchSpy).toHaveBeenCalled())
    expect(readCardDescriptionDraft('user-1', 'card-1')).toBeNull()
    expect(container.querySelector('script')).toBeNull()
  })

  it('soporta checklists avanzadas con asignado/fecha y comentarios con menciones @ y reacciones', async () => {
    const user = userEvent.setup()
    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/boards/board-1/full') {
        return { data: { ok: true, data: buildBoardFullMock() } }
      }
      if (url === '/boards/board-1') {
        return { data: { ok: true, data: { board: buildBoardDetailMock() } } }
      }
      if (url === '/cards/card-1') {
        return { data: { ok: true, data: { card: buildCardDetailMock() } } }
      }
      return {
        data: { ok: true, data: { items: [], pagination: { limit: 40, offset: 0, total: 0 } } }
      }
    })

    const postSpy = vi.spyOn(api, 'post').mockImplementation(async (url, body) => {
      if (url === '/checklists/cl-1/items') {
        const payload = body as CreateChecklistItemBody
        return {
          data: {
            ok: true,
            data: {
              item: {
                id: 'item-2',
                checklistId: 'cl-1',
                title: payload.title,
                isCompleted: false,
                position: 2000,
                assigneeId: payload.assigneeId ?? null,
                assigneeUsername: 'mateo',
                assigneeFullName: 'Mateo Díaz',
                assigneeAvatarUrl: null,
                dueDate: payload.dueDate ?? null,
                createdAt: '2026-12-10T00:00:00.000Z',
                updatedAt: '2026-12-10T00:00:00.000Z'
              }
            }
          }
        }
      }
      if (url === '/cards/card-1/comments') {
        const payload = body as CreateCommentBody
        return {
          data: {
            ok: true,
            data: {
              comment: {
                id: 'comment-2',
                cardId: 'card-1',
                userId: 'user-1',
                username: 'sofia',
                fullName: 'Sofía Herrera',
                avatarUrl: null,
                body: payload.body,
                editedAt: null,
                createdAt: '2026-12-10T12:00:00.000Z',
                reactions: []
              },
              mentions: [{ userId: 'user-2', username: 'mateo', fullName: 'Mateo Díaz' }]
            }
          }
        }
      }
      if (url === '/comments/comment-2/reactions') {
        return { data: { ok: true, data: { commentId: 'comment-2', emoji: '👍', added: true } } }
      }
      return { data: { ok: true, data: {} } }
    })

    renderBoardAtRoute('/boards/board-1/cards/card-1')
    const dialog = await screen.findByRole('dialog', { name: 'Diseñar flujo de tarjetas' })

    // Añadir ítem de checklist con persona asignada y fecha
    const itemInput = within(dialog).getByPlaceholderText('Añade un elemento')
    await user.type(itemInput, 'Revisar métricas')
    await user.selectOptions(
      within(dialog).getByLabelText('Persona asignada para el nuevo elemento'),
      'user-2'
    )
    await user.type(
      within(dialog).getByLabelText('Fecha límite para el nuevo elemento'),
      '2026-12-22'
    )
    await user.click(within(dialog).getByRole('button', { name: 'Añadir' }))

    await waitFor(() => expect(within(dialog).getByText('Revisar métricas')).toBeInTheDocument())

    // Abrir panel de comentarios y actividad, autocompletar mención @mateo y reaccionar
    await user.click(within(dialog).getByRole('button', { name: /Comentarios y actividad/i }))
    const commentBox = within(dialog).getByLabelText('Escribe un comentario')
    await user.type(commentBox, 'Buen trabajo @mat')

    const mentionListbox = await within(dialog).findByRole('listbox', {
      name: 'Sugerencias de menciones'
    })
    const mentionOption = within(mentionListbox).getByRole('option', { name: /Mateo Díaz/i })
    await user.click(mentionOption)
    expect(commentBox).toHaveValue('Buen trabajo @mateo ')

    await user.click(within(dialog).getByRole('button', { name: 'Comentar' }))
    await waitFor(() => expect(within(dialog).getByText('Buen trabajo @mateo')).toBeInTheDocument())

    const addReactionBtns = within(dialog).getAllByRole('button', { name: 'Añadir reacción' })
    await user.click(addReactionBtns[0])
    await user.click(within(dialog).getByRole('button', { name: 'Me gusta' }))

    await waitFor(() =>
      expect(postSpy).toHaveBeenCalledWith('/comments/comment-2/reactions', { emoji: '👍' })
    )
  })

  it('dispara confeti al marcar como completada y lo desactiva cuando reduceMotion es true', async () => {
    const user = userEvent.setup()
    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/boards/board-1/full') {
        return { data: { ok: true, data: buildBoardFullMock() } }
      }
      if (url === '/boards/board-1') {
        return { data: { ok: true, data: { board: buildBoardDetailMock() } } }
      }
      if (url === '/cards/card-1') {
        return { data: { ok: true, data: { card: buildCardDetailMock() } } }
      }
      return { data: { ok: true, data: {} } }
    })

    vi.spyOn(api, 'patch').mockResolvedValue({
      data: {
        ok: true,
        data: {
          card: {
            ...buildBoardFullMock().lists[0].cards[0],
            isDone: true,
            doneAt: '2026-12-10T12:00:00.000Z',
            version: 2
          }
        }
      }
    })

    const firstRender = renderBoardAtRoute('/boards/board-1/cards/card-1', false)
    const dialog1 = await screen.findByRole('dialog', { name: 'Diseñar flujo de tarjetas' })
    await user.click(
      within(dialog1).getByRole('button', { name: 'Marcar tarjeta como completada' })
    )
    await waitFor(() =>
      expect(within(dialog1).getByTestId('card-confetti-burst')).toBeInTheDocument()
    )
    firstRender.unmount()

    renderBoardAtRoute('/boards/board-1/cards/card-1', true)
    const dialog2 = await screen.findByRole('dialog', { name: 'Diseñar flujo de tarjetas' })
    await user.click(
      within(dialog2).getByRole('button', { name: 'Marcar tarjeta como completada' })
    )
    await waitFor(() =>
      expect(
        within(dialog2).getByRole('button', { name: 'Desmarcar tarjeta como completada' })
      ).toBeInTheDocument()
    )
    expect(within(dialog2).queryByTestId('card-confetti-burst')).not.toBeInTheDocument()
  })

  it('muestra aviso no destructivo ante conflicto de versión 409 y permite recargar del servidor', async () => {
    const user = userEvent.setup()
    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/boards/board-1/full') {
        return { data: { ok: true, data: buildBoardFullMock() } }
      }
      if (url === '/boards/board-1') {
        return { data: { ok: true, data: { board: buildBoardDetailMock() } } }
      }
      if (url === '/cards/card-1') {
        return { data: { ok: true, data: { card: buildCardDetailMock() } } }
      }
      return { data: { ok: true, data: {} } }
    })

    const latestServerCard = buildCardDetailMock({
      title: 'Título actualizado por otro miembro',
      version: 3
    })
    const conflictError = new AxiosError('Conflict', 'ERR_BAD_REQUEST', undefined, undefined, {
      status: 409,
      statusText: 'Conflict',
      headers: new AxiosHeaders(),
      config: { headers: new AxiosHeaders() },
      data: {
        ok: false,
        error: {
          code: 'CARD_VERSION_CONFLICT',
          message: 'La tarjeta fue modificada recientemente por otra persona.',
          latestCard: latestServerCard
        }
      }
    })
    vi.spyOn(api, 'patch').mockRejectedValueOnce(conflictError)

    renderBoardAtRoute('/boards/board-1/cards/card-1')
    const dialog = await screen.findByRole('dialog', { name: 'Diseñar flujo de tarjetas' })

    await user.click(within(dialog).getByRole('button', { name: 'Editar' }))
    const textarea = within(dialog).getByRole('textbox', { name: 'Descripción' })
    await user.type(textarea, ' borrador local')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    const alert = await within(dialog).findByRole('alert')
    expect(alert).toHaveTextContent('modificada recientemente')

    await user.click(within(dialog).getByRole('button', { name: 'Cargar última versión' }))
    await waitFor(() =>
      expect(within(dialog).getByText('Título actualizado por otro miembro')).toBeInTheDocument()
    )
    // El borrador local sigue resguardado
    expect(readCardDescriptionDraft('user-1', 'card-1')).toContain('borrador local')
  })

  it('ejecuta atajos E, C, S, N, Z, Shift+Z y repetir última acción sobre tarjetas', async () => {
    const user = userEvent.setup()
    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/boards/board-1/full') {
        return { data: { ok: true, data: buildBoardFullMock() } }
      }
      if (url === '/boards/board-1') {
        return { data: { ok: true, data: { board: buildBoardDetailMock() } } }
      }
      return { data: { ok: true, data: {} } }
    })

    const postSpy = vi.spyOn(api, 'post').mockImplementation(async url => {
      if (url === '/cards/card-1/watch') {
        return { data: { ok: true, data: { cardId: 'card-1', isWatched: true } } }
      }
      if (url === '/cards/card-1/archive') {
        return {
          data: {
            ok: true,
            data: {
              card: { ...buildBoardFullMock().lists[0].cards[0], isArchived: true },
              activityId: 'act-archive-1'
            }
          }
        }
      }
      if (url === '/activity/act-archive-1/undo') {
        return {
          data: {
            ok: true,
            data: {
              activityId: 'act-archive-1',
              undoneAt: '2026-12-10T12:10:00.000Z',
              undoType: 'archive_card',
              entityId: 'card-1'
            }
          }
        }
      }
      if (url === '/cards/card-1/labels/label-2' || url === '/cards/card-template/labels/label-2') {
        return {
          data: { ok: true, data: { cardId: 'card-1', labelId: 'label-2', assigned: true } }
        }
      }
      return { data: { ok: true, data: {} } }
    })

    renderBoardAtRoute('/boards/board-1')
    const card1Title = await screen.findByText('Diseñar flujo de tarjetas')
    const card1Article = card1Title.closest('article') as HTMLElement

    // Atajo N abre formulario de nueva tarjeta en la primera lista
    await user.keyboard('n')
    expect(
      screen.getByPlaceholderText('Escribe un título o pega un enlace para esta tarjeta')
    ).toBeInTheDocument()
    await user.keyboard('{Escape}')

    // Enfocar tarjeta 1 y abrir edición rápida con E
    await user.hover(card1Article)
    await user.keyboard('e')
    const quickDialog = await screen.findByRole('dialog', { name: 'Edición rápida' })

    // Etiquetar tarjeta 1 con "Diseño" para registrar acción repetible
    await user.click(within(quickDialog).getByRole('button', { name: 'Etiquetas' }))
    await user.click(within(quickDialog).getByRole('button', { name: 'Diseño' }))
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/cards/card-1/labels/label-2'))
    await user.click(within(quickDialog).getByRole('button', { name: 'Cerrar' }))

    // Repetir última acción sobre otra tarjeta con R
    const templateCardArticle = screen
      .getByText('Plantilla de entrega')
      .closest('article') as HTMLElement
    await user.hover(templateCardArticle)
    await user.keyboard('r')
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/cards/card-template/labels/label-2'))

    // Volver a tarjeta 1: S para seguir, C para archivar, Z para deshacer, Shift+Z para rehacer
    await user.hover(card1Article)
    await user.keyboard('s')
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/cards/card-1/watch'))

    await user.keyboard('c')
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/cards/card-1/archive'))

    await user.keyboard('z')
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/activity/act-archive-1/undo'))

    await user.keyboard('{Shift>}Z{/Shift}')
    await waitFor(() => {
      const archiveCalls = postSpy.mock.calls.filter(call => call[0] === '/cards/card-1/archive')
      expect(archiveCalls.length).toBeGreaterThanOrEqual(2)
    })
  })

  it('bloquea linkUrl javascript:alert(1) en Link cards tanto en KanbanCardPreview como en CardDetailModal', async () => {
    const boardMock = buildBoardFullMock()
    boardMock.lists[0].cards[1] = {
      ...boardMock.lists[0].cards[1],
      title: 'Enlace malicioso',
      cardType: 'link',
      linkUrl: 'javascript:alert(1)'
    }

    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/boards/board-1/full') {
        return { data: { ok: true, data: boardMock } }
      }
      if (url === '/boards/board-1') {
        return { data: { ok: true, data: { board: buildBoardDetailMock() } } }
      }
      if (url === '/cards/card-link') {
        return {
          data: {
            ok: true,
            data: {
              card: buildCardDetailMock({
                id: 'card-link',
                title: 'Enlace malicioso',
                cardType: 'link',
                linkUrl: 'javascript:alert(1)'
              })
            }
          }
        }
      }
      return { data: { ok: true, data: {} } }
    })

    const { container } = renderBoardAtRoute('/boards/board-1/cards/card-link')
    const dialog = await screen.findByRole('dialog', { name: 'Enlace malicioso' })
    expect(dialog).toBeInTheDocument()

    const allAnchors = Array.from(container.querySelectorAll('a'))
    expect(allAnchors.some(anchor => anchor.getAttribute('href')?.startsWith('javascript:'))).toBe(
      false
    )
    expect(within(dialog).queryByRole('link')).toBeNull()
  })

  it('aplica tope LRU de 25 borradores, límite de 50.000 caracteres y limpieza al coincidir con la descripción', () => {
    for (let index = 1; index <= 27; index += 1) {
      writeCardDescriptionDraft('user-1', `card-${index}`, `Borrador ${index}`)
    }
    expect(readCardDescriptionDraft('user-1', 'card-1')).toBeNull()
    expect(readCardDescriptionDraft('user-1', 'card-2')).toBeNull()
    expect(readCardDescriptionDraft('user-1', 'card-27')).toBe('Borrador 27')

    const longText = 'x'.repeat(50050)
    writeCardDescriptionDraft('user-1', 'card-long', longText)
    expect(readCardDescriptionDraft('user-1', 'card-long')?.length).toBe(50000)

    writeCardDescriptionDraft('user-1', 'card-long', 'Igual', 'Igual')
    expect(readCardDescriptionDraft('user-1', 'card-long')).toBeNull()

    const stored = readUiStorage<StoredCardDraftsMap | null>('drafts', null)
    expect(Object.keys(stored?.byCard ?? {}).length).toBeLessThanOrEqual(25)
  })

  it('permite elegir otro tablero destino al mover tarjeta en CardActionsModal y carga sus listas', async () => {
    const user = userEvent.setup()
    const workspacesMock: WorkspaceListItem[] = [
      {
        id: 'ws-1',
        name: 'Equipo Producto',
        slug: 'equipo-producto',
        description: null,
        visibility: 'private',
        whoCanCreateBoards: 'any_member',
        planTier: 'standard',
        previousPlanTier: null,
        ownerId: 'user-1',
        userRole: 'admin',
        membersCount: 2,
        openBoardsCount: 2,
        createdAt: '2026-12-10T00:00:00.000Z',
        updatedAt: '2026-12-10T00:00:00.000Z',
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
          },
          {
            id: 'board-2',
            workspaceId: 'ws-1',
            collectionId: null,
            title: 'Tablero Roadmap',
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
        collections: []
      }
    ]

    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/boards/board-1/full') {
        return { data: { ok: true, data: buildBoardFullMock() } }
      }
      if (url === '/boards/board-2/full') {
        const otherBoard = buildBoardFullMock()
        otherBoard.board.id = 'board-2'
        otherBoard.board.title = 'Tablero Roadmap'
        otherBoard.lists = [
          {
            ...otherBoard.lists[0],
            id: 'list-remote-1',
            boardId: 'board-2',
            title: 'Backlog Q2',
            cards: []
          }
        ]
        return { data: { ok: true, data: otherBoard } }
      }
      if (url === '/boards/board-1') {
        return { data: { ok: true, data: { board: buildBoardDetailMock() } } }
      }
      if (url === '/cards/card-1') {
        return { data: { ok: true, data: { card: buildCardDetailMock() } } }
      }
      return { data: { ok: true, data: {} } }
    })

    const postSpy = vi.spyOn(api, 'post').mockResolvedValue({
      data: {
        ok: true,
        data: {
          card: {
            ...buildBoardFullMock().lists[0].cards[0],
            boardId: 'board-2',
            listId: 'list-remote-1',
            position: 1000
          },
          activityId: 'act-move-cross'
        }
      }
    })

    const { store } = renderBoardAtRoute('/boards/board-1/cards/card-1')
    act(() => {
      store.dispatch(fetchWorkspaces.fulfilled(workspacesMock, 'req-ws', undefined))
    })

    const dialog = await screen.findByRole('dialog', { name: 'Diseñar flujo de tarjetas' })
    await user.click(within(dialog).getByRole('button', { name: 'Acciones de la tarjeta' }))
    await user.click(screen.getByRole('menuitem', { name: 'Mover tarjeta' }))

    const moveDialog = await screen.findByRole('dialog', { name: 'Mover tarjeta' })
    const boardSelect = within(moveDialog).getByLabelText('Tablero de destino')
    await user.selectOptions(boardSelect, 'board-2')

    const listSelect = within(moveDialog).getByLabelText('Lista de destino')
    await waitFor(() => expect(within(listSelect).getByText('Backlog Q2')).toBeInTheDocument())
    await user.click(within(moveDialog).getByRole('button', { name: 'Mover aquí' }))

    await waitFor(() =>
      expect(postSpy).toHaveBeenCalledWith('/cards/card-1/move', {
        targetBoardId: 'board-2',
        targetListId: 'list-remote-1',
        position: 1000
      })
    )
  })
})
