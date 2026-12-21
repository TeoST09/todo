import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loginUser } from '@/store/slices/authSlice'
import { createAppStore } from '@/store/store'
import type { UserProfile, UserRole } from '@/types/auth'
import type { BoardActivityItem } from '@/types/kanban'
import type {
  AdminAuditLogsListResponse,
  AdminBoardsListResponse,
  AdminPlatformStatsResponse,
  AdminUsersListResponse,
  AdminWorkspacesListResponse,
  UpdateProfilePayload,
  UserDataExport,
  UserPlanSummaryResponse,
  UserProfileWithPreferences,
  UserSessionSummary
} from '@/types/realtimeAdminSettings'
import type { WorkspaceListItem } from '@/types/workspace'
import { api } from '@/utils/api'
import { AdminIndex } from '@/views/Admin/Index'
import { SettingsActivity } from '@/views/Settings/Activity'
import { SettingsIndex } from '@/views/Settings/Index'

const buildUser = (role: UserRole = 'user'): UserProfile => ({
  id: 'user-1',
  email: 'sofia@todokanban.test',
  username: 'sofia-herrera',
  fullName: 'Sofía Herrera',
  avatarUrl: null,
  bio: 'Líder de producto',
  timezone: 'UTC',
  language: 'es',
  role,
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
})

const buildProfileResponse = (role: UserRole = 'user'): UserProfileWithPreferences => ({
  ...buildUser(role),
  notificationPreferences: [
    {
      eventType: 'mention',
      inAppEnabled: true,
      desktopEnabled: false,
      emailFrequency: 'daily'
    }
  ]
})

const sampleSessions: UserSessionSummary[] = [
  {
    id: 'sess-current',
    deviceLabel: 'Chrome en Windows',
    userAgent: 'Mozilla/5.0 Chrome',
    ipAddress: '127.0.0.1',
    isCurrent: true,
    lastSeenAt: '2026-12-21T10:00:00.000Z',
    expiresAt: '2026-12-28T10:00:00.000Z',
    createdAt: '2026-12-20T10:00:00.000Z'
  },
  {
    id: 'sess-remote',
    deviceLabel: 'Safari en macOS',
    userAgent: 'Mozilla/5.0 Safari',
    ipAddress: '192.168.1.12',
    isCurrent: false,
    lastSeenAt: '2026-12-19T10:00:00.000Z',
    expiresAt: '2026-12-26T10:00:00.000Z',
    createdAt: '2026-12-18T10:00:00.000Z'
  }
]

const samplePlanSummary: UserPlanSummaryResponse = {
  workspaces: [
    {
      workspaceId: 'ws-1',
      workspaceName: 'Equipo Producto',
      workspaceSlug: 'equipo-producto',
      userRole: 'owner',
      planTier: 'premium',
      limits: {
        tier: 'premium',
        displayName: 'Premium',
        maxBoardsPerWorkspace: null,
        maxCollaboratorsPerWorkspace: 50,
        maxAttachmentSizeBytes: 104857600,
        maxAutomationRunsPerMonth: 5000,
        plannerMode: 'full',
        features: ['board_collections']
      },
      usage: {
        boardsUsed: 4,
        collaboratorsUsed: 7,
        storageBytesUsed: 2048000,
        automationRunsThisMonth: 120
      }
    }
  ]
}

const sampleExport: UserDataExport = {
  exportedAt: '2026-12-21T12:00:00.000Z',
  profile: buildUser('user'),
  ownedWorkspaces: [],
  workspaces: [],
  assignedCards: [],
  comments: [],
  activity: [],
  inboxItems: [],
  sessions: sampleSessions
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

const seedStore = (role: UserRole = 'user') => {
  const store = createAppStore()
  store.dispatch({
    type: loginUser.fulfilled.type,
    payload: buildUser(role)
  })
  return store
}

describe('Scope 13: Configuración completa, actividad global y panel de administrador', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
  })

  it('permite editar perfil, subir avatar < 5 MB, cambiar contraseña/email y sincronizar apariencia y atajos', async () => {
    const user = userEvent.setup()
    let profileMock = buildProfileResponse('user')

    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/me') {
        return { data: { ok: true, data: profileMock } }
      }
      return { data: { ok: true, data: {} } }
    })

    const patchSpy = vi.spyOn(api, 'patch').mockImplementation(async (_url, body) => {
      profileMock = { ...profileMock, ...(body as UpdateProfilePayload) }
      return {
        data: {
          ok: true,
          data: profileMock
        }
      }
    })

    const postSpy = vi.spyOn(api, 'post').mockResolvedValueOnce({
      data: { ok: true, data: { avatarUrl: 'https://cdn.example.com/avatar.png' } }
    })

    const putSpy = vi.spyOn(api, 'put').mockImplementation(async url => {
      if (url === '/me/password') {
        return { data: { ok: true, data: { message: 'Contraseña actualizada' } } }
      }
      if (url === '/me/email') {
        return {
          data: {
            ok: true,
            data: { ...buildUser('user'), email: 'nuevo@todokanban.test' }
          }
        }
      }
      return { data: { ok: true, data: {} } }
    })

    const store = seedStore('user')

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/settings/profile']}>
          <Routes>
            <Route path="/settings/profile" element={<SettingsIndex />} />
            <Route path="/settings" element={<SettingsIndex />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    )

    const fullNameInput = await screen.findByLabelText(/Nombre completo/i)
    await user.clear(fullNameInput)
    await user.type(fullNameInput, 'Sofía Herrera Actualizada')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledWith(
        '/me',
        expect.objectContaining({ fullName: 'Sofía Herrera Actualizada' })
      )
    })

    const fileInput = screen.getByLabelText('Seleccionar imagen de avatar')
    const oversizedFile = new File([new Uint8Array(5 * 1024 * 1024 + 10)], 'huge.png', {
      type: 'image/png'
    })
    await user.upload(fileInput, oversizedFile)
    expect(screen.getByText('La imagen debe pesar menos de 5 MB.')).toBeInTheDocument()
    expect(postSpy).not.toHaveBeenCalled()

    const validFile = new File(['avatar-bytes'], 'avatar.png', { type: 'image/png' })
    await user.upload(fileInput, validFile)
    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/me/avatar', expect.any(FormData), expect.any(Object))
    })

    await user.click(screen.getByRole('button', { name: 'Seguridad y contraseña' }))
    expect(screen.getByText('Requisitos de seguridad')).toBeInTheDocument()

    await user.type(
      screen.getByLabelText('Contraseña actual', { selector: '#settings-current-password' }),
      'ClaveActual1!'
    )
    await user.type(screen.getByLabelText('Nueva contraseña'), 'ClaveNueva2026!')
    await user.type(screen.getByLabelText('Confirmar nueva contraseña'), 'ClaveNueva2026!')
    await user.click(screen.getByRole('button', { name: 'Actualizar contraseña' }))

    await waitFor(() => {
      expect(putSpy).toHaveBeenCalledWith('/me/password', {
        currentPassword: 'ClaveActual1!',
        newPassword: 'ClaveNueva2026!'
      })
    })

    await user.type(screen.getByLabelText(/Nuevo correo electrónico/i), 'nuevo@todokanban.test')
    await user.type(
      screen.getByLabelText(/Contraseña actual/i, { selector: '#settings-email-password' }),
      'ClaveNueva2026!'
    )
    await user.click(screen.getByRole('button', { name: 'Cambiar correo' }))

    await waitFor(() => {
      expect(putSpy).toHaveBeenCalledWith('/me/email', {
        newEmail: 'nuevo@todokanban.test',
        currentPassword: 'ClaveNueva2026!'
      })
    })

    await user.click(screen.getByRole('button', { name: 'Apariencia y accesibilidad' }))
    await user.click(screen.getByRole('button', { name: 'Oscuro' }))
    await user.click(screen.getByRole('button', { name: 'Compacta' }))
    await user.click(screen.getByRole('button', { name: 'Grande' }))
    await user.click(screen.getByRole('checkbox', { name: /Reducir movimiento/i }))

    await waitFor(() => {
      expect(document.documentElement.dataset.theme).toBe('dark')
      expect(document.documentElement.dataset.density).toBe('compact')
      expect(document.documentElement.dataset.textSize).toBe('large')
      expect(document.documentElement.dataset.reduceMotion).toBe('true')
    })

    await user.click(screen.getByRole('button', { name: 'Atajos de teclado' }))
    expect(screen.getByText('Crear tarjeta rápida')).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: /Habilitar atajos de teclado/i }))
    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledWith('/me', { keyboardShortcutsEnabled: false })
    })
  })

  it('gestiona notificaciones, digest, sesiones activas, exportación JSON con revokeObjectURL, plan y eliminación DELETE', async () => {
    const user = userEvent.setup()
    const profileMock = buildProfileResponse('user')

    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {})
    const createObjectUrlSpy = vi.fn(() => 'blob:http://localhost/export-1')
    const revokeObjectUrlSpy = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: createObjectUrlSpy
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: revokeObjectUrlSpy
    })

    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/me') {
        return { data: { ok: true, data: profileMock } }
      }
      if (url === '/me/notifications/preferences') {
        return { data: { ok: true, data: profileMock.notificationPreferences } }
      }
      if (url === '/me/sessions') {
        return { data: { ok: true, data: sampleSessions } }
      }
      if (url === '/me/plan') {
        return { data: { ok: true, data: samplePlanSummary } }
      }
      if (url === '/me/export') {
        return { data: { ok: true, data: sampleExport } }
      }
      return { data: { ok: true, data: {} } }
    })

    const putSpy = vi.spyOn(api, 'put').mockResolvedValueOnce({
      data: { ok: true, data: profileMock.notificationPreferences }
    })
    const postSpy = vi.spyOn(api, 'post').mockResolvedValueOnce({
      data: { ok: true, data: { sent: true, notificationCount: 3, emailId: 'mail-1' } }
    })
    const deleteSpy = vi.spyOn(api, 'delete').mockImplementation(async url => {
      if (url === '/me/sessions/sess-remote') {
        return { data: { ok: true, data: { revoked: true } } }
      }
      if (url === '/me') {
        return { data: { ok: true, data: { deleted: true } } }
      }
      return { data: { ok: true, data: {} } }
    })

    window.localStorage.setItem('tk_ui_theme', '"light"')

    const store = seedStore('user')

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/settings?tab=notifications']}>
          <Routes>
            <Route path="/settings" element={<SettingsIndex />} />
            <Route path="/login" element={<div>Login Page</div>} />
          </Routes>
        </MemoryRouter>
      </Provider>
    )

    await screen.findByText('Preferencias de notificaciones')
    await user.click(screen.getByRole('button', { name: 'Guardar preferencias' }))
    await waitFor(() => {
      expect(putSpy).toHaveBeenCalledWith(
        '/me/notifications/preferences',
        expect.objectContaining({ preferences: expect.any(Array) })
      )
    })

    await user.click(screen.getByRole('button', { name: 'Enviar resumen ahora' }))
    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/notifications/digest/send')
    })

    await user.click(screen.getByRole('button', { name: 'Sesiones activas' }))
    expect(await screen.findByText('Chrome en Windows')).toBeInTheDocument()
    expect(screen.getByText('Sesión actual')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('/me/sessions/sess-remote')
    })

    await user.click(screen.getByRole('button', { name: 'Mi plan' }))
    expect(await screen.findByText('Equipo Producto')).toBeInTheDocument()
    expect(screen.getByText('4 / Ilimitado')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cuenta y datos' }))
    await user.click(screen.getByRole('button', { name: 'Descargar archivo de datos' }))
    await waitFor(() => {
      expect(createObjectUrlSpy).toHaveBeenCalled()
      expect(anchorClickSpy).toHaveBeenCalled()
      expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:http://localhost/export-1')
    })

    await user.click(screen.getByRole('button', { name: 'Eliminar mi cuenta' }))
    await user.type(screen.getByLabelText(/Confirmación literal \(DELETE\)/i), 'DELETE')
    await user.type(screen.getByLabelText(/Contraseña actual/i), 'ClaveActual1!')
    await user.click(screen.getByRole('button', { name: 'Confirmar eliminación' }))

    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('/me', {
        data: { confirmation: 'DELETE', currentPassword: 'ClaveActual1!' }
      })
      expect(window.localStorage.getItem('tk_ui_theme')).toBeNull()
      expect(screen.getByText('Login Page')).toBeInTheDocument()
    })
  })

  it('filtra actividad global en /settings/activity, enlaza con ?activity=<id> y permite deshacer', async () => {
    const user = userEvent.setup()

    const activityItems: BoardActivityItem[] = [
      {
        id: 'act-1',
        workspaceId: 'ws-1',
        boardId: 'board-1',
        cardId: 'card-1',
        actionType: 'card.moved',
        summary: 'Sofía movió la tarjeta',
        metadata: null,
        undoneAt: null,
        createdAt: '2026-12-21T10:00:00.000Z',
        actor: {
          id: 'user-1',
          username: 'sofia-herrera',
          fullName: 'Sofía Herrera',
          avatarUrl: null
        }
      }
    ]

    const getSpy = vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/workspaces') {
        return { data: { ok: true, data: { workspaces: sampleWorkspaces } } }
      }
      if (url === '/boards/board-1/activity') {
        return {
          data: {
            ok: true,
            data: {
              items: activityItems,
              pagination: { total: 1, limit: 25, offset: 0 }
            }
          }
        }
      }
      return { data: { ok: true, data: {} } }
    })

    const postSpy = vi.spyOn(api, 'post').mockResolvedValueOnce({
      data: {
        ok: true,
        data: { activityId: 'act-1', undoneAt: '2026-12-21T11:00:00.000Z', message: 'Deshecho' }
      }
    })

    const store = seedStore('user')

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/settings/activity']}>
          <SettingsActivity />
        </MemoryRouter>
      </Provider>
    )

    expect(await screen.findByText('Sofía movió la tarjeta')).toBeInTheDocument()
    const boardLink = screen.getByRole('link', { name: 'Ver en el tablero' })
    expect(boardLink).toHaveAttribute('href', '/boards/board-1?activity=act-1')

    await user.click(screen.getByRole('button', { name: 'Solo mi actividad' }))
    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith(
        '/boards/board-1/activity',
        expect.objectContaining({
          params: expect.objectContaining({ actorId: 'user-1' })
        })
      )
    })

    await user.click(screen.getByRole('button', { name: 'Deshacer' }))
    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/activity/act-1/undo')
    })
  })

  it('protege /admin para no administradores y opera todas las pestañas administrativas cuando role === admin', async () => {
    const user = userEvent.setup()

    const nonAdminGetSpy = vi.spyOn(api, 'get')
    const userStore = seedStore('user')

    const { unmount } = render(
      <Provider store={userStore}>
        <MemoryRouter initialEntries={['/admin']}>
          <AdminIndex />
        </MemoryRouter>
      </Provider>
    )

    expect(screen.getByText('Acceso restringido')).toBeInTheDocument()
    expect(nonAdminGetSpy).not.toHaveBeenCalled()
    unmount()

    const statsMock: AdminPlatformStatsResponse = {
      users: { total: 12, active: 11, admins: 2 },
      workspaces: {
        total: 4,
        byPlan: { free: 2, standard: 1, premium: 1, enterprise: 0 }
      },
      boards: { total: 9, open: 8, closed: 1 },
      cards: { total: 42, completed: 15, archived: 3 },
      attachments: { total: 5, storageBytes: 4096 },
      automationRunsThisMonth: 18,
      activeSessions: 7,
      generatedAt: '2026-12-21T12:00:00.000Z'
    }

    const usersMock: AdminUsersListResponse = {
      users: [
        {
          id: 'user-2',
          email: 'mateo@todokanban.test',
          username: 'mateo-gil',
          fullName: 'Mateo Gil',
          avatarUrl: null,
          role: 'user',
          isActive: true,
          createdAt: '2026-12-10T00:00:00.000Z',
          updatedAt: '2026-12-10T00:00:00.000Z'
        }
      ],
      total: 1,
      limit: 25,
      offset: 0
    }

    const workspacesMock: AdminWorkspacesListResponse = {
      workspaces: [
        {
          id: 'ws-1',
          name: 'Equipo Producto',
          slug: 'equipo-producto',
          description: null,
          visibility: 'private',
          planTier: 'premium',
          previousPlanTier: null,
          ownerId: 'user-2',
          ownerEmail: 'mateo@todokanban.test',
          ownerFullName: 'Mateo Gil',
          boardsCount: 3,
          membersCount: 4,
          createdAt: '2026-12-10T00:00:00.000Z',
          updatedAt: '2026-12-10T00:00:00.000Z'
        }
      ],
      total: 1,
      limit: 25,
      offset: 0
    }

    const boardsMock: AdminBoardsListResponse = {
      boards: [
        {
          id: 'board-1',
          workspaceId: 'ws-1',
          workspaceName: 'Equipo Producto',
          workspacePlanTier: 'premium',
          title: 'Tablero Global',
          description: null,
          visibility: 'workspace',
          isClosed: false,
          closedAt: null,
          isTemplate: false,
          createdBy: 'user-2',
          creatorFullName: 'Mateo Gil',
          listsCount: 3,
          cardsCount: 10,
          membersCount: 4,
          createdAt: '2026-12-10T00:00:00.000Z',
          updatedAt: '2026-12-10T00:00:00.000Z'
        }
      ],
      total: 1,
      limit: 25,
      offset: 0
    }

    const auditMock: AdminAuditLogsListResponse = {
      logs: [
        {
          id: 'audit-1',
          adminUserId: 'user-1',
          adminEmail: 'sofia@todokanban.test',
          adminFullName: 'Sofía Herrera',
          actionType: 'workspace.plan_changed',
          targetType: 'workspace',
          targetId: 'ws-1',
          details: { from: 'premium', to: 'free' },
          createdAt: '2026-12-21T12:00:00.000Z'
        }
      ],
      total: 1,
      limit: 25,
      offset: 0
    }

    vi.spyOn(api, 'get').mockImplementation(async url => {
      if (url === '/admin/stats') {
        return { data: { ok: true, data: statsMock } }
      }
      if (url === '/admin/users') {
        return { data: { ok: true, data: usersMock } }
      }
      if (url === '/admin/workspaces') {
        return { data: { ok: true, data: workspacesMock } }
      }
      if (url === '/admin/boards') {
        return { data: { ok: true, data: boardsMock } }
      }
      if (url === '/admin/audit-logs') {
        return { data: { ok: true, data: auditMock } }
      }
      return { data: { ok: true, data: {} } }
    })

    const patchSpy = vi.spyOn(api, 'patch').mockImplementation(async url => {
      if (url === '/admin/users/user-2') {
        return {
          data: {
            ok: true,
            data: {
              user: { ...usersMock.users[0], role: 'admin', isActive: false },
              revokedSessionsCount: 1
            }
          }
        }
      }
      if (url === '/admin/workspaces/ws-1/plan') {
        return {
          data: {
            ok: true,
            data: {
              workspaceId: 'ws-1',
              name: 'Equipo Producto',
              planTier: 'free',
              previousPlanTier: 'premium',
              isDowngrade: true
            }
          }
        }
      }
      if (url === '/admin/boards/board-1') {
        return {
          data: {
            ok: true,
            data: {
              id: 'board-1',
              workspaceId: 'ws-1',
              title: 'Tablero Global',
              visibility: 'workspace',
              isClosed: true,
              closedAt: '2026-12-21T12:10:00.000Z'
            }
          }
        }
      }
      return { data: { ok: true, data: {} } }
    })

    const deleteSpy = vi.spyOn(api, 'delete').mockResolvedValueOnce({
      data: { ok: true, data: { deleted: true, workspaceId: 'ws-1' } }
    })

    const adminStore = seedStore('admin')

    render(
      <Provider store={adminStore}>
        <MemoryRouter initialEntries={['/admin']}>
          <AdminIndex />
        </MemoryRouter>
      </Provider>
    )

    expect(await screen.findByText('Usuarios registrados')).toBeInTheDocument()
    expect(screen.getByText('42')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Usuarios' }))
    expect(await screen.findByText('Mateo Gil')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Cambiar rol de Mateo Gil'), 'admin')
    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledWith('/admin/users/user-2', { role: 'admin' })
    })

    await user.click(screen.getByRole('tab', { name: 'Espacios y planes' }))
    expect(await screen.findByText('Equipo Producto')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cambiar plan' }))
    await user.selectOptions(screen.getByLabelText('Plan de destino'), 'free')
    expect(
      screen.getByText('Al bajar de plan, los datos existentes se conservan en modo solo lectura.')
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledWith('/admin/workspaces/ws-1/plan', {
        planTier: 'free',
        reason: undefined
      })
    })

    await user.click(screen.getByRole('button', { name: 'Eliminar' }))
    const confirmButtons = screen.getAllByRole('button', { name: 'Eliminar' })
    await user.click(confirmButtons[confirmButtons.length - 1])
    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('/admin/workspaces/ws-1')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    await user.click(screen.getByRole('tab', { name: 'Tableros globales' }))
    expect(await screen.findByText('Tablero Global')).toBeInTheDocument()
    const workspaceFilterSelect = screen.getByLabelText('Filtrar tableros por espacio de trabajo')
    await user.selectOptions(workspaceFilterSelect, 'ws-1')
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith(
        '/admin/boards',
        expect.objectContaining({
          params: expect.objectContaining({ workspaceId: 'ws-1', offset: 0 })
        })
      )
    })
    expect(screen.getByRole('link', { name: 'Abrir tablero' })).toHaveAttribute(
      'href',
      '/boards/board-1'
    )
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledWith('/admin/boards/board-1', { isClosed: true })
    })

    await user.click(screen.getByRole('tab', { name: 'Auditoría' }))
    expect(await screen.findByText('workspace.plan_changed')).toBeInTheDocument()
  })
})
