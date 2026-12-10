import type {
  BoardDetailResponse,
  BoardVisibility,
  DbBoardBackgroundType,
  ListColorKey,
  WorkspaceListItem
} from '@/types/workspace'

export type TemplateCategory =
  'project_management' | 'marketing' | 'sales' | 'software_development' | 'education' | 'personal'

export type TemplateCategoryFilter = TemplateCategory | 'all'

export interface TemplateSummaryItem {
  id: string
  source: 'system' | 'board'
  slug: string | null
  workspaceId: string | null
  category: TemplateCategory
  visibility: BoardVisibility
  title: string
  description: string | null
  backgroundType: DbBoardBackgroundType
  backgroundValue: string
  listsCount: number
  cardsCount: number
}

export interface TemplateGalleryResponse {
  templates: TemplateSummaryItem[]
  categories: TemplateCategory[]
}

export interface TemplatePreviewChecklistItem {
  title: string
  isCompleted: boolean
}

export interface TemplatePreviewChecklist {
  title: string
  items: TemplatePreviewChecklistItem[]
}

export interface TemplatePreviewCard {
  id: string
  title: string
  description: string | null
  labels: string[]
  checklists: TemplatePreviewChecklist[]
}

export interface TemplatePreviewList {
  id: string
  title: string
  colorKey: ListColorKey
  cards: TemplatePreviewCard[]
}

export interface TemplatePreviewLabel {
  name: string
  colorKey: string
}

export interface TemplatePreviewResponse {
  id: string
  source: 'system' | 'board'
  slug: string | null
  workspaceId: string | null
  category: TemplateCategory
  visibility: BoardVisibility
  title: string
  description: string | null
  backgroundType: DbBoardBackgroundType
  backgroundValue: string
  labels: TemplatePreviewLabel[]
  lists: TemplatePreviewList[]
}

export interface UseTemplateInput {
  templateId: string
  workspaceId: string
  title?: string
  visibility?: BoardVisibility
}

export interface UseTemplateResult {
  board: BoardDetailResponse
  sourceTemplateId: string
  createdCounts: {
    lists: number
    cards: number
    labels: number
    checklists: number
  }
}

export interface TemplatePreviewApiData {
  template: TemplatePreviewResponse
}

export interface TemplateListQuery {
  category?: TemplateCategoryFilter
  search?: string
}

export interface TemplatePreviewModalProps {
  open: boolean
  templateId: string | null
  workspaces: WorkspaceListItem[]
  onClose: () => void
  onBoardCreated: (boardId: string) => void
}
