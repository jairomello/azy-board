import { randomBytes } from 'node:crypto'
import { Hono, type Context } from 'hono'
import type { HonoEnv } from '../types/hono'
import type { RequestContext } from '@azy-board/api-contracts'
import type { GlobalGroup } from '@azy-board/domain'
import { isLightShellTheme, normalizeKeyboardShortcuts, type Language, type LightShellTheme, type Theme } from '@azy-board/ui-contracts'
import { authMiddleware, requireGlobalGroup } from '../middleware/auth'
import { requireNotificationsEnabled } from '../middleware/notificationsGate'
import { hasGlobalGroup, hashPassword, isGlobalGroup, verifyPassword } from '../services/auth'
import { createInvitationForUser, revokeInvitationForUser, sendInvitationEmailNow } from '../services/notifications/invitations'
import { normalizeEmail } from '../utils/email'
import { changePasswordSchema, createUserSchema, groupSchema, parseJson, preferencesSchema, userStatusSchema } from '../validation'
import { avatarStore } from '../services/avatarStore'
import { AvatarValidationError, MAX_AVATAR_SIZE, normalizeAvatar } from '../services/avatarImage'
import { resolveAuthConfig } from '../services/authConfig'
import { persistence } from '../persistence/runtime'
import type { UserPreferencesPatch } from '../persistence/ports'
import { userPersistenceContext } from '../persistence/context'
import { logger } from '../services/logger'

const THEMES = new Set<Theme>(['light', 'dark'])
const LANGUAGES = new Set<Language>(['pt-BR', 'en', 'es'])
// P2 — cardOpenMode e keyboardShortcuts entram como preferências guardadas no servidor.
const ALLOWED_FIELDS = new Set(['name', 'theme', 'lightShellTheme', 'language', 'autoThemeByTime', 'cardOpenMode', 'keyboardShortcuts'])

export const usersRouter = new Hono<HonoEnv>()
usersRouter.use('*', authMiddleware)

function loadSelfUser(tenantId: string, userId: string) {
  // [TENANT] Alvo sempre derivado da sessão e filtrado por usuário + tenant.
  return persistence.identity.findUser({ tenantId, actorUserId: userId, actorKind: 'SYSTEM' }, userId)
    .then(user => user ? {
      id: user.id, email: user.email, name: user.name, avatarUrl: user.avatarUrl,
      theme: user.theme, lightShellTheme: user.lightShellTheme, language: user.language,
      autoThemeByTime: user.autoThemeByTime, cardOpenMode: user.cardOpenMode, keyboardShortcuts: user.keyboardShortcuts,
      globalGroup: user.globalGroup,
    } : null)
}

usersRouter.get('/', requireGlobalGroup('ADMIN'), async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const page = Math.max(1, Number.parseInt(c.req.query('page') ?? '1', 10) || 1)
  const limit = Math.min(100, Math.max(1, Number.parseInt(c.req.query('limit') ?? '25', 10) || 25))
  const q = (c.req.query('q') ?? '').trim().slice(0, 200)
  const groupParam = c.req.query('globalGroup')
  if (groupParam !== undefined && groupParam !== '' && !isGlobalGroup(groupParam)) {
    return c.json({ error: 'Grupo inválido' }, 400)
  }
  const globalGroup = groupParam && isGlobalGroup(groupParam) ? groupParam : undefined
  const offset = (page - 1) * limit
  // [TENANT] Lista paginada no banco e ordenada por nome (com dobra de acentos).
  const result = await persistence.identity.listUsersPage(userPersistenceContext(ctx), { q, globalGroup, limit, offset })
  const end = offset + result.items.length
  const invitations = c.get('notificationsEnabled') === true
    ? await persistence.userInvitations.latestForUsers(userPersistenceContext(ctx), result.items.map(user => user.id))
    : null
  return c.json({
    data: result.items.map(user => ({
      id: user.id, email: user.email, name: user.name, avatarUrl: user.avatarUrl, globalGroup: user.globalGroup,
      isActive: user.isActive, lastLoginAt: user.lastLoginAt,
      ...(invitations ? { invitation: invitationSummary(invitations.get(user.id) ?? null) } : {}),
    })),
    page, limit, total: result.total, hasMore: end < result.total,
  })
})

function invitationSummary(invitation: { status: string; expiresAt: string; createdAt: string; sentAt: string | null } | null) {
  if (!invitation) return null
  // Expirado é derivado da data: o registro permanece pendente no banco até um
  // novo convite ou limpeza, mas a administração mostra o estado real.
  const status = ['PENDING', 'SENT', 'FAILED'].includes(invitation.status) && invitation.expiresAt <= new Date().toISOString()
    ? 'EXPIRED'
    : invitation.status
  return { status, expiresAt: invitation.expiresAt, createdAt: invitation.createdAt, sentAt: invitation.sentAt }
}

usersRouter.post('/', requireGlobalGroup('ADMIN'), async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const parsed = await parseJson(c, createUserSchema)
  if (!parsed.ok) return parsed.response
  const body = parsed.data
  const group = body.globalGroup ?? 'TEAM_MEMBER'
  const sendInvite = body.sendInvite === true
  if (!body.email?.trim() || !body.name?.trim() || (!sendInvite && !body.password)) {
    return c.json({ error: sendInvite ? 'Nome e e-mail são obrigatórios' : 'Nome, e-mail e senha são obrigatórios' }, 400)
  }
  if (sendInvite && c.get('notificationsEnabled') !== true) {
    return c.json({ error: 'Convites indisponíveis: o módulo de notificações está desabilitado', code: 'NOTIFICATIONS_DISABLED', retryable: false }, 400)
  }
  const email = normalizeEmail(body.email)
  const name = body.name.trim()
  if (!isGlobalGroup(group)) return c.json({ error: 'Grupo inválido' }, 400)
  if (!hasGlobalGroup(ctx.globalGroup, group) || (ctx.globalGroup === 'ADMIN' && group === 'ROOT')) return c.json({ error: 'Grupo não permitido' }, 403)
  const existing = await persistence.identity.findUserByCanonicalEmail(email)
  if (existing) {
    // Identidade global: o e-mail pertence a um único usuário, em qualquer tenant.
    return c.json({ error: existing.tenantId === ctx.tenantId ? 'E-mail já cadastrado neste tenant' : 'E-mail já cadastrado em outro tenant' }, 409)
  }
  const context = userPersistenceContext(ctx)
  // Convite: o usuário nasce com hash inutilizável (ninguém sabe a senha) e só
  // passa a ter credencial válida ao aceitar o convite. Sem convite, fluxo antigo.
  const passwordHash = sendInvite
    ? await hashPassword(randomBytes(32).toString('base64url'))
    : await hashPassword(body.password!)
  const created = await persistence.identity.createUser(context, {
    email, name, passwordHash, globalGroup: group,
  })
  const { passwordHash: _passwordHash, ...publicCreated } = created
  const publicUser = { id: publicCreated.id, email: publicCreated.email, name: publicCreated.name, avatarUrl: publicCreated.avatarUrl, globalGroup: publicCreated.globalGroup }
  if (!sendInvite) return c.json(publicUser, 201)

  const { invitation } = await createInvitationForUser(context, created, ctx.userId)
  await sendInvitationEmailNow(context, invitation, created)
  const latest = await persistence.userInvitations.findPendingForUser(context, created.id)
  logger.info('convite de usuário criado', { actorUserId: ctx.userId, targetUserId: created.id, email })
  return c.json({ ...publicUser, invitation: invitationSummary(latest ?? invitation) }, 201)
})

// POST /users/:userId/invitation/resend — invalida o token anterior e reenvia.
usersRouter.post('/:userId/invitation/resend', requireGlobalGroup('ADMIN'), requireNotificationsEnabled, async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const userId = c.req.param('userId')
  if (!userId) return c.json({ error: 'Usuário não especificado' }, 400)
  const context = userPersistenceContext(ctx)
  const target = await persistence.identity.findUser(context, userId)
  if (!target) return c.json({ error: 'Usuário não encontrado' }, 404)
  const latest = (await persistence.userInvitations.latestForUsers(context, [userId])).get(userId)
  // Usuário já ativo (convite aceito ou sem convite pendente) não recebe novo convite.
  if (latest?.status === 'ACCEPTED') {
    return c.json({ error: 'Usuário já está ativo', code: 'USER_ALREADY_ACTIVE', retryable: false }, 409)
  }
  if (!latest) {
    return c.json({ error: 'Usuário não possui convite para reenviar', code: 'INVITATION_NOT_FOUND', retryable: false }, 409)
  }
  const { invitation } = await createInvitationForUser(context, target, ctx.userId)
  await sendInvitationEmailNow(context, invitation, target)
  const refreshed = await persistence.userInvitations.findPendingForUser(context, userId)
  logger.info('convite de usuário reenviado', { actorUserId: ctx.userId, targetUserId: userId, email: target.email })
  return c.json({ ok: true, invitation: invitationSummary(refreshed ?? invitation) })
})

// DELETE /users/:userId/invitation — revoga o convite pendente.
usersRouter.delete('/:userId/invitation', requireGlobalGroup('ADMIN'), requireNotificationsEnabled, async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const userId = c.req.param('userId')
  if (!userId) return c.json({ error: 'Usuário não especificado' }, 400)
  const target = await persistence.identity.findUser(userPersistenceContext(ctx), userId)
  if (!target) return c.json({ error: 'Usuário não encontrado' }, 404)
  const revoked = await revokeInvitationForUser(userPersistenceContext(ctx), userId)
  if (!revoked) return c.json({ error: 'Convite pendente não encontrado', code: 'NOT_FOUND', retryable: false }, 404)
  logger.info('convite de usuário revogado', { actorUserId: ctx.userId, targetUserId: userId, email: target.email })
  return c.json({ ok: true })
})

usersRouter.patch('/:userId/group', requireGlobalGroup('ADMIN'), async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const userId = c.req.param('userId')
  if (!userId) return c.json({ error: 'Usuário não especificado' }, 400)
  const parsed = await parseJson(c, groupSchema)
  if (!parsed.ok) return parsed.response
  const body = parsed.data
  if (!isGlobalGroup(body.globalGroup)) return c.json({ error: 'Grupo inválido' }, 400)
  if (userId === ctx.userId) return c.json({ error: 'Não é permitido alterar o próprio grupo' }, 403)
  if (!hasGlobalGroup(ctx.globalGroup, body.globalGroup) || (ctx.globalGroup === 'ADMIN' && body.globalGroup === 'ROOT')) return c.json({ error: 'Grupo não permitido' }, 403)
  const target = await persistence.identity.findUser(userPersistenceContext(ctx), userId)
  if (!target) return c.json({ error: 'Usuário não encontrado' }, 404)
  await persistence.identity.updateUserGroup(userPersistenceContext(ctx), userId, body.globalGroup)
  return c.json({ ok: true, globalGroup: body.globalGroup })
})

// PATCH /users/:userId/status — Admin/Root ativam ou desativam uma conta do tenant.
usersRouter.patch('/:userId/status', requireGlobalGroup('ADMIN'), async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const userId = c.req.param('userId')
  if (!userId) return c.json({ error: 'Usuário não especificado' }, 400)
  const parsed = await parseJson(c, userStatusSchema)
  if (!parsed.ok) return parsed.response
  const body = parsed.data
  if (userId === ctx.userId) return c.json({ error: 'Não é permitido alterar o próprio status' }, 403)
  const context = userPersistenceContext(ctx)
  // [TENANT] Alvo restrito ao tenant da sessão (anti-IDOR).
  const target = await persistence.identity.findUser(context, userId)
  if (!target) return c.json({ error: 'Usuário não encontrado' }, 404)
  if (target.globalGroup === 'ROOT' && ctx.globalGroup !== 'ROOT') {
    return c.json({ error: 'Grupo não permitido' }, 403)
  }
  await persistence.identity.updateUserStatus(context, userId, body.active, new Date().toISOString())
  logger.info('status de usuário alterado', { actorUserId: ctx.userId, targetUserId: userId, active: body.active })
  return c.json({ ok: true, userId, active: body.active })
})

/**
 * Senha temporária gerada no servidor: prefixo fixo + segredo uniforme em
 * base64url (≥ 8 caracteres e longe da lista de senhas comuns da política).
 */
export function generateTemporaryPassword(): string {
  return `Azy!${randomBytes(12).toString('base64url')}`
}

// POST /users/:userId/reset-password — ROOT redefine a senha de quem esqueceu.
// A senha atual nunca é exigida (é justamente o que se perdeu); o servidor gera
// uma senha temporária, devolve-a uma única vez na resposta e não a registra em log.
usersRouter.post('/:userId/reset-password', requireGlobalGroup('ROOT'), async (c) => {
  if (resolveAuthConfig().provider !== 'LOCAL') {
    return c.json({
      error: 'Redefinição de senha indisponível — a autenticação é gerenciada pelo provedor integrado.',
      code: 'PASSWORD_CHANGE_DISABLED',
      retryable: false,
    }, 403)
  }

  const ctx = c.get('ctx') as RequestContext
  const userId = c.req.param('userId')
  if (!userId) return c.json({ error: 'Usuário não especificado' }, 400)

  // [TENANT] Alvo restrito ao tenant da sessão (anti-IDOR).
  const target = await persistence.identity.findUser(userPersistenceContext(ctx), userId)
  if (!target) return c.json({ error: 'Usuário não encontrado' }, 404)

  const temporaryPassword = generateTemporaryPassword()
  const updated = await persistence.identity.updateUserPassword(
    userPersistenceContext(ctx),
    userId,
    await hashPassword(temporaryPassword),
  )
  if (!updated) return c.json({ error: 'Usuário não encontrado' }, 404)

  logger.info('senha redefinida por ROOT', { targetUserId: userId, actorUserId: ctx.userId })
  return c.json({ ok: true, userId, temporaryPassword })
})

usersRouter.patch('/me', async (c) => {
  const parsed = await parseJson(c, preferencesSchema)
  if (!parsed.ok) return parsed.response
  const body = parsed.data

  const keys = Object.keys(body)
  if (keys.length === 0 || keys.some((key) => !ALLOWED_FIELDS.has(key))) {
    return c.json({ error: 'Informe ao menos um campo válido' }, 400)
  }
  if (body.theme !== undefined && !THEMES.has(body.theme as Theme)) {
    return c.json({ error: 'Tema inválido' }, 400)
  }
  if (body.lightShellTheme !== undefined && !isLightShellTheme(body.lightShellTheme)) {
    return c.json({ error: 'Tema estrutural inválido' }, 400)
  }
  if (body.language !== undefined && !LANGUAGES.has(body.language as Language)) {
    return c.json({ error: 'Idioma inválido' }, 400)
  }

  const ctx = c.get('ctx') as RequestContext

  // [TENANT] Nome de exibição: alvo derivado exclusivamente da sessão (anti-IDOR),
  // e o e-mail (login) permanece imutável e fora do schema.
  if (body.name !== undefined) {
    const named = await persistence.identity.updateUserName(userPersistenceContext(ctx), ctx.userId, body.name)
    if (!named) return c.json({ error: 'Usuário não encontrado' }, 404)
  }

  const updates: UserPreferencesPatch = {}
  if (body.theme !== undefined) updates.theme = body.theme as Theme
  if (body.lightShellTheme !== undefined) updates.lightShellTheme = body.lightShellTheme as LightShellTheme
  if (body.language !== undefined) updates.language = body.language as Language
  if (body.autoThemeByTime !== undefined) updates.autoThemeByTime = body.autoThemeByTime
  if (body.cardOpenMode !== undefined) updates.cardOpenMode = body.cardOpenMode
  // Guarda só o que difere do padrão: quem não personalizou recebe padrões futuros.
  if (body.keyboardShortcuts !== undefined) updates.keyboardShortcuts = normalizeKeyboardShortcuts(body.keyboardShortcuts)

  // [TENANT] O alvo é derivado exclusivamente da sessão e filtrado por usuário + tenant.
  const user = Object.keys(updates).length > 0
    ? await persistence.identity.updateUserPreferences(userPersistenceContext(ctx), ctx.userId, updates)
    : await persistence.identity.findUser(userPersistenceContext(ctx), ctx.userId)

  if (!user) return c.json({ error: 'Usuário não encontrado' }, 404)
  return c.json({ user: {
    id: user.id, email: user.email, name: user.name, avatarUrl: user.avatarUrl,
    theme: user.theme, lightShellTheme: user.lightShellTheme, language: user.language, autoThemeByTime: user.autoThemeByTime,
    cardOpenMode: user.cardOpenMode, keyboardShortcuts: user.keyboardShortcuts,
  } })
})

// PATCH /users/me/password — troca de senha pelo próprio usuário (login local).
usersRouter.patch('/me/password', async (c) => {
  // Com provedor integrado (Microsoft/Google) não há senha local a alterar.
  if (resolveAuthConfig().provider !== 'LOCAL') {
    return c.json({ error: 'Troca de senha indisponível — a autenticação é gerenciada pelo provedor integrado.', code: 'PASSWORD_CHANGE_DISABLED', retryable: false }, 403)
  }

  const parsed = await parseJson(c, changePasswordSchema)
  if (!parsed.ok) return parsed.response
  const body = parsed.data
  const ctx = c.get('ctx') as RequestContext

  // [TENANT] Alvo derivado exclusivamente da sessão (anti-IDOR) e filtrado por
  // usuário + tenant — nenhum identificador de usuário vem do cliente.
  const user = await persistence.identity.findUser(userPersistenceContext(ctx), ctx.userId)
  if (!user) return c.json({ error: 'Usuário não encontrado' }, 404)

  // [SECURITY] A senha atual é reverificada no servidor antes de qualquer gravação.
  const valid = await verifyPassword(body.currentPassword, user.passwordHash)
  if (!valid) return c.json({ error: 'Senha atual incorreta' }, 401)

  if (body.newPassword === body.currentPassword) {
    return c.json({ error: 'A nova senha precisa ser diferente da atual' }, 400)
  }

  const updated = await persistence.identity.updateUserPassword(
    userPersistenceContext(ctx),
    ctx.userId,
    await hashPassword(body.newPassword),
  )
  if (!updated) return c.json({ error: 'Usuário não encontrado' }, 404)

  // Nunca ecoa a senha nem o hash; apenas confirma a operação.
  return c.json({ ok: true })
})

// Usuário público devolvido pela Administração de usuários (mesmo shape da listagem).
interface ManagedUserSummary {
  id: string
  email: string
  name: string
  avatarUrl: string | null
  globalGroup: GlobalGroup
}

type AvatarErrorStatus = 400 | 404 | 413 | 415

type AvatarFailure = { ok: false; status: AvatarErrorStatus; body: { error: string; code: string; retryable: false } }
type AvatarSuccess = { ok: true; user: ManagedUserSummary }

function avatarFailure(status: AvatarErrorStatus, error: string, code: string): AvatarFailure {
  return { ok: false, status, body: { error, code, retryable: false } }
}

// Lê o multipart da foto de perfil, recusando envio inválido antes de tocar no banco.
async function readAvatarUpload(c: Context<HonoEnv>): Promise<{ ok: true; file: File } | AvatarFailure> {
  let form: FormData
  try {
    form = await c.req.formData()
  } catch {
    return avatarFailure(400, 'Envio inválido: esperado multipart/form-data', 'INVALID_REQUEST')
  }
  const file = form.get('file')
  if (!file || typeof file === 'string') {
    return avatarFailure(400, 'Arquivo de imagem não informado', 'INVALID_REQUEST')
  }
  return { ok: true, file }
}

// Grava a foto do usuário alvo (próprio ou indicado pelo Admin), sempre no tenant ativo.
// Fluxo: valida tamanho → busca o alvo no tenant → normaliza 256x256 sem metadados →
// grava no AvatarStore dedicado → atualiza users.avatar_url versionado.
async function saveAvatarForTarget(ctx: RequestContext, targetUserId: string, file: File): Promise<AvatarSuccess | AvatarFailure> {
  if (file.size > MAX_AVATAR_SIZE) {
    return avatarFailure(413, 'Imagem acima do tamanho máximo permitido', 'PAYLOAD_TOO_LARGE')
  }
  // [TENANT] Alvo explícito sempre filtrado pelo tenant ativo (anti-IDOR).
  const target = await persistence.identity.findUser(userPersistenceContext(ctx), targetUserId)
  if (!target) return avatarFailure(404, 'Usuário não encontrado', 'NOT_FOUND')

  try {
    const normalized = await normalizeAvatar(Buffer.from(await file.arrayBuffer()))
    const { url } = await avatarStore.save({
      // [TENANT] Gravação restrita ao tenant ativo e ao usuário alvo.
      tenantId: ctx.tenantId,
      userId: targetUserId,
      mimeType: normalized.mimeType,
      width: normalized.width,
      height: normalized.height,
      contentHash: normalized.contentHash,
      data: normalized.data,
    })
    // [TENANT] Atualiza o ponteiro público apenas no usuário alvo do tenant.
    await persistence.identity.updateAvatarUrl(userPersistenceContext(ctx), targetUserId, url)
  } catch (error) {
    if (error instanceof AvatarValidationError) {
      const status = error.code === 'IMAGE_TOO_LARGE' ? 413 : 415
      return avatarFailure(status, error.message, error.code)
    }
    throw error
  }

  const updated = await persistence.identity.findUser(userPersistenceContext(ctx), targetUserId)
  if (!updated) return avatarFailure(404, 'Usuário não encontrado', 'NOT_FOUND')
  return {
    ok: true,
    user: { id: updated.id, email: updated.email, name: updated.name, avatarUrl: updated.avatarUrl, globalGroup: updated.globalGroup },
  }
}

// Remove a foto do usuário alvo, sempre no tenant ativo, e devolve o resumo atualizado.
async function removeAvatarForTarget(ctx: RequestContext, targetUserId: string): Promise<AvatarSuccess | AvatarFailure> {
  // [TENANT] Alvo explícito sempre filtrado pelo tenant ativo (anti-IDOR).
  const target = await persistence.identity.findUser(userPersistenceContext(ctx), targetUserId)
  if (!target) return avatarFailure(404, 'Usuário não encontrado', 'NOT_FOUND')

  // [TENANT] Remoção restrita ao tenant ativo e ao usuário alvo.
  await avatarStore.remove(ctx.tenantId, targetUserId)
  await persistence.identity.updateAvatarUrl(userPersistenceContext(ctx), targetUserId, null)

  const updated = await persistence.identity.findUser(userPersistenceContext(ctx), targetUserId)
  if (!updated) return avatarFailure(404, 'Usuário não encontrado', 'NOT_FOUND')
  return {
    ok: true,
    user: { id: updated.id, email: updated.email, name: updated.name, avatarUrl: updated.avatarUrl, globalGroup: updated.globalGroup },
  }
}

// PUT /users/me/avatar — upload multipart da foto de perfil (autoatendimento)
usersRouter.put('/me/avatar', async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const upload = await readAvatarUpload(c)
  if (!upload.ok) return c.json(upload.body, upload.status)

  const saved = await saveAvatarForTarget(ctx, ctx.userId, upload.file)
  if (!saved.ok) return c.json(saved.body, saved.status)

  const user = await loadSelfUser(ctx.tenantId, ctx.userId)
  if (!user) return c.json({ error: 'Usuário não encontrado' }, 404)
  return c.json({ user })
})

// PUT /users/:userId/avatar — Admin/Root incluem ou substituem a foto de outro usuário.
// Registrada depois de /me/avatar para preservar a rota literal de autoatendimento.
usersRouter.put('/:userId/avatar', requireGlobalGroup('ADMIN'), async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const targetUserId = c.req.param('userId')
  if (!targetUserId) return c.json({ error: 'Usuário não especificado' }, 400)

  const upload = await readAvatarUpload(c)
  if (!upload.ok) return c.json(upload.body, upload.status)

  const saved = await saveAvatarForTarget(ctx, targetUserId, upload.file)
  if (!saved.ok) return c.json(saved.body, saved.status)

  logger.info('foto de perfil alterada por administrador', { actorUserId: ctx.userId, targetUserId, operation: 'UPDATE' })
  return c.json({ user: saved.user })
})

// DELETE /users/me/avatar — remove a foto e volta ao avatar por iniciais (autoatendimento)
usersRouter.delete('/me/avatar', async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const removed = await removeAvatarForTarget(ctx, ctx.userId)
  if (!removed.ok) return c.json(removed.body, removed.status)

  const user = await loadSelfUser(ctx.tenantId, ctx.userId)
  if (!user) return c.json({ error: 'Usuário não encontrado' }, 404)
  return c.json({ user })
})

// DELETE /users/:userId/avatar — Admin/Root removem a foto de outro usuário.
usersRouter.delete('/:userId/avatar', requireGlobalGroup('ADMIN'), async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const targetUserId = c.req.param('userId')
  if (!targetUserId) return c.json({ error: 'Usuário não especificado' }, 400)

  const removed = await removeAvatarForTarget(ctx, targetUserId)
  if (!removed.ok) return c.json(removed.body, removed.status)

  logger.info('foto de perfil removida por administrador', { actorUserId: ctx.userId, targetUserId, operation: 'DELETE' })
  return c.json({ user: removed.user })
})

// GET /users/:userId/avatar — serving autenticado, cacheável e sem rota estática
usersRouter.get('/:userId/avatar', async (c) => {
  const ctx = c.get('ctx') as RequestContext
  const userId = c.req.param('userId')
  if (!userId) return c.json({ error: 'Usuário não especificado' }, 400)

  // [TENANT] Só membros do mesmo tenant enxergam o usuário alvo (Anti-IDOR).
  const target = await persistence.identity.findUser(userPersistenceContext(ctx), userId)
  if (!target) return c.json({ error: 'Foto de perfil não encontrada' }, 404)

  const avatar = await avatarStore.get(ctx.tenantId, userId)
  if (!avatar) return c.json({ error: 'Foto de perfil não encontrada' }, 404)

  const etag = `"${avatar.contentHash}"`
  const baseHeaders: Record<string, string> = {
    'Content-Type': avatar.mimeType,
    'Content-Disposition': 'inline; filename="avatar"',
    'X-Content-Type-Options': 'nosniff',
    'ETag': etag,
    'Cache-Control': 'private, max-age=86400, immutable',
  }

  if (c.req.header('if-none-match') === etag) {
    return new Response(null, { status: 304, headers: baseHeaders })
  }

  return new Response(new Uint8Array(avatar.data), {
    status: 200,
    headers: { ...baseHeaders, 'Content-Length': String(avatar.sizeBytes) },
  })
})
