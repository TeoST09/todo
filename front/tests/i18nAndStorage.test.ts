import { describe, expect, it } from 'vitest'
import enDictionary from '@/resources/json/i18n-en.json'
import esDictionary from '@/resources/json/i18n-es.json'
import { loadFrontendConfig } from '@/utils/env'
import { normalizeLanguage, translate } from '@/utils/i18n'
import { evaluatePasswordStrength, getUserInitials } from '@/utils/mixins'
import {
  clearUserUiStorage,
  listAllowedUiKeys,
  readUiStorage,
  writeUiStorage
} from '@/utils/storage'

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const forbiddenStackTerms = [
  'firebase',
  'firestore',
  'aws',
  'lambda',
  'mysql',
  'express',
  'react',
  'vite',
  'redux',
  'axios'
]

describe('Configuración de entorno frontend', () => {
  it('selecciona dev y prod correctamente sin quemar secretos', () => {
    const devConfig = loadFrontendConfig({
      VITE_APP_ENV: 'dev',
      VITE_API_URL: '/api/',
      VITE_SOCKET_URL: ''
    })
    expect(devConfig.appEnv).toBe('dev')
    expect(devConfig.isDev).toBe(true)
    expect(devConfig.apiUrl).toBe('/api')

    const prodConfig = loadFrontendConfig({
      VITE_APP_ENV: 'prod',
      VITE_API_URL: '/api',
      VITE_GOOGLE_CLIENT_ID: 'client-id-demo'
    })
    expect(prodConfig.appEnv).toBe('prod')
    expect(prodConfig.isDev).toBe(false)
    expect(prodConfig.googleClientId).toBe('client-id-demo')
  })

  it('usa dev como respaldo cuando la bandera de entorno es inválida', () => {
    const fallbackConfig = loadFrontendConfig({ VITE_APP_ENV: 'staging' })
    expect(fallbackConfig.appEnv).toBe('dev')
    expect(fallbackConfig.apiUrl).toBe('/api')
  })
})

describe('Sistema de internacionalización es/en', () => {
  it('traduce claves en español e inglés con interpolación de parámetros', () => {
    expect(translate('es', 'home.greeting', { name: 'Sofía' })).toBe('Hola, Sofía')
    expect(translate('en', 'home.greeting', { name: 'Sofia' })).toBe('Hello, Sofia')
    expect(normalizeLanguage('en-US')).toBe('en')
    expect(normalizeLanguage('es-CO')).toBe('es')
  })

  it('no expone tecnologías del stack ni emojis en los diccionarios', () => {
    const allTexts = [
      ...Object.values(esDictionary as Record<string, string>),
      ...Object.values(enDictionary as Record<string, string>)
    ]

    for (const text of allTexts) {
      for (const forbidden of forbiddenStackTerms) {
        expect(new RegExp(`\\b${escapeRegExp(forbidden)}\\b`, 'i').test(text)).toBe(false)
      }
      expect(/\p{Extended_Pictographic}/u.test(text)).toBe(false)
    }
  })
})

describe('Almacenamiento UI acotado en localStorage', () => {
  it('persiste claves UI permitidas y las limpia por completo al cerrar sesión', () => {
    expect(writeUiStorage('theme', 'dark')).toBe(true)
    expect(writeUiStorage('cardDensity', 'compact')).toBe(true)
    expect(writeUiStorage('language', 'en')).toBe(true)
    expect(writeUiStorage('recentBoards', ['board-1', 'board-2'])).toBe(true)

    expect(readUiStorage('theme', 'system')).toBe('dark')
    expect(readUiStorage('cardDensity', 'comfortable')).toBe('compact')
    expect(readUiStorage('recentBoards', [])).toEqual(['board-1', 'board-2'])

    clearUserUiStorage()

    for (const key of listAllowedUiKeys()) {
      expect(readUiStorage(key, null)).toBeNull()
    }
  })

  it('ignora claves fuera de la lista permitida', () => {
    const unsafeKey = 'sessionToken' as unknown as 'theme'
    expect(writeUiStorage(unsafeKey, 'valor-no-permitido')).toBe(false)
    expect(readUiStorage(unsafeKey, 'fallback')).toBe('fallback')
  })
})

describe('Utilidades de validación y formato', () => {
  it('evalúa los requisitos mínimos de fortaleza de contraseña', () => {
    const weak = evaluatePasswordStrength('simple')
    expect(weak.valid).toBe(false)
    expect(weak.score).toBeLessThan(5)

    const strong = evaluatePasswordStrength('ClaveSegura2026!')
    expect(strong.valid).toBe(true)
    expect(strong.score).toBe(5)
  })

  it('calcula iniciales limpias del nombre del usuario', () => {
    expect(getUserInitials('Sofía Herrera')).toBe('SH')
    expect(getUserInitials('Mateo')).toBe('MA')
    expect(getUserInitials('')).toBe('TK')
  })
})
