import type { Request, Response } from 'express'
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import {
  containsInternalTechLeak,
  createErrorHandler,
  notFoundHandler,
  sanitizeErrorMessage
} from '@/middleware/errorHandler'
import type { ApiErrorResponse, ErrorLogEntry } from '@/types/api'
import { AppError } from '@/utils/appError'

const createMockRequest = (method = 'GET', path = '/api/test'): Request =>
  ({
    method,
    path,
    originalUrl: path
  }) as Request

const createMockResponse = () => {
  let capturedStatus = 200
  let capturedBody: ApiErrorResponse | undefined

  const res = {
    status(code: number) {
      capturedStatus = code
      return this
    },
    json(payload: ApiErrorResponse) {
      capturedBody = payload
      return this
    }
  } as unknown as Response

  return {
    res,
    getStatus: () => capturedStatus,
    getBody: () => capturedBody
  }
}

describe('errorHandler', () => {
  it('detecta y sanitiza cualquier pista del stack tecnico', () => {
    const leakedSamples = [
      'MySQL connection refused ECONNREFUSED',
      'ER_DUP_ENTRY for key users.email',
      'SQL syntax error near SELECT',
      'Express router failed in Node.js',
      'Socket.IO handshake failed',
      'Firebase Firestore permission denied',
      'AWS S3 Lambda timeout',
      'Error at Object.query (src/db/pool.ts:42:10)'
    ]

    for (const sample of leakedSamples) {
      expect(containsInternalTechLeak(sample)).toBe(true)
      const safeText = sanitizeErrorMessage(sample, 'Mensaje neutro.')
      expect(safeText).toBe('Mensaje neutro.')
    }

    expect(sanitizeErrorMessage('El nombre del tablero es obligatorio.', 'Fallback')).toBe(
      'El nombre del tablero es obligatorio.'
    )
  })

  it('oculta detalles internos y stack traces en errores desconocidos', () => {
    const loggedEntries: ErrorLogEntry[] = []
    const handler = createErrorHandler({
      error: entry => {
        loggedEntries.push(entry)
      }
    })

    const mockReq = createMockRequest('POST', '/api/boards')
    const mockRes = createMockResponse()
    const rawError = new Error('MySQL ER_ACCESS_DENIED_ERROR at src/db/pool.ts:18')

    handler(rawError, mockReq, mockRes.res, vi.fn())

    expect(mockRes.getStatus()).toBe(500)
    const body = mockRes.getBody()
    expect(body?.ok).toBe(false)
    expect(body?.error.code).toBe('INTERNAL_SERVER_ERROR')
    expect(JSON.stringify(body)).not.toMatch(/mysql|sql|express|node|socket|firebase|aws|stack/i)
    expect(loggedEntries).toHaveLength(1)
  })

  it('sanitiza incluso un AppError si accidentalmente incluye terminos internos', () => {
    const handler = createErrorHandler({ error: vi.fn() })
    const mockReq = createMockRequest('PATCH', '/api/cards/1')
    const mockRes = createMockResponse()

    handler(
      new AppError({
        statusCode: 409,
        code: 'CONFLICT',
        message: 'Conflicto MySQL en tabla cards'
      }),
      mockReq,
      mockRes.res,
      vi.fn()
    )

    expect(mockRes.getStatus()).toBe(409)
    expect(mockRes.getBody()?.error.message).toBe('La solicitud contiene datos inválidos.')
  })

  it('formatea errores de validacion Zod y rutas no encontradas sin exponer tecnologia', () => {
    const handler = createErrorHandler({ error: vi.fn() })
    const mockReq = createMockRequest('POST', '/api/workspaces')
    const mockRes = createMockResponse()

    const schema = z.object({
      title: z.string().min(3, 'El título debe tener al menos 3 caracteres.')
    })

    let caughtError: unknown
    try {
      schema.parse({ title: 'ab' })
    } catch (err) {
      caughtError = err
    }

    handler(caughtError, mockReq, mockRes.res, vi.fn())
    expect(mockRes.getStatus()).toBe(400)
    expect(mockRes.getBody()?.error.code).toBe('VALIDATION_ERROR')
    expect(mockRes.getBody()?.error.details?.[0]?.field).toBe('title')

    const nextFn = vi.fn()
    notFoundHandler(mockReq, mockRes.res, nextFn)
    expect(nextFn).toHaveBeenCalledTimes(1)
    const forwardedError = nextFn.mock.calls[0][0] as AppError
    expect(forwardedError).toBeInstanceOf(AppError)
    expect(forwardedError.statusCode).toBe(404)
  })
})
