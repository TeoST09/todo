import type { BoardFullResponse, BoardRecordSummary } from '@/types/kanban'
import type {
  OfflineBoardSnapshotEntry,
  StoredOfflineBoardsMap
} from '@/types/offlineAndOnboarding'
import type { BoardDetailResponse, BoardMemberItem } from '@/types/workspace'
import { readUiStorage, writeUiStorage } from '@/utils/storage'

const maxOfflineBoards = 5
const maxOfflineCachePayloadChars = 750000

const sanitizeBoardSummaryForCache = (board: BoardRecordSummary): BoardRecordSummary => ({
  id: board.id,
  workspaceId: board.workspaceId,
  collectionId: board.collectionId ?? null,
  title: board.title,
  description: board.description ?? null,
  visibility: board.visibility,
  publicShareToken: null,
  backgroundType: board.backgroundType,
  backgroundValue: board.backgroundValue,
  isClosed: Boolean(board.isClosed),
  closedAt: board.closedAt ?? null,
  isTemplate: Boolean(board.isTemplate),
  templateCategory: board.templateCategory ?? null,
  templateVisibility: board.templateVisibility ?? null,
  settings: {
    allowCommentsScope: board.settings.allowCommentsScope,
    allowMembersScope: board.settings.allowMembersScope,
    allowInvitationsScope: board.settings.allowInvitationsScope,
    showCardCovers: Boolean(board.settings.showCardCovers),
    votingEnabled: Boolean(board.settings.votingEnabled)
  },
  createdBy: board.createdBy ?? null,
  createdAt: board.createdAt,
  updatedAt: board.updatedAt
})

const sanitizeBoardMembersForCache = (members: BoardMemberItem[]): BoardMemberItem[] =>
  members.map(member => ({
    userId: member.userId,
    username: member.username,
    fullName: member.fullName,
    avatarUrl: member.avatarUrl ?? null,
    role: member.role,
    joinedAt: member.joinedAt
  }))

const sanitizeBoardFullForCache = (full: BoardFullResponse): BoardFullResponse => ({
  board: sanitizeBoardSummaryForCache(full.board),
  workspace: {
    id: full.workspace.id,
    name: full.workspace.name,
    slug: full.workspace.slug,
    planTier: full.workspace.planTier,
    previousPlanTier: full.workspace.previousPlanTier ?? null
  },
  effectiveRole: full.effectiveRole,
  readOnly: true,
  canWrite: false,
  canManageBoard: false,
  customFieldsReadOnly: true,
  lists: Array.isArray(full.lists) ? full.lists : [],
  labels: Array.isArray(full.labels) ? full.labels : [],
  customFields: Array.isArray(full.customFields) ? full.customFields : []
})

const sanitizeBoardDetailForCache = (
  detail: BoardDetailResponse | null
): BoardDetailResponse | null => {
  if (!detail) {
    return null
  }
  return {
    id: detail.id,
    workspaceId: detail.workspaceId,
    workspaceName: detail.workspaceName,
    collectionId: detail.collectionId ?? null,
    title: detail.title,
    description: detail.description ?? null,
    visibility: detail.visibility,
    publicShareToken: null,
    backgroundType: detail.backgroundType,
    backgroundValue: detail.backgroundValue,
    isClosed: Boolean(detail.isClosed),
    closedAt: detail.closedAt ?? null,
    isTemplate: Boolean(detail.isTemplate),
    templateCategory: detail.templateCategory ?? null,
    templateVisibility: detail.templateVisibility ?? null,
    settings: {
      allowCommentsScope: detail.settings.allowCommentsScope,
      allowMembersScope: detail.settings.allowMembersScope,
      allowInvitationsScope: detail.settings.allowInvitationsScope,
      showCardCovers: Boolean(detail.settings.showCardCovers),
      votingEnabled: Boolean(detail.settings.votingEnabled)
    },
    effectiveRole: detail.effectiveRole,
    readOnly: true,
    canWrite: false,
    canManageBoard: false,
    isStarred: Boolean(detail.isStarred),
    isWatching: Boolean(detail.isWatching),
    isMuted: Boolean(detail.isMuted),
    members: sanitizeBoardMembersForCache(Array.isArray(detail.members) ? detail.members : []),
    admins: sanitizeBoardMembersForCache(Array.isArray(detail.admins) ? detail.admins : []),
    labels: Array.isArray(detail.labels) ? detail.labels : [],
    createdBy: detail.createdBy ?? null,
    createdAt: detail.createdAt,
    updatedAt: detail.updatedAt
  }
}

const isValidSnapshotEntry = (entry: unknown): entry is OfflineBoardSnapshotEntry => {
  if (!entry || typeof entry !== 'object') {
    return false
  }
  const candidate = entry as OfflineBoardSnapshotEntry
  return (
    typeof candidate.boardId === 'string' &&
    candidate.boardId.length > 0 &&
    typeof candidate.savedAt === 'string' &&
    Boolean(candidate.full?.board?.id) &&
    Boolean(candidate.full?.workspace?.id) &&
    Array.isArray(candidate.full?.lists)
  )
}

export const listOfflineBoardSnapshots = (
  userId: string | null | undefined
): OfflineBoardSnapshotEntry[] => {
  if (!userId) {
    return []
  }

  const stored = readUiStorage<StoredOfflineBoardsMap | null>('offlineBoards', null)
  if (!stored || stored.userId !== userId || !Array.isArray(stored.items)) {
    return []
  }

  return stored.items.filter(isValidSnapshotEntry)
}

export const readOfflineBoardSnapshot = (
  userId: string | null | undefined,
  boardId: string | null | undefined
): OfflineBoardSnapshotEntry | null => {
  if (!userId || !boardId) {
    return null
  }

  const entries = listOfflineBoardSnapshots(userId)
  return entries.find(entry => entry.boardId === boardId) ?? null
}

// Conserva hasta 5 tableros recientes por usuario sin datos sensibles y con cota de tamaño
export const saveOfflineBoardSnapshot = (
  userId: string | null | undefined,
  full: BoardFullResponse,
  detail: BoardDetailResponse | null
): OfflineBoardSnapshotEntry | null => {
  if (!userId || !full?.board?.id) {
    return null
  }

  const sanitizedEntry: OfflineBoardSnapshotEntry = {
    boardId: full.board.id,
    savedAt: new Date().toISOString(),
    full: sanitizeBoardFullForCache(full),
    detail: sanitizeBoardDetailForCache(detail)
  }

  const existingEntries = listOfflineBoardSnapshots(userId).filter(
    item => item.boardId !== sanitizedEntry.boardId
  )
  const nextItems = [sanitizedEntry, ...existingEntries].slice(0, maxOfflineBoards)

  while (nextItems.length > 1) {
    const candidatePayload: StoredOfflineBoardsMap = {
      userId,
      items: nextItems
    }
    if (JSON.stringify(candidatePayload).length <= maxOfflineCachePayloadChars) {
      break
    }
    nextItems.pop()
  }

  const finalPayload: StoredOfflineBoardsMap = {
    userId,
    items: nextItems
  }

  if (JSON.stringify(finalPayload).length > maxOfflineCachePayloadChars) {
    return null
  }

  const persisted = writeUiStorage('offlineBoards', finalPayload)
  return persisted ? sanitizedEntry : null
}
