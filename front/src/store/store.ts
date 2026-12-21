import { configureStore } from '@reduxjs/toolkit'
import { authReducer } from '@/store/slices/authSlice'
import { automationReducer } from '@/store/slices/automationSlice'
import { cardDetailReducer } from '@/store/slices/cardDetailSlice'
import { inboxPlannerReducer } from '@/store/slices/inboxPlannerSlice'
import { kanbanReducer } from '@/store/slices/kanbanSlice'
import { realtimeNotificationsReducer } from '@/store/slices/realtimeNotificationsSlice'
import { settingsAdminReducer } from '@/store/slices/settingsAdminSlice'
import { uiReducer } from '@/store/slices/uiSlice'
import { viewsAndSearchReducer } from '@/store/slices/viewsAndSearchSlice'
import { workspaceReducer } from '@/store/slices/workspaceSlice'

export const createAppStore = () => {
  return configureStore({
    reducer: {
      ui: uiReducer,
      auth: authReducer,
      workspaces: workspaceReducer,
      kanban: kanbanReducer,
      cardDetail: cardDetailReducer,
      viewsAndSearch: viewsAndSearchReducer,
      inboxPlanner: inboxPlannerReducer,
      automation: automationReducer,
      realtimeNotifications: realtimeNotificationsReducer,
      settingsAdmin: settingsAdminReducer
    }
  })
}

export const store = createAppStore()
