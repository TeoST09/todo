import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit'
import { forceSignOut, logoutUser } from '@/store/slices/authSlice'
import type { ApiSuccessEnvelope } from '@/types/auth'
import type {
  CreateInboxItemInput,
  CreatePlannerBlockInput,
  DeleteInboxItemResult,
  DeletePlannerBlockResult,
  InboxItemSummary,
  InboxListResponse,
  InboxPlannerSliceState,
  LinkPlannerBlockPayload,
  MoveInboxToBoardPayload,
  MoveInboxToBoardResult,
  PlannerFocusBlockItem,
  PlannerOverviewResponse,
  PlannerQueryInput,
  UnlinkPlannerBlockPayload,
  UnlinkPlannerBlockResult,
  UpdateInboxItemPayload,
  UpdatePlannerBlockPayload,
  UpdatePlannerDueCardDonePayload
} from '@/types/inboxPlannerAutomation'
import type { InboxPlannerThunkConfig } from '@/types/store'
import { api, extractApiError, isRequestCanceled } from '@/utils/api'

const defaultErrorMessage = 'No pudimos sincronizar la bandeja de entrada o el planificador.'

const initialState: InboxPlannerSliceState = {
  inboxItems: [],
  inboxLoading: false,
  inboxSubmitting: false,
  inboxError: null,
  inboxRequestId: null,
  plannerOverview: null,
  plannerLoading: false,
  plannerSubmitting: false,
  plannerError: null,
  plannerRequestId: null
}

const sortFocusBlocks = (blocks: PlannerFocusBlockItem[]): PlannerFocusBlockItem[] =>
  [...blocks].sort((a, b) => a.startAt.localeCompare(b.startAt))

export const fetchInboxItems = createAsyncThunk<InboxListResponse, void, InboxPlannerThunkConfig>(
  'inboxPlanner/fetchInboxItems',
  async (_, { rejectWithValue, signal }) => {
    try {
      const response = await api.get<ApiSuccessEnvelope<InboxListResponse>>('/inbox', { signal })
      return response.data.data
    } catch (error) {
      if (isRequestCanceled(error)) {
        throw error
      }
      return rejectWithValue(extractApiError(error, defaultErrorMessage))
    }
  }
)

export const createInboxItem = createAsyncThunk<
  InboxItemSummary,
  CreateInboxItemInput,
  InboxPlannerThunkConfig
>('inboxPlanner/createInboxItem', async (input, { rejectWithValue }) => {
  try {
    const response = await api.post<ApiSuccessEnvelope<InboxItemSummary>>('/inbox', input)
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const updateInboxItem = createAsyncThunk<
  InboxItemSummary,
  UpdateInboxItemPayload,
  InboxPlannerThunkConfig
>('inboxPlanner/updateInboxItem', async ({ itemId, input }, { rejectWithValue }) => {
  try {
    const response = await api.patch<ApiSuccessEnvelope<InboxItemSummary>>(
      `/inbox/${itemId}`,
      input
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const deleteInboxItem = createAsyncThunk<
  DeleteInboxItemResult,
  string,
  InboxPlannerThunkConfig
>('inboxPlanner/deleteInboxItem', async (itemId, { rejectWithValue }) => {
  try {
    const response = await api.delete<ApiSuccessEnvelope<DeleteInboxItemResult>>(`/inbox/${itemId}`)
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const moveInboxItemToBoard = createAsyncThunk<
  MoveInboxToBoardResult,
  MoveInboxToBoardPayload,
  InboxPlannerThunkConfig
>('inboxPlanner/moveInboxItemToBoard', async ({ itemId, input }, { rejectWithValue }) => {
  try {
    const response = await api.post<ApiSuccessEnvelope<MoveInboxToBoardResult>>(
      `/inbox/${itemId}/move-to-board`,
      input
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const fetchPlannerOverview = createAsyncThunk<
  PlannerOverviewResponse,
  PlannerQueryInput | undefined,
  InboxPlannerThunkConfig
>('inboxPlanner/fetchPlannerOverview', async (query, { rejectWithValue, signal }) => {
  try {
    const params: Record<string, string> = {}
    if (query?.from) {
      params.from = query.from
    }
    if (query?.to) {
      params.to = query.to
    }
    if (query?.boardFilters && Object.keys(query.boardFilters).length > 0) {
      params.boardFilters = JSON.stringify(query.boardFilters)
    }

    const response = await api.get<ApiSuccessEnvelope<PlannerOverviewResponse>>('/planner', {
      params,
      signal
    })
    return response.data.data
  } catch (error) {
    if (isRequestCanceled(error)) {
      throw error
    }
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const createPlannerBlock = createAsyncThunk<
  PlannerFocusBlockItem,
  CreatePlannerBlockInput,
  InboxPlannerThunkConfig
>('inboxPlanner/createPlannerBlock', async (input, { rejectWithValue }) => {
  try {
    const response = await api.post<ApiSuccessEnvelope<PlannerFocusBlockItem>>(
      '/planner/blocks',
      input
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const updatePlannerBlock = createAsyncThunk<
  PlannerFocusBlockItem,
  UpdatePlannerBlockPayload,
  InboxPlannerThunkConfig
>('inboxPlanner/updatePlannerBlock', async ({ blockId, input }, { rejectWithValue }) => {
  try {
    const response = await api.patch<ApiSuccessEnvelope<PlannerFocusBlockItem>>(
      `/planner/blocks/${blockId}`,
      input
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const deletePlannerBlock = createAsyncThunk<
  DeletePlannerBlockResult,
  string,
  InboxPlannerThunkConfig
>('inboxPlanner/deletePlannerBlock', async (blockId, { rejectWithValue }) => {
  try {
    const response = await api.delete<ApiSuccessEnvelope<DeletePlannerBlockResult>>(
      `/planner/blocks/${blockId}`
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const linkPlannerBlockItem = createAsyncThunk<
  PlannerFocusBlockItem,
  LinkPlannerBlockPayload,
  InboxPlannerThunkConfig
>('inboxPlanner/linkPlannerBlockItem', async ({ blockId, input }, { rejectWithValue }) => {
  try {
    const response = await api.post<ApiSuccessEnvelope<PlannerFocusBlockItem>>(
      `/planner/blocks/${blockId}/links`,
      input
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const unlinkPlannerBlockItem = createAsyncThunk<
  UnlinkPlannerBlockResult,
  UnlinkPlannerBlockPayload,
  InboxPlannerThunkConfig
>('inboxPlanner/unlinkPlannerBlockItem', async ({ blockId, input }, { rejectWithValue }) => {
  try {
    const response = await api.delete<ApiSuccessEnvelope<UnlinkPlannerBlockResult>>(
      `/planner/blocks/${blockId}/links`,
      { params: input }
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

const inboxPlannerSlice = createSlice({
  name: 'inboxPlanner',
  initialState,
  reducers: {
    updatePlannerDueCardDoneLocal: (
      state,
      action: PayloadAction<UpdatePlannerDueCardDonePayload>
    ) => {
      if (!state.plannerOverview) {
        return
      }
      state.plannerOverview.dueCards = state.plannerOverview.dueCards.map(card =>
        card.id === action.payload.cardId ? { ...card, isDone: action.payload.isDone } : card
      )
    },
    clearInboxPlannerState: () => initialState
  },
  extraReducers: builder => {
    builder
      .addCase(fetchInboxItems.pending, (state, action) => {
        state.inboxLoading = true
        state.inboxError = null
        state.inboxRequestId = action.meta.requestId
      })
      .addCase(fetchInboxItems.fulfilled, (state, action) => {
        if (state.inboxRequestId !== action.meta.requestId) {
          return
        }
        state.inboxLoading = false
        state.inboxRequestId = null
        state.inboxItems = Array.isArray(action.payload?.items) ? action.payload.items : []
      })
      .addCase(fetchInboxItems.rejected, (state, action) => {
        if (state.inboxRequestId !== action.meta.requestId) {
          return
        }
        state.inboxLoading = false
        state.inboxRequestId = null
        if (action.meta.aborted) {
          return
        }
        state.inboxError = action.payload?.message ?? defaultErrorMessage
      })
      .addCase(createInboxItem.pending, state => {
        state.inboxSubmitting = true
        state.inboxError = null
      })
      .addCase(createInboxItem.fulfilled, (state, action) => {
        state.inboxSubmitting = false
        state.inboxItems = [action.payload, ...state.inboxItems]
      })
      .addCase(createInboxItem.rejected, (state, action) => {
        state.inboxSubmitting = false
        state.inboxError = action.payload?.message ?? defaultErrorMessage
      })
      .addCase(updateInboxItem.pending, state => {
        state.inboxSubmitting = true
        state.inboxError = null
      })
      .addCase(updateInboxItem.fulfilled, (state, action) => {
        state.inboxSubmitting = false
        state.inboxItems = state.inboxItems.map(item =>
          item.id === action.payload.id ? action.payload : item
        )
      })
      .addCase(updateInboxItem.rejected, (state, action) => {
        state.inboxSubmitting = false
        state.inboxError = action.payload?.message ?? defaultErrorMessage
      })
      .addCase(deleteInboxItem.pending, state => {
        state.inboxSubmitting = true
        state.inboxError = null
      })
      .addCase(deleteInboxItem.fulfilled, (state, action) => {
        state.inboxSubmitting = false
        state.inboxItems = state.inboxItems.filter(item => item.id !== action.payload.itemId)
      })
      .addCase(deleteInboxItem.rejected, (state, action) => {
        state.inboxSubmitting = false
        state.inboxError = action.payload?.message ?? defaultErrorMessage
      })
      .addCase(moveInboxItemToBoard.pending, state => {
        state.inboxSubmitting = true
        state.inboxError = null
      })
      .addCase(moveInboxItemToBoard.fulfilled, (state, action) => {
        state.inboxSubmitting = false
        state.inboxItems = state.inboxItems.filter(
          item => item.id !== action.payload.movedFromInboxItemId
        )
      })
      .addCase(moveInboxItemToBoard.rejected, (state, action) => {
        state.inboxSubmitting = false
        state.inboxError = action.payload?.message ?? defaultErrorMessage
      })
      .addCase(fetchPlannerOverview.pending, (state, action) => {
        state.plannerLoading = true
        state.plannerError = null
        state.plannerRequestId = action.meta.requestId
      })
      .addCase(fetchPlannerOverview.fulfilled, (state, action) => {
        if (state.plannerRequestId !== action.meta.requestId) {
          return
        }
        state.plannerLoading = false
        state.plannerRequestId = null
        state.plannerOverview = {
          isReadOnly: Boolean(action.payload?.isReadOnly),
          range: action.payload?.range ?? { from: '', to: '' },
          focusBlocks: Array.isArray(action.payload?.focusBlocks)
            ? sortFocusBlocks(action.payload.focusBlocks)
            : [],
          dueCards: Array.isArray(action.payload?.dueCards) ? action.payload.dueCards : []
        }
      })
      .addCase(fetchPlannerOverview.rejected, (state, action) => {
        if (state.plannerRequestId !== action.meta.requestId) {
          return
        }
        state.plannerLoading = false
        state.plannerRequestId = null
        if (action.meta.aborted) {
          return
        }
        state.plannerError = action.payload?.message ?? defaultErrorMessage
      })
      .addCase(createPlannerBlock.pending, state => {
        state.plannerSubmitting = true
        state.plannerError = null
      })
      .addCase(createPlannerBlock.fulfilled, (state, action) => {
        state.plannerSubmitting = false
        if (state.plannerOverview) {
          state.plannerOverview.focusBlocks = sortFocusBlocks([
            ...state.plannerOverview.focusBlocks,
            action.payload
          ])
        }
      })
      .addCase(createPlannerBlock.rejected, (state, action) => {
        state.plannerSubmitting = false
        state.plannerError = action.payload?.message ?? defaultErrorMessage
      })
      .addCase(updatePlannerBlock.pending, state => {
        state.plannerSubmitting = true
        state.plannerError = null
      })
      .addCase(updatePlannerBlock.fulfilled, (state, action) => {
        state.plannerSubmitting = false
        if (state.plannerOverview) {
          state.plannerOverview.focusBlocks = sortFocusBlocks(
            state.plannerOverview.focusBlocks.map(block =>
              block.id === action.payload.id ? action.payload : block
            )
          )
        }
      })
      .addCase(updatePlannerBlock.rejected, (state, action) => {
        state.plannerSubmitting = false
        state.plannerError = action.payload?.message ?? defaultErrorMessage
      })
      .addCase(deletePlannerBlock.pending, state => {
        state.plannerSubmitting = true
        state.plannerError = null
      })
      .addCase(deletePlannerBlock.fulfilled, (state, action) => {
        state.plannerSubmitting = false
        if (state.plannerOverview) {
          state.plannerOverview.focusBlocks = state.plannerOverview.focusBlocks.filter(
            block => block.id !== action.payload.blockId
          )
        }
      })
      .addCase(deletePlannerBlock.rejected, (state, action) => {
        state.plannerSubmitting = false
        state.plannerError = action.payload?.message ?? defaultErrorMessage
      })
      .addCase(linkPlannerBlockItem.pending, state => {
        state.plannerSubmitting = true
        state.plannerError = null
      })
      .addCase(linkPlannerBlockItem.fulfilled, (state, action) => {
        state.plannerSubmitting = false
        if (state.plannerOverview) {
          state.plannerOverview.focusBlocks = sortFocusBlocks(
            state.plannerOverview.focusBlocks.map(block =>
              block.id === action.payload.id ? action.payload : block
            )
          )
        }
      })
      .addCase(linkPlannerBlockItem.rejected, (state, action) => {
        state.plannerSubmitting = false
        state.plannerError = action.payload?.message ?? defaultErrorMessage
      })
      .addCase(unlinkPlannerBlockItem.pending, state => {
        state.plannerSubmitting = true
        state.plannerError = null
      })
      .addCase(unlinkPlannerBlockItem.fulfilled, (state, action) => {
        state.plannerSubmitting = false
        if (state.plannerOverview && action.payload?.block) {
          state.plannerOverview.focusBlocks = sortFocusBlocks(
            state.plannerOverview.focusBlocks.map(block =>
              block.id === action.payload.block.id ? action.payload.block : block
            )
          )
        }
      })
      .addCase(unlinkPlannerBlockItem.rejected, (state, action) => {
        state.plannerSubmitting = false
        state.plannerError = action.payload?.message ?? defaultErrorMessage
      })
      .addCase(forceSignOut, () => initialState)
      .addCase(logoutUser.fulfilled, () => initialState)
  }
})

export const { clearInboxPlannerState, updatePlannerDueCardDoneLocal } = inboxPlannerSlice.actions

export const inboxPlannerReducer = inboxPlannerSlice.reducer
