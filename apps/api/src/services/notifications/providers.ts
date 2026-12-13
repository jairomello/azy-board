import nodemailer from 'nodemailer'
import { EmailProviderError, type EmailMessage, type EmailProvider } from './emailProvider'

export interface SmtpConfig {
  host: string
  port: number
  secure: boolean
  user: string | null
  secret: string | null
  fromAddress: string
  fromName: string | null
  replyTo: string | null
}

function assertRealEmailAllowed(): void {
  // [TESTES] Guard explícito: com a variável ligada, nenhum teste toca rede real.
  if (process.env.AZYBOARD_FAKE_EMAIL_ONLY === '1') {
    throw new EmailProviderError('PERMANENT', 'REAL_EMAIL_BLOCKED', 'Envio real bloqueado no ambiente de testes')
  }
}

export class SmtpEmailProvider implements EmailProvider {
  private readonly transport: ReturnType<typeof nodemailer.createTransport>

  constructor(private readonly config: SmtpConfig, transport?: ReturnType<typeof nodemailer.createTransport>) {
    this.transport = transport ?? nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: config.user && config.secret ? { user: config.user, pass: config.secret } : undefined,
    })
  }

  async send(message: EmailMessage): Promise<void> {
    assertRealEmailAllowed()
    try {
      await this.transport.sendMail({
        from: this.config.fromName ? `"${this.config.fromName}" <${this.config.fromAddress}>` : this.config.fromAddress,
        replyTo: this.config.replyTo ?? undefined,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
        headers: message.headers,
      })
    } catch (error) {
      const code = String((error as { code?: string }).code ?? 'SMTP_ERROR')
      if (code === 'EAUTH' || code === '535') throw new EmailProviderError('AUTH', code)
      if (code === 'EENVELOPE' || code === '550' || code === '551' || code === '553') throw new EmailProviderError('PERMANENT', code)
      throw new EmailProviderError('TRANSIENT', code)
    }
  }

  async testConnection(): Promise<void> {
    try {
      await this.transport.verify()
    } catch (error) {
      const code = String((error as { code?: string }).code ?? 'SMTP_VERIFY_FAILED')
      if (code === 'EAUTH' || code === '535') throw new EmailProviderError('AUTH', code)
      throw new EmailProviderError('TRANSIENT', code)
    }
  }
}

export interface GraphConfig {
  tenantId: string
  clientId: string
  clientSecret: string
  sender: string
}

interface TokenCache {
  token: string
  expiresAt: number
}

export class MicrosoftGraphEmailProvider implements EmailProvider {
  private token: TokenCache | null = null

  constructor(private readonly config: GraphConfig) {}

  private async getToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now() + 30_000) return this.token.token
    const body = new URLSearchParams({
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
      scope: 'https://graph.microsoft.com/.default',
      grant_type: 'client_credentials',
    })
    const response = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(this.config.tenantId)}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    })
    if (response.status === 401 || response.status === 403) throw new EmailProviderError('AUTH', 'GRAPH_AUTH_FAILED')
    if (!response.ok) throw new EmailProviderError('TRANSIENT', `GRAPH_TOKEN_${response.status}`)
    const data = await response.json() as { access_token?: string; expires_in?: number }
    if (!data.access_token) throw new EmailProviderError('AUTH', 'GRAPH_TOKEN_MISSING')
    this.token = { token: data.access_token, expiresAt: Date.now() + Number(data.expires_in ?? 3600) * 1000 }
    return data.access_token
  }

  async send(message: EmailMessage): Promise<void> {
    assertRealEmailAllowed()
    const token = await this.getToken()
    const response = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(this.config.sender)}/sendMail`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: {
          subject: message.subject,
          body: { contentType: 'HTML', content: message.html },
          internetMessageHeaders: message.headers ? Object.entries(message.headers).map(([name, value]) => ({ name, value })) : undefined,
          toRecipients: [{ emailAddress: { address: message.to } }],
        },
        saveToSentItems: false,
      }),
    })
    if (response.status === 401 || response.status === 403) throw new EmailProviderError('AUTH', 'GRAPH_AUTH_FAILED')
    if (response.status === 400 || response.status === 404 || response.status === 422) throw new EmailProviderError('PERMANENT', `GRAPH_${response.status}`)
    if (!response.ok) throw new EmailProviderError('TRANSIENT', `GRAPH_${response.status}`)
  }

  async testConnection(): Promise<void> {
    await this.getToken()
  }
}
