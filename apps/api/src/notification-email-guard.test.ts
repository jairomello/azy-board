import { afterEach, describe, expect, test } from 'bun:test'
import { EmailProviderError } from './services/notifications/emailProvider'
import { MicrosoftGraphEmailProvider, SmtpEmailProvider } from './services/notifications/providers'

const message = { to: 'dest@test.local', subject: 'Teste', text: 'x', html: '<p>x</p>' }

afterEach(() => { delete process.env.AZYBOARD_FAKE_EMAIL_ONLY })

describe('guard de e-mail real', () => {
  test('bloqueia SMTP real no ambiente de testes', async () => {
    process.env.AZYBOARD_FAKE_EMAIL_ONLY = '1'
    const provider = new SmtpEmailProvider({ host: 'smtp.invalid', port: 587, secure: false, user: null, secret: null, fromAddress: 'no-reply@test.local', fromName: null, replyTo: null })
    await expect(provider.send(message)).rejects.toBeInstanceOf(EmailProviderError)
  })

  test('bloqueia Microsoft Graph real no ambiente de testes', async () => {
    process.env.AZYBOARD_FAKE_EMAIL_ONLY = '1'
    const provider = new MicrosoftGraphEmailProvider({ tenantId: 't', clientId: 'c', clientSecret: 's', sender: 'no-reply@test.local' })
    await expect(provider.send(message)).rejects.toBeInstanceOf(EmailProviderError)
  })
})
