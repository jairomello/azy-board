import { describe, expect, test } from 'bun:test'
import { SmtpEmailProvider, MicrosoftGraphEmailProvider } from './providers'
import { EmailProviderError } from './emailProvider'

const message = { to: 'user@test.local', subject: 'Assunto', text: 'Texto', html: '<p>Texto</p>' }

describe('provedor SMTP', () => {
  test('envia pelo transporte e mascara a config', async () => {
    const calls: unknown[] = []
    const transport = {
      sendMail: async (input: unknown) => { calls.push(input) },
      verify: async () => {},
    }
    const provider = new SmtpEmailProvider({
      host: 'smtp.test', port: 587, secure: false, user: 'u', secret: 's',
      fromAddress: 'no-reply@test.local', fromName: 'Azy', replyTo: null,
    }, transport as never)
    await provider.send(message)
    expect(calls).toHaveLength(1)
  })

  test('mapeia erro de autenticação', async () => {
    const provider = new SmtpEmailProvider({
      host: 'smtp.test', port: 587, secure: false, user: 'u', secret: 's',
      fromAddress: 'no-reply@test.local', fromName: null, replyTo: null,
    }, { sendMail: async () => { throw Object.assign(new Error('auth'), { code: 'EAUTH' }) } } as never)
    await expect(provider.send(message)).rejects.toMatchObject({ kind: 'AUTH' })
  })
})

describe('provedor Microsoft Graph', () => {
  const original = globalThis.fetch
  function stub(handler: (url: string, init?: RequestInit) => Response) {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => handler(String(input), init)) as typeof fetch
  }

  test('obtém token e envia', async () => {
    let sent = false
    stub((url, init) => {
      if (url.includes('/oauth2/v2.0/token')) return new Response(JSON.stringify({ access_token: 'token', expires_in: 3600 }), { status: 200 })
      if (url.includes('/sendMail')) { sent = true; return new Response(null, { status: 202 }) }
      return new Response(null, { status: 404 })
    })
    const provider = new MicrosoftGraphEmailProvider({ tenantId: 't', clientId: 'c', clientSecret: 's', sender: 'sender@test.local' })
    await provider.send(message)
    expect(sent).toBe(true)
    globalThis.fetch = original
  })

  test('401 vira erro de autenticação', async () => {
    stub(() => new Response(null, { status: 401 }))
    const provider = new MicrosoftGraphEmailProvider({ tenantId: 't', clientId: 'c', clientSecret: 's', sender: 'sender@test.local' })
    await expect(provider.send(message)).rejects.toBeInstanceOf(EmailProviderError)
    await expect(provider.send(message)).rejects.toMatchObject({ kind: 'AUTH' })
    globalThis.fetch = original
  })
})
