import type { BoardFullResponse } from '@/types/kanban'
import type { BoardDetailResponse } from '@/types/workspace'

export interface OfflineBoardSnapshotEntry {
  boardId: string
  savedAt: string
  full: BoardFullResponse
  detail: BoardDetailResponse | null
}

export interface StoredOfflineBoardsMap {
  userId: string
  items: OfflineBoardSnapshotEntry[]
}

export interface StoredOnboardingDismissed {
  userId: string
  dismissed: boolean
}

export interface SampleBoardEnsureResult {
  board: BoardDetailResponse
  created: boolean
}

export interface OnboardingTourStepItem {
  id: string
  titleKey: string
  descriptionKey: string
  badgeKey: string
  highlightsKeys: string[]
}

export interface OnboardingTourModalProps {
  open: boolean
  onClose: () => void
  onBoardOpened?: (boardId: string) => void
}
