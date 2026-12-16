import { createHash, randomBytes } from 'node:crypto'
import type { PersistenceContext, UserInvitationRecord, UserInvitationWithUser } from '../../persistence/models'
import { persistence } from '../../persistence/runtime'
import { hashPassword } from '../auth'
import { passwordPolicyIssues } from '../passwordPolicy'
import { logger } from '../logger'
import { recordInvitationOutcome } from './observability'
import type { EmailProvider } from './emailProvider'
import { buildEmailProvider } from './emailSettings'
import { publicBaseUrl } from './templates'
import { resolveAuthConfig } from '../authConfig'

export const INVITATION_TTL_MS = 7 * 86_400_000
const INVITATION_RETRY_MINUTES = 5

export class InvitationError extends Error {
  readonly code: string
  constructor(code: string, message = code) {
    super(message)
    this.name = 'InvitationError'
    this.code = code
  }
}

export function generateInvitationToken(): string {
  return randomBytes(32).toString('base64url')
}

export function hashInvitationToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export interface InvitationView {
  name: string
  email: string
  expiresAt: string
  provider: 'LOCAL' | 'MICROSOFT' | 'GOOGLE'
}

function invitationCopy(language: string, link: string, expiresAt: string, oauth: boolean) {
  const date = new Date(expiresAt).toLocaleDateString(language === 'en' ? 'en' : language === 'es' ? 'es' : 'pt-BR')
  if (language === 'en') {
    return {
      subject: 'You were invited to Azy Board',
      text: `You were invited to Azy Board.\n\n${oauth ? 'Sign in with your corporate account.' : 'Accept the invitation and create your password.'}\n${link}\n\nThis invitation expires on ${date}.`,
      html: `<p>You were invited to Azy Board.</p><p>${oauth ? 'Sign in with your corporate account.' : 'Accept the invitation and create your password.'}</p><p><a href="${link}" style="background:#0f766e;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Accept invitation</a></p><p style="font-size:12px;color:#64748b">This invitation expires on ${date}.</p>`,
    }
  }
  if (language === 'es') {
    return {
      subject: 'Fuiste invitado a Azy Board',
      text: `Fuiste invitado a Azy Board.\n\n${oauth ? 'Inicia sesión con tu cuenta corporativa.' : 'Acepta la invitación y crea tu contraseña.'}\n${link}\n\nEsta invitación expira el ${date}.`,
      html: `<p>Fuiste invitado a Azy Board.</p><p>${oauth ? 'Inicia sesión con tu cuenta corporativa.' : 'Acepta la invitación y crea tu contraseña.'}</p><p><a href="${link}" style="background:#0f766e;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Aceptar invitación</a></p><p style="font-size:12px;color:#64748b">Esta invitación expira el ${date}.</p>`,
    }
  }
  return {
    subject: 'Você foi convidado para o Azy Board',
    text: `Você foi convidado para o Azy Board.\n\n${oauth ? 'Entre com sua conta corporativa.' : 'Aceite o convite e crie sua senha.'}\n${link}\n\nEste convite expira em ${date}.`,
    html: `<p>Você foi convidado para o Azy Board.</p><p>${oauth ? 'Entre com sua conta corporativa.' : 'Aceite o convite e crie sua senha.'}</p><p><a href="${link}" style="background:#0f766e;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Aceitar convite</a></p><p style="font-size:12px;color:#64748b">Este convite expira em ${date}.</p>`,
  }
}

export function buildInvitationEmail(invitation: UserInvitationWithUser, token: string) {
  const link = `${publicBaseUrl()}/accept-invite?token=${encodeURIComponent(token)}`
  const oauth = resolveAuthConfig().provider !== 'LOCAL'
  const copy = invitationCopy(invitation.language, link, invitation.expiresAt, oauth)
  return { to: invitation.email, subject: copy.subject, text: copy.text, html: copy.html }
}

export async function createInvitationForUser(
  context: PersistenceContext,
  user: { id: string; email: string },
  createdBy: string | null,
): Promise<{ invitation: UserInvitationRecord; token: string }> {
  const token = generateInvitationToken()
  const now = new Date()
  const invitation = await persistence.userInvitations.create(context, {
    userId: user.id,
    email: user.email,
    tokenHash: hashInvitationToken(token),
    expiresAt: new Date(now.getTime() + INVITATION_TTL_MS).toISOString(),
    createdBy,
    nowIso: now.toISOString(),
  })
  return { invitation, token }
}

export async function resendInvitationForUser(context: PersistenceContext, userId: string): Promise<UserInvitationRecord> {
  const user = await persistence.identity.findUser(context, userId)
  if (!user) throw new InvitationError('USER_NOT_FOUND')
  const { invitation } = await createInvitationForUser(context, user, context.actorUserId)
  return invitation
}

export async function revokeInvitationForUser(context: PersistenceContext, userId: string): Promise<boolean> {
  const pending = await persistence.userInvitations.findPendingForUser(context, userId)
  if (!pending) return false
  return persistence.userInvitations.revoke(context, pending.id, new Date().toISOString())
}

export async function getInvitationView(token: string): Promise<InvitationView> {
  const invitation = await persistence.userInvitations.findByTokenHash(hashInvitationToken(token))
  if (!invitation || !['PENDING', 'SENT', 'FAILED'].includes(invitation.status) || invitation.expiresAt <= new Date().toISOString()) {
    throw new InvitationError('INVITATION_INVALID')
  }
  // Com o módulo desligado o convite deixa de existir para o mundo externo.
  if (!(await persistence.notifications.isEnabled({ tenantId: invitation.tenantId, actorUserId: null, actorKind: 'SYSTEM' }))) {
    throw new InvitationError('INVITATION_INVALID')
  }
  return {
    name: invitation.userName,
    email: invitation.email,
    expiresAt: invitation.expiresAt,
    provider: resolveAuthConfig().provider,
  }
}

export function invitationPasswordIssues(password: string, confirmPassword: string, email: string): string[] {
  const issues = passwordPolicyIssues(password, email)
  if (password !== confirmPassword) issues.push('A confirmação não confere com a nova senha')
  if (!/[A-Z]/.test(password)) issues.push('A senha precisa de ao menos uma letra maiúscula')
  if (!/[0-9]/.test(password)) issues.push('A senha precisa de ao menos um número')
  if (!/[^A-Za-z0-9]/.test(password)) issues.push('A senha precisa de ao menos um símbolo')
  return [...new Set(issues)]
}

export async function acceptInvitationLocal(token: string, password: string, confirmPassword: string): Promise<{ email: string }> {
  const invitation = await persistence.userInvitations.findByTokenHash(hashInvitationToken(token))
  if (!invitation || !['PENDING', 'SENT', 'FAILED'].includes(invitation.status) || invitation.expiresAt <= new Date().toISOString()) {
    throw new InvitationError('INVITATION_INVALID')
  }
  if (!(await persistence.notifications.isEnabled({ tenantId: invitation.tenantId, actorUserId: null, actorKind: 'SYSTEM' }))) {
    throw new InvitationError('INVITATION_INVALID')
  }
  if (resolveAuthConfig().provider !== 'LOCAL') throw new InvitationError('INVITATION_OAUTH_REQUIRED')
  const target = await persistence.identity.findUser({ tenantId: invitation.tenantId, actorUserId: null, actorKind: 'SYSTEM' }, invitation.userId)
  if (!target || !target.isActive) throw new InvitationError('ACCOUNT_DISABLED')
  const issues = invitationPasswordIssues(password, confirmPassword, invitation.email)
  if (issues.length) throw new InvitationError(`INVITATION_PASSWORD_INVALID:${issues.join('; ')}`)
  const context: PersistenceContext = { tenantId: invitation.tenantId, actorUserId: invitation.userId, actorKind: 'USER', globalGroup: null }
  const ok = await persistence.userInvitations.accept(context, invitation.id, new Date().toISOString(), await hashPassword(password))
  if (!ok) throw new InvitationError('INVITATION_INVALID')
  void recordInvitationOutcome(invitation.tenantId, 'accepted')
  return { email: invitation.email }
}

export async function markInvitationAcceptedByEmail(tenantId: string, email: string): Promise<boolean> {
  return persistence.userInvitations.acceptByEmail(tenantId, email, new Date().toISOString())
}

export interface InvitationEmailResult { sent: number; failed: number; skipped: number }

/**
 * Tenta enviar o convite imediatamente após a criação. É best-effort: sem
 * provedor ativo ou com falha de envio, o convite permanece na fila para a
 * rodada de retry. Só gera token novo depois de confirmar que há provedor,
 * evitando invalidar o token anterior sem envio.
 */
export async function sendInvitationEmailNow(
  context: PersistenceContext,
  invitation: UserInvitationRecord,
  user: { name: string; language: string },
): Promise<boolean> {
  const settings = await persistence.notifications.getEmailSettings(context)
  if (!settings?.enabled) return false
  let provider: EmailProvider
  try {
    provider = await buildEmailProvider(settings)
  } catch {
    return false
  }
  const now = new Date()
  const nowIso = now.toISOString()
  const token = generateInvitationToken()
  await persistence.userInvitations.updateToken(context, invitation.id, hashInvitationToken(token), nowIso)
  try {
    await provider.send(buildInvitationEmail({ ...invitation, userName: user.name, language: user.language }, token))
    await persistence.userInvitations.markSent(context, invitation.id, nowIso)
    void recordInvitationOutcome(context.tenantId, 'sent')
    return true
  } catch (error) {
    const attempts = invitation.emailAttempts + 1
    const next = new Date(now.getTime() + INVITATION_RETRY_MINUTES * attempts * 60_000).toISOString()
    await persistence.userInvitations.markFailed(context, invitation.id, error instanceof Error ? error.message : String(error), attempts, next, nowIso)
    return false
  }
}

export interface InvitationEmailRunOptions {
  /** Provedor fixo (testes ou tenant único). */
  provider?: EmailProvider
  /** Provedor por tenant; prevalece sobre `provider` quando informado. */
  providerForTenant?: (tenantId: string) => Promise<EmailProvider | null>
  now?: Date
  limit?: number
}

/**
 * Rodada da fila de convites. Diferente do boletim, convites são transacionais:
 * não respeitam a janela comercial. Tenant com o módulo desligado é ignorado.
 */
export async function runInvitationEmailRound(options: InvitationEmailRunOptions): Promise<InvitationEmailResult> {
  const now = options.now ?? new Date()
  const nowIso = now.toISOString()
  const due = await persistence.userInvitations.listDueForEmail(nowIso, options.limit ?? 20)
  let sent = 0
  let failed = 0
  let skipped = 0
  for (const invitation of due) {
    const context: PersistenceContext = { tenantId: invitation.tenantId, actorUserId: null, actorKind: 'SYSTEM' }
    if (!(await persistence.notifications.isEnabled(context))) {
      skipped += 1
      continue
    }
    const provider = options.providerForTenant
      ? await options.providerForTenant(invitation.tenantId)
      : options.provider ?? null
    if (!provider) {
      skipped += 1
      continue
    }
    const token = generateInvitationToken()
    await persistence.userInvitations.updateToken(context, invitation.id, hashInvitationToken(token), nowIso)
    try {
      await provider.send(buildInvitationEmail(invitation, token))
      await persistence.userInvitations.markSent(context, invitation.id, nowIso)
      void recordInvitationOutcome(invitation.tenantId, 'sent')
      sent += 1
    } catch (error) {
      failed += 1
      void recordInvitationOutcome(invitation.tenantId, 'failed')
      const attempts = invitation.emailAttempts + 1
      const next = new Date(now.getTime() + INVITATION_RETRY_MINUTES * attempts * 60_000).toISOString()
      await persistence.userInvitations.markFailed(context, invitation.id, error instanceof Error ? error.message : String(error), attempts, next, nowIso)
    }
  }
  return { sent, failed, skipped }
}


/** Runner da fila de convites; baixo volume, sem janela comercial. */
export function startInvitationEmailDispatcher(options: InvitationEmailRunOptions & { intervalMs?: number }) {
  let running = false
  const timer = setInterval(() => {
    if (running) return
    running = true
    void runInvitationEmailRound(options)
      .catch(error => {
        logger.error('notificações: fila de convites falhou', { error: error instanceof Error ? error.message : String(error) })
      })
      .finally(() => { running = false })
  }, options.intervalMs ?? 60_000)
  timer.unref?.()
  return { stop: () => clearInterval(timer) }
}
