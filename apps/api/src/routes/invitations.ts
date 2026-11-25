import { Hono } from 'hono'
import type { Context } from 'hono'
import { setCookie } from 'hono/cookie'
import type { HonoEnv } from '../types/hono'
import { signJwt, SESSION_COOKIE, sessionCookieOptions, sessionTtlSeconds } from '../services/auth'
import { invitationAcceptSchema, parseJson } from '../validation'
import { persistence } from '../persistence/runtime'
import { isNotificationsEnabled } from '../services/notificationFlag'
import { InvitationError, acceptInvitationLocal, getInvitationView, hashInvitationToken } from '../services/notifications/invitations'
import { logger } from '../services/logger'

export const invitationsRouter = new Hono<HonoEnv>()

// [SECURITY] A página/token nunca deve vazar via Referer; respostas não são cacheáveis.
invitationsRouter.use('*', async (c, next) => {
  c.header('Referrer-Policy', 'no-referrer')
  c.header('Cache-Control', 'no-store')
  await next()
})

function envInt(name: string, fallback: number): number {
  const raw = process.env[name]
  if (raw === undefined) return fallback
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback
}

interface AttemptBucket { count: number; resetAt: number }
const attempts = new Map<string, AttemptBucket>()
let lastPruneAt = 0

function prune(now: number) {
  if (now - lastPruneAt < 60_000) return
  lastPruneAt = now
  for (const [key, bucket] of attempts) if (bucket.resetAt <= now) attempts.delete(key)
}

// Limite em memória por IP + token: barra força bruta de senha no aceite e
// devolve Retry-After. Em ADVANCED cada API mantém o próprio contador.
function findActiveBucket(key: string, now: number): AttemptBucket | null {
  const bucket = attempts.get(key)
  return bucket && bucket.resetAt > now ? bucket : null
}

function bump(key: string, now: number, windowMs: number, max: number): { blocked: boolean; retryAfterSeconds: number } {
  const bucket = findActiveBucket(key, now)
  if (bucket && bucket.count >= max) {
    return { blocked: true, retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) }
  }
  if (!bucket) attempts.set(key, { count: 1, resetAt: now + windowMs })
  else bucket.count += 1
  return { blocked: false, retryAfterSeconds: 0 }
}

/** Limite por IP aplicado a consulta e aceite: barra varredura de tokens. */
export function evaluateInvitationIp(ip: string, now = Date.now()): { blocked: boolean; retryAfterSeconds: number } {
  prune(now)
  const max = envInt('INVITATION_MAX_REQUESTS_PER_IP', 60)
  const bucket = findActiveBucket(`ip:${ip}`, now)
  if (bucket && bucket.count >= max) {
    return { blocked: true, retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) }
  }
  if (!bucket) attempts.set(`ip:${ip}`, { count: 1, resetAt: now + envInt('INVITATION_ATTEMPT_WINDOW_MS', 15 * 60_000) })
  else bucket.count += 1
  return { blocked: false, retryAfterSeconds: 0 }
}

export function evaluateInvitationAttempt(ip: string, token: string, now = Date.now()): { blocked: boolean; retryAfterSeconds: number } {
  prune(now)
  const key = `${ip}:${hashInvitationToken(token).slice(0, 24)}`
  const bucket = attempts.get(key)
  if (bucket && bucket.resetAt > now) {
    const max = envInt('INVITATION_MAX_ATTEMPTS', 10)
    if (bucket.count >= max) {
      return { blocked: true, retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) }
    }
  }
  return { blocked: false, retryAfterSeconds: 0 }
}

export function recordInvitationAttempt(ip: string, token: string, now = Date.now()): void {
  bump(`${ip}:${hashInvitationToken(token).slice(0, 24)}`, now, envInt('INVITATION_ATTEMPT_WINDOW_MS', 15 * 60_000), Number.POSITIVE_INFINITY)
}

export function clearInvitationAttempts(): void {
  attempts.clear()
}

function invalidInvitation(c: Context<HonoEnv>) {
  // Mensagem única e genérica: não diferencia token inexistente, usado ou expirado.
  return c.json({ error: 'Convite inválido ou expirado', code: 'INVITATION_INVALID', retryable: false }, 404)
}

// GET /invitations/:token — dados mínimos para a tela de aceite (sem sessão).
invitationsRouter.get('/:token', async (c) => {
  const ip = c.get('clientIp') ?? 'unknown'
  const ipThrottle = evaluateInvitationIp(ip)
  if (ipThrottle.blocked) {
    c.header('Retry-After', String(ipThrottle.retryAfterSeconds))
    return c.json({ error: 'Muitas tentativas. Tente novamente mais tarde.', code: 'RATE_LIMITED', retryable: true }, 429)
  }
  const token = c.req.param('token')
  if (!token) return invalidInvitation(c)
  try {
    return c.json(await getInvitationView(token))
  } catch (error) {
    if (error instanceof InvitationError) return invalidInvitation(c)
    throw error
  }
})

// POST /invitations/:token/accept — define a senha local e abre sessão.
invitationsRouter.post('/:token/accept', async (c) => {
  const token = c.req.param('token')
  if (!token) return invalidInvitation(c)
  const ip = c.get('clientIp') ?? 'unknown'
  const ipThrottle = evaluateInvitationIp(ip)
  if (ipThrottle.blocked) {
    c.header('Retry-After', String(ipThrottle.retryAfterSeconds))
    return c.json({ error: 'Muitas tentativas. Tente novamente mais tarde.', code: 'RATE_LIMITED', retryable: true }, 429)
  }
  const throttle = evaluateInvitationAttempt(ip, token)
  if (throttle.blocked) {
    c.header('Retry-After', String(throttle.retryAfterSeconds))
    return c.json({ error: 'Muitas tentativas. Tente novamente mais tarde.', code: 'RATE_LIMITED', retryable: true }, 429)
  }
  const parsed = await parseJson(c, invitationAcceptSchema)
  if (!parsed.ok) return parsed.response

  try {
    const accepted = await acceptInvitationLocal(token, parsed.data.password ?? '', parsed.data.confirmPassword ?? '')
    const user = await persistence.identity.findUserByCanonicalEmail(accepted.email)
    if (!user || !user.isActive) return invalidInvitation(c)

    const ttlSeconds = sessionTtlSeconds(false)
    // [TENANT] Aceite local que abre sessão também registra o último login humano.
    await persistence.identity.recordUserLogin(
      { tenantId: user.tenantId, actorUserId: user.id, actorKind: 'USER', globalGroup: user.globalGroup },
      user.id,
      new Date().toISOString(),
    )
    const sessionToken = await signJwt({
      sub: user.id, tenantId: user.tenantId, email: user.email, role: 'user', globalGroup: user.globalGroup,
    }, { ttlSeconds, remembered: false })
    setCookie(c, SESSION_COOKIE, sessionToken, sessionCookieOptions(ttlSeconds))
    logger.info('convite aceito', { tenantId: user.tenantId, targetUserId: user.id, email: user.email, method: 'LOCAL' })
    return c.json({
      user: {
        id: user.id, email: user.email, name: user.name, avatarUrl: user.avatarUrl, theme: user.theme,
        lightShellTheme: user.lightShellTheme, language: user.language, autoThemeByTime: user.autoThemeByTime,
        cardOpenMode: user.cardOpenMode, keyboardShortcuts: user.keyboardShortcuts,
        globalGroup: user.globalGroup,
      },
      features: { notifications: await isNotificationsEnabled(user.tenantId) },
    })
  } catch (error) {
    if (!(error instanceof InvitationError)) throw error
    if (error.code === 'ACCOUNT_DISABLED') {
      return c.json({ error: 'Conta desativada', code: 'ACCOUNT_DISABLED', retryable: false }, 403)
    }
    if (error.code === 'INVITATION_OAUTH_REQUIRED') {
      return c.json({ error: 'Este convite é aceito pelo login corporativo', code: 'INVITATION_OAUTH_REQUIRED', retryable: false }, 409)
    }
    if (error.code.startsWith('INVITATION_PASSWORD_INVALID:')) {
      recordInvitationAttempt(ip, token)
      const issues = error.code.slice('INVITATION_PASSWORD_INVALID:'.length).split('; ').filter(Boolean)
      return c.json({ error: 'Senha inválida', code: 'INVITATION_PASSWORD_INVALID', details: { issues }, retryable: false }, 400)
    }
    return invalidInvitation(c)
  }
})
