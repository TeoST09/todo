import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '@/App'
import { createAppStore } from '@/store/store'
import type { UserProfile } from '@/types/auth'
import { api } from '@/utils/api'
import { readUiStorage, writeUiStorage } from '@/utils/storage'
import { Login } from '@/views/Auth/Login'
import { Register } from '@/views/Auth/Register'
import { AppShell } from '@/components/Layout/AppShell'
import { HomeIndex } from '@/views/Home/Index'

const sampleProfile: UserProfile = {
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
  onboardingCompleted: false,
  hasPassword: true,
  googleLinked: false,
  createdAt: '2026-12-10T00:00:00.000Z',
  updatedAt: '2026-12-10T00:00:00.000Z'
}

const defaultApiAdapter = api.defaults.adapter

const createUnauthorizedError = (config: InternalAxiosRequestConfig): AxiosError => {
  return new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, null, {
    status: 401,
    statusText: 'Unauthorized',
    headers: new AxiosHeaders(),
    config,
    data: {
      ok: false,
      error: {
        code: 'UNAUTHORIZED',
        message: 'Sesión expirada'
      }
    }
  })
}

describe('Flujo de autenticación y sesión', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
    api.defaults.adapter = defaultApiAdapter
  })

  afterEach(() => {
    api.defaults.adapter = defaultApiAdapter
  })

  it('valida campos vacíos en Login y oculta Google Sign-In cuando está deshabilitado', async () => {
    const user = userEvent.setup()
    vi.spyOn(api, 'get').mockResolvedValueOnce({
      data: { ok: true, data: { emailPassword: true, googleEnabled: false } }
    })

    const store = createAppStore()
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/login']}>
          <Login />
        </MemoryRouter>
      </Provider>
    )

    await waitFor(() => {
      expect(store.getState().auth.providersLoaded).toBe(true)
    })

    expect(screen.queryByRole('button', { name: /Google/i })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }))

    expect(
      screen.getByText('Ingresa tu correo electrónico o nombre de usuario.')
    ).toBeInTheDocument()
    expect(screen.getByText('Ingresa tu contraseña.')).toBeInTheDocument()
  })

  it('muestra el botón de Google cuando el servidor habilita googleEnabled y permite iniciar sesión', async () => {
    const user = userEvent.setup()
    vi.spyOn(api, 'get').mockResolvedValueOnce({
      data: { ok: true, data: { emailPassword: true, googleEnabled: true } }
    })
    const postSpy = vi.spyOn(api, 'post').mockResolvedValueOnce({
      data: {
        ok: true,
        data: {
          user: sampleProfile,
          accessToken: 'session-token',
          sessionId: 'sess-1',
          expiresAt: '2026-12-17T00:00:00.000Z'
        }
      }
    })

    const store = createAppStore()
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/login']}>
          <Login />
        </MemoryRouter>
      </Provider>
    )

    expect(await screen.findByRole('button', { name: 'Continuar con Google' })).toBeInTheDocument()
    expect(screen.getByText('v1.0.0')).toBeInTheDocument()

    await user.type(
      screen.getByLabelText(/Correo electrónico o nombre de usuario/i),
      'sofia@todokanban.test'
    )
    await user.type(screen.getByLabelText(/^Contraseña/i), 'ClaveSegura2026!')
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }))

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/auth/login', {
        identifier: 'sofia@todokanban.test',
        password: 'ClaveSegura2026!'
      })
    })
    expect(store.getState().auth.user?.email).toBe('sofia@todokanban.test')
  })

  it('valida requisitos de contraseña y envía registro en Register', async () => {
    const user = userEvent.setup()
    const postSpy = vi.spyOn(api, 'post').mockResolvedValueOnce({
      data: {
        ok: true,
        data: {
          user: sampleProfile,
          accessToken: 'session-token',
          sessionId: 'sess-2',
          expiresAt: '2026-12-17T00:00:00.000Z'
        }
      }
    })

    const store = createAppStore()
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/register']}>
          <Register />
        </MemoryRouter>
      </Provider>
    )

    await user.type(screen.getByLabelText(/Nombre completo/i), 'Sofía Herrera')
    await user.type(screen.getByLabelText(/Nombre de usuario/i), 'sofia-herrera')
    await user.type(screen.getByLabelText(/Correo electrónico/i), 'sofia@todokanban.test')
    await user.type(screen.getByLabelText(/^Contraseña/i), 'debil')
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(
      screen.getByText('La contraseña debe cumplir todos los requisitos de seguridad.')
    ).toBeInTheDocument()
    expect(postSpy).not.toHaveBeenCalled()

    const passwordInput = screen.getByLabelText(/^Contraseña/i)
    await user.clear(passwordInput)
    await user.type(passwordInput, 'ClaveSegura2026!')
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledTimes(1)
    })
    expect(store.getState().auth.user?.username).toBe('sofia-herrera')
  })

  it('limpia claves temporales de localStorage al confirmar cierre de sesión desde AppShell', async () => {
    const user = userEvent.setup()
    writeUiStorage('recentBoards', {
      userId: 'user-1',
      items: [
        {
          boardId: 'board-alpha',
          workspaceId: 'ws-1',
          title: 'Alpha',
          backgroundType: 'gradient',
          backgroundValue: 'grad-ocean',
          visitedAt: '2026-12-10T00:00:00.000Z'
        }
      ]
    })
    writeUiStorage('boardFilters', { onlyMine: true })

    vi.spyOn(api, 'get').mockResolvedValue({
      data: { ok: true, data: { workspaces: [] } }
    })
    vi.spyOn(api, 'post').mockResolvedValueOnce({
      data: { ok: true, data: { loggedOut: true } }
    })

    const store = createAppStore()
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/']}>
          <AppShell>
            <HomeIndex />
          </AppShell>
        </MemoryRouter>
      </Provider>
    )

    await user.click(screen.getByRole('button', { name: 'Menú de usuario' }))
    await user.click(screen.getByRole('menuitem', { name: 'Cerrar sesión' }))
    const dialogConfirmButtons = screen.getAllByRole('button', { name: 'Cerrar sesión' })
    await user.click(dialogConfirmButtons[dialogConfirmButtons.length - 1])

    await waitFor(() => {
      expect(readUiStorage('recentBoards', null)).toBeNull()
      expect(readUiStorage('boardFilters', null)).toBeNull()
    })
  })

  it('no borra preferencias de localStorage cuando /me responde 401 sin sesión activa', async () => {
    writeUiStorage('theme', 'dark')
    writeUiStorage('language', 'en')
    writeUiStorage('recentBoards', ['board-alpha'])

    api.defaults.adapter = async config => {
      if (config.url === '/me' || config.url?.endsWith('/me')) {
        throw createUnauthorizedError(config)
      }
      return {
        status: 200,
        statusText: 'OK',
        headers: new AxiosHeaders(),
        config,
        data: { ok: true, data: { emailPassword: true, googleEnabled: false } }
      }
    }

    const store = createAppStore()
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/login']}>
          <App />
        </MemoryRouter>
      </Provider>
    )

    await waitFor(() => {
      expect(store.getState().auth.initialized).toBe(true)
    })

    expect(store.getState().auth.user).toBeNull()
    expect(readUiStorage('theme', 'system')).toBe('dark')
    expect(readUiStorage('language', 'es')).toBe('en')
    expect(readUiStorage('recentBoards', null)).toEqual(['board-alpha'])
  })

  it('limpia sesión y localStorage cuando /me responde 401 con sesión activa', async () => {
    let meCalls = 0

    api.defaults.adapter = async config => {
      if (config.url === '/me' || config.url?.endsWith('/me')) {
        meCalls += 1
        if (meCalls === 1) {
          return {
            status: 200,
            statusText: 'OK',
            headers: new AxiosHeaders(),
            config,
            data: { ok: true, data: sampleProfile }
          }
        }
        throw createUnauthorizedError(config)
      }
      return {
        status: 200,
        statusText: 'OK',
        headers: new AxiosHeaders(),
        config,
        data: { ok: true, data: { emailPassword: true, googleEnabled: false } }
      }
    }

    const store = createAppStore()
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </Provider>
    )

    await waitFor(() => {
      expect(store.getState().auth.user?.id).toBe(sampleProfile.id)
    })

    writeUiStorage('recentBoards', ['board-alpha'])
    writeUiStorage('boardFilters', { onlyMine: true })

    await act(async () => {
      await expect(api.get('/me')).rejects.toBeDefined()
    })

    await waitFor(() => {
      expect(store.getState().auth.user).toBeNull()
    })
    expect(readUiStorage('recentBoards', null)).toBeNull()
    expect(readUiStorage('boardFilters', null)).toBeNull()
  })
})
