import crypto from 'node:crypto'
import type { ResultSetHeader } from 'mysql2/promise'
import { loadAppConfig } from '@/config/env'
import { getPool } from '@/db/pool'
import { emitUserNotification, getRealtimeHub } from '@/realtime/socketServer'
import { toIsoDateString } from '@/services/authService'
import { sendOutboundEmail } from '@/services/emailService'
import { buildInPlaceholders } from '@/services/listService'
import type { AuthUser, OutboundEmailInput } from '@/types/auth'
import type {
  DigestEligibilityRow,
  DispatchNotificationInput,
  DispatchNotificationResult,
  ListNotificationsQuery,
  ListNotificationsResponse,
  MarkAllNotificationsReadResult,
  MarkNotificationReadResult,
  MutedUserRow,
  NotificationDigestEmailParams,
  NotificationDigestResult,
  NotificationDigestRow,
  NotificationDigestUserRow,
  NotificationEmailTemplateParams,
  NotificationItem,
  NotificationRow,
  NotifyWatchedEntitiesParams,
  NumericAggregateRow,
  PendingInAppNotificationEntry,
  RealtimeServiceDependencies,
  RecipientPreferenceRow,
  WatcherUserRow,
  WatchEntityRef
} from '@/types/realtimeAndAdmin'
import type { QueryExecutor, SqlParamValue } from '@/types/workspace'
import { AppError } from '@/utils/appError'
import { escapeHtml } from '@/utils/security'

const defaultNotificationsLimit = 40
const maxNotificationsLimit = 100
const maxNotificationsOffset = 5000
const maxRecipientBatchSize = 200
const maxWatchersLookup = 500
const maxDigestItems = 50
const outboundEmailChunkSize = 5

const mapNotificationRowToItem = (row: NotificationRow): NotificationItem => ({
  id: row.id,
  userId: row.user_id,
  actorId: row.actor_id,
  actor:
    row.actor_id && row.actor_username && row.actor_full_name
      ? {
          id: row.actor_id,
          username: row.actor_username,
          fullName: row.actor_full_name,
          avatarUrl: row.actor_avatar_url
        }
      : null,
  eventType: row.event_type,
  entityType: row.entity_type,
  entityId: row.entity_id,
  title: row.title,
  body: row.body,
  linkPath: row.link_path,
  isRead: row.is_read === 1,
  readAt: row.read_at ? toIsoDateString(row.read_at) : null,
  createdAt: toIsoDateString(row.created_at)
})

const buildNotificationEmailPayload = (params: NotificationEmailTemplateParams) => {
  const safeName = escapeHtml(params.recipientName)
  const safeTitle = escapeHtml(params.title)
  const safeBody = params.body ? escapeHtml(params.body) : ''
  const targetUrl = params.linkPath
    ? `${params.appUrl.replace(/\/+$/, '')}${params.linkPath.startsWith('/') ? params.linkPath : `/${params.linkPath}`}`
    : params.appUrl
  const safeUrl = escapeHtml(targetUrl)

  const htmlBody = [
    '<!DOCTYPE html>',
    '<html lang="es">',
    `<head><meta charset="utf-8" /><title>${safeTitle}</title></head>`,
    '<body style="margin:0;padding:24px;background-color:#f8fafc;font-family:Inter,Arial,sans-serif;color:#0f172a;">',
    '<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:32px;">',
    `<p style="margin:0 0 12px;font-size:14px;color:#64748b;">Hola ${safeName},</p>`,
    `<h1 style="margin:0 0 12px;font-size:18px;color:#0f172a;">${safeTitle}</h1>`,
    safeBody
      ? `<p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#334155;">${safeBody}</p>`
      : '',
    `<p style="margin:0;"><a href="${safeUrl}" style="display:inline-block;padding:10px 18px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;font-size:14px;">Ver en Todo Kanban</a></p>`,
    '</div>',
    '</body>',
    '</html>'
  ].join('')

  const textBody = [
    `Hola ${params.recipientName},`,
    '',
    params.title,
    params.body ?? '',
    '',
    `Abrir en Todo Kanban: ${targetUrl}`
  ]
    .filter((line, index, arr) => !(line === '' && arr[index - 1] === ''))
    .join('\n')

  return {
    to: params.recipientEmail,
    subject: `Todo Kanban: ${params.title}`,
    htmlBody,
    textBody
  }
}

const buildDigestEmailPayload = (params: NotificationDigestEmailParams) => {
  const safeName = escapeHtml(params.recipientName)
  const baseUrl = params.appUrl.replace(/\/+$/, '')

  const htmlItems = params.items
    .map(item => {
      const safeTitle = escapeHtml(item.title)
      const safeBody = item.body
        ? `<div style="color:#475569;font-size:13px;">${escapeHtml(item.body)}</div>`
        : ''
      const itemLink = item.link_path
        ? `${baseUrl}${item.link_path.startsWith('/') ? item.link_path : `/${item.link_path}`}`
        : baseUrl
      return `<li style="margin:0 0 12px;"><a href="${escapeHtml(itemLink)}" style="color:#1d4ed8;font-weight:600;text-decoration:none;">${safeTitle}</a>${safeBody}</li>`
    })
    .join('')

  const htmlBody = [
    '<!DOCTYPE html>',
    '<html lang="es">',
    '<head><meta charset="utf-8" /><title>Resumen de notificaciones</title></head>',
    '<body style="margin:0;padding:24px;background-color:#f8fafc;font-family:Inter,Arial,sans-serif;color:#0f172a;">',
    '<div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:32px;">',
    `<h1 style="margin:0 0 12px;font-size:20px;color:#0f172a;">Resumen de actividad (${params.items.length})</h1>`,
    `<p style="margin:0 0 20px;font-size:15px;color:#334155;">Hola ${safeName}, tienes ${params.items.length} notificaciones pendientes en Todo Kanban:</p>`,
    `<ul style="margin:0 0 24px;padding-left:20px;">${htmlItems}</ul>`,
    `<p style="margin:0;"><a href="${escapeHtml(baseUrl)}" style="display:inline-block;padding:10px 18px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;font-size:14px;">Ir a Todo Kanban</a></p>`,
    '</div>',
    '</body>',
    '</html>'
  ].join('')

  const textLines = params.items.map(
    (item, idx) => `${idx + 1}. ${item.title}${item.body ? ` — ${item.body}` : ''}`
  )

  return {
    to: params.recipientEmail,
    subject: `Todo Kanban: Resumen de ${params.items.length} notificaciones`,
    htmlBody,
    textBody: [
      `Hola ${params.recipientName},`,
      '',
      `Tienes ${params.items.length} notificaciones pendientes:`,
      ...textLines,
      '',
      `Abrir Todo Kanban: ${baseUrl}`
    ].join('\n')
  }
}

export const collectWatchersForEntities = async (
  entities: WatchEntityRef[],
  executor?: QueryExecutor
): Promise<string[]> => {
  if (entities.length === 0) {
    return []
  }

  const db = executor ?? getPool()
  const uniquePairs = new Map<string, WatchEntityRef>()
  for (const entity of entities) {
    if (entity.entityId) {
      uniquePairs.set(`${entity.entityType}:${entity.entityId}`, entity)
    }
  }

  const pairs = Array.from(uniquePairs.values())
  if (pairs.length === 0) {
    return []
  }

  const clauses = pairs.map(() => '(entity_type = ? AND entity_id = ?)').join(' OR ')
  const params: SqlParamValue[] = []
  for (const pair of pairs) {
    params.push(pair.entityType, pair.entityId)
  }

  const [rows] = await db.execute<WatcherUserRow[]>(
    `SELECT DISTINCT user_id
     FROM watchers
     WHERE ${clauses}
     LIMIT ${maxWatchersLookup}`,
    params
  )

  return rows.map(row => row.user_id)
}

export const dispatchNotificationEvent = async (
  input: DispatchNotificationInput,
  deps?: RealtimeServiceDependencies
): Promise<DispatchNotificationResult> => {
  const pool = deps?.pool ?? getPool()
  const config = deps?.config ?? loadAppConfig()

  const candidateIds = Array.from(
    new Set(
      input.recipientUserIds
        .map(id => id.trim())
        .filter(id => id.length > 0 && id !== input.actorId)
    )
  ).slice(0, maxRecipientBatchSize)

  if (candidateIds.length === 0) {
    return { createdCount: 0, emailedCount: 0, realtimeCount: 0 }
  }

  const muteConditions: string[] = []
  const muteParams: SqlParamValue[] = []

  const effectiveBoardId = input.boardId ?? (input.entityType === 'board' ? input.entityId : null)
  const effectiveCardId = input.cardId ?? (input.entityType === 'card' ? input.entityId : null)

  if (effectiveBoardId) {
    muteConditions.push("(entity_type = 'board' AND entity_id = ?)")
    muteParams.push(effectiveBoardId)
  }
  if (effectiveCardId) {
    muteConditions.push("(entity_type = 'card' AND entity_id = ?)")
    muteParams.push(effectiveCardId)
  }

  const mutedUserIds = new Set<string>()
  if (muteConditions.length > 0) {
    const [mutedRows] = await pool.execute<MutedUserRow[]>(
      `SELECT DISTINCT user_id
       FROM muted_entities
       WHERE user_id IN (${buildInPlaceholders(candidateIds.length)})
         AND (${muteConditions.join(' OR ')})
       LIMIT ${candidateIds.length}`,
      [...candidateIds, ...muteParams]
    )
    for (const row of mutedRows) {
      mutedUserIds.add(row.user_id)
    }
  }

  const activeCandidateIds = candidateIds.filter(id => !mutedUserIds.has(id))
  if (activeCandidateIds.length === 0) {
    return { createdCount: 0, emailedCount: 0, realtimeCount: 0 }
  }

  const [prefRows] = await pool.execute<RecipientPreferenceRow[]>(
    `SELECT
       u.id AS user_id,
       u.email,
       u.full_name,
       np.in_app_enabled,
       np.desktop_enabled,
       np.email_frequency
     FROM users u
     LEFT JOIN notification_preferences np
       ON np.user_id = u.id AND np.event_type = ?
     WHERE u.id IN (${buildInPlaceholders(activeCandidateIds.length)})
       AND u.is_active = 1
     LIMIT ${activeCandidateIds.length}`,
    [input.eventType, ...activeCandidateIds]
  )

  if (prefRows.length === 0) {
    return { createdCount: 0, emailedCount: 0, realtimeCount: 0 }
  }

  const nowIso = new Date().toISOString()
  const inAppEntries: PendingInAppNotificationEntry[] = []
  const immediateEmailRecipients: RecipientPreferenceRow[] = []

  for (const recipient of prefRows) {
    const inAppEnabled = recipient.in_app_enabled === null ? true : recipient.in_app_enabled === 1
    const desktopEnabled =
      recipient.desktop_enabled === null ? false : recipient.desktop_enabled === 1
    const emailFrequency = recipient.email_frequency ?? 'daily'

    if (inAppEnabled) {
      const notificationId = crypto.randomUUID()
      inAppEntries.push({
        userId: recipient.user_id,
        payload: {
          id: notificationId,
          eventType: input.eventType,
          entityType: input.entityType,
          entityId: input.entityId,
          title: input.title,
          body: input.body ?? null,
          linkPath: input.linkPath ?? null,
          desktopEnabled,
          createdAt: nowIso
        }
      })
    }

    if (emailFrequency === 'instant' || emailFrequency === 'immediate') {
      immediateEmailRecipients.push(recipient)
    }
  }

  let createdCount = 0
  let realtimeCount = 0
  if (inAppEntries.length > 0) {
    const placeholders = inAppEntries
      .map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, UTC_TIMESTAMP(3))')
      .join(', ')
    const insertParams: SqlParamValue[] = []

    for (const entry of inAppEntries) {
      insertParams.push(
        entry.payload.id,
        entry.userId,
        input.actorId,
        input.eventType,
        input.entityType,
        input.entityId,
        input.title,
        input.body ?? null,
        input.linkPath ?? null
      )
    }

    await pool.execute(
      `INSERT INTO notifications (
         id, user_id, actor_id, event_type, entity_type, entity_id,
         title, body, link_path, is_read, read_at, created_at
       ) VALUES ${placeholders}`,
      insertParams
    )
    createdCount = inAppEntries.length

    const hubActive = getRealtimeHub().isActive()
    for (const entry of inAppEntries) {
      emitUserNotification(entry.userId, entry.payload)
      if (hubActive) {
        realtimeCount += 1
      }
    }
  }

  const primaryOrigin = config.corsOrigins[0] ?? 'http://localhost:5173'
  const outboundPayloads: OutboundEmailInput[] = immediateEmailRecipients.map(recipient =>
    buildNotificationEmailPayload({
      recipientEmail: recipient.email,
      recipientName: recipient.full_name,
      title: input.title,
      body: input.body ?? null,
      linkPath: input.linkPath ?? null,
      appUrl: primaryOrigin
    })
  )

  let emailedCount = 0
  if (outboundPayloads.length > 0) {
    if (!config.smtp.enabled) {
      try {
        const emailPlaceholders = outboundPayloads
          .map(() => "(?, ?, ?, ?, ?, 'dev_captured', NULL)")
          .join(', ')
        const emailParams: SqlParamValue[] = []
        for (const mail of outboundPayloads) {
          emailParams.push(crypto.randomUUID(), mail.to, mail.subject, mail.htmlBody, mail.textBody)
        }
        await pool.execute(
          `INSERT INTO outbound_emails (id, recipient_email, subject, html_body, text_body, status, sent_at)
           VALUES ${emailPlaceholders}`,
          emailParams
        )
        emailedCount = outboundPayloads.length
      } catch {
        // El envío inmediato de correo nunca debe bloquear la entrega in-app
      }
    } else {
      for (let offset = 0; offset < outboundPayloads.length; offset += outboundEmailChunkSize) {
        const chunk = outboundPayloads.slice(offset, offset + outboundEmailChunkSize)
        const settledResults = await Promise.allSettled(
          chunk.map(mail => sendOutboundEmail(mail, { config, pool }))
        )
        for (const outcome of settledResults) {
          if (outcome.status === 'fulfilled' && outcome.value.status !== 'failed') {
            emailedCount += 1
          }
        }
      }
    }
  }

  return {
    createdCount,
    emailedCount,
    realtimeCount
  }
}

export const listNotifications = async (
  user: AuthUser,
  query: ListNotificationsQuery,
  deps?: RealtimeServiceDependencies
): Promise<ListNotificationsResponse> => {
  const pool = deps?.pool ?? getPool()
  const safeLimit = Math.min(
    Math.max(1, Math.trunc(query.limit ?? defaultNotificationsLimit)),
    maxNotificationsLimit
  )
  const safeOffset = Math.min(Math.max(0, Math.trunc(query.offset ?? 0)), maxNotificationsOffset)
  const unreadFilterSql = query.unreadOnly ? 'AND n.is_read = 0' : ''

  const [rows] = await pool.execute<NotificationRow[]>(
    `SELECT
       n.id,
       n.user_id,
       n.actor_id,
       n.event_type,
       n.entity_type,
       n.entity_id,
       n.title,
       n.body,
       n.link_path,
       n.is_read,
       n.read_at,
       n.created_at,
       actor.full_name AS actor_full_name,
       actor.username AS actor_username,
       actor.avatar_url AS actor_avatar_url
     FROM notifications n
     LEFT JOIN users actor ON actor.id = n.actor_id
     WHERE n.user_id = ?
       ${unreadFilterSql}
     ORDER BY n.created_at DESC
     LIMIT ${safeLimit} OFFSET ${safeOffset}`,
    [user.id]
  )

  const [countRows] = await pool.execute<NumericAggregateRow[]>(
    `SELECT COUNT(*) AS unread_count
     FROM notifications
     WHERE user_id = ? AND is_read = 0
     LIMIT 1`,
    [user.id]
  )

  const unreadCount = Number(countRows[0]?.unread_count ?? 0)

  return {
    notifications: rows.map(mapNotificationRowToItem),
    unreadCount: Number.isFinite(unreadCount) ? unreadCount : 0,
    limit: safeLimit,
    offset: safeOffset
  }
}

export const markNotificationRead = async (
  notificationId: string,
  user: AuthUser,
  deps?: RealtimeServiceDependencies
): Promise<MarkNotificationReadResult> => {
  const pool = deps?.pool ?? getPool()
  const [result] = await pool.execute<ResultSetHeader>(
    `UPDATE notifications
     SET is_read = 1,
         read_at = COALESCE(read_at, UTC_TIMESTAMP(3))
     WHERE id = ? AND user_id = ?`,
    [notificationId, user.id]
  )

  if (result.affectedRows === 0) {
    throw new AppError({
      statusCode: 404,
      code: 'NOTIFICATION_NOT_FOUND',
      message: 'La notificación solicitada no existe.'
    })
  }

  return {
    notificationId,
    isRead: true
  }
}

export const markAllNotificationsRead = async (
  user: AuthUser,
  deps?: RealtimeServiceDependencies
): Promise<MarkAllNotificationsReadResult> => {
  const pool = deps?.pool ?? getPool()
  const [result] = await pool.execute<ResultSetHeader>(
    `UPDATE notifications
     SET is_read = 1,
         read_at = UTC_TIMESTAMP(3)
     WHERE user_id = ? AND is_read = 0`,
    [user.id]
  )

  return {
    updatedCount: result.affectedRows
  }
}

export const sendNotificationDigest = async (
  user: AuthUser,
  deps?: RealtimeServiceDependencies
): Promise<NotificationDigestResult> => {
  const pool = deps?.pool ?? getPool()
  const config = deps?.config ?? loadAppConfig()

  const [userRows] = await pool.execute<NotificationDigestUserRow[]>(
    `SELECT id, email, full_name, is_active
     FROM users
     WHERE id = ? AND is_active = 1
     LIMIT 1`,
    [user.id]
  )

  const targetUser = userRows[0]
  if (!targetUser) {
    throw new AppError({
      statusCode: 404,
      code: 'USER_NOT_FOUND',
      message: 'No se encontró la cuenta de usuario.'
    })
  }

  const [prefRows] = await pool.execute<DigestEligibilityRow[]>(
    `SELECT event_type, email_frequency
     FROM notification_preferences
     WHERE user_id = ?
     LIMIT 100`,
    [user.id]
  )

  const frequencyByEvent = new Map<string, string>()
  for (const pref of prefRows) {
    frequencyByEvent.set(pref.event_type, pref.email_frequency)
  }

  const [unreadRows] = await pool.execute<NotificationDigestRow[]>(
    `SELECT id, event_type, entity_type, entity_id, title, body, link_path, created_at
     FROM notifications
     WHERE user_id = ? AND is_read = 0
     ORDER BY created_at DESC
     LIMIT ${maxDigestItems}`,
    [user.id]
  )

  const eligible = unreadRows.filter(item => {
    const frequency = frequencyByEvent.get(item.event_type) ?? 'daily'
    return frequency === 'hourly' || frequency === 'daily' || frequency === 'digest'
  })

  if (eligible.length === 0) {
    return {
      sent: false,
      notificationCount: 0,
      emailId: null
    }
  }

  const primaryOrigin = config.corsOrigins[0] ?? 'http://localhost:5173'
  const emailPayload = buildDigestEmailPayload({
    recipientEmail: targetUser.email,
    recipientName: targetUser.full_name,
    items: eligible,
    appUrl: primaryOrigin
  })
  const emailResult = await sendOutboundEmail(emailPayload, { config, pool })

  return {
    sent: emailResult.status !== 'failed',
    notificationCount: eligible.length,
    emailId: emailResult.id
  }
}

export const dispatchNotificationBestEffort = async (
  input: DispatchNotificationInput,
  deps?: RealtimeServiceDependencies
): Promise<void> => {
  try {
    await dispatchNotificationEvent(input, deps)
  } catch {
    // Las notificaciones secundarias no deben interrumpir mutaciones ya confirmadas
  }
}

export const notifyWatchedEntitiesBestEffort = async (
  params: NotifyWatchedEntitiesParams,
  deps?: RealtimeServiceDependencies
): Promise<void> => {
  try {
    const pool = deps?.pool ?? getPool()
    const watcherIds = await collectWatchersForEntities(params.entities, pool)
    if (watcherIds.length === 0) {
      return
    }
    const excluded = new Set(params.excludeUserIds ?? [])
    const recipientUserIds = watcherIds.filter(id => !excluded.has(id))
    if (recipientUserIds.length === 0) {
      return
    }
    await dispatchNotificationEvent(
      {
        eventType: params.eventType ?? 'watched_change',
        actorId: params.actorId,
        recipientUserIds,
        entityType: params.entityType,
        entityId: params.entityId,
        boardId: params.boardId,
        cardId: params.cardId ?? null,
        title: params.title,
        body: params.body ?? null,
        linkPath: params.linkPath ?? null
      },
      deps
    )
  } catch {
    // Las notificaciones a observadores no deben interrumpir mutaciones ya confirmadas
  }
}
