import mysql from 'mysql2/promise'
import { loadAppConfig } from '@/config/env'
import type { DatabaseConfig } from '@/types/config'

let activePool: mysql.Pool | null = null

export const createPool = (dbConfig?: DatabaseConfig): mysql.Pool => {
  if (activePool) {
    return activePool
  }

  const resolvedConfig = dbConfig ?? loadAppConfig().database

  activePool = mysql.createPool({
    host: resolvedConfig.host,
    port: resolvedConfig.port,
    user: resolvedConfig.user,
    password: resolvedConfig.password,
    database: resolvedConfig.database,
    waitForConnections: true,
    connectionLimit: resolvedConfig.connectionLimit,
    queueLimit: 0,
    namedPlaceholders: false,
    charset: 'utf8mb4',
    timezone: 'Z',
    decimalNumbers: true
  })

  return activePool
}

export const getPool = (): mysql.Pool => {
  if (!activePool) {
    return createPool()
  }
  return activePool
}

export const closePool = async (): Promise<void> => {
  if (!activePool) {
    return
  }

  const poolToClose = activePool
  activePool = null
  await poolToClose.end()
}

export const pingDatabase = async (pool?: mysql.Pool): Promise<boolean> => {
  const targetPool = pool ?? getPool()
  const [rows] = await targetPool.query('SELECT 1 AS alive')
  return Array.isArray(rows) && rows.length > 0
}
