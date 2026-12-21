import http from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Pool, ResultSetHeader } from 'mysql2/promise'
import nodemailer, { type Transporter } from 'nodemailer'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '@/app'
import { parseEnvConfig } from '@/config/env'
import { attachSocketServer, resetRealtimeHub } from '@/realtime/socketServer'
import { updateChecklistItem } from '@/services/cardExtrasService'
import { assignMemberToCard } from '@/services/cardService'
import { closeSmtpTransporter } from '@/services/emailService'
import {
  dispatchNotificationEvent,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  sendNotificationDigest
} from '@/services/notificationService'
import type { ApiSuccessResponse } from '@/types/api'
import type { AuthUser, SessionAuthRow } from '@/types/auth'
import type { BoardAccessRow } from '@/types/board'
import type {
  BoardMemberEligibilityRow,
  CardRecordRow,
  ChecklistItemWithCardBoardRow
} from '@/types/kanban'
import type {
  CardEditingPeersPayload,
  DigestEligibilityRow,
  ListNotificationsResponse,
  MutedUserRow,
  NotificationDigestRow,
  NotificationDigestUserRow,
  NotificationRow,
  NumericAggregateRow,
  RecipientPreferenceRow,
  TestSocketIoClientConnection,
  TestSocketMessagePredicate,
  TestSocketSessionUserInput,
  TestSmtpMailEnvelope,
  TestSqlQueryHandler
} from '@/types/realtimeAndAdmin'

const actorId = '11111111-1111-4111-8111-111111111111'
const recipientA = '11111111-1111-4111-8111-111111111112'
const recipientB = '11111111-1111-4111-8111-111111111113'
const recipientC = '11111111-1111-4111-8111-111111111114'
const workspaceId = '22222222-2222-4222-8222-222222222222'
const boardId = '44444444-4444-4444-8444-444444444444'
const listId = '66666666-6666-4666-8666-666666666661'
const cardId = '77777777-7777-4777-8777-777777777771'
const checklistId = '88888888-8888-4888-8888-888888888881'
const checklistItemId = '88888888-8888-4888-8888-888888888882'
const notificationId = '99999999-9999-4999-8999-999999999991'
const now = new Date('2026-12-15T12:00:00.000Z')

const actorUser: AuthUser = {
  id: actorId,
  email: 'sofia@ejemplo.com',
  username: 'sofiadev',
  fullName: 'Sofía Mendoza',
  avatarUrl: null,
  role: 'user',
  isActive: true,
  hasPassword: true,
  googleLinked: false
}

const createTestConfig = () =>
  parseEnvConfig({
    APP_ENV: 'dev',
    PORT: '4000',
    CORS_ORIGIN: 'http://localhost:5173',
    DB_HOST: '127.0.0.1',
    DB_USER: 'root',
    DB_NAME: 'todokanban',
    JWT_SECRET: 'dev-secret-key-for-unit-tests-1234',
    UPLOAD_DIR: 'uploads'
  })

const buildSessionRow = (user: TestSocketSessionUserInput): SessionAuthRow =>
  ({
    session_id: `sess-${user.id}`,
    session_last_seen_at: now,
    user_id: user.id,
    email: user.email,
    username: user.username,
    full_name: user.fullName,
    avatar_url: null,
    role: 'user',
    is_active: 1,
    has_password: 1,
    google_linked: 0
  }) as SessionAuthRow

const buildBoardRow = (overrides?: Partial<BoardAccessRow>): BoardAccessRow =>
  ({
    id: boardId,
    workspace_id: workspaceId,
    collection_id: null,
    title: 'Tablero Realtime',
    description: null,
    visibility: 'workspace',
    public_share_token: null,
    background_type: 'gradient',
    background_value: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
    is_closed: 0,
    closed_at: null,
    is_template: 0,
    template_category: null,
    template_visibility: null,
    allow_comments_scope: 'members',
    allow_members_scope: 'all_members',
    allow_invitations_scope: 'admins_only',
    show_card_covers: 1,
    voting_enabled: 0,
    created_by: actorId,
    created_at: now,
    updated_at: now,
    workspace_name: 'Equipo Core',
    workspace_slug: 'equipo-core',
    workspace_visibility: 'private',
    workspace_who_can_create_boards: 'any_member',
    workspace_plan_tier: 'premium',
    workspace_previous_plan_tier: null,
    board_role: 'member',
    workspace_role: 'member',
    ...overrides
  }) as BoardAccessRow

const createMockPool = (handler: TestSqlQueryHandler) => {
  const executeMock = vi.fn(async (sql: string, params?: unknown[]) => handler(sql, params))
  const pool = { execute: executeMock } as unknown as Pool
  return { pool, executeMock }
}

const openSocketIoClient = async (
  port: number,
  handshakePayload: Record<string, unknown>
): Promise<TestSocketIoClientConnection> => {
  const messages: string[] = []
  const ws = new WebSocket(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`)

  const waitForMessage = (predicate: TestSocketMessagePredicate): Promise<string> =>
    new Promise((resolve, reject) => {
      const existingIndex = messages.findIndex(predicate)
      if (existingIndex >= 0) {
        const found = messages.splice(existingIndex, 1)[0]
        resolve(found)
        return
      }
      const timeout = setTimeout(() => {
        ws.removeEventListener('message', onMsg)
        reject(new Error('Timeout esperando mensaje de Socket.IO'))
      }, 4000)
      const onMsg = (ev: MessageEvent) => {
        const text = String(ev.data)
        if (text === '2') {
          ws.send('3')
          return
        }
        if (predicate(text)) {
          clearTimeout(timeout)
          ws.removeEventListener('message', onMsg)
          resolve(text)
        } else {
          messages.push(text)
        }
      }
      ws.addEventListener('message', onMsg)
    })

  await new Promise<void>((resolve, reject) => {
    ws.addEventListener('open', () => resolve(), { once: true })
    ws.addEventListener('error', () => reject(new Error('Error conectando WebSocket')), {
      once: true
    })
  })

  await waitForMessage(text => text.startsWith('0'))
  ws.send(`40${JSON.stringify(handshakePayload)}`)
  const namespacePacket = await waitForMessage(
    text => text.startsWith('40') || text.startsWith('44')
  )

  if (namespacePacket.startsWith('44')) {
    const errPayload = JSON.parse(namespacePacket.slice(2)) as Record<string, unknown>
    ws.close()
    throw new Error(String(errPayload.message ?? 'SOCKET_REJECTED'))
  }

  const connectAck = JSON.parse(namespacePacket.slice(2)) as Record<string, unknown>
  return { ws, connectAck, messages }
}

const waitForEventPacket = async <T>(
  messages: string[],
  ws: WebSocket,
  eventName: string
): Promise<T> => {
  const prefix = `42["${eventName}"`
  return new Promise<T>((resolve, reject) => {
    const timeout = setTimeout(() => {
      ws.removeEventListener('message', onMsg)
      reject(new Error(`Timeout esperando evento ${eventName}`))
    }, 4000)

    const tryConsume = (): boolean => {
      const idx = messages.findIndex(m => m.startsWith(prefix))
      if (idx >= 0) {
        clearTimeout(timeout)
        ws.removeEventListener('message', onMsg)
        const raw = messages.splice(idx, 1)[0]
        const parsed = JSON.parse(raw.slice(2)) as [string, T]
        resolve(parsed[1])
        return true
      }
      return false
    }

    const onMsg = (ev: MessageEvent) => {
      const text = String(ev.data)
      if (text === '2') {
        ws.send('3')
        return
      }
      messages.push(text)
      tryConsume()
    }

    if (!tryConsume()) {
      ws.addEventListener('message', onMsg)
    }
  })
}

afterEach(() => {
  resetRealtimeHub()
})

describe('Notificaciones y Socket.IO en tiempo real', () => {
  it('despacha notificaciones en lote excluyendo actor y silenciados, respetando preferencias y enviando digest', async () => {
    const { pool, executeMock } = createMockPool(sql => {
      if (sql.includes('FROM muted_entities')) {
        return [[{ user_id: recipientB } as MutedUserRow], []]
      }
      if (sql.includes('FROM users u') && sql.includes('notification_preferences')) {
        return [
          [
            {
              user_id: recipientA,
              email: 'ana@ejemplo.com',
              full_name: 'Ana Ruiz',
              in_app_enabled: 1,
              desktop_enabled: 1,
              email_frequency: 'instant'
            } as RecipientPreferenceRow,
            {
              user_id: recipientC,
              email: 'carlos@ejemplo.com',
              full_name: 'Carlos Gil',
              in_app_enabled: 0,
              desktop_enabled: 0,
              email_frequency: 'daily'
            } as RecipientPreferenceRow
          ],
          []
        ]
      }
      if (sql.includes('INSERT INTO notifications')) {
        return [{ affectedRows: 1 } as ResultSetHeader, []]
      }
      if (sql.includes('INSERT INTO outbound_emails')) {
        return [{ affectedRows: 1 } as ResultSetHeader, []]
      }
      if (sql.includes('FROM users') && sql.includes('is_active = 1')) {
        return [
          [
            {
              id: recipientA,
              email: 'ana@ejemplo.com',
              full_name: 'Ana Ruiz',
              is_active: 1
            } as NotificationDigestUserRow
          ],
          []
        ]
      }
      if (sql.includes('FROM notification_preferences')) {
        return [
          [
            { event_type: 'card_assigned', email_frequency: 'daily' } as DigestEligibilityRow,
            { event_type: 'mention', email_frequency: 'instant' } as DigestEligibilityRow
          ],
          []
        ]
      }
      if (sql.includes('FROM notifications') && sql.includes('is_read = 0')) {
        return [
          [
            {
              id: notificationId,
              event_type: 'card_assigned',
              entity_type: 'card',
              entity_id: cardId,
              title: 'Asignado',
              body: 'Detalle',
              link_path: `/boards/${boardId}?card=${cardId}`,
              created_at: now
            } as NotificationDigestRow,
            {
              id: '99999999-9999-4999-8999-999999999992',
              event_type: 'mention',
              entity_type: 'card',
              entity_id: cardId,
              title: 'Mención inmediata',
              body: 'No debe ir en digest',
              link_path: null,
              created_at: now
            } as NotificationDigestRow
          ],
          []
        ]
      }
      return [[], []]
    })

    const result = await dispatchNotificationEvent(
      {
        eventType: 'card_assigned',
        actorId,
        recipientUserIds: [actorId, recipientA, recipientB, recipientC, recipientA],
        entityType: 'card',
        entityId: cardId,
        boardId,
        cardId,
        title: 'Te asignaron una tarjeta',
        body: 'Revisa los criterios de aceptación'
      },
      { config: createTestConfig(), pool }
    )

    expect(result).toEqual({
      createdCount: 1,
      emailedCount: 1,
      realtimeCount: 0
    })

    const insertSql = executeMock.mock.calls.find(c =>
      String(c[0]).includes('INSERT INTO notifications')
    )?.[0] as string
    expect(insertSql).toContain('UTC_TIMESTAMP(3)')
    expect(insertSql).not.toContain('NOW(3)')

    const digest = await sendNotificationDigest(
      { ...actorUser, id: recipientA },
      { config: createTestConfig(), pool }
    )
    expect(digest.sent).toBe(true)
    expect(digest.notificationCount).toBe(1)
  })

  it('inserta outbound_emails en multi-fila en modo dev y envía en chunks de 5 con Promise.allSettled en modo SMTP', async () => {
    const devRecipients: RecipientPreferenceRow[] = [
      {
        user_id: recipientA,
        email: 'ana@ejemplo.com',
        full_name: 'Ana Ruiz',
        in_app_enabled: 1,
        desktop_enabled: 0,
        email_frequency: 'instant'
      } as RecipientPreferenceRow,
      {
        user_id: recipientB,
        email: 'beto@ejemplo.com',
        full_name: 'Beto Díaz',
        in_app_enabled: 1,
        desktop_enabled: 0,
        email_frequency: 'instant'
      } as RecipientPreferenceRow,
      {
        user_id: recipientC,
        email: 'carlos@ejemplo.com',
        full_name: 'Carlos Gil',
        in_app_enabled: 1,
        desktop_enabled: 0,
        email_frequency: 'instant'
      } as RecipientPreferenceRow
    ]

    const devMock = createMockPool(sql => {
      if (sql.includes('FROM users u') && sql.includes('notification_preferences')) {
        return [devRecipients, []]
      }
      if (
        sql.includes('INSERT INTO notifications') ||
        sql.includes('INSERT INTO outbound_emails')
      ) {
        return [{ affectedRows: 3 } as ResultSetHeader, []]
      }
      return [[], []]
    })

    const devResult = await dispatchNotificationEvent(
      {
        eventType: 'mention',
        actorId,
        recipientUserIds: [recipientA, recipientB, recipientC],
        entityType: 'card',
        entityId: cardId,
        boardId,
        cardId,
        title: 'Aviso grupal',
        body: 'Revisar cambios'
      },
      { config: createTestConfig(), pool: devMock.pool }
    )

    expect(devResult.emailedCount).toBe(3)
    const devEmailInserts = devMock.executeMock.mock.calls.filter(c =>
      String(c[0]).includes('INSERT INTO outbound_emails')
    )
    expect(devEmailInserts).toHaveLength(1)
    expect(devEmailInserts[0][1]).toHaveLength(15)

    const smtpRecipients: RecipientPreferenceRow[] = Array.from({ length: 7 }, (_, index) => ({
      user_id: `11111111-1111-4111-8111-11111111112${index}`,
      email: `user${index}@ejemplo.com`,
      full_name: `Usuario ${index}`,
      in_app_enabled: 1,
      desktop_enabled: 0,
      email_frequency: 'instant'
    })) as RecipientPreferenceRow[]

    let maxInFlight = 0
    let currentInFlight = 0
    const sendMailMock = vi.fn(async (mail: TestSmtpMailEnvelope) => {
      currentInFlight += 1
      maxInFlight = Math.max(maxInFlight, currentInFlight)
      await new Promise(resolve => setTimeout(resolve, 10))
      currentInFlight -= 1
      if (mail.to === 'user2@ejemplo.com') {
        throw new Error('SMTP_TEMP_ERROR')
      }
      return { messageId: 'ok' }
    })

    const transportSpy = vi.spyOn(nodemailer, 'createTransport').mockReturnValue({
      sendMail: sendMailMock,
      close: vi.fn()
    } as unknown as Transporter)

    const smtpConfig = parseEnvConfig({
      APP_ENV: 'dev',
      PORT: '4000',
      CORS_ORIGIN: 'http://localhost:5173',
      DB_HOST: '127.0.0.1',
      DB_USER: 'root',
      DB_NAME: 'todokanban',
      JWT_SECRET: 'dev-secret-key-for-unit-tests-1234',
      UPLOAD_DIR: 'uploads',
      SMTP_HOST: 'smtp.ejemplo.com',
      SMTP_PORT: '587',
      SMTP_USER: 'mailer',
      SMTP_PASS: 'secret',
      SMTP_FROM: 'no-reply@ejemplo.com'
    })

    const smtpMock = createMockPool(sql => {
      if (sql.includes('FROM users u') && sql.includes('notification_preferences')) {
        return [smtpRecipients, []]
      }
      if (
        sql.includes('INSERT INTO notifications') ||
        sql.includes('INSERT INTO outbound_emails')
      ) {
        return [{ affectedRows: 1 } as ResultSetHeader, []]
      }
      return [[], []]
    })

    try {
      const smtpResult = await dispatchNotificationEvent(
        {
          eventType: 'mention',
          actorId,
          recipientUserIds: smtpRecipients.map(r => r.user_id),
          entityType: 'card',
          entityId: cardId,
          boardId,
          cardId,
          title: 'Aviso SMTP',
          body: 'Envío por lotes'
        },
        { config: smtpConfig, pool: smtpMock.pool }
      )

      expect(sendMailMock).toHaveBeenCalledTimes(7)
      expect(maxInFlight).toBeLessThanOrEqual(5)
      expect(smtpResult.emailedCount).toBe(6)
    } finally {
      closeSmtpTransporter()
      transportSpy.mockRestore()
    }
  })

  it('dispara notificaciones al asignar miembro de tarjeta y al asignar ítem de checklist', async () => {
    const { pool, executeMock } = createMockPool(sql => {
      if (sql.includes('FROM cards') && sql.includes('WHERE id = ?')) {
        return [
          [
            {
              id: cardId,
              board_id: boardId,
              list_id: listId,
              title: 'Tarjeta de prueba',
              description: null,
              position: 1000,
              card_type: 'standard',
              link_url: null,
              is_separator: 0,
              is_done: 0,
              done_at: null,
              start_date: null,
              due_date: null,
              due_reminder_minutes: null,
              cover_type: 'none',
              cover_value: null,
              cover_size: 'header',
              location_name: null,
              location_lat: null,
              location_lng: null,
              is_archived: 0,
              archived_at: null,
              version: 1,
              created_by: actorId,
              created_at: now,
              updated_at: now
            } as CardRecordRow
          ],
          []
        ]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow()], []]
      }
      if (sql.includes('has_board_membership')) {
        return [
          [
            {
              user_id: recipientA,
              username: 'anaruiz',
              full_name: 'Ana Ruiz',
              avatar_url: null,
              is_active: 1,
              has_board_membership: 1,
              has_workspace_membership: 1
            } as BoardMemberEligibilityRow
          ],
          []
        ]
      }
      if (sql.includes('FROM checklist_items ci') && sql.includes('INNER JOIN checklists')) {
        return [
          [
            {
              id: checklistItemId,
              checklist_id: checklistId,
              card_id: cardId,
              board_id: boardId,
              title: 'Escribir pruebas',
              is_completed: 0,
              position: 1000,
              assignee_id: null,
              due_date: null,
              created_at: now,
              updated_at: now
            } as ChecklistItemWithCardBoardRow
          ],
          []
        ]
      }
      if (sql.includes('FROM checklist_items ci') && sql.includes('LEFT JOIN users')) {
        return [
          [
            {
              id: checklistItemId,
              checklist_id: checklistId,
              title: 'Escribir pruebas',
              is_completed: 0,
              position: 1000,
              assignee_id: recipientA,
              assignee_username: 'anaruiz',
              assignee_full_name: 'Ana Ruiz',
              assignee_avatar_url: null,
              due_date: null,
              created_at: now,
              updated_at: now
            }
          ],
          []
        ]
      }
      if (sql.includes('FROM users u') && sql.includes('notification_preferences')) {
        return [
          [
            {
              user_id: recipientA,
              email: 'ana@ejemplo.com',
              full_name: 'Ana Ruiz',
              in_app_enabled: 1,
              desktop_enabled: 0,
              email_frequency: 'daily'
            } as RecipientPreferenceRow
          ],
          []
        ]
      }
      if (sql.includes('INSERT')) {
        return [{ affectedRows: 1 } as ResultSetHeader, []]
      }
      return [[], []]
    })

    await assignMemberToCard(cardId, recipientA, actorUser, {
      config: createTestConfig(),
      pool
    })
    await updateChecklistItem(
      checklistItemId,
      actorUser,
      { assigneeId: recipientA },
      { config: createTestConfig(), pool }
    )

    const notificationInserts = executeMock.mock.calls.filter(c =>
      String(c[0]).includes('INSERT INTO notifications')
    )
    expect(notificationInserts).toHaveLength(2)
  })

  it('expone rutas HTTP /api/notifications para listar y marcar leídas', async () => {
    const { pool } = createMockPool(sql => {
      if (sql.includes('FROM user_sessions s')) {
        return [[buildSessionRow(actorUser)], []]
      }
      if (sql.includes('FROM notifications n')) {
        return [
          [
            {
              id: notificationId,
              user_id: actorId,
              actor_id: recipientA,
              event_type: 'mention',
              entity_type: 'card',
              entity_id: cardId,
              title: 'Te mencionaron',
              body: '@sofiadev revisa esto',
              link_path: `/boards/${boardId}?card=${cardId}`,
              is_read: 0,
              read_at: null,
              created_at: now,
              actor_full_name: 'Ana Ruiz',
              actor_username: 'anaruiz',
              actor_avatar_url: null
            } as NotificationRow
          ],
          []
        ]
      }
      if (sql.includes('COUNT(*) AS unread_count')) {
        return [[{ unread_count: 1 } as NumericAggregateRow], []]
      }
      if (sql.includes('UPDATE notifications')) {
        return [{ affectedRows: 1 } as ResultSetHeader, []]
      }
      return [[], []]
    })

    const app = createApp(createTestConfig(), pool)
    const server = http.createServer(app)
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const address = server.address() as AddressInfo

    try {
      const res = await fetch(
        `http://127.0.0.1:${address.port}/api/notifications?unreadOnly=true`,
        {
          headers: { Authorization: 'Bearer valid-token' }
        }
      )
      expect(res.status).toBe(200)
      const body = (await res.json()) as ApiSuccessResponse<ListNotificationsResponse>
      expect(body.data.unreadCount).toBe(1)
      expect(body.data.notifications).toHaveLength(1)

      const marked = await markNotificationRead(notificationId, actorUser, { pool })
      expect(marked).toEqual({ notificationId, isRead: true })

      const listed = await listNotifications(actorUser, { unreadOnly: true }, { pool })
      expect(listed.notifications).toHaveLength(1)

      const markedAll = await markAllNotificationsRead(actorUser, { pool })
      expect(markedAll.updatedCount).toBe(1)
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()))
    }
  })

  it('autentica Socket.IO, gestiona presencia, avisa edición concurrente y limpia estado en disconnect', async () => {
    const config = createTestConfig()
    const { pool } = createMockPool((sql, params) => {
      if (sql.includes('FROM user_sessions s')) {
        const tokenHash = String(params?.[0] ?? '')
        if (tokenHash.length > 0) {
          // Alterna usuario según el último parámetro o usamos dos tokens distintos en el mapa
          return [[buildSessionRow(actorUser)], []]
        }
        return [[], []]
      }
      if (sql.includes('FROM boards b')) {
        return [[buildBoardRow()], []]
      }
      return [[], []]
    })

    // Diferenciar tokens de Sofía y Ana mediante el hash recibido
    const mockPoolWithTwoUsers = {
      execute: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes('FROM user_sessions s')) {
          const hash = String(params?.[0] ?? '')
          if (hash === '0000') {
            return [[], []]
          }
          // En tests reales hashTokenSha256 produce hex; mapeamos usando el segundo token
          return [
            [
              hash.startsWith(sofiaHashPrefix)
                ? buildSessionRow(actorUser)
                : buildSessionRow({
                    id: recipientA,
                    email: 'ana@ejemplo.com',
                    username: 'anaruiz',
                    fullName: 'Ana Ruiz'
                  })
            ],
            []
          ]
        }
        return pool.execute(sql, params as never)
      })
    } as unknown as Pool

    const { hashTokenSha256 } = await import('@/utils/security')
    const sofiaToken = 'sofia-session-token'
    const anaToken = 'ana-session-token'
    const sofiaHashPrefix = hashTokenSha256(sofiaToken).slice(0, 8)

    const app = createApp(config, mockPoolWithTwoUsers)
    const server = http.createServer(app)
    const hub = attachSocketServer(server, { config, pool: mockPoolWithTwoUsers })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address() as AddressInfo

    try {
      await expect(openSocketIoClient(port, {})).rejects.toThrow('UNAUTHORIZED')

      const client1 = await openSocketIoClient(port, { token: sofiaToken })
      const client2 = await openSocketIoClient(port, { token: anaToken })

      client1.ws.send(`420${JSON.stringify(['board:join', { boardId }])}`)
      await waitForEventPacket(client1.messages, client1.ws, 'board:presence')

      client2.ws.send(`420${JSON.stringify(['board:join', { boardId }])}`)
      await waitForEventPacket(client2.messages, client2.ws, 'board:presence')

      expect(hub.getBoardPresence(boardId)).toHaveLength(2)

      client1.ws.send(`421${JSON.stringify(['card:editing:start', { boardId, cardId }])}`)
      await waitForEventPacket<CardEditingPeersPayload>(
        client1.messages,
        client1.ws,
        'card:editing:peers'
      )

      client2.ws.send(`421${JSON.stringify(['card:editing:start', { boardId, cardId }])}`)
      const concurrent = await waitForEventPacket<CardEditingPeersPayload>(
        client1.messages,
        client1.ws,
        'card:editing:peers'
      )
      expect(concurrent.hasConcurrentEditors).toBe(true)
      expect(concurrent.editors).toHaveLength(2)

      client1.ws.close()
      client2.ws.close()
      await new Promise(resolve => setTimeout(resolve, 80))

      expect(hub.getTrackedSocketCounts()).toEqual({
        boardsTracked: 0,
        socketsInBoards: 0,
        editingCardsTracked: 0,
        socketsEditing: 0
      })
    } finally {
      await hub.close()
      await new Promise<void>(resolve => server.close(() => resolve()))
    }
  })
})
