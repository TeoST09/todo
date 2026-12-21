import { createAsyncThunk, createSlice } from '@reduxjs/toolkit'
import { forceSignOut, logoutUser } from '@/store/slices/authSlice'
import type { ApiSuccessEnvelope } from '@/types/auth'
import type {
  AutomationRuleItem,
  AutomationSliceState,
  BoardAutomationsResponse,
  CreateAutomationRulePayload,
  DeleteAutomationRuleResult,
  FetchBoardAutomationsResult,
  RunAutomationResult,
  RunAutomationRulePayload,
  RunScheduledAutomationsPayload,
  RunScheduledAutomationsResult,
  UpdateAutomationRulePayload
} from '@/types/inboxPlannerAutomation'
import type { AutomationThunkConfig } from '@/types/store'
import { api, extractApiError, isRequestCanceled } from '@/utils/api'

const defaultErrorMessage = 'No pudimos sincronizar las automatizaciones del tablero.'

const initialState: AutomationSliceState = {
  boardId: null,
  rules: [],
  quota: null,
  recentRuns: [],
  loading: false,
  submitting: false,
  runningRuleId: null,
  error: null,
  requestId: null
}

export const fetchBoardAutomations = createAsyncThunk<
  FetchBoardAutomationsResult,
  string,
  AutomationThunkConfig
>('automation/fetchBoardAutomations', async (boardId, { rejectWithValue, signal }) => {
  try {
    const response = await api.get<ApiSuccessEnvelope<BoardAutomationsResponse>>(
      `/boards/${boardId}/automations`,
      { signal }
    )
    return { boardId, data: response.data.data }
  } catch (error) {
    if (isRequestCanceled(error)) {
      throw error
    }
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const createAutomationRule = createAsyncThunk<
  AutomationRuleItem,
  CreateAutomationRulePayload,
  AutomationThunkConfig
>('automation/createAutomationRule', async ({ boardId, input }, { rejectWithValue }) => {
  try {
    const response = await api.post<ApiSuccessEnvelope<AutomationRuleItem>>(
      `/boards/${boardId}/automations`,
      input
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const updateAutomationRule = createAsyncThunk<
  AutomationRuleItem,
  UpdateAutomationRulePayload,
  AutomationThunkConfig
>('automation/updateAutomationRule', async ({ ruleId, input }, { rejectWithValue }) => {
  try {
    const response = await api.patch<ApiSuccessEnvelope<AutomationRuleItem>>(
      `/automations/${ruleId}`,
      input
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const deleteAutomationRule = createAsyncThunk<
  DeleteAutomationRuleResult,
  string,
  AutomationThunkConfig
>('automation/deleteAutomationRule', async (ruleId, { rejectWithValue }) => {
  try {
    const response = await api.delete<ApiSuccessEnvelope<DeleteAutomationRuleResult>>(
      `/automations/${ruleId}`
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const runAutomationRule = createAsyncThunk<
  RunAutomationResult,
  RunAutomationRulePayload,
  AutomationThunkConfig
>('automation/runAutomationRule', async ({ ruleId, input }, { rejectWithValue }) => {
  try {
    const response = await api.post<ApiSuccessEnvelope<RunAutomationResult>>(
      `/automations/${ruleId}/run`,
      input ?? {}
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const runScheduledAutomations = createAsyncThunk<
  RunScheduledAutomationsResult,
  RunScheduledAutomationsPayload,
  AutomationThunkConfig
>('automation/runScheduledAutomations', async ({ boardId, input }, { rejectWithValue }) => {
  try {
    const response = await api.post<ApiSuccessEnvelope<RunScheduledAutomationsResult>>(
      `/boards/${boardId}/automations/run-scheduled`,
      input ?? {}
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

const automationSlice = createSlice({
  name: 'automation',
  initialState,
  reducers: {
    clearAutomationState: () => initialState
  },
  extraReducers: builder => {
    builder
      .addCase(fetchBoardAutomations.pending, (state, action) => {
        state.loading = true
        state.error = null
        state.requestId = action.meta.requestId
        if (state.boardId !== action.meta.arg) {
          state.boardId = null
          state.rules = []
          state.quota = null
          state.recentRuns = []
        }
      })
      .addCase(fetchBoardAutomations.fulfilled, (state, action) => {
        if (state.requestId !== action.meta.requestId) {
          return
        }
        state.loading = false
        state.requestId = null
        state.boardId = action.payload.boardId
        state.rules = Array.isArray(action.payload.data?.rules) ? action.payload.data.rules : []
        state.quota = action.payload.data?.quota ?? null
        state.recentRuns = Array.isArray(action.payload.data?.recentRuns)
          ? action.payload.data.recentRuns
          : []
      })
      .addCase(fetchBoardAutomations.rejected, (state, action) => {
        if (state.requestId !== action.meta.requestId) {
          return
        }
        state.loading = false
        state.requestId = null
        if (action.meta.aborted) {
          return
        }
        state.error = action.payload?.message ?? defaultErrorMessage
      })
      .addCase(createAutomationRule.pending, state => {
        state.submitting = true
        state.error = null
      })
      .addCase(createAutomationRule.fulfilled, (state, action) => {
        state.submitting = false
        state.rules = [action.payload, ...state.rules]
      })
      .addCase(createAutomationRule.rejected, (state, action) => {
        state.submitting = false
        state.error = action.payload?.message ?? defaultErrorMessage
      })
      .addCase(updateAutomationRule.pending, state => {
        state.submitting = true
        state.error = null
      })
      .addCase(updateAutomationRule.fulfilled, (state, action) => {
        state.submitting = false
        state.rules = state.rules.map(rule =>
          rule.id === action.payload.id ? action.payload : rule
        )
      })
      .addCase(updateAutomationRule.rejected, (state, action) => {
        state.submitting = false
        state.error = action.payload?.message ?? defaultErrorMessage
      })
      .addCase(deleteAutomationRule.pending, state => {
        state.submitting = true
        state.error = null
      })
      .addCase(deleteAutomationRule.fulfilled, (state, action) => {
        state.submitting = false
        state.rules = state.rules.filter(rule => rule.id !== action.payload.ruleId)
      })
      .addCase(deleteAutomationRule.rejected, (state, action) => {
        state.submitting = false
        state.error = action.payload?.message ?? defaultErrorMessage
      })
      .addCase(runAutomationRule.pending, (state, action) => {
        state.runningRuleId = action.meta.arg.ruleId
        state.error = null
      })
      .addCase(runAutomationRule.fulfilled, state => {
        state.runningRuleId = null
      })
      .addCase(runAutomationRule.rejected, (state, action) => {
        state.runningRuleId = null
        state.error = action.payload?.message ?? defaultErrorMessage
      })
      .addCase(runScheduledAutomations.pending, state => {
        state.submitting = true
        state.error = null
      })
      .addCase(runScheduledAutomations.fulfilled, state => {
        state.submitting = false
      })
      .addCase(runScheduledAutomations.rejected, (state, action) => {
        state.submitting = false
        state.error = action.payload?.message ?? defaultErrorMessage
      })
      .addCase(forceSignOut, () => initialState)
      .addCase(logoutUser.fulfilled, () => initialState)
  }
})

export const { clearAutomationState } = automationSlice.actions

export const automationReducer = automationSlice.reducer
