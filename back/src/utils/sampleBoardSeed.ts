import crypto from 'node:crypto'
import type { PoolConnection } from 'mysql2/promise'
import type { SampleBoardStarterCard, SampleBoardStarterList } from '@/types/board'
import type { SqlParamValue } from '@/types/workspace'
import { buildSlugBase } from '@/utils/security'

export const personalWorkspaceName = 'Espacio personal'
export const sampleBoardTitle = 'Primeros pasos'
export const defaultOnboardingGradient =
  'linear-gradient(135deg, #0f172a 0%, #1e3a8a 52%, #0284c7 100%)'

const sampleStarterLists: SampleBoardStarterList[] = [
  { title: 'Por hacer', colorKey: 'blue', position: 1000 },
  { title: 'En progreso', colorKey: 'amber', position: 2000 },
  { title: 'Completado', colorKey: 'emerald', position: 3000 }
]

const sampleStarterCards: SampleBoardStarterCard[] = [
  {
    listIndex: 0,
    title: 'Organiza tus primeras tareas',
    description:
      'Crea tarjetas nuevas, agrega fechas de vencimiento y divide objetivos grandes en checklists.',
    position: 1000
  },
  {
    listIndex: 0,
    title: 'Personaliza tu perfil y tema',
    description:
      'Desde la configuración de tu cuenta puedes ajustar idioma, tema claro u oscuro y notificaciones.',
    position: 2000
  },
  {
    listIndex: 1,
    title: 'Arrastra esta tarjeta al completar',
    description:
      'Mueve tarjetas entre listas para visualizar el avance de tu trabajo en tiempo real.',
    position: 1000
  }
]

// Crea el espacio de trabajo personal inicial con el usuario como propietario
export const createPersonalWorkspaceRecord = async (
  conn: PoolConnection,
  userId: string,
  fullName: string
): Promise<string> => {
  const workspaceId = crypto.randomUUID()
  const shortSuffix = crypto.randomBytes(3).toString('hex')
  const workspaceSlug = `${buildSlugBase(fullName)}-${shortSuffix}`

  await conn.execute(
    `INSERT INTO workspaces (
       id, name, slug, description, visibility, who_can_create_boards, plan_tier, owner_id, created_at, updated_at
     ) VALUES (?, ?, ?, ?, 'private', 'any_member', 'free', ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [
      workspaceId,
      personalWorkspaceName,
      workspaceSlug,
      'Tu espacio de trabajo personal para organizar tableros, tareas y metas.',
      userId
    ]
  )

  await conn.execute(
    `INSERT INTO workspace_members (workspace_id, user_id, role, joined_at)
     VALUES (?, ?, 'owner', UTC_TIMESTAMP(3))`,
    [workspaceId, userId]
  )

  return workspaceId
}

// Crea el tablero de ejemplo "Primeros pasos" con listas y tarjetas iniciales
export const createSampleBoardRecords = async (
  conn: PoolConnection,
  workspaceId: string,
  userId: string
): Promise<string> => {
  const boardId = crypto.randomUUID()

  await conn.execute(
    `INSERT INTO boards (
       id, workspace_id, title, description, visibility, background_type, background_value, created_by, created_at, updated_at
     ) VALUES (?, ?, ?, ?, 'workspace', 'gradient', ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [
      boardId,
      workspaceId,
      sampleBoardTitle,
      'Tablero de ejemplo para explorar listas, tarjetas y flujos de trabajo.',
      defaultOnboardingGradient,
      userId
    ]
  )

  await conn.execute(
    `INSERT INTO board_members (board_id, user_id, role, joined_at)
     VALUES (?, ?, 'admin', UTC_TIMESTAMP(3))`,
    [boardId, userId]
  )

  const listIds: string[] = []
  const listPlaceholders = sampleStarterLists
    .map(() => '(?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))')
    .join(', ')
  const listParams: SqlParamValue[] = []

  for (const starterList of sampleStarterLists) {
    const listId = crypto.randomUUID()
    listIds.push(listId)
    listParams.push(listId, boardId, starterList.title, starterList.position, starterList.colorKey)
  }

  await conn.execute(
    `INSERT INTO lists (id, board_id, title, position, color_key, created_at, updated_at)
     VALUES ${listPlaceholders}`,
    listParams
  )

  const cardPlaceholders = sampleStarterCards
    .map(() => '(?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))')
    .join(', ')
  const cardParams: SqlParamValue[] = []

  for (const starterCard of sampleStarterCards) {
    const targetListId = listIds[starterCard.listIndex] ?? listIds[0]
    cardParams.push(
      crypto.randomUUID(),
      boardId,
      targetListId,
      starterCard.title,
      starterCard.description,
      starterCard.position,
      userId
    )
  }

  await conn.execute(
    `INSERT INTO cards (id, board_id, list_id, title, description, position, created_by, created_at, updated_at)
     VALUES ${cardPlaceholders}`,
    cardParams
  )

  return boardId
}
