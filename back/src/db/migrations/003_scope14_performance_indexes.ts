import type { MigrationDefinition } from '@/types/db'

// Índices compuestos de rendimiento para consultas de tarjetas, notificaciones e inbox
export const scope14PerformanceIndexesMigration: MigrationDefinition = {
  id: '003_scope14_performance_indexes',
  name: 'scope14_performance_indexes',
  statements: [
    'CREATE INDEX idx_cards_board_arch_pos ON cards (board_id, is_archived, position)',
    'CREATE INDEX idx_notifications_user_created ON notifications (user_id, created_at)',
    'CREATE INDEX idx_inbox_items_user_pos ON inbox_items (user_id, position)'
  ]
}
