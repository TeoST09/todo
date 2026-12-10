import type { MigrationDefinition } from '@/types/db'

// Índices compuestos de soporte para consultas paginadas de tableros cerrados y elementos archivados
export const scope04IndexesMigration: MigrationDefinition = {
  id: '002_scope04_indexes',
  name: 'scope04_closed_and_archived_indexes',
  statements: [
    'CREATE INDEX idx_boards_closed_at ON boards (is_closed, closed_at, updated_at)',
    'CREATE INDEX idx_lists_board_archived ON lists (board_id, is_archived, archived_at)',
    'CREATE INDEX idx_cards_board_archived ON cards (board_id, is_archived, archived_at)'
  ]
}
