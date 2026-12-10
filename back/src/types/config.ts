export type AppEnvironment = 'dev' | 'prod'

export type RawEnvRecord = Record<string, string | undefined>

export interface DatabaseConfig {
  host: string
  port: number
  user: string
  password: string
  database: string
  connectionLimit: number
}

export interface SmtpConfig {
  host: string
  port: number
  user: string
  pass: string
  from: string
  enabled: boolean
}

export interface SeedAdminConfig {
  email: string
  password: string | null
}

export interface AppConfig {
  appEnv: AppEnvironment
  port: number
  corsOrigins: string[]
  database: DatabaseConfig
  jwtSecret: string
  uploadDir: string
  googleClientId: string
  smtp: SmtpConfig
  seedAdmin: SeedAdminConfig
}
