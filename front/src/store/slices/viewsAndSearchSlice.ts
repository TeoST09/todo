import { createAsyncThunk, createSlice } from '@reduxjs/toolkit'
import { forceSignOut, logoutUser } from '@/store/slices/authSlice'
import type { ApiSuccessEnvelope } from '@/types/auth'
import type { ViewsAndSearchThunkConfig } from '@/types/store'
import type {
  BoardViewResponse,
  CreateSavedSearchInput,
  DeleteSavedSearchResult,
  FetchBoardViewInput,
  FetchWorkspaceViewInput,
  GlobalSearchInput,
  GlobalSearchResponse,
  MyCardsInput,
  MyCardsResponse,
  MyChecklistItem,
  MyChecklistItemsQuery,
  MyChecklistItemsResponse,
  SavedSearchItem,
  ViewsAndSearchSliceState,
  WorkspaceViewResponse
} from '@/types/viewsAndSearch'
import { api, extractApiError, isRequestCanceled } from '@/utils/api'

const defaultErrorMessage = 'No pudimos cargar la vista solicitada.'

const initialState: ViewsAndSearchSliceState = {
  globalSearch: null,
  globalSearchLoading: false,
  globalSearchError: null,
  globalSearchRequestId: null,
  savedSearches: [],
  savedSearchesLoading: false,
  savedSearchesRequestId: null,
  savedSearchSubmitting: false,
  myCards: [],
  myCardsTotal: 0,
  myCardsLimit: 25,
  myCardsOffset: 0,
  myCardsLoading: false,
  myCardsError: null,
  myCardsRequestId: null,
  myChecklistItems: [],
  myChecklistLoading: false,
  myChecklistError: null,
  myChecklistRequestId: null,
  boardView: null,
  boardViewLoading: false,
  boardViewError: null,
  boardViewUpgradeRequired: null,
  boardViewRequestId: null,
  workspaceView: null,
  workspaceViewLoading: false,
  workspaceViewError: null,
  workspaceViewUpgradeRequired: null,
  workspaceViewRequestId: null
}

export const fetchGlobalSearch = createAsyncThunk<
  GlobalSearchResponse,
  GlobalSearchInput,
  ViewsAndSearchThunkConfig
>('viewsAndSearch/fetchGlobalSearch', async (input, { rejectWithValue, signal }) => {
  try {
    const response = await api.get<ApiSuccessEnvelope<GlobalSearchResponse>>('/search', {
      params: input,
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

export const fetchSavedSearches = createAsyncThunk<
  SavedSearchItem[],
  void,
  ViewsAndSearchThunkConfig
>('viewsAndSearch/fetchSavedSearches', async (_, { rejectWithValue, signal }) => {
  try {
    const response = await api.get<ApiSuccessEnvelope<SavedSearchItem[]>>('/me/saved-searches', {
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

export const createSavedSearch = createAsyncThunk<
  SavedSearchItem,
  CreateSavedSearchInput,
  ViewsAndSearchThunkConfig
>('viewsAndSearch/createSavedSearch', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.post<ApiSuccessEnvelope<SavedSearchItem>>(
      '/me/saved-searches',
      payload
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const deleteSavedSearch = createAsyncThunk<
  DeleteSavedSearchResult,
  string,
  ViewsAndSearchThunkConfig
>('viewsAndSearch/deleteSavedSearch', async (searchId, { rejectWithValue }) => {
  try {
    const response = await api.delete<ApiSuccessEnvelope<DeleteSavedSearchResult>>(
      `/me/saved-searches/${searchId}`
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const fetchMyCards = createAsyncThunk<
  MyCardsResponse,
  MyCardsInput,
  ViewsAndSearchThunkConfig
>('viewsAndSearch/fetchMyCards', async (input, { rejectWithValue, signal }) => {
  try {
    const response = await api.get<ApiSuccessEnvelope<MyCardsResponse>>('/me/cards', {
      params: input,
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

export const fetchMyChecklistItems = createAsyncThunk<
  MyChecklistItem[],
  MyChecklistItemsQuery,
  ViewsAndSearchThunkConfig
>('viewsAndSearch/fetchMyChecklistItems', async (input, { rejectWithValue, signal }) => {
  try {
    const response = await api.get<ApiSuccessEnvelope<MyChecklistItemsResponse>>(
      '/me/checklist-items',
      {
        params: input,
        signal
      }
    )
    return response.data.data.items
  } catch (error) {
    if (isRequestCanceled(error)) {
      throw error
    }
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const fetchBoardView = createAsyncThunk<
  BoardViewResponse,
  FetchBoardViewInput,
  ViewsAndSearchThunkConfig
>('viewsAndSearch/fetchBoardView', async (input, { rejectWithValue, signal }) => {
  try {
    const response = await api.get<ApiSuccessEnvelope<BoardViewResponse>>(
      `/boards/${input.boardId}/views/${input.viewType}`,
      {
        params: {
          from: input.from,
          to: input.to
        },
        signal
      }
    )
    return response.data.data
  } catch (error) {
    if (isRequestCanceled(error)) {
      throw error
    }
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const fetchWorkspaceView = createAsyncThunk<
  WorkspaceViewResponse,
  FetchWorkspaceViewInput,
  ViewsAndSearchThunkConfig
>('viewsAndSearch/fetchWorkspaceView', async (input, { rejectWithValue, signal }) => {
  try {
    const response = await api.get<ApiSuccessEnvelope<WorkspaceViewResponse>>(
      `/workspaces/${input.workspaceId}/views/${input.viewType}`,
      {
        params: {
          from: input.from,
          to: input.to
        },
        signal
      }
    )
    return response.data.data
  } catch (error) {
    if (isRequestCanceled(error)) {
      throw error
    }
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

const viewsAndSearchSlice = createSlice({
  name: 'viewsAndSearch',
  initialState,
  reducers: {
    clearBoardViewState: state => {
      state.boardView = null
      state.boardViewLoading = false
      state.boardViewError = null
      state.boardViewUpgradeRequired = null
      state.boardViewRequestId = null
    },
    clearWorkspaceViewState: state => {
      state.workspaceView = null
      state.workspaceViewLoading = false
      state.workspaceViewError = null
      state.workspaceViewUpgradeRequired = null
      state.workspaceViewRequestId = null
    },
    clearGlobalSearchState: state => {
      state.globalSearch = null
      state.globalSearchLoading = false
      state.globalSearchError = null
      state.globalSearchRequestId = null
    }
  },
  extraReducers: builder => {
    builder
      .addCase(fetchGlobalSearch.pending, (state, action) => {
        state.globalSearchLoading = true
        state.globalSearchError = null
        state.globalSearchRequestId = action.meta.requestId
      })
      .addCase(fetchGlobalSearch.fulfilled, (state, action) => {
        if (state.globalSearchRequestId !== action.meta.requestId) {
          return
        }
        state.globalSearchLoading = false
        state.globalSearchRequestId = null
        state.globalSearch = action.payload
      })
      .addCase(fetchGlobalSearch.rejected, (state, action) => {
        if (state.globalSearchRequestId !== action.meta.requestId) {
          return
        }
        state.globalSearchLoading = false
        state.globalSearchRequestId = null
        if (action.meta.aborted) {
          return
        }
        state.globalSearchError = action.payload?.message ?? defaultErrorMessage
      })
      .addCase(fetchSavedSearches.pending, (state, action) => {
        state.savedSearchesLoading = true
        state.savedSearchesRequestId = action.meta.requestId
      })
      .addCase(fetchSavedSearches.fulfilled, (state, action) => {
        if (state.savedSearchesRequestId !== action.meta.requestId) {
          return
        }
        state.savedSearchesLoading = false
        state.savedSearchesRequestId = null
        state.savedSearches = action.payload
      })
      .addCase(fetchSavedSearches.rejected, (state, action) => {
        if (state.savedSearchesRequestId !== action.meta.requestId) {
          return
        }
        state.savedSearchesLoading = false
        state.savedSearchesRequestId = null
      })
      .addCase(createSavedSearch.pending, state => {
        state.savedSearchSubmitting = true
      })
      .addCase(createSavedSearch.fulfilled, (state, action) => {
        state.savedSearchSubmitting = false
        state.savedSearches = [action.payload, ...state.savedSearches]
      })
      .addCase(createSavedSearch.rejected, state => {
        state.savedSearchSubmitting = false
      })
      .addCase(deleteSavedSearch.pending, state => {
        state.savedSearchSubmitting = true
      })
      .addCase(deleteSavedSearch.fulfilled, (state, action) => {
        state.savedSearchSubmitting = false
        state.savedSearches = state.savedSearches.filter(item => item.id !== action.payload.id)
      })
      .addCase(deleteSavedSearch.rejected, state => {
        state.savedSearchSubmitting = false
      })
      .addCase(fetchMyCards.pending, (state, action) => {
        state.myCardsLoading = true
        state.myCardsError = null
        state.myCardsRequestId = action.meta.requestId
      })
      .addCase(fetchMyCards.fulfilled, (state, action) => {
        if (state.myCardsRequestId !== action.meta.requestId) {
          return
        }
        state.myCardsLoading = false
        state.myCardsRequestId = null
        state.myCards = action.payload.cards
        state.myCardsTotal = action.payload.total
        state.myCardsLimit = action.payload.limit
        state.myCardsOffset = action.payload.offset
      })
      .addCase(fetchMyCards.rejected, (state, action) => {
        if (state.myCardsRequestId !== action.meta.requestId) {
          return
        }
        state.myCardsLoading = false
        state.myCardsRequestId = null
        if (action.meta.aborted) {
          return
        }
        state.myCardsError = action.payload?.message ?? defaultErrorMessage
      })
      .addCase(fetchMyChecklistItems.pending, (state, action) => {
        state.myChecklistLoading = true
        state.myChecklistError = null
        state.myChecklistRequestId = action.meta.requestId
      })
      .addCase(fetchMyChecklistItems.fulfilled, (state, action) => {
        if (state.myChecklistRequestId !== action.meta.requestId) {
          return
        }
        state.myChecklistLoading = false
        state.myChecklistRequestId = null
        state.myChecklistItems = action.payload
      })
      .addCase(fetchMyChecklistItems.rejected, (state, action) => {
        if (state.myChecklistRequestId !== action.meta.requestId) {
          return
        }
        state.myChecklistLoading = false
        state.myChecklistRequestId = null
        if (action.meta.aborted) {
          return
        }
        state.myChecklistError = action.payload?.message ?? defaultErrorMessage
      })
      .addCase(fetchBoardView.pending, (state, action) => {
        state.boardViewLoading = true
        state.boardViewError = null
        state.boardViewUpgradeRequired = null
        state.boardViewRequestId = action.meta.requestId
      })
      .addCase(fetchBoardView.fulfilled, (state, action) => {
        if (state.boardViewRequestId !== action.meta.requestId) {
          return
        }
        state.boardViewLoading = false
        state.boardViewRequestId = null
        state.boardView = action.payload
      })
      .addCase(fetchBoardView.rejected, (state, action) => {
        if (state.boardViewRequestId !== action.meta.requestId) {
          return
        }
        state.boardViewLoading = false
        state.boardViewRequestId = null
        if (action.meta.aborted) {
          return
        }
        if (
          action.payload?.code === 'PLAN_UPGRADE_REQUIRED' ||
          action.payload?.statusCode === 403
        ) {
          state.boardViewUpgradeRequired = action.payload?.requiredPlan ?? 'premium'
          state.boardViewError = action.payload?.message ?? defaultErrorMessage
          return
        }
        state.boardViewError = action.payload?.message ?? defaultErrorMessage
      })
      .addCase(fetchWorkspaceView.pending, (state, action) => {
        state.workspaceViewLoading = true
        state.workspaceViewError = null
        state.workspaceViewUpgradeRequired = null
        state.workspaceViewRequestId = action.meta.requestId
      })
      .addCase(fetchWorkspaceView.fulfilled, (state, action) => {
        if (state.workspaceViewRequestId !== action.meta.requestId) {
          return
        }
        state.workspaceViewLoading = false
        state.workspaceViewRequestId = null
        state.workspaceView = action.payload
      })
      .addCase(fetchWorkspaceView.rejected, (state, action) => {
        if (state.workspaceViewRequestId !== action.meta.requestId) {
          return
        }
        state.workspaceViewLoading = false
        state.workspaceViewRequestId = null
        if (action.meta.aborted) {
          return
        }
        if (
          action.payload?.code === 'PLAN_UPGRADE_REQUIRED' ||
          action.payload?.statusCode === 403
        ) {
          state.workspaceViewUpgradeRequired = action.payload?.requiredPlan ?? 'premium'
          state.workspaceViewError = action.payload?.message ?? defaultErrorMessage
          return
        }
        state.workspaceViewError = action.payload?.message ?? defaultErrorMessage
      })
      .addCase(forceSignOut, () => initialState)
      .addCase(logoutUser.fulfilled, () => initialState)
  }
})

export const { clearBoardViewState, clearGlobalSearchState, clearWorkspaceViewState } =
  viewsAndSearchSlice.actions

export const viewsAndSearchReducer = viewsAndSearchSlice.reducer
