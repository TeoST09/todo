import type { AppEnvironment, FrontendConfig, RawEnvSource } from '@/types/config'

const validEnvironments: AppEnvironment[] = ['dev', 'prod']

const parseEnvironment = (rawValue?: string): AppEnvironment => {
  const normalized = (rawValue ?? '').trim().toLowerCase()
  if (validEnvironments.includes(normalized as AppEnvironment)) {
    return normalized as AppEnvironment
  }
  return 'dev'
}

const normalizeUrl = (rawValue: string | undefined, fallback: string): string => {
  const trimmed = (rawValue ?? '').trim().replace(/\/+$/, '')
  return trimmed.length > 0 ? trimmed : fallback
}

// Lee variables públicas de Vite sin quemar secretos ni hosts privados en el código
export const loadFrontendConfig = (source?: RawEnvSource): FrontendConfig => {
  const envSource: RawEnvSource = source ?? {
    VITE_APP_ENV: import.meta.env.VITE_APP_ENV,
    VITE_API_URL: import.meta.env.VITE_API_URL,
    VITE_SOCKET_URL: import.meta.env.VITE_SOCKET_URL,
    VITE_GOOGLE_CLIENT_ID: import.meta.env.VITE_GOOGLE_CLIENT_ID
  }

  const appEnv = parseEnvironment(envSource.VITE_APP_ENV)

  return {
    appEnv,
    apiUrl: normalizeUrl(envSource.VITE_API_URL, '/api'),
    socketUrl: normalizeUrl(envSource.VITE_SOCKET_URL, ''),
    googleClientId: (envSource.VITE_GOOGLE_CLIENT_ID ?? '').trim(),
    isDev: appEnv === 'dev'
  }
}

export const frontendConfig = loadFrontendConfig()
