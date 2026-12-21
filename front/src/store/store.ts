import { configureStore } from '@reduxjs/toolkit'
import { authReducer } from '@/store/slices/authSlice'
import { cardDetailReducer } from '@/store/slices/cardDetailSlice'
import { kanbanReducer } from '@/store/slices/kanbanSlice'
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
      viewsAndSearch: viewsAndSearchReducer
    }
  })
}

export const store = createAppStore()
