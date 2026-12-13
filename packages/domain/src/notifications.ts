// Catálogo compartilhado de eventos notificáveis e resolução de preferências.
//
// Fonte única para API, web, Azy Agent e MCP: chaves estáveis, grupos, defaults
// e regra de precedência usuário → tenant → catálogo. Nenhum outro ponto deve
// manter uma lista paralela de itens ou defaults.

export type NotificationGroupId = 'cards' | 'mentions' | 'sprints' | 'project'
export type NotificationEmailTiming = 'IMMEDIATE' | 'DIGEST' | 'BOTH'
export type NotificationChannel = 'EMAIL'

export interface NotificationGroup {
  id: NotificationGroupId
  label: string
  order: number
}

export const NOTIFICATION_GROUPS: readonly NotificationGroup[] = [
  { id: 'cards', label: 'Cards', order: 0 },
  { id: 'mentions', label: 'Menções', order: 1 },
  { id: 'sprints', label: 'Sprints', order: 2 },
  { id: 'project', label: 'Projeto e membros', order: 3 },
]

export interface NotificationCatalogItem {
  key: string
  group: NotificationGroupId
  label: string
  description: string
  supportsEmail: boolean
  defaultEnabled: boolean
  defaultEmailEnabled: boolean
  defaultEmailTiming: NotificationEmailTiming
  /** Itens que a aplicação exige e que não podem ser removidos do catálogo. */
  appRequired?: boolean
  /** Recomendação de obrigatoriedade exibida ao administrador. */
  recommendedMandatory?: boolean
}

export const NOTIFICATION_CATALOG_VERSION = 2

export const NOTIFICATION_CATALOG: readonly NotificationCatalogItem[] = [
  {
    key: 'card.assigned',
    group: 'cards',
    label: 'Card atribuído a mim',
    description: 'Quando você se torna responsável por um card.',
    supportsEmail: true,
    defaultEnabled: true,
    defaultEmailEnabled: true,
    defaultEmailTiming: 'IMMEDIATE',
  },
  {
    key: 'card.unassigned',
    group: 'cards',
    label: 'Removido de um card',
    description: 'Quando você deixa de ser responsável por um card.',
    supportsEmail: true,
    defaultEnabled: true,
    defaultEmailEnabled: true,
    defaultEmailTiming: 'IMMEDIATE',
  },
  {
    key: 'card.due_soon',
    group: 'cards',
    label: 'Prazo se aproximando',
    description: 'Aviso 24 horas antes do vencimento do seu card.',
    supportsEmail: true,
    defaultEnabled: true,
    defaultEmailEnabled: false,
    defaultEmailTiming: 'IMMEDIATE',
  },
  {
    key: 'card.overdue',
    group: 'cards',
    label: 'Prazo vencido',
    description: 'Quando o prazo do seu card vence.',
    supportsEmail: true,
    defaultEnabled: true,
    defaultEmailEnabled: false,
    defaultEmailTiming: 'IMMEDIATE',
  },
  {
    key: 'card.followed.activity',
    group: 'cards',
    label: 'Atividade em card seguido',
    description: 'Movimentação, campos, anexos, checklists e dependências de cards que você segue.',
    supportsEmail: true,
    defaultEnabled: true,
    defaultEmailEnabled: true,
    defaultEmailTiming: 'DIGEST',
  },
  {
    key: 'card.followed.comment',
    group: 'cards',
    label: 'Comentário em card seguido',
    description: 'Novos comentários em cards que você segue.',
    supportsEmail: true,
    defaultEnabled: true,
    defaultEmailEnabled: true,
    defaultEmailTiming: 'IMMEDIATE',
  },
  {
    key: 'card.archived',
    group: 'cards',
    label: 'Card arquivado',
    description: 'Quando um card que você segue é arquivado.',
    supportsEmail: true,
    defaultEnabled: true,
    defaultEmailEnabled: false,
    defaultEmailTiming: 'IMMEDIATE',
  },
  {
    key: 'mention.created',
    group: 'mentions',
    label: 'Menção em comentário ou descrição',
    description: 'Quando você é mencionado em um comentário ou descrição.',
    supportsEmail: true,
    defaultEnabled: true,
    defaultEmailEnabled: true,
    defaultEmailTiming: 'IMMEDIATE',
    recommendedMandatory: true,
  },
  {
    key: 'sprint.started',
    group: 'sprints',
    label: 'Sprint iniciada',
    description: 'Início de uma sprint do projeto.',
    supportsEmail: true,
    defaultEnabled: false,
    defaultEmailEnabled: false,
    defaultEmailTiming: 'DIGEST',
  },
  {
    key: 'sprint.finished',
    group: 'sprints',
    label: 'Sprint concluída',
    description: 'Fim de uma sprint com resumo de entrega.',
    supportsEmail: true,
    defaultEnabled: false,
    defaultEmailEnabled: false,
    defaultEmailTiming: 'IMMEDIATE',
  },
  {
    key: 'sprint.scope_changed',
    group: 'sprints',
    label: 'Escopo da sprint alterado',
    description: 'Card entrou ou saiu da sprint.',
    supportsEmail: true,
    defaultEnabled: false,
    defaultEmailEnabled: false,
    defaultEmailTiming: 'DIGEST',
  },
  {
    key: 'project.member_added',
    group: 'project',
    label: 'Novo membro no projeto',
    description: 'Alguém entrou em um projeto seu.',
    supportsEmail: true,
    defaultEnabled: true,
    defaultEmailEnabled: false,
    defaultEmailTiming: 'DIGEST',
  },
  {
    key: 'project.member_removed',
    group: 'project',
    label: 'Membro removido do projeto',
    description: 'Alguém saiu ou foi removido do projeto.',
    supportsEmail: true,
    defaultEnabled: true,
    defaultEmailEnabled: false,
    defaultEmailTiming: 'IMMEDIATE',
    recommendedMandatory: true,
  },
  {
    key: 'project.member_role_changed',
    group: 'project',
    label: 'Meu papel mudou',
    description: 'Seu perfil no projeto foi alterado.',
    supportsEmail: true,
    defaultEnabled: true,
    defaultEmailEnabled: true,
    defaultEmailTiming: 'IMMEDIATE',
  },
  {
    key: 'project.archived',
    group: 'project',
    label: 'Projeto arquivado',
    description: 'Um projeto seu foi arquivado.',
    supportsEmail: true,
    defaultEnabled: true,
    defaultEmailEnabled: true,
    defaultEmailTiming: 'IMMEDIATE',
  },
]

export const NOTIFICATION_EVENT_KEYS: readonly string[] = NOTIFICATION_CATALOG.map(item => item.key)

const CATALOG_BY_KEY = new Map(NOTIFICATION_CATALOG.map(item => [item.key, item]))

export function getNotificationCatalogItem(key: string | null | undefined): NotificationCatalogItem | null {
  return key ? CATALOG_BY_KEY.get(key) ?? null : null
}

export function isNotificationEventKey(value: unknown): value is string {
  return typeof value === 'string' && CATALOG_BY_KEY.has(value)
}

export function isNotificationEmailTiming(value: unknown): value is NotificationEmailTiming {
  return value === 'IMMEDIATE' || value === 'DIGEST' || value === 'BOTH'
}

export function notificationCatalogByGroup(): Array<NotificationGroup & { items: NotificationCatalogItem[] }> {
  return [...NOTIFICATION_GROUPS]
    .sort((a, b) => a.order - b.order)
    .map(group => ({ ...group, items: NOTIFICATION_CATALOG.filter(item => item.group === group.id) }))
}

export interface NotificationCatalogOverride {
  enabled?: boolean
  mandatory?: boolean
  defaultEnabled?: boolean
  defaultEmailEnabled?: boolean
  defaultEmailTiming?: NotificationEmailTiming
}

export interface NotificationUserPreference {
  enabled?: boolean
  emailEnabled?: boolean
  emailTiming?: NotificationEmailTiming
}

export interface EffectiveNotificationPreference {
  key: string
  available: boolean
  mandatory: boolean
  enabled: boolean
  emailEnabled: boolean
  emailTiming: NotificationEmailTiming
}

/**
 * Precedência: usuário → default do tenant → default do catálogo.
 * Item obrigatório força `enabled`; item desabilitado no tenant fica indisponível.
 * Desligar o interruptor mestre suprime também o e-mail (in-app é a fonte de verdade).
 */
export function resolveNotificationPreference(
  item: NotificationCatalogItem,
  tenantOverride?: NotificationCatalogOverride | null,
  userPreference?: NotificationUserPreference | null,
): EffectiveNotificationPreference {
  const available = tenantOverride?.enabled ?? true
  const mandatory = tenantOverride?.mandatory ?? false
  const enabled = available && (mandatory || (userPreference?.enabled ?? tenantOverride?.defaultEnabled ?? item.defaultEnabled))
  const emailEnabled = available && enabled && (userPreference?.emailEnabled ?? tenantOverride?.defaultEmailEnabled ?? item.defaultEmailEnabled)
  const emailTiming = userPreference?.emailTiming ?? tenantOverride?.defaultEmailTiming ?? item.defaultEmailTiming
  return {
    key: item.key,
    available,
    mandatory,
    enabled: enabled && available,
    emailEnabled,
    emailTiming,
  }
}

export function resolveNotificationPreferences(
  tenantOverrides: Readonly<Record<string, NotificationCatalogOverride>> = {},
  userPreferences: Readonly<Record<string, NotificationUserPreference>> = {},
): EffectiveNotificationPreference[] {
  return NOTIFICATION_CATALOG.map(item =>
    resolveNotificationPreference(item, tenantOverrides[item.key], userPreferences[item.key]),
  )
}

/**
 * Estados de ciclo de vida do projeto relevantes para notificações. Hoje o
 * produto só expõe `isArchived`; os demais estados ficam preparados para quando
 * o projeto ganhar situação e só `ACTIVE` participa das rotinas.
 */
export type ProjectNotificationLifecycleStatus = 'ACTIVE' | 'COMPLETED' | 'PAUSED' | 'CANCELLED' | 'ARCHIVED'

export const NOTIFICATION_ELIGIBLE_PROJECT_STATUSES: ReadonlySet<string> = new Set<ProjectNotificationLifecycleStatus>(['ACTIVE'])

export interface ProjectNotificationState {
  isArchived?: boolean
  notificationStatus?: ProjectNotificationLifecycleStatus | string | null
}

/**
 * Regra única de elegibilidade de projeto para notificações. Fail-closed:
 * arquivado ou estado desconhecido nunca participa; sem status explícito, o
 * projeto ativo (não arquivado) é elegível.
 */
export function isProjectEligibleForNotifications(state: ProjectNotificationState): boolean {
  if (state.isArchived === true) return false
  if (state.notificationStatus == null) return true
  return NOTIFICATION_ELIGIBLE_PROJECT_STATUSES.has(state.notificationStatus)
}

/** Defaults operacionais do tenant (design: change notifications-module). */
export const DEFAULT_NOTIFICATION_SETTINGS = {
  enabled: false,
  queueIntervalMinutes: 5,
  maxAttempts: 5,
  batchSize: 50,
  businessDays: '1,2,3,4,5',
  businessStartMinutes: 480,
  businessEndMinutes: 1080,
  digestTimeMinutes: 1080,
  retentionDays: 90,
  purgeIntervalHours: 24,
  timezone: 'America/Sao_Paulo',
  digestItemLimit: 50,
} as const

// Menção V1: `@email` no texto (comentário ou descrição). O backend resolve o
// e-mail para um membro do projeto; não há editor estruturado nesta versão.
const MENTION_EMAIL_RE = /@([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g

export function extractMentionEmails(text: string | null | undefined): string[] {
  if (!text) return []
  const found = new Set<string>()
  for (const match of text.matchAll(MENTION_EMAIL_RE)) {
    const email = match[1]?.trim().toLowerCase()
    if (email) found.add(email)
  }
  return [...found]
}
