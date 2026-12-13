import type { PersistenceContext, TenantEmailSettingsRecord } from '../../persistence/models'
import { persistence } from '../../persistence/runtime'
import { decryptSecret, encryptSecret } from '../secretBox'
import { EmailProviderError, type EmailProvider } from './emailProvider'
import { MicrosoftGraphEmailProvider, SmtpEmailProvider } from './providers'

export interface EmailSettingsInput {
  provider: 'SMTP' | 'MICROSOFT_GRAPH'
  fromAddress: string
  fromName?: string | null
  replyTo?: string | null
  smtpHost?: string | null
  smtpPort?: number | null
  smtpSecure?: boolean
  smtpUser?: string | null
  graphTenantId?: string | null
  graphClientId?: string | null
  graphSender?: string | null
  secret?: string | null
}

export class EmailConfigError extends Error {
  readonly code: string
  constructor(code: string, message = code) {
    super(message)
    this.name = 'EmailConfigError'
    this.code = code
  }
}

export interface EmailSettingsView {
  provider: 'SMTP' | 'MICROSOFT_GRAPH' | null
  enabled: boolean
  fromAddress: string | null
  fromName: string | null
  replyTo: string | null
  smtpHost: string | null
  smtpPort: number | null
  smtpSecure: boolean
  smtpUser: string | null
  graphTenantId: string | null
  graphClientId: string | null
  graphSender: string | null
  hasSecret: boolean
  validationStatus: 'UNVALIDATED' | 'VALID' | 'INVALID'
  validatedAt: string | null
  lastTestedAt: string | null
  pausedAt: string | null
  pauseReason: string | null
}

function toView(row: TenantEmailSettingsRecord | null): EmailSettingsView {
  return {
    provider: row?.provider ?? null,
    enabled: row?.enabled ?? false,
    fromAddress: row?.fromAddress ?? null,
    fromName: row?.fromName ?? null,
    replyTo: row?.replyTo ?? null,
    smtpHost: row?.smtpHost ?? null,
    smtpPort: row?.smtpPort ?? null,
    smtpSecure: row?.smtpSecure ?? true,
    smtpUser: row?.smtpUser ?? null,
    graphTenantId: row?.graphTenantId ?? null,
    graphClientId: row?.graphClientId ?? null,
    graphSender: row?.graphSender ?? null,
    hasSecret: Boolean(row?.secretCiphertext),
    validationStatus: row?.validationStatus ?? 'UNVALIDATED',
    validatedAt: row?.validatedAt ?? null,
    lastTestedAt: row?.lastTestedAt ?? null,
    pausedAt: row?.pausedAt ?? null,
    pauseReason: row?.pauseReason ?? null,
  }
}

function validateInput(input: EmailSettingsInput): void {
  if (!input.fromAddress?.includes('@')) throw new EmailConfigError('EMAIL_FROM_INVALID')
  if (input.provider === 'SMTP') {
    if (!input.smtpHost) throw new EmailConfigError('SMTP_HOST_REQUIRED')
    if (!input.smtpPort || input.smtpPort < 1 || input.smtpPort > 65535) throw new EmailConfigError('SMTP_PORT_INVALID')
  }
  if (input.provider === 'MICROSOFT_GRAPH') {
    if (!input.graphTenantId) throw new EmailConfigError('GRAPH_TENANT_REQUIRED')
    if (!input.graphClientId) throw new EmailConfigError('GRAPH_CLIENT_REQUIRED')
    if (!input.graphSender) throw new EmailConfigError('GRAPH_SENDER_REQUIRED')
  }
}

export async function buildEmailProvider(row: TenantEmailSettingsRecord): Promise<EmailProvider> {
  if (!row.secretCiphertext || row.secretVersion == null) throw new EmailConfigError('EMAIL_SECRET_MISSING')
  const secret = await decryptSecret(row.secretCiphertext, row.secretVersion)
  if (row.provider === 'SMTP') {
    if (!row.smtpHost || !row.smtpPort || !row.fromAddress) throw new EmailConfigError('SMTP_CONFIG_INCOMPLETE')
    return new SmtpEmailProvider({
      host: row.smtpHost, port: row.smtpPort, secure: row.smtpSecure,
      user: row.smtpUser, secret, fromAddress: row.fromAddress, fromName: row.fromName, replyTo: row.replyTo,
    })
  }
  if (row.provider === 'MICROSOFT_GRAPH') {
    if (!row.graphTenantId || !row.graphClientId || !row.graphSender) throw new EmailConfigError('GRAPH_CONFIG_INCOMPLETE')
    return new MicrosoftGraphEmailProvider({
      tenantId: row.graphTenantId, clientId: row.graphClientId, clientSecret: secret, sender: row.graphSender,
    })
  }
  throw new EmailConfigError('EMAIL_PROVIDER_NOT_CONFIGURED')
}

/**
 * Provedor ativo do tenant para jobs em background. Devolve `null` quando o
 * módulo está desligado, o e-mail não foi ativado ou a configuração está
 * incompleta — o job apenas ignora o tenant, sem derrubar a rodada.
 */
export async function getActiveEmailProvider(tenantId: string): Promise<EmailProvider | null> {
  const row = await persistence.notifications.getEmailSettings({ tenantId, actorUserId: null, actorKind: 'SYSTEM' })
  if (!row?.enabled) return null
  try {
    return await buildEmailProvider(row)
  } catch {
    return null
  }
}

export async function getEmailConfig(context: PersistenceContext): Promise<EmailSettingsView> {
  return toView(await persistence.notifications.getEmailSettings(context))
}

export async function saveEmailConfig(context: PersistenceContext, input: EmailSettingsInput): Promise<EmailSettingsView> {
  validateInput(input)
  const current = await persistence.notifications.getEmailSettings(context)
  const encrypted = input.secret ? await encryptSecret(input.secret) : null
  const row = await persistence.notifications.saveEmailSettings(context, {
    provider: input.provider,
    enabled: false,
    fromAddress: input.fromAddress,
    fromName: input.fromName ?? null,
    replyTo: input.replyTo ?? null,
    smtpHost: input.provider === 'SMTP' ? input.smtpHost ?? null : null,
    smtpPort: input.provider === 'SMTP' ? input.smtpPort ?? null : null,
    smtpSecure: input.smtpSecure ?? true,
    smtpUser: input.provider === 'SMTP' ? input.smtpUser ?? null : null,
    graphTenantId: input.provider === 'MICROSOFT_GRAPH' ? input.graphTenantId ?? null : null,
    graphClientId: input.provider === 'MICROSOFT_GRAPH' ? input.graphClientId ?? null : null,
    graphSender: input.provider === 'MICROSOFT_GRAPH' ? input.graphSender ?? null : null,
    secretCiphertext: encrypted?.ciphertext ?? current?.secretCiphertext ?? null,
    secretVersion: encrypted?.version ?? current?.secretVersion ?? null,
    validationStatus: 'UNVALIDATED',
    validatedAt: null,
    lastTestedAt: null,
    pausedAt: null,
    pauseReason: null,
  })
  return toView(row)
}

export async function testEmailConfig(context: PersistenceContext): Promise<EmailSettingsView> {
  const row = await persistence.notifications.getEmailSettings(context)
  if (!row) throw new EmailConfigError('EMAIL_NOT_CONFIGURED')
  const now = new Date().toISOString()
  try {
    const provider = await buildEmailProvider(row)
    const testable = provider as EmailProvider & { testConnection?: () => Promise<void> }
    if (!testable.testConnection) throw new EmailConfigError('EMAIL_PROVIDER_NOT_TESTABLE')
    await testable.testConnection()
    const updated = await persistence.notifications.saveEmailSettings(context, {
      validationStatus: 'VALID', validatedAt: now, lastTestedAt: now, pausedAt: null, pauseReason: null,
    })
    return toView(updated)
  } catch (error) {
    await persistence.notifications.saveEmailSettings(context, { validationStatus: 'INVALID', lastTestedAt: now })
    if (error instanceof EmailProviderError) throw new EmailConfigError(`EMAIL_TEST_${error.kind}`, error.code)
    if (error instanceof EmailConfigError) throw error
    throw new EmailConfigError('EMAIL_TEST_FAILED')
  }
}

export async function activateEmailConfig(context: PersistenceContext): Promise<EmailSettingsView> {
  const row = await persistence.notifications.getEmailSettings(context)
  if (!row) throw new EmailConfigError('EMAIL_NOT_CONFIGURED')
  if (row.validationStatus !== 'VALID') throw new EmailConfigError('EMAIL_NOT_VALIDATED')
  const updated = await persistence.notifications.saveEmailSettings(context, { enabled: true, pausedAt: null, pauseReason: null })
  return toView(updated)
}

export async function sendTestEmail(context: PersistenceContext, to: string): Promise<void> {
  const row = await persistence.notifications.getEmailSettings(context)
  if (!row) throw new EmailConfigError('EMAIL_NOT_CONFIGURED')
  const provider = await buildEmailProvider(row)
  await provider.send({
    to,
    subject: 'Teste de e-mail do Azy Board',
    text: 'Se você recebeu este e-mail, a configuração do provedor está funcionando.',
    html: '<p>Se você recebeu este e-mail, a configuração do provedor está funcionando.</p>',
  })
  await persistence.notifications.saveEmailSettings(context, { lastTestedAt: new Date().toISOString() })
}
