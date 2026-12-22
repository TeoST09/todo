import type { ServerResponse } from 'node:http'
import type { AppEnvironment } from '@/types/config'
import type { BackgroundSeedCatalog, ChangelogSeedItem, StickerSeedItem } from '@/types/db'
import type { PlanLimits, PlanTier } from '@/types/plan'

export interface ValidationFieldError {
  field: string
  message: string
}

export interface AppErrorOptions {
  statusCode?: number
  code?: string
  message: string
  details?: ValidationFieldError[]
  requiredPlan?: PlanTier
  latestCard?: unknown
  isOperational?: boolean
}

export interface ApiErrorBody {
  code: string
  message: string
  details?: ValidationFieldError[]
  requiredPlan?: PlanTier
  latestCard?: unknown
}

export interface ApiErrorResponse {
  ok: false
  error: ApiErrorBody
}

export interface ApiSuccessResponse<TData> {
  ok: true
  data: TData
}

export interface VersionInfo {
  major: number
  minor: number
  patch: number
}

export interface HealthResponse {
  status: 'ok'
  version: string
  environment: AppEnvironment
  timestamp: string
}

export interface CatalogMetaResponse {
  backgrounds: BackgroundSeedCatalog
  stickers: StickerSeedItem[]
  changelog: ChangelogSeedItem[]
  templateCategoriesCount: number
  templatesCount: number
  plans: PlanLimits[]
}

export interface ErrorLogger {
  error: (entry: ErrorLogEntry) => void
}

export interface ErrorLogEntry {
  code: string
  statusCode: number
  path: string
  method: string
  internalMessage: string
}

export interface InjectedHttpResponse {
  status: number
  bodyText: string
}

export type HttpResponseWriteFn = (...args: unknown[]) => boolean

export type HttpResponseEndFn = (...args: unknown[]) => ServerResponse
