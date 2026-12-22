import { initialSchemaMigration } from '@/db/migrations/001_initial_schema'
import { scope04IndexesMigration } from '@/db/migrations/002_scope04_indexes'
import { scope14PerformanceIndexesMigration } from '@/db/migrations/003_scope14_performance_indexes'
import type { MigrationDefinition } from '@/types/db'

export const allMigrations: MigrationDefinition[] = [
  initialSchemaMigration,
  scope04IndexesMigration,
  scope14PerformanceIndexesMigration
]
