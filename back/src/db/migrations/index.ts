import { initialSchemaMigration } from '@/db/migrations/001_initial_schema'
import type { MigrationDefinition } from '@/types/db'

export const allMigrations: MigrationDefinition[] = [initialSchemaMigration]
