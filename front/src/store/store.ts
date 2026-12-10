import { configureStore } from '@reduxjs/toolkit'
import { authReducer } from '@/store/slices/authSlice'
import { uiReducer } from '@/store/slices/uiSlice'

export const createAppStore = () => {
  return configureStore({
    reducer: {
      ui: uiReducer,
      auth: authReducer
    }
  })
}

export const store = createAppStore()
