import { describe, expect, test } from 'bun:test'
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  NOTIFICATION_CATALOG_VERSION,
  NOTIFICATION_CATALOG,
  NOTIFICATION_EVENT_KEYS,
  NOTIFICATION_GROUPS,
  getNotificationCatalogItem,
  isNotificationEmailTiming,
  isNotificationEventKey,
  notificationCatalogByGroup,
  resolveNotificationPreference,
  resolveNotificationPreferences,
  extractMentionEmails,
  isProjectEligibleForNotifications,
} from './notifications'

describe('catálogo de notificações', () => {
  test('chaves são únicas e estáveis', () => {
    expect(new Set(NOTIFICATION_EVENT_KEYS).size).toBe(NOTIFICATION_EVENT_KEYS.length)
    expect(NOTIFICATION_EVENT_KEYS).toContain('card.followed.activity')
    expect(NOTIFICATION_EVENT_KEYS).toContain('mention.created')
    expect(NOTIFICATION_EVENT_KEYS).toContain('project.member_removed')
  })

  test('todo item declara grupo, rótulo e descrição válidos', () => {
    const groupIds = new Set(NOTIFICATION_GROUPS.map(group => group.id))
    for (const item of NOTIFICATION_CATALOG) {
      expect(groupIds.has(item.group)).toBe(true)
      expect(item.label.trim().length).toBeGreaterThan(0)
      expect(item.description.trim().length).toBeGreaterThan(0)
      expect(['IMMEDIATE', 'DIGEST', 'BOTH']).toContain(item.defaultEmailTiming)
    }
  })

  test('agrupamento preserva a ordem e cobre todos os itens', () => {
    const grouped = notificationCatalogByGroup()
    expect(grouped.map(group => group.id)).toEqual(['cards', 'mentions', 'sprints', 'project'])
    expect(grouped.flatMap(group => group.items).length).toBe(NOTIFICATION_CATALOG.length)
  })

  test('lookup e guardas rejeitam chave desconhecida', () => {
    expect(getNotificationCatalogItem('card.assigned')?.label).toBeTruthy()
    expect(getNotificationCatalogItem('card.nao_existe')).toBeNull()
    expect(isNotificationEventKey('mention.created')).toBe(true)
    expect(isNotificationEventKey('mention.removed')).toBe(false)
    expect(isNotificationEmailTiming('BOTH')).toBe(true)
    expect(isNotificationEmailTiming('DAILY')).toBe(false)
  })

  test('defaults operacionais usam 5 minutos e desabilitado', () => {
    expect(DEFAULT_NOTIFICATION_SETTINGS.queueIntervalMinutes).toBe(5)
    expect(DEFAULT_NOTIFICATION_SETTINGS.enabled).toBe(false)
    expect(DEFAULT_NOTIFICATION_SETTINGS.maxAttempts).toBe(5)
    expect(DEFAULT_NOTIFICATION_SETTINGS.retentionDays).toBe(90)
  })
})

describe('menções por e-mail', () => {
  test('extrai, normaliza e deduplica e-mails mencionados', () => {
    expect(extractMentionEmails('Oi @Maria@NTC.com, veja @joao@ntc.com e @maria@ntc.com')).toEqual([
      'maria@ntc.com', 'joao@ntc.com',
    ])
  })

  test('ignora textos sem menção válida', () => {
    expect(extractMentionEmails(null)).toEqual([])
    expect(extractMentionEmails('sem menção')).toEqual([])
    expect(extractMentionEmails('@sem-dominio')).toEqual([])
  })
})

describe('resolução de preferências', () => {
  const assigned = getNotificationCatalogItem('card.assigned')!
  const mention = getNotificationCatalogItem('mention.created')!
  const digest = getNotificationCatalogItem('card.followed.activity')!

  test('sem overrides usa os defaults do catálogo', () => {
    expect(resolveNotificationPreference(assigned)).toMatchObject({
      available: true,
      mandatory: false,
      enabled: true,
      emailEnabled: true,
      emailTiming: 'IMMEDIATE',
    })
    expect(resolveNotificationPreference(digest).emailTiming).toBe('DIGEST')
  })

  test('default do tenant prevalece sobre o catálogo', () => {
    expect(resolveNotificationPreference(assigned, { defaultEmailEnabled: false, defaultEmailTiming: 'DIGEST' })).toMatchObject({
      emailEnabled: false,
      emailTiming: 'DIGEST',
    })
  })

  test('preferência do usuário prevalece sobre tenant e catálogo', () => {
    expect(resolveNotificationPreference(assigned, { defaultEmailTiming: 'DIGEST' }, { emailTiming: 'BOTH', emailEnabled: false })).toMatchObject({
      emailEnabled: false,
      emailTiming: 'BOTH',
    })
  })

  test('interruptor mestre desligado suprime o e-mail', () => {
    expect(resolveNotificationPreference(assigned, null, { enabled: false, emailEnabled: true })).toMatchObject({
      enabled: false,
      emailEnabled: false,
    })
  })

  test('item obrigatório força o in-app, mas mantém e-mail optativo', () => {
    expect(resolveNotificationPreference(mention, { mandatory: true, defaultEmailEnabled: false })).toMatchObject({
      mandatory: true,
      enabled: true,
      emailEnabled: false,
    })
    expect(resolveNotificationPreference(mention, { mandatory: true }, { enabled: false, emailEnabled: false })).toMatchObject({
      mandatory: true,
      enabled: true,
      emailEnabled: false,
    })
  })

  test('item desabilitado no tenant fica indisponível e não notifica', () => {
    expect(resolveNotificationPreference(assigned, { enabled: false, mandatory: true })).toMatchObject({
      available: false,
      enabled: false,
      emailEnabled: false,
    })
  })

  test('resolução em lote cobre todo o catálogo', () => {
    const resolved = resolveNotificationPreferences({}, { 'card.assigned': { enabled: false } })
    expect(resolved.length).toBe(NOTIFICATION_CATALOG.length)
    expect(resolved.find(item => item.key === 'card.assigned')).toMatchObject({ enabled: false, emailEnabled: false })
  })
})


describe('elegibilidade de projeto para notificações', () => {
  test('projeto ativo é elegível e arquivado não é', () => {
    expect(isProjectEligibleForNotifications({ isArchived: false })).toBe(true)
    expect(isProjectEligibleForNotifications({ isArchived: true })).toBe(false)
  })

  test('estado explícito ativo é elegível; encerrados não são', () => {
    expect(isProjectEligibleForNotifications({ isArchived: false, notificationStatus: 'ACTIVE' })).toBe(true)
    for (const status of ['COMPLETED', 'PAUSED', 'CANCELLED', 'ARCHIVED']) {
      expect(isProjectEligibleForNotifications({ isArchived: false, notificationStatus: status })).toBe(false)
    }
  })

  test('estado desconhecido é inelegível por padrão', () => {
    expect(isProjectEligibleForNotifications({ isArchived: false, notificationStatus: 'QUARANTINED' })).toBe(false)
    expect(isProjectEligibleForNotifications({ isArchived: true, notificationStatus: 'ACTIVE' })).toBe(false)
  })
})


describe('defaults de fábrica da régua', () => {
  const defaults = Object.fromEntries(NOTIFICATION_CATALOG.map(item => [item.key, {
    enabled: item.defaultEnabled, email: item.defaultEmailEnabled, timing: item.defaultEmailTiming,
  }]))

  test('versão do catálogo reflete a revisão dos defaults', () => {
    expect(NOTIFICATION_CATALOG_VERSION).toBe(2)
  })

  test('tabela completa de defaults permanece estável', () => {
    expect(defaults).toEqual({
      'card.assigned': { enabled: true, email: true, timing: 'IMMEDIATE' },
      'card.unassigned': { enabled: true, email: true, timing: 'IMMEDIATE' },
      'card.due_soon': { enabled: true, email: false, timing: 'IMMEDIATE' },
      'card.overdue': { enabled: true, email: false, timing: 'IMMEDIATE' },
      'card.followed.activity': { enabled: true, email: true, timing: 'DIGEST' },
      'card.followed.comment': { enabled: true, email: true, timing: 'IMMEDIATE' },
      'card.archived': { enabled: true, email: false, timing: 'IMMEDIATE' },
      'mention.created': { enabled: true, email: true, timing: 'IMMEDIATE' },
      'sprint.started': { enabled: false, email: false, timing: 'DIGEST' },
      'sprint.finished': { enabled: false, email: false, timing: 'IMMEDIATE' },
      'sprint.scope_changed': { enabled: false, email: false, timing: 'DIGEST' },
      'project.member_added': { enabled: true, email: false, timing: 'DIGEST' },
      'project.member_removed': { enabled: true, email: false, timing: 'IMMEDIATE' },
      'project.member_role_changed': { enabled: true, email: true, timing: 'IMMEDIATE' },
      'project.archived': { enabled: true, email: true, timing: 'IMMEDIATE' },
    })
  })
})


describe('matriz dos novos defaults', () => {
  const due = NOTIFICATION_CATALOG.find(item => item.key === 'card.due_soon')!
  const sprint = NOTIFICATION_CATALOG.find(item => item.key === 'sprint.started')!

  test('prazo: padrão sem e-mail, escolha do usuário vence', () => {
    expect(resolveNotificationPreference(due)).toMatchObject({ enabled: true, emailEnabled: false })
    expect(resolveNotificationPreference(due, null, { enabled: true, emailEnabled: true, emailTiming: 'IMMEDIATE' })).toMatchObject({ enabled: true, emailEnabled: true })
  })

  test('sprint: padrão desligado; override do tenant liga', () => {
    expect(resolveNotificationPreference(sprint)).toMatchObject({ enabled: false, emailEnabled: false })
    expect(resolveNotificationPreference(sprint, { enabled: true, defaultEnabled: true, defaultEmailEnabled: true, mandatory: false })).toMatchObject({ enabled: true, emailEnabled: true })
  })

  test('obrigatório força sino sem obrigar e-mail', () => {
    expect(resolveNotificationPreference(due, { enabled: true, defaultEnabled: true, defaultEmailEnabled: true, mandatory: true }, { enabled: false, emailEnabled: false, emailTiming: 'IMMEDIATE' })).toMatchObject({ enabled: true, emailEnabled: false })
  })
})
