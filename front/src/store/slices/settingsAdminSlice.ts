import { createAsyncThunk, createSlice } from '@reduxjs/toolkit'
import { disconnectBoardSocket } from '@/realtime/boardSocketClient'
import { forceSignOut, logoutUser, setAuthUser } from '@/store/slices/authSlice'
import { undoKanbanActivity } from '@/store/slices/kanbanSlice'
import { hydrateUiFromProfile, resetUiPreferences } from '@/store/slices/uiSlice'
import type { ApiSuccessEnvelope, MessageResponse, UserProfile } from '@/types/auth'
import type { BoardActivityResponse } from '@/types/kanban'
import type {
  AdminAuditLogsListResponse,
  AdminAuditLogsQuery,
  AdminBoardsListResponse,
  AdminBoardsQuery,
  AdminChangeWorkspacePlanPayload,
  AdminChangeWorkspacePlanResult,
  AdminDeleteWorkspaceResult,
  AdminPlatformStatsResponse,
  AdminUpdateBoardPayload,
  AdminUpdateBoardResult,
  AdminUpdateUserPayload,
  AdminUpdateUserResult,
  AdminUsersListResponse,
  AdminUsersQuery,
  AdminWorkspacesListResponse,
  AdminWorkspacesQuery,
  AvatarUploadResult,
  ChangeEmailPayload,
  ChangePasswordPayload,
  DeleteAccountPayload,
  DeleteAccountResult,
  FetchGlobalActivityQuery,
  FetchGlobalActivityResult,
  GlobalActivityItem,
  NotificationPreferenceItem,
  RevokeSessionResult,
  RevokeSessionsResult,
  SettingsAdminSliceState,
  UpdateNotificationPreferencesPayload,
  UpdateProfilePayload,
  UserDataExport,
  UserPlanSummaryResponse,
  UserProfileWithPreferences,
  UserSessionSummary
} from '@/types/realtimeAdminSettings'
import type { SettingsAdminThunkConfig } from '@/types/store'
import { api, extractApiError, isRequestCanceled } from '@/utils/api'
import { clearUserUiStorage } from '@/utils/storage'

const defaultErrorMessage =
  'No pudimos completar la operación solicitada. Intenta nuevamente en unos momentos.'

const initialState: SettingsAdminSliceState = {
  profile: null,
  profileLoading: false,
  profileSaving: false,
  avatarUploading: false,
  activeProfileRequestId: null,
  notificationPreferences: [],
  preferencesSaving: false,
  sessions: [],
  sessionsLoading: false,
  activeSessionsRequestId: null,
  revokingSessionId: null,
  revokingOtherSessions: false,
  planSummary: null,
  planLoading: false,
  activePlanRequestId: null,
  exportingData: false,
  deletingAccount: false,
  globalActivityItems: [],
  globalActivityTotal: 0,
  globalActivityLoading: false,
  activeGlobalActivityRequestId: null,
  adminStats: null,
  adminStatsLoading: false,
  activeAdminStatsRequestId: null,
  adminUsers: [],
  adminUsersTotal: 0,
  adminUsersLoading: false,
  activeAdminUsersRequestId: null,
  adminWorkspaces: [],
  adminWorkspacesTotal: 0,
  adminWorkspacesLoading: false,
  activeAdminWorkspacesRequestId: null,
  adminBoards: [],
  adminBoardsTotal: 0,
  adminBoardsLoading: false,
  activeAdminBoardsRequestId: null,
  adminAuditLogs: [],
  adminAuditLogsTotal: 0,
  adminAuditLogsLoading: false,
  activeAdminAuditLogsRequestId: null,
  error: null
}

export const fetchMyProfile = createAsyncThunk<
  UserProfileWithPreferences,
  void,
  SettingsAdminThunkConfig
>('settingsAdmin/fetchMyProfile', async (_, { dispatch, rejectWithValue, signal }) => {
  try {
    const response = await api.get<ApiSuccessEnvelope<UserProfileWithPreferences>>('/me', {
      signal
    })
    const profile = response.data.data
    dispatch(hydrateUiFromProfile(profile))
    dispatch(setAuthUser(profile))
    return profile
  } catch (error) {
    if (isRequestCanceled(error)) {
      throw error
    }
    return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
  }
})

export const updateMyProfile = createAsyncThunk<
  UserProfile,
  UpdateProfilePayload,
  SettingsAdminThunkConfig
>('settingsAdmin/updateMyProfile', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const response = await api.patch<ApiSuccessEnvelope<UserProfile>>('/me', payload)
    const updated = response.data.data
    dispatch(hydrateUiFromProfile(updated))
    dispatch(setAuthUser(updated))
    return updated
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
  }
})

export const uploadMyAvatar = createAsyncThunk<AvatarUploadResult, File, SettingsAdminThunkConfig>(
  'settingsAdmin/uploadMyAvatar',
  async (file, { dispatch, getState, rejectWithValue }) => {
    try {
      const formData = new FormData()
      formData.append('avatar', file)
      const response = await api.post<ApiSuccessEnvelope<AvatarUploadResult>>(
        '/me/avatar',
        formData,
        {
          headers: { 'Content-Type': 'multipart/form-data' }
        }
      )
      const result = response.data.data
      const currentUser = getState().auth.user
      if (currentUser) {
        dispatch(setAuthUser({ ...currentUser, avatarUrl: result.avatarUrl }))
      }
      return result
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
    }
  }
)

export const changeMyPassword = createAsyncThunk<
  MessageResponse,
  ChangePasswordPayload,
  SettingsAdminThunkConfig
>('settingsAdmin/changeMyPassword', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.put<ApiSuccessEnvelope<MessageResponse>>('/me/password', payload)
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
  }
})

export const changeMyEmail = createAsyncThunk<
  UserProfile,
  ChangeEmailPayload,
  SettingsAdminThunkConfig
>('settingsAdmin/changeMyEmail', async (payload, { dispatch, rejectWithValue }) => {
  try {
    const response = await api.put<ApiSuccessEnvelope<UserProfile>>('/me/email', payload)
    const updated = response.data.data
    dispatch(setAuthUser(updated))
    return updated
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
  }
})

export const fetchMySessions = createAsyncThunk<
  UserSessionSummary[],
  void,
  SettingsAdminThunkConfig
>('settingsAdmin/fetchMySessions', async (_, { rejectWithValue, signal }) => {
  try {
    const response = await api.get<ApiSuccessEnvelope<UserSessionSummary[]>>('/me/sessions', {
      signal
    })
    return Array.isArray(response.data.data) ? response.data.data : []
  } catch (error) {
    if (isRequestCanceled(error)) {
      throw error
    }
    return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
  }
})

export const revokeMySession = createAsyncThunk<string, string, SettingsAdminThunkConfig>(
  'settingsAdmin/revokeMySession',
  async (sessionId, { rejectWithValue }) => {
    try {
      await api.delete<ApiSuccessEnvelope<RevokeSessionResult>>(`/me/sessions/${sessionId}`)
      return sessionId
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
    }
  }
)

export const revokeOtherMySessions = createAsyncThunk<
  RevokeSessionsResult,
  void,
  SettingsAdminThunkConfig
>('settingsAdmin/revokeOtherMySessions', async (_, { rejectWithValue }) => {
  try {
    const response = await api.delete<ApiSuccessEnvelope<RevokeSessionsResult>>('/me/sessions')
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
  }
})

export const fetchNotificationPreferences = createAsyncThunk<
  NotificationPreferenceItem[],
  void,
  SettingsAdminThunkConfig
>('settingsAdmin/fetchNotificationPreferences', async (_, { rejectWithValue, signal }) => {
  try {
    const response = await api.get<ApiSuccessEnvelope<NotificationPreferenceItem[]>>(
      '/me/notifications/preferences',
      { signal }
    )
    return Array.isArray(response.data.data) ? response.data.data : []
  } catch (error) {
    if (isRequestCanceled(error)) {
      throw error
    }
    return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
  }
})

export const updateNotificationPreferences = createAsyncThunk<
  NotificationPreferenceItem[],
  UpdateNotificationPreferencesPayload,
  SettingsAdminThunkConfig
>('settingsAdmin/updateNotificationPreferences', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.put<ApiSuccessEnvelope<NotificationPreferenceItem[]>>(
      '/me/notifications/preferences',
      payload
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
  }
})

export const fetchMyPlanSummary = createAsyncThunk<
  UserPlanSummaryResponse,
  void,
  SettingsAdminThunkConfig
>('settingsAdmin/fetchMyPlanSummary', async (_, { rejectWithValue, signal }) => {
  try {
    const response = await api.get<ApiSuccessEnvelope<UserPlanSummaryResponse>>('/me/plan', {
      signal
    })
    return response.data.data
  } catch (error) {
    if (isRequestCanceled(error)) {
      throw error
    }
    return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
  }
})

export const exportMyPersonalData = createAsyncThunk<
  UserDataExport,
  void,
  SettingsAdminThunkConfig
>('settingsAdmin/exportMyPersonalData', async (_, { rejectWithValue }) => {
  try {
    const response = await api.get<ApiSuccessEnvelope<UserDataExport>>('/me/export')
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
  }
})

export const deleteMyAccount = createAsyncThunk<
  void,
  DeleteAccountPayload,
  SettingsAdminThunkConfig
>('settingsAdmin/deleteMyAccount', async (payload, { dispatch, rejectWithValue }) => {
  try {
    await api.delete<ApiSuccessEnvelope<DeleteAccountResult>>('/me', { data: payload })
    disconnectBoardSocket()
    clearUserUiStorage()
    dispatch(resetUiPreferences())
    dispatch(forceSignOut())
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
  }
})

export const fetchGlobalActivity = createAsyncThunk<
  FetchGlobalActivityResult,
  FetchGlobalActivityQuery,
  SettingsAdminThunkConfig
>('settingsAdmin/fetchGlobalActivity', async (query, { rejectWithValue, signal }) => {
  try {
    const targetBoardIds = query.boardIds.slice(0, 12)
    if (targetBoardIds.length === 0) {
      return { items: [], total: 0 }
    }

    const responses = await Promise.all(
      targetBoardIds.map(boardId =>
        api
          .get<ApiSuccessEnvelope<BoardActivityResponse>>(`/boards/${boardId}/activity`, {
            params: {
              limit: query.limitPerBoard ?? 25,
              offset: 0,
              onlyComments: query.onlyComments ? 'true' : undefined,
              actorId: query.actorId || undefined,
              actionType: query.actionType || undefined,
              from: query.from || undefined,
              to: query.to || undefined
            },
            signal
          })
          .then(res => ({ boardId, data: res.data.data }))
      )
    )

    const merged: GlobalActivityItem[] = []
    let total = 0
    for (const entry of responses) {
      const meta = query.boardMetaById[entry.boardId] ?? {
        boardTitle: '',
        workspaceName: ''
      }
      total += entry.data.pagination.total
      for (const item of entry.data.items) {
        merged.push({
          ...item,
          boardTitle: meta.boardTitle,
          workspaceName: meta.workspaceName
        })
      }
    }

    merged.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

    return { items: merged, total }
  } catch (error) {
    if (isRequestCanceled(error)) {
      throw error
    }
    return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
  }
})

export const fetchAdminStats = createAsyncThunk<
  AdminPlatformStatsResponse,
  void,
  SettingsAdminThunkConfig
>('settingsAdmin/fetchAdminStats', async (_, { rejectWithValue, signal }) => {
  try {
    const response = await api.get<ApiSuccessEnvelope<AdminPlatformStatsResponse>>('/admin/stats', {
      signal
    })
    return response.data.data
  } catch (error) {
    if (isRequestCanceled(error)) {
      throw error
    }
    return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
  }
})

export const fetchAdminUsers = createAsyncThunk<
  AdminUsersListResponse,
  AdminUsersQuery | undefined,
  SettingsAdminThunkConfig
>('settingsAdmin/fetchAdminUsers', async (query, { rejectWithValue, signal }) => {
  try {
    const response = await api.get<ApiSuccessEnvelope<AdminUsersListResponse>>('/admin/users', {
      params: {
        q: query?.q || undefined,
        role: query?.role || undefined,
        isActive: query?.isActive !== undefined ? String(query.isActive) : undefined,
        limit: query?.limit ?? 25,
        offset: query?.offset ?? 0
      },
      signal
    })
    return response.data.data
  } catch (error) {
    if (isRequestCanceled(error)) {
      throw error
    }
    return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
  }
})

export const updateAdminUser = createAsyncThunk<
  AdminUpdateUserResult,
  AdminUpdateUserPayload,
  SettingsAdminThunkConfig
>('settingsAdmin/updateAdminUser', async (payload, { rejectWithValue }) => {
  try {
    const { userId, ...body } = payload
    const response = await api.patch<ApiSuccessEnvelope<AdminUpdateUserResult>>(
      `/admin/users/${userId}`,
      body
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
  }
})

export const fetchAdminWorkspaces = createAsyncThunk<
  AdminWorkspacesListResponse,
  AdminWorkspacesQuery | undefined,
  SettingsAdminThunkConfig
>('settingsAdmin/fetchAdminWorkspaces', async (query, { rejectWithValue, signal }) => {
  try {
    const response = await api.get<ApiSuccessEnvelope<AdminWorkspacesListResponse>>(
      '/admin/workspaces',
      {
        params: {
          q: query?.q || undefined,
          planTier: query?.planTier || undefined,
          limit: query?.limit ?? 25,
          offset: query?.offset ?? 0
        },
        signal
      }
    )
    return response.data.data
  } catch (error) {
    if (isRequestCanceled(error)) {
      throw error
    }
    return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
  }
})

export const changeAdminWorkspacePlan = createAsyncThunk<
  AdminChangeWorkspacePlanResult,
  AdminChangeWorkspacePlanPayload,
  SettingsAdminThunkConfig
>('settingsAdmin/changeAdminWorkspacePlan', async (payload, { rejectWithValue }) => {
  try {
    const { workspaceId, ...body } = payload
    const response = await api.patch<ApiSuccessEnvelope<AdminChangeWorkspacePlanResult>>(
      `/admin/workspaces/${workspaceId}/plan`,
      body
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
  }
})

export const deleteAdminWorkspace = createAsyncThunk<
  AdminDeleteWorkspaceResult,
  string,
  SettingsAdminThunkConfig
>('settingsAdmin/deleteAdminWorkspace', async (workspaceId, { rejectWithValue }) => {
  try {
    const response = await api.delete<ApiSuccessEnvelope<AdminDeleteWorkspaceResult>>(
      `/admin/workspaces/${workspaceId}`
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
  }
})

export const fetchAdminBoards = createAsyncThunk<
  AdminBoardsListResponse,
  AdminBoardsQuery | undefined,
  SettingsAdminThunkConfig
>('settingsAdmin/fetchAdminBoards', async (query, { rejectWithValue, signal }) => {
  try {
    const response = await api.get<ApiSuccessEnvelope<AdminBoardsListResponse>>('/admin/boards', {
      params: {
        q: query?.q || undefined,
        workspaceId: query?.workspaceId || undefined,
        status: query?.status || undefined,
        limit: query?.limit ?? 25,
        offset: query?.offset ?? 0
      },
      signal
    })
    return response.data.data
  } catch (error) {
    if (isRequestCanceled(error)) {
      throw error
    }
    return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
  }
})

export const updateAdminBoard = createAsyncThunk<
  AdminUpdateBoardResult,
  AdminUpdateBoardPayload,
  SettingsAdminThunkConfig
>('settingsAdmin/updateAdminBoard', async (payload, { rejectWithValue }) => {
  try {
    const { boardId, ...body } = payload
    const response = await api.patch<ApiSuccessEnvelope<AdminUpdateBoardResult>>(
      `/admin/boards/${boardId}`,
      body
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
  }
})

export const fetchAdminAuditLogs = createAsyncThunk<
  AdminAuditLogsListResponse,
  AdminAuditLogsQuery | undefined,
  SettingsAdminThunkConfig
>('settingsAdmin/fetchAdminAuditLogs', async (query, { rejectWithValue, signal }) => {
  try {
    const response = await api.get<ApiSuccessEnvelope<AdminAuditLogsListResponse>>(
      '/admin/audit-logs',
      {
        params: {
          actionType: query?.actionType || undefined,
          adminUserId: query?.adminUserId || undefined,
          targetType: query?.targetType || undefined,
          limit: query?.limit ?? 25,
          offset: query?.offset ?? 0
        },
        signal
      }
    )
    return response.data.data
  } catch (error) {
    if (isRequestCanceled(error)) {
      throw error
    }
    return rejectWithValue(extractApiError(error, defaultErrorMessage).message)
  }
})

const settingsAdminSlice = createSlice({
  name: 'settingsAdmin',
  initialState,
  reducers: {
    clearSettingsAdminError: state => {
      state.error = null
    }
  },
  extraReducers: builder => {
    builder
      .addCase(fetchMyProfile.pending, (state, action) => {
        state.activeProfileRequestId = action.meta.requestId
        state.profileLoading = true
        state.error = null
      })
      .addCase(fetchMyProfile.fulfilled, (state, action) => {
        if (state.activeProfileRequestId !== action.meta.requestId) {
          return
        }
        state.activeProfileRequestId = null
        state.profileLoading = false
        state.profile = action.payload
        state.notificationPreferences = action.payload.notificationPreferences ?? []
      })
      .addCase(fetchMyProfile.rejected, (state, action) => {
        if (state.activeProfileRequestId !== action.meta.requestId) {
          return
        }
        state.activeProfileRequestId = null
        state.profileLoading = false
        if (!action.meta.aborted) {
          state.error = action.payload ?? defaultErrorMessage
        }
      })

      .addCase(updateMyProfile.pending, state => {
        state.profileSaving = true
        state.error = null
      })
      .addCase(updateMyProfile.fulfilled, (state, action) => {
        state.profileSaving = false
        state.profile = {
          ...action.payload,
          notificationPreferences: state.notificationPreferences
        }
      })
      .addCase(updateMyProfile.rejected, (state, action) => {
        state.profileSaving = false
        state.error = action.payload ?? defaultErrorMessage
      })

      .addCase(uploadMyAvatar.pending, state => {
        state.avatarUploading = true
      })
      .addCase(uploadMyAvatar.fulfilled, (state, action) => {
        state.avatarUploading = false
        if (state.profile) {
          state.profile.avatarUrl = action.payload.avatarUrl
        }
      })
      .addCase(uploadMyAvatar.rejected, state => {
        state.avatarUploading = false
      })

      .addCase(changeMyEmail.fulfilled, (state, action) => {
        state.profile = {
          ...action.payload,
          notificationPreferences: state.notificationPreferences
        }
      })

      .addCase(fetchMySessions.pending, (state, action) => {
        state.activeSessionsRequestId = action.meta.requestId
        state.sessionsLoading = true
      })
      .addCase(fetchMySessions.fulfilled, (state, action) => {
        if (state.activeSessionsRequestId !== action.meta.requestId) {
          return
        }
        state.activeSessionsRequestId = null
        state.sessionsLoading = false
        state.sessions = action.payload
      })
      .addCase(fetchMySessions.rejected, (state, action) => {
        if (state.activeSessionsRequestId !== action.meta.requestId) {
          return
        }
        state.activeSessionsRequestId = null
        state.sessionsLoading = false
        if (!action.meta.aborted) {
          state.error = action.payload ?? defaultErrorMessage
        }
      })

      .addCase(revokeMySession.pending, (state, action) => {
        state.revokingSessionId = action.meta.arg
      })
      .addCase(revokeMySession.fulfilled, (state, action) => {
        state.revokingSessionId = null
        state.sessions = state.sessions.filter(item => item.id !== action.payload)
      })
      .addCase(revokeMySession.rejected, state => {
        state.revokingSessionId = null
      })

      .addCase(revokeOtherMySessions.pending, state => {
        state.revokingOtherSessions = true
      })
      .addCase(revokeOtherMySessions.fulfilled, state => {
        state.revokingOtherSessions = false
        state.sessions = state.sessions.filter(item => item.isCurrent)
      })
      .addCase(revokeOtherMySessions.rejected, state => {
        state.revokingOtherSessions = false
      })

      .addCase(fetchNotificationPreferences.fulfilled, (state, action) => {
        state.notificationPreferences = action.payload
      })
      .addCase(updateNotificationPreferences.pending, state => {
        state.preferencesSaving = true
      })
      .addCase(updateNotificationPreferences.fulfilled, (state, action) => {
        state.preferencesSaving = false
        state.notificationPreferences = action.payload
      })
      .addCase(updateNotificationPreferences.rejected, state => {
        state.preferencesSaving = false
      })

      .addCase(fetchMyPlanSummary.pending, (state, action) => {
        state.activePlanRequestId = action.meta.requestId
        state.planLoading = true
      })
      .addCase(fetchMyPlanSummary.fulfilled, (state, action) => {
        if (state.activePlanRequestId !== action.meta.requestId) {
          return
        }
        state.activePlanRequestId = null
        state.planLoading = false
        state.planSummary = action.payload
      })
      .addCase(fetchMyPlanSummary.rejected, (state, action) => {
        if (state.activePlanRequestId !== action.meta.requestId) {
          return
        }
        state.activePlanRequestId = null
        state.planLoading = false
      })

      .addCase(exportMyPersonalData.pending, state => {
        state.exportingData = true
      })
      .addCase(exportMyPersonalData.fulfilled, state => {
        state.exportingData = false
      })
      .addCase(exportMyPersonalData.rejected, state => {
        state.exportingData = false
      })

      .addCase(deleteMyAccount.pending, state => {
        state.deletingAccount = true
      })
      .addCase(deleteMyAccount.fulfilled, () => initialState)
      .addCase(deleteMyAccount.rejected, state => {
        state.deletingAccount = false
      })

      .addCase(fetchGlobalActivity.pending, (state, action) => {
        state.activeGlobalActivityRequestId = action.meta.requestId
        state.globalActivityLoading = true
      })
      .addCase(fetchGlobalActivity.fulfilled, (state, action) => {
        if (state.activeGlobalActivityRequestId !== action.meta.requestId) {
          return
        }
        state.activeGlobalActivityRequestId = null
        state.globalActivityLoading = false
        state.globalActivityItems = action.payload.items
        state.globalActivityTotal = action.payload.total
      })
      .addCase(fetchGlobalActivity.rejected, (state, action) => {
        if (state.activeGlobalActivityRequestId !== action.meta.requestId) {
          return
        }
        state.activeGlobalActivityRequestId = null
        state.globalActivityLoading = false
      })

      .addCase(undoKanbanActivity.fulfilled, (state, action) => {
        const target = state.globalActivityItems.find(item => item.id === action.payload.activityId)
        if (target) {
          target.undoneAt = action.payload.undoneAt
        }
      })

      .addCase(fetchAdminStats.pending, (state, action) => {
        state.activeAdminStatsRequestId = action.meta.requestId
        state.adminStatsLoading = true
      })
      .addCase(fetchAdminStats.fulfilled, (state, action) => {
        if (state.activeAdminStatsRequestId !== action.meta.requestId) {
          return
        }
        state.activeAdminStatsRequestId = null
        state.adminStatsLoading = false
        state.adminStats = action.payload
      })
      .addCase(fetchAdminStats.rejected, (state, action) => {
        if (state.activeAdminStatsRequestId !== action.meta.requestId) {
          return
        }
        state.activeAdminStatsRequestId = null
        state.adminStatsLoading = false
      })

      .addCase(fetchAdminUsers.pending, (state, action) => {
        state.activeAdminUsersRequestId = action.meta.requestId
        state.adminUsersLoading = true
      })
      .addCase(fetchAdminUsers.fulfilled, (state, action) => {
        if (state.activeAdminUsersRequestId !== action.meta.requestId) {
          return
        }
        state.activeAdminUsersRequestId = null
        state.adminUsersLoading = false
        state.adminUsers = action.payload.users
        state.adminUsersTotal = action.payload.total
      })
      .addCase(fetchAdminUsers.rejected, (state, action) => {
        if (state.activeAdminUsersRequestId !== action.meta.requestId) {
          return
        }
        state.activeAdminUsersRequestId = null
        state.adminUsersLoading = false
      })

      .addCase(updateAdminUser.fulfilled, (state, action) => {
        const idx = state.adminUsers.findIndex(item => item.id === action.payload.user.id)
        if (idx >= 0) {
          state.adminUsers[idx] = action.payload.user
        }
      })

      .addCase(fetchAdminWorkspaces.pending, (state, action) => {
        state.activeAdminWorkspacesRequestId = action.meta.requestId
        state.adminWorkspacesLoading = true
      })
      .addCase(fetchAdminWorkspaces.fulfilled, (state, action) => {
        if (state.activeAdminWorkspacesRequestId !== action.meta.requestId) {
          return
        }
        state.activeAdminWorkspacesRequestId = null
        state.adminWorkspacesLoading = false
        state.adminWorkspaces = action.payload.workspaces
        state.adminWorkspacesTotal = action.payload.total
      })
      .addCase(fetchAdminWorkspaces.rejected, (state, action) => {
        if (state.activeAdminWorkspacesRequestId !== action.meta.requestId) {
          return
        }
        state.activeAdminWorkspacesRequestId = null
        state.adminWorkspacesLoading = false
      })

      .addCase(changeAdminWorkspacePlan.fulfilled, (state, action) => {
        const ws = state.adminWorkspaces.find(item => item.id === action.payload.workspaceId)
        if (ws) {
          ws.planTier = action.payload.planTier
          ws.previousPlanTier = action.payload.previousPlanTier
        }
      })

      .addCase(deleteAdminWorkspace.fulfilled, (state, action) => {
        state.adminWorkspaces = state.adminWorkspaces.filter(
          item => item.id !== action.payload.workspaceId
        )
        state.adminWorkspacesTotal = Math.max(0, state.adminWorkspacesTotal - 1)
      })

      .addCase(fetchAdminBoards.pending, (state, action) => {
        state.activeAdminBoardsRequestId = action.meta.requestId
        state.adminBoardsLoading = true
      })
      .addCase(fetchAdminBoards.fulfilled, (state, action) => {
        if (state.activeAdminBoardsRequestId !== action.meta.requestId) {
          return
        }
        state.activeAdminBoardsRequestId = null
        state.adminBoardsLoading = false
        state.adminBoards = action.payload.boards
        state.adminBoardsTotal = action.payload.total
      })
      .addCase(fetchAdminBoards.rejected, (state, action) => {
        if (state.activeAdminBoardsRequestId !== action.meta.requestId) {
          return
        }
        state.activeAdminBoardsRequestId = null
        state.adminBoardsLoading = false
      })

      .addCase(updateAdminBoard.fulfilled, (state, action) => {
        const board = state.adminBoards.find(item => item.id === action.payload.id)
        if (board) {
          board.title = action.payload.title
          board.visibility = action.payload.visibility
          board.isClosed = action.payload.isClosed
          board.closedAt = action.payload.closedAt
        }
      })

      .addCase(fetchAdminAuditLogs.pending, (state, action) => {
        state.activeAdminAuditLogsRequestId = action.meta.requestId
        state.adminAuditLogsLoading = true
      })
      .addCase(fetchAdminAuditLogs.fulfilled, (state, action) => {
        if (state.activeAdminAuditLogsRequestId !== action.meta.requestId) {
          return
        }
        state.activeAdminAuditLogsRequestId = null
        state.adminAuditLogsLoading = false
        state.adminAuditLogs = action.payload.logs
        state.adminAuditLogsTotal = action.payload.total
      })
      .addCase(fetchAdminAuditLogs.rejected, (state, action) => {
        if (state.activeAdminAuditLogsRequestId !== action.meta.requestId) {
          return
        }
        state.activeAdminAuditLogsRequestId = null
        state.adminAuditLogsLoading = false
      })

      .addCase(forceSignOut, () => initialState)
      .addCase(logoutUser.fulfilled, () => initialState)
  }
})

export const { clearSettingsAdminError } = settingsAdminSlice.actions

export const settingsAdminReducer = settingsAdminSlice.reducer
