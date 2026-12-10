import type { LanguageCode, PasswordRequirementCheck, PasswordStrengthEvaluation } from '@/types/ui'

const minPasswordLength = 8
const maxPasswordLength = 128
const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const usernameRegex = /^[a-zA-Z0-9][a-zA-Z0-9_-]{2,29}$/

export const isValidEmail = (email: string): boolean => {
  const trimmed = email.trim()
  return trimmed.length > 0 && trimmed.length <= 255 && emailRegex.test(trimmed)
}

export const isValidUsername = (username: string): boolean => {
  return usernameRegex.test(username.trim())
}

// Espejo en cliente de la política de contraseñas del servidor para guía visual inmediata
export const evaluatePasswordStrength = (password: string): PasswordStrengthEvaluation => {
  const checks: PasswordRequirementCheck[] = [
    {
      key: 'minLength',
      met: password.length >= minPasswordLength && password.length <= maxPasswordLength
    },
    {
      key: 'uppercase',
      met: /[A-Z]/.test(password)
    },
    {
      key: 'lowercase',
      met: /[a-z]/.test(password)
    },
    {
      key: 'number',
      met: /\d/.test(password)
    },
    {
      key: 'symbol',
      met: /[^A-Za-z0-9\s]/.test(password)
    }
  ]

  const score = checks.filter(item => item.met).length

  return {
    valid: score === checks.length,
    score,
    checks
  }
}

export const getUserInitials = (fullName: string): string => {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter(part => part.length > 0)

  if (parts.length === 0) {
    return 'TK'
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase()
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

export const formatShortDate = (isoDate: string, language: LanguageCode): string => {
  const parsedDate = new Date(isoDate)
  if (Number.isNaN(parsedDate.getTime())) {
    return ''
  }

  const locale = language === 'en' ? 'en-US' : 'es-ES'
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  }).format(parsedDate)
}

export const detectBrowserTimezone = (): string => {
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone
    return resolved && resolved.length > 0 ? resolved : 'UTC'
  } catch {
    return 'UTC'
  }
}
