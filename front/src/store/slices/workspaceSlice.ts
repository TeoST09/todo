import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit'
import { forceSignOut, logoutUser } from '@/store/slices/authSlice'
import type { ApiSuccessEnvelope } from '@/types/auth'
import type { CatalogMetaResponse } from '@/types/catalog'
import type { WorkspaceThunkConfig } from '@/types/store'
import type {
  TemplateGalleryResponse,
  TemplateListQuery,
  UseTemplateInput,
  UseTemplateResult
} from '@/types/template'
import type {
  AcceptWorkspaceInvitationResult,
  AssignBoardCollectionApiData,
  AssignBoardCollectionInput,
  BoardDetailApiData,
  BoardDetailResponse,
  ClosedBoardItem,
  ClosedBoardsApiData,
  CreateBoardInput,
  CreateCollectionInput,
  CreateWorkspaceInput,
  CreateWorkspaceInvitationInput,
  CreateWorkspaceInvitationResult,
  DeleteCollectionApiData,
  DeleteCollectionInput,
  DeleteWorkspaceApiData,
  OpenCreateModalPayload,
  RemoveWorkspaceMemberApiData,
  RemoveWorkspaceMemberInput,
  RevokeWorkspaceInvitationApiData,
  RevokeWorkspaceInvitationInput,
  ToggleBoardStarInput,
  ToggleBoardStarResult,
  UpdateCollectionInput,
  UpdateWorkspaceInput,
  UpdateWorkspaceMemberRoleInput,
  UpdateWorkspaceMemberRoleResult,
  WorkspaceBoardSummary,
  WorkspaceCollectionApiData,
  WorkspaceCollectionItem,
  WorkspaceDetailApiData,
  WorkspaceDetailResponse,
  WorkspaceListItem,
  WorkspaceMemberApiData,
  WorkspacesListApiData,
  WorkspaceSliceState
} from '@/types/workspace'
import { api, extractApiError, isRequestCanceled } from '@/utils/api'

const defaultErrorMessage =
  'No pudimos completar la solicitud. Intenta nuevamente en unos momentos.'

const toBoardSummary = (board: BoardDetailResponse): WorkspaceBoardSummary => ({
  id: board.id,
  workspaceId: board.workspaceId,
  collectionId: board.collectionId,
  title: board.title,
  description: board.description,
  visibility: board.visibility,
  backgroundType: board.backgroundType,
  backgroundValue: board.backgroundValue,
  isClosed: board.isClosed,
  isTemplate: board.isTemplate,
  isStarred: board.isStarred,
  updatedAt: board.updatedAt
})

const toWorkspaceListItem = (detail: WorkspaceDetailResponse): WorkspaceListItem => ({
  id: detail.id,
  name: detail.name,
  slug: detail.slug,
  description: detail.description,
  visibility: detail.visibility,
  whoCanCreateBoards: detail.whoCanCreateBoards,
  planTier: detail.planTier,
  previousPlanTier: detail.previousPlanTier,
  ownerId: detail.ownerId,
  userRole: detail.userRole ?? 'owner',
  membersCount: detail.members.length,
  openBoardsCount: detail.boards.filter(board => !board.isClosed).length,
  collections: detail.collections,
  boards: detail.boards,
  createdAt: detail.createdAt,
  updatedAt: detail.updatedAt
})

const initialState: WorkspaceSliceState = {
  workspaces: [],
  workspacesLoaded: false,
  workspacesLoading: false,
  workspaceDetails: {},
  workspaceDetailLoading: false,
  closedBoards: [],
  closedBoardsLoaded: false,
  closedBoardsLoading: false,
  catalogMeta: null,
  catalogLoaded: false,
  catalogLoading: false,
  templates: [],
  templateCategories: [],
  templatesLoaded: false,
  templatesLoading: false,
  activeBoard: null,
  activeBoardLoading: false,
  activeBoardError: null,
  submitting: false,
  error: null,
  mobileSidebarOpen: false,
  createModalOpen: false,
  createModalTab: 'board',
  createModalWorkspaceId: null
}

export const fetchWorkspaces = createAsyncThunk<
  WorkspaceListItem[],
  boolean | undefined,
  WorkspaceThunkConfig
>(
  'workspaces/fetchWorkspaces',
  async (_, { rejectWithValue }) => {
    try {
      const response = await api.get<ApiSuccessEnvelope<WorkspacesListApiData>>('/workspaces')
      const list = response.data?.data?.workspaces
      return Array.isArray(list) ? list : []
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage))
    }
  },
  {
    condition: (force, { getState }) => {
      if (force) {
        return true
      }
      const { workspacesLoaded, workspacesLoading } = getState().workspaces
      return !workspacesLoaded && !workspacesLoading
    }
  }
)

export const fetchWorkspaceDetail = createAsyncThunk<
  WorkspaceDetailResponse,
  string,
  WorkspaceThunkConfig
>('workspaces/fetchWorkspaceDetail', async (workspaceId, { rejectWithValue, signal }) => {
  try {
    const response = await api.get<ApiSuccessEnvelope<WorkspaceDetailApiData>>(
      `/workspaces/${workspaceId}`,
      { signal }
    )
    return response.data.data.workspace
  } catch (error) {
    if (signal.aborted || isRequestCanceled(error)) {
      throw error
    }
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const createWorkspace = createAsyncThunk<
  WorkspaceDetailResponse,
  CreateWorkspaceInput,
  WorkspaceThunkConfig
>('workspaces/createWorkspace', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.post<ApiSuccessEnvelope<WorkspaceDetailApiData>>(
      '/workspaces',
      payload
    )
    return response.data.data.workspace
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const updateWorkspace = createAsyncThunk<
  WorkspaceDetailResponse,
  UpdateWorkspaceInput,
  WorkspaceThunkConfig
>('workspaces/updateWorkspace', async ({ workspaceId, ...body }, { rejectWithValue }) => {
  try {
    const response = await api.patch<ApiSuccessEnvelope<WorkspaceDetailApiData>>(
      `/workspaces/${workspaceId}`,
      body
    )
    return response.data.data.workspace
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const deleteWorkspace = createAsyncThunk<string, string, WorkspaceThunkConfig>(
  'workspaces/deleteWorkspace',
  async (workspaceId, { rejectWithValue }) => {
    try {
      await api.delete<ApiSuccessEnvelope<DeleteWorkspaceApiData>>(`/workspaces/${workspaceId}`)
      return workspaceId
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage))
    }
  }
)

export const createBoard = createAsyncThunk<
  BoardDetailResponse,
  CreateBoardInput,
  WorkspaceThunkConfig
>('workspaces/createBoard', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.post<ApiSuccessEnvelope<BoardDetailApiData>>('/boards', payload)
    return response.data.data.board
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const toggleBoardStar = createAsyncThunk<
  ToggleBoardStarResult,
  ToggleBoardStarInput,
  WorkspaceThunkConfig
>('workspaces/toggleBoardStar', async ({ boardId, isStarred }, { rejectWithValue }) => {
  try {
    if (isStarred) {
      const response = await api.delete<ApiSuccessEnvelope<ToggleBoardStarResult>>(
        `/boards/${boardId}/star`
      )
      return response.data.data
    }

    const response = await api.post<ApiSuccessEnvelope<ToggleBoardStarResult>>(
      `/boards/${boardId}/star`
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const fetchClosedBoards = createAsyncThunk<
  ClosedBoardItem[],
  string | undefined,
  WorkspaceThunkConfig
>(
  'workspaces/fetchClosedBoards',
  async (workspaceId, { rejectWithValue, signal }) => {
    try {
      const response = await api.get<ApiSuccessEnvelope<ClosedBoardsApiData>>(
        '/boards/closed',
        workspaceId ? { params: { workspaceId }, signal } : { signal }
      )
      const list = response.data?.data?.boards
      return Array.isArray(list) ? list : []
    } catch (error) {
      if (signal.aborted || isRequestCanceled(error)) {
        throw error
      }
      return rejectWithValue(extractApiError(error, defaultErrorMessage))
    }
  },
  {
    condition: (_, { getState }) => !getState().workspaces.closedBoardsLoading
  }
)

export const reopenBoard = createAsyncThunk<BoardDetailResponse, string, WorkspaceThunkConfig>(
  'workspaces/reopenBoard',
  async (boardId, { rejectWithValue }) => {
    try {
      const response = await api.post<ApiSuccessEnvelope<BoardDetailApiData>>(
        `/boards/${boardId}/reopen`
      )
      return response.data.data.board
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage))
    }
  }
)

export const fetchBoardDetail = createAsyncThunk<BoardDetailResponse, string, WorkspaceThunkConfig>(
  'workspaces/fetchBoardDetail',
  async (boardId, { rejectWithValue, signal }) => {
    try {
      const response = await api.get<ApiSuccessEnvelope<BoardDetailApiData>>(`/boards/${boardId}`, {
        signal
      })
      return response.data.data.board
    } catch (error) {
      if (signal.aborted || isRequestCanceled(error)) {
        throw error
      }
      return rejectWithValue(extractApiError(error, defaultErrorMessage))
    }
  }
)

export const createWorkspaceCollection = createAsyncThunk<
  WorkspaceCollectionItem,
  CreateCollectionInput,
  WorkspaceThunkConfig
>('workspaces/createCollection', async ({ workspaceId, name, color }, { rejectWithValue }) => {
  try {
    const response = await api.post<ApiSuccessEnvelope<WorkspaceCollectionApiData>>(
      `/workspaces/${workspaceId}/collections`,
      { name, color }
    )
    return response.data.data.collection
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const updateWorkspaceCollection = createAsyncThunk<
  WorkspaceCollectionItem,
  UpdateCollectionInput,
  WorkspaceThunkConfig
>(
  'workspaces/updateCollection',
  async ({ workspaceId, collectionId, name, color }, { rejectWithValue }) => {
    try {
      const response = await api.patch<ApiSuccessEnvelope<WorkspaceCollectionApiData>>(
        `/workspaces/${workspaceId}/collections/${collectionId}`,
        { name, color }
      )
      return response.data.data.collection
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage))
    }
  }
)

export const deleteWorkspaceCollection = createAsyncThunk<
  DeleteCollectionInput,
  DeleteCollectionInput,
  WorkspaceThunkConfig
>('workspaces/deleteCollection', async ({ workspaceId, collectionId }, { rejectWithValue }) => {
  try {
    await api.delete<ApiSuccessEnvelope<DeleteCollectionApiData>>(
      `/workspaces/${workspaceId}/collections/${collectionId}`
    )
    return { workspaceId, collectionId }
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const assignBoardToCollection = createAsyncThunk<
  AssignBoardCollectionInput,
  AssignBoardCollectionInput,
  WorkspaceThunkConfig
>(
  'workspaces/assignBoardToCollection',
  async ({ workspaceId, collectionId, boardId, assigned }, { rejectWithValue }) => {
    try {
      await api.put<ApiSuccessEnvelope<AssignBoardCollectionApiData>>(
        `/workspaces/${workspaceId}/collections/${collectionId}/boards`,
        { boardId, assigned }
      )
      return { workspaceId, collectionId, boardId, assigned }
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage))
    }
  }
)

export const createWorkspaceInvitation = createAsyncThunk<
  CreateWorkspaceInvitationResult,
  CreateWorkspaceInvitationInput,
  WorkspaceThunkConfig
>('workspaces/createInvitation', async ({ workspaceId, email, role }, { rejectWithValue }) => {
  try {
    const response = await api.post<ApiSuccessEnvelope<CreateWorkspaceInvitationResult>>(
      `/workspaces/${workspaceId}/invitations`,
      { email: email || null, role }
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const revokeWorkspaceInvitation = createAsyncThunk<
  RevokeWorkspaceInvitationInput,
  RevokeWorkspaceInvitationInput,
  WorkspaceThunkConfig
>('workspaces/revokeInvitation', async ({ workspaceId, invitationId }, { rejectWithValue }) => {
  try {
    await api.delete<ApiSuccessEnvelope<RevokeWorkspaceInvitationApiData>>(
      `/workspaces/${workspaceId}/invitations/${invitationId}`
    )
    return { workspaceId, invitationId }
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const updateWorkspaceMemberRole = createAsyncThunk<
  UpdateWorkspaceMemberRoleResult,
  UpdateWorkspaceMemberRoleInput,
  WorkspaceThunkConfig
>(
  'workspaces/updateMemberRole',
  async ({ workspaceId, memberUserId, role }, { rejectWithValue }) => {
    try {
      const response = await api.patch<ApiSuccessEnvelope<WorkspaceMemberApiData>>(
        `/workspaces/${workspaceId}/members/${memberUserId}`,
        { role }
      )
      return { workspaceId, member: response.data.data.member }
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage))
    }
  }
)

export const removeWorkspaceMember = createAsyncThunk<
  RemoveWorkspaceMemberInput,
  RemoveWorkspaceMemberInput,
  WorkspaceThunkConfig
>('workspaces/removeMember', async ({ workspaceId, memberUserId }, { rejectWithValue }) => {
  try {
    await api.delete<ApiSuccessEnvelope<RemoveWorkspaceMemberApiData>>(
      `/workspaces/${workspaceId}/members/${memberUserId}`
    )
    return { workspaceId, memberUserId }
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const acceptWorkspaceInvitation = createAsyncThunk<
  AcceptWorkspaceInvitationResult,
  string,
  WorkspaceThunkConfig
>('workspaces/acceptInvitation', async (token, { rejectWithValue }) => {
  try {
    const response = await api.post<ApiSuccessEnvelope<AcceptWorkspaceInvitationResult>>(
      '/workspaces/invitations/accept',
      { token }
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const fetchCatalogMeta = createAsyncThunk<CatalogMetaResponse, void, WorkspaceThunkConfig>(
  'workspaces/fetchCatalogMeta',
  async (_, { rejectWithValue }) => {
    try {
      const response = await api.get<ApiSuccessEnvelope<CatalogMetaResponse>>('/catalog/meta')
      return response.data.data
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage))
    }
  },
  {
    condition: (_, { getState }) => {
      const { catalogLoaded, catalogLoading } = getState().workspaces
      return !catalogLoaded && !catalogLoading
    }
  }
)

export const fetchTemplates = createAsyncThunk<
  TemplateGalleryResponse,
  TemplateListQuery | undefined,
  WorkspaceThunkConfig
>('workspaces/fetchTemplates', async (query, { rejectWithValue, signal }) => {
  try {
    const params: Record<string, string> = {}
    if (query?.category && query.category !== 'all') {
      params.category = query.category
    }
    if (query?.search && query.search.trim().length > 0) {
      params.search = query.search.trim()
    }
    const response = await api.get<ApiSuccessEnvelope<TemplateGalleryResponse>>('/templates', {
      params,
      signal
    })
    return response.data.data
  } catch (error) {
    if (signal.aborted || isRequestCanceled(error)) {
      throw error
    }
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const createBoardFromTemplate = createAsyncThunk<
  UseTemplateResult,
  UseTemplateInput,
  WorkspaceThunkConfig
>(
  'workspaces/createBoardFromTemplate',
  async ({ templateId, workspaceId, title, visibility }, { rejectWithValue }) => {
    try {
      const response = await api.post<ApiSuccessEnvelope<UseTemplateResult>>(
        `/templates/${templateId}/use`,
        { workspaceId, title, visibility }
      )
      return response.data.data
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage))
    }
  }
)

const insertBoardIntoState = (state: WorkspaceSliceState, board: BoardDetailResponse) => {
  const summary = toBoardSummary(board)
  const targetWorkspace = state.workspaces.find(item => item.id === board.workspaceId)
  if (targetWorkspace) {
    const alreadyExists = targetWorkspace.boards.some(item => item.id === board.id)
    targetWorkspace.boards = alreadyExists
      ? targetWorkspace.boards.map(item => (item.id === board.id ? summary : item))
      : [summary, ...targetWorkspace.boards]
    targetWorkspace.openBoardsCount = targetWorkspace.boards.filter(item => !item.isClosed).length
  }

  const detail = state.workspaceDetails[board.workspaceId]
  if (detail) {
    const existsInDetail = detail.boards.some(item => item.id === board.id)
    detail.boards = existsInDetail
      ? detail.boards.map(item => (item.id === board.id ? summary : item))
      : [summary, ...detail.boards]
  }
}

const workspaceSlice = createSlice({
  name: 'workspaces',
  initialState,
  reducers: {
    setMobileSidebarOpen: (state, action: PayloadAction<boolean>) => {
      state.mobileSidebarOpen = action.payload
    },
    openCreateModal: (state, action: PayloadAction<OpenCreateModalPayload>) => {
      state.createModalOpen = true
      state.createModalTab = action.payload.tab
      state.createModalWorkspaceId = action.payload.workspaceId ?? null
    },
    closeCreateModal: state => {
      state.createModalOpen = false
    },
    clearWorkspaceError: state => {
      state.error = null
    }
  },
  extraReducers: builder => {
    builder
      .addCase(fetchWorkspaces.pending, state => {
        state.workspacesLoading = true
        state.error = null
      })
      .addCase(fetchWorkspaces.fulfilled, (state, action) => {
        state.workspaces = action.payload
        state.workspacesLoaded = true
        state.workspacesLoading = false
      })
      .addCase(fetchWorkspaces.rejected, (state, action) => {
        state.workspacesLoading = false
        state.workspacesLoaded = true
        state.error = action.payload?.message ?? defaultErrorMessage
      })
      .addCase(fetchWorkspaceDetail.pending, state => {
        state.workspaceDetailLoading = true
        state.error = null
      })
      .addCase(fetchWorkspaceDetail.fulfilled, (state, action) => {
        const detail = action.payload
        state.workspaceDetails[detail.id] = detail
        state.workspaceDetailLoading = false
        const index = state.workspaces.findIndex(item => item.id === detail.id)
        if (index >= 0) {
          state.workspaces[index] = toWorkspaceListItem(detail)
        }
      })
      .addCase(fetchWorkspaceDetail.rejected, (state, action) => {
        if (action.meta.aborted) {
          return
        }
        state.workspaceDetailLoading = false
        state.error = action.payload?.message ?? defaultErrorMessage
      })
      .addCase(createWorkspace.pending, state => {
        state.submitting = true
      })
      .addCase(createWorkspace.fulfilled, (state, action) => {
        const detail = action.payload
        state.submitting = false
        state.workspaceDetails[detail.id] = detail
        state.workspaces = [toWorkspaceListItem(detail), ...state.workspaces]
        state.workspacesLoaded = true
      })
      .addCase(createWorkspace.rejected, state => {
        state.submitting = false
      })
      .addCase(updateWorkspace.pending, state => {
        state.submitting = true
      })
      .addCase(updateWorkspace.fulfilled, (state, action) => {
        const detail = action.payload
        state.submitting = false
        state.workspaceDetails[detail.id] = detail
        state.workspaces = state.workspaces.map(item =>
          item.id === detail.id ? toWorkspaceListItem(detail) : item
        )
      })
      .addCase(updateWorkspace.rejected, state => {
        state.submitting = false
      })
      .addCase(deleteWorkspace.pending, state => {
        state.submitting = true
      })
      .addCase(deleteWorkspace.fulfilled, (state, action) => {
        const workspaceId = action.payload
        state.submitting = false
        state.workspaces = state.workspaces.filter(item => item.id !== workspaceId)
        delete state.workspaceDetails[workspaceId]
      })
      .addCase(deleteWorkspace.rejected, state => {
        state.submitting = false
      })
      .addCase(createBoard.pending, state => {
        state.submitting = true
      })
      .addCase(createBoard.fulfilled, (state, action) => {
        state.submitting = false
        insertBoardIntoState(state, action.payload)
      })
      .addCase(createBoard.rejected, state => {
        state.submitting = false
      })
      .addCase(toggleBoardStar.fulfilled, (state, action) => {
        const { boardId, isStarred } = action.payload
        for (const workspace of state.workspaces) {
          const board = workspace.boards.find(item => item.id === boardId)
          if (board) {
            board.isStarred = isStarred
          }
        }
        for (const detail of Object.values(state.workspaceDetails)) {
          const board = detail.boards.find(item => item.id === boardId)
          if (board) {
            board.isStarred = isStarred
          }
        }
        if (state.activeBoard && state.activeBoard.id === boardId) {
          state.activeBoard.isStarred = isStarred
        }
      })
      .addCase(fetchClosedBoards.pending, state => {
        state.closedBoardsLoading = true
      })
      .addCase(fetchClosedBoards.fulfilled, (state, action) => {
        state.closedBoards = action.payload
        state.closedBoardsLoaded = true
        state.closedBoardsLoading = false
      })
      .addCase(fetchClosedBoards.rejected, (state, action) => {
        if (action.meta.aborted) {
          return
        }
        state.closedBoardsLoading = false
      })
      .addCase(reopenBoard.fulfilled, (state, action) => {
        const reopened = action.payload
        state.closedBoards = state.closedBoards.filter(item => item.id !== reopened.id)
        insertBoardIntoState(state, reopened)
      })
      .addCase(fetchBoardDetail.pending, state => {
        state.activeBoardLoading = true
        state.activeBoardError = null
      })
      .addCase(fetchBoardDetail.fulfilled, (state, action) => {
        state.activeBoard = action.payload
        state.activeBoardLoading = false
        state.activeBoardError = null
      })
      .addCase(fetchBoardDetail.rejected, (state, action) => {
        if (action.meta.aborted) {
          return
        }
        state.activeBoard = null
        state.activeBoardLoading = false
        state.activeBoardError = action.payload?.message ?? defaultErrorMessage
      })
      .addCase(createWorkspaceCollection.fulfilled, (state, action) => {
        const created = action.payload
        const workspace = state.workspaces.find(item => item.id === created.workspaceId)
        if (workspace) {
          workspace.collections = [...workspace.collections, created]
        }
        const detail = state.workspaceDetails[created.workspaceId]
        if (detail) {
          detail.collections = [...detail.collections, created]
        }
      })
      .addCase(updateWorkspaceCollection.fulfilled, (state, action) => {
        const updated = action.payload
        const workspace = state.workspaces.find(item => item.id === updated.workspaceId)
        if (workspace) {
          workspace.collections = workspace.collections.map(item =>
            item.id === updated.id ? updated : item
          )
        }
        const detail = state.workspaceDetails[updated.workspaceId]
        if (detail) {
          detail.collections = detail.collections.map(item =>
            item.id === updated.id ? updated : item
          )
        }
      })
      .addCase(deleteWorkspaceCollection.fulfilled, (state, action) => {
        const { workspaceId, collectionId } = action.payload
        const workspace = state.workspaces.find(item => item.id === workspaceId)
        if (workspace) {
          workspace.collections = workspace.collections.filter(item => item.id !== collectionId)
          workspace.boards = workspace.boards.map(board =>
            board.collectionId === collectionId ? { ...board, collectionId: null } : board
          )
        }
        const detail = state.workspaceDetails[workspaceId]
        if (detail) {
          detail.collections = detail.collections.filter(item => item.id !== collectionId)
          detail.boards = detail.boards.map(board =>
            board.collectionId === collectionId ? { ...board, collectionId: null } : board
          )
        }
      })
      .addCase(assignBoardToCollection.fulfilled, (state, action) => {
        const { workspaceId, collectionId, boardId, assigned } = action.payload
        const applyAssignment = (
          collections: WorkspaceCollectionItem[],
          boards: WorkspaceBoardSummary[]
        ) => {
          for (const collection of collections) {
            const withoutBoard = collection.boardIds.filter(id => id !== boardId)
            collection.boardIds =
              collection.id === collectionId && assigned ? [...withoutBoard, boardId] : withoutBoard
          }
          for (const board of boards) {
            if (board.id === boardId) {
              board.collectionId = assigned ? collectionId : null
            }
          }
        }

        const workspace = state.workspaces.find(item => item.id === workspaceId)
        if (workspace) {
          applyAssignment(workspace.collections, workspace.boards)
        }
        const detail = state.workspaceDetails[workspaceId]
        if (detail) {
          applyAssignment(detail.collections, detail.boards)
        }
      })
      .addCase(createWorkspaceInvitation.fulfilled, (state, action) => {
        const { invitation } = action.payload
        const detail = state.workspaceDetails[invitation.workspaceId]
        if (detail) {
          detail.pendingInvitations = [invitation, ...detail.pendingInvitations]
          detail.quota.pendingInvitationsCount += 1
          detail.quota.collaboratorsCount += 1
        }
      })
      .addCase(revokeWorkspaceInvitation.fulfilled, (state, action) => {
        const { workspaceId, invitationId } = action.payload
        const detail = state.workspaceDetails[workspaceId]
        if (detail) {
          detail.pendingInvitations = detail.pendingInvitations.filter(
            item => item.id !== invitationId
          )
          detail.quota.pendingInvitationsCount = Math.max(
            0,
            detail.quota.pendingInvitationsCount - 1
          )
          detail.quota.collaboratorsCount = Math.max(0, detail.quota.collaboratorsCount - 1)
        }
      })
      .addCase(updateWorkspaceMemberRole.fulfilled, (state, action) => {
        const { workspaceId, member } = action.payload
        const detail = state.workspaceDetails[workspaceId]
        if (detail) {
          detail.members = detail.members.map(item =>
            item.userId === member.userId ? member : item
          )
        }
      })
      .addCase(removeWorkspaceMember.fulfilled, (state, action) => {
        const { workspaceId, memberUserId } = action.payload
        const detail = state.workspaceDetails[workspaceId]
        if (detail) {
          detail.members = detail.members.filter(item => item.userId !== memberUserId)
          detail.quota.membersCount = detail.members.length
          detail.quota.collaboratorsCount = Math.max(0, detail.quota.collaboratorsCount - 1)
        }
        const workspace = state.workspaces.find(item => item.id === workspaceId)
        if (workspace) {
          workspace.membersCount = Math.max(0, workspace.membersCount - 1)
        }
      })
      .addCase(fetchCatalogMeta.pending, state => {
        state.catalogLoading = true
      })
      .addCase(fetchCatalogMeta.fulfilled, (state, action) => {
        state.catalogMeta = action.payload
        state.catalogLoaded = true
        state.catalogLoading = false
      })
      .addCase(fetchCatalogMeta.rejected, state => {
        state.catalogLoaded = true
        state.catalogLoading = false
      })
      .addCase(fetchTemplates.pending, state => {
        state.templatesLoading = true
      })
      .addCase(fetchTemplates.fulfilled, (state, action) => {
        const templates = action.payload?.templates
        const categories = action.payload?.categories
        state.templates = Array.isArray(templates) ? templates : []
        state.templateCategories = Array.isArray(categories) ? categories : []
        state.templatesLoaded = true
        state.templatesLoading = false
      })
      .addCase(fetchTemplates.rejected, (state, action) => {
        if (action.meta.aborted) {
          return
        }
        state.templatesLoading = false
      })
      .addCase(createBoardFromTemplate.pending, state => {
        state.submitting = true
      })
      .addCase(createBoardFromTemplate.fulfilled, (state, action) => {
        state.submitting = false
        insertBoardIntoState(state, action.payload.board)
      })
      .addCase(createBoardFromTemplate.rejected, state => {
        state.submitting = false
      })
      .addCase(logoutUser.fulfilled, () => initialState)
      .addCase(forceSignOut, () => initialState)
  }
})

export const { setMobileSidebarOpen, openCreateModal, closeCreateModal, clearWorkspaceError } =
  workspaceSlice.actions

export const workspaceReducer = workspaceSlice.reducer
