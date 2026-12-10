import { describe, expect, it } from 'vitest'
import { buildPasswordResetEmail } from '@/services/emailService'
import {
  buildSlugBase,
  escapeHtml,
  generateOpaqueToken,
  hashPassword,
  hashTokenSha256,
  parseDeviceLabel,
  sanitizeClientIp,
  timingSafeEqualHex,
  validatePasswordStrength,
  verifyPassword
} from '@/utils/security'

describe('security utilities', () => {
  it('valida estrictamente la politica de fortaleza de contrasenas', () => {
    const weakCases = [
      'short1!',
      'alllowercase1!',
      'ALLUPPERCASE1!',
      'NoDigitsHere!',
      'NoSymbols1234'
    ]

    for (const candidate of weakCases) {
      const result = validatePasswordStrength(candidate)
      expect(result.valid).toBe(false)
      expect(result.errors.length).toBeGreaterThan(0)
    }

    const strongResult = validatePasswordStrength('Segura#2026!')
    expect(strongResult.valid).toBe(true)
    expect(strongResult.errors).toEqual([])
  })

  it('hashea contrasenas con bcrypt cost 12 y verifica correctamente', async () => {
    const plain = 'ClaveFuerte#99'
    const hashed = await hashPassword(plain)

    expect(hashed).not.toBe(plain)
    expect(hashed.startsWith('$2b$12$') || hashed.startsWith('$2a$12$')).toBe(true)
    expect(await verifyPassword(plain, hashed)).toBe(true)
    expect(await verifyPassword('ClaveIncorrecta#99', hashed)).toBe(false)
    expect(await verifyPassword(plain, null)).toBe(false)
  })

  it('genera tokens opacos unicos y calcula hash SHA-256 seguro', () => {
    const firstToken = generateOpaqueToken(32)
    const secondToken = generateOpaqueToken(32)

    expect(firstToken).not.toBe(secondToken)
    expect(firstToken.length).toBeGreaterThanOrEqual(40)

    const hashA = hashTokenSha256(firstToken)
    const hashB = hashTokenSha256(firstToken)
    const hashC = hashTokenSha256(secondToken)

    expect(hashA).toHaveLength(64)
    expect(timingSafeEqualHex(hashA, hashB)).toBe(true)
    expect(timingSafeEqualHex(hashA, hashC)).toBe(false)
    expect(timingSafeEqualHex('', '')).toBe(false)
  })

  it('escapa HTML malicioso para prevenir XSS en correos y plantillas', () => {
    const malicious = '<script>alert("xss")</script> & \'test\''
    const escaped = escapeHtml(malicious)

    expect(escaped).toBe('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;test&#39;')

    const resetMail = buildPasswordResetEmail({
      to: 'usuario@ejemplo.com',
      fullName: '<b>Ana "Admin"</b>',
      resetUrl: 'http://localhost:5173/reset-password?token=abc&next="1"',
      expiresMinutes: 30
    })

    expect(resetMail.htmlBody).toContain('&lt;b&gt;Ana &quot;Admin&quot;&lt;/b&gt;')
    expect(resetMail.htmlBody).not.toContain('<b>Ana')
    expect(resetMail.htmlBody).not.toMatch(/mysql|express|node|firebase|aws|s3/i)
  })

  it('sanitiza etiquetas de dispositivo, direcciones IP y slugs', () => {
    expect(
      parseDeviceLabel(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36'
      )
    ).toBe('Chrome en Windows')
    expect(parseDeviceLabel('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Firefox/129.0')).toBe(
      'Firefox en macOS'
    )
    expect(parseDeviceLabel('')).toBe('Dispositivo desconocido')
    expect(sanitizeClientIp('::ffff:192.168.1.25')).toBe('192.168.1.25')
    expect(buildSlugBase('Ángel Pérez & Equipo!')).toBe('angel-perez-equipo')
  })
})
