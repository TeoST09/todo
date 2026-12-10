import { configureStore } from '@reduxjs/toolkit'
import { authReducer } from '@/store/slices/authSlice'
import { uiReducer } from '@/store/slices/uiSlice'
import { workspaceReducer } from '@/store/slices/workspaceSlice'

export const createAppStore = () => {
  return configureStore({
    reducer: {
      ui: uiReducer,
      auth: authReducer,
      workspaces: workspaceReducer
    }
  })
}

export const store = createAppStore()
