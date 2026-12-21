import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit'
import { forceSignOut, logoutUser } from '@/store/slices/authSlice'
import type { ApiSuccessEnvelope } from '@/types/auth'
import type {
  ApplyCardStickerPayload,
  AssignCardMemberApiData,
  AttachmentApiData,
  CardDetailApiData,
  CardDetailResponse,
  CardDetailSliceState,
  CardLabelTogglePayload,
  CardLabelToggleResult,
  CardMemberTogglePayload,
  CardMemberToggleResult,
  CardMuteApiData,
  CardMuteTogglePayload,
  CardStickerApiData,
  CardTemplateTogglePayload,
  CardVoteApiData,
  CardVoteTogglePayload,
  CardWatchApiData,
  CardWatchTogglePayload,
  ChecklistApiData,
  ChecklistItemApiData,
  ChecklistItemsApiData,
  ChecklistSummaryApiData,
  CommentApiData,
  CopyCardDetailPayload,
  CopyCardDetailResult,
  CreateCardMirrorApiData,
  CreateCardMirrorPayload,
  CreateChecklistItemPayload,
  CreateChecklistPayload,
  CreateCommentApiData,
  CreateCommentPayload,
  CustomFieldValueApiData,
  DeleteAttachmentApiData,
  DeleteCardMirrorApiData,
  DeleteCardStickerApiData,
  DeleteCardStickerResult,
  DeleteChecklistApiData,
  DeleteChecklistItemApiData,
  DeleteChecklistItemPayload,
  DeleteChecklistItemResult,
  DeleteCommentApiData,
  FetchCardDetailInput,
  RemoveCardMemberApiData,
  RemoveCardStickerPayload,
  ReorderChecklistItemsPayload,
  ReorderChecklistItemsResult,
  StickerApiData,
  ToggleCommentReactionPayload,
  ToggleCommentReactionResult,
  UpdateAttachmentCoverPayload,
  UpdateCardPayload,
  UpdateChecklistItemPayload,
  UpdateChecklistPayload,
  UpdateCommentPayload,
  UploadAttachmentPayload,
  UploadCustomStickerPayload,
  UpsertCustomFieldValuePayload
} from '@/types/cardDetail'
import type { CardApiData, CardSummaryItem } from '@/types/kanban'
import type { CardDetailThunkConfig } from '@/types/store'
import { api, extractApiError, isRequestCanceled } from '@/utils/api'

const defaultErrorMessage =
  'No pudimos completar la solicitud. Intenta nuevamente en unos momentos.'

const initialState: CardDetailSliceState = {
  card: null,
  loading: false,
  error: null,
  saving: false,
  conflict: null,
  activeRequestId: null
}

const buildPublicFallbackCard = (input: FetchCardDetailInput): CardDetailResponse | null => {
  const source = input.fallbackCard
  if (!source) {
    return null
  }
  const labels = (input.fallbackLabels ?? []).filter(label => source.labelIds.includes(label.id))
  return {
    ...source,
    members: source.members,
    labels,
    checklists: [],
    attachments: [],
    comments: [],
    votesCount: source.counters.votesCount,
    hasVoted: false,
    customFieldValues: source.customFieldValues,
    customFieldsReadOnly: true,
    stickers: source.stickers,
    mirrors: [],
    isWatched: false,
    isMuted: false,
    permissions: {
      effectiveRole: 'observer',
      readOnly: true,
      canWrite: false,
      canManageBoard: false,
      canComment: false
    }
  }
}

export const fetchCardDetail = createAsyncThunk<
  CardDetailResponse,
  FetchCardDetailInput,
  CardDetailThunkConfig
>('cardDetail/fetch', async (input, { rejectWithValue, signal }) => {
  if (input.isPublicReadOnly) {
    const fallback = buildPublicFallbackCard(input)
    if (fallback) {
      return fallback
    }
  }

  try {
    const response = await api.get<ApiSuccessEnvelope<CardDetailApiData>>(
      `/cards/${input.cardId}`,
      { signal }
    )
    return response.data.data.card
  } catch (error) {
    if (isRequestCanceled(error)) {
      throw error
    }
    const fallback = input.isPublicReadOnly ? buildPublicFallbackCard(input) : null
    if (fallback) {
      return fallback
    }
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const updateCardDetail = createAsyncThunk<
  CardSummaryItem,
  UpdateCardPayload,
  CardDetailThunkConfig
>('cardDetail/update', async (payload, { rejectWithValue }) => {
  try {
    const { cardId, ...body } = payload
    const response = await api.patch<ApiSuccessEnvelope<CardApiData>>(`/cards/${cardId}`, body)
    return response.data.data.card
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const toggleCardLabel = createAsyncThunk<
  CardLabelToggleResult,
  CardLabelTogglePayload,
  CardDetailThunkConfig
>('cardDetail/toggleLabel', async (payload, { rejectWithValue }) => {
  try {
    if (payload.assigned) {
      await api.delete(`/cards/${payload.cardId}/labels/${payload.labelId}`)
      return { cardId: payload.cardId, labelId: payload.labelId, assigned: false }
    }
    await api.post(`/cards/${payload.cardId}/labels/${payload.labelId}`)
    return {
      cardId: payload.cardId,
      labelId: payload.labelId,
      assigned: true,
      label: payload.label
    }
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const toggleCardMember = createAsyncThunk<
  CardMemberToggleResult,
  CardMemberTogglePayload,
  CardDetailThunkConfig
>('cardDetail/toggleMember', async (payload, { rejectWithValue }) => {
  try {
    if (payload.assigned) {
      await api.delete<ApiSuccessEnvelope<RemoveCardMemberApiData>>(
        `/cards/${payload.cardId}/members/${payload.memberUserId}`
      )
      return {
        cardId: payload.cardId,
        memberUserId: payload.memberUserId,
        assigned: false
      }
    }
    const response = await api.post<ApiSuccessEnvelope<AssignCardMemberApiData>>(
      `/cards/${payload.cardId}/members/${payload.memberUserId}`
    )
    return {
      cardId: payload.cardId,
      memberUserId: payload.memberUserId,
      assigned: true,
      member: response.data.data.member
    }
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const toggleCardVote = createAsyncThunk<
  CardVoteApiData,
  CardVoteTogglePayload,
  CardDetailThunkConfig
>('cardDetail/toggleVote', async (payload, { rejectWithValue }) => {
  try {
    const response = payload.hasVoted
      ? await api.delete<ApiSuccessEnvelope<CardVoteApiData>>(`/cards/${payload.cardId}/vote`)
      : await api.post<ApiSuccessEnvelope<CardVoteApiData>>(`/cards/${payload.cardId}/vote`)
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const toggleCardWatch = createAsyncThunk<
  CardWatchApiData,
  CardWatchTogglePayload,
  CardDetailThunkConfig
>('cardDetail/toggleWatch', async (payload, { rejectWithValue }) => {
  try {
    const response = payload.isWatched
      ? await api.delete<ApiSuccessEnvelope<CardWatchApiData>>(`/cards/${payload.cardId}/watch`)
      : await api.post<ApiSuccessEnvelope<CardWatchApiData>>(`/cards/${payload.cardId}/watch`)
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const toggleCardMute = createAsyncThunk<
  CardMuteApiData,
  CardMuteTogglePayload,
  CardDetailThunkConfig
>('cardDetail/toggleMute', async (payload, { rejectWithValue }) => {
  try {
    const response = payload.isMuted
      ? await api.delete<ApiSuccessEnvelope<CardMuteApiData>>(`/cards/${payload.cardId}/mute`)
      : await api.post<ApiSuccessEnvelope<CardMuteApiData>>(`/cards/${payload.cardId}/mute`)
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const toggleCardTemplate = createAsyncThunk<
  CardSummaryItem,
  CardTemplateTogglePayload,
  CardDetailThunkConfig
>('cardDetail/toggleTemplate', async (payload, { rejectWithValue }) => {
  try {
    const response = payload.isTemplate
      ? await api.delete<ApiSuccessEnvelope<CardApiData>>(`/cards/${payload.cardId}/template`)
      : await api.post<ApiSuccessEnvelope<CardApiData>>(`/cards/${payload.cardId}/template`)
    return response.data.data.card
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const copyCardDetail = createAsyncThunk<
  CopyCardDetailResult,
  CopyCardDetailPayload,
  CardDetailThunkConfig
>('cardDetail/copyCard', async (payload, { rejectWithValue }) => {
  try {
    const { cardId, ...body } = payload
    const response = await api.post<ApiSuccessEnvelope<CopyCardDetailResult>>(
      `/cards/${cardId}/copy`,
      body
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const createCardMirror = createAsyncThunk<
  CreateCardMirrorApiData,
  CreateCardMirrorPayload,
  CardDetailThunkConfig
>('cardDetail/createMirror', async (payload, { rejectWithValue }) => {
  try {
    const { cardId, ...body } = payload
    const response = await api.post<ApiSuccessEnvelope<CreateCardMirrorApiData>>(
      `/cards/${cardId}/mirror`,
      body
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const deleteCardMirror = createAsyncThunk<
  DeleteCardMirrorApiData,
  string,
  CardDetailThunkConfig
>('cardDetail/deleteMirror', async (mirrorId, { rejectWithValue }) => {
  try {
    const response = await api.delete<ApiSuccessEnvelope<DeleteCardMirrorApiData>>(
      `/card-mirrors/${mirrorId}`
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const createCardChecklist = createAsyncThunk<
  ChecklistApiData,
  CreateChecklistPayload,
  CardDetailThunkConfig
>('cardDetail/createChecklist', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.post<ApiSuccessEnvelope<ChecklistApiData>>(
      `/cards/${payload.cardId}/checklists`,
      { title: payload.title }
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const updateCardChecklist = createAsyncThunk<
  ChecklistSummaryApiData,
  UpdateChecklistPayload,
  CardDetailThunkConfig
>('cardDetail/updateChecklist', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.patch<ApiSuccessEnvelope<ChecklistSummaryApiData>>(
      `/checklists/${payload.checklistId}`,
      { title: payload.title }
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const deleteCardChecklist = createAsyncThunk<
  DeleteChecklistApiData,
  string,
  CardDetailThunkConfig
>('cardDetail/deleteChecklist', async (checklistId, { rejectWithValue }) => {
  try {
    const response = await api.delete<ApiSuccessEnvelope<DeleteChecklistApiData>>(
      `/checklists/${checklistId}`
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const createCardChecklistItem = createAsyncThunk<
  ChecklistItemApiData,
  CreateChecklistItemPayload,
  CardDetailThunkConfig
>('cardDetail/createChecklistItem', async (payload, { rejectWithValue }) => {
  try {
    const { checklistId, ...body } = payload
    const response = await api.post<ApiSuccessEnvelope<ChecklistItemApiData>>(
      `/checklists/${checklistId}/items`,
      body
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const updateCardChecklistItem = createAsyncThunk<
  ChecklistItemApiData,
  UpdateChecklistItemPayload,
  CardDetailThunkConfig
>('cardDetail/updateChecklistItem', async (payload, { rejectWithValue }) => {
  try {
    const { checklistId, itemId, ...body } = payload
    const response = await api.patch<ApiSuccessEnvelope<ChecklistItemApiData>>(
      `/checklists/${checklistId}/items/${itemId}`,
      body
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const deleteCardChecklistItem = createAsyncThunk<
  DeleteChecklistItemResult,
  DeleteChecklistItemPayload,
  CardDetailThunkConfig
>('cardDetail/deleteChecklistItem', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.delete<ApiSuccessEnvelope<DeleteChecklistItemApiData>>(
      `/checklists/${payload.checklistId}/items/${payload.itemId}`
    )
    return {
      ...response.data.data,
      checklistId: payload.checklistId
    }
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const reorderCardChecklistItems = createAsyncThunk<
  ReorderChecklistItemsResult,
  ReorderChecklistItemsPayload,
  CardDetailThunkConfig
>('cardDetail/reorderChecklistItems', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.patch<ApiSuccessEnvelope<ChecklistItemsApiData>>(
      `/checklists/${payload.checklistId}/items/reorder`,
      { itemIds: payload.itemIds }
    )
    return {
      ...response.data.data,
      checklistId: payload.checklistId
    }
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const uploadCardAttachment = createAsyncThunk<
  AttachmentApiData,
  UploadAttachmentPayload,
  CardDetailThunkConfig
>('cardDetail/uploadAttachment', async (payload, { rejectWithValue }) => {
  try {
    const formData = new FormData()
    formData.append('file', payload.file)
    const response = await api.post<ApiSuccessEnvelope<AttachmentApiData>>(
      `/cards/${payload.cardId}/attachments`,
      formData,
      { headers: { 'Content-Type': 'multipart/form-data' } }
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const updateCardAttachmentCover = createAsyncThunk<
  AttachmentApiData,
  UpdateAttachmentCoverPayload,
  CardDetailThunkConfig
>('cardDetail/updateAttachmentCover', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.patch<ApiSuccessEnvelope<AttachmentApiData>>(
      `/attachments/${payload.attachmentId}`,
      { isCover: payload.isCover }
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const deleteCardAttachment = createAsyncThunk<
  DeleteAttachmentApiData,
  string,
  CardDetailThunkConfig
>('cardDetail/deleteAttachment', async (attachmentId, { rejectWithValue }) => {
  try {
    const response = await api.delete<ApiSuccessEnvelope<DeleteAttachmentApiData>>(
      `/attachments/${attachmentId}`
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const createCardComment = createAsyncThunk<
  CreateCommentApiData,
  CreateCommentPayload,
  CardDetailThunkConfig
>('cardDetail/createComment', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.post<ApiSuccessEnvelope<CreateCommentApiData>>(
      `/cards/${payload.cardId}/comments`,
      { body: payload.body }
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const updateCardComment = createAsyncThunk<
  CommentApiData,
  UpdateCommentPayload,
  CardDetailThunkConfig
>('cardDetail/updateComment', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.patch<ApiSuccessEnvelope<CommentApiData>>(
      `/comments/${payload.commentId}`,
      { body: payload.body }
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const deleteCardComment = createAsyncThunk<
  DeleteCommentApiData,
  string,
  CardDetailThunkConfig
>('cardDetail/deleteComment', async (commentId, { rejectWithValue }) => {
  try {
    const response = await api.delete<ApiSuccessEnvelope<DeleteCommentApiData>>(
      `/comments/${commentId}`
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const toggleCommentReaction = createAsyncThunk<
  ToggleCommentReactionResult,
  ToggleCommentReactionPayload,
  CardDetailThunkConfig
>('cardDetail/toggleCommentReaction', async (payload, { rejectWithValue }) => {
  try {
    if (payload.reactedByMe) {
      await api.delete(
        `/comments/${payload.commentId}/reactions/${encodeURIComponent(payload.emoji)}`
      )
      return {
        commentId: payload.commentId,
        emoji: payload.emoji,
        added: false,
        userId: payload.userId
      }
    }
    await api.post(`/comments/${payload.commentId}/reactions`, { emoji: payload.emoji })
    return {
      commentId: payload.commentId,
      emoji: payload.emoji,
      added: true,
      userId: payload.userId
    }
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const upsertCardCustomFieldValue = createAsyncThunk<
  CustomFieldValueApiData,
  UpsertCustomFieldValuePayload,
  CardDetailThunkConfig
>('cardDetail/upsertCustomFieldValue', async (payload, { rejectWithValue }) => {
  try {
    const { cardId, fieldId, ...body } = payload
    const response = await api.put<ApiSuccessEnvelope<CustomFieldValueApiData>>(
      `/cards/${cardId}/custom-fields/${fieldId}`,
      body
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const applyCardSticker = createAsyncThunk<
  CardStickerApiData,
  ApplyCardStickerPayload,
  CardDetailThunkConfig
>('cardDetail/applySticker', async (payload, { rejectWithValue }) => {
  try {
    const { cardId, ...body } = payload
    const response = await api.post<ApiSuccessEnvelope<CardStickerApiData>>(
      `/cards/${cardId}/stickers`,
      body
    )
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const removeCardSticker = createAsyncThunk<
  DeleteCardStickerResult,
  RemoveCardStickerPayload,
  CardDetailThunkConfig
>('cardDetail/removeSticker', async (payload, { rejectWithValue }) => {
  try {
    const response = await api.delete<ApiSuccessEnvelope<DeleteCardStickerApiData>>(
      `/cards/${payload.cardId}/stickers/${payload.cardStickerId}`
    )
    return {
      ...response.data.data,
      cardId: payload.cardId
    }
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

export const uploadCustomSticker = createAsyncThunk<
  StickerApiData,
  UploadCustomStickerPayload,
  CardDetailThunkConfig
>('cardDetail/uploadCustomSticker', async (payload, { rejectWithValue }) => {
  try {
    const formData = new FormData()
    formData.append('name', payload.name)
    if (payload.category) {
      formData.append('category', payload.category)
    }
    if (payload.workspaceId) {
      formData.append('workspaceId', payload.workspaceId)
    }
    formData.append('sticker', payload.file)
    const response = await api.post<ApiSuccessEnvelope<StickerApiData>>('/stickers', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    })
    return response.data.data
  } catch (error) {
    return rejectWithValue(extractApiError(error, defaultErrorMessage))
  }
})

const mergeSummaryIntoDetail = (
  detail: CardDetailResponse,
  summary: CardSummaryItem
): CardDetailResponse => ({
  ...detail,
  ...summary
})

const cardDetailSlice = createSlice({
  name: 'cardDetail',
  initialState,
  reducers: {
    clearCardDetail: () => initialState,
    clearCardConflict: state => {
      state.conflict = null
    },
    acceptLatestConflictCard: state => {
      if (state.conflict?.latestCard) {
        state.card = state.conflict.latestCard
      }
      state.conflict = null
    },
    acknowledgeConflictVersion: state => {
      if (state.card && state.conflict?.latestCard) {
        state.card.version = state.conflict.latestCard.version
      }
      state.conflict = null
    },
    applyCardSummaryPatch: (state, action: PayloadAction<CardSummaryItem>) => {
      if (state.card && state.card.id === action.payload.id) {
        state.card = mergeSummaryIntoDetail(state.card, action.payload)
      }
    }
  },
  extraReducers: builder => {
    builder
      .addCase(fetchCardDetail.pending, (state, action) => {
        state.activeRequestId = action.meta.requestId
        if (!action.meta.arg.background) {
          state.loading = true
          state.error = null
          state.conflict = null
        }
      })
      .addCase(fetchCardDetail.fulfilled, (state, action) => {
        if (state.activeRequestId !== action.meta.requestId) {
          return
        }
        state.activeRequestId = null
        state.loading = false
        state.error = null
        if (!action.meta.arg.background) {
          state.conflict = null
        }
        state.card = action.payload
      })
      .addCase(fetchCardDetail.rejected, (state, action) => {
        if (state.activeRequestId !== action.meta.requestId) {
          return
        }
        state.activeRequestId = null
        state.loading = false
        if (!action.meta.aborted) {
          state.error = action.payload?.message ?? defaultErrorMessage
        }
      })

      .addCase(updateCardDetail.pending, state => {
        state.saving = true
      })
      .addCase(updateCardDetail.fulfilled, (state, action) => {
        state.saving = false
        state.conflict = null
        if (state.card && state.card.id === action.payload.id) {
          state.card = mergeSummaryIntoDetail(state.card, action.payload)
        }
      })
      .addCase(updateCardDetail.rejected, (state, action) => {
        state.saving = false
        const payload = action.payload
        if (payload?.statusCode === 409 || payload?.code === 'CARD_VERSION_CONFLICT') {
          state.conflict = {
            message: payload.message,
            latestCard: (payload.latestCard as CardDetailResponse | undefined) ?? null
          }
        }
      })

      .addCase(toggleCardLabel.fulfilled, (state, action) => {
        if (!state.card || state.card.id !== action.payload.cardId) {
          return
        }
        if (action.payload.assigned) {
          const exists = state.card.labels.some(item => item.id === action.payload.labelId)
          if (!exists && action.payload.label) {
            state.card.labels.push(action.payload.label)
          }
        } else {
          state.card.labels = state.card.labels.filter(item => item.id !== action.payload.labelId)
        }
      })

      .addCase(toggleCardMember.fulfilled, (state, action) => {
        if (!state.card || state.card.id !== action.payload.cardId) {
          return
        }
        if (action.payload.assigned && action.payload.member) {
          const exists = state.card.members.some(
            item => item.userId === action.payload.memberUserId
          )
          if (!exists) {
            state.card.members.push(action.payload.member)
          }
        } else {
          state.card.members = state.card.members.filter(
            item => item.userId !== action.payload.memberUserId
          )
        }
      })

      .addCase(toggleCardVote.fulfilled, (state, action) => {
        if (state.card && state.card.id === action.payload.cardId) {
          state.card.hasVoted = action.payload.hasVoted
          state.card.votesCount = action.payload.votesCount
        }
      })

      .addCase(toggleCardWatch.fulfilled, (state, action) => {
        if (state.card && state.card.id === action.payload.cardId) {
          state.card.isWatched = action.payload.isWatched
        }
      })

      .addCase(toggleCardMute.fulfilled, (state, action) => {
        if (state.card && state.card.id === action.payload.cardId) {
          state.card.isMuted = action.payload.isMuted
        }
      })

      .addCase(toggleCardTemplate.fulfilled, (state, action) => {
        if (state.card && state.card.id === action.payload.id) {
          state.card = mergeSummaryIntoDetail(state.card, action.payload)
        }
      })

      .addCase(createCardMirror.fulfilled, (state, action) => {
        if (state.card && state.card.id === action.payload.mirror.sourceCardId) {
          state.card.mirrors.push(action.payload.mirror)
        }
      })
      .addCase(deleteCardMirror.fulfilled, (state, action) => {
        if (state.card) {
          state.card.mirrors = state.card.mirrors.filter(
            item => item.id !== action.payload.mirrorId
          )
        }
      })

      .addCase(createCardChecklist.fulfilled, (state, action) => {
        if (state.card && state.card.id === action.payload.checklist.cardId) {
          state.card.checklists.push(action.payload.checklist)
        }
      })
      .addCase(updateCardChecklist.fulfilled, (state, action) => {
        if (!state.card) {
          return
        }
        const target = state.card.checklists.find(item => item.id === action.payload.checklist.id)
        if (target) {
          target.title = action.payload.checklist.title
          target.position = action.payload.checklist.position
        }
      })
      .addCase(deleteCardChecklist.fulfilled, (state, action) => {
        if (!state.card) {
          return
        }
        state.card.checklists = state.card.checklists.filter(
          item => item.id !== action.payload.checklistId
        )
      })
      .addCase(createCardChecklistItem.fulfilled, (state, action) => {
        if (!state.card) {
          return
        }
        const checklist = state.card.checklists.find(
          entry => entry.id === action.payload.item.checklistId
        )
        if (checklist) {
          checklist.items.push(action.payload.item)
        }
      })
      .addCase(updateCardChecklistItem.fulfilled, (state, action) => {
        if (!state.card) {
          return
        }
        const checklist = state.card.checklists.find(
          entry => entry.id === action.payload.item.checklistId
        )
        if (!checklist) {
          return
        }
        const index = checklist.items.findIndex(item => item.id === action.payload.item.id)
        if (index !== -1) {
          checklist.items[index] = action.payload.item
        }
      })
      .addCase(deleteCardChecklistItem.fulfilled, (state, action) => {
        if (!state.card) {
          return
        }
        const checklist = state.card.checklists.find(
          entry => entry.id === action.payload.checklistId
        )
        if (checklist) {
          checklist.items = checklist.items.filter(item => item.id !== action.payload.itemId)
        }
      })
      .addCase(reorderCardChecklistItems.fulfilled, (state, action) => {
        if (!state.card) {
          return
        }
        const checklist = state.card.checklists.find(
          entry => entry.id === action.payload.checklistId
        )
        if (checklist) {
          checklist.items = action.payload.items
        }
      })

      .addCase(uploadCardAttachment.fulfilled, (state, action) => {
        if (state.card && state.card.id === action.payload.attachment.cardId) {
          state.card.attachments.unshift(action.payload.attachment)
        }
      })
      .addCase(updateCardAttachmentCover.fulfilled, (state, action) => {
        if (!state.card) {
          return
        }
        const updated = action.payload.attachment
        state.card.attachments = state.card.attachments.map(att => ({
          ...att,
          isCover: att.id === updated.id ? updated.isCover : updated.isCover ? false : att.isCover
        }))
        if (updated.isCover) {
          state.card.coverType = 'attachment'
          state.card.coverValue = updated.downloadUrl
        } else if (state.card.coverType === 'attachment') {
          state.card.coverType = 'none'
          state.card.coverValue = null
        }
      })
      .addCase(deleteCardAttachment.fulfilled, (state, action) => {
        if (!state.card) {
          return
        }
        const removed = state.card.attachments.find(item => item.id === action.payload.attachmentId)
        state.card.attachments = state.card.attachments.filter(
          item => item.id !== action.payload.attachmentId
        )
        if (removed?.isCover) {
          state.card.coverType = 'none'
          state.card.coverValue = null
        }
      })

      .addCase(createCardComment.fulfilled, (state, action) => {
        if (state.card && state.card.id === action.payload.comment.cardId) {
          state.card.comments.unshift(action.payload.comment)
        }
      })
      .addCase(updateCardComment.fulfilled, (state, action) => {
        if (!state.card) {
          return
        }
        const index = state.card.comments.findIndex(item => item.id === action.payload.comment.id)
        if (index !== -1) {
          state.card.comments[index] = action.payload.comment
        }
      })
      .addCase(deleteCardComment.fulfilled, (state, action) => {
        if (!state.card) {
          return
        }
        state.card.comments = state.card.comments.filter(
          item => item.id !== action.payload.commentId
        )
      })
      .addCase(toggleCommentReaction.fulfilled, (state, action) => {
        if (!state.card) {
          return
        }
        const comment = state.card.comments.find(item => item.id === action.payload.commentId)
        if (!comment) {
          return
        }
        const existingIndex = comment.reactions.findIndex(
          entry => entry.emoji === action.payload.emoji
        )
        if (action.payload.added) {
          if (existingIndex === -1) {
            comment.reactions.push({
              emoji: action.payload.emoji,
              count: 1,
              userIds: [action.payload.userId],
              reactedByMe: true
            })
          } else {
            const target = comment.reactions[existingIndex]
            if (!target.userIds.includes(action.payload.userId)) {
              target.userIds.push(action.payload.userId)
            }
            target.count = target.userIds.length
            target.reactedByMe = true
          }
        } else if (existingIndex !== -1) {
          const target = comment.reactions[existingIndex]
          target.userIds = target.userIds.filter(id => id !== action.payload.userId)
          target.count = target.userIds.length
          target.reactedByMe = false
          if (target.count <= 0) {
            comment.reactions.splice(existingIndex, 1)
          }
        }
      })

      .addCase(upsertCardCustomFieldValue.fulfilled, (state, action) => {
        if (!state.card || state.card.id !== action.payload.value.cardId) {
          return
        }
        const idx = state.card.customFieldValues.findIndex(
          item => item.fieldId === action.payload.value.fieldId
        )
        if (idx === -1) {
          state.card.customFieldValues.push(action.payload.value)
        } else {
          state.card.customFieldValues[idx] = action.payload.value
        }
      })

      .addCase(applyCardSticker.fulfilled, (state, action) => {
        if (state.card && state.card.id === action.payload.sticker.cardId) {
          state.card.stickers.push(action.payload.sticker)
        }
      })
      .addCase(removeCardSticker.fulfilled, (state, action) => {
        if (state.card && state.card.id === action.payload.cardId) {
          state.card.stickers = state.card.stickers.filter(
            item => item.id !== action.payload.cardStickerId
          )
        }
      })

      .addCase(forceSignOut, () => initialState)
      .addCase(logoutUser.fulfilled, () => initialState)
  }
})

export const {
  clearCardDetail,
  clearCardConflict,
  acceptLatestConflictCard,
  acknowledgeConflictVersion,
  applyCardSummaryPatch
} = cardDetailSlice.actions

export const cardDetailReducer = cardDetailSlice.reducer
