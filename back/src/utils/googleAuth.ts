import crypto from 'node:crypto'
import type {
  GoogleIdTokenPayload,
  GoogleJwkKey,
  GoogleJwksDocument,
  GoogleJwtHeader,
  ParsedGoogleJwt,
  VerifiedGoogleIdentity,
  VerifyGoogleIdTokenOptions
} from '@/types/auth'
import { AppError } from '@/utils/appError'
import { normalizeEmail } from '@/utils/security'

const googleJwksUrl = 'https://www.googleapis.com/oauth2/v3/certs'
const validGoogleIssuers = new Set(['https://accounts.google.com', 'accounts.google.com'])
const defaultJwksCacheTtlMs = 60 * 60 * 1000
const jwksFetchTimeoutMs = 5000
const jwksForceRefreshCooldownMs = 60 * 1000
const maxClockSkewSeconds = 300

let cachedJwksDocument: GoogleJwksDocument | null = null
let cachedJwksExpiresAtMs = 0
let lastJwksForceRefreshAtMs = 0
let inFlightJwksFetch: Promise<GoogleJwksDocument> | null = null

const decodeBase64UrlJson = <TResult>(segment: string): TResult => {
  try {
    const decoded = Buffer.from(segment, 'base64url').toString('utf8')
    return JSON.parse(decoded) as TResult
  } catch {
    throw new AppError({
      statusCode: 401,
      code: 'INVALID_GOOGLE_TOKEN',
      message: 'El token de autenticación de Google no es válido.'
    })
  }
}

export const parseGoogleJwtParts = (idToken: string): ParsedGoogleJwt => {
  const segments = idToken.trim().split('.')
  if (segments.length !== 3 || segments.some(segment => segment.length === 0)) {
    throw new AppError({
      statusCode: 401,
      code: 'INVALID_GOOGLE_TOKEN',
      message: 'El token de autenticación de Google tiene un formato inválido.'
    })
  }

  const [encodedHeader, encodedPayload, encodedSignature] = segments
  const header = decodeBase64UrlJson<GoogleJwtHeader>(encodedHeader)
  const payload = decodeBase64UrlJson<GoogleIdTokenPayload>(encodedPayload)

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || header.kid.trim().length === 0) {
    throw new AppError({
      statusCode: 401,
      code: 'INVALID_GOOGLE_TOKEN',
      message: 'El token de autenticación de Google no cumple con el algoritmo esperado.'
    })
  }

  const signature = Buffer.from(encodedSignature, 'base64url')
  if (signature.length === 0) {
    throw new AppError({
      statusCode: 401,
      code: 'INVALID_GOOGLE_TOKEN',
      message: 'La firma del token de autenticación de Google es inválida.'
    })
  }

  return {
    header,
    payload,
    signingInput: `${encodedHeader}.${encodedPayload}`,
    signature
  }
}

export const validateGoogleTokenClaims = (
  payload: GoogleIdTokenPayload,
  expectedClientId: string,
  nowSeconds = Math.floor(Date.now() / 1000)
): VerifiedGoogleIdentity => {
  if (!expectedClientId || payload.aud !== expectedClientId) {
    throw new AppError({
      statusCode: 401,
      code: 'INVALID_GOOGLE_TOKEN',
      message: 'La audiencia del token de Google no coincide con la aplicación.'
    })
  }

  if (!payload.iss || !validGoogleIssuers.has(payload.iss)) {
    throw new AppError({
      statusCode: 401,
      code: 'INVALID_GOOGLE_TOKEN',
      message: 'El emisor del token de Google no es válido.'
    })
  }

  if (
    typeof payload.exp !== 'number' ||
    !Number.isFinite(payload.exp) ||
    payload.exp <= nowSeconds
  ) {
    throw new AppError({
      statusCode: 401,
      code: 'INVALID_GOOGLE_TOKEN',
      message: 'El token de autenticación de Google ha expirado.'
    })
  }

  if (
    typeof payload.iat === 'number' &&
    Number.isFinite(payload.iat) &&
    payload.iat > nowSeconds + maxClockSkewSeconds
  ) {
    throw new AppError({
      statusCode: 401,
      code: 'INVALID_GOOGLE_TOKEN',
      message: 'La marca de tiempo del token de Google no es válida.'
    })
  }

  if (payload.email_verified !== true) {
    throw new AppError({
      statusCode: 401,
      code: 'GOOGLE_EMAIL_UNVERIFIED',
      message: 'Tu cuenta de Google debe tener el correo electrónico verificado.'
    })
  }

  if (
    typeof payload.sub !== 'string' ||
    payload.sub.trim().length === 0 ||
    typeof payload.email !== 'string' ||
    payload.email.trim().length === 0
  ) {
    throw new AppError({
      statusCode: 401,
      code: 'INVALID_GOOGLE_TOKEN',
      message: 'El token de Google no incluye la identidad requerida.'
    })
  }

  const normalizedEmail = normalizeEmail(payload.email)
  const fallbackName = normalizedEmail.split('@')[0] || 'Usuario'
  const fullName =
    typeof payload.name === 'string' && payload.name.trim().length > 0
      ? payload.name.trim().slice(0, 160)
      : fallbackName.slice(0, 160)
  const avatarUrl =
    typeof payload.picture === 'string' && payload.picture.trim().length > 0
      ? payload.picture.trim().slice(0, 500)
      : null

  return {
    googleId: payload.sub.trim(),
    email: normalizedEmail,
    emailVerified: true,
    fullName,
    avatarUrl
  }
}

const parseCacheControlMaxAgeMs = (cacheControlHeader: string | null): number => {
  if (!cacheControlHeader) {
    return defaultJwksCacheTtlMs
  }
  const match = /max-age=(\d+)/i.exec(cacheControlHeader)
  if (!match) {
    return defaultJwksCacheTtlMs
  }
  const parsedSeconds = Number.parseInt(match[1], 10)
  if (!Number.isFinite(parsedSeconds) || parsedSeconds <= 0) {
    return defaultJwksCacheTtlMs
  }
  return Math.min(parsedSeconds * 1000, 24 * 60 * 60 * 1000)
}

const executeGoogleJwksFetch = async (): Promise<GoogleJwksDocument> => {
  let response: Response
  try {
    response = await fetch(googleJwksUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(jwksFetchTimeoutMs)
    })
  } catch {
    throw new AppError({
      statusCode: 503,
      code: 'AUTH_PROVIDER_UNAVAILABLE',
      message: 'No fue posible verificar el inicio de sesión con Google en este momento.'
    })
  }

  if (!response.ok) {
    throw new AppError({
      statusCode: 503,
      code: 'AUTH_PROVIDER_UNAVAILABLE',
      message: 'No fue posible verificar el inicio de sesión con Google en este momento.'
    })
  }

  const document = (await response.json()) as GoogleJwksDocument
  if (!document || !Array.isArray(document.keys)) {
    throw new AppError({
      statusCode: 503,
      code: 'AUTH_PROVIDER_UNAVAILABLE',
      message: 'No fue posible obtener las claves de verificación de Google.'
    })
  }

  const ttlMs = parseCacheControlMaxAgeMs(response.headers.get('cache-control'))
  cachedJwksDocument = document
  cachedJwksExpiresAtMs = Date.now() + ttlMs
  return document
}

const fetchGoogleJwksFromNetwork = async (forceRefresh = false): Promise<GoogleJwksDocument> => {
  const nowMs = Date.now()
  if (!forceRefresh && cachedJwksDocument && nowMs < cachedJwksExpiresAtMs) {
    return cachedJwksDocument
  }

  if (
    forceRefresh &&
    cachedJwksDocument &&
    nowMs - lastJwksForceRefreshAtMs < jwksForceRefreshCooldownMs
  ) {
    return cachedJwksDocument
  }

  if (inFlightJwksFetch) {
    return inFlightJwksFetch
  }

  if (forceRefresh) {
    lastJwksForceRefreshAtMs = nowMs
  }

  const fetchPromise = executeGoogleJwksFetch().finally(() => {
    inFlightJwksFetch = null
  })
  inFlightJwksFetch = fetchPromise
  return fetchPromise
}

const findMatchingRsaKey = (keys: GoogleJwkKey[], kid: string): GoogleJwkKey | null => {
  const matched = keys.find(
    key =>
      key.kid === kid && key.kty === 'RSA' && typeof key.n === 'string' && typeof key.e === 'string'
  )
  return matched ?? null
}

const verifyRsaSignature = (
  signingInput: string,
  signature: Buffer,
  jwk: GoogleJwkKey
): boolean => {
  try {
    const publicKey = crypto.createPublicKey({
      key: {
        kty: 'RSA',
        n: jwk.n,
        e: jwk.e
      },
      format: 'jwk'
    })

    return crypto.verify('RSA-SHA256', Buffer.from(signingInput, 'utf8'), publicKey, signature)
  } catch {
    return false
  }
}

export const verifyGoogleIdToken = async (
  idToken: string,
  options: VerifyGoogleIdTokenOptions
): Promise<VerifiedGoogleIdentity> => {
  const parsedJwt = parseGoogleJwtParts(idToken)
  const provider = options.jwksProvider

  let jwks = provider ? await provider() : await fetchGoogleJwksFromNetwork(false)
  let matchedKey = findMatchingRsaKey(jwks.keys, parsedJwt.header.kid)

  if (!matchedKey && !provider) {
    jwks = await fetchGoogleJwksFromNetwork(true)
    matchedKey = findMatchingRsaKey(jwks.keys, parsedJwt.header.kid)
  }

  if (!matchedKey) {
    throw new AppError({
      statusCode: 401,
      code: 'INVALID_GOOGLE_TOKEN',
      message: 'No se encontró una clave válida para verificar el token de Google.'
    })
  }

  const signatureValid = verifyRsaSignature(parsedJwt.signingInput, parsedJwt.signature, matchedKey)
  if (!signatureValid) {
    throw new AppError({
      statusCode: 401,
      code: 'INVALID_GOOGLE_TOKEN',
      message: 'La firma del token de autenticación de Google no es válida.'
    })
  }

  return validateGoogleTokenClaims(parsedJwt.payload, options.expectedClientId, options.nowSeconds)
}

export const resetGoogleJwksCache = (): void => {
  cachedJwksDocument = null
  cachedJwksExpiresAtMs = 0
  lastJwksForceRefreshAtMs = 0
  inFlightJwksFetch = null
}
