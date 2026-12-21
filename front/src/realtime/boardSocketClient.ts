import { io, type Socket } from 'socket.io-client'
import type {
  BoardChangedEventPayload,
  BoardPresencePayload,
  BoardSocketEventHandlers,
  BoardSocketSubscription,
  BoardSocketUnsubscribe,
  CardEditingEventPayload,
  CardEditingPeersPayload,
  MockedSocketFactory,
  NotificationRealtimePayload,
  SocketAckResponse,
  SocketErrorPayload
} from '@/types/realtimeAdminSettings'
import { frontendConfig } from '@/utils/env'

let activeSocket: Socket | null = null
let nextSubscriptionId = 1
const subscriptions = new Map<number, BoardSocketSubscription>()
const activeBoardRooms = new Set<string>()
const activeEditingCards = new Map<string, CardEditingEventPayload>()

const buildEditingKey = (boardId: string, cardId: string): string => `${boardId}:${cardId}`

const canInitializeSocketClient = (): boolean => {
  if (typeof window === 'undefined') {
    return false
  }
  const isMockedIo = typeof (io as unknown as MockedSocketFactory).mock !== 'undefined'
  if (isMockedIo) {
    return true
  }
  const isJsdom = typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)
  return !isJsdom
}

export const resolveSocketOrigin = (): string | undefined => {
  if (frontendConfig.socketUrl) {
    return frontendConfig.socketUrl
  }
  if (/^https?:\/\//i.test(frontendConfig.apiUrl)) {
    try {
      return new URL(frontendConfig.apiUrl).origin
    } catch {
      return undefined
    }
  }
  return undefined
}

const notifySubscribers = (invoke: (handlers: BoardSocketEventHandlers) => void): void => {
  for (const subscription of subscriptions.values()) {
    invoke(subscription.handlers)
  }
}

const handleSocketConnect = (): void => {
  notifySubscribers(handlers => handlers.onConnect?.())
  if (!activeSocket) {
    return
  }
  for (const boardId of activeBoardRooms) {
    activeSocket.emit('board:join', { boardId }, (ack?: SocketAckResponse) => {
      if (ack?.ok && ack.presence) {
        const presence = ack.presence
        notifySubscribers(handlers => handlers.onBoardPresence?.(presence))
      }
    })
  }
  for (const target of activeEditingCards.values()) {
    activeSocket.emit('card:editing:start', target, (ack?: SocketAckResponse) => {
      if (ack?.ok && ack.editing) {
        const editing = ack.editing
        notifySubscribers(handlers => handlers.onCardEditingPeers?.(editing))
      }
    })
  }
}

const handleSocketDisconnect = (): void => {
  notifySubscribers(handlers => handlers.onDisconnect?.())
}

const handleBoardPresence = (payload: BoardPresencePayload): void => {
  notifySubscribers(handlers => handlers.onBoardPresence?.(payload))
}

const handleBoardChanged = (payload: BoardChangedEventPayload): void => {
  notifySubscribers(handlers => handlers.onBoardChanged?.(payload))
}

const handleCardEditingPeers = (payload: CardEditingPeersPayload): void => {
  notifySubscribers(handlers => handlers.onCardEditingPeers?.(payload))
}

const handleNotificationNew = (payload: NotificationRealtimePayload): void => {
  notifySubscribers(handlers => handlers.onNotificationNew?.(payload))
}

const handleSocketError = (payload: SocketErrorPayload): void => {
  notifySubscribers(handlers => handlers.onSocketError?.(payload))
}

const attachCoreListeners = (socket: Socket): void => {
  socket.on('connect', handleSocketConnect)
  socket.on('disconnect', handleSocketDisconnect)
  socket.on('board:presence', handleBoardPresence)
  socket.on('board:changed', handleBoardChanged)
  socket.on('card:editing:peers', handleCardEditingPeers)
  socket.on('notification:new', handleNotificationNew)
  socket.on('socket:error', handleSocketError)
}

const detachCoreListeners = (socket: Socket): void => {
  socket.off('connect', handleSocketConnect)
  socket.off('disconnect', handleSocketDisconnect)
  socket.off('board:presence', handleBoardPresence)
  socket.off('board:changed', handleBoardChanged)
  socket.off('card:editing:peers', handleCardEditingPeers)
  socket.off('notification:new', handleNotificationNew)
  socket.off('socket:error', handleSocketError)
}

export const connectBoardSocket = (): Socket | null => {
  if (!canInitializeSocketClient()) {
    return null
  }
  if (activeSocket) {
    if (!activeSocket.connected && typeof activeSocket.connect === 'function') {
      activeSocket.connect()
    }
    return activeSocket
  }

  const origin = resolveSocketOrigin()
  const options = {
    withCredentials: true,
    transports: ['websocket', 'polling']
  }

  const socket = origin ? io(origin, options) : io(options)
  attachCoreListeners(socket)
  activeSocket = socket
  return socket
}

export const disconnectBoardSocket = (): void => {
  activeBoardRooms.clear()
  activeEditingCards.clear()
  if (!activeSocket) {
    return
  }
  detachCoreListeners(activeSocket)
  if (typeof activeSocket.removeAllListeners === 'function') {
    activeSocket.removeAllListeners()
  }
  activeSocket.disconnect()
  activeSocket = null
}

export const subscribeBoardSocket = (
  handlers: BoardSocketEventHandlers
): BoardSocketUnsubscribe => {
  const id = nextSubscriptionId
  nextSubscriptionId += 1
  subscriptions.set(id, { id, handlers })

  return () => {
    subscriptions.delete(id)
  }
}

export const joinBoardRoom = (boardId: string): void => {
  const trimmed = boardId.trim()
  if (!trimmed) {
    return
  }
  activeBoardRooms.add(trimmed)
  if (!activeSocket || !activeSocket.connected) {
    return
  }
  activeSocket.emit('board:join', { boardId: trimmed }, (ack?: SocketAckResponse) => {
    if (ack?.ok && ack.presence) {
      const presence = ack.presence
      notifySubscribers(handlers => handlers.onBoardPresence?.(presence))
    }
  })
}

export const leaveBoardRoom = (boardId: string): void => {
  const trimmed = boardId.trim()
  if (!trimmed) {
    return
  }
  activeBoardRooms.delete(trimmed)

  const prefix = `${trimmed}:`
  for (const key of Array.from(activeEditingCards.keys())) {
    if (key.startsWith(prefix)) {
      activeEditingCards.delete(key)
    }
  }

  if (!activeSocket) {
    return
  }
  activeSocket.emit('board:leave', { boardId: trimmed })
}

export const startCardEditing = (boardId: string, cardId: string): void => {
  const normalizedBoardId = boardId.trim()
  const normalizedCardId = cardId.trim()
  if (!normalizedBoardId || !normalizedCardId) {
    return
  }

  const key = buildEditingKey(normalizedBoardId, normalizedCardId)
  const payload: CardEditingEventPayload = {
    boardId: normalizedBoardId,
    cardId: normalizedCardId
  }
  activeEditingCards.set(key, payload)

  if (!activeSocket || !activeSocket.connected) {
    return
  }
  activeSocket.emit('card:editing:start', payload, (ack?: SocketAckResponse) => {
    if (ack?.ok && ack.editing) {
      const editing = ack.editing
      notifySubscribers(handlers => handlers.onCardEditingPeers?.(editing))
    }
  })
}

export const stopCardEditing = (boardId: string, cardId: string): void => {
  const normalizedBoardId = boardId.trim()
  const normalizedCardId = cardId.trim()
  if (!normalizedBoardId || !normalizedCardId) {
    return
  }

  const key = buildEditingKey(normalizedBoardId, normalizedCardId)
  activeEditingCards.delete(key)

  if (!activeSocket) {
    return
  }
  activeSocket.emit('card:editing:stop', {
    boardId: normalizedBoardId,
    cardId: normalizedCardId
  })
}

export const isBoardSocketConnected = (): boolean => Boolean(activeSocket?.connected)
