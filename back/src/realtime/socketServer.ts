import type { Server as HttpServer } from 'node:http'
import type { Pool } from 'mysql2/promise'
import { Server as SocketServer, type Socket } from 'socket.io'
import { loadAppConfig } from '@/config/env'
import { getPool } from '@/db/pool'
import { sessionCookieName } from '@/middleware/authMiddleware'
import type { AuthUser, SessionAuthRow } from '@/types/auth'
import type {
  AuthenticatedSocketData,
  BoardChangedEventPayload,
  BoardPresencePayload,
  BoardRoomEventPayload,
  CardEditingEventPayload,
  CardEditingPeerEntry,
  CardEditingPeersPayload,
  NotificationRealtimePayload,
  PresenceUserSummary,
  RealtimeHubInstance,
  RealtimeTrackingCounts,
  SocketAckCallback,
  SocketAckResponse,
  SocketErrorPayload,
  SocketPresenceEntry,
  SocketServerOptions
} from '@/types/realtimeAndAdmin'
import { assertBoardAccess } from '@/utils/accessControl'
import { AppError } from '@/utils/appError'
import { hashTokenSha256 } from '@/utils/security'

const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const maxBoardsPerSocket = 20
const maxEditingCardsPerSocket = 20

const buildBoardRoom = (boardId: string): string => `board:${boardId}`
const buildUserRoom = (userId: string): string => `user:${userId}`
const buildEditingKey = (boardId: string, cardId: string): string => `${boardId}:${cardId}`

const parseEditingKey = (key: string): CardEditingEventPayload | null => {
  const separatorIndex = key.indexOf(':')
  if (separatorIndex <= 0 || separatorIndex >= key.length - 1) {
    return null
  }
  return {
    boardId: key.slice(0, separatorIndex),
    cardId: key.slice(separatorIndex + 1)
  }
}

export const parseCookieHeader = (
  cookieHeader: string | undefined,
  cookieName: string
): string | null => {
  if (!cookieHeader) {
    return null
  }
  const pairs = cookieHeader.split(';')
  for (const pair of pairs) {
    const equalsIndex = pair.indexOf('=')
    if (equalsIndex <= 0) {
      continue
    }
    const key = pair.slice(0, equalsIndex).trim()
    if (key === cookieName) {
      const rawValue = pair.slice(equalsIndex + 1).trim()
      if (rawValue.length === 0) {
        return null
      }
      try {
        return decodeURIComponent(rawValue)
      } catch {
        return rawValue
      }
    }
  }
  return null
}

export const extractSocketSessionToken = (socket: Socket): string | null => {
  const authPayload = socket.handshake.auth as Record<string, unknown> | undefined
  const authToken = authPayload?.token
  if (typeof authToken === 'string' && authToken.trim().length > 0) {
    return authToken.trim()
  }

  const cookieToken = parseCookieHeader(socket.handshake.headers.cookie, sessionCookieName)
  if (cookieToken && cookieToken.length > 0) {
    return cookieToken
  }

  const authHeader = socket.handshake.headers.authorization
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice('Bearer '.length).trim()
    if (bearer.length > 0) {
      return bearer
    }
  }

  return null
}

const resolveSocketSession = async (
  rawToken: string,
  pool: Pool
): Promise<AuthenticatedSocketData | null> => {
  const tokenHash = hashTokenSha256(rawToken)
  const [rows] = await pool.execute<SessionAuthRow[]>(
    `SELECT
       s.id AS session_id,
       s.last_seen_at AS session_last_seen_at,
       u.id AS user_id,
       u.email,
       u.username,
       u.full_name,
       u.avatar_url,
       u.role,
       u.is_active,
       (u.password_hash IS NOT NULL) AS has_password,
       (u.google_id IS NOT NULL) AS google_linked
     FROM user_sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?
       AND s.revoked_at IS NULL
       AND s.expires_at > UTC_TIMESTAMP(3)
       AND u.is_active = 1
     LIMIT 1`,
    [tokenHash]
  )

  const row = rows[0]
  if (!row) {
    return null
  }

  const authUser: AuthUser = {
    id: row.user_id,
    email: row.email,
    username: row.username,
    fullName: row.full_name,
    avatarUrl: row.avatar_url,
    role: row.role,
    isActive: row.is_active === 1,
    hasPassword: row.has_password === 1,
    googleLinked: row.google_linked === 1
  }

  return {
    authUser,
    sessionId: row.session_id
  }
}

const deduplicateUsers = (entries: Iterable<PresenceUserSummary>): PresenceUserSummary[] => {
  const byUserId = new Map<string, PresenceUserSummary>()
  for (const entry of entries) {
    if (!byUserId.has(entry.userId)) {
      byUserId.set(entry.userId, {
        userId: entry.userId,
        username: entry.username,
        fullName: entry.fullName,
        avatarUrl: entry.avatarUrl
      })
    }
  }
  return Array.from(byUserId.values())
}

const respondAck = (ack: unknown, response: SocketAckResponse): void => {
  if (typeof ack === 'function') {
    const callback = ack as SocketAckCallback
    callback(response)
  }
}

const createNoopRealtimeHub = (): RealtimeHubInstance => ({
  io: null,
  isActive: () => false,
  emitBoardUpdate: () => undefined,
  emitUserNotification: () => undefined,
  getBoardPresence: () => [],
  getCardEditingPeers: () => [],
  getTrackedSocketCounts: (): RealtimeTrackingCounts => ({
    boardsTracked: 0,
    socketsInBoards: 0,
    editingCardsTracked: 0,
    socketsEditing: 0
  }),
  close: async () => undefined
})

let activeRealtimeHub: RealtimeHubInstance = createNoopRealtimeHub()

export const getRealtimeHub = (): RealtimeHubInstance => activeRealtimeHub

export const resetRealtimeHub = (): void => {
  activeRealtimeHub = createNoopRealtimeHub()
}

export const emitBoardUpdate = (payload: BoardChangedEventPayload): void => {
  if (!activeRealtimeHub.isActive()) {
    return
  }
  activeRealtimeHub.emitBoardUpdate(payload)
}

export const emitUserNotification = (
  userId: string,
  payload: NotificationRealtimePayload
): void => {
  if (!activeRealtimeHub.isActive()) {
    return
  }
  activeRealtimeHub.emitUserNotification(userId, payload)
}

export const attachSocketServer = (
  httpServer: HttpServer,
  options?: SocketServerOptions
): RealtimeHubInstance => {
  const config = options?.config ?? loadAppConfig()
  const pool = options?.pool ?? getPool()

  const io = new SocketServer(httpServer, {
    cors: {
      origin: config.corsOrigins,
      credentials: true
    }
  })

  const boardSocketsMap = new Map<string, Map<string, SocketPresenceEntry>>()
  const socketBoardsMap = new Map<string, Set<string>>()
  const cardEditorsMap = new Map<string, Map<string, CardEditingPeerEntry>>()
  const socketEditingKeysMap = new Map<string, Set<string>>()

  const getBoardPresence = (boardId: string): PresenceUserSummary[] => {
    const socketMap = boardSocketsMap.get(boardId)
    if (!socketMap) {
      return []
    }
    return deduplicateUsers(socketMap.values())
  }

  const getCardEditingPeers = (boardId: string, cardId: string): PresenceUserSummary[] => {
    const editorMap = cardEditorsMap.get(buildEditingKey(boardId, cardId))
    if (!editorMap) {
      return []
    }
    return deduplicateUsers(editorMap.values())
  }

  const broadcastBoardPresence = (boardId: string): BoardPresencePayload => {
    const payload: BoardPresencePayload = {
      boardId,
      users: getBoardPresence(boardId)
    }
    io.to(buildBoardRoom(boardId)).emit('board:presence', payload)
    return payload
  }

  const broadcastCardEditingPeers = (boardId: string, cardId: string): CardEditingPeersPayload => {
    const editors = getCardEditingPeers(boardId, cardId)
    const payload: CardEditingPeersPayload = {
      boardId,
      cardId,
      editors,
      hasConcurrentEditors: editors.length > 1
    }
    io.to(buildBoardRoom(boardId)).emit('card:editing:peers', payload)
    return payload
  }

  const removeSocketEditingKey = (socketId: string, editingKey: string): void => {
    const editorMap = cardEditorsMap.get(editingKey)
    if (editorMap) {
      editorMap.delete(socketId)
      if (editorMap.size === 0) {
        cardEditorsMap.delete(editingKey)
      }
    }

    const trackedKeys = socketEditingKeysMap.get(socketId)
    if (trackedKeys) {
      trackedKeys.delete(editingKey)
      if (trackedKeys.size === 0) {
        socketEditingKeysMap.delete(socketId)
      }
    }

    const parsed = parseEditingKey(editingKey)
    if (parsed) {
      broadcastCardEditingPeers(parsed.boardId, parsed.cardId)
    }
  }

  const leaveBoardForSocket = async (socket: Socket, boardId: string): Promise<void> => {
    await socket.leave(buildBoardRoom(boardId))

    const editingKeys = socketEditingKeysMap.get(socket.id)
    if (editingKeys) {
      const prefix = `${boardId}:`
      for (const key of Array.from(editingKeys)) {
        if (key.startsWith(prefix)) {
          removeSocketEditingKey(socket.id, key)
        }
      }
    }

    let wasTracked = false
    const boardSockets = boardSocketsMap.get(boardId)
    if (boardSockets) {
      wasTracked = boardSockets.delete(socket.id)
      if (boardSockets.size === 0) {
        boardSocketsMap.delete(boardId)
      }
    }

    const joinedBoards = socketBoardsMap.get(socket.id)
    if (joinedBoards) {
      joinedBoards.delete(boardId)
      if (joinedBoards.size === 0) {
        socketBoardsMap.delete(socket.id)
      }
    }

    if (wasTracked) {
      broadcastBoardPresence(boardId)
    }
  }

  const cleanupSocketState = (socketId: string): void => {
    const editingKeys = socketEditingKeysMap.get(socketId)
    if (editingKeys) {
      for (const key of Array.from(editingKeys)) {
        removeSocketEditingKey(socketId, key)
      }
      socketEditingKeysMap.delete(socketId)
    }

    const joinedBoards = socketBoardsMap.get(socketId)
    if (joinedBoards) {
      for (const boardId of Array.from(joinedBoards)) {
        const boardSockets = boardSocketsMap.get(boardId)
        if (boardSockets) {
          boardSockets.delete(socketId)
          if (boardSockets.size === 0) {
            boardSocketsMap.delete(boardId)
          }
        }
        broadcastBoardPresence(boardId)
      }
      socketBoardsMap.delete(socketId)
    }
  }

  io.use((socket, next) => {
    void (async () => {
      try {
        const rawToken = extractSocketSessionToken(socket)
        if (!rawToken) {
          next(new Error('UNAUTHORIZED'))
          return
        }

        const resolved = await resolveSocketSession(rawToken, pool)
        if (!resolved) {
          next(new Error('INVALID_SESSION'))
          return
        }

        const data = socket.data as AuthenticatedSocketData
        data.authUser = resolved.authUser
        data.sessionId = resolved.sessionId
        next()
      } catch {
        next(new Error('AUTH_ERROR'))
      }
    })()
  })

  io.on('connection', socket => {
    const socketData = socket.data as AuthenticatedSocketData
    const authUser = socketData.authUser
    if (!authUser) {
      socket.disconnect(true)
      return
    }

    void socket.join(buildUserRoom(authUser.id))

    socket.on('board:join', (payload: BoardRoomEventPayload, ack?: SocketAckCallback) => {
      void (async () => {
        try {
          const boardId = typeof payload?.boardId === 'string' ? payload.boardId.trim() : ''
          if (!uuidRegex.test(boardId)) {
            const errorPayload: SocketErrorPayload = {
              code: 'INVALID_BOARD_ID',
              message: 'El identificador del tablero no es válido.'
            }
            socket.emit('socket:error', errorPayload)
            respondAck(ack, { ok: false, ...errorPayload })
            return
          }

          await assertBoardAccess(boardId, authUser, undefined, pool)

          if (!socket.connected) {
            return
          }

          const existingBoards = socketBoardsMap.get(socket.id)
          if (
            existingBoards &&
            !existingBoards.has(boardId) &&
            existingBoards.size >= maxBoardsPerSocket
          ) {
            const errorPayload: SocketErrorPayload = {
              code: 'TOO_MANY_BOARD_SUBSCRIPTIONS',
              message: 'Alcanzaste el límite de tableros activos simultáneos en esta conexión.'
            }
            socket.emit('socket:error', errorPayload)
            respondAck(ack, { ok: false, ...errorPayload })
            return
          }

          const boardRoom = buildBoardRoom(boardId)
          await socket.join(boardRoom)
          if (!socket.connected) {
            await socket.leave(boardRoom)
            return
          }

          let joinedBoards = socketBoardsMap.get(socket.id)
          if (!joinedBoards) {
            joinedBoards = new Set<string>()
            socketBoardsMap.set(socket.id, joinedBoards)
          }
          joinedBoards.add(boardId)

          let boardSockets = boardSocketsMap.get(boardId)
          if (!boardSockets) {
            boardSockets = new Map<string, SocketPresenceEntry>()
            boardSocketsMap.set(boardId, boardSockets)
          }

          boardSockets.set(socket.id, {
            socketId: socket.id,
            userId: authUser.id,
            username: authUser.username,
            fullName: authUser.fullName,
            avatarUrl: authUser.avatarUrl,
            joinedAt: new Date().toISOString()
          })

          const presence = broadcastBoardPresence(boardId)
          respondAck(ack, { ok: true, presence })
        } catch (err) {
          const errorPayload: SocketErrorPayload =
            err instanceof AppError
              ? { code: err.code, message: err.message }
              : {
                  code: 'BOARD_ACCESS_DENIED',
                  message: 'No tienes acceso para suscribirte a este tablero.'
                }
          socket.emit('socket:error', errorPayload)
          respondAck(ack, { ok: false, ...errorPayload })
        }
      })()
    })

    socket.on('board:leave', (payload: BoardRoomEventPayload, ack?: SocketAckCallback) => {
      void (async () => {
        const boardId = typeof payload?.boardId === 'string' ? payload.boardId.trim() : ''
        if (!uuidRegex.test(boardId)) {
          respondAck(ack, {
            ok: false,
            code: 'INVALID_BOARD_ID',
            message: 'El identificador del tablero no es válido.'
          })
          return
        }

        await leaveBoardForSocket(socket, boardId)
        respondAck(ack, { ok: true })
      })()
    })

    socket.on('card:editing:start', (payload: CardEditingEventPayload, ack?: SocketAckCallback) => {
      const boardId = typeof payload?.boardId === 'string' ? payload.boardId.trim() : ''
      const cardId = typeof payload?.cardId === 'string' ? payload.cardId.trim() : ''

      if (!uuidRegex.test(boardId) || !uuidRegex.test(cardId)) {
        const errorPayload: SocketErrorPayload = {
          code: 'INVALID_EDITING_TARGET',
          message: 'Los identificadores de tablero y tarjeta no son válidos.'
        }
        socket.emit('socket:error', errorPayload)
        respondAck(ack, { ok: false, ...errorPayload })
        return
      }

      const joinedBoards = socketBoardsMap.get(socket.id)
      if (!joinedBoards || !joinedBoards.has(boardId)) {
        const errorPayload: SocketErrorPayload = {
          code: 'BOARD_NOT_JOINED',
          message: 'Debes unirte al tablero antes de notificar edición de tarjetas.'
        }
        socket.emit('socket:error', errorPayload)
        respondAck(ack, { ok: false, ...errorPayload })
        return
      }

      let trackedKeys = socketEditingKeysMap.get(socket.id)
      if (!trackedKeys) {
        trackedKeys = new Set<string>()
        socketEditingKeysMap.set(socket.id, trackedKeys)
      }

      const editingKey = buildEditingKey(boardId, cardId)
      if (!trackedKeys.has(editingKey) && trackedKeys.size >= maxEditingCardsPerSocket) {
        const errorPayload: SocketErrorPayload = {
          code: 'TOO_MANY_EDITING_LOCKS',
          message: 'Alcanzaste el límite de tarjetas editadas simultáneamente.'
        }
        socket.emit('socket:error', errorPayload)
        respondAck(ack, { ok: false, ...errorPayload })
        return
      }

      trackedKeys.add(editingKey)
      let editorMap = cardEditorsMap.get(editingKey)
      if (!editorMap) {
        editorMap = new Map<string, CardEditingPeerEntry>()
        cardEditorsMap.set(editingKey, editorMap)
      }

      editorMap.set(socket.id, {
        socketId: socket.id,
        userId: authUser.id,
        username: authUser.username,
        fullName: authUser.fullName,
        avatarUrl: authUser.avatarUrl,
        startedAt: new Date().toISOString()
      })

      const editing = broadcastCardEditingPeers(boardId, cardId)
      respondAck(ack, { ok: true, editing })
    })

    socket.on('card:editing:stop', (payload: CardEditingEventPayload, ack?: SocketAckCallback) => {
      const boardId = typeof payload?.boardId === 'string' ? payload.boardId.trim() : ''
      const cardId = typeof payload?.cardId === 'string' ? payload.cardId.trim() : ''

      if (!uuidRegex.test(boardId) || !uuidRegex.test(cardId)) {
        respondAck(ack, {
          ok: false,
          code: 'INVALID_EDITING_TARGET',
          message: 'Los identificadores de tablero y tarjeta no son válidos.'
        })
        return
      }

      removeSocketEditingKey(socket.id, buildEditingKey(boardId, cardId))
      respondAck(ack, { ok: true })
    })

    socket.on('disconnect', () => {
      cleanupSocketState(socket.id)
    })
  })

  const hub: RealtimeHubInstance = {
    io,
    isActive: () => true,
    emitBoardUpdate: payload => {
      io.to(buildBoardRoom(payload.boardId)).emit('board:changed', payload)
    },
    emitUserNotification: (userId, payload) => {
      io.to(buildUserRoom(userId)).emit('notification:new', payload)
    },
    getBoardPresence,
    getCardEditingPeers,
    getTrackedSocketCounts: () => ({
      boardsTracked: boardSocketsMap.size,
      socketsInBoards: socketBoardsMap.size,
      editingCardsTracked: cardEditorsMap.size,
      socketsEditing: socketEditingKeysMap.size
    }),
    close: async () => {
      boardSocketsMap.clear()
      socketBoardsMap.clear()
      cardEditorsMap.clear()
      socketEditingKeysMap.clear()
      await new Promise<void>(resolve => {
        io.close(() => resolve())
      })
      if (activeRealtimeHub === hub) {
        activeRealtimeHub = createNoopRealtimeHub()
      }
    }
  }

  activeRealtimeHub = hub
  return hub
}
