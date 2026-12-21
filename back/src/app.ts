import fs from 'node:fs/promises'
import cookieParser from 'cookie-parser'
import cors from 'cors'
import express, { type Express } from 'express'
import rateLimit from 'express-rate-limit'
import helmet from 'helmet'
import type { Pool } from 'mysql2/promise'
import { loadAppConfig } from '@/config/env'
import { errorHandler, notFoundHandler } from '@/middleware/errorHandler'
import { createAdminRouter } from '@/routes/adminRoutes'
import { createAuthRouter } from '@/routes/authRoutes'
import { createAutomationRouter } from '@/routes/automationRoutes'
import { createBoardRouter } from '@/routes/boardRoutes'
import { createCardExtrasRouter } from '@/routes/cardExtrasRoutes'
import { createCardRouter } from '@/routes/cardRoutes'
import { createImportExportRouter } from '@/routes/importExportRoutes'
import { createInboxRouter } from '@/routes/inboxRoutes'
import { createListRouter } from '@/routes/listRoutes'
import { createNotificationRouter } from '@/routes/notificationRoutes'
import { createPlannerRouter } from '@/routes/plannerRoutes'
import { createProfileRouter } from '@/routes/profileRoutes'
import { createSearchRouter } from '@/routes/searchRoutes'
import { createTemplateRouter } from '@/routes/templateRoutes'
import { createViewsRouter } from '@/routes/viewsRoutes'
import { createWorkspaceRouter } from '@/routes/workspaceRoutes'
import { resolveSafeBackgroundFile } from '@/services/boardService'
import { resolveSafeStickerFile } from '@/services/cardExtrasService'
import { getAllPlanLimits } from '@/services/planService'
import { resolveSafeAvatarFile } from '@/services/profileService'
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
const authRateLimitWindowMs = 15 * 60 * 1000
const authRateLimitMaxRequests = 25

export const createApp = (customConfig?: AppConfig, customPool?: Pool): Express => {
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

  const authRateLimiter = rateLimit({
    windowMs: authRateLimitWindowMs,
    max: authRateLimitMaxRequests,
    standardHeaders: true,
    legacyHeaders: false,
    skip: req => req.method === 'GET' && req.path === '/providers',
    handler: (_req, res) => {
      const payload: ApiErrorResponse = {
        ok: false,
        error: {
          code: 'AUTH_RATE_LIMIT_EXCEEDED',
          message: 'Demasiados intentos de autenticación. Espera unos minutos e inténtalo de nuevo.'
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

  app.use('/api/auth', authRateLimiter, createAuthRouter({ config, pool: customPool }))
  app.use('/api', createListRouter({ config, pool: customPool }))
  app.use('/api', createCardRouter({ config, pool: customPool }))
  app.use('/api', createCardExtrasRouter({ config, pool: customPool }))
  app.use('/api', createAutomationRouter({ config, pool: customPool }))
  app.use('/api', createSearchRouter({ config, pool: customPool }))
  app.use('/api', createViewsRouter({ config, pool: customPool }))
  app.use('/api', createImportExportRouter({ config, pool: customPool }))
  app.put('/api/me/password', authRateLimiter)
  app.put('/api/me/email', authRateLimiter)
  app.delete('/api/me', authRateLimiter)
  app.use('/api/me', createProfileRouter({ config, pool: customPool }))
  app.use('/api/workspaces', createWorkspaceRouter({ config, pool: customPool }))
  app.use('/api/boards', createBoardRouter({ config, pool: customPool }))
  app.use('/api/templates', createTemplateRouter({ config, pool: customPool }))
  app.use('/api/inbox', createInboxRouter({ config, pool: customPool }))
  app.use('/api/planner', createPlannerRouter({ config, pool: customPool }))
  app.use('/api/notifications', createNotificationRouter({ config, pool: customPool }))
  app.use('/api/admin', createAdminRouter({ config, pool: customPool }))

  app.get('/api/uploads/avatars/:filename', async (req, res, next) => {
    try {
      const rawFilename = String(req.params.filename ?? '')
      const resolved = resolveSafeAvatarFile(rawFilename, config.uploadDir)
      if (!resolved) {
        next(
          new AppError({
            statusCode: 404,
            code: 'AVATAR_NOT_FOUND',
            message: 'La imagen solicitada no fue encontrada.'
          })
        )
        return
      }

      try {
        await fs.access(resolved.filePath)
      } catch {
        next(
          new AppError({
            statusCode: 404,
            code: 'AVATAR_NOT_FOUND',
            message: 'La imagen solicitada no fue encontrada.'
          })
        )
        return
      }

      res.setHeader('Content-Type', resolved.contentType)
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cache-Control', 'public, max-age=86400')
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
      res.setHeader('Content-Disposition', 'inline')
      res.sendFile(resolved.filePath)
    } catch (err) {
      next(err)
    }
  })

  app.get('/api/uploads/backgrounds/:filename', async (req, res, next) => {
    try {
      const rawFilename = String(req.params.filename ?? '')
      const resolved = resolveSafeBackgroundFile(rawFilename, config.uploadDir)
      if (!resolved) {
        next(
          new AppError({
            statusCode: 404,
            code: 'BACKGROUND_NOT_FOUND',
            message: 'La imagen de fondo solicitada no fue encontrada.'
          })
        )
        return
      }

      try {
        await fs.access(resolved.filePath)
      } catch {
        next(
          new AppError({
            statusCode: 404,
            code: 'BACKGROUND_NOT_FOUND',
            message: 'La imagen de fondo solicitada no fue encontrada.'
          })
        )
        return
      }

      res.setHeader('Content-Type', resolved.contentType)
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cache-Control', 'public, max-age=86400')
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
      res.setHeader('Content-Disposition', 'inline')
      res.sendFile(resolved.filePath)
    } catch (err) {
      next(err)
    }
  })

  app.get('/api/uploads/stickers/:filename', async (req, res, next) => {
    try {
      const rawFilename = String(req.params.filename ?? '')
      const resolved = resolveSafeStickerFile(rawFilename, config.uploadDir)
      if (!resolved) {
        next(
          new AppError({
            statusCode: 404,
            code: 'STICKER_NOT_FOUND',
            message: 'El sticker solicitado no fue encontrado.'
          })
        )
        return
      }

      try {
        await fs.access(resolved.filePath)
      } catch {
        next(
          new AppError({
            statusCode: 404,
            code: 'STICKER_NOT_FOUND',
            message: 'El sticker solicitado no fue encontrado.'
          })
        )
        return
      }

      res.setHeader('Content-Type', resolved.contentType)
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cache-Control', 'public, max-age=86400')
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
      res.setHeader('Content-Disposition', 'inline')
      res.sendFile(resolved.filePath)
    } catch (err) {
      next(err)
    }
  })

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
