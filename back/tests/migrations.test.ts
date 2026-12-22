import { describe, expect, it } from 'vitest'
import { initialSchemaMigration } from '@/db/migrations/001_initial_schema'
import { scope04IndexesMigration } from '@/db/migrations/002_scope04_indexes'
import { allMigrations } from '@/db/migrations/index'
import { loadStaticCatalogBundle } from '@/utils/jsonLoader'

const expectedTables: string[] = [
  'schema_migrations',
  'users',
  'user_sessions',
  'password_reset_tokens',
  'workspaces',
  'workspace_members',
  'workspace_invitations',
  'board_collections',
  'boards',
  'board_members',
  'board_stars',
  'lists',
  'cards',
  'card_mirrors',
  'labels',
  'card_labels',
  'card_members',
  'checklists',
  'checklist_items',
  'attachments',
  'comments',
  'comment_reactions',
  'card_votes',
  'custom_field_definitions',
  'custom_field_values',
  'stickers',
  'card_stickers',
  'automation_rules',
  'automation_runs',
  'inbox_items',
  'planner_focus_blocks',
  'planner_block_cards',
  'watchers',
  'muted_entities',
  'notifications',
  'notification_preferences',
  'activity_logs',
  'saved_searches',
  'admin_audit_logs',
  'changelog_entries',
  'outbound_emails'
]

const countChar = (input: string, target: string): number =>
  input.split('').filter(char => char === target).length

describe('database migrations and static catalogs', () => {
  it('registra la migracion inicial con las 41 tablas idempotentes requeridas', () => {
    expect(allMigrations).toContain(initialSchemaMigration)
    expect(initialSchemaMigration.statements).toHaveLength(expectedTables.length)

    const declaredTables: string[] = []

    for (const statement of initialSchemaMigration.statements) {
      expect(statement.trim().startsWith('CREATE TABLE IF NOT EXISTS ')).toBe(true)
      expect(statement.includes('ENGINE=InnoDB')).toBe(true)
      expect(statement.includes('utf8mb4')).toBe(true)
      expect(statement.trim().endsWith(';')).toBe(false)
      expect(countChar(statement, '(')).toBe(countChar(statement, ')'))

      const match = /^CREATE TABLE IF NOT EXISTS\s+([a-z0-9_]+)/i.exec(statement.trim())
      expect(match).not.toBeNull()
      if (match) {
        declaredTables.push(match[1])
      }
    }

    expect(declaredTables).toEqual(expectedTables)
  })

  it('mantiene integridad referencial en orden topologico de llaves foraneas', () => {
    const seenTables = new Set<string>()

    for (const statement of initialSchemaMigration.statements) {
      const tableMatch = /^CREATE TABLE IF NOT EXISTS\s+([a-z0-9_]+)/i.exec(statement.trim())
      const currentTable = tableMatch ? tableMatch[1] : ''
      const refMatches = statement.matchAll(/REFERENCES\s+([a-z0-9_]+)\s*\(/gi)

      for (const refMatch of refMatches) {
        const referencedTable = refMatch[1]
        expect(seenTables.has(referencedTable)).toBe(true)
      }

      seenTables.add(currentTable)
    }
  })

  it('registra la migracion 002_scope04_indexes con indices compuestos validos sin punto y coma', () => {
    expect(allMigrations).toContain(initialSchemaMigration)
    expect(allMigrations).toContain(scope04IndexesMigration)
    expect(scope04IndexesMigration.id).toBe('002_scope04_indexes')
    expect(scope04IndexesMigration.statements).toEqual([
      'CREATE INDEX idx_boards_closed_at ON boards (is_closed, closed_at, updated_at)',
      'CREATE INDEX idx_lists_board_archived ON lists (board_id, is_archived, archived_at)',
      'CREATE INDEX idx_cards_board_archived ON cards (board_id, is_archived, archived_at)'
    ])

    for (const statement of scope04IndexesMigration.statements) {
      expect(statement.trim().endsWith(';')).toBe(false)
      expect(countChar(statement, '(')).toBe(countChar(statement, ')'))
    }
  })

  it('provee catalogos internos completos sin URLs externas ni referencias a IA', () => {
    const bundle = loadStaticCatalogBundle()
    const categories = new Set(bundle.templates.map(template => template.category))

    expect(categories).toEqual(
      new Set([
        'project_management',
        'marketing',
        'sales',
        'software_development',
        'education',
        'personal'
      ])
    )
    expect(bundle.stickers.length).toBeGreaterThanOrEqual(10)
    expect(bundle.backgrounds.solids.length).toBeGreaterThanOrEqual(5)
    expect(bundle.backgrounds.gradients.length).toBeGreaterThanOrEqual(4)
    expect(bundle.backgrounds.patterns.length).toBeGreaterThanOrEqual(3)
    expect(bundle.changelog.length).toBeGreaterThanOrEqual(1)

    const serializedCatalog = JSON.stringify(bundle).replaceAll('http://www.w3.org/2000/svg', '')
    expect(serializedCatalog).not.toMatch(/https?:\/\//i)
    expect(serializedCatalog).not.toMatch(/\b(openai|chatgpt|gemini|claude|giphy)\b/i)
    for (const sticker of bundle.stickers) {
      expect(sticker.assetUrl.startsWith('data:image/svg+xml,')).toBe(true)
    }
  })
})
