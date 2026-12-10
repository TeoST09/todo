import crypto from 'node:crypto'
import dotenv from 'dotenv'
import { z } from 'zod'
import type { AppConfig, RawEnvRecord } from '@/types/config'

const databaseNameRegex = /^[a-zA-Z0-9_]+$/
const defaultDevPort = 4000
const defaultDbPort = 3306
const defaultSmtpPort = 587
const defaultPoolConnectionLimit = 10
const minDevJwtSecretLength = 16
const minProdJwtSecretLength = 32

const envSchema = z.object({
  appEnv: z.enum(['dev', 'prod']).default('dev'),
  port: z.coerce.number().int().min(1).max(65535).default(defaultDevPort),
  corsOrigin: z.string().trim().default(''),
  dbHost: z.string().trim().min(1).default('127.0.0.1'),
  dbPort: z.coerce.number().int().min(1).max(65535).default(defaultDbPort),
  dbUser: z.string().trim().min(1).default('root'),
  dbPassword: z.string().default(''),
  dbName: z
    .string()
    .trim()
    .regex(databaseNameRegex, 'El nombre de la base de datos contiene caracteres inválidos')
    .default('todokanban'),
  dbConnectionLimit: z.coerce.number().int().min(1).max(100).default(defaultPoolConnectionLimit),
  jwtSecret: z.string().trim().default(''),
  uploadDir: z.string().trim().min(1).default('uploads'),
  googleClientId: z.string().trim().default(''),
  smtpHost: z.string().trim().default(''),
  smtpPort: z.coerce.number().int().min(1).max(65535).default(defaultSmtpPort),
  smtpUser: z.string().trim().default(''),
  smtpPass: z.string().default(''),
  smtpFrom: z.string().trim().email().default('no-reply@todokanban.local'),
  seedAdminEmail: z.string().trim().email().default('admin@todokanban.local'),
  seedAdminPassword: z.string().default('')
})

let cachedAppConfig: AppConfig | null = null

const parseOriginsList = (rawCorsOrigin: string, appEnv: 'dev' | 'prod'): string[] => {
  const cleaned = rawCorsOrigin
    .split(',')
    .map(origin => origin.trim())
    .filter(origin => origin.length > 0)

  if (cleaned.length > 0) {
    return cleaned
  }

  if (appEnv === 'prod') {
    throw new Error('CORS_ORIGIN es obligatorio en entorno prod')
  }

  return ['http://localhost:5173']
}

const resolveJwtSecret = (rawSecret: string, appEnv: 'dev' | 'prod'): string => {
  if (appEnv === 'prod') {
    if (rawSecret.length < minProdJwtSecretLength) {
      throw new Error('JWT_SECRET debe tener al menos 32 caracteres en entorno prod')
    }
    return rawSecret
  }

  if (rawSecret.length === 0) {
    // Genera secreto efímero en memoria para desarrollo local sin quemar credenciales
    return crypto.randomBytes(32).toString('hex')
  }

  if (rawSecret.length < minDevJwtSecretLength) {
    throw new Error('JWT_SECRET debe tener al menos 16 caracteres en entorno dev')
  }

  return rawSecret
}

export const parseEnvConfig = (rawEnv: RawEnvRecord): AppConfig => {
  const mappedInput = {
    appEnv: rawEnv['APP_ENV'] || undefined,
    port: rawEnv['PORT'] || undefined,
    corsOrigin: rawEnv['CORS_ORIGIN'] ?? '',
    dbHost: rawEnv['DB_HOST'] || undefined,
    dbPort: rawEnv['DB_PORT'] || undefined,
    dbUser: rawEnv['DB_USER'] || undefined,
    dbPassword: rawEnv['DB_PASSWORD'] ?? '',
    dbName: rawEnv['DB_NAME'] || undefined,
    dbConnectionLimit: rawEnv['DB_CONNECTION_LIMIT'] || undefined,
    jwtSecret: rawEnv['JWT_SECRET'] ?? '',
    uploadDir: rawEnv['UPLOAD_DIR'] || undefined,
    googleClientId: rawEnv['GOOGLE_CLIENT_ID'] ?? '',
    smtpHost: rawEnv['SMTP_HOST'] ?? '',
    smtpPort: rawEnv['SMTP_PORT'] || undefined,
    smtpUser: rawEnv['SMTP_USER'] ?? '',
    smtpPass: rawEnv['SMTP_PASS'] ?? '',
    smtpFrom: rawEnv['SMTP_FROM'] || undefined,
    seedAdminEmail: rawEnv['SEED_ADMIN_EMAIL'] || undefined,
    seedAdminPassword: rawEnv['SEED_ADMIN_PASSWORD'] ?? ''
  }

  const parsed = envSchema.parse(mappedInput)

  if (parsed.appEnv === 'prod' && parsed.dbPassword.trim().length === 0) {
    throw new Error('DB_PASSWORD es obligatorio en entorno prod')
  }

  const corsOrigins = parseOriginsList(parsed.corsOrigin, parsed.appEnv)
  const jwtSecret = resolveJwtSecret(parsed.jwtSecret, parsed.appEnv)

  return {
    appEnv: parsed.appEnv,
    port: parsed.port,
    corsOrigins,
    database: {
      host: parsed.dbHost,
      port: parsed.dbPort,
      user: parsed.dbUser,
      password: parsed.dbPassword,
      database: parsed.dbName,
      connectionLimit: parsed.dbConnectionLimit
    },
    jwtSecret,
    uploadDir: parsed.uploadDir,
    googleClientId: parsed.googleClientId,
    smtp: {
      host: parsed.smtpHost,
      port: parsed.smtpPort,
      user: parsed.smtpUser,
      pass: parsed.smtpPass,
      from: parsed.smtpFrom,
      enabled: parsed.smtpHost.length > 0
    },
    seedAdmin: {
      email: parsed.seedAdminEmail,
      password: parsed.seedAdminPassword.length > 0 ? parsed.seedAdminPassword : null
    }
  }
}

export const loadAppConfig = (): AppConfig => {
  if (!cachedAppConfig) {
    dotenv.config()
    cachedAppConfig = parseEnvConfig(process.env)
  }
  return cachedAppConfig
}

export const resetAppConfigCache = (): void => {
  cachedAppConfig = null
}
