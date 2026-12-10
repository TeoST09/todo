import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import type { PasswordStrengthResult } from '@/types/auth'

const bcryptSaltRounds = 12
const minPasswordLength = 8
const maxPasswordLength = 128
const maxDeviceLabelLength = 120
const maxIpAddressLength = 64

const htmlEscapeMap: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}

// Hash precalculado para amortiguar diferencias de tiempo en intentos con usuarios inexistentes
const dummyBcryptHash = '$2b$12$C6UzMDM.H6dfI/f/IKcEeO7H4Q4l7x0r3b6N8Y2nF4bM9eT1v5h8K'

export const validatePasswordStrength = (password: string): PasswordStrengthResult => {
  const errors: string[] = []

  if (password.length < minPasswordLength) {
    errors.push('La contraseña debe tener al menos 8 caracteres.')
  }

  if (password.length > maxPasswordLength) {
    errors.push('La contraseña no puede superar los 128 caracteres.')
  }

  if (!/[A-Z]/.test(password)) {
    errors.push('La contraseña debe incluir al menos una letra mayúscula.')
  }

  if (!/[a-z]/.test(password)) {
    errors.push('La contraseña debe incluir al menos una letra minúscula.')
  }

  if (!/\d/.test(password)) {
    errors.push('La contraseña debe incluir al menos un número.')
  }

  if (!/[^A-Za-z0-9\s]/.test(password)) {
    errors.push('La contraseña debe incluir al menos un símbolo.')
  }

  return {
    valid: errors.length === 0,
    errors
  }
}

export const hashPassword = async (plainPassword: string): Promise<string> => {
  return bcrypt.hash(plainPassword, bcryptSaltRounds)
}

export const verifyPassword = async (
  plainPassword: string,
  passwordHash: string | null | undefined
): Promise<boolean> => {
  if (!plainPassword) {
    return false
  }

  if (!passwordHash) {
    await bcrypt.compare(plainPassword, dummyBcryptHash)
    return false
  }

  return bcrypt.compare(plainPassword, passwordHash)
}

export const generateOpaqueToken = (byteLength = 32): string => {
  const safeBytes = Math.max(16, byteLength)
  return crypto.randomBytes(safeBytes).toString('base64url')
}

export const hashTokenSha256 = (rawToken: string): string => {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex')
}

export const timingSafeEqualHex = (firstHex: string, secondHex: string): boolean => {
  if (firstHex.length !== secondHex.length || firstHex.length === 0) {
    return false
  }

  const firstBuffer = Buffer.from(firstHex, 'utf8')
  const secondBuffer = Buffer.from(secondHex, 'utf8')
  if (firstBuffer.length !== secondBuffer.length) {
    return false
  }

  return crypto.timingSafeEqual(firstBuffer, secondBuffer)
}

export const escapeHtml = (rawText: string): string => {
  return rawText.replace(/[&<>"']/g, match => htmlEscapeMap[match] ?? match)
}

const detectBrowserName = (userAgent: string): string => {
  if (/Edg\//i.test(userAgent)) {
    return 'Edge'
  }
  if (/OPR\/|Opera/i.test(userAgent)) {
    return 'Opera'
  }
  if (/Firefox\//i.test(userAgent)) {
    return 'Firefox'
  }
  if (/Chrome\//i.test(userAgent) && !/Chromium\//i.test(userAgent)) {
    return 'Chrome'
  }
  if (/Safari\//i.test(userAgent) && !/Chrome\//i.test(userAgent)) {
    return 'Safari'
  }
  if (/curl|Postman|Insomnia/i.test(userAgent)) {
    return 'Cliente API'
  }
  return 'Navegador web'
}

const detectOperatingSystem = (userAgent: string): string => {
  if (/Windows/i.test(userAgent)) {
    return 'Windows'
  }
  if (/iPhone|iPad|iPod/i.test(userAgent)) {
    return 'iOS'
  }
  if (/Android/i.test(userAgent)) {
    return 'Android'
  }
  if (/Mac OS X|Macintosh/i.test(userAgent)) {
    return 'macOS'
  }
  if (/Linux/i.test(userAgent)) {
    return 'Linux'
  }
  return 'Dispositivo desconocido'
}

export const parseDeviceLabel = (userAgent: string | null | undefined): string => {
  if (!userAgent || userAgent.trim().length === 0) {
    return 'Dispositivo desconocido'
  }

  const sanitized = userAgent.replace(/[\r\n\t]+/g, ' ').trim()
  const browser = detectBrowserName(sanitized)
  const os = detectOperatingSystem(sanitized)
  const label = os === 'Dispositivo desconocido' ? browser : `${browser} en ${os}`

  return label.slice(0, maxDeviceLabelLength)
}

export const sanitizeUserAgent = (userAgent: string | null | undefined): string | null => {
  if (!userAgent) {
    return null
  }
  const cleaned = userAgent.replace(/[\r\n\t]+/g, ' ').trim()
  return cleaned.length > 0 ? cleaned.slice(0, 500) : null
}

export const sanitizeClientIp = (rawIp: string | null | undefined): string | null => {
  if (!rawIp) {
    return null
  }
  const normalized = rawIp.trim().replace(/^::ffff:/i, '')
  return normalized.length > 0 ? normalized.slice(0, maxIpAddressLength) : null
}

export const normalizeEmail = (rawEmail: string): string => rawEmail.trim().toLowerCase()

export const normalizeUsername = (rawUsername: string): string => rawUsername.trim().toLowerCase()

export const buildSlugBase = (rawText: string): string => {
  const slug = rawText
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)

  return slug.length > 0 ? slug : 'espacio'
}
