import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit'
import { forceSignOut, logoutUser } from '@/store/slices/authSlice'
import {
  applyCardSticker,
  copyCardDetail,
  createCardComment,
  fetchCardDetail,
  removeCardSticker,
  toggleCardLabel,
  toggleCardMember,
  toggleCardTemplate,
  toggleCardVote,
  updateCardAttachmentCover,
  updateCardDetail,
  uploadCardAttachment,
  uploadCustomSticker,
  upsertCardCustomFieldValue
} from '@/store/slices/cardDetailSlice'
import type { ApiSuccessEnvelope } from '@/types/auth'
import type {
  AddBoardMemberPayload,
  ArchiveAllCardsResult,
  ArchiveCardResult,
  ArchiveListResult,
  BoardActivityResponse,
  BoardArchivedResponse,
  BoardBackgroundUploadResult,
  BoardFullCardItem,
  BoardFullListItem,
  BoardFullResponse,
  BoardMemberApiData,
  BoardMembersApiData,
  BoardMuteApiData,
  BoardWatchApiData,
  CardApiData,
  CardSummaryItem,
  ConvertBoardTemplateApiData,
  ConvertBoardToTemplatePayload,
  CopyBoardPayload,
  CopyBoardResult,
  CopyCardResult,
  CopyListPayload,
  CopyListResult,
  CreateCardFromTemplatePayload,
  CreateCardPayload,
  CreateCustomFieldPayload,
  CreateLabelPayload,
  CreateListPayload,
  CustomFieldApiData,
  DeleteCardApiData,
  DeleteCustomFieldApiData,
  DeleteCustomFieldPayload,
  DeleteLabelApiData,
  DeleteListApiData,
  FetchBoardActivityPayload,
  FetchKanbanBoardInput,
  FetchKanbanBoardResult,
  KanbanSliceState,
  LabelApiData,
  ListApiData,
  ListsApiData,
  MoveAllCardsPayload,
  MoveAllCardsResult,
  MoveCardPayload,
  MoveCardResult,
  MoveListPayload,
  PendingUndoAction,
  RemoveBoardMemberApiData,
  RemoveBoardMemberPayload,
  ReorderListsPayload,
  RevokeBoardShareLinkPayload,
  RevokeShareLinkResult,
  SortListCardsPayload,
  SortListCardsResult,
  StickersApiData,
  SyncKanbanCardCountersPayload,
  ToggleBoardMutePayload,
  ToggleBoardWatchPayload,
  ToggleListWatchPayload,
  UndoActivityResult,
  UpdateBoardMemberRolePayload,
  UpdateBoardPayload,
  UpdateLabelPayload,
  UpdateListPayload,
  UploadBoardBackgroundPayload,
  WatchListApiData
} from '@/types/kanban'
import type { KanbanThunkConfig } from '@/types/store'
import type {
  BoardDetailApiData,
  BoardDetailResponse,
  ToggleBoardStarInput,
  ToggleBoardStarResult
} from '@/types/workspace'
import { api, extractApiError, isNetworkOfflineError, isRequestCanceled } from '@/utils/api'
import { readOfflineBoardSnapshot, saveOfflineBoardSnapshot } from '@/utils/offlineBoardCache'

const defaultErrorMessage =
  'No pudimos completar la solicitud. Intenta nuevamente en unos momentos.'

const initialState: KanbanSliceState = {
  board: null,
  workspace: null,
  effectiveRole: 'observer',
  readOnly: true,
  canWrite: false,
  canManageBoard: false,
  customFieldsReadOnly: true,
  isPublicRoute: false,
  isStarred: false,
  isWatching: false,
  isMuted: false,
  members: [],
  admins: [],
  lists: [],
  labels: [],
  customFields: [],
  stickers: [],
  activityItems: [],
  activityTotal: 0,
  activityLoading: false,
  activeActivityRequestId: null,
  archivedLists: [],
  archivedCards: [],
  archivedLoading: false,
  activeArchivedRequestId: null,
  activeBoardRequestId: null,
  loading: false,
  error: null,
  submitting: false,
  isOfflineSnapshot: false,
  offlineSavedAt: null,
  lastUndo: null,
  pendingCardMoveRollbacks: {},
  pendingListReorderRollbacks: {}
}

const toFullCardFromSummary = (card: CardSummaryItem): BoardFullCardItem => ({
  ...card,
  labelIds: [],
  members: [],
  stickers: [],
  customFieldValues: [],
  counters: {
    commentsCount: 0,
    attachmentsCount: 0,
    votesCount: 0,
    checklistItemsTotal: 0,
    checklistItemsCompleted: 0
  },
  isMirror: false,
  mirrorId: null,
  sourceBoardId: null,
  sourceListId: null,
  sourceCardArchived: false
})

export const fetchKanbanBoard = createAsyncThunk<
  FetchKanbanBoardResult,
  FetchKanbanBoardInput,
  KanbanThunkConfig
>('kanban/fetchBoard', async (input, { getState, rejectWithValue, signal }) => {
  const currentUserId = getState().auth.user?.id ?? null

  const resolveOfflineSnapshot = (): FetchKanbanBoardResult | null => {
    if (!currentUserId || !input.boardId) {
      return null
    }
    const cached = readOfflineBoardSnapshot(currentUserId, input.boardId)
    if (!cached) {
      return null
    }
    return {
      full: {
        ...cached.full,
        readOnly: true,
        canWrite: false,
        canManageBoard: false,
        customFieldsReadOnly: true
      },
      detail: cached.detail
        ? {
            ...cached.detail,
            readOnly: true,
            canWrite: false,
            canManageBoard: false
          }
        : null,
      isPublicRoute: false,
      isOfflineSnapshot: true,
      offlineSavedAt: cached.savedAt
    }
  }

  try {
    if (input.shareToken) {
      const fullRes = await api.get<ApiSuccessEnvelope<BoardFullResponse>>(
        `/boards/public/${encodeURIComponent(input.shareToken)}/full`,
        { signal }
      )
      return {
        full: fullRes.data.data,
        detail: null,
        isPublicRoute: true,
        isOfflineSnapshot: false,
        offlineSavedAt: null
      }
    }

    if (!input.boardId) {
      return rejectWithValue({
        code: 'INVALID_BOARD_ID',
        message: 'No encontramos el identificador del tablero.'
      })
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const offlineResult = resolveOfflineSnapshot()
      if (offlineResult) {
        return offlineResult
      }
      return rejectWithValue({
        code: 'OFFLINE_NO_CACHE',
        message: 'No hay conexión a internet ni copia local guardada para este tablero.'
      })
    }

    const fullRes = await api.get<ApiSuccessEnvelope<BoardFullResponse>>(
      `/boards/${input.boardId}/full`,
      { signal }
    )

    let detail: BoardDetailResponse | null = null
    try {
      const detailRes = await api.get<ApiSuccessEnvelope<BoardDetailApiData>>(
        `/boards/${input.boardId}`,
        { signal }
      )
      detail = detailRes.data.data.board
    } catch (detailError) {
      if (isRequestCanceled(detailError)) {
        throw detailError
      }
    }

    if (currentUserId) {
      saveOfflineBoardSnapshot(currentUserId, fullRes.data.data, detail)
    }

    return {
      full: fullRes.data.data,
      detail,
      isPublicRoute: false,
      isOfflineSnapshot: false,
      offlineSavedAt: null
    }
  } catch (error) {
    if (isRequestCanceled(error)) {
      throw error
    }
    if (!input.shareToken && isNetworkOfflineError(error)) {
      const offlineResult = resolveOfflineSnapshot()
      if (offlineResult) {
        return offlineResult
      }
    }
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const createKanbanList = createAsyncThunk<ListApiData, CreateListPayload, KanbanThunkConfig>(
  'kanban/createList',
  async (payload, { rejectWithValue }) => {
    try {
      const response = await api.post<ApiSuccessEnvelope<ListApiData>>(
        `/boards/${payload.boardId}/lists`,
        {
          title: payload.title,
          wipLimit: payload.wipLimit,
          colorKey: payload.colorKey
        }
      )
      return response.data.data
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage))
    }
  }
)

export const updateKanbanList = createAsyncThunk<ListApiData, UpdateListPayload, KanbanThunkConfig>(
  'kanban/updateList',
  async (payload, { rejectWithValue }) => {
    try {
      const { listId, ...body } = payload
      const response = await api.patch<ApiSuccessEnvelope<ListApiData>>(`/lists/${listId}`, body)
      return response.data.data
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage))
    }
  }
)

export const reorderKanbanLists = createAsyncThunk<
  ListsApiData,
  ReorderListsPayload,
  KanbanThunkConfig
>('kanban/reorderLists', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.patch<ApiSuccessEnvelope<ListsApiData>>(
      `/boards/${payload.boardId}/lists/reorder`,
      { listIds: payload.listIds }
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const copyKanbanList = createAsyncThunk<CopyListResult, CopyListPayload, KanbanThunkConfig>(
  'kanban/copyList',
  async (payload, { rejectWithValue }) => {
    try {
      const response = await api.post<ApiSuccessEnvelope<CopyListResult>>(
        `/lists/${payload.listId}/copy`,
        {
          title: payload.title,
          targetBoardId: payload.targetBoardId
        }
      )
      return response.data.data
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage))
    }
  }
)

export const moveKanbanList = createAsyncThunk<ListApiData, MoveListPayload, KanbanThunkConfig>(
  'kanban/moveList',
  async (payload, { rejectWithValue }) => {
    try {
      const response = await api.post<ApiSuccessEnvelope<ListApiData>>(
        `/lists/${payload.listId}/move`,
        {
          targetBoardId: payload.targetBoardId,
          position: payload.position
        }
      )
      return response.data.data
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage))
    }
  }
)

export const sortKanbanListCards = createAsyncThunk<
  SortListCardsResult,
  SortListCardsPayload,
  KanbanThunkConfig
>('kanban/sortListCards', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.post<ApiSuccessEnvelope<SortListCardsResult>>(
      `/lists/${payload.listId}/sort`,
      {
        sortBy: payload.sortBy,
        direction: payload.direction,
        customFieldId: payload.customFieldId
      }
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const moveAllListCards = createAsyncThunk<
  MoveAllCardsResult,
  MoveAllCardsPayload,
  KanbanThunkConfig
>('kanban/moveAllCards', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.post<ApiSuccessEnvelope<MoveAllCardsResult>>(
      `/lists/${payload.sourceListId}/cards/move-all`,
      { targetListId: payload.targetListId }
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const archiveAllListCards = createAsyncThunk<
  ArchiveAllCardsResult,
  string,
  KanbanThunkConfig
>('kanban/archiveAllCards', async (listId, { rejectWithValue }) => {
  try {
    const response = await api.post<ApiSuccessEnvelope<ArchiveAllCardsResult>>(
      `/lists/${listId}/cards/archive-all`
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const archiveKanbanList = createAsyncThunk<ArchiveListResult, string, KanbanThunkConfig>(
  'kanban/archiveList',
  async (listId, { rejectWithValue }) => {
    try {
      const response = await api.post<ApiSuccessEnvelope<ArchiveListResult>>(
        `/lists/${listId}/archive`
      )
      return response.data.data
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage))
    }
  }
)

export const restoreKanbanList = createAsyncThunk<ListApiData, string, KanbanThunkConfig>(
  'kanban/restoreList',
  async (listId, { rejectWithValue }) => {
    try {
      const response = await api.post<ApiSuccessEnvelope<ListApiData>>(`/lists/${listId}/restore`)
      return response.data.data
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage))
    }
  }
)

export const deleteKanbanListPermanently = createAsyncThunk<
  DeleteListApiData,
  string,
  KanbanThunkConfig
>('kanban/deleteListPermanently', async (listId, { rejectWithValue }) => {
  try {
    const response = await api.delete<ApiSuccessEnvelope<DeleteListApiData>>(`/lists/${listId}`)
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const toggleKanbanListWatch = createAsyncThunk<
  WatchListApiData,
  ToggleListWatchPayload,
  KanbanThunkConfig
>('kanban/toggleListWatch', async (payload, { rejectWithValue }) => {
  try {
    const response = payload.isWatching
      ? await api.delete<ApiSuccessEnvelope<WatchListApiData>>(`/lists/${payload.listId}/watch`)
      : await api.post<ApiSuccessEnvelope<WatchListApiData>>(`/lists/${payload.listId}/watch`)
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const createKanbanCard = createAsyncThunk<CardApiData, CreateCardPayload, KanbanThunkConfig>(
  'kanban/createCard',
  async (payload, { rejectWithValue }) => {
    try {
      const response = await api.post<ApiSuccessEnvelope<CardApiData>>(
        `/lists/${payload.listId}/cards`,
        {
          title: payload.title,
          cardType: payload.cardType,
          linkUrl: payload.linkUrl,
          position: payload.position,
          dueDate: payload.dueDate
        }
      )
      return response.data.data
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage))
    }
  }
)

export const createKanbanCardFromTemplate = createAsyncThunk<
  CopyCardResult,
  CreateCardFromTemplatePayload,
  KanbanThunkConfig
>('kanban/createCardFromTemplate', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.post<ApiSuccessEnvelope<CopyCardResult>>(
      `/cards/${payload.templateCardId}/copy`,
      {
        targetListId: payload.targetListId,
        newTitle: payload.newTitle,
        copyChecklists: true,
        copyLabels: true,
        copyCustomFields: true
      }
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const moveKanbanCard = createAsyncThunk<MoveCardResult, MoveCardPayload, KanbanThunkConfig>(
  'kanban/moveCard',
  async (payload, { rejectWithValue }) => {
    try {
      const response = await api.post<ApiSuccessEnvelope<MoveCardResult>>(
        `/cards/${payload.cardId}/move`,
        {
          targetListId: payload.targetListId,
          targetBoardId: payload.targetBoardId,
          position: payload.position
        }
      )
      return response.data.data
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage))
    }
  }
)

export const archiveKanbanCard = createAsyncThunk<ArchiveCardResult, string, KanbanThunkConfig>(
  'kanban/archiveCard',
  async (cardId, { rejectWithValue }) => {
    try {
      const response = await api.post<ApiSuccessEnvelope<ArchiveCardResult>>(
        `/cards/${cardId}/archive`
      )
      return response.data.data
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage))
    }
  }
)

export const restoreKanbanCard = createAsyncThunk<CardApiData, string, KanbanThunkConfig>(
  'kanban/restoreCard',
  async (cardId, { rejectWithValue }) => {
    try {
      const response = await api.post<ApiSuccessEnvelope<CardApiData>>(`/cards/${cardId}/restore`)
      return response.data.data
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage))
    }
  }
)

export const deleteKanbanCardPermanently = createAsyncThunk<
  DeleteCardApiData,
  string,
  KanbanThunkConfig
>('kanban/deleteCardPermanently', async (cardId, { rejectWithValue }) => {
  try {
    const response = await api.delete<ApiSuccessEnvelope<DeleteCardApiData>>(`/cards/${cardId}`)
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const createKanbanLabel = createAsyncThunk<
  LabelApiData,
  CreateLabelPayload,
  KanbanThunkConfig
>('kanban/createLabel', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.post<ApiSuccessEnvelope<LabelApiData>>(
      `/boards/${payload.boardId}/labels`,
      { name: payload.name, colorKey: payload.colorKey }
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const updateKanbanLabel = createAsyncThunk<
  LabelApiData,
  UpdateLabelPayload,
  KanbanThunkConfig
>('kanban/updateLabel', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.patch<ApiSuccessEnvelope<LabelApiData>>(
      `/labels/${payload.labelId}`,
      { name: payload.name, colorKey: payload.colorKey }
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const deleteKanbanLabel = createAsyncThunk<DeleteLabelApiData, string, KanbanThunkConfig>(
  'kanban/deleteLabel',
  async (labelId, { rejectWithValue }) => {
    try {
      const response = await api.delete<ApiSuccessEnvelope<DeleteLabelApiData>>(
        `/labels/${labelId}`
      )
      return response.data.data
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage))
    }
  }
)

export const updateKanbanBoard = createAsyncThunk<
  BoardDetailResponse,
  UpdateBoardPayload,
  KanbanThunkConfig
>('kanban/updateBoard', async (payload, { rejectWithValue }) => {
  try {
    const { boardId, ...body } = payload
    const response = await api.patch<ApiSuccessEnvelope<BoardDetailApiData>>(
      `/boards/${boardId}`,
      body
    )
    return response.data.data.board
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const uploadKanbanBoardBackground = createAsyncThunk<
  BoardBackgroundUploadResult,
  UploadBoardBackgroundPayload,
  KanbanThunkConfig
>('kanban/uploadBackground', async (payload, { rejectWithValue }) => {
  try {
    const formData = new FormData()
    formData.append('background', payload.file)
    const response = await api.post<ApiSuccessEnvelope<BoardBackgroundUploadResult>>(
      `/boards/${payload.boardId}/background`,
      formData,
      {
        headers: {
          'Content-Type': 'multipart/form-data'
        }
      }
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const toggleKanbanBoardStar = createAsyncThunk<
  ToggleBoardStarResult,
  ToggleBoardStarInput,
  KanbanThunkConfig
>('kanban/toggleBoardStar', async (payload, { rejectWithValue }) => {
  try {
    const response = payload.isStarred
      ? await api.delete<ApiSuccessEnvelope<ToggleBoardStarResult>>(
          `/boards/${payload.boardId}/star`
        )
      : await api.post<ApiSuccessEnvelope<ToggleBoardStarResult>>(`/boards/${payload.boardId}/star`)
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const toggleKanbanBoardWatch = createAsyncThunk<
  BoardWatchApiData,
  ToggleBoardWatchPayload,
  KanbanThunkConfig
>('kanban/toggleBoardWatch', async (payload, { rejectWithValue }) => {
  try {
    const response = payload.isWatching
      ? await api.delete<ApiSuccessEnvelope<BoardWatchApiData>>(`/boards/${payload.boardId}/watch`)
      : await api.post<ApiSuccessEnvelope<BoardWatchApiData>>(`/boards/${payload.boardId}/watch`)
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const toggleKanbanBoardMute = createAsyncThunk<
  BoardMuteApiData,
  ToggleBoardMutePayload,
  KanbanThunkConfig
>('kanban/toggleBoardMute', async (payload, { rejectWithValue }) => {
  try {
    const response = payload.isMuted
      ? await api.delete<ApiSuccessEnvelope<BoardMuteApiData>>(`/boards/${payload.boardId}/mute`)
      : await api.post<ApiSuccessEnvelope<BoardMuteApiData>>(`/boards/${payload.boardId}/mute`)
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const copyKanbanBoard = createAsyncThunk<
  CopyBoardResult,
  CopyBoardPayload,
  KanbanThunkConfig
>('kanban/copyBoard', async (payload, { rejectWithValue }) => {
  try {
    const { boardId, ...body } = payload
    const response = await api.post<ApiSuccessEnvelope<CopyBoardResult>>(
      `/boards/${boardId}/copy`,
      body
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const convertKanbanBoardToTemplate = createAsyncThunk<
  ConvertBoardTemplateApiData,
  ConvertBoardToTemplatePayload,
  KanbanThunkConfig
>('kanban/convertBoardToTemplate', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.post<ApiSuccessEnvelope<ConvertBoardTemplateApiData>>(
      `/boards/${payload.boardId}/convert-to-template`,
      {
        category: payload.category,
        visibility: payload.visibility
      }
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const revokeKanbanBoardShareLink = createAsyncThunk<
  RevokeShareLinkResult,
  RevokeBoardShareLinkPayload,
  KanbanThunkConfig
>('kanban/revokeShareLink', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.post<ApiSuccessEnvelope<RevokeShareLinkResult>>(
      `/boards/${payload.boardId}/share-link/revoke`,
      { disablePublic: payload.disablePublic }
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const closeKanbanBoard = createAsyncThunk<BoardDetailResponse, string, KanbanThunkConfig>(
  'kanban/closeBoard',
  async (boardId, { rejectWithValue }) => {
    try {
      const response = await api.post<ApiSuccessEnvelope<BoardDetailApiData>>(
        `/boards/${boardId}/close`
      )
      return response.data.data.board
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage))
    }
  }
)

export const fetchKanbanBoardMembers = createAsyncThunk<
  BoardMembersApiData,
  string,
  KanbanThunkConfig
>('kanban/fetchMembers', async (boardId, { rejectWithValue, signal }) => {
  try {
    const response = await api.get<ApiSuccessEnvelope<BoardMembersApiData>>(
      `/boards/${boardId}/members`,
      { signal }
    )
    return response.data.data
  } catch (error) {
    if (isRequestCanceled(error)) {
      throw error
    }
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const addKanbanBoardMember = createAsyncThunk<
  BoardMemberApiData,
  AddBoardMemberPayload,
  KanbanThunkConfig
>('kanban/addMember', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.post<ApiSuccessEnvelope<BoardMemberApiData>>(
      `/boards/${payload.boardId}/members`,
      { userId: payload.userId, role: payload.role }
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const updateKanbanBoardMemberRole = createAsyncThunk<
  BoardMemberApiData,
  UpdateBoardMemberRolePayload,
  KanbanThunkConfig
>('kanban/updateMemberRole', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.patch<ApiSuccessEnvelope<BoardMemberApiData>>(
      `/boards/${payload.boardId}/members/${payload.memberUserId}`,
      { role: payload.role }
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const removeKanbanBoardMember = createAsyncThunk<
  RemoveBoardMemberApiData,
  RemoveBoardMemberPayload,
  KanbanThunkConfig
>('kanban/removeMember', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.delete<ApiSuccessEnvelope<RemoveBoardMemberApiData>>(
      `/boards/${payload.boardId}/members/${payload.memberUserId}`
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const fetchKanbanBoardActivity = createAsyncThunk<
  BoardActivityResponse,
  FetchBoardActivityPayload,
  KanbanThunkConfig
>('kanban/fetchActivity', async (payload, { rejectWithValue, signal }) => {
  try {
    const response = await api.get<ApiSuccessEnvelope<BoardActivityResponse>>(
      `/boards/${payload.boardId}/activity`,
      {
        params: {
          onlyComments: payload.onlyComments ? 'true' : 'false',
          actorId: payload.actorId || undefined,
          actionType: payload.actionType || undefined,
          from: payload.from || undefined,
          to: payload.to || undefined,
          limit: payload.limit ?? 50,
          offset: payload.offset ?? 0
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

export const fetchKanbanBoardArchived = createAsyncThunk<
  BoardArchivedResponse,
  string,
  KanbanThunkConfig
>('kanban/fetchArchived', async (boardId, { rejectWithValue, signal }) => {
  try {
    const response = await api.get<ApiSuccessEnvelope<BoardArchivedResponse>>(
      `/boards/${boardId}/archived`,
      { signal }
    )
    return response.data.data
  } catch (error) {
    if (isRequestCanceled(error)) {
      throw error
    }
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const createKanbanCustomField = createAsyncThunk<
  CustomFieldApiData,
  CreateCustomFieldPayload,
  KanbanThunkConfig
>('kanban/createCustomField', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.post<ApiSuccessEnvelope<CustomFieldApiData>>(
      `/boards/${payload.boardId}/custom-fields`,
      {
        name: payload.name,
        fieldType: payload.fieldType,
        showOnFront: payload.showOnFront ?? true,
        options: payload.options
      }
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const deleteKanbanCustomField = createAsyncThunk<
  DeleteCustomFieldApiData,
  DeleteCustomFieldPayload,
  KanbanThunkConfig
>('kanban/deleteCustomField', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.delete<ApiSuccessEnvelope<DeleteCustomFieldApiData>>(
      `/boards/${payload.boardId}/custom-fields/${payload.fieldId}`
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const fetchKanbanStickers = createAsyncThunk<
  StickersApiData,
  string | undefined,
  KanbanThunkConfig
>('kanban/fetchStickers', async (workspaceId, { rejectWithValue, signal }) => {
  try {
    const response = await api.get<ApiSuccessEnvelope<StickersApiData>>('/stickers', {
      params: workspaceId ? { workspaceId } : undefined,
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

export const undoKanbanActivity = createAsyncThunk<UndoActivityResult, string, KanbanThunkConfig>(
  'kanban/undoActivity',
  async (activityId, { rejectWithValue }) => {
    try {
      const response = await api.post<ApiSuccessEnvelope<UndoActivityResult>>(
        `/activity/${activityId}/undo`
      )
      return response.data.data
    } catch (error) {
      return rejectWithValue(extractApiError(error, defaultErrorMessage))
    }
  }
)

const kanbanSlice = createSlice({
  name: 'kanban',
  initialState,
  reducers: {
    clearKanbanState: () => initialState,
    clearKanbanUndo: state => {
      state.lastUndo = null
    },
    setKanbanUndo: (state, action: PayloadAction<PendingUndoAction | null>) => {
      state.lastUndo = action.payload
    },
    syncKanbanCardCounters: (state, action: PayloadAction<SyncKanbanCardCountersPayload>) => {
      const next = action.payload.counters
      for (const list of state.lists) {
        for (const card of list.cards) {
          if (card.id === action.payload.cardId) {
            const current = card.counters
            if (
              current.commentsCount === next.commentsCount &&
              current.attachmentsCount === next.attachmentsCount &&
              current.votesCount === next.votesCount &&
              current.checklistItemsTotal === next.checklistItemsTotal &&
              current.checklistItemsCompleted === next.checklistItemsCompleted
            ) {
              continue
            }
            card.counters = next
          }
        }
      }
    }
  },
  extraReducers: builder => {
    builder
      .addCase(fetchKanbanBoard.pending, (state, action) => {
        state.activeBoardRequestId = action.meta.requestId
        if (!action.meta.arg.background) {
          state.loading = true
          state.error = null
        }
      })
      .addCase(fetchKanbanBoard.fulfilled, (state, action) => {
        if (state.activeBoardRequestId !== action.meta.requestId) {
          return
        }
        state.activeBoardRequestId = null
        const { full, detail, isPublicRoute, isOfflineSnapshot, offlineSavedAt } = action.payload
        state.loading = false
        state.error = null
        state.board = full.board
        state.workspace = full.workspace
        state.effectiveRole = full.effectiveRole
        state.readOnly = isOfflineSnapshot ? true : full.readOnly
        state.canWrite = isOfflineSnapshot ? false : full.canWrite
        state.canManageBoard = isOfflineSnapshot ? false : full.canManageBoard
        state.customFieldsReadOnly = isOfflineSnapshot ? true : full.customFieldsReadOnly
        state.isPublicRoute = isPublicRoute
        state.isOfflineSnapshot = isOfflineSnapshot
        state.offlineSavedAt = offlineSavedAt
        state.lists = full.lists
        state.labels = full.labels
        state.customFields = full.customFields
        state.isStarred = detail?.isStarred ?? false
        state.isWatching = detail?.isWatching ?? false
        state.isMuted = detail?.isMuted ?? false
        state.members = detail?.members ?? []
        state.admins = detail?.admins ?? []
        state.pendingCardMoveRollbacks = {}
        state.pendingListReorderRollbacks = {}
      })
      .addCase(fetchKanbanBoard.rejected, (state, action) => {
        if (state.activeBoardRequestId !== action.meta.requestId) {
          return
        }
        state.activeBoardRequestId = null
        if (action.meta.aborted) {
          return
        }
        if (!action.meta.arg.background) {
          state.loading = false
          state.error = action.payload?.message ?? defaultErrorMessage
        }
      })

      .addCase(createKanbanList.fulfilled, (state, action) => {
        const created = action.payload.list
        const exists = state.lists.some(item => item.id === created.id)
        if (!exists) {
          state.lists.push({
            ...created,
            isWatching: false,
            cards: []
          })
          state.lists.sort((left, right) => left.position - right.position)
        }
      })

      .addCase(updateKanbanList.fulfilled, (state, action) => {
        const updated = action.payload.list
        const target = state.lists.find(item => item.id === updated.id)
        if (target) {
          target.title = updated.title
          target.wipLimit = updated.wipLimit
          target.colorKey = updated.colorKey
          target.position = updated.position
          target.updatedAt = updated.updatedAt
        }
      })

      .addCase(reorderKanbanLists.pending, (state, action) => {
        state.pendingListReorderRollbacks[action.meta.requestId] = {
          previousOrder: state.lists.map(list => ({
            id: list.id,
            position: list.position
          }))
        }
        const listById = new Map(state.lists.map(list => [list.id, list]))
        const reordered: BoardFullListItem[] = []
        action.meta.arg.listIds.forEach((id, idx) => {
          const found = listById.get(id)
          if (found) {
            found.position = (idx + 1) * 1000
            reordered.push(found)
            listById.delete(id)
          }
        })
        for (const remaining of listById.values()) {
          reordered.push(remaining)
        }
        state.lists = reordered
      })
      .addCase(reorderKanbanLists.fulfilled, (state, action) => {
        const positionMap = new Map(action.payload.lists.map(list => [list.id, list.position]))
        state.lists.forEach(list => {
          const nextPosition = positionMap.get(list.id)
          if (nextPosition !== undefined) {
            list.position = nextPosition
          }
        })
        state.lists.sort((left, right) => left.position - right.position)
        delete state.pendingListReorderRollbacks[action.meta.requestId]
      })
      .addCase(reorderKanbanLists.rejected, (state, action) => {
        const rollback = state.pendingListReorderRollbacks[action.meta.requestId]
        delete state.pendingListReorderRollbacks[action.meta.requestId]
        if (!rollback) {
          return
        }
        const listById = new Map(state.lists.map(list => [list.id, list]))
        const restored: BoardFullListItem[] = []
        rollback.previousOrder.forEach(entry => {
          const current = listById.get(entry.id)
          if (current) {
            current.position = entry.position
            restored.push(current)
            listById.delete(entry.id)
          }
        })
        for (const extra of listById.values()) {
          restored.push(extra)
        }
        state.lists = restored
      })

      .addCase(moveKanbanList.fulfilled, (state, action) => {
        const moved = action.payload.list
        if (state.board && moved.boardId !== state.board.id) {
          state.lists = state.lists.filter(list => list.id !== moved.id)
          return
        }
        const target = state.lists.find(list => list.id === moved.id)
        if (target) {
          target.position = moved.position
          target.updatedAt = moved.updatedAt
          state.lists.sort((left, right) => left.position - right.position)
        }
      })

      .addCase(sortKanbanListCards.fulfilled, (state, action) => {
        const { listId, orderedCardIds } = action.payload
        const target = state.lists.find(list => list.id === listId)
        if (!target) {
          return
        }
        const cardById = new Map(target.cards.map(card => [card.id, card]))
        const sortedCards: BoardFullCardItem[] = []
        orderedCardIds.forEach((id, index) => {
          const card = cardById.get(id)
          if (card) {
            sortedCards.push({ ...card, position: (index + 1) * 1000 })
            cardById.delete(id)
          }
        })
        for (const remaining of cardById.values()) {
          sortedCards.push(remaining)
        }
        target.cards = sortedCards
      })

      .addCase(moveAllListCards.fulfilled, (state, action) => {
        const { sourceListId, targetListId } = action.payload
        const source = state.lists.find(list => list.id === sourceListId)
        const target = state.lists.find(list => list.id === targetListId)
        if (!source) {
          return
        }
        if (target) {
          const basePosition =
            target.cards.length > 0 ? target.cards[target.cards.length - 1].position : 0
          const movedCards = source.cards.map((card, index) => ({
            ...card,
            listId: targetListId,
            position: basePosition + (index + 1) * 1000
          }))
          target.cards.push(...movedCards)
        }
        source.cards = []
      })

      .addCase(archiveAllListCards.fulfilled, (state, action) => {
        const target = state.lists.find(list => list.id === action.payload.listId)
        if (target) {
          target.cards = []
        }
      })

      .addCase(archiveKanbanList.fulfilled, (state, action) => {
        const archived = action.payload.list
        state.lists = state.lists.filter(list => list.id !== archived.id)
        state.archivedLists.unshift({
          id: archived.id,
          title: archived.title,
          position: archived.position,
          colorKey: archived.colorKey,
          wipLimit: archived.wipLimit,
          archivedAt: archived.archivedAt
        })
      })

      .addCase(restoreKanbanList.fulfilled, (state, action) => {
        const restored = action.payload.list
        state.archivedLists = state.archivedLists.filter(item => item.id !== restored.id)
        const exists = state.lists.some(list => list.id === restored.id)
        if (!exists) {
          state.lists.push({
            ...restored,
            isWatching: false,
            cards: []
          })
          state.lists.sort((left, right) => left.position - right.position)
        }
      })

      .addCase(deleteKanbanListPermanently.fulfilled, (state, action) => {
        state.archivedLists = state.archivedLists.filter(item => item.id !== action.payload.listId)
        state.lists = state.lists.filter(item => item.id !== action.payload.listId)
      })

      .addCase(toggleKanbanListWatch.fulfilled, (state, action) => {
        const target = state.lists.find(list => list.id === action.payload.listId)
        if (target) {
          target.isWatching = action.payload.isWatching
        }
      })

      .addCase(createKanbanCard.fulfilled, (state, action) => {
        const created = action.payload.card
        const target = state.lists.find(list => list.id === created.listId)
        if (target && !target.cards.some(card => card.id === created.id)) {
          target.cards.push(toFullCardFromSummary(created))
          target.cards.sort((left, right) => left.position - right.position)
        }
      })

      .addCase(createKanbanCardFromTemplate.fulfilled, (state, action) => {
        const created = action.payload.card
        const target = state.lists.find(list => list.id === created.listId)
        if (target && !target.cards.some(card => card.id === created.id)) {
          target.cards.push(toFullCardFromSummary(created))
          target.cards.sort((left, right) => left.position - right.position)
        }
      })

      .addCase(moveKanbanCard.pending, (state, action) => {
        const { cardId, sourceListId, targetListId, targetIndex, position } = action.meta.arg
        const sourceList = state.lists.find(list => list.id === sourceListId)
        const targetList = state.lists.find(list => list.id === targetListId)
        if (!sourceList || !targetList) {
          return
        }
        const cardIdx = sourceList.cards.findIndex(card => card.id === cardId)
        if (cardIdx === -1) {
          return
        }
        state.pendingCardMoveRollbacks[action.meta.requestId] = {
          cardId,
          previousListId: sourceListId,
          previousIndex: cardIdx,
          previousPosition: sourceList.cards[cardIdx].position
        }
        const [movedCard] = sourceList.cards.splice(cardIdx, 1)
        movedCard.listId = targetListId
        movedCard.position = position
        const clampedIndex = Math.max(0, Math.min(targetIndex, targetList.cards.length))
        targetList.cards.splice(clampedIndex, 0, movedCard)
      })
      .addCase(moveKanbanCard.fulfilled, (state, action) => {
        const serverCard = action.payload.card
        const movedToOtherBoard = Boolean(state.board && serverCard.boardId !== state.board.id)
        for (const list of state.lists) {
          if (movedToOtherBoard) {
            list.cards = list.cards.filter(card => card.id !== serverCard.id)
            continue
          }
          const match = list.cards.find(card => card.id === serverCard.id)
          if (match) {
            match.listId = serverCard.listId
            match.position = serverCard.position
            match.updatedAt = serverCard.updatedAt
          }
        }
        delete state.pendingCardMoveRollbacks[action.meta.requestId]
      })
      .addCase(moveKanbanCard.rejected, (state, action) => {
        const rollback = state.pendingCardMoveRollbacks[action.meta.requestId]
        delete state.pendingCardMoveRollbacks[action.meta.requestId]
        if (!rollback) {
          return
        }
        let movedCard: BoardFullCardItem | null = null
        for (const list of state.lists) {
          const idx = list.cards.findIndex(card => card.id === rollback.cardId)
          if (idx !== -1) {
            const [removed] = list.cards.splice(idx, 1)
            movedCard = removed
            break
          }
        }
        if (!movedCard) {
          return
        }
        const previousList = state.lists.find(list => list.id === rollback.previousListId)
        if (!previousList) {
          return
        }
        movedCard.listId = rollback.previousListId
        movedCard.position = rollback.previousPosition
        const clampedIndex = Math.max(
          0,
          Math.min(rollback.previousIndex, previousList.cards.length)
        )
        previousList.cards.splice(clampedIndex, 0, movedCard)
      })

      .addCase(archiveKanbanCard.fulfilled, (state, action) => {
        const archived = action.payload.card
        let sourceListTitle = ''
        for (const list of state.lists) {
          const found = list.cards.find(card => card.id === archived.id)
          if (found) {
            sourceListTitle = list.title
            list.cards = list.cards.filter(card => card.id !== archived.id)
            break
          }
        }
        state.archivedCards.unshift({
          id: archived.id,
          listId: archived.listId,
          listTitle: sourceListTitle,
          title: archived.title,
          position: archived.position,
          dueDate: archived.dueDate,
          isDone: archived.isDone,
          archivedAt: archived.archivedAt
        })
      })

      .addCase(restoreKanbanCard.fulfilled, (state, action) => {
        const restored = action.payload.card
        state.archivedCards = state.archivedCards.filter(item => item.id !== restored.id)
        const target = state.lists.find(list => list.id === restored.listId)
        if (target && !target.cards.some(card => card.id === restored.id)) {
          target.cards.push(toFullCardFromSummary(restored))
          target.cards.sort((left, right) => left.position - right.position)
        }
      })

      .addCase(deleteKanbanCardPermanently.fulfilled, (state, action) => {
        state.archivedCards = state.archivedCards.filter(item => item.id !== action.payload.cardId)
      })

      .addCase(createKanbanLabel.fulfilled, (state, action) => {
        state.labels.push(action.payload.label)
      })
      .addCase(updateKanbanLabel.fulfilled, (state, action) => {
        const updated = action.payload.label
        const index = state.labels.findIndex(label => label.id === updated.id)
        if (index !== -1) {
          state.labels[index] = updated
        }
      })
      .addCase(deleteKanbanLabel.fulfilled, (state, action) => {
        const removedId = action.payload.labelId
        state.labels = state.labels.filter(label => label.id !== removedId)
        state.lists.forEach(list => {
          list.cards.forEach(card => {
            card.labelIds = card.labelIds.filter(id => id !== removedId)
          })
        })
      })

      .addCase(updateKanbanBoard.fulfilled, (state, action) => {
        const updated = action.payload
        state.board = {
          id: updated.id,
          workspaceId: updated.workspaceId,
          collectionId: updated.collectionId,
          title: updated.title,
          description: updated.description,
          visibility: updated.visibility,
          publicShareToken: updated.publicShareToken,
          backgroundType: updated.backgroundType,
          backgroundValue: updated.backgroundValue,
          isClosed: updated.isClosed,
          closedAt: updated.closedAt,
          isTemplate: updated.isTemplate,
          templateCategory: updated.templateCategory,
          templateVisibility: updated.templateVisibility,
          settings: updated.settings,
          createdBy: updated.createdBy,
          createdAt: updated.createdAt,
          updatedAt: updated.updatedAt
        }
        state.isStarred = updated.isStarred
        state.isWatching = updated.isWatching
        state.isMuted = updated.isMuted
        state.members = updated.members
        state.admins = updated.admins
      })

      .addCase(uploadKanbanBoardBackground.fulfilled, (state, action) => {
        if (state.board && state.board.id === action.payload.boardId) {
          state.board.backgroundType = action.payload.backgroundType
          state.board.backgroundValue = action.payload.backgroundValue
        }
      })

      .addCase(toggleKanbanBoardStar.fulfilled, (state, action) => {
        if (state.board && state.board.id === action.payload.boardId) {
          state.isStarred = action.payload.isStarred
        }
      })

      .addCase(toggleKanbanBoardWatch.fulfilled, (state, action) => {
        if (state.board && state.board.id === action.payload.boardId) {
          state.isWatching = action.payload.isWatching
        }
      })

      .addCase(toggleKanbanBoardMute.fulfilled, (state, action) => {
        if (state.board && state.board.id === action.payload.boardId) {
          state.isMuted = action.payload.isMuted
        }
      })

      .addCase(convertKanbanBoardToTemplate.fulfilled, (state, action) => {
        if (state.board) {
          state.board.isTemplate = true
          state.board.templateCategory = action.payload.template.category
          state.board.templateVisibility = action.payload.template.visibility
        }
      })

      .addCase(revokeKanbanBoardShareLink.fulfilled, (state, action) => {
        if (state.board && state.board.id === action.payload.boardId) {
          state.board.visibility = action.payload.visibility
          state.board.publicShareToken = action.payload.publicShareToken
        }
      })

      .addCase(closeKanbanBoard.fulfilled, (state, action) => {
        if (state.board && state.board.id === action.payload.id) {
          state.board.isClosed = true
          state.board.closedAt = action.payload.closedAt
          state.readOnly = true
          state.canWrite = false
        }
      })

      .addCase(fetchKanbanBoardMembers.fulfilled, (state, action) => {
        state.members = action.payload.members
        state.admins = action.payload.members.filter(member => member.role === 'admin')
      })
      .addCase(addKanbanBoardMember.fulfilled, (state, action) => {
        const added = action.payload.member
        const index = state.members.findIndex(member => member.userId === added.userId)
        if (index === -1) {
          state.members.push(added)
        } else {
          state.members[index] = added
        }
        state.admins = state.members.filter(member => member.role === 'admin')
      })
      .addCase(updateKanbanBoardMemberRole.fulfilled, (state, action) => {
        const updated = action.payload.member
        const index = state.members.findIndex(member => member.userId === updated.userId)
        if (index !== -1) {
          state.members[index] = updated
        }
        state.admins = state.members.filter(member => member.role === 'admin')
      })
      .addCase(removeKanbanBoardMember.fulfilled, (state, action) => {
        state.members = state.members.filter(
          member => member.userId !== action.payload.memberUserId
        )
        state.admins = state.members.filter(member => member.role === 'admin')
      })

      .addCase(fetchKanbanBoardActivity.pending, (state, action) => {
        state.activeActivityRequestId = action.meta.requestId
        state.activityLoading = true
      })
      .addCase(fetchKanbanBoardActivity.fulfilled, (state, action) => {
        if (state.activeActivityRequestId === action.meta.requestId) {
          state.activeActivityRequestId = null
          state.activityLoading = false
        }
        state.activityItems = action.payload.items
        state.activityTotal = action.payload.pagination.total
      })
      .addCase(fetchKanbanBoardActivity.rejected, (state, action) => {
        if (state.activeActivityRequestId === action.meta.requestId) {
          state.activeActivityRequestId = null
          state.activityLoading = false
        }
      })

      .addCase(fetchKanbanBoardArchived.pending, (state, action) => {
        state.activeArchivedRequestId = action.meta.requestId
        state.archivedLoading = true
      })
      .addCase(fetchKanbanBoardArchived.fulfilled, (state, action) => {
        if (state.activeArchivedRequestId === action.meta.requestId) {
          state.activeArchivedRequestId = null
          state.archivedLoading = false
        }
        state.archivedLists = action.payload.lists
        state.archivedCards = action.payload.cards
      })
      .addCase(fetchKanbanBoardArchived.rejected, (state, action) => {
        if (state.activeArchivedRequestId === action.meta.requestId) {
          state.activeArchivedRequestId = null
          state.archivedLoading = false
        }
      })

      .addCase(createKanbanCustomField.fulfilled, (state, action) => {
        state.customFields.push(action.payload.field)
      })
      .addCase(deleteKanbanCustomField.fulfilled, (state, action) => {
        state.customFields = state.customFields.filter(field => field.id !== action.payload.fieldId)
      })

      .addCase(fetchKanbanStickers.fulfilled, (state, action) => {
        state.stickers = action.payload.stickers
      })

      .addCase(uploadCustomSticker.fulfilled, (state, action) => {
        const exists = state.stickers.some(item => item.id === action.payload.sticker.id)
        if (!exists) {
          state.stickers.unshift(action.payload.sticker)
        }
      })

      .addCase(fetchCardDetail.fulfilled, (state, action) => {
        const detail = action.payload
        const checklistTotal = detail.checklists.reduce((sum, cl) => sum + cl.items.length, 0)
        const checklistDone = detail.checklists.reduce(
          (sum, cl) => sum + cl.items.filter(item => item.isCompleted).length,
          0
        )
        for (const list of state.lists) {
          for (const card of list.cards) {
            if (card.id !== detail.id) {
              continue
            }
            Object.assign(card, {
              title: detail.title,
              description: detail.description,
              cardType: detail.cardType,
              linkUrl: detail.linkUrl,
              isSeparator: detail.isSeparator,
              isDone: detail.isDone,
              doneAt: detail.doneAt,
              startDate: detail.startDate,
              dueDate: detail.dueDate,
              dueReminderMinutes: detail.dueReminderMinutes,
              coverType: detail.coverType,
              coverValue: detail.coverValue,
              coverSize: detail.coverSize,
              locationName: detail.locationName,
              locationLat: detail.locationLat,
              locationLng: detail.locationLng,
              isArchived: detail.isArchived,
              archivedAt: detail.archivedAt,
              version: detail.version,
              updatedAt: detail.updatedAt,
              labelIds: detail.labels.map(label => label.id),
              members: detail.members,
              stickers: detail.stickers,
              customFieldValues: detail.customFieldValues,
              counters: {
                commentsCount: detail.comments.length,
                attachmentsCount: detail.attachments.length,
                votesCount: detail.votesCount,
                checklistItemsTotal: checklistTotal,
                checklistItemsCompleted: checklistDone
              }
            })
          }
        }
      })

      .addCase(updateCardDetail.fulfilled, (state, action) => {
        const updated = action.payload
        for (const list of state.lists) {
          for (const card of list.cards) {
            if (card.id === updated.id) {
              Object.assign(card, updated)
            }
          }
        }
      })

      .addCase(toggleCardTemplate.fulfilled, (state, action) => {
        const updated = action.payload
        for (const list of state.lists) {
          for (const card of list.cards) {
            if (card.id === updated.id) {
              card.cardType = updated.cardType
              card.version = updated.version
              card.updatedAt = updated.updatedAt
            }
          }
        }
      })

      .addCase(toggleCardLabel.fulfilled, (state, action) => {
        const { cardId, labelId, assigned } = action.payload
        for (const list of state.lists) {
          for (const card of list.cards) {
            if (card.id !== cardId) {
              continue
            }
            if (assigned) {
              if (!card.labelIds.includes(labelId)) {
                card.labelIds.push(labelId)
              }
            } else {
              card.labelIds = card.labelIds.filter(id => id !== labelId)
            }
          }
        }
      })

      .addCase(toggleCardMember.fulfilled, (state, action) => {
        const { cardId, memberUserId, assigned, member } = action.payload
        for (const list of state.lists) {
          for (const card of list.cards) {
            if (card.id !== cardId) {
              continue
            }
            if (assigned && member) {
              if (!card.members.some(entry => entry.userId === memberUserId)) {
                card.members.push(member)
              }
            } else {
              card.members = card.members.filter(entry => entry.userId !== memberUserId)
            }
          }
        }
      })

      .addCase(toggleCardVote.fulfilled, (state, action) => {
        for (const list of state.lists) {
          for (const card of list.cards) {
            if (card.id === action.payload.cardId) {
              card.counters.votesCount = action.payload.votesCount
            }
          }
        }
      })

      .addCase(copyCardDetail.fulfilled, (state, action) => {
        const copied = action.payload.card
        const targetList = state.lists.find(list => list.id === copied.listId)
        if (targetList && !targetList.cards.some(card => card.id === copied.id)) {
          targetList.cards.push(toFullCardFromSummary(copied))
          targetList.cards.sort((left, right) => left.position - right.position)
        }
      })

      .addCase(uploadCardAttachment.fulfilled, (state, action) => {
        for (const list of state.lists) {
          for (const card of list.cards) {
            if (card.id === action.payload.attachment.cardId) {
              card.counters.attachmentsCount += 1
            }
          }
        }
      })

      .addCase(updateCardAttachmentCover.fulfilled, (state, action) => {
        const att = action.payload.attachment
        for (const list of state.lists) {
          for (const card of list.cards) {
            if (card.id === att.cardId) {
              if (att.isCover) {
                card.coverType = 'attachment'
                card.coverValue = att.downloadUrl
              } else if (card.coverType === 'attachment') {
                card.coverType = 'none'
                card.coverValue = null
              }
            }
          }
        }
      })

      .addCase(createCardComment.fulfilled, (state, action) => {
        for (const list of state.lists) {
          for (const card of list.cards) {
            if (card.id === action.payload.comment.cardId) {
              card.counters.commentsCount += 1
            }
          }
        }
      })

      .addCase(upsertCardCustomFieldValue.fulfilled, (state, action) => {
        const updatedVal = action.payload.value
        for (const list of state.lists) {
          for (const card of list.cards) {
            if (card.id !== updatedVal.cardId) {
              continue
            }
            const idx = card.customFieldValues.findIndex(v => v.fieldId === updatedVal.fieldId)
            if (idx === -1) {
              card.customFieldValues.push(updatedVal)
            } else {
              card.customFieldValues[idx] = updatedVal
            }
          }
        }
      })

      .addCase(applyCardSticker.fulfilled, (state, action) => {
        const applied = action.payload.sticker
        for (const list of state.lists) {
          for (const card of list.cards) {
            if (card.id === applied.cardId) {
              card.stickers.push(applied)
            }
          }
        }
      })

      .addCase(removeCardSticker.fulfilled, (state, action) => {
        for (const list of state.lists) {
          for (const card of list.cards) {
            if (card.id === action.payload.cardId) {
              card.stickers = card.stickers.filter(s => s.id !== action.payload.cardStickerId)
            }
          }
        }
      })

      .addCase(undoKanbanActivity.fulfilled, (state, action) => {
        state.lastUndo = null
        const targetItem = state.activityItems.find(item => item.id === action.payload.activityId)
        if (targetItem) {
          targetItem.undoneAt = action.payload.undoneAt
        }
      })

      .addCase(forceSignOut, () => initialState)
      .addCase(logoutUser.fulfilled, () => initialState)
  }
})

export const { clearKanbanState, clearKanbanUndo, setKanbanUndo, syncKanbanCardCounters } =
  kanbanSlice.actions

export const kanbanReducer = kanbanSlice.reducer
