import { describe, expect, it } from 'vitest'
import { parseEnvConfig } from '@/config/env'

describe('env configuration', () => {
  it('aplica defaults seguros para entorno dev', () => {
    const config = parseEnvConfig({})

    expect(config.appEnv).toBe('dev')
    expect(config.port).toBe(4000)
    expect(config.corsOrigins).toEqual(['http://localhost:5173'])
    expect(config.database.host).toBe('127.0.0.1')
    expect(config.database.port).toBe(3306)
    expect(config.database.user).toBe('root')
    expect(config.database.database).toBe('todokanban')
    expect(config.jwtSecret.length).toBeGreaterThanOrEqual(32)
    expect(config.uploadDir).toBe('uploads')
    expect(config.smtp.enabled).toBe(false)
  })

  it('soporta multiples origenes CORS y configuracion SMTP opcional', () => {
    const config = parseEnvConfig({
      APP_ENV: 'dev',
      PORT: '4100',
      CORS_ORIGIN: 'http://localhost:5173, http://localhost:4173',
      SMTP_HOST: 'smtp.local.test',
      SMTP_PORT: '2525'
    })

    expect(config.port).toBe(4100)
    expect(config.corsOrigins).toEqual(['http://localhost:5173', 'http://localhost:4173'])
    expect(config.smtp.enabled).toBe(true)
    expect(config.smtp.port).toBe(2525)
  })

  it('rechaza valores invalidos en APP_ENV y DB_NAME', () => {
    expect(() => parseEnvConfig({ APP_ENV: 'staging' })).toThrow()

    const unsafeDbEnv = {
      APP_ENV: 'dev',
      DB_NAME: 'todo-kanban; DROP TABLE users'
    }
    expect(() => parseEnvConfig(unsafeDbEnv)).toThrow()
  })

  it('exige secretos fuertes, DB_PASSWORD y CORS_ORIGIN en entorno prod', () => {
    const validProdSecret = 'a-very-long-production-secret-token-with-enough-entropy-1234'

    const missingPasswordEnv = {
      APP_ENV: 'prod',
      DB_PASSWORD: '',
      CORS_ORIGIN: 'https://app.example.com',
      JWT_SECRET: validProdSecret
    }
    expect(() => parseEnvConfig(missingPasswordEnv)).toThrow(/DB_PASSWORD/)

    const weakSecretEnv = {
      APP_ENV: 'prod',
      DB_PASSWORD: 'secure-db-pass-value',
      CORS_ORIGIN: 'https://app.example.com',
      JWT_SECRET: 'short-secret'
    }
    expect(() => parseEnvConfig(weakSecretEnv)).toThrow(/JWT_SECRET/)

    const missingCorsEnv = {
      APP_ENV: 'prod',
      DB_PASSWORD: 'secure-db-pass-value',
      JWT_SECRET: validProdSecret
    }
    expect(() => parseEnvConfig(missingCorsEnv)).toThrow(/CORS_ORIGIN/)

    const prodConfig = parseEnvConfig({
      APP_ENV: 'prod',
      DB_PASSWORD: 'secure-db-pass-value',
      CORS_ORIGIN: 'https://app.example.com',
      JWT_SECRET: validProdSecret
    })

    expect(prodConfig.appEnv).toBe('prod')
    expect(prodConfig.corsOrigins).toEqual(['https://app.example.com'])
  })
})
