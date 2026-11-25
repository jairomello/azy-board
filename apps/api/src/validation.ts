import type { Context } from 'hono'
import { z } from 'zod'
import {
  CARD_OPEN_MODES, isIconColor, isIconName, KEYBOARD_SHORTCUT_ACTIONS, KEYBOARD_SHORTCUT_COMBO_PATTERN, keyboardShortcutIssues, LIGHT_SHELL_THEMES,
  type KeyboardShortcutAction,
} from '@azy-board/ui-contracts'
import { passwordPolicyIssues } from './services/passwordPolicy'
import { COMMENT_BODY_MAX_LENGTH, DONE_COLUMN_ORDERS, DONE_COLUMN_PERIODS, parseCommentBody, type DoneColumnOrder, type DoneColumnPeriod } from '@azy-board/domain'

type Schema = z.ZodType

export const prioritySchema = z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'])
export const boardModeSchema = z.enum(['HIERARCHICAL', 'SIMPLE'])
export const itemTypeSchema = z.enum(['EPIC', 'STORY', 'TASK', 'BUG', 'EXTERNAL'])

const optionalText = (max = 20_000) => z.string().max(max)
const optionalId = z.string().min(1).nullable().optional()
const optionalDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional()
// Metadados de rastreio do tracker: chave externa (planilha/Jira) e responsável
// sem conta. O par source/ref é validado em conjunto na aplicação.
const trackerBlankToNull = <T extends z.ZodTypeAny>(schema: T) => z.preprocess(
  value => (typeof value === 'string' && value.trim() === '' ? null : value),
  schema,
)
const optionalExternalSource = trackerBlankToNull(z.string().trim().min(1).max(100).nullable().optional())
const optionalExternalRef = trackerBlankToNull(z.string().trim().min(1).max(200).nullable().optional())
const optionalAssigneeLabel = trackerBlankToNull(z.string().trim().max(200).nullable().optional())
// Aparência (Card T14): `icon` precisa pertencer ao ICON_CATALOG e `color` à ICON_COLORS.
const optionalIcon = z.string().refine(isIconName, 'Ícone não pertence ao catálogo').nullable().optional()
const optionalIconColor = z.string().refine(isIconColor, 'Cor não pertence à paleta de ícones').nullable().optional()

export const loginSchema = z.object({
  email: z.string().trim().email().max(320),
  password: z.string().min(1).max(200),
  // Dispositivo lembrado: sessão estendida + preenchimento do e-mail (card T31).
  remember: z.boolean().optional(),
}).strict()

const projectFields = {
  name: z.string().trim().min(1).max(200),
  description: optionalText().optional(),
  managerUserId: z.string().min(1).nullable().optional(),
  boardMode: boardModeSchema.optional(),
  isRestricted: z.boolean().optional(),
  isHidden: z.boolean().optional(),
  advancedChecklists: z.boolean().optional(),
  // T61 — opções de ocultar níveis em projetos hierárquicos.
  hideModules: z.boolean().optional(),
  hideEpics: z.boolean().optional(),
  startDate: optionalDate,
  plannedEndDate: optionalDate,
  plannedPoints: z.number().finite().nullable().optional(),
  plannedHours: z.number().finite().nullable().optional(),
  scope: optionalText(100_000).nullable().optional(),
  icon: optionalIcon,
  color: optionalIconColor,
}

// `statusMappingMode`: projetos novos nascem em MAPPED; LEGACY explícito mantém as colunas
// clássicas (compatibilidade). A conversão de um projeto existente não é feita por PATCH.
export const createProjectSchema = z.object({ ...projectFields, statusMappingMode: z.enum(['LEGACY', 'MAPPED']).optional() }).strict()
export const updateProjectSchema = z.object({
  ...projectFields,
  name: projectFields.name.optional(),
  dryRun: z.boolean().optional(),
}).strict()

const itemTextFields = {
  description: optionalText().nullable().optional(),
  persona: optionalText(500).nullable().optional(),
  goal: optionalText(2_000).nullable().optional(),
  benefit: optionalText(2_000).nullable().optional(),
  acceptanceCriteria: optionalText(20_000).nullable().optional(),
  notes: optionalText(20_000).nullable().optional(),
}

export const createItemSchema = z.object({
  title: z.string().trim().min(1).max(500),
  type: itemTypeSchema.optional(),
  sequenceCode: z.string().regex(/^[ESTBX]\d+$/).max(20).nullable().optional(),
  parentId: optionalId,
  moduleId: optionalId,
  columnId: optionalId,
  priority: prioritySchema.optional(),
  status: z.enum(['NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IN_HOMOLOGATION', 'BLOCKED', 'DONE', 'CANCELLED']).optional(),
  points: z.number().finite().nullable().optional(),
  tokensInput: z.number().int().min(0).nullable().optional(),
  tokensOutput: z.number().int().min(0).nullable().optional(),
  ...itemTextFields,
  assigneeId: optionalId,
  assigneeLabel: optionalAssigneeLabel,
  startDate: optionalDate,
  dueDate: optionalDate,
  actualStartDate: optionalDate,
  actualDueDate: optionalDate,
  externalSource: optionalExternalSource,
  externalRef: optionalExternalRef,
  versionId: optionalId,
  costCenterId: optionalId,
  icon: optionalIcon,
  color: optionalIconColor,
  sprintId: optionalId,
  tagIds: z.array(z.string().min(1)).max(500).optional(),
  idempotencyKey: z.string().min(1).max(200).optional(),
}).strict()

export const updateItemSchema = z.object({
  title: z.string().trim().min(1).max(500).optional(),
  priority: prioritySchema.optional(),
  type: z.enum(['TASK', 'BUG', 'EXTERNAL']).optional(),
  sequenceCode: z.string().regex(/^[ESTBX]\d+$/).max(20).nullable().optional(),
  status: z.enum(['NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IN_HOMOLOGATION', 'BLOCKED', 'DONE', 'CANCELLED']).optional(),
  points: z.number().finite().min(0).nullable().optional(),
  tokensInput: z.number().int().min(0).nullable().optional(),
  tokensOutput: z.number().int().min(0).nullable().optional(),
  assigneeId: optionalId,
  assigneeLabel: optionalAssigneeLabel,
  columnId: optionalId,
  parentId: optionalId,
  moduleId: optionalId,
  ...itemTextFields,
  startDate: optionalDate,
  dueDate: optionalDate,
  blockedReason: optionalText(2_000).nullable().optional(),
  actualStartDate: optionalDate,
  actualDueDate: optionalDate,
  externalSource: optionalExternalSource,
  externalRef: optionalExternalRef,
  versionId: optionalId,
  costCenterId: optionalId,
  icon: optionalIcon,
  color: optionalIconColor,
  sprintId: optionalId,
  tagIds: z.array(z.string().min(1)).max(500).optional(),
  expectedUpdatedAt: z.string().min(1).max(40).optional(),
}).strict()

export const reorderItemsSchema = z.object({
  columnId: z.string().min(1),
  order: z.array(z.string().min(1)).max(500),
}).strict()

// `status`: zona de status escolhida no arrasto (modo mapeado); precisa pertencer à coluna.
export const moveItemSchema = z.object({ columnId: z.string().min(1), status: z.enum(['NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IN_HOMOLOGATION', 'BLOCKED', 'DONE', 'CANCELLED']).optional() }).strict()

// T77 — registro massivo de tokens por card. Cada entrada é validada e aplicada
// de forma independente; o total é derivado e nunca informado.
export const setItemTokensSchema = z.object({
  items: z.array(z.object({
    itemId: z.string().min(1),
    tokensInput: z.number().int().min(0).nullable().optional(),
    tokensOutput: z.number().int().min(0).nullable().optional(),
  }).strict()).min(1).max(500),
}).strict()

const itemFiltersSchema = z.object({
  itemIds: z.array(z.string().min(1)).max(500).nullable().optional(),
  // Card T16 — revisões capturadas (id → updatedAt) verificadas na execução
  // para detectar escrita concorrente entre a prévia e a aprovação.
  expectedRevisions: z.record(z.string().max(64), z.string().min(1).max(40)).optional(),
  types: z.array(itemTypeSchema).nullable().optional(),
  statuses: z.array(z.enum(['NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IN_HOMOLOGATION', 'BLOCKED', 'DONE', 'CANCELLED', 'ARCHIVED'])).nullable().optional(),
  sprint: z.string().min(1).nullable().optional(),
  version: z.string().min(1).nullable().optional(),
  module: z.string().min(1).nullable().optional(),
  assignee: z.string().min(1).nullable().optional(),
  parent: z.string().min(1).nullable().optional(),
  column: z.string().min(1).nullable().optional(),
  tag: z.string().min(1).nullable().optional(),
  titleContains: z.string().max(500).nullable().optional(),
  onlyLeaves: z.boolean().nullable().optional(),
  matchAll: z.boolean().optional(),
}).strict()

const itemChangeSchema = z.object({
  field: z.string().min(1),
  operation: z.enum(['SET', 'CLEAR', 'TODAY', 'OFFSET_DAYS', 'COPY_CREATED_DATE']),
  value: z.unknown().nullable().optional(),
}).strict()

export const batchUpdateSchema = z.object({
  filters: itemFiltersSchema.optional(),
  changes: z.array(itemChangeSchema).min(1).max(20).optional(),
  agentRunId: z.string().min(1).max(200).optional(),
}).strict()

const batchOperationSchema = z.object({
  tool: z.string().min(1).optional(),
  args: z.record(z.string(), z.unknown()).optional(),
  method: z.string().min(1).optional(),
  path: z.string().min(1).optional(),
  body: z.record(z.string(), z.unknown()).optional(),
}).strict()

export const batchSchema = z.object({
  operations: z.array(batchOperationSchema).min(1).max(50),
  atomic: z.boolean().optional(),
  idempotencyKey: z.string().min(1).max(200).optional(),
  agentRunId: z.string().min(1).max(200).optional(),
}).strict()

export const checklistSchema = z.object({ name: z.string().trim().min(1).max(200) }).strict()
export const updateChecklistSchema = z.object({ name: z.string().trim().min(1).max(200).optional(), position: z.number().int().min(0).optional() }).strict()
// Campos avançados opcionais de item de checklist — aceitos apenas quando o projeto
// tem advancedChecklists = true; o gate é aplicado na rota.
const advancedChecklistItemFields = {
  dueDate: optionalDate,
  assigneeId: optionalId,
  description: optionalText().nullable().optional(),
}
export const checklistItemSchema = z.object({ text: z.string().trim().min(1).max(2_000), ...advancedChecklistItemFields }).strict()
export const updateChecklistItemSchema = z.object({ text: z.string().trim().min(1).max(2_000).optional(), checked: z.boolean().optional(), position: z.number().int().min(0).optional(), ...advancedChecklistItemFields }).strict()
// Peso de avanço por coluna: nulo limpa o valor explícito e volta ao derivado.
const progressWeightSchema = z.number().int().min(0).max(100).nullable().optional()
// `baseStatus` é opcional: sem ele, no modo mapeado a coluna nasce sem status; no clássico vale NOT_STARTED.
export const columnSchema = z.object({ name: z.string().trim().min(1).max(200), baseStatus: z.enum(['NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IN_HOMOLOGATION', 'BLOCKED', 'DONE', 'CANCELLED']).optional(), progressWeight: progressWeightSchema }).strict()
export const updateColumnSchema = z.object({ name: z.string().trim().min(1).max(200).optional(), baseStatus: z.enum(['NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IN_HOMOLOGATION', 'BLOCKED', 'DONE', 'CANCELLED']).optional(), progressWeight: progressWeightSchema }).strict()
export const reorderSchema = z.object({ order: z.array(z.string().min(1)).max(500) }).strict()
// Mapeamento status → coluna (modo MAPPED): todas as colunas do projeto, cada uma com a
// lista de status (o primeiro é o padrão). Erros de catálogo e unicidade são validados
// no domínio (`validateMapping`) para devolver o diagnóstico completo.
export const statusMappingSchema = z.object({
  mapping: z.array(z.object({
    columnId: z.string().min(1),
    statuses: z.array(z.string().min(1)).max(20),
  }).strict()).max(500),
}).strict()
export const deleteColumnSchema = z.object({ moveToColumnId: z.string().min(1).nullable() }).strict()
export const sprintSchema = z.object({ name: z.string().trim().min(1).max(200).optional(), startDate: z.string().min(1).optional(), endDate: z.string().min(1).optional() }).strict()
export const tagSchema = z.object({ name: z.string().trim().min(1).max(100), color: z.string().trim().max(30).optional() }).strict()
export const updateTagSchema = z.object({ name: z.string().trim().min(1).max(100).optional(), color: z.string().trim().max(30).optional(), expectedName: z.string().trim().min(1).max(100).optional(), expectedColor: z.string().trim().max(30).optional() }).strict()
export const versionSchema = z.object({ name: z.string().trim().min(1).max(200), releaseDate: z.string().nullable().optional(), description: optionalText().nullable().optional(), status: z.enum(['PLANNED', 'IN_DEV', 'RELEASED', 'CANCELLED']).optional() }).strict()
export const updateVersionSchema = versionSchema.partial().extend({ position: z.number().int().min(0).optional() }).strict()

// Exportação — mapeamentos nomeados e requisição de download.
export const exportMappingFieldSchema = z.object({
  source: z.string().trim().min(1).max(100),
  target: z.string().trim().min(1).max(120),
  type: z.enum(['string', 'number', 'date', 'boolean']).optional(),
}).strict()
export const createExportMappingSchema = z.object({
  name: z.string().trim().min(1).max(120),
  fields: z.array(exportMappingFieldSchema).min(1).max(200),
}).strict()
export const updateExportMappingSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  fields: z.array(exportMappingFieldSchema).min(1).max(200).optional(),
}).strict()
export const exportFiltersSchema = z.object({
  moduleId: z.string().min(1).optional(),
  sprintId: z.string().min(1).optional(),
  assigneeId: z.string().min(1).optional(),
  squadId: z.string().min(1).optional(),
  versionId: z.string().min(1).optional(),
  costCenterId: z.string().min(1).optional(),
  authorId: z.string().min(1).optional(),
  priority: z.string().min(1).optional(),
  status: z.string().min(1).optional(),
  types: z.array(itemTypeSchema).max(10).optional(),
  tagIds: z.array(z.string().min(1)).max(100).optional(),
  includeArchived: z.boolean().optional(),
}).strict()
export const exportRequestSchema = z.object({
  format: z.enum(['csv', 'xlsx']),
  mode: z.enum(['raw', 'dynamic']),
  mappingId: z.string().min(1).optional(),
  mapping: z.object({ fields: z.array(exportMappingFieldSchema).min(1).max(200) }).strict().optional(),
  filters: exportFiltersSchema.optional(),
}).strict().superRefine((value, ctx) => {
  if (value.mode === 'dynamic' && !value.mappingId && !value.mapping) {
    ctx.addIssue({ code: 'custom', path: ['mapping'], message: 'Selecione um mapeamento salvo ou informe os campos do mapeamento.' })
  }
})

export const createUserSchema = z.object({ email: z.string().trim().email().max(320).optional(), name: z.string().trim().min(1).max(200).optional(), password: z.string().max(200).optional(), sendInvite: z.boolean().optional(), globalGroup: z.enum(['TEAM_MEMBER', 'MANAGER', 'ADMIN', 'ROOT']).optional() }).strict().superRefine((value, ctx) => {
  if (value.password === undefined || value.password === '') return
  const issues = passwordPolicyIssues(value.password, value.email)
  if (issues.length > 0) ctx.addIssue({ code: 'custom', path: ['password'], message: issues.join('; ') })
})

export const notificationCatalogUpdateSchema = z.object({
  items: z.array(z.object({
    eventKey: z.string().trim().min(1).max(120),
    enabled: z.boolean(),
    mandatory: z.boolean(),
  }).strict()).min(1).max(200),
}).strict()

export const notificationSettingsUpdateSchema = z.object({
  queueIntervalMinutes: z.number().int().optional(),
  maxAttempts: z.number().int().optional(),
  batchSize: z.number().int().optional(),
  businessDays: z.string().trim().max(40).optional(),
  businessStartMinutes: z.number().int().optional(),
  businessEndMinutes: z.number().int().optional(),
  digestTimeMinutes: z.number().int().optional(),
  retentionDays: z.number().int().optional(),
  purgeIntervalHours: z.number().int().optional(),
  timezone: z.string().trim().max(80).optional(),
  digestItemLimit: z.number().int().optional(),
}).strict()

export const invitationAcceptSchema = z.object({ password: z.string().max(200).optional(), confirmPassword: z.string().max(200).optional() }).strict()
export const groupSchema = z.object({ globalGroup: z.enum(['TEAM_MEMBER', 'MANAGER', 'ADMIN', 'ROOT']) }).strict()
export const userStatusSchema = z.object({ active: z.boolean() }).strict()
// P2 — atalhos de teclado. A forma (para o contrato/OpenAPI) é derivada da
// lista de ações e do padrão de tecla compartilhados; a regra completa (ação
// desconhecida, tecla inválida e duas ações com a mesma tecla, medida já com os
// padrões aplicados) é a do validador único `keyboardShortcutIssues`.
const keyboardShortcutKeysSchema = z.object(Object.fromEntries(
  KEYBOARD_SHORTCUT_ACTIONS.map(action => [action, z.string().regex(KEYBOARD_SHORTCUT_COMBO_PATTERN).optional()]),
) as Record<KeyboardShortcutAction, z.ZodOptional<z.ZodString>>).strict()
export const keyboardShortcutsSchema = z.object({ enabled: z.boolean(), keys: keyboardShortcutKeysSchema }).strict().superRefine((value, ctx) => {
  for (const issue of keyboardShortcutIssues(value)) ctx.addIssue({ code: 'custom', path: issue.path, message: issue.message })
})
export const preferencesSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(), theme: z.enum(['light', 'dark']).optional(), lightShellTheme: z.enum(LIGHT_SHELL_THEMES).optional(),
  language: z.enum(['pt-BR', 'en', 'es']).optional(), autoThemeByTime: z.boolean().optional(),
  cardOpenMode: z.enum(CARD_OPEN_MODES).optional(), keyboardShortcuts: keyboardShortcutsSchema.optional(),
}).strict()

// change concluidas-recentes — preferências do Board do próprio usuário no projeto.
export const notificationFeatureToggleSchema = z.object({ enabled: z.boolean() }).strict()

export const emailSettingsSchema = z.object({
  provider: z.enum(['SMTP', 'MICROSOFT_GRAPH']),
  fromAddress: z.string().trim().email().max(320),
  fromName: z.string().trim().max(200).optional(),
  replyTo: z.string().trim().email().max(320).optional(),
  smtpHost: z.string().trim().max(255).optional(),
  smtpPort: z.number().int().min(1).max(65535).optional(),
  smtpSecure: z.boolean().optional(),
  smtpUser: z.string().trim().max(320).optional(),
  graphTenantId: z.string().trim().max(255).optional(),
  graphClientId: z.string().trim().max(255).optional(),
  graphSender: z.string().trim().email().max(320).optional(),
  secret: z.string().min(1).max(5000).optional(),
}).strict()

export const emailTestSendSchema = z.object({ to: z.string().trim().email().max(320) }).strict()

export const notificationPreferencesUpdateSchema = z.object({
  items: z.array(z.object({
    eventKey: z.string().trim().min(1).max(120),
    enabled: z.boolean(),
    emailEnabled: z.boolean(),
    emailTiming: z.enum(['IMMEDIATE', 'DIGEST', 'BOTH']),
  })).max(200).optional(),
  timezone: z.string().trim().min(1).max(80).optional(),
}).strict()

export const notificationProjectFilterSchema = z.object({ enabled: z.boolean() }).strict()

export const notificationPreferenceApplySchema = notificationPreferencesUpdateSchema.extend({ token: z.string().trim().min(10).max(4096) })

export const boardPreferencesSchema = z.object({
  doneColumnView: z.object({ order: z.enum(DONE_COLUMN_ORDERS as [DoneColumnOrder, ...DoneColumnOrder[]]), period: z.enum(DONE_COLUMN_PERIODS as [DoneColumnPeriod, ...DoneColumnPeriod[]]) }).strict(),
}).strict()

// change account-password-change — troca de senha do próprio usuário (login local).
// Aplica a política compartilhada (passwordPolicyIssues) e exige composição:
// ao menos uma maiúscula, um dígito e um símbolo.
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(1).max(200),
  confirmPassword: z.string().min(1).max(200),
}).strict().superRefine((value, ctx) => {
  if (value.newPassword !== value.confirmPassword) {
    ctx.addIssue({ code: 'custom', path: ['confirmPassword'], message: 'A confirmação não confere com a nova senha' })
  }
  const issues = passwordPolicyIssues(value.newPassword)
  if (issues.length > 0) ctx.addIssue({ code: 'custom', path: ['newPassword'], message: issues.join('; ') })
  if (!/[A-Z]/.test(value.newPassword)) ctx.addIssue({ code: 'custom', path: ['newPassword'], message: 'A nova senha precisa de ao menos uma letra maiúscula' })
  if (!/[0-9]/.test(value.newPassword)) ctx.addIssue({ code: 'custom', path: ['newPassword'], message: 'A nova senha precisa de ao menos um número' })
  if (!/[^A-Za-z0-9]/.test(value.newPassword)) ctx.addIssue({ code: 'custom', path: ['newPassword'], message: 'A nova senha precisa de ao menos um símbolo' })
})
export const projectApiKeySchema = z.object({ name: z.string().trim().min(1).max(200), aiModelName: z.string().max(200).optional(), permissionScope: z.array(z.string().min(1)).optional(), expiresAt: z.string().nullable().optional() }).strict()
export const userApiKeySchema = projectApiKeySchema.extend({ projectScope: z.array(z.string().min(1)).optional() }).strict()
const governanceShape = {
  requestsPerMinute: z.number().int().min(1).optional(), maxActivePerUser: z.number().int().min(1).optional(), maxActivePerTenant: z.number().int().min(1).optional(),
  dailyBudgetMicros: z.number().int().min(1).optional(), tenantDailyBudgetMicros: z.number().int().min(1).optional(), maxSteps: z.number().int().min(1).optional(),
  maxToolCalls: z.number().int().min(1).optional(), maxInputTokens: z.number().int().min(1).optional(), maxOutputTokens: z.number().int().min(1).optional(),
  maxPayloadBytes: z.number().int().min(1).optional(), timeoutMs: z.number().int().min(1).optional(),
}
export const assistantAvailabilitySchema = z.object({ enabled: z.boolean() }).strict()
export const assistantGovernanceSchema = z.object(governanceShape).strict()
export const assistantProviderSchema = z.object({ provider: z.enum(['OPENAI', 'OPENROUTER']), model: z.string().trim().min(1).max(200), secret: z.string().min(1).max(500) }).strict()
export const assistantModelConfigSchema = assistantProviderSchema
export const assistantModelConfigTestSchema = z.object({
  provider: z.enum(['OPENAI', 'OPENROUTER']).optional(), model: z.string().trim().min(1).max(200).optional(),
  secret: z.string().min(1).max(500).optional(),
}).strict()
export const assistantModelConfigUpdateSchema = z.object({
  provider: z.enum(['OPENAI', 'OPENROUTER']).optional(), model: z.string().trim().min(1).max(200).optional(),
  secret: z.string().min(1).max(500).optional(), enabled: z.boolean().optional(),
}).strict().refine(value => Object.keys(value).length > 0, { message: 'Informe ao menos uma alteração' })
export const assistantModelConfigsReorderSchema = z.object({ orderedIds: z.array(z.string().min(1).max(100)) }).strict()
export const conversationSchema = z.object({ projectId: z.string().min(1).nullable().optional(), title: z.string().max(200).nullable().optional() }).strict()

// ── Fotografia do contexto da tela (Card T16) ───────────────────────────────
const ASSISTANT_SCREEN_VALUES = ['projects-index', 'project-board-kanban', 'project-board-tree', 'project-dashboard', 'project-settings', 'item-detail', 'account', 'admin-users', 'admin-assistant', 'global-other'] as const
export const assistantScreenSchema = z.enum(ASSISTANT_SCREEN_VALUES)

const screenFilterValueSchema = z.union([
  z.string().max(600),
  z.array(z.string().min(1).max(128)).max(100),
  z.boolean(),
  z.null(),
  z.object({ operator: z.literal('IS_EMPTY') }).strict(),
])

const screenIdSchema = z.string().min(1).max(64)

export const assistantScreenSnapshotSchema = z.object({
  schemaVersion: z.literal(1),
  contextId: screenIdSchema,
  capturedAt: z.string().max(40),
  route: z.string().max(600),
  screen: assistantScreenSchema,
  projectId: screenIdSchema.nullable(),
  projectName: z.string().max(300).nullable(),
  view: z.object({
    mode: z.enum(['kanban', 'tree']),
    activeModuleId: screenIdSchema.nullable(),
    collapsedGroupIds: z.array(screenIdSchema).max(500),
    // Card T18 — estado de apresentação (opcional; ausência degrada a explicação).
    presentation: z.object({
      showSubtasks: z.boolean(),
      storyDisplay: z.enum(['lanes', 'cards']),
      moduleViewMode: z.enum(['hierarchy', 'tabs']),
      hideEmptyEpics: z.boolean(),
      hideEmptyStories: z.boolean(),
    }).strict().optional(),
  }).strict(),
  filters: z.record(z.string().max(64), screenFilterValueSchema),
  scope: z.object({ mode: z.enum(['ALL', 'FILTERED']) }).strict(),
  results: z.object({
    displayedItemIds: z.array(screenIdSchema).max(500),
    displayedCount: z.number().int().min(0).max(100_000),
    totalMatchingCount: z.number().int().min(0).max(100_000).nullable(),
    isComplete: z.boolean(),
    revisions: z.record(z.string().max(64), z.string().min(1).max(40)),
  }).strict(),
  focus: z.object({
    modalStack: z.number().int().min(0).max(20),
    // Card T19 — pilha de modais, aba ativa e objeto interno selecionado.
    modalPath: z.array(z.object({
      itemId: screenIdSchema,
      type: z.enum(['EPIC', 'STORY', 'TASK', 'BUG']),
    }).strict()).max(20).optional(),
    activeItemId: screenIdSchema.nullable(),
    activeTab: z.enum(['details', 'subtasks', 'checklists', 'links', 'attachments', 'activity']).nullable(),
    activeEntity: z.object({
      kind: z.enum(['checklist', 'checklist_item', 'link', 'work_log', 'attachment']),
      id: screenIdSchema,
      parentId: screenIdSchema.nullable().optional(),
    }).strict().nullable().optional(),
    hasUnsavedChanges: z.boolean(),
  }).strict(),
}).strict()
// Tamanho máximo do envelope serializado (proteção da janela do prompt e do contexto de execução).
export const SCREEN_SNAPSHOT_MAX_BYTES = 240_000

export function screenSnapshotIssues(error: z.ZodError) {
  return error.issues.map(issue => ({ path: issue.path.join('.'), message: issue.message }))
}

export const assistantMessageSchema = z.object({ content: z.string().trim().min(1).max(20_000), projectId: z.string().min(1).max(64).nullable().optional(), itemId: z.string().min(1).max(64).nullable().optional(), screen: assistantScreenSchema.nullable().optional(), context: assistantScreenSnapshotSchema.nullable().optional() }).strict()
export const assistantApprovalSchema = z.object({ approved: z.boolean(), operationHash: z.string().min(1).max(500) }).strict()
export const assistantAnswerSchema = z.object({ answer: z.string().trim().min(1).max(20_000) }).strict()
export const assistantAdjustSchema = z.object({ instruction: z.string().trim().min(1).max(20_000), operationHash: z.string().min(1).max(500), projectId: z.string().min(1).max(64).nullable().optional(), itemId: z.string().min(1).max(64).nullable().optional(), context: assistantScreenSnapshotSchema.nullable().optional() }).strict()

export const itemTagsSchema = z.object({ tagIds: z.array(z.string().min(1)).max(500) }).strict()
export const itemSprintSchema = z.object({ sprintId: z.string().min(1) }).strict()
export const workLogSchema = z.object({ activity: z.string().trim().min(1).max(20_000), duration: z.string().max(20).nullable().optional() }).strict()
export const updateWorkLogSchema = workLogSchema.partial().strict()
export const itemLogSchema = z.object({ activity: z.string().trim().min(1).max(20_000), durationMin: z.number().finite().min(0).nullable().optional() }).strict()
export const updateItemLogSchema = itemLogSchema.partial().strict()
export const confirmationSchema = z.object({ confirm: z.boolean().optional(), dryRun: z.boolean().optional() }).strict()

// T10: metadados opcionais de anexos (label, data de referência, descrição Markdown).
// String em branco normaliza para null (limpa o campo); chave ausente = não alterada.
// referenceDate valida calendário real (ISO date-only é estrito no Date.parse).
const blankToNull = <T extends z.ZodTypeAny>(schema: T) => z.preprocess(value => (typeof value === 'string' && value.trim() === '' ? null : value), schema)
const calendarDate = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'referenceDate deve ser YYYY-MM-DD')
  .refine(value => !Number.isNaN(Date.parse(value)), 'referenceDate não é uma data válida')
  .nullable()
  .optional()
export const attachmentMetadataSchema = z.object({
  label: blankToNull(optionalText(200).nullable().optional()),
  referenceDate: blankToNull(calendarDate),
  description: blankToNull(optionalText(20_000).nullable().optional()),
}).strict()
const itemLinkUrlSchema = z.string().trim().min(1).max(2048).refine(value => {
  try {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
  } catch { return false }
}, 'Informe uma URL HTTP ou HTTPS válida, sem credenciais.')
const commentBodySchema = z.string().max(20_000).superRefine((body, ctx) => {
  const parsed = parseCommentBody(body)
  if (!parsed.visibleText.trim()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Comentário não pode estar vazio' })
    return
  }
  if (parsed.invalidTokens.length > 0) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Menção inválida no comentário' })
  }
  if (parsed.visibleLength > COMMENT_BODY_MAX_LENGTH) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Comentário excede o limite de ${COMMENT_BODY_MAX_LENGTH} caracteres` })
  }
})

export const createCommentSchema = z.object({
  body: commentBodySchema,
  parentId: z.string().min(1).nullable().optional(),
}).strict()

export const updateCommentSchema = z.object({
  body: commentBodySchema,
}).strict()

export const createItemLinkSchema = z.object({
  name: z.string().trim().min(1).max(200),
  url: itemLinkUrlSchema,
  description: optionalText(20_000).nullable().optional(),
}).strict()
export const updateItemLinkSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  url: itemLinkUrlSchema.optional(),
  description: optionalText(20_000).nullable().optional(),
}).strict().refine(value => Object.keys(value).length > 0, 'Informe ao menos um campo para atualizar.')
export const itemDependencyTypeSchema = z.enum(['FS', 'SS', 'SF', 'FF'])
export const createItemDependencySchema = z.object({
  dependsOnItemId: z.string().trim().min(1),
  // Dependência cross-project: projeto do item dependido. Omitido → mesmo projeto.
  dependsOnProjectId: z.string().trim().min(1).nullable().optional(),
  dependencyType: itemDependencyTypeSchema.optional(),
  lagDays: z.number().int().optional(),
}).strict()
export const updateItemDependencySchema = z.object({
  dependsOnItemId: z.string().trim().min(1).optional(),
  dependsOnProjectId: z.string().trim().min(1).nullable().optional(),
  dependencyType: itemDependencyTypeSchema.optional(),
  lagDays: z.number().int().optional(),
}).strict().refine(value => Object.keys(value).length > 0, 'Informe ao menos um campo para atualizar.')
export const moduleSchema = z.object({ name: z.string().trim().min(1).max(200), description: optionalText().nullable().optional() }).strict()
export const updateModuleSchema = z.object({ name: z.string().trim().min(1).max(200).optional(), position: z.number().int().min(0).optional(), expectedName: z.string().trim().min(1).max(200).optional() }).strict()
export const deleteModuleSchema = z.object({ targetModuleId: z.string().min(1).optional(), cascade: z.boolean().optional() }).strict()
export const squadSchema = z.object({ name: z.string().trim().min(1).max(200) }).strict()
export const updateSquadSchema = z.object({ name: z.string().trim().min(1).max(200), expectedName: z.string().trim().min(1).max(200).optional() }).strict()
export const squadMemberSchema = z.object({ userId: z.string().min(1), role: z.enum(['ADMIN', 'MEMBER', 'VIEWER']) }).strict()
// Card T25 — PATCH de membro aceita troca só de squad (role opcional) e
// pré-condições de concorrência aprovadas (squad/papel anteriores).
export const projectMemberSchema = z.object({
  role: z.enum(['ADMIN', 'MEMBER', 'VIEWER']).optional(),
  squadId: z.string().min(1).nullable().optional(),
  expectedSquadId: z.string().min(1).nullable().optional(),
  expectedRole: z.enum(['ADMIN', 'MEMBER', 'VIEWER']).optional(),
}).strict()
// Adicionar membro aceita exatamente um identificador: `userId` (preferido pela
// UI, sem ambiguidade de canonicalização) ou `email` (compatibilidade com a
// ferramenta de agente `add_member` e clientes existentes).
export const addProjectMemberSchema = z.object({
  userId: z.string().trim().min(1).optional(),
  email: z.string().trim().email().max(320).optional(),
  role: z.enum(['ADMIN', 'MEMBER', 'VIEWER']),
  squadId: z.string().min(1).nullable().optional(),
}).strict().refine(body => Boolean(body.userId) !== Boolean(body.email), {
  message: 'Informe exatamente um entre userId e email',
})
// change member-batch-add-grid — adição em lote da grade de membros: uma lista de
// entradas com papel e squad por pessoa, com teto por requisição para manter a
// transação curta. Lista vazia é rejeitada (nada a fazer).
export const addProjectMembersBatchSchema = z.object({
  members: z.array(z.object({
    userId: z.string().trim().min(1),
    role: z.enum(['ADMIN', 'MEMBER', 'VIEWER']),
    squadId: z.string().min(1).nullable().optional(),
  }).strict()).min(1).max(200),
}).strict()
export const costCenterSchema = z.object({ code: z.string().trim().min(1).max(100), description: optionalText(2_000).nullable().optional() }).strict()
export const updateCostCenterSchema = costCenterSchema.partial().extend({ expectedCode: z.string().trim().min(1).max(100).optional() }).strict()

// Card T26 — árvore ALL/ANY tipada. Profundidade e allowlist são revalidadas
// pelo catálogo compartilhado (validateToolArguments) antes da captura.
export const planningGapOperatorSchema = z.enum(['ALL', 'ANY', 'IS_EMPTY', 'IS_NOT_EMPTY', 'EQ', 'LT', 'LTE', 'GT', 'GTE'])
const planningGapNodeSchema: z.ZodType = z.lazy(() => z.object({
  field: z.enum(['dueDate', 'points', 'sprint', 'version', 'assignee']).nullable().optional(),
  operator: planningGapOperatorSchema,
  value: z.union([z.string().max(200), z.number().finite()]).nullable().optional(),
  conditions: z.array(planningGapNodeSchema).min(1).max(20).nullable().optional(),
}).strict())
export const planningGapQuerySchema = z.object({
  scope: z.object({
    types: z.array(z.enum(['TASK', 'BUG'])).min(1).max(2).nullable().optional(),
    statuses: z.array(z.enum(['NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IN_HOMOLOGATION', 'BLOCKED', 'DONE', 'CANCELLED', 'ARCHIVED'])).min(1).max(7).nullable().optional(),
    moduleId: z.string().min(1).max(128).nullable().optional(),
    assignee: z.string().min(1).max(200).nullable().optional(),
    includeArchived: z.boolean().nullable().optional(),
  }).strict().nullable().optional(),
  where: planningGapNodeSchema,
  limit: z.number().int().min(1).max(100).optional(),
  cursor: z.string().min(1).max(500).nullable().optional(),
  resultId: z.string().min(1).max(100).nullable().optional(),
  referenceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  timeZone: z.string().min(1).max(100).nullable().optional(),
}).strict()

const openApiSchemaMap = {
  LoginRequest: loginSchema,
  CreateProjectRequest: createProjectSchema,
  UpdateProjectRequest: updateProjectSchema,
  CreateItemRequest: createItemSchema,
  UpdateItemRequest: updateItemSchema,
  BatchUpdateRequest: batchUpdateSchema,
  BatchRequest: batchSchema,
  ChecklistRequest: checklistSchema,
  ChecklistItemRequest: checklistItemSchema,
  ColumnRequest: columnSchema,
  SprintRequest: sprintSchema,
  TagRequest: tagSchema,
  VersionRequest: versionSchema,
  CreateUserRequest: createUserSchema,
  PreferencesRequest: preferencesSchema,
  ChangePasswordRequest: changePasswordSchema,
  ApiKeyRequest: userApiKeySchema,
} as const

export function openApiDocument() {
  return {
    openapi: '3.1.0',
    info: { title: 'Azy Board API', version: '1.0.0' },
    paths: {},
    components: { schemas: Object.fromEntries(Object.entries(openApiSchemaMap).map(([name, schema]) => [name, z.toJSONSchema(schema)])) },
  }
}

// Expõe a primeira mensagem de validação (ex.: política de senha) sem vazar
// detalhes internos e mantendo o envelope único de erro.
function validationErrorBody(error: z.ZodError) {
  const issues = error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }))
  const message = issues[0]?.message ?? 'Corpo da requisição inválido'
  return { error: message, code: 'INVALID_REQUEST', retryable: false, details: { issues } }
}

export async function parseJson<T extends Schema>(c: Context, schema: T): Promise<{ ok: true; data: z.output<T> } | { ok: false; response: Response }> {
  let body: unknown
  try {
    body = await c.req.json()
  } catch {
    return { ok: false, response: c.json({ error: 'JSON inválido', code: 'INVALID_REQUEST', retryable: false }, 400) }
  }
  const result = schema.safeParse(body)
  if (!result.success) return { ok: false, response: c.json(validationErrorBody(result.error), 400) }
  return { ok: true, data: result.data }
}

export async function parseOptionalJson<T extends Schema>(c: Context, schema: T): Promise<{ ok: true; data: z.output<T> } | { ok: false; response: Response }> {
  let body: unknown = {}
  try {
    const raw = await c.req.text()
    if (raw.trim()) body = JSON.parse(raw)
  } catch {
    return { ok: false, response: c.json({ error: 'JSON inválido', code: 'INVALID_REQUEST', retryable: false }, 400) }
  }
  const result = schema.safeParse(body)
  if (!result.success) return { ok: false, response: c.json(validationErrorBody(result.error), 400) }
  return { ok: true, data: result.data }
}
