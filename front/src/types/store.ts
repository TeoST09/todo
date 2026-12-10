import type { createAppStore } from '@/store/store'
import type { AuthSliceState } from '@/types/auth'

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
