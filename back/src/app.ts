import cookieParser from 'cookie-parser'
import cors from 'cors'
import express, { type Express } from 'express'
import rateLimit from 'express-rate-limit'
import helmet from 'helmet'
import { loadAppConfig } from '@/config/env'
import { errorHandler, notFoundHandler } from '@/middleware/errorHandler'
import { getAllPlanLimits } from '@/services/planService'
import type {
  ApiErrorResponse,
  ApiSuccessResponse,
  CatalogMetaResponse,
  HealthResponse
} from '@/types/api'
import type { AppConfig } from '@/types/config'
import { AppError } from '@/utils/appError'
import { getAppVersionString, loadStaticCatalogBundle } from '@/utils/jsonLoader'

const apiRateLimitWindowMs = 15 * 60 * 1000
const apiRateLimitMaxRequests = 300

export const createApp = (customConfig?: AppConfig): Express => {
  const config = customConfig ?? loadAppConfig()
  const app = express()

  app.disable('x-powered-by')
  app.use(helmet())

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || config.corsOrigins.includes(origin)) {
          callback(null, true)
          return
        }
        callback(
          new AppError({
            statusCode: 403,
            code: 'CORS_ORIGIN_DENIED',
            message: 'Origen de solicitud no autorizado.'
          })
        )
      },
      credentials: true
    })
  )

  app.use(express.json({ limit: '2mb' }))
  app.use(cookieParser())

  const apiRateLimiter = rateLimit({
    windowMs: apiRateLimitWindowMs,
    max: apiRateLimitMaxRequests,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      const payload: ApiErrorResponse = {
        ok: false,
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Demasiadas solicitudes en poco tiempo. Espera un momento e inténtalo de nuevo.'
        }
      }
      res.status(429).json(payload)
    }
  })

  app.use('/api', apiRateLimiter)

  app.get('/api/health', (_req, res) => {
    const payload: ApiSuccessResponse<HealthResponse> = {
      ok: true,
      data: {
        status: 'ok',
        version: getAppVersionString(),
        environment: config.appEnv,
        timestamp: new Date().toISOString()
      }
    }
    res.status(200).json(payload)
  })

  app.get('/api/catalog/meta', (_req, res) => {
    const catalog = loadStaticCatalogBundle()
    const distinctCategories = new Set(catalog.templates.map(item => item.category))

    const payload: ApiSuccessResponse<CatalogMetaResponse> = {
      ok: true,
      data: {
        backgrounds: catalog.backgrounds,
        stickers: catalog.stickers,
        changelog: catalog.changelog,
        templateCategoriesCount: distinctCategories.size,
        templatesCount: catalog.templates.length,
        plans: getAllPlanLimits()
      }
    }
    res.status(200).json(payload)
  })

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
