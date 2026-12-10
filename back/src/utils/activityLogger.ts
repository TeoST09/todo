import crypto from 'node:crypto'
import { getPool } from '@/db/pool'
import type { ActivityLogInput, QueryExecutor } from '@/types/workspace'

export const recordActivityLog = async (
  input: ActivityLogInput,
  executor?: QueryExecutor
): Promise<string> => {
  const db = executor ?? getPool()
  const activityId = crypto.randomUUID()
  const metadataJson = input.metadata ? JSON.stringify(input.metadata) : null
  const undoPayloadJson = input.undoPayload ? JSON.stringify(input.undoPayload) : null

  await db.execute(
    `INSERT INTO activity_logs (
       id,
       workspace_id,
       board_id,
       card_id,
       actor_id,
       action_type,
       summary,
       metadata_json,
       undo_payload_json,
       created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
    [
      activityId,
      input.workspaceId,
      input.boardId ?? null,
      input.cardId ?? null,
      input.actorId ?? null,
      input.actionType,
      input.summary.slice(0, 500),
      metadataJson,
      undoPayloadJson
    ]
  )

  return activityId
}
