import type { createAppStore } from '@/store/store'
import type { ApiErrorPayload, AuthSliceState } from '@/types/auth'
import type { CardDetailSliceState } from '@/types/cardDetail'
import type { AutomationSliceState, InboxPlannerSliceState } from '@/types/inboxPlannerAutomation'
import type { KanbanSliceState } from '@/types/kanban'
import type {
  RealtimeNotificationsSliceState,
  SettingsAdminSliceState
} from '@/types/realtimeAdminSettings'
import type { ViewsAndSearchSliceState } from '@/types/viewsAndSearch'
import type { WorkspaceSliceState } from '@/types/workspace'

export type AppStore = ReturnType<typeof createAppStore>

export type RootState = ReturnType<AppStore['getState']>

export type AppDispatch = AppStore['dispatch']

export interface ThunkRejectConfig {
  rejectValue: string
}

export interface AuthThunkConfig {
  state: { auth: AuthSliceState }
  rejectValue: string
}

export interface WorkspaceThunkConfig {
  state: {
    auth: AuthSliceState
    workspaces: WorkspaceSliceState
  }
  rejectValue: ApiErrorPayload
}

export interface KanbanThunkConfig {
  state: {
    auth: AuthSliceState
    workspaces: WorkspaceSliceState
    kanban: KanbanSliceState
  }
  rejectValue: ApiErrorPayload
}

export interface CardDetailThunkConfig {
  state: {
    auth: AuthSliceState
    workspaces: WorkspaceSliceState
    kanban: KanbanSliceState
    cardDetail: CardDetailSliceState
  }
  rejectValue: ApiErrorPayload
}

export interface ViewsAndSearchThunkConfig {
  state: {
    auth: AuthSliceState
    workspaces: WorkspaceSliceState
    viewsAndSearch: ViewsAndSearchSliceState
  }
  rejectValue: ApiErrorPayload
}

export interface InboxPlannerThunkConfig {
  state: {
    auth: AuthSliceState
    inboxPlanner: InboxPlannerSliceState
  }
  rejectValue: ApiErrorPayload
}

export interface AutomationThunkConfig {
  state: {
    auth: AuthSliceState
    automation: AutomationSliceState
  }
  rejectValue: ApiErrorPayload
}

export interface RealtimeNotificationsThunkConfig {
  state: {
    auth: AuthSliceState
    realtimeNotifications: RealtimeNotificationsSliceState
  }
  rejectValue: string
}

export interface SettingsAdminThunkConfig {
  state: {
    auth: AuthSliceState
    settingsAdmin: SettingsAdminSliceState
    workspaces: WorkspaceSliceState
  }
  rejectValue: string
}

export interface AbortableRequest {
  abort: () => void
}
