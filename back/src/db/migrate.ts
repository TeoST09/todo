import mysql from 'mysql2/promise'
import { loadAppConfig } from '@/config/env'
import { allMigrations } from '@/db/migrations/index'
import type { DatabaseConfig } from '@/types/config'
import type { MigrationRunResult } from '@/types/db'

const validDatabaseNamePattern = /^[a-zA-Z0-9_]+$/

const isDuplicateIndexError = (err: unknown): boolean => {
  if (typeof err !== 'object' || err === null) {
    return false
  }
  const dbErr = err as { code?: unknown; errno?: unknown }
  return dbErr.code === 'ER_DUP_KEYNAME' || dbErr.errno === 1061
}

const ensureDatabaseExists = async (dbConfig: DatabaseConfig): Promise<void> => {
  if (!validDatabaseNamePattern.test(dbConfig.database)) {
    throw new Error('Nombre de base de datos inválido para migración')
  }

  const bootstrapConnection = await mysql.createConnection({
    host: dbConfig.host,
    port: dbConfig.port,
    user: dbConfig.user,
    password: dbConfig.password,
    charset: 'utf8mb4',
    timezone: 'Z'
  })

  try {
    await bootstrapConnection.query(
      `CREATE DATABASE IF NOT EXISTS \`${dbConfig.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    )
  } finally {
    await bootstrapConnection.end()
  }
}

export const runMigrations = async (dbConfig?: DatabaseConfig): Promise<MigrationRunResult> => {
  const resolvedConfig = dbConfig ?? loadAppConfig().database
  await ensureDatabaseExists(resolvedConfig)

  const connection = await mysql.createConnection({
    host: resolvedConfig.host,
    port: resolvedConfig.port,
    user: resolvedConfig.user,
    password: resolvedConfig.password,
    database: resolvedConfig.database,
    namedPlaceholders: false,
    charset: 'utf8mb4',
    timezone: 'Z'
  })

  const applied: string[] = []
  const skipped: string[] = []

  try {
    await connection.execute(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
        id VARCHAR(120) NOT NULL,
        name VARCHAR(255) NOT NULL,
        applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    )

    const [rows] = await connection.execute<mysql.RowDataPacket[]>(
      'SELECT id, name, applied_at FROM schema_migrations ORDER BY id ASC'
    )
    const appliedIds = new Set(rows.map(row => String(row['id'])))

    for (const migration of allMigrations) {
      if (appliedIds.has(migration.id)) {
        skipped.push(migration.id)
        continue
      }

      for (const statement of migration.statements) {
        try {
          await connection.execute(statement)
        } catch (err: unknown) {
          if (
            statement.trimStart().toUpperCase().startsWith('CREATE INDEX ') &&
            isDuplicateIndexError(err)
          ) {
            continue
          }
          throw err
        }
      }

      await connection.execute('INSERT IGNORE INTO schema_migrations (id, name) VALUES (?, ?)', [
        migration.id,
        migration.name
      ])
      applied.push(migration.id)
    }

    return { applied, skipped }
  } finally {
    await connection.end()
  }
}

if (require.main === module) {
  runMigrations()
    .then(result => {
      console.info(
        `[migrate] Completado. Aplicadas: ${result.applied.length}, Omitidas: ${result.skipped.length}`
      )
      process.exit(0)
    })
    .catch((err: unknown) => {
      const reason = err instanceof Error ? err.message : 'Error desconocido'
      console.error(`[migrate] Error al ejecutar migraciones: ${reason}`)
      process.exit(1)
    })
}
