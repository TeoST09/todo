import axios, { AxiosError } from 'axios'
import type { ApiErrorEnvelope, ApiErrorPayload } from '@/types/auth'
import { frontendConfig } from '@/utils/env'

const requestTimeoutMs = 15000

const publicAuthPaths = [
  '/auth/login',
  '/auth/register',
  '/auth/google',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/providers'
]

let unauthorizedHandler: (() => void) | null = null

export const registerUnauthorizedHandler = (handler: (() => void) | null): void => {
  unauthorizedHandler = handler
}

export const api = axios.create({
  baseURL: frontendConfig.apiUrl,
  withCredentials: true,
  timeout: requestTimeoutMs,
  headers: {
    'Content-Type': 'application/json'
  }
})

api.interceptors.response.use(
  response => response,
  (error: AxiosError<ApiErrorEnvelope>) => {
    const statusCode = error.response?.status
    const requestUrl = error.config?.url ?? ''
    const isPublicAuthCall = publicAuthPaths.some(path => requestUrl.includes(path))

    if (statusCode === 401 && !isPublicAuthCall && unauthorizedHandler) {
      unauthorizedHandler()
    }

    return Promise.reject(error)
  }
)

export const isRequestCanceled = (error: unknown): boolean => {
  if (axios.isCancel(error)) {
    return true
  }
  if (axios.isAxiosError(error) && error.code === 'ERR_CANCELED') {
    return true
  }
  return error instanceof DOMException && error.name === 'AbortError'
}

export const isNetworkOfflineError = (error: unknown): boolean => {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true
  }
  if (axios.isAxiosError(error)) {
    return !error.response && error.code !== 'ERR_CANCELED'
  }
  return false
}

export const extractApiError = (error: unknown, fallbackMessage: string): ApiErrorPayload => {
  if (axios.isAxiosError<ApiErrorEnvelope>(error)) {
    const statusCode = error.response?.status
    const envelopeError = error.response?.data?.error

    if (
      envelopeError &&
      typeof envelopeError.message === 'string' &&
      envelopeError.message.trim()
    ) {
      return {
        code: envelopeError.code || 'REQUEST_FAILED',
        message: envelopeError.message,
        statusCode,
        details: envelopeError.details,
        requiredPlan: envelopeError.requiredPlan,
        latestCard: envelopeError.latestCard
      }
    }

    if (!error.response) {
      return {
        code: 'NETWORK_ERROR',
        message: fallbackMessage,
        statusCode: 0
      }
    }

    return {
      code: 'REQUEST_FAILED',
      message: fallbackMessage,
      statusCode
    }
  }

  return {
    code: 'UNEXPECTED_ERROR',
    message: fallbackMessage
  }
}
