import { describe, expect, test } from 'bun:test'
import type { NotificationDeliveryWithContent } from '../../persistence/models'
import { renderNotificationEmail } from './templates'

function delivery(overrides: Partial<NotificationDeliveryWithContent> = {}): NotificationDeliveryWithContent {
  return {
    id: 'd1', tenantId: 't1', notificationId: 'n1', userId: 'u1', channel: 'EMAIL', status: 'PENDING',
    attempts: 0, nextAttemptAt: new Date().toISOString(), leaseOwner: null, leaseExpiresAt: null,
    lastErrorCode: null, lastErrorAt: null, sentAt: null, createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(), title: 'Título', body: 'Corpo', linkUrl: '/projects/p/board?item=i',
    email: 'user@test.local', language: 'pt-BR', projectId: 'p',
    ...overrides,
  }
}

describe('templates de e-mail', () => {
  test('renderiza pt-BR, en e es', () => {
    expect(renderNotificationEmail(delivery()).html).toContain('Gerenciar preferências')
    expect(renderNotificationEmail(delivery({ language: 'en' })).html).toContain('Manage preferences')
    expect(renderNotificationEmail(delivery({ language: 'es' })).html).toContain('Gestiona las preferencias')
  })

  test('escapa HTML do conteúdo', () => {
    const email = renderNotificationEmail(delivery({ title: '<script>x</script>', body: '<b>Corpo</b>' }))
    expect(email.html).not.toContain('<script>')
    expect(email.html).toContain('&lt;b&gt;Corpo&lt;/b&gt;')
  })

  test('limita o corpo e inclui List-Unsubscribe', () => {
    const email = renderNotificationEmail(delivery({ body: 'a'.repeat(5_000) }))
    expect(email.text.length).toBeLessThan(2_200)
    expect(email.headers?.['List-Unsubscribe']).toContain('/account')
  })
})
