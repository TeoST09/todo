import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit'
import { forceSignOut, logoutUser } from '@/store/slices/authSlice'
import type { ApiSuccessEnvelope } from '@/types/auth'
import type {
  BoardPresencePayload,
  CardEditingPeersPayload,
  ClearCardEditingPeersPayload,
  ListNotificationsQuery,
  ListNotificationsResponse,
  MarkAllNotificationsReadResult,
  MarkNotificationReadResult,
  NotificationDigestResult,
  NotificationFilterMode,
  NotificationItem,
  NotificationRealtimePayload,
  RealtimeNotificationsSliceState
} from '@/types/realtimeAdminSettings'
import type { RealtimeNotificationsThunkConfig } from '@/types/store'
import { api, extractApiError, isRequestCanceled } from '@/utils/api'

const defaultErrorMessage =
  'No pudimos actualizar tus notificaciones. Intenta nuevamente en unos momentos.'

const buildCardEditingKey = (boardId: string, cardId: string): string => `${boardId}:${cardId}`

const initialState: RealtimeNotificationsSliceState = {
  notifications: [],
  unreadCount: 0,
  filterMode: 'all',
  loading: false,
  loaded: false,
  markingAll: false,
  markingIds: [],
  sendingDigest: false,
  error: null,
  activeNotificationsRequestId: null,
  boardPresenceByBoardId: {},
  cardEditorsByCardKey: {},
  socketConnected: false
}

export const fetchNotifications = createAsyncThunk<
  ListNotificationsResponse,
  ListNotificationsQuery | undefined,
  RealtimeNotificationsThunkConfig
>('realtimeNotifications/fetch', async (query, { rejectWithValue, signal }) => {
  try {
    const response = await api.get<ApiSuccessEnvelope<ListNotificationsResponse>>(
      '/notifications',
      {
        params: {
          unreadOnly: query?.unreadOnly ? 'true' : undefined,
          limit: query?.limit ?? 30,
          offset: query?.offset ?? 0
        },
        signal
      }
    )
    const raw = response.data?.data
    return {
      notifications: Array.isArray(raw?.notifications) ? raw.notifications : [],
      unreadCount: typeof raw?.unreadCount === 'number' ? raw.unreadCount : 0,
      limit: typeof raw?.limit === 'number' ? raw.limit : 30,
      offset: typeof raw?.offset === 'number' ? raw.offset : 0
    }
  } catch (error) {
    if (isRequestCanceled(error)) {
      throw error
    }
    return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
  }
})

export const markNotificationRead = createAsyncThunk<
  MarkNotificationReadResult,
  string,
  RealtimeNotificationsThunkConfig
>('realtimeNotifications/markRead', async (notificationId, { rejectWithValue }) => {
  try {
    const response = await api.patch<ApiSuccessEnvelope<MarkNotificationReadResult>>(
      `/notifications/${notificationId}/read`
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
  }
})

export const markAllNotificationsRead = createAsyncThunk<
  MarkAllNotificationsReadResult,
  void,
  RealtimeNotificationsThunkConfig
>('realtimeNotifications/markAllRead', async (_, { rejectWithValue }) => {
  try {
    const response =
      await api.post<ApiSuccessEnvelope<MarkAllNotificationsReadResult>>('/notifications/read-all')
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
  }
})

export const sendNotificationDigest = createAsyncThunk<
  NotificationDigestResult,
  void,
  RealtimeNotificationsThunkConfig
>('realtimeNotifications/sendDigest', async (_, { rejectWithValue }) => {
  try {
    const response = await api.post<ApiSuccessEnvelope<NotificationDigestResult>>(
      '/notifications/digest/send'
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
  }
})

const realtimeNotificationsSlice = createSlice({
  name: 'realtimeNotifications',
  initialState,
  reducers: {
    setNotificationFilterMode: (state, action: PayloadAction<NotificationFilterMode>) => {
      state.filterMode = action.payload
    },
    receiveRealtimeNotification: (state, action: PayloadAction<NotificationRealtimePayload>) => {
      const payload = action.payload
      const alreadyExists = state.notifications.some(item => item.id === payload.id)
      if (alreadyExists) {
        return
      }
      const nextItem: NotificationItem = {
        id: payload.id,
        userId: '',
        actorId: null,
        actor: null,
        eventType: payload.eventType,
        entityType: payload.entityType,
        entityId: payload.entityId,
        title: payload.title,
        body: payload.body,
        linkPath: payload.linkPath,
        isRead: false,
        readAt: null,
        createdAt: payload.createdAt
      }
      state.notifications.unshift(nextItem)
      state.unreadCount += 1
    },
    setBoardPresence: (state, action: PayloadAction<BoardPresencePayload>) => {
      state.boardPresenceByBoardId[action.payload.boardId] = action.payload.users
    },
    clearBoardPresence: (state, action: PayloadAction<string>) => {
      delete state.boardPresenceByBoardId[action.payload]
    },
    setCardEditingPeers: (state, action: PayloadAction<CardEditingPeersPayload>) => {
      const key = buildCardEditingKey(action.payload.boardId, action.payload.cardId)
      state.cardEditorsByCardKey[key] = action.payload
    },
    clearCardEditingPeers: (state, action: PayloadAction<ClearCardEditingPeersPayload>) => {
      const key = buildCardEditingKey(action.payload.boardId, action.payload.cardId)
      delete state.cardEditorsByCardKey[key]
    },
    setSocketConnected: (state, action: PayloadAction<boolean>) => {
      state.socketConnected = action.payload
    }
  },
  extraReducers: builder => {
    builder
      .addCase(fetchNotifications.pending, (state, action) => {
        state.activeNotificationsRequestId = action.meta.requestId
        state.loading = true
        state.error = null
      })
      .addCase(fetchNotifications.fulfilled, (state, action) => {
        if (state.activeNotificationsRequestId !== action.meta.requestId) {
          return
        }
        state.activeNotificationsRequestId = null
        state.loading = false
        state.loaded = true
        state.notifications = action.payload.notifications
        state.unreadCount = action.payload.unreadCount
      })
      .addCase(fetchNotifications.rejected, (state, action) => {
        if (state.activeNotificationsRequestId !== action.meta.requestId) {
          return
        }
        state.activeNotificationsRequestId = null
        state.loading = false
        if (!action.meta.aborted) {
          state.error = action.payload ?? defaultErrorMessage
        }
      })

      .addCase(markNotificationRead.pending, (state, action) => {
        if (!state.markingIds.includes(action.meta.arg)) {
          state.markingIds.push(action.meta.arg)
        }
      })
      .addCase(markNotificationRead.fulfilled, (state, action) => {
        state.markingIds = state.markingIds.filter(id => id !== action.payload.notificationId)
        const target = state.notifications.find(item => item.id === action.payload.notificationId)
        if (target && !target.isRead) {
          target.isRead = true
          target.readAt = new Date().toISOString()
          state.unreadCount = Math.max(0, state.unreadCount - 1)
        }
      })
      .addCase(markNotificationRead.rejected, (state, action) => {
        state.markingIds = state.markingIds.filter(id => id !== action.meta.arg)
      })

      .addCase(markAllNotificationsRead.pending, state => {
        state.markingAll = true
      })
      .addCase(markAllNotificationsRead.fulfilled, state => {
        state.markingAll = false
        const nowIso = new Date().toISOString()
        state.notifications = state.notifications.map(item =>
          item.isRead ? item : { ...item, isRead: true, readAt: nowIso }
        )
        state.unreadCount = 0
      })
      .addCase(markAllNotificationsRead.rejected, state => {
        state.markingAll = false
      })

      .addCase(sendNotificationDigest.pending, state => {
        state.sendingDigest = true
      })
      .addCase(sendNotificationDigest.fulfilled, state => {
        state.sendingDigest = false
      })
      .addCase(sendNotificationDigest.rejected, state => {
        state.sendingDigest = false
      })

      .addCase(forceSignOut, () => initialState)
      .addCase(logoutUser.fulfilled, () => initialState)
  }
})

export const {
  setNotificationFilterMode,
  receiveRealtimeNotification,
  setBoardPresence,
  clearBoardPresence,
  setCardEditingPeers,
  clearCardEditingPeers,
  setSocketConnected
} = realtimeNotificationsSlice.actions

export const realtimeNotificationsReducer = realtimeNotificationsSlice.reducer
