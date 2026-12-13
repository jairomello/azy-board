import type { NotificationDeliveryWithContent } from '../../persistence/models'
import type { EmailMessage } from './emailProvider'

const MAX_BODY_CHARS = 1_800

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function publicBaseUrl(): string {
  return (process.env.AZYBOARD_PUBLIC_URL?.trim() || process.env.FRONTEND_URL?.trim() || 'http://localhost:5173').replace(/\/+$/, '')
}

type EmailLocale = 'pt-BR' | 'en' | 'es'

const COPY: Record<EmailLocale, { footer: string; preferences: string; open: string; unsubscribe: string }> = {
  'pt-BR': {
    footer: 'Você recebeu este e-mail porque suas preferências de notificação estão ativas.',
    preferences: 'Gerenciar preferências em Configurações da conta → Notificações',
    open: 'Abrir no Azy Board',
    unsubscribe: 'Gerenciar preferências',
  },
  en: {
    footer: 'You received this email because your notification preferences are enabled.',
    preferences: 'Manage preferences in Account settings → Notifications',
    open: 'Open in Azy Board',
    unsubscribe: 'Manage preferences',
  },
  es: {
    footer: 'Recibiste este correo porque tus preferencias de notificación están activas.',
    preferences: 'Gestiona las preferencias en Configuración de la cuenta → Notificaciones',
    open: 'Abrir en Azy Board',
    unsubscribe: 'Gestionar preferencias',
  },
}

function localeFor(language: string): EmailLocale {
  return language === 'en' || language === 'es' ? language : 'pt-BR'
}

function truncate(value: string): string {
  return value.length <= MAX_BODY_CHARS ? value : `${value.slice(0, MAX_BODY_CHARS - 1)}…`
}

export function renderNotificationEmail(delivery: NotificationDeliveryWithContent): EmailMessage {
  const locale = localeFor(delivery.language)
  const copy = COPY[locale]
  const base = publicBaseUrl()
  const itemUrl = delivery.linkUrl ? `${base}${delivery.linkUrl}` : `${base}/notifications`
  const preferencesUrl = `${base}/account`
  const subject = (delivery.title || 'Azy Board').slice(0, 200)
  const body = truncate(delivery.body)
  const text = `${body}\n\n${copy.open}: ${itemUrl}\n\n${copy.footer}\n${copy.preferences}: ${preferencesUrl}`
  const html = `<div style="font-family:Arial,sans-serif;line-height:1.5;color:#0f172a;max-width:640px">
    <h2 style="margin:0 0 12px;font-size:18px">${escapeHtml(subject)}</h2>
    <p style="margin:0 0 16px;white-space:pre-line">${escapeHtml(body)}</p>
    <p style="margin:0 0 16px"><a href="${escapeHtml(itemUrl)}" style="background:#0f766e;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">${escapeHtml(copy.open)}</a></p>
    <p style="font-size:12px;color:#64748b">${escapeHtml(copy.footer)}</p>
    <p style="font-size:12px"><a href="${escapeHtml(preferencesUrl)}" style="color:#0f766e">${escapeHtml(copy.preferences)}</a></p>
  </div>`
  return {
    to: delivery.email ?? '',
    subject,
    text,
    html,
    headers: { 'List-Unsubscribe': `<${preferencesUrl}>` },
  }
}
