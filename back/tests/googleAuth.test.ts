import crypto from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GoogleIdTokenPayload, GoogleJwkKey, GoogleJwksDocument } from '@/types/auth'
import { AppError } from '@/utils/appError'
import {
  resetGoogleJwksCache,
  validateGoogleTokenClaims,
  verifyGoogleIdToken
} from '@/utils/googleAuth'

const generateTestRsaKeypair = (kid: string) => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048
  })

  const exportedJwk = publicKey.export({ format: 'jwk' }) as Record<string, string>
  const jwk: GoogleJwkKey = {
    kid,
    kty: 'RSA',
    alg: 'RS256',
    use: 'sig',
    n: exportedJwk['n'],
    e: exportedJwk['e']
  }

  return { privateKey, jwk }
}

const signJwtRs256 = (
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  privateKey: crypto.KeyObject
): string => {
  const encodedHeader = Buffer.from(JSON.stringify(header), 'utf8').toString('base64url')
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  const signingInput = `${encodedHeader}.${encodedPayload}`
  const signature = crypto.sign('RSA-SHA256', Buffer.from(signingInput, 'utf8'), privateKey)
  return `${signingInput}.${signature.toString('base64url')}`
}

describe('googleAuth RS256 verification', () => {
  const expectedClientId = 'test-client-12345.apps.googleusercontent.com'
  const fixedNowSeconds = 1_800_000_000

  it('verifica criptograficamente un Google ID token RS256 valido sin red externa', async () => {
    resetGoogleJwksCache()
    const { privateKey, jwk } = generateTestRsaKeypair('google-test-key-1')
    const jwks: GoogleJwksDocument = { keys: [jwk] }

    const token = signJwtRs256(
      { alg: 'RS256', typ: 'JWT', kid: 'google-test-key-1' },
      {
        iss: 'https://accounts.google.com',
        aud: expectedClientId,
        sub: 'google-sub-001',
        email: 'Elena.Gomez@Example.com',
        email_verified: true,
        name: 'Elena Gómez',
        picture: 'https://lh3.googleusercontent.com/avatar-demo',
        iat: fixedNowSeconds - 60,
        exp: fixedNowSeconds + 3600
      },
      privateKey
    )

    const identity = await verifyGoogleIdToken(token, {
      expectedClientId,
      nowSeconds: fixedNowSeconds,
      jwksProvider: async () => jwks
    })

    expect(identity).toEqual({
      googleId: 'google-sub-001',
      email: 'elena.gomez@example.com',
      emailVerified: true,
      fullName: 'Elena Gómez',
      avatarUrl: 'https://lh3.googleusercontent.com/avatar-demo'
    })
  })

  it('rechaza firma alterada o firmada con llave RSA distinta', async () => {
    const trustedPair = generateTestRsaKeypair('trusted-kid')
    const attackerPair = generateTestRsaKeypair('trusted-kid')
    const jwks: GoogleJwksDocument = { keys: [trustedPair.jwk] }

    const forgedToken = signJwtRs256(
      { alg: 'RS256', typ: 'JWT', kid: 'trusted-kid' },
      {
        iss: 'accounts.google.com',
        aud: expectedClientId,
        sub: 'google-sub-002',
        email: 'forged@example.com',
        email_verified: true,
        exp: fixedNowSeconds + 600
      },
      attackerPair.privateKey
    )

    await expect(
      verifyGoogleIdToken(forgedToken, {
        expectedClientId,
        nowSeconds: fixedNowSeconds,
        jwksProvider: async () => jwks
      })
    ).rejects.toMatchObject({
      statusCode: 401,
      code: 'INVALID_GOOGLE_TOKEN'
    })
  })

  it('rechaza algoritmos no permitidos y claims invalidos (aud, iss, exp, email_verified)', async () => {
    const { privateKey, jwk } = generateTestRsaKeypair('kid-alg-check')
    const jwks: GoogleJwksDocument = { keys: [jwk] }

    const hs256Token = signJwtRs256(
      { alg: 'HS256', typ: 'JWT', kid: 'kid-alg-check' },
      {
        iss: 'https://accounts.google.com',
        aud: expectedClientId,
        sub: 'sub-1',
        email: 'a@b.com',
        email_verified: true,
        exp: fixedNowSeconds + 600
      },
      privateKey
    )

    await expect(
      verifyGoogleIdToken(hs256Token, {
        expectedClientId,
        nowSeconds: fixedNowSeconds,
        jwksProvider: async () => jwks
      })
    ).rejects.toBeInstanceOf(AppError)

    const validBasePayload: GoogleIdTokenPayload = {
      iss: 'accounts.google.com',
      aud: expectedClientId,
      sub: 'sub-valid',
      email: 'ok@example.com',
      email_verified: true,
      iat: fixedNowSeconds - 10,
      exp: fixedNowSeconds + 600
    }

    expect(
      validateGoogleTokenClaims(validBasePayload, expectedClientId, fixedNowSeconds).email
    ).toBe('ok@example.com')

    expect(() =>
      validateGoogleTokenClaims(
        { ...validBasePayload, aud: 'wrong-client' },
        expectedClientId,
        fixedNowSeconds
      )
    ).toThrow(AppError)

    expect(() =>
      validateGoogleTokenClaims(
        { ...validBasePayload, iss: 'https://evil.example.com' },
        expectedClientId,
        fixedNowSeconds
      )
    ).toThrow(AppError)

    expect(() =>
      validateGoogleTokenClaims(
        { ...validBasePayload, exp: fixedNowSeconds - 1 },
        expectedClientId,
        fixedNowSeconds
      )
    ).toThrow(AppError)

    expect(() =>
      validateGoogleTokenClaims(
        { ...validBasePayload, email_verified: false },
        expectedClientId,
        fixedNowSeconds
      )
    ).toThrow(AppError)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    resetGoogleJwksCache()
  })

  it('deduplica peticiones JWKS concurrentes, aplica timeout y aplica cooldown ante kid desconocido', async () => {
    resetGoogleJwksCache()
    const { privateKey, jwk } = generateTestRsaKeypair('google-live-kid')
    const jwks: GoogleJwksDocument = { keys: [jwk] }

    const fetchMock = vi.fn().mockImplementation(async () => {
      await new Promise(resolve => setTimeout(resolve, 15))
      return new Response(JSON.stringify(jwks), {
        status: 200,
        headers: {
          'content-type': 'application/json',
          'cache-control': 'public, max-age=3600'
        }
      })
    })
    vi.stubGlobal('fetch', fetchMock)

    const validToken = signJwtRs256(
      { alg: 'RS256', typ: 'JWT', kid: 'google-live-kid' },
      {
        iss: 'https://accounts.google.com',
        aud: expectedClientId,
        sub: 'google-sub-live',
        email: 'live@example.com',
        email_verified: true,
        exp: fixedNowSeconds + 600
      },
      privateKey
    )

    const [firstIdentity, secondIdentity] = await Promise.all([
      verifyGoogleIdToken(validToken, { expectedClientId, nowSeconds: fixedNowSeconds }),
      verifyGoogleIdToken(validToken, { expectedClientId, nowSeconds: fixedNowSeconds })
    ])

    expect(firstIdentity.email).toBe('live@example.com')
    expect(secondIdentity.email).toBe('live@example.com')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const firstCallInit = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined
    expect(firstCallInit?.signal).toBeInstanceOf(AbortSignal)

    const unknownKidToken = signJwtRs256(
      { alg: 'RS256', typ: 'JWT', kid: 'unknown-attacker-kid' },
      {
        iss: 'https://accounts.google.com',
        aud: expectedClientId,
        sub: 'google-sub-attacker',
        email: 'attacker@example.com',
        email_verified: true,
        exp: fixedNowSeconds + 600
      },
      privateKey
    )

    await expect(
      verifyGoogleIdToken(unknownKidToken, { expectedClientId, nowSeconds: fixedNowSeconds })
    ).rejects.toMatchObject({ statusCode: 401, code: 'INVALID_GOOGLE_TOKEN' })
    expect(fetchMock).toHaveBeenCalledTimes(2)

    await expect(
      verifyGoogleIdToken(unknownKidToken, { expectedClientId, nowSeconds: fixedNowSeconds })
    ).rejects.toMatchObject({ statusCode: 401, code: 'INVALID_GOOGLE_TOKEN' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
