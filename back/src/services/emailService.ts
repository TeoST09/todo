import crypto from 'node:crypto'
import nodemailer, { type Transporter } from 'nodemailer'
import { loadAppConfig } from '@/config/env'
import { getPool } from '@/db/pool'
import type {
  EmailServiceDependencies,
  OutboundEmailInput,
  OutboundEmailResult,
  PasswordResetEmailParams
} from '@/types/auth'
import type { SmtpConfig } from '@/types/config'
import type { WorkspaceInvitationEmailParams } from '@/types/workspace'
import { escapeHtml } from '@/utils/security'

const smtpSecurePort = 465
const smtpConnectionTimeoutMs = 10000
const smtpGreetingTimeoutMs = 10000
const smtpSocketTimeoutMs = 15000

let cachedTransporterKey: string | null = null
let cachedTransporter: Transporter | null = null

const buildSmtpConfigKey = (smtp: SmtpConfig): string =>
  crypto
    .createHash('sha256')
    .update(`${smtp.host}|${smtp.port}|${smtp.user}|${smtp.pass}`)
    .digest('hex')

const getOrCreateSmtpTransporter = (smtp: SmtpConfig): Transporter => {
  const nextKey = buildSmtpConfigKey(smtp)
  if (cachedTransporter && cachedTransporterKey === nextKey) {
    return cachedTransporter
  }

  if (cachedTransporter) {
    cachedTransporter.close()
  }

  cachedTransporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === smtpSecurePort,
    connectionTimeout: smtpConnectionTimeoutMs,
    greetingTimeout: smtpGreetingTimeoutMs,
    socketTimeout: smtpSocketTimeoutMs,
    ...(smtp.user.length > 0
      ? {
          auth: {
            user: smtp.user,
            pass: smtp.pass
          }
        }
      : {})
  })
  cachedTransporterKey = nextKey
  return cachedTransporter
}

export const closeSmtpTransporter = (): void => {
  if (cachedTransporter) {
    cachedTransporter.close()
    cachedTransporter = null
    cachedTransporterKey = null
  }
}

export const buildPasswordResetEmail = (params: PasswordResetEmailParams): OutboundEmailInput => {
  const safeName = escapeHtml(params.fullName)
  const safeUrl = escapeHtml(params.resetUrl)
  const minutes = Math.max(1, Math.round(params.expiresMinutes))

  const htmlBody = [
    '<!DOCTYPE html>',
    '<html lang="es">',
    '<head><meta charset="utf-8" /><title>Restablece tu contraseña</title></head>',
    '<body style="margin:0;padding:24px;background-color:#f8fafc;font-family:Inter,Arial,sans-serif;color:#0f172a;">',
    '<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:32px;">',
    '<h1 style="margin:0 0 16px;font-size:20px;color:#0f172a;">Restablece tu contraseña en Todo Kanban</h1>',
    `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">Hola ${safeName}, recibimos una solicitud para cambiar la contraseña de tu cuenta.</p>`,
    `<p style="margin:0 0 24px;"><a href="${safeUrl}" style="display:inline-block;padding:12px 20px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;font-size:14px;">Crear nueva contraseña</a></p>`,
    `<p style="margin:0 0 12px;font-size:13px;line-height:1.5;color:#64748b;">Este enlace expirará en ${minutes} minutos y solo puede utilizarse una vez.</p>`,
    '<p style="margin:0;font-size:13px;line-height:1.5;color:#64748b;">Si no solicitaste este cambio, puedes ignorar este mensaje con tranquilidad.</p>',
    '</div>',
    '</body>',
    '</html>'
  ].join('')

  const textBody = [
    `Hola ${params.fullName},`,
    '',
    'Recibimos una solicitud para restablecer la contraseña de tu cuenta en Todo Kanban.',
    `Abre el siguiente enlace para continuar (válido por ${minutes} minutos):`,
    params.resetUrl,
    '',
    'Si no realizaste esta solicitud, puedes ignorar este mensaje.'
  ].join('\n')

  return {
    to: params.to,
    subject: 'Restablece tu contraseña en Todo Kanban',
    htmlBody,
    textBody
  }
}

export const sendOutboundEmail = async (
  input: OutboundEmailInput,
  deps?: EmailServiceDependencies
): Promise<OutboundEmailResult> => {
  const config = deps?.config ?? loadAppConfig()
  const pool = deps?.pool ?? getPool()
  const emailId = crypto.randomUUID()

  if (!config.smtp.enabled) {
    await pool.execute(
      `INSERT INTO outbound_emails (id, recipient_email, subject, html_body, text_body, status, sent_at)
       VALUES (?, ?, ?, ?, ?, 'dev_captured', NULL)`,
      [emailId, input.to, input.subject, input.htmlBody, input.textBody]
    )

    return {
      id: emailId,
      status: 'dev_captured'
    }
  }

  try {
    const transporter = getOrCreateSmtpTransporter(config.smtp)

    await transporter.sendMail({
      from: config.smtp.from,
      to: input.to,
      subject: input.subject,
      html: input.htmlBody,
      text: input.textBody
    })

    await pool.execute(
      `INSERT INTO outbound_emails (id, recipient_email, subject, html_body, text_body, status, sent_at)
       VALUES (?, ?, ?, ?, ?, 'sent', UTC_TIMESTAMP(3))`,
      [emailId, input.to, input.subject, input.htmlBody, input.textBody]
    )

    return {
      id: emailId,
      status: 'sent'
    }
  } catch (err) {
    const internalMessage = err instanceof Error ? err.message : 'SMTP delivery error'
    console.error(`[email] Error enviando correo a ${input.to}: ${internalMessage}`)

    await pool.execute(
      `INSERT INTO outbound_emails (id, recipient_email, subject, html_body, text_body, status, sent_at)
       VALUES (?, ?, ?, ?, ?, 'failed', NULL)`,
      [emailId, input.to, input.subject, input.htmlBody, input.textBody]
    )

    return {
      id: emailId,
      status: 'failed'
    }
  }
}

export const buildWorkspaceInvitationEmail = (
  params: WorkspaceInvitationEmailParams
): OutboundEmailInput => {
  const safeWorkspace = escapeHtml(params.workspaceName)
  const safeInviter = escapeHtml(params.inviterName)
  const safeUrl = escapeHtml(params.inviteUrl)
  const safeRole = escapeHtml(params.role)
  const days = Math.max(1, Math.round(params.expiresDays))

  const htmlBody = [
    '<!DOCTYPE html>',
    '<html lang="es">',
    '<head><meta charset="utf-8" /><title>Invitación a espacio de trabajo</title></head>',
    '<body style="margin:0;padding:24px;background-color:#f8fafc;font-family:Inter,Arial,sans-serif;color:#0f172a;">',
    '<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:32px;">',
    `<h1 style="margin:0 0 16px;font-size:20px;color:#0f172a;">Te invitaron a ${safeWorkspace}</h1>`,
    `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">${safeInviter} te invitó a unirte al espacio de trabajo <strong>${safeWorkspace}</strong> con el rol <strong>${safeRole}</strong>.</p>`,
    `<p style="margin:0 0 24px;"><a href="${safeUrl}" style="display:inline-block;padding:12px 20px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;font-size:14px;">Aceptar invitación</a></p>`,
    `<p style="margin:0;font-size:13px;line-height:1.5;color:#64748b;">Esta invitación expirará en ${days} días.</p>`,
    '</div>',
    '</body>',
    '</html>'
  ].join('')

  const textBody = [
    `${params.inviterName} te invitó a unirte al espacio de trabajo "${params.workspaceName}" con el rol "${params.role}".`,
    '',
    `Abre el siguiente enlace para aceptar la invitación (válida por ${days} días):`,
    params.inviteUrl
  ].join('\n')

  return {
    to: params.to,
    subject: `Invitación al espacio de trabajo ${params.workspaceName}`,
    htmlBody,
    textBody
  }
}

export const sendPasswordResetEmail = async (
  params: PasswordResetEmailParams,
  deps?: EmailServiceDependencies
): Promise<OutboundEmailResult> => {
  const outboundInput = buildPasswordResetEmail(params)
  return sendOutboundEmail(outboundInput, deps)
}

export const sendWorkspaceInvitationEmail = async (
  params: WorkspaceInvitationEmailParams,
  deps?: EmailServiceDependencies
): Promise<OutboundEmailResult> => {
  const outboundInput = buildWorkspaceInvitationEmail(params)
  return sendOutboundEmail(outboundInput, deps)
}
