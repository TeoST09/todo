import type { AppErrorOptions, ValidationFieldError } from '@/types/api'

export class AppError extends Error {
  public readonly statusCode: number
  public readonly code: string
  public readonly details?: ValidationFieldError[]
  public readonly isOperational: boolean

  constructor(options: AppErrorOptions) {
    super(options.message)
    this.name = 'AppError'
    this.statusCode = options.statusCode ?? 400
    this.code = options.code ?? 'BUSINESS_ERROR'
    this.details = options.details
    this.isOperational = options.isOperational ?? true
    Object.setPrototypeOf(this, new.target.prototype)
  }
}
