import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit'
import { disconnectBoardSocket } from '@/realtime/boardSocketClient'
import { hydrateUiFromProfile, resetUiPreferences } from '@/store/slices/uiSlice'
import type {
  ApiSuccessEnvelope,
  AuthProvidersState,
  AuthResponse,
  AuthSliceState,
  GoogleLoginPayload,
  LoginPayload,
  LogoutResponse,
  RegisterPayload,
  UserProfile
} from '@/types/auth'
import type { AuthThunkConfig, ThunkRejectConfig } from '@/types/store'
import { api, extractApiError } from '@/utils/api'
import { clearUserUiStorage } from '@/utils/storage'

const defaultErrorMessage =
  'No pudimos completar la solicitud. Intenta nuevamente en unos momentos.'

const initialState: AuthSliceState = {
  user: null,
  providers: {
    emailPassword: true,
    googleEnabled: false
  },
  providersLoaded: false,
  providersLoading: false,
  initialized: false,
  loading: false,
  submitting: false,
  error: null
}

export const fetchAuthProviders = createAsyncThunk<AuthProvidersState, void, AuthThunkConfig>(
  'auth/fetchProviders',
  async (_, { rejectWithValue }) => {
    try {
      const response = await api.get<ApiSuccessEnvelope<AuthProvidersState>>('/auth/providers')
      return response.data.data
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
    }
  },
  {
    condition: (_, { getState }) => {
      const { providersLoaded, providersLoading } = getState().auth
      return !providersLoaded && !providersLoading
    }
  }
)

export const fetchCurrentUser = createAsyncThunk<UserProfile | null, void, AuthThunkConfig>(
  'auth/fetchCurrentUser',
  async (_, { dispatch, rejectWithValue }) => {
    try {
      const response = await api.get<ApiSuccessEnvelope<UserProfile>>('/me')
      const profile = response.data.data
      dispatch(hydrateUiFromProfile(profile))
      return profile
    } catch (error) {
      const parsedError = extractApiError(error, defaultErrorMessage)
      if (parsedError.statusCode === 401) {
        return null
      }
      return rejectWithValue(parsedError.message)
    }
  },
  {
    condition: (_, { getState }) => {
      const { initialized, loading } = getState().auth
      return !initialized && !loading
    }
  }
)

export const loginUser = createAsyncThunk<UserProfile, LoginPayload, ThunkRejectConfig>(
  'auth/loginUser',
  async (payload, { dispatch, rejectWithValue }) => {
    try {
      const response = await api.post<ApiSuccessEnvelope<AuthResponse>>('/auth/login', payload)
      const profile = response.data.data.user
      dispatch(hydrateUiFromProfile(profile))
      return profile
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
    }
  }
)

export const registerUser = createAsyncThunk<UserProfile, RegisterPayload, ThunkRejectConfig>(
  'auth/registerUser',
  async (payload, { dispatch, rejectWithValue }) => {
    try {
      const response = await api.post<ApiSuccessEnvelope<AuthResponse>>('/auth/register', payload)
      const profile = response.data.data.user
      dispatch(hydrateUiFromProfile(profile))
      return profile
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
    }
  }
)

export const loginWithGoogle = createAsyncThunk<UserProfile, GoogleLoginPayload, ThunkRejectConfig>(
  'auth/loginWithGoogle',
  async (payload, { dispatch, rejectWithValue }) => {
    try {
      const response = await api.post<ApiSuccessEnvelope<AuthResponse>>('/auth/google', payload)
      const profile = response.data.data.user
      dispatch(hydrateUiFromProfile(profile))
      return profile
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
    }
  }
)

export const logoutUser = createAsyncThunk<void, void>(
  'auth/logoutUser',
  async (_, { dispatch }) => {
    try {
      await api.post<ApiSuccessEnvelope<LogoutResponse>>('/auth/logout')
    } catch {
      // Limpiar sesión local incluso si la sesión en servidor ya expiró
    } finally {
      disconnectBoardSocket()
      clearUserUiStorage()
      dispatch(resetUiPreferences())
    }
  }
)

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    clearAuthError: state => {
      state.error = null
    },
    setAuthUser: (state, action: PayloadAction<UserProfile>) => {
      state.user = action.payload
      state.initialized = true
      state.error = null
    },
    forceSignOut: state => {
      if (state.user) {
        clearUserUiStorage()
      }
      state.user = null
      state.initialized = true
      state.loading = false
      state.submitting = false
    }
  },
  extraReducers: builder => {
    builder
      .addCase(fetchAuthProviders.pending, state => {
        state.providersLoading = true
      })
      .addCase(fetchAuthProviders.fulfilled, (state, action) => {
        state.providers = action.payload
        state.providersLoaded = true
        state.providersLoading = false
      })
      .addCase(fetchAuthProviders.rejected, state => {
        state.providersLoaded = true
        state.providersLoading = false
      })
      .addCase(fetchCurrentUser.pending, state => {
        state.loading = true
      })
      .addCase(fetchCurrentUser.fulfilled, (state, action) => {
        state.user = action.payload
        state.loading = false
        state.initialized = true
        state.error = null
      })
      .addCase(fetchCurrentUser.rejected, state => {
        state.user = null
        state.loading = false
        state.initialized = true
      })
      .addCase(loginUser.pending, state => {
        state.submitting = true
        state.error = null
      })
      .addCase(loginUser.fulfilled, (state, action) => {
        state.user = action.payload
        state.submitting = false
        state.initialized = true
        state.error = null
      })
      .addCase(loginUser.rejected, (state, action) => {
        state.submitting = false
        state.error = action.payload ?? defaultErrorMessage
      })
      .addCase(registerUser.pending, state => {
        state.submitting = true
        state.error = null
      })
      .addCase(registerUser.fulfilled, (state, action) => {
        state.user = action.payload
        state.submitting = false
        state.initialized = true
        state.error = null
      })
      .addCase(registerUser.rejected, (state, action) => {
        state.submitting = false
        state.error = action.payload ?? defaultErrorMessage
      })
      .addCase(loginWithGoogle.pending, state => {
        state.submitting = true
        state.error = null
      })
      .addCase(loginWithGoogle.fulfilled, (state, action) => {
        state.user = action.payload
        state.submitting = false
        state.initialized = true
        state.error = null
      })
      .addCase(loginWithGoogle.rejected, (state, action) => {
        state.submitting = false
        state.error = action.payload ?? defaultErrorMessage
      })
      .addCase(logoutUser.pending, state => {
        state.submitting = true
      })
      .addCase(logoutUser.fulfilled, state => {
        state.user = null
        state.submitting = false
        state.initialized = true
        state.error = null
      })
      .addCase(logoutUser.rejected, state => {
        state.user = null
        state.submitting = false
        state.initialized = true
      })
  }
})

export const { clearAuthError, forceSignOut, setAuthUser } = authSlice.actions

export const authReducer = authSlice.reducer
