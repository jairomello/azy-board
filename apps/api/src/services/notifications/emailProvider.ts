export interface EmailMessage {
  to: string
  subject: string
  text: string
  html: string
  headers?: Record<string, string>
}

export type EmailErrorKind = 'TRANSIENT' | 'PERMANENT' | 'AUTH'

export class EmailProviderError extends Error {
  readonly kind: EmailErrorKind
  readonly code: string
  constructor(kind: EmailErrorKind, code: string, message = code) {
    super(message)
    this.name = 'EmailProviderError'
    this.kind = kind
    this.code = code
  }
}

export interface EmailProvider {
  send(message: EmailMessage): Promise<void>
}

/** Provedor em memória para testes; nunca abre conexão de rede. */
export class FakeEmailProvider implements EmailProvider {
  sent: EmailMessage[] = []
  failNext: EmailProviderError | null = null

  async send(message: EmailMessage): Promise<void> {
    if (this.failNext) {
      const error = this.failNext
      this.failNext = null
      throw error
    }
    this.sent.push(message)
  }
}
