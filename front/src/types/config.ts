export type AppEnvironment = 'dev' | 'prod'

export interface FrontendConfig {
  appEnv: AppEnvironment
  apiUrl: string
  socketUrl: string
  googleClientId: string
  isDev: boolean
}

export interface RawEnvSource {
  VITE_APP_ENV?: string
  VITE_API_URL?: string
  VITE_SOCKET_URL?: string
  VITE_GOOGLE_CLIENT_ID?: string
}
