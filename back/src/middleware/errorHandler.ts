import type { NextFunction, Request, Response } from 'express'
import { ZodError } from 'zod'
import type { ApiErrorResponse, ErrorLogger, ValidationFieldError } from '@/types/api'
import { AppError } from '@/utils/appError'

const defaultInternalErrorMessage =
  'Ocurrió un error inesperado al procesar la solicitud. Inténtalo nuevamente.'
const defaultBadRequestMessage = 'La solicitud contiene datos inválidos.'
const defaultNotFoundMessage = 'El recurso solicitado no fue encontrado.'

const forbiddenTechPatterns: RegExp[] = [
  /\bmysql\b/i,
  /\bmariadb\b/i,
  /\bsql\b/i,
  /\bexpress\b/i,
  /\bnode(?:\.js)?\b/i,
  /\bsocket(?:\.io)?\b/i,
  /\bfirebase\b/i,
  /\bfirestore\b/i,
  /\baws\b/i,
  /\bs3\b/i,
  /\blambda\b/i,
  /\bprisma\b/i,
  /\bsequelize\b/i,
  /\bredis\b/i,
  /\ber_[a-z0-9_]+\b/i,
  /\benoent\b/i,
  /\beconnrefused\b/i,
  /\betimedout\b/i,
  /\beaddrinuse\b/i,
  /\bsyntax\s+error\b/i,
  /\bat\s+[a-z0-9_$.]+\s*\(/i,
  /\.(?:ts|js|mjs|cjs):\d+/i
]

const defaultErrorLogger: ErrorLogger = {
  error: entry => {
    console.error(
      `[error] ${entry.method} ${entry.path} (${entry.statusCode} ${entry.code}): ${entry.internalMessage}`
    )
  }
}

export const containsInternalTechLeak = (text: string): boolean =>
  forbiddenTechPatterns.some(pattern => pattern.test(text))

export const sanitizeErrorMessage = (
  rawMessage: string | undefined,
  fallbackMessage: string
): string => {
  if (!rawMessage) {
    return fallbackMessage
  }

  const singleLine = rawMessage.split('\n')[0].trim()
  if (singleLine.length === 0 || containsInternalTechLeak(singleLine)) {
    return fallbackMessage
  }

  return singleLine
}

const mapZodErrors = (zodError: ZodError): ValidationFieldError[] => {
  return zodError.issues.map(issue => ({
    field: issue.path.length > 0 ? issue.path.map(String).join('.') : 'body',
    message: sanitizeErrorMessage(issue.message, 'Valor inválido.')
  }))
}

export const notFoundHandler = (_req: Request, _res: Response, next: NextFunction): void => {
  next(
    new AppError({
      statusCode: 404,
      code: 'RESOURCE_NOT_FOUND',
      message: defaultNotFoundMessage
    })
  )
}

export const createErrorHandler = (logger: ErrorLogger = defaultErrorLogger) => {
  return (err: unknown, req: Request, res: Response, _next: NextFunction): void => {
    if (err instanceof AppError) {
      const safeMessage = sanitizeErrorMessage(err.message, defaultBadRequestMessage)
      const safeDetails = err.details?.map(detail => ({
        field: detail.field,
        message: sanitizeErrorMessage(detail.message, 'Valor inválido.')
      }))

      if (err.statusCode >= 500) {
        logger.error({
          code: err.code,
          statusCode: err.statusCode,
          path: req.originalUrl || req.path,
          method: req.method,
          internalMessage: err.message
        })
      }

      const payload: ApiErrorResponse = {
        ok: false,
        error: {
          code: err.code,
          message: safeMessage,
          ...(safeDetails && safeDetails.length > 0 ? { details: safeDetails } : {}),
          ...(err.requiredPlan ? { requiredPlan: err.requiredPlan } : {}),
          ...(err.latestCard !== undefined ? { latestCard: err.latestCard } : {})
        }
      }

      res.status(err.statusCode).json(payload)
      return
    }

    if (err instanceof ZodError) {
      const payload: ApiErrorResponse = {
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: defaultBadRequestMessage,
          details: mapZodErrors(err)
        }
      }

      res.status(400).json(payload)
      return
    }

    if (err instanceof SyntaxError && 'body' in err) {
      const payload: ApiErrorResponse = {
        ok: false,
        error: {
          code: 'INVALID_JSON',
          message: 'El formato del cuerpo de la solicitud es inválido.'
        }
      }

      res.status(400).json(payload)
      return
    }

    const internalMessage = err instanceof Error ? err.message : 'Unknown internal error'
    logger.error({
      code: 'INTERNAL_SERVER_ERROR',
      statusCode: 500,
      path: req.originalUrl || req.path,
      method: req.method,
      internalMessage
    })

    const payload: ApiErrorResponse = {
      ok: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: defaultInternalErrorMessage
      }
    }

    res.status(500).json(payload)
  }
}

export const errorHandler = createErrorHandler()
