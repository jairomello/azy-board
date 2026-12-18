import { sqliteTable, text, integer, real, blob, index, uniqueIndex, primaryKey, foreignKey, check } from 'drizzle-orm/sqlite-core'
import { relations, sql } from 'drizzle-orm'

// [DB-SWAP] Ao migrar para PostgreSQL, trocar importações para 'drizzle-orm/pg-core'
// e substituir 'text' por 'uuid' nos campos de ID, 'integer' por 'serial' onde aplicável

// Default de timestamp avaliado a cada INSERT pelo próprio banco, em UTC ISO
// (YYYY-MM-DDTHH:MM:SS.SSSZ). Evita congelar o instante em que o módulo/schema
// foi carregado e cobre também inserts SQL diretos.
// [DB-SWAP] Em PostgreSQL, trocar por `TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP`.
const defaultNowIso = () => sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`

// Metadados da instalação, não dados de negócio: guardam o perfil imutável e
// ligam o banco ao marcador no volume persistente (SIMPLE/ADVANCED).
// [DB-SWAP] Recriar esta tabela na migration PostgreSQL; não importar o DDL SQLite.
export const installationMetadata = sqliteTable('installation_metadata', {
  id: integer('id').primaryKey(),
  instanceId: text('instance_id').notNull(),
  profile: text('profile', { enum: ['SIMPLE', 'ADVANCED'] }).notNull(),
  databaseFingerprint: text('database_fingerprint').notNull(),
  schemaRevision: integer('schema_revision').notNull(),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  singleton: check('installation_metadata_singleton_check', sql`${table.id} = 1`),
  profileCheck: check('installation_metadata_profile_check', sql`${table.profile} IN ('SIMPLE','ADVANCED')`),
  schemaRevisionCheck: check('installation_metadata_revision_check', sql`${table.schemaRevision} >= 1`),
}))

// ---------------------------------------------------------------------------
// TENANTS — raiz do isolamento multi-tenant
// [TENANT] Toda entidade de negócio tem FK para esta tabela
// ---------------------------------------------------------------------------
export const tenants = sqliteTable('tenants', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
})

// ---------------------------------------------------------------------------
// USERS
// [TENANT] tenant_id isola usuários por cliente
// ---------------------------------------------------------------------------
export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  email: text('email').notNull(),
  passwordHash: text('password_hash').notNull(),
  // [TENANT] Identidade externa vinculada (login integrado Microsoft/Google).
  // Nullable: usuários locais não possuem vínculo. Par (idp, subject) é único.
  externalIdp: text('external_idp', { enum: ['MICROSOFT', 'GOOGLE'] }),
  externalSubject: text('external_subject'),
  name: text('name').notNull(),
  // [TENANT] Grupo global é interpretado dentro do tenant da sessão.
  globalGroup: text('global_group', { enum: ['TEAM_MEMBER', 'MANAGER', 'ADMIN', 'ROOT'] }).notNull().default('TEAM_MEMBER'),
  avatarUrl: text('avatar_url'),
  theme: text('theme', { enum: ['light', 'dark'] }).notNull().default('light'),
  lightShellTheme: text('light_shell_theme', {
    enum: ['petroleum', 'ocean', 'emerald', 'graphite', 'classic', 'ruby', 'amber', 'amethyst', 'rose', 'silver'],
  }).notNull().default('petroleum'),
  language: text('language', { enum: ['pt-BR', 'en', 'es'] }).notNull().default('pt-BR'),
  // Fuso IANA do usuário para janela comercial e boletim; null usa o default do tenant.
  timezone: text('timezone'),
  // Card T4: quando verdadeiro, o tema claro/escuro segue o horário local do dispositivo.
  autoThemeByTime: integer('auto_theme_by_time', { mode: 'boolean' }).notNull().default(false),
  // Ciclo de vida da conta: status ativo/inativo, último login humano e corte de sessões antigas.
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  lastLoginAt: text('last_login_at'),
  sessionsInvalidatedAt: text('sessions_invalidated_at'),
  // P2 — como abrir o detalhe do card (modal centralizado ou cortina lateral).
  cardOpenMode: text('card_open_mode', { enum: ['modal', 'drawer'] }).notNull().default('modal'),
  // P2 — atalhos de teclado: JSON `{ enabled, keys }` só com o que difere do
  // padrão; nulo = padrão (packages/ui-contracts/src/userPreferences.ts).
  keyboardShortcuts: text('keyboard_shortcuts'),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  // [TENANT] Habilita FKs compostas de tabelas filhas para users(tenant_id, id)
  tenantIdUnique: uniqueIndex('users_tenant_id_id_unique').on(table.tenantId, table.id),
  // Identidade global: e-mail único em todo o sistema, independente do tenant.
  // Índice por expressão sobre lower(email) garante a canonicalização no banco
  // (case-insensitive), além da normalização feita na aplicação.
  // [DB-SWAP] Em PostgreSQL: CREATE UNIQUE INDEX users_email_unique ON users (lower(email));
  emailUnique: uniqueIndex('users_email_unique').on(sql`lower(${table.email})`),
  // Par (provedor externo, subject) único quando ambos preenchidos
  externalIdentityUnique: uniqueIndex('users_external_identity_unique').on(table.externalIdp, table.externalSubject),
  // [TENANT] Valores permitidos para o grupo global
  groupCheck: check('users_global_group_check', sql`${table.globalGroup} IN ('TEAM_MEMBER','MANAGER','ADMIN','ROOT')`),
}))

// ---------------------------------------------------------------------------
// USER AVATARS — foto de perfil normalizada (256x256), separada dos anexos
// [TENANT] O BLOB fica em tabela própria para não inflar as consultas de usuário.
// [DB-SWAP] Em PostgreSQL, trocar `blob(..., { mode: 'buffer' })` por `bytea`.
// ---------------------------------------------------------------------------
export const userAvatars = sqliteTable('user_avatars', {
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  contentHash: text('content_hash').notNull(),
  data: blob('data', { mode: 'buffer' }).notNull(),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
}, (table) => ({
  // [TENANT] Um avatar por usuário, sempre escopado pelo tenant.
  pk: primaryKey({ columns: [table.tenantId, table.userId] }),
  // [TENANT] Remove o avatar junto com o usuário/tenant (cascade).
  userFk: foreignKey(() => ({ columns: [table.tenantId, table.userId], foreignColumns: [users.tenantId, users.id] })).onDelete('cascade'),
}))

// ---------------------------------------------------------------------------
// LOGIN ATTEMPTS — auditoria de autenticação e base do rate limiting de login
// Não é escopada por tenant: o login é público e ocorre antes da resolução do
// tenant. Guarda apenas e-mail canônico, IP e resultado — nunca senha ou hash.
// ---------------------------------------------------------------------------
export const loginAttempts = sqliteTable('login_attempts', {
  id: text('id').primaryKey(),
  ip: text('ip').notNull(),
  emailCanonical: text('email_canonical').notNull(),
  outcome: text('outcome', { enum: ['SUCCESS', 'FAILURE', 'THROTTLED'] }).notNull(),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  createdAtIdx: index('login_attempts_created_idx').on(table.createdAt),
  ipCreatedIdx: index('login_attempts_ip_created_idx').on(table.ip, table.createdAt),
  emailCreatedIdx: index('login_attempts_email_created_idx').on(table.emailCanonical, table.createdAt),
  outcomeCheck: check('login_attempts_outcome_check', sql`${table.outcome} IN ('SUCCESS','FAILURE','THROTTLED')`),
}))

// ---------------------------------------------------------------------------
// API KEYS — para agentes de IA
// [TENANT] API Key sempre vinculada a um tenant e a um owner humano
// ---------------------------------------------------------------------------
export const apiKeys = sqliteTable('api_keys', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  ownerId: text('owner_id').notNull().references(() => users.id),
  name: text('name').notNull(),
  keyHash: text('key_hash').notNull().unique(),
  aiModelName: text('ai_model_name'),
  // [TENANT] Escopos opcionais limitam a chave a projetos do mesmo tenant.
  projectScope: text('project_scope'),
  permissionScope: text('permission_scope'),
  expiresAt: text('expires_at'),
  revokedAt: text('revoked_at'),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
  lastUsedAt: text('last_used_at'),
}, (table) => ({
  tenantIdUnique: uniqueIndex('api_keys_tenant_id_id_unique').on(table.tenantId, table.id),
  ownerFk: foreignKey(() => ({ columns: [table.tenantId, table.ownerId], foreignColumns: [users.tenantId, users.id] })),
}))

// ---------------------------------------------------------------------------
// OAUTH DO MCP — authorization server próprio do MCP remoto (change mcp-oauth)
// Clientes são públicos e globais (registro dinâmico); o tenant vem do usuário
// que aprova o consentimento. Codes e tokens são guardados só como hash.
// ---------------------------------------------------------------------------
export const oauthClients = sqliteTable('oauth_clients', {
  id: text('id').primaryKey(),
  clientName: text('client_name').notNull(),
  // JSON: lista de redirect_uris registrados (comparação exata).
  redirectUris: text('redirect_uris').notNull(),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
})

export const oauthAuthorizationCodes = sqliteTable('oauth_authorization_codes', {
  codeHash: text('code_hash').primaryKey(),
  clientId: text('client_id').notNull().references(() => oauthClients.id),
  tenantId: text('tenant_id').notNull(),
  userId: text('user_id').notNull(),
  redirectUri: text('redirect_uri').notNull(),
  codeChallenge: text('code_challenge').notNull(),
  scope: text('scope').notNull(),
  resource: text('resource').notNull(),
  projectId: text('project_id'),
  expiresAt: text('expires_at').notNull(),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  userFk: foreignKey(() => ({ columns: [table.tenantId, table.userId], foreignColumns: [users.tenantId, users.id] })),
}))

export const oauthGrants = sqliteTable('oauth_grants', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  userId: text('user_id').notNull(),
  clientId: text('client_id').notNull().references(() => oauthClients.id),
  // Cópia do nome do app no momento do consentimento (badge e lista de conexões).
  clientName: text('client_name').notNull(),
  scope: text('scope').notNull(),
  resource: text('resource').notNull(),
  projectId: text('project_id'),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
  lastUsedAt: text('last_used_at'),
  revokedAt: text('revoked_at'),
}, (table) => ({
  userFk: foreignKey(() => ({ columns: [table.tenantId, table.userId], foreignColumns: [users.tenantId, users.id] })),
  userIdx: index('oauth_grants_tenant_user_idx').on(table.tenantId, table.userId),
}))

export const oauthTokens = sqliteTable('oauth_tokens', {
  tokenHash: text('token_hash').primaryKey(),
  grantId: text('grant_id').notNull().references(() => oauthGrants.id),
  kind: text('kind', { enum: ['ACCESS', 'REFRESH'] }).notNull(),
  expiresAt: text('expires_at').notNull(),
  // Refresh já trocado (rotação); reapresentação fora da tolerância revoga o grant.
  usedAt: text('used_at'),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  grantIdx: index('oauth_tokens_grant_idx').on(table.grantId),
  kindCheck: check('oauth_tokens_kind_check', sql`${table.kind} IN ('ACCESS','REFRESH')`),
}))

// ---------------------------------------------------------------------------
// AZY AGENT — configuração e execução persistida, sempre escopada por tenant
// ---------------------------------------------------------------------------
export const assistantCredentials = sqliteTable('assistant_credentials', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  provider: text('provider', { enum: ['OPENAI', 'OPENROUTER'] }).notNull(),
  credentialMode: text('credential_mode', { enum: ['API_KEY'] }).notNull(),
  ciphertext: text('ciphertext').notNull(),
  ciphertextVersion: integer('ciphertext_version').notNull().default(1),
  keyPrefix: text('key_prefix'),
  scopesJson: text('scopes_json').notNull().default('[]'),
  expiresAt: text('expires_at'),
  revokedAt: text('revoked_at'),
  createdBy: text('created_by').notNull().references(() => users.id),
  createdAt: text('created_at').notNull(),
}, (table) => ({
  tenantIdUnique: uniqueIndex('assistant_credentials_tenant_id_id_unique').on(table.tenantId, table.id),
}))

export const assistantSettings = sqliteTable('assistant_settings', {
  tenantId: text('tenant_id').primaryKey().references(() => tenants.id, { onDelete: 'cascade' }),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(false),
  provider: text('provider', { enum: ['OPENAI', 'OPENROUTER'] }),
  model: text('model'),
  credentialMode: text('credential_mode', { enum: ['API_KEY'] }),
  credentialId: text('credential_id').references(() => assistantCredentials.id),
  validationStatus: text('validation_status', { enum: ['UNVALIDATED', 'VALID', 'INVALID'] }).notNull().default('UNVALIDATED'),
  validatedAt: text('validated_at'),
  requestsPerMinute: integer('requests_per_minute').notNull().default(10),
  maxActivePerUser: integer('max_active_per_user').notNull().default(1),
  maxActivePerTenant: integer('max_active_per_tenant').notNull().default(3),
  dailyBudgetMicros: integer('daily_budget_micros').notNull().default(100_000),
  tenantDailyBudgetMicros: integer('tenant_daily_budget_micros').notNull().default(1_000_000),
  maxSteps: integer('max_steps').notNull().default(4),
  maxToolCalls: integer('max_tool_calls').notNull().default(8),
  maxInputTokens: integer('max_input_tokens').notNull().default(65_000),
  maxOutputTokens: integer('max_output_tokens').notNull().default(4_000),
  maxPayloadBytes: integer('max_payload_bytes').notNull().default(50_000),
  timeoutMs: integer('timeout_ms').notNull().default(90_000),
  updatedAt: text('updated_at').notNull(),
})

export const assistantModelConfigs = sqliteTable('assistant_model_configs', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  provider: text('provider', { enum: ['OPENAI', 'OPENROUTER'] }).notNull(),
  model: text('model').notNull(),
  credentialId: text('credential_id').notNull(),
  position: integer('position').notNull().default(0),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  validationStatus: text('validation_status', { enum: ['UNVALIDATED', 'VALID', 'INVALID'] }).notNull().default('UNVALIDATED'),
  validatedAt: text('validated_at'),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
}, (table) => ({
  tenantIdUnique: uniqueIndex('assistant_model_configs_tenant_id_id_unique').on(table.tenantId, table.id),
  tenantPosition: index('assistant_model_configs_tenant_position_idx').on(table.tenantId, table.position),
  providerCheck: check('assistant_model_configs_provider_check', sql`${table.provider} IN ('OPENAI','OPENROUTER')`),
  validationCheck: check('assistant_model_configs_validation_check', sql`${table.validationStatus} IN ('UNVALIDATED','VALID','INVALID')`),
  positionCheck: check('assistant_model_configs_position_check', sql`${table.position} >= 0`),
  credentialFk: foreignKey(() => ({
    columns: [table.tenantId, table.credentialId],
    foreignColumns: [assistantCredentials.tenantId, assistantCredentials.id],
  })),
}))

export const assistantConversations = sqliteTable('assistant_conversations', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id),
  projectId: text('project_id').references(() => projects.id),
  title: text('title'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  deletedAt: text('deleted_at'),
}, (table) => ({ userUpdated: index('assistant_conversations_tenant_user_updated_idx').on(table.tenantId, table.userId, table.updatedAt) }))

export const assistantMessages = sqliteTable('assistant_messages', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  conversationId: text('conversation_id').notNull().references(() => assistantConversations.id, { onDelete: 'cascade' }),
  userId: text('user_id').references(() => users.id),
  role: text('role', { enum: ['USER', 'ASSISTANT', 'SYSTEM', 'TOOL'] }).notNull(),
  content: text('content').notNull(),
  metadataJson: text('metadata_json'),
  createdAt: text('created_at').notNull(),
}, (table) => ({ conversationCreated: index('assistant_messages_tenant_conversation_created_idx').on(table.tenantId, table.conversationId, table.createdAt) }))

export const assistantRuns = sqliteTable('assistant_runs', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  conversationId: text('conversation_id').notNull().references(() => assistantConversations.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id),
  credentialId: text('credential_id').references(() => assistantCredentials.id),
  model: text('model'),
  status: text('status', { enum: ['QUEUED', 'RUNNING', 'WAITING_USER', 'WAITING_APPROVAL', 'COMPLETED', 'FAILED', 'CANCELLED', 'EXPIRED'] }).notNull().default('QUEUED'),
  idempotencyKey: text('idempotency_key'),
  currentCursor: integer('current_cursor').notNull().default(0),
  inputTokens: integer('input_tokens'),
  outputTokens: integer('output_tokens'),
  costMicros: integer('cost_micros'),
  errorCode: text('error_code'),
  executionContextJson: text('execution_context_json'),
  createdAt: text('created_at').notNull(),
  startedAt: text('started_at'),
  finishedAt: text('finished_at'),
  expiresAt: text('expires_at'),
  // Job queue: lease/claim columns for persistent worker execution
  claimedBy: text('claimed_by'),
  claimExpiresAt: text('claim_expires_at'),
  attempts: integer('attempts').notNull().default(0),
  nextAttemptAt: text('next_attempt_at'),
  cancelRequested: integer('cancel_requested', { mode: 'boolean' }).notNull().default(false),
  // [T37] Geração monotônica de lease (fencing): incrementa a cada aquisição.
  leaseGeneration: integer('lease_generation').notNull().default(0),
  // [T37] Tentativas de recuperação desde o último checkpoint confirmado
  // (budget de 3), separadas do contador histórico `attempts`.
  recoveryAttempts: integer('recovery_attempts').notNull().default(0),
}, (table) => ({
  conversationStatus: index('assistant_runs_tenant_conversation_status_idx').on(table.tenantId, table.conversationId, table.status),
  idempotency: uniqueIndex('assistant_runs_tenant_user_idempotency_unique').on(table.tenantId, table.userId, table.idempotencyKey),
  queueScan: index('agent_queue_scan_idx').on(table.status, table.nextAttemptAt),
}))

export const assistantEvents = sqliteTable('assistant_events', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  runId: text('run_id').notNull().references(() => assistantRuns.id, { onDelete: 'cascade' }),
  sequence: integer('sequence').notNull(),
  eventType: text('event_type', { enum: ['RUN_CREATED', 'RUN_STARTED', 'TEXT_DELTA', 'TOOL_STARTED', 'TOOL_COMPLETED', 'QUESTION', 'APPROVAL_REQUIRED', 'APPROVAL_DECIDED', 'RUN_FAILED', 'RUN_CANCELLED', 'RUN_COMPLETED'] }).notNull(),
  payloadJson: text('payload_json').notNull().default('{}'),
  createdAt: text('created_at').notNull(),
}, (table) => ({ runSequence: uniqueIndex('assistant_events_tenant_run_sequence_unique').on(table.tenantId, table.runId, table.sequence), runCreated: index('assistant_events_tenant_run_created_idx').on(table.tenantId, table.runId, table.createdAt) }))

export const assistantToolCalls = sqliteTable('assistant_tool_calls', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  runId: text('run_id').notNull().references(() => assistantRuns.id, { onDelete: 'cascade' }),
  toolName: text('tool_name').notNull(),
  riskLevel: text('risk_level', { enum: ['READ', 'LOW', 'MEDIUM', 'HIGH', 'DESTRUCTIVE'] }).notNull(),
  status: text('status', { enum: ['PENDING', 'WAITING_APPROVAL', 'RUNNING', 'COMPLETED', 'FAILED', 'REJECTED', 'CANCELLED'] }).notNull().default('PENDING'),
  argumentsJson: text('arguments_json').notNull().default('{}'),
  resultSummary: text('result_summary'),
  operationHash: text('operation_hash'),
  idempotencyKey: text('idempotency_key'),
  createdAt: text('created_at').notNull(),
  startedAt: text('started_at'),
  finishedAt: text('finished_at'),
}, (table) => ({ runCreated: index('assistant_tool_calls_tenant_run_created_idx').on(table.tenantId, table.runId, table.createdAt), operation: index('assistant_tool_calls_tenant_operation_hash_idx').on(table.tenantId, table.operationHash) }))

export const assistantApprovals = sqliteTable('assistant_approvals', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  runId: text('run_id').notNull().references(() => assistantRuns.id, { onDelete: 'cascade' }),
  toolCallId: text('tool_call_id').references(() => assistantToolCalls.id),
  status: text('status', { enum: ['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'CANCELLED'] }).notNull().default('PENDING'),
  previewJson: text('preview_json').notNull(),
  operationHash: text('operation_hash').notNull(),
  expiresAt: text('expires_at').notNull(),
  decidedBy: text('decided_by').references(() => users.id),
  decidedAt: text('decided_at'),
  createdAt: text('created_at').notNull(),
}, (table) => ({ pending: index('assistant_approvals_tenant_status_expiry_idx').on(table.tenantId, table.status, table.expiresAt), operation: uniqueIndex('assistant_approvals_run_operation_hash_unique').on(table.tenantId, table.runId, table.operationHash) }))

// IDEMPOTENCY — resultados de mutações repetíveis, retidos por 24 horas.
// [TENANT] owner_id e tenant_id fazem parte do escopo; payload_hash evita replay com payload diferente.
// [DB-SWAP] Em PostgreSQL, trocar o índice implícito por UNIQUE (tenant_id, owner_id, tool, idempotency_key).
export const idempotencyRecords = sqliteTable('idempotency_records', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  ownerId: text('owner_id').notNull().references(() => users.id),
  tool: text('tool').notNull(),
  idempotencyKey: text('idempotency_key').notNull(),
  // [TENANT] Sentinela de escopo: id do projeto ou '' (operação global).
  projectScope: text('project_scope').notNull().default(''),
  payloadHash: text('payload_hash').notNull(),
  responseJson: text('response_json').notNull(),
  // 'PENDING' = dados confirmados sem corpo final (retomável); 'COMMITTED' = resultado completo.
  status: text('status').notNull().default('COMMITTED'),
  createdAt: text('created_at').notNull(),
  expiresAt: text('expires_at').notNull(),
})

// [T26] Captura de leitura paginada; não participa do journal/outbox de mutações.
export const planningGapSnapshots = sqliteTable('planning_gap_snapshots', {
  resultId: text('result_id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  projectId: text('project_id').notNull(),
  actorUserId: text('actor_user_id').notNull().references(() => users.id),
  capturedAt: text('captured_at').notNull(),
  expiresAt: text('expires_at').notNull(),
  snapshotJson: text('snapshot_json').notNull(),
}, (table) => ({
  ownerLookup: index('planning_gap_snapshots_owner_idx').on(table.tenantId, table.projectId, table.actorUserId, table.resultId),
  expiry: index('planning_gap_snapshots_expiry_idx').on(table.expiresAt),
}))

// ---------------------------------------------------------------------------
// [T38] Outbox de eventos de domínio durável
// Sequência monotônica por tenant/projeto alocada no commit da mutação.
// ---------------------------------------------------------------------------
export const domainEventCounters = sqliteTable('domain_event_counters', {
  tenantId: text('tenant_id').notNull(),
  projectId: text('project_id').notNull(),
  lastSequence: integer('last_sequence').notNull().default(0),
}, (table) => ({
  pk: primaryKey({ columns: [table.tenantId, table.projectId] }),
}))

export const domainEventOutbox = sqliteTable('domain_event_outbox', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull(),
  projectId: text('project_id').notNull(),
  sequence: integer('sequence').notNull(),
  type: text('type').notNull(),
  payloadJson: text('payload_json').notNull(),
  schemaVersion: integer('schema_version').notNull().default(1),
  operationId: text('operation_id'),
  correlationId: text('correlation_id'),
  status: text('status').notNull().default('PENDING'),
  attempts: integer('attempts').notNull().default(0),
  availableAt: text('available_at').notNull(),
  leaseOwner: text('lease_owner'),
  leaseExpiresAt: text('lease_expires_at'),
  createdAt: text('created_at').notNull(),
  publishedAt: text('published_at'),
}, (table) => ({
  sequenceUnique: uniqueIndex('domain_event_outbox_tenant_project_sequence_unique').on(table.tenantId, table.projectId, table.sequence),
  pendingIdx: index('domain_event_outbox_pending_idx').on(table.status, table.availableAt),
}))

// ---------------------------------------------------------------------------
// PROJECTS
// [TENANT] Projetos completamente isolados por tenant
// ---------------------------------------------------------------------------
export const projects = sqliteTable('projects', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  name: text('name').notNull(),
  description: text('description'),
  // [TENANT] O modo pertence ao projeto e é compartilhado por todos os membros do tenant.
  boardMode: text('board_mode', { enum: ['HIERARCHICAL', 'SIMPLE'] }).notNull().default('HIERARCHICAL'),
  // [TENANT] A STORY fixa sempre pertence ao mesmo projeto/tenant; a validação ocorre no serviço de conversão.
  simpleStoryId: text('simple_story_id'),
  // [TENANT] T61 — opções independentes de ocultar módulos/épicos em projetos
  // HIERARCHICAL (recolhidos a um item único). Ignoradas em SIMPLE.
  hideModules: integer('hide_modules', { mode: 'boolean' }).notNull().default(false),
  hideEpics: integer('hide_epics', { mode: 'boolean' }).notNull().default(false),
  // Gerente Geral do Projeto — campo informativo, sem RBAC adicional
  managerUserId: text('manager_user_id'),
  // [TENANT] Restrito: o projeto só aparece na listagem para quem tem vínculo (membro ou gerente),
  // inclusive para ADMIN/ROOT — o filtro é sempre aplicado dentro do tenant do chamador.
  isRestricted: integer('is_restricted', { mode: 'boolean' }).notNull().default(false),
  // [TENANT] Oculto: o projeto sai das listagens por padrão e só volta com includeHidden=true,
  // também resolvido dentro do tenant do chamador.
  isHidden: integer('is_hidden', { mode: 'boolean' }).notNull().default(false),
  // [TENANT] Estado compartilhado de arquivamento, sempre consultado no tenant do projeto.
  isArchived: integer('is_archived', { mode: 'boolean' }).notNull().default(false),
  // [TENANT] Habilita data, responsável e descrição nos itens de checklist do projeto.
  // Padrão false (checklist simples); desligar preserva os valores já gravados.
  advancedChecklists: integer('advanced_checklists', { mode: 'boolean' }).notNull().default(false),
  // [TENANT] Modo do mapeamento status → coluna. LEGACY (padrão de projetos existentes):
  // cada coluna tem só o base_status. MAPPED (projetos novos): cada coluna agrupa N status
  // em `columns.statuses` e cada status fica em uma única coluna (packages/domain statusMapping.ts).
  statusMappingMode: text('status_mapping_mode', { enum: ['LEGACY', 'MAPPED'] }).notNull().default('LEGACY'),
  startDate: text('start_date'),
  plannedEndDate: text('planned_end_date'),
  plannedPoints: integer('planned_points'),
  plannedHours: real('planned_hours'),
  scope: text('scope'),
  // Aparência do projeto: `icon` é um nome do ICON_CATALOG e `color` um hex da
  // ICON_COLORS; ambos nullable (null = usar o default na apresentação).
  // [TENANT] Lidos sempre dentro do tenant do projeto; validação ocorre no serviço.
  icon: text('icon'),
  color: text('color'),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  // [TENANT] Habilita FKs compostas de tabelas filhas para projects(tenant_id, id)
  tenantIdUnique: uniqueIndex('projects_tenant_id_id_unique').on(table.tenantId, table.id),
  // [TENANT] Gerente pertence ao mesmo tenant do projeto
  managerFk: foreignKey(() => ({ columns: [table.tenantId, table.managerUserId], foreignColumns: [users.tenantId, users.id] })),
  // [DB] simple_story_id → items(tenant_id, id): FK declarada na migration 0021
  // (não declarada aqui para evitar inferência circular de tipos projects↔items)
  plannedPointsCheck: check('projects_planned_points_check', sql`${table.plannedPoints} IS NULL OR ${table.plannedPoints} >= 0`),
  plannedHoursCheck: check('projects_planned_hours_check', sql`${table.plannedHours} IS NULL OR ${table.plannedHours} >= 0`),
  plannedDatesCheck: check('projects_planned_dates_check', sql`${table.startDate} IS NULL OR ${table.plannedEndDate} IS NULL OR ${table.plannedEndDate} >= ${table.startDate}`),
}))

// ---------------------------------------------------------------------------
// SQUADS
// [TENANT] Squad pertence a um projeto que pertence a um tenant
// ---------------------------------------------------------------------------
export const squads = sqliteTable('squads', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  projectId: text('project_id').notNull(),
  name: text('name').notNull(),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  tenantIdUnique: uniqueIndex('squads_tenant_id_id_unique').on(table.tenantId, table.id),
  projectFk: foreignKey(() => ({ columns: [table.tenantId, table.projectId], foreignColumns: [projects.tenantId, projects.id] })),
}))

// ---------------------------------------------------------------------------
// PROJECT_COST_CENTERS — centros de custo por projeto
//
// Cada projeto pode ter N centros de custo identificados por código único.
// Usados para rastreabilidade financeira em tasks/subtasks/bugs.
//
// [TENANT] tenant_id obrigatório em toda query
// [DB-SWAP] sort_order integer; em PostgreSQL considerar SEQUENCE para auto-order
// ---------------------------------------------------------------------------
export const projectCostCenters = sqliteTable('project_cost_centers', {
  id: text('id').primaryKey(),
  // [TENANT] Isolamento cross-tenant obrigatório
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  projectId: text('project_id').notNull().references(() => projects.id),
  code: text('code', { length: 20 }).notNull(),
  description: text('description', { length: 200 }),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  tenantIdUnique: uniqueIndex('project_cost_centers_tenant_id_id_unique').on(table.tenantId, table.id),
  projectFk: foreignKey(() => ({ columns: [table.tenantId, table.projectId], foreignColumns: [projects.tenantId, projects.id] })),
  sortOrderCheck: check('project_cost_centers_sort_order_check', sql`${table.sortOrder} >= 0`),
}))

// ---------------------------------------------------------------------------
// MEMBERSHIPS — usuários em projetos com perfil RBAC
// ---------------------------------------------------------------------------
export const memberships = sqliteTable('memberships', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  userId: text('user_id').notNull(),
  projectId: text('project_id').notNull(),
  squadId: text('squad_id'),
  role: text('role', { enum: ['ADMIN', 'MEMBER', 'VIEWER'] }).notNull().default('MEMBER'),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  // [TENANT] Um usuário só pode ter um vínculo por projeto dentro do tenant
  uniqueMember: uniqueIndex('memberships_tenant_project_user_unique').on(table.tenantId, table.projectId, table.userId),
  userFk: foreignKey(() => ({ columns: [table.tenantId, table.userId], foreignColumns: [users.tenantId, users.id] })),
  projectFk: foreignKey(() => ({ columns: [table.tenantId, table.projectId], foreignColumns: [projects.tenantId, projects.id] })),
  squadFk: foreignKey(() => ({ columns: [table.tenantId, table.squadId], foreignColumns: [squads.tenantId, squads.id] })),
}))

// ---------------------------------------------------------------------------
// MODULES — segundo nível da hierarquia (Project → Module)
// [TENANT] Módulo isolado por tenant
// ---------------------------------------------------------------------------
export const modules = sqliteTable('modules', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  projectId: text('project_id').notNull(),
  name: text('name').notNull(),
  description: text('description'),
  position: integer('position').notNull().default(0),
}, (table) => ({
  tenantIdUnique: uniqueIndex('modules_tenant_id_id_unique').on(table.tenantId, table.id),
  projectFk: foreignKey(() => ({ columns: [table.tenantId, table.projectId], foreignColumns: [projects.tenantId, projects.id] })),
  positionCheck: check('modules_position_check', sql`${table.position} >= 0`),
}))

// ---------------------------------------------------------------------------
// COLUMNS — colunas do Kanban com mapeamento de status base
// [TENANT] Coluna pertence a projeto de um tenant
// ---------------------------------------------------------------------------
export const columns = sqliteTable('columns', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  projectId: text('project_id').notNull(),
  name: text('name').notNull(),
  baseStatus: text('base_status', {
    enum: ['NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IN_HOMOLOGATION', 'BLOCKED', 'DONE', 'CANCELLED'],
  }).notNull().default('NOT_STARTED'),
  // Peso de avanço da coluna (0–100). Nulo = derivado do baseStatus e da posição
  // entre as colunas do mesmo status (ver packages/domain progress.ts). A faixa é
  // validada na API; o SQLite não aceita adicionar CHECK por ALTER TABLE.
  progressWeight: integer('progress_weight'),
  // Status aceitos pela coluna no modo MAPPED, em JSON (array; o primeiro é o padrão e
  // espelha base_status). Nulo = coluna clássica (LEGACY), que aceita só o base_status.
  // A unicidade "um status, uma coluna" é garantida na API, na mesma transação que grava
  // o mapeamento inteiro do projeto.
  statuses: text('statuses'),
  position: integer('position').notNull().default(0),
}, (table) => ({
  tenantIdUnique: uniqueIndex('columns_tenant_id_id_unique').on(table.tenantId, table.id),
  projectFk: foreignKey(() => ({ columns: [table.tenantId, table.projectId], foreignColumns: [projects.tenantId, projects.id] })),
  positionCheck: check('columns_position_check', sql`${table.position} >= 0`),
}))

// ---------------------------------------------------------------------------
// SPRINTS
// [TENANT] Sprint pertence a projeto de um tenant
// ---------------------------------------------------------------------------
export const sprints = sqliteTable('sprints', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  projectId: text('project_id').notNull(),
  name: text('name').notNull(),
  status: text('status', { enum: ['PROPOSED', 'OPEN', 'CLOSED'] }).notNull().default('PROPOSED'),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  tenantIdUnique: uniqueIndex('sprints_tenant_id_id_unique').on(table.tenantId, table.id),
  projectFk: foreignKey(() => ({ columns: [table.tenantId, table.projectId], foreignColumns: [projects.tenantId, projects.id] })),
  datesCheck: check('sprints_dates_check', sql`${table.endDate} >= ${table.startDate}`),
}))

// ---------------------------------------------------------------------------
// ITEMS — entidade unificada: EPIC, STORY, TASK, BUG (e subtasks via parentId)
//
// Hierarquia:
//   EPIC  → parentId = null, moduleId obrigatório
//   STORY → parentId aponta para EPIC
//   TASK/BUG → parentId aponta para STORY, TASK ou BUG
//
// Leaf Rule: apenas TASK/BUG sem filhos aparecem como cards móveis no Kanban
//
// Campos esparsos (nullable por tipo):
//   moduleId, persona, goal, benefit, acceptanceCriteria, notes → relevantes para EPIC/STORY
//   columnId, priority, assigneeId, points → relevantes para TASK/BUG
//
// [TENANT] Toda query em items deve incluir tenantId
// [DB-SWAP] ancestryPath é JSON; ao migrar para PostgreSQL considerar jsonb
// ---------------------------------------------------------------------------
export const items = sqliteTable('items', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  projectId: text('project_id').notNull(),
  // Discriminante de tipo — determina modal, campos exibidos e regras de hierarquia
  // EXTERNAL = dependência externa (trabalho de terceiros/outra equipe)
  type: text('type', {
    enum: ['EPIC', 'STORY', 'TASK', 'BUG', 'EXTERNAL'],
  }).notNull().default('TASK'),
  // Identificador visual sequencial por tipo e projeto (ex: E1, S1, T1, B3)
  sequenceCode: text('sequence_code'),
  // Auto-referência para hierarquia (STORY → EPIC, TASK → STORY, subtask → TASK/BUG)
  parentId: text('parent_id'),
  // [TENANT] moduleId obrigatório para EPIC; null para demais tipos
  moduleId: text('module_id'),
  // Campos de coluna — relevantes para TASK e BUG (leaf rule)
  columnId: text('column_id'),
  // Caminho desnormalizado de ancestrais [{ id, title, type }] para breadcrumb O(1)
  ancestryPath: text('ancestry_path').notNull().default('[]'),
  title: text('title').notNull(),
  description: text('description'),
  // Campos ágeis de STORY (persona/goal/benefit = Como / Eu quero / Para que)
  persona: text('persona'),
  goal: text('goal'),
  benefit: text('benefit'),
  acceptanceCriteria: text('acceptance_criteria'),
  notes: text('notes'),
  // Campos operacionais de TASK/BUG
  // [DB-SWAP] ARCHIVED adicionado ao enum; em PostgreSQL usar ALTER TYPE ... ADD VALUE
  status: text('status', {
    enum: ['NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IN_HOMOLOGATION', 'BLOCKED', 'DONE', 'CANCELLED', 'ARCHIVED'],
  }).notNull().default('NOT_STARTED'),
  // Status anterior ao arquivamento — permite restauração fiel ao estado original
  statusBeforeArchive: text('status_before_archive', {
    enum: ['NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IN_HOMOLOGATION', 'BLOCKED', 'DONE', 'CANCELLED'],
  }),
  // Centro de custo associado ao item — nullable; auto-preenchido server-side na criação
  // [TENANT] tenant_id já cobre isolamento; costCenterId pertence ao mesmo projeto
  costCenterId: text('cost_center_id'),
  priority: text('priority', {
    enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'],
  }).notNull().default('MEDIUM'),
  points: integer('points'),
  // Consumo de tokens de IA na implementação do card (opcional). O total é
  // sempre derivado da soma e nunca persistido como valor independente.
  tokensInput: integer('tokens_input'),
  tokensOutput: integer('tokens_output'),
  assigneeId: text('assignee_id'),
  assigneeApiKeyId: text('assignee_api_key_id'),
  // Conexão OAuth do MCP que assumiu o card (badge de IA com o nome do app).
  assigneeOauthGrantId: text('assignee_oauth_grant_id'),
  blockedReason: text('blocked_reason'),
  position: integer('position').notNull().default(0),
  startDate: text('start_date'),
  dueDate: text('due_date'),
  // [TENANT] Metadados de rastreio do tracker: chave externa informativa
  // (planilha/Jira) e responsável externo sem conta.
  externalSource: text('external_source'),
  externalRef: text('external_ref'),
  assigneeLabel: text('assignee_label'),
  // Datas realizadas, separadas das datas previstas acima.
  actualStartDate: text('actual_start_date'),
  actualDueDate: text('actual_due_date'),
  // Autor original (quem criou) — distinto do assignee (quem executa)
  authorId: text('author_id'),
  // Versão de entrega prevista — opcional
  versionId: text('version_id'),
  // Aparência do item: `icon` é um nome do ICON_CATALOG e `color` um hex da
  // ICON_COLORS; ambos nullable (null = usar o default na apresentação).
  // [TENANT] Lidos sempre dentro do tenant do item; validação ocorre no serviço.
  icon: text('icon'),
  color: text('color'),
  // Quando o item entrou em DONE (change concluidas-recentes). Mantido por trigger
  // (migration 0060): grava ao entrar em DONE, limpa ao sair, preserva no arquivamento.
  // [DB-SWAP] Em PostgreSQL o trigger equivalente está em postgres/migrations/0035.
  completedAt: text('completed_at'),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
}, (table) => ({
  // [TENANT] Habilita FKs compostas (inclusive a auto-FK de hierarquia)
  tenantIdUnique: uniqueIndex('items_tenant_id_id_unique').on(table.tenantId, table.id),
  hierarchyLookup: index('items_tenant_project_parent_idx').on(table.tenantId, table.projectId, table.parentId),
  // [T57] Janelas de última alteração filtram por (tenant, projeto, updated_at)
  updatedLookup: index('items_tenant_project_updated_idx').on(table.tenantId, table.projectId, table.updatedAt),
  projectFk: foreignKey(() => ({ columns: [table.tenantId, table.projectId], foreignColumns: [projects.tenantId, projects.id] })),
  moduleFk: foreignKey(() => ({ columns: [table.tenantId, table.moduleId], foreignColumns: [modules.tenantId, modules.id] })),
  columnFk: foreignKey(() => ({ columns: [table.tenantId, table.columnId], foreignColumns: [columns.tenantId, columns.id] })),
  assigneeFk: foreignKey(() => ({ columns: [table.tenantId, table.assigneeId], foreignColumns: [users.tenantId, users.id] })),
  authorFk: foreignKey(() => ({ columns: [table.tenantId, table.authorId], foreignColumns: [users.tenantId, users.id] })),
  assigneeApiKeyFk: foreignKey(() => ({ columns: [table.tenantId, table.assigneeApiKeyId], foreignColumns: [apiKeys.tenantId, apiKeys.id] })),
  costCenterFk: foreignKey(() => ({ columns: [table.tenantId, table.costCenterId], foreignColumns: [projectCostCenters.tenantId, projectCostCenters.id] })),
  versionFk: foreignKey(() => ({ columns: [table.tenantId, table.versionId], foreignColumns: [projectVersions.tenantId, projectVersions.id] })),
  // [DB] parent_id → items(tenant_id, id): FK composta auto-referenciada declarada na
  // migration 0021 (não declarada aqui para evitar inferência circular de tipos)
  pointsCheck: check('items_points_check', sql`${table.points} IS NULL OR ${table.points} >= 0`),
  tokensInputCheck: check('items_tokens_input_check', sql`${table.tokensInput} IS NULL OR ${table.tokensInput} >= 0`),
  tokensOutputCheck: check('items_tokens_output_check', sql`${table.tokensOutput} IS NULL OR ${table.tokensOutput} >= 0`),
  positionCheck: check('items_position_check', sql`${table.position} >= 0`),
  datesCheck: check('items_dates_check', sql`${table.startDate} IS NULL OR ${table.dueDate} IS NULL OR ${table.dueDate} >= ${table.startDate}`),
  typeCheck: check('items_type_check', sql`${table.type} IN ('EPIC','STORY','TASK','BUG','EXTERNAL')`),
}))

// ---------------------------------------------------------------------------
// PROJECT_VERSIONS — versões de entrega do projeto
//
// Permite associar épicos, histórias, tasks e bugs a uma versão prevista de entrega.
//
// [TENANT] tenant_id obrigatório em toda query
// [DB-SWAP] status como TEXT CHECK; em PostgreSQL pode usar ENUM nativo
// ---------------------------------------------------------------------------
export const projectVersions = sqliteTable('project_versions', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  projectId: text('project_id').notNull(),
  name: text('name').notNull(),
  releaseDate: text('release_date'),
  description: text('description'),
  status: text('status', { enum: ['PLANNED', 'IN_DEV', 'RELEASED', 'CANCELLED'] }).notNull().default('PLANNED'),
  position: integer('position').notNull().default(0),
  createdAt: text('created_at').notNull(),
}, (table) => ({
  tenantIdUnique: uniqueIndex('project_versions_tenant_id_id_unique').on(table.tenantId, table.id),
  projectFk: foreignKey(() => ({ columns: [table.tenantId, table.projectId], foreignColumns: [projects.tenantId, projects.id] })),
  positionCheck: check('project_versions_position_check', sql`${table.position} >= 0`),
}))

// ---------------------------------------------------------------------------
// EXPORT_MAPPINGS — mapeamentos de campos salvos por projeto
//
// Guarda o mapeamento "campo da ferramenta → coluna do arquivo" usado na
// exportação dinâmica. `fields_json` é um array de { source, target } validado
// contra o catálogo de @azy-board/domain; o adapter apenas persiste o JSON.
// [TENANT] Toda leitura/escrita inclui tenant_id e project_id.
// ---------------------------------------------------------------------------
// E5 — integração de entrada do Teams por projeto (token público + segredo).
export const projectIntegrations = sqliteTable('project_integrations', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  projectId: text('project_id').notNull(),
  kind: text('kind').notNull(),
  publicToken: text('public_token').notNull(),
  teamsSecret: text('teams_secret').notNull(),
  defaultType: text('default_type').notNull().default('TASK'),
  defaultColumnId: text('default_column_id'),
  parentItemId: text('parent_item_id'),
  moduleId: text('module_id'),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  createdBy: text('created_by'),
  createdByEmail: text('created_by_email'),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
}, (table) => ({
  tokenUnique: uniqueIndex('project_integrations_token_unique').on(table.publicToken),
  projectKindUnique: uniqueIndex('project_integrations_project_kind_unique').on(table.tenantId, table.projectId, table.kind),
}))

// Mensagens recebidas do Teams: dedup por (integração, id da mensagem).
export const integrationMessages = sqliteTable('integration_messages', {
  id: text('id').primaryKey(),
  integrationId: text('integration_id').notNull().references(() => projectIntegrations.id),
  tenantId: text('tenant_id').notNull(),
  projectId: text('project_id').notNull(),
  teamsMessageId: text('teams_message_id').notNull(),
  status: text('status').notNull(),
  itemId: text('item_id'),
  error: text('error'),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  dedup: uniqueIndex('integration_messages_dedup_unique').on(table.integrationId, table.teamsMessageId),
  projectCreated: index('integration_messages_project_created_idx').on(table.tenantId, table.projectId, table.createdAt),
}))

export const exportMappings = sqliteTable('export_mappings', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  projectId: text('project_id').notNull(),
  name: text('name').notNull(),
  fieldsJson: text('fields_json').notNull(),
  createdBy: text('created_by'),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
}, (table) => ({
  tenantIdUnique: uniqueIndex('export_mappings_tenant_id_id_unique').on(table.tenantId, table.id),
  // Nome único por projeto: salvar de novo com o mesmo nome é uma atualização
  // explícita, nunca uma duplicata silenciosa.
  nameUnique: uniqueIndex('export_mappings_tenant_project_name_unique').on(table.tenantId, table.projectId, table.name),
  projectFk: foreignKey(() => ({ columns: [table.tenantId, table.projectId], foreignColumns: [projects.tenantId, projects.id] })),
}))

// ---------------------------------------------------------------------------
// ITEM_LOGS — histórico de atividades de cada item (auto + manual)
//
// type 'auto'   → gerado pelo sistema em edições/movimentações; não editável
// type 'manual' → inserido por humanos com progresso livre + horas trabalhadas
//
// [TENANT] tenant_id obrigatório em toda query
// [DB-SWAP] type como TEXT CHECK; em PostgreSQL pode usar ENUM nativo
// ---------------------------------------------------------------------------
export const itemLogs = sqliteTable('item_logs', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  itemId: text('item_id').notNull(),
  authorId: text('author_id'),
  type: text('type', { enum: ['auto', 'manual'] }).notNull(),
  actorType: text('actor_type', { enum: ['HUMAN', 'AGENT', 'SYSTEM', 'UNKNOWN'] }).notNull().default('UNKNOWN'),
  actorLabel: text('actor_label'),
  source: text('source', { enum: ['REST', 'MCP', 'SYSTEM', 'UNKNOWN'] }).notNull().default('UNKNOWN'),
  activity: text('activity').notNull(),
  durationMin: integer('duration_min'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => ({
  itemTypeDateIdx: index('item_logs_tenant_item_type_date_idx').on(table.tenantId, table.itemId, table.type, table.createdAt),
  tenantCreatedIdx: index('item_logs_tenant_created_idx').on(table.tenantId, table.type, table.createdAt, table.id),
  itemFk: foreignKey(() => ({ columns: [table.tenantId, table.itemId], foreignColumns: [items.tenantId, items.id] })),
  authorFk: foreignKey(() => ({ columns: [table.tenantId, table.authorId], foreignColumns: [users.tenantId, users.id] })),
  durationCheck: check('item_logs_duration_check', sql`${table.durationMin} IS NULL OR ${table.durationMin} >= 0`),
}))

// ---------------------------------------------------------------------------
// ITEM_COMMENTS — comentários e respostas em thread (profundidade 2)
//
// [TENANT] tenant_id obrigatório em toda query
// [DB-SWAP] type como TEXT CHECK; em PostgreSQL pode usar ENUM nativo
// ---------------------------------------------------------------------------
export const itemComments = sqliteTable('item_comments', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId: text('project_id').notNull(),
  itemId: text('item_id').notNull(),
  parentId: text('parent_id'),
  authorId: text('author_id').notNull(),
  body: text('body').notNull(),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
  editedAt: text('edited_at'),
}, (table) => ({
  tenantIdUnique: uniqueIndex('item_comments_tenant_id_id_unique').on(table.tenantId, table.id),
  itemParentCreatedIdx: index('item_comments_tenant_item_parent_created_idx').on(table.tenantId, table.itemId, table.parentId, table.createdAt),
  projectFk: foreignKey(() => ({ columns: [table.tenantId, table.projectId], foreignColumns: [projects.tenantId, projects.id] })).onDelete('cascade'),
  itemFk: foreignKey(() => ({ columns: [table.tenantId, table.itemId], foreignColumns: [items.tenantId, items.id] })).onDelete('cascade'),
  authorFk: foreignKey(() => ({ columns: [table.tenantId, table.authorId], foreignColumns: [users.tenantId, users.id] })).onDelete('cascade'),
  // [DB-SWAP] A FK composta auto-referencial (tenant_id, parent_id) → item_comments(tenant_id, id)
  // é criada na migration SQL; declarar aqui introduz ciclo de inferência no drizzle-core.
}))

export const itemCommentLikes = sqliteTable('item_comment_likes', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  commentId: text('comment_id').notNull(),
  userId: text('user_id').notNull(),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  likeUnique: uniqueIndex('item_comment_likes_tenant_comment_user_unique').on(table.tenantId, table.commentId, table.userId),
  commentIdx: index('item_comment_likes_tenant_comment_idx').on(table.tenantId, table.commentId),
  commentFk: foreignKey(() => ({ columns: [table.tenantId, table.commentId], foreignColumns: [itemComments.tenantId, itemComments.id] })).onDelete('cascade'),
  userFk: foreignKey(() => ({ columns: [table.tenantId, table.userId], foreignColumns: [users.tenantId, users.id] })).onDelete('cascade'),
}))

// ---------------------------------------------------------------------------
// TAGS — etiquetas dinâmicas por projeto
// [TENANT] Tags pertencem a projeto de um tenant
// ---------------------------------------------------------------------------
export const tags = sqliteTable('tags', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  projectId: text('project_id').notNull(),
  name: text('name').notNull(),
  color: text('color').notNull().default('#6366f1'),
}, (table) => ({
  tenantIdUnique: uniqueIndex('tags_tenant_id_id_unique').on(table.tenantId, table.id),
  projectFk: foreignKey(() => ({ columns: [table.tenantId, table.projectId], foreignColumns: [projects.tenantId, projects.id] })),
}))

// ---------------------------------------------------------------------------
// ITEM_TAGS — relação N:N items ↔ tags
// [TENANT] tenant_id no próprio vínculo impede associações cross-tenant
// ---------------------------------------------------------------------------
export const itemTags = sqliteTable('item_tags', {
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  itemId: text('item_id').notNull(),
  tagId: text('tag_id').notNull(),
}, (table) => ({
  pk: primaryKey({ columns: [table.itemId, table.tagId] }),
  itemFk: foreignKey(() => ({ columns: [table.tenantId, table.itemId], foreignColumns: [items.tenantId, items.id] })),
  tagFk: foreignKey(() => ({ columns: [table.tenantId, table.tagId], foreignColumns: [tags.tenantId, tags.id] })),
}))

// ---------------------------------------------------------------------------
// ITEM_SPRINTS — relação N:N items ↔ sprints
// ---------------------------------------------------------------------------
export const itemSprints = sqliteTable('item_sprints', {
  // [TENANT] tenant_id no próprio vínculo impede associações cross-tenant
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  itemId: text('item_id').notNull(),
  sprintId: text('sprint_id').notNull(),
}, (table) => ({
  pairUnique: uniqueIndex('item_sprints_item_sprint_unique').on(table.itemId, table.sprintId),
  itemFk: foreignKey(() => ({ columns: [table.tenantId, table.itemId], foreignColumns: [items.tenantId, items.id] })),
  sprintFk: foreignKey(() => ({ columns: [table.tenantId, table.sprintId], foreignColumns: [sprints.tenantId, sprints.id] })),
}))

// ---------------------------------------------------------------------------
// ANALYTICS — histórico mínimo append-only do Dashboard
// [TENANT] Toda linha é escopada por tenant e projeto.
// [DB-SWAP] JSON TEXT deve ser jsonb e os índices devem usar UUID no PostgreSQL.
// ---------------------------------------------------------------------------
export const projectAnalyticsCoverage = sqliteTable('project_analytics_coverage', {
  projectId: text('project_id').primaryKey().references(() => projects.id, { onDelete: 'cascade' }),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  coverageStartedAt: text('coverage_started_at').notNull(),
  baselineEventId: text('baseline_event_id'),
  createdAt: text('created_at').notNull(),
}, (table) => ({ tenantProject: index('coverage_tenant_project_idx').on(table.tenantId, table.projectId) }))

// Projeção histórica filtrável: um único conjunto histórico de sprint IDs por tupla evita duplicação.
export const projectAnalyticsDimensionState = sqliteTable('project_analytics_dimension_state', {
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  moduleKey: text('module_key').notNull(),
  versionKey: text('version_key').notNull(),
  sprintSetHash: text('sprint_set_hash').notNull(),
  sprintIdsJson: text('sprint_ids_json').notNull(),
  type: text('type').notNull(),
  total: integer('total').notNull().default(0),
  done: integer('done').notNull().default(0),
  points: integer('points').notNull().default(0),
  donePoints: integer('done_points').notNull().default(0),
  tokensInput: integer('tokens_input').notNull().default(0),
  tokensOutput: integer('tokens_output').notNull().default(0),
  doneTokensInput: integer('done_tokens_input').notNull().default(0),
  doneTokensOutput: integer('done_tokens_output').notNull().default(0),
}, (table) => ({
  pk: primaryKey({ columns: [table.tenantId, table.projectId, table.moduleKey, table.versionKey, table.sprintSetHash, table.sprintIdsJson, table.type] }),
  tenantProject: index('dimension_state_tenant_project_idx').on(table.tenantId, table.projectId),
}))

export const projectAnalyticsDimensionSnapshots = sqliteTable('project_analytics_dimension_snapshots', {
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  metricDate: text('metric_date').notNull(),
  moduleKey: text('module_key').notNull(),
  versionKey: text('version_key').notNull(),
  sprintSetHash: text('sprint_set_hash').notNull(),
  sprintIdsJson: text('sprint_ids_json').notNull(),
  type: text('type').notNull(),
  total: integer('total').notNull().default(0),
  done: integer('done').notNull().default(0),
  points: integer('points').notNull().default(0),
  donePoints: integer('done_points').notNull().default(0),
  tokensInput: integer('tokens_input').notNull().default(0),
  tokensOutput: integer('tokens_output').notNull().default(0),
  doneTokensInput: integer('done_tokens_input').notNull().default(0),
  doneTokensOutput: integer('done_tokens_output').notNull().default(0),
}, (table) => ({
  pk: primaryKey({ columns: [table.tenantId, table.projectId, table.metricDate, table.moduleKey, table.versionKey, table.sprintSetHash, table.sprintIdsJson, table.type] }),
  tenantProjectDate: index('dimension_snapshots_tenant_project_date_idx').on(table.tenantId, table.projectId, table.metricDate),
}))

export const projectAnalyticsDimensionItems = sqliteTable('project_analytics_dimension_items', {
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  itemId: text('item_id').notNull(),
  snapshotJson: text('snapshot_json').notNull(),
}, (table) => ({
  pk: primaryKey({ columns: [table.tenantId, table.projectId, table.itemId] }),
}))

export const projectAnalyticsDimensionMeta = sqliteTable('project_analytics_dimension_meta', {
  projectId: text('project_id').primaryKey().references(() => projects.id, { onDelete: 'cascade' }),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectionVersion: integer('projection_version').notNull(),
  status: text('status', { enum: ['BUILDING', 'READY', 'FAILED'] }).notNull(),
  lastSequence: integer('last_sequence').notNull().default(-1),
  targetSequence: integer('target_sequence'),
  updatedAt: text('updated_at').notNull(),
}, (table) => ({ tenantProject: index('dimension_meta_tenant_project_idx').on(table.tenantId, table.projectId) }))

export const itemEvents = sqliteTable('item_events', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  itemId: text('item_id'), // intencionalmente sem FK: exclusão do item preserva o histórico
  eventType: text('event_type', { enum: ['ANALYTICS_BASELINE', 'ITEM_CREATED', 'STATUS_CHANGED', 'POINTS_CHANGED', 'TYPE_CHANGED', 'SPRINT_CHANGED', 'VERSION_CHANGED', 'ITEM_REPARENTED', 'MODULE_CHANGED', 'LEAF_CHANGED', 'ITEM_ARCHIVED', 'ITEM_UNARCHIVED', 'ITEM_DELETED', 'TOKENS_CHANGED'] }).notNull(),
  occurredAt: text('occurred_at').notNull(),
  sequence: integer('sequence').notNull(),
  actorId: text('actor_id').notNull(),
  origin: text('origin').notNull(),
  correlationId: text('correlation_id').notNull(),
  beforeSnapshot: text('before_snapshot'),
  afterSnapshot: text('after_snapshot'),
}, (table) => ({
  tenantProjectDate: index('item_events_tenant_project_date_idx').on(table.tenantId, table.projectId, table.occurredAt, table.sequence, table.id),
  itemDate: index('item_events_item_date_idx').on(table.tenantId, table.projectId, table.itemId, table.occurredAt),
  transitionLookup: index('item_events_transition_lookup_idx').on(table.tenantId, table.projectId, table.itemId, table.eventType, table.occurredAt, table.sequence, table.id),
  itemOccurrence: index('item_events_item_occurrence_idx').on(table.tenantId, table.projectId, table.itemId),
  typeDate: index('item_events_type_date_idx').on(table.tenantId, table.projectId, table.eventType, table.occurredAt),
  correlationUnique: uniqueIndex('item_events_correlation_unique').on(table.tenantId, table.projectId, table.correlationId, table.eventType, table.itemId),
}))

export const sprintCycles = sqliteTable('sprint_cycles', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  sprintId: text('sprint_id').notNull().references(() => sprints.id, { onDelete: 'cascade' }),
  startedAt: text('started_at').notNull(),
  endedAt: text('ended_at'),
  endReason: text('end_reason', { enum: ['SUSPENDED', 'CLOSED'] }),
  source: text('source', { enum: ['OPENED', 'MIGRATION'] }).notNull(),
}, (table) => ({ active: index('sprint_cycles_active_idx').on(table.tenantId, table.projectId, table.sprintId, table.endedAt) }))

export const sprintCycleItems = sqliteTable('sprint_cycle_items', {
  cycleId: text('cycle_id').notNull().references(() => sprintCycles.id, { onDelete: 'cascade' }),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  itemId: text('item_id').notNull(), // histórico sem FK restritiva
  type: text('type').notNull(),
  isLeaf: integer('is_leaf', { mode: 'boolean' }).notNull(),
  points: integer('points'),
  status: text('status').notNull(),
  moduleId: text('module_id'),
  versionId: text('version_id'),
}, (table) => ({ pair: uniqueIndex('sprint_cycle_items_unique').on(table.cycleId, table.itemId) }))

// ---------------------------------------------------------------------------
// ATTACHMENTS — anexos de items
// [TENANT] Anexo pertence a item → projeto → tenant
// [DB-SWAP] storage_path é caminho local; ao migrar para S3, será a key do objeto
// ---------------------------------------------------------------------------
export const attachments = sqliteTable('attachments', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  itemId: text('item_id').notNull(),
  filename: text('filename').notNull(),
  originalName: text('original_name').notNull(),
  mimeType: text('mime_type').notNull(),
  size: integer('size').notNull(),
  // [DB-SWAP] Caminho local (/uploads/tenantId/itemId/filename); trocar para S3 key em produção
  storagePath: text('storage_path').notNull(),
  storageProvider: text('storage_provider').notNull().default('local'),
  // Metadados humanos opcionais (T10): label default = original_name no upload;
  // reference_date default = data do upload; description em Markdown canônico.
  label: text('label'),
  referenceDate: text('reference_date'),
  description: text('description'),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  itemFk: foreignKey(() => ({ columns: [table.tenantId, table.itemId], foreignColumns: [items.tenantId, items.id] })),
  sizeCheck: check('attachments_size_check', sql`${table.size} >= 0`),
}))

// ---------------------------------------------------------------------------
// ITEM_LINKS — links externos associados a itens
// [TENANT] Todo lookup filtra tenant_id e associa projeto/item antes da leitura
// ---------------------------------------------------------------------------
export const itemLinks = sqliteTable('item_links', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  itemId: text('item_id').notNull(),
  name: text('name').notNull(),
  url: text('url').notNull(),
  description: text('description'),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
}, (table) => ({
  itemFk: foreignKey(() => ({ columns: [table.tenantId, table.itemId], foreignColumns: [items.tenantId, items.id] })).onDelete('cascade'),
  itemList: index('item_links_tenant_project_item_idx').on(table.tenantId, table.projectId, table.itemId, table.createdAt),
  nameCheck: check('item_links_name_check', sql`length(trim(${table.name})) > 0 AND length(${table.name}) <= 200`),
  urlCheck: check('item_links_url_check', sql`length(${table.url}) > 0 AND length(${table.url}) <= 2048`),
  descriptionCheck: check('item_links_description_check', sql`${table.description} IS NULL OR length(${table.description}) <= 20000`),
}))

// ---------------------------------------------------------------------------
// ITEM_DEPENDENCIES — dependências de cronograma entre itens do mesmo projeto
//
// Cada linha expressa que `item_id` depende de `depends_on_item_id`, com um
// tipo de dependência (FS/SS/SF/FF) e um retardo em dias (positivo = folga,
// negativo = antecipação). Alvo pode ser qualquer item do mesmo projeto.
// [TENANT] Todo lookup filtra tenant_id e projeto antes da leitura
// [DB-SWAP] dependency_type como TEXT CHECK; em PostgreSQL pode usar ENUM nativo
// ---------------------------------------------------------------------------
export const itemDependencies = sqliteTable('item_dependencies', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  // [TENANT] Origem e alvo pertencem ao mesmo tenant/projeto
  itemId: text('item_id').notNull(),
  dependsOnItemId: text('depends_on_item_id').notNull(),
  // [TENANT] Projeto do item alvo — permite dependência cross-project.
  // Nullable em linhas legadas; derivado do alvo quando informado.
  dependsOnProjectId: text('depends_on_project_id'),
  // Término-Início (FS) é o default, como no MS Project
  dependencyType: text('dependency_type', { enum: ['FS', 'SS', 'SF', 'FF'] }).notNull().default('FS'),
  // Retardo em dias; positivo = folga, negativo = antecipação
  lagDays: integer('lag_days').notNull().default(0),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
}, (table) => ({
  itemFk: foreignKey(() => ({ columns: [table.tenantId, table.itemId], foreignColumns: [items.tenantId, items.id] })).onDelete('cascade'),
  dependsOnFk: foreignKey(() => ({ columns: [table.tenantId, table.dependsOnItemId], foreignColumns: [items.tenantId, items.id] })).onDelete('cascade'),
  // [TENANT] FK do projeto do alvo (cross-project) — nullable em linhas legadas
  dependsOnProjectFk: foreignKey(() => ({ columns: [table.tenantId, table.dependsOnProjectId], foreignColumns: [projects.tenantId, projects.id] })),
  // Um único vínculo por par (origem, alvo) dentro do tenant
  pairUnique: uniqueIndex('item_dependencies_pair_unique').on(table.tenantId, table.itemId, table.dependsOnItemId),
  itemList: index('item_dependencies_tenant_project_item_idx').on(table.tenantId, table.projectId, table.itemId, table.createdAt),
  // Suporta varredura de ciclo e cascata reversa (item excluído como alvo)
  dependsOnList: index('item_dependencies_depends_on_idx').on(table.tenantId, table.dependsOnItemId),
  selfCheck: check('item_dependencies_self_check', sql`${table.itemId} <> ${table.dependsOnItemId}`),
  typeCheck: check('item_dependencies_type_check', sql`${table.dependencyType} IN ('FS','SS','SF','FF')`),
}))

export const tenantAttachmentSettings = sqliteTable('tenant_attachment_settings', {
  tenantId: text('tenant_id').primaryKey().references(() => tenants.id, { onDelete: 'cascade' }),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(false),
  provider: text('provider').notNull().default('local'),
  endpoint: text('endpoint'),
  region: text('region'),
  bucket: text('bucket'),
  prefix: text('prefix'),
  accessKeyId: text('access_key_id'),
  secretCiphertext: text('secret_ciphertext'),
  secretVersion: integer('secret_version'),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
}, (table) => ({ providerCheck: check('tenant_attachment_settings_provider_check', sql`${table.provider} IN ('local','s3')`) }))

// ---------------------------------------------------------------------------
// CHECKLISTS — listas de verificação nomeadas dentro de qualquer card
// [TENANT] tenantId obrigatório: join com items para confirmar isolamento cross-tenant
// ---------------------------------------------------------------------------
export const checklists = sqliteTable('checklists', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  itemId: text('item_id').notNull(),
  name: text('name').notNull(),
  position: integer('position').notNull().default(0),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  tenantIdUnique: uniqueIndex('checklists_tenant_id_id_unique').on(table.tenantId, table.id),
  itemFk: foreignKey(() => ({ columns: [table.tenantId, table.itemId], foreignColumns: [items.tenantId, items.id] })),
  positionCheck: check('checklists_position_check', sql`${table.position} >= 0`),
}))

// ---------------------------------------------------------------------------
// CHECKLIST_ITEMS — itens individuais de um checklist
// [DB-SWAP] Em PostgreSQL usar BOOLEAN em vez de INTEGER para o campo `checked`
// ---------------------------------------------------------------------------
export const checklistItems = sqliteTable('checklist_items', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  checklistId: text('checklist_id').notNull(),
  text: text('text').notNull(),
  // [DB-SWAP] SQLite usa INTEGER (0/1) para boolean; PostgreSQL usa BOOLEAN nativo
  checked: integer('checked', { mode: 'boolean' }).notNull().default(false),
  position: integer('position').notNull().default(0),
  // Campos avançados opcionais — só expostos/gravados quando projects.advanced_checklists = true
  dueDate: text('due_date'),
  assigneeId: text('assignee_id'),
  description: text('description'),
}, (table) => ({
  checklistFk: foreignKey(() => ({ columns: [table.tenantId, table.checklistId], foreignColumns: [checklists.tenantId, checklists.id] })),
  // [TENANT] Responsável do item pertence ao mesmo tenant; validação de membership do projeto na API.
  assigneeFk: foreignKey(() => ({ columns: [table.tenantId, table.assigneeId], foreignColumns: [users.tenantId, users.id] })),
  positionCheck: check('checklist_items_position_check', sql`${table.position} >= 0`),
}))

// ---------------------------------------------------------------------------
// STORAGE_CLEANUP_JOBS — outbox de limpeza de objetos do storage (Item 12)
//
// O delete de metadados de anexos acontece na transação do banco; o arquivo
// físico é removido DEPOIS do commit por um processador idempotente.
// [TENANT] tenant_id escopa o job; o path nunca é servido a partir daqui
// [DB-SWAP] Em PostgreSQL, manter a tabela e o índice parcial; backoff idêntico
// ---------------------------------------------------------------------------
export const storageCleanupJobs = sqliteTable('storage_cleanup_jobs', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  // [DB-SWAP] Caminho local hoje; ao migrar para S3 é a key do objeto
  storagePath: text('storage_path').notNull(),
  resourceType: text('resource_type', { enum: ['ATTACHMENT'] }).notNull().default('ATTACHMENT'),
  status: text('status', { enum: ['PENDING', 'DONE', 'FAILED'] }).notNull().default('PENDING'),
  attempts: integer('attempts').notNull().default(0),
  lastError: text('last_error'),
  // Instante a partir do qual o job pode ser reprocessado (backoff exponencial)
  availableAt: text('available_at').notNull(),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
  completedAt: text('completed_at'),
}, (table) => ({
  tenantIdUnique: uniqueIndex('storage_cleanup_jobs_tenant_id_id_unique').on(table.tenantId, table.id),
  // Um único job pendente por objeto — dedupe de enfileiramentos repetidos
  pendingPathUnique: uniqueIndex('storage_cleanup_pending_path_unique').on(table.tenantId, table.storagePath).where(sql`${table.status} = 'PENDING'`),
  queueScan: index('storage_cleanup_queue_scan_idx').on(table.status, table.availableAt),
  attemptsCheck: check('storage_cleanup_jobs_attempts_check', sql`${table.attempts} >= 0`),
}))

// ---------------------------------------------------------------------------
// PROJECT_METRICS_DAILY — rollup diário do Dashboard (Item 13)
//
// Mantido na MESMA transação de cada evento de analytics (deltas por item).
// Serve /burnup sem filtros; com filtros o caminho é replay incremental.
// [TENANT] escopo por tenant_id e project_id em toda leitura
// [DB-SWAP] Em PostgreSQL poderia ser materialized view com REFRESH;
// a lógica de deltas permanece válida.
// ---------------------------------------------------------------------------
export const projectMetricsDaily = sqliteTable('project_metrics_daily', {
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  metricDate: text('metric_date').notNull(), // AAAA-MM-DD UTC (occurredAt do evento)
  total: integer('total').notNull().default(0),
  done: integer('done').notNull().default(0),
  points: integer('points').notNull().default(0),
  donePoints: integer('done_points').notNull().default(0),
  // T80 — tokens de IA (entrada/saída) do escopo e dos itens concluídos.
  tokensInput: integer('tokens_input').notNull().default(0),
  tokensOutput: integer('tokens_output').notNull().default(0),
  doneTokensInput: integer('done_tokens_input').notNull().default(0),
  doneTokensOutput: integer('done_tokens_output').notNull().default(0),
}, (table) => ({
  pk: primaryKey({ columns: [table.tenantId, table.projectId, table.metricDate] }),
  tenantProjectUnique: uniqueIndex('project_metrics_daily_tenant_project_date_unique').on(table.tenantId, table.projectId, table.metricDate),
  dateScan: index('project_metrics_daily_date_scan_idx').on(table.tenantId, table.projectId, table.metricDate),
}))

// ---------------------------------------------------------------------------
// RELATIONS
// ---------------------------------------------------------------------------

export const tenantsRelations = relations(tenants, ({ many }) => ({
  users: many(users),
  projects: many(projects),
}))

export const usersRelations = relations(users, ({ one, many }) => ({
  tenant: one(tenants, { fields: [users.tenantId], references: [tenants.id] }),
  memberships: many(memberships),
  apiKeys: many(apiKeys),
  assignedItems: many(items, { relationName: 'assignee' }),
  authoredItems: many(items, { relationName: 'author' }),
  itemLogs: many(itemLogs, { relationName: 'logAuthor' }),
}))

export const projectsRelations = relations(projects, ({ one, many }) => ({
  tenant: one(tenants, { fields: [projects.tenantId], references: [tenants.id] }),
  modules: many(modules),
  columns: many(columns),
  sprints: many(sprints),
  items: many(items),
  memberships: many(memberships),
  costCenters: many(projectCostCenters),
  squads: many(squads),
}))

export const projectCostCentersRelations = relations(projectCostCenters, ({ one, many }) => ({
  project: one(projects, { fields: [projectCostCenters.projectId], references: [projects.id] }),
  items: many(items),
}))

export const modulesRelations = relations(modules, ({ one, many }) => ({
  project: one(projects, { fields: [modules.projectId], references: [projects.id] }),
  items: many(items),
}))

export const itemsRelations = relations(items, ({ one, many }) => ({
  project: one(projects, { fields: [items.projectId], references: [projects.id] }),
  module: one(modules, { fields: [items.moduleId], references: [modules.id] }),
  column: one(columns, { fields: [items.columnId], references: [columns.id] }),
  assignee: one(users, { fields: [items.assigneeId], references: [users.id], relationName: 'assignee' }),
  assigneeApiKey: one(apiKeys, { fields: [items.assigneeApiKeyId], references: [apiKeys.id] }),
  assigneeOauthGrant: one(oauthGrants, { fields: [items.assigneeOauthGrantId], references: [oauthGrants.id] }),
  author: one(users, { fields: [items.authorId], references: [users.id], relationName: 'author' }),
  version: one(projectVersions, { fields: [items.versionId], references: [projectVersions.id] }),
  costCenter: one(projectCostCenters, { fields: [items.costCenterId], references: [projectCostCenters.id] }),
  // Auto-referência para hierarquia
  parent: one(items, { fields: [items.parentId], references: [items.id], relationName: 'children' }),
  children: many(items, { relationName: 'children' }),
  itemTags: many(itemTags),
  itemSprints: many(itemSprints),
  attachments: many(attachments),
  links: many(itemLinks),
  checklists: many(checklists),
  logs: many(itemLogs),
  // Dependências de cronograma: itens dos quais este item depende e itens que dependem dele
  dependencies: many(itemDependencies, { relationName: 'dependencies' }),
  dependents: many(itemDependencies, { relationName: 'dependents' }),
}))

export const projectVersionsRelations = relations(projectVersions, ({ one, many }) => ({
  project: one(projects, { fields: [projectVersions.projectId], references: [projects.id] }),
  items: many(items),
}))

export const itemLogsRelations = relations(itemLogs, ({ one }) => ({
  item: one(items, { fields: [itemLogs.itemId], references: [items.id] }),
  author: one(users, { fields: [itemLogs.authorId], references: [users.id], relationName: 'logAuthor' }),
}))

export const checklistsRelations = relations(checklists, ({ one, many }) => ({
  item: one(items, { fields: [checklists.itemId], references: [items.id] }),
  checklistItems: many(checklistItems),
}))

export const checklistItemsRelations = relations(checklistItems, ({ one }) => ({
  checklist: one(checklists, { fields: [checklistItems.checklistId], references: [checklists.id] }),
  assignee: one(users, { fields: [checklistItems.assigneeId], references: [users.id] }),
}))

export const tagsRelations = relations(tags, ({ one, many }) => ({
  project: one(projects, { fields: [tags.projectId], references: [projects.id] }),
  itemTags: many(itemTags),
}))

export const itemTagsRelations = relations(itemTags, ({ one }) => ({
  item: one(items, { fields: [itemTags.itemId], references: [items.id] }),
  tag: one(tags, { fields: [itemTags.tagId], references: [tags.id] }),
}))

export const itemSprintsRelations = relations(itemSprints, ({ one }) => ({
  item: one(items, { fields: [itemSprints.itemId], references: [items.id] }),
  sprint: one(sprints, { fields: [itemSprints.sprintId], references: [sprints.id] }),
}))

export const attachmentsRelations = relations(attachments, ({ one }) => ({
  item: one(items, { fields: [attachments.itemId], references: [items.id] }),
}))

export const itemDependenciesRelations = relations(itemDependencies, ({ one }) => ({
  item: one(items, { fields: [itemDependencies.itemId], references: [items.id], relationName: 'dependencies' }),
  dependsOn: one(items, { fields: [itemDependencies.dependsOnItemId], references: [items.id], relationName: 'dependents' }),
}))

export const storageCleanupJobsRelations = relations(storageCleanupJobs, ({ one }) => ({
  tenant: one(tenants, { fields: [storageCleanupJobs.tenantId], references: [tenants.id] }),
}))

// ---------------------------------------------------------------------------
// USER_PROJECT_PREFERENCES — preferências de visualização do Board por usuário e
// projeto (change concluidas-recentes: ordem/período da coluna de concluídas).
// Documento JSON aberto para novas preferências sem migração por campo.
// [TENANT] Chave (tenant, usuário, projeto); some junto com usuário/projeto/tenant.
// [DB-SWAP] Em PostgreSQL considerar jsonb; hoje text igual ao SQLite.
// ---------------------------------------------------------------------------
export const userProjectPreferences = sqliteTable('user_project_preferences', {
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull(),
  projectId: text('project_id').notNull(),
  preferences: text('preferences').notNull().default('{}'),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
}, (table) => ({
  pk: primaryKey({ columns: [table.tenantId, table.userId, table.projectId] }),
  userFk: foreignKey(() => ({ columns: [table.tenantId, table.userId], foreignColumns: [users.tenantId, users.id] })).onDelete('cascade'),
  projectFk: foreignKey(() => ({ columns: [table.tenantId, table.projectId], foreignColumns: [projects.tenantId, projects.id] })).onDelete('cascade'),
}))

// ---------------------------------------------------------------------------
// NOTIFICAÇÕES — módulo opcional por tenant (change notifications-module)
//
// [TENANT] Todas as tabelas têm tenant_id; leitura/escrita sempre escopadas.
// [DB-SWAP] Em PostgreSQL, booleanos usam BOOLEAN e os índices parciais são
// replicados na migration manual; JSON permanece TEXT nesta versão.
// ---------------------------------------------------------------------------

export const notificationEvents = sqliteTable('notification_events', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId: text('project_id'),
  eventKey: text('event_key').notNull(),
  actorId: text('actor_id'),
  actorKind: text('actor_kind', { enum: ['USER', 'AGENT', 'SYSTEM', 'API_KEY'] }).notNull().default('SYSTEM'),
  itemId: text('item_id'),
  itemTitleSnapshot: text('item_title_snapshot'),
  payloadJson: text('payload_json').notNull().default('{}'),
  occurredAt: text('occurred_at').notNull(),
  idempotencyKey: text('idempotency_key').notNull(),
  status: text('status', { enum: ['PENDING', 'EXPANDED', 'FAILED'] }).notNull().default('PENDING'),
  attempts: integer('attempts').notNull().default(0),
  lastError: text('last_error'),
  expandedAt: text('expanded_at'),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  idempotencyUnique: uniqueIndex('notification_events_tenant_idempotency_unique').on(table.tenantId, table.idempotencyKey),
  queueScan: index('notification_events_queue_scan_idx').on(table.status, table.occurredAt),
  tenantProjectDate: index('notification_events_tenant_project_date_idx').on(table.tenantId, table.projectId, table.occurredAt),
  tenantItem: index('notification_events_tenant_item_idx').on(table.tenantId, table.itemId),
  attemptsCheck: check('notification_events_attempts_check', sql`${table.attempts} >= 0`),
}))

export const notifications = sqliteTable('notifications', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull(),
  eventId: text('event_id').notNull(),
  eventKey: text('event_key').notNull(),
  projectId: text('project_id'),
  itemId: text('item_id'),
  title: text('title').notNull(),
  body: text('body').notNull(),
  payloadJson: text('payload_json').notNull().default('{}'),
  reasonCode: text('reason_code'),
  linkUrl: text('link_url'),
  dedupeKey: text('dedupe_key').notNull(),
  readAt: text('read_at'),
  expiresAt: text('expires_at').notNull(),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  dedupeUnique: uniqueIndex('notifications_tenant_user_dedupe_unique').on(table.tenantId, table.userId, table.dedupeKey),
  userList: index('notifications_tenant_user_created_idx').on(table.tenantId, table.userId, table.createdAt),
  userUnread: index('notifications_tenant_user_read_idx').on(table.tenantId, table.userId, table.readAt),
  projectList: index('notifications_tenant_project_created_idx').on(table.tenantId, table.projectId, table.createdAt),
  userFk: foreignKey(() => ({ columns: [table.tenantId, table.userId], foreignColumns: [users.tenantId, users.id] })).onDelete('cascade'),
}))

export const notificationDeliveries = sqliteTable('notification_deliveries', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  notificationId: text('notification_id').notNull(),
  userId: text('user_id').notNull(),
  channel: text('channel', { enum: ['EMAIL'] }).notNull().default('EMAIL'),
  status: text('status', { enum: ['PENDING', 'SENDING', 'SENT', 'FAILED', 'DEAD_LETTER', 'SUPPRESSED', 'PAUSED'] }).notNull().default('PENDING'),
  attempts: integer('attempts').notNull().default(0),
  nextAttemptAt: text('next_attempt_at').notNull(),
  leaseOwner: text('lease_owner'),
  leaseExpiresAt: text('lease_expires_at'),
  lastErrorCode: text('last_error_code'),
  lastErrorAt: text('last_error_at'),
  sentAt: text('sent_at'),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
}, (table) => ({
  deliveryUnique: uniqueIndex('notification_deliveries_notification_channel_unique').on(table.notificationId, table.channel),
  queueScan: index('notification_deliveries_queue_scan_idx').on(table.status, table.nextAttemptAt),
  leaseScan: index('notification_deliveries_lease_idx').on(table.status, table.leaseExpiresAt),
  tenantUser: index('notification_deliveries_tenant_user_idx').on(table.tenantId, table.userId, table.createdAt),
  attemptsCheck: check('notification_deliveries_attempts_check', sql`${table.attempts} >= 0`),
}))

export const notificationDigestRuns = sqliteTable('notification_digest_runs', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull(),
  localDate: text('local_date').notNull(),
  status: text('status', { enum: ['PENDING', 'SENDING', 'SENT', 'EMPTY', 'FAILED'] }).notNull().default('PENDING'),
  attempts: integer('attempts').notNull().default(0),
  itemCount: integer('item_count').notNull().default(0),
  nextAttemptAt: text('next_attempt_at').notNull(),
  leaseOwner: text('lease_owner'),
  leaseExpiresAt: text('lease_expires_at'),
  lastError: text('last_error'),
  sentAt: text('sent_at'),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
}, (table) => ({
  dateUnique: uniqueIndex('notification_digest_runs_tenant_user_date_unique').on(table.tenantId, table.userId, table.localDate),
  queueScan: index('notification_digest_runs_queue_scan_idx').on(table.status, table.nextAttemptAt),
  attemptsCheck: check('notification_digest_runs_attempts_check', sql`${table.attempts} >= 0`),
}))

export const itemWatchers = sqliteTable('item_watchers', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId: text('project_id').notNull(),
  itemId: text('item_id').notNull(),
  userId: text('user_id').notNull(),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  watcherUnique: uniqueIndex('item_watchers_tenant_item_user_unique').on(table.tenantId, table.itemId, table.userId),
  watcherUser: index('item_watchers_tenant_user_idx').on(table.tenantId, table.userId),
  userFk: foreignKey(() => ({ columns: [table.tenantId, table.userId], foreignColumns: [users.tenantId, users.id] })).onDelete('cascade'),
  projectFk: foreignKey(() => ({ columns: [table.tenantId, table.projectId], foreignColumns: [projects.tenantId, projects.id] })).onDelete('cascade'),
  itemFk: foreignKey(() => ({ columns: [table.tenantId, table.itemId], foreignColumns: [items.tenantId, items.id] })).onDelete('cascade'),
}))

export const userNotificationPreferences = sqliteTable('user_notification_preferences', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull(),
  eventKey: text('event_key').notNull(),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  emailEnabled: integer('email_enabled', { mode: 'boolean' }).notNull().default(true),
  emailTiming: text('email_timing', { enum: ['IMMEDIATE', 'DIGEST', 'BOTH'] }).notNull().default('IMMEDIATE'),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
}, (table) => ({
  preferenceUnique: uniqueIndex('user_notification_preferences_tenant_user_event_unique').on(table.tenantId, table.userId, table.eventKey),
  userFk: foreignKey(() => ({ columns: [table.tenantId, table.userId], foreignColumns: [users.tenantId, users.id] })).onDelete('cascade'),
  timingCheck: check('user_notification_preferences_timing_check', sql`${table.emailTiming} IN ('IMMEDIATE','DIGEST','BOTH')`),
}))

export const userNotificationProjectExclusions = sqliteTable('user_notification_project_exclusions', {
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull(),
  projectId: text('project_id').notNull(),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  pk: primaryKey({ columns: [table.tenantId, table.userId, table.projectId] }),
  userFk: foreignKey(() => ({ columns: [table.tenantId, table.userId], foreignColumns: [users.tenantId, users.id] })).onDelete('cascade'),
  projectFk: foreignKey(() => ({ columns: [table.tenantId, table.projectId], foreignColumns: [projects.tenantId, projects.id] })).onDelete('cascade'),
  userScan: index('user_notification_project_exclusions_user_idx').on(table.tenantId, table.userId),
}))

export const notificationCatalogSettings = sqliteTable('notification_catalog_settings', {
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  eventKey: text('event_key').notNull(),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  mandatory: integer('mandatory', { mode: 'boolean' }).notNull().default(false),
  defaultEnabled: integer('default_enabled', { mode: 'boolean' }).notNull().default(true),
  defaultEmailEnabled: integer('default_email_enabled', { mode: 'boolean' }).notNull().default(true),
  defaultEmailTiming: text('default_email_timing', { enum: ['IMMEDIATE', 'DIGEST', 'BOTH'] }).notNull().default('IMMEDIATE'),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
}, (table) => ({
  pk: primaryKey({ columns: [table.tenantId, table.eventKey] }),
  timingCheck: check('notification_catalog_settings_timing_check', sql`${table.defaultEmailTiming} IN ('IMMEDIATE','DIGEST','BOTH')`),
}))

export const tenantNotificationSettings = sqliteTable('tenant_notification_settings', {
  tenantId: text('tenant_id').primaryKey().references(() => tenants.id, { onDelete: 'cascade' }),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(false),
  queueIntervalMinutes: integer('queue_interval_minutes').notNull().default(5),
  maxAttempts: integer('max_attempts').notNull().default(5),
  batchSize: integer('batch_size').notNull().default(50),
  businessDays: text('business_days').notNull().default('1,2,3,4,5'),
  businessStartMinutes: integer('business_start_minutes').notNull().default(480),
  businessEndMinutes: integer('business_end_minutes').notNull().default(1080),
  digestTimeMinutes: integer('digest_time_minutes').notNull().default(1080),
  retentionDays: integer('retention_days').notNull().default(90),
  purgeIntervalHours: integer('purge_interval_hours').notNull().default(24),
  timezone: text('timezone').notNull().default('America/Sao_Paulo'),
  digestItemLimit: integer('digest_item_limit').notNull().default(50),
  lastPurgeAt: text('last_purge_at'),
  lastPurgeRemoved: integer('last_purge_removed').notNull().default(0),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
}, (table) => ({
  queueIntervalCheck: check('tenant_notification_settings_queue_interval_check', sql`${table.queueIntervalMinutes} BETWEEN 1 AND 1440`),
  attemptsCheck: check('tenant_notification_settings_attempts_check', sql`${table.maxAttempts} BETWEEN 1 AND 20`),
  batchCheck: check('tenant_notification_settings_batch_check', sql`${table.batchSize} BETWEEN 1 AND 500`),
  businessCheck: check('tenant_notification_settings_business_check', sql`${table.businessStartMinutes} BETWEEN 0 AND 1439 AND ${table.businessEndMinutes} BETWEEN 1 AND 1440`),
  digestTimeCheck: check('tenant_notification_settings_digest_time_check', sql`${table.digestTimeMinutes} BETWEEN 0 AND 1439`),
  retentionCheck: check('tenant_notification_settings_retention_check', sql`${table.retentionDays} BETWEEN 1 AND 3650`),
  purgeCheck: check('tenant_notification_settings_purge_check', sql`${table.purgeIntervalHours} BETWEEN 1 AND 168`),
  digestLimitCheck: check('tenant_notification_settings_digest_limit_check', sql`${table.digestItemLimit} BETWEEN 10 AND 200`),
}))

export const tenantEmailSettings = sqliteTable('tenant_email_settings', {
  tenantId: text('tenant_id').primaryKey().references(() => tenants.id, { onDelete: 'cascade' }),
  provider: text('provider', { enum: ['SMTP', 'MICROSOFT_GRAPH'] }),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(false),
  fromAddress: text('from_address'),
  fromName: text('from_name'),
  replyTo: text('reply_to'),
  smtpHost: text('smtp_host'),
  smtpPort: integer('smtp_port'),
  smtpSecure: integer('smtp_secure', { mode: 'boolean' }).notNull().default(true),
  smtpUser: text('smtp_user'),
  graphTenantId: text('graph_tenant_id'),
  graphClientId: text('graph_client_id'),
  graphSender: text('graph_sender'),
  secretCiphertext: text('secret_ciphertext'),
  secretVersion: integer('secret_version'),
  validationStatus: text('validation_status', { enum: ['UNVALIDATED', 'VALID', 'INVALID'] }).notNull().default('UNVALIDATED'),
  validatedAt: text('validated_at'),
  lastTestedAt: text('last_tested_at'),
  pausedAt: text('paused_at'),
  pauseReason: text('pause_reason'),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
}, (table) => ({
  providerCheck: check('tenant_email_settings_provider_check', sql`${table.provider} IS NULL OR ${table.provider} IN ('SMTP','MICROSOFT_GRAPH')`),
  statusCheck: check('tenant_email_settings_status_check', sql`${table.validationStatus} IN ('UNVALIDATED','VALID','INVALID')`),
}))

export const userInvitations = sqliteTable('user_invitations', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull(),
  email: text('email').notNull(),
  tokenHash: text('token_hash').notNull(),
  status: text('status', { enum: ['PENDING', 'SENT', 'FAILED', 'ACCEPTED', 'EXPIRED', 'REVOKED'] }).notNull().default('PENDING'),
  expiresAt: text('expires_at').notNull(),
  sentAt: text('sent_at'),
  acceptedAt: text('accepted_at'),
  revokedAt: text('revoked_at'),
  emailAttempts: integer('email_attempts').notNull().default(0),
  emailNextAttemptAt: text('email_next_attempt_at'),
  emailLeaseOwner: text('email_lease_owner'),
  emailLeaseExpiresAt: text('email_lease_expires_at'),
  lastError: text('last_error'),
  createdBy: text('created_by'),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
}, (table) => ({
  tokenUnique: uniqueIndex('user_invitations_token_hash_unique').on(table.tokenHash),
  pendingUnique: uniqueIndex('user_invitations_pending_user_unique').on(table.tenantId, table.userId).where(sql`${table.status} IN ('PENDING','SENT','FAILED')`),
  emailQueue: index('user_invitations_email_queue_idx').on(table.status, table.emailNextAttemptAt),
  tenantEmail: index('user_invitations_tenant_email_idx').on(table.tenantId, table.email),
  userFk: foreignKey(() => ({ columns: [table.tenantId, table.userId], foreignColumns: [users.tenantId, users.id] })).onDelete('cascade'),
  statusCheck: check('user_invitations_status_check', sql`${table.status} IN ('PENDING','SENT','FAILED','ACCEPTED','EXPIRED','REVOKED')`),
  attemptsCheck: check('user_invitations_attempts_check', sql`${table.emailAttempts} >= 0`),
}))

// ---------------------------------------------------------------------------
// PROJECT_PRESENCE — presença leve por projeto (uma linha por usuário/projeto)
// [TENANT] Presente sempre isolada por tenant e projeto; TTL é aplicado pela
// última batida (`last_seen_at`) e a linha é removida em cascata com projeto/usuário.
// [DB-SWAP] Em PostgreSQL, tabela equivalente com PK composta e FKs por tenant.
// ---------------------------------------------------------------------------
export const projectPresence = sqliteTable('project_presence', {
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId: text('project_id').notNull(),
  userId: text('user_id').notNull(),
  lastSeenAt: text('last_seen_at').notNull().default(defaultNowIso()),
}, (table) => ({
  pk: primaryKey({ columns: [table.tenantId, table.projectId, table.userId] }),
  projectFk: foreignKey(() => ({ columns: [table.tenantId, table.projectId], foreignColumns: [projects.tenantId, projects.id] })).onDelete('cascade'),
  userFk: foreignKey(() => ({ columns: [table.tenantId, table.userId], foreignColumns: [users.tenantId, users.id] })).onDelete('cascade'),
  activeLookup: index('project_presence_tenant_project_last_seen_idx').on(table.tenantId, table.projectId, table.lastSeenAt),
}))

export const notificationIncidents = sqliteTable('notification_incidents', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  kind: text('kind', { enum: ['DELIVERY_FAILURE', 'PROVIDER_PAUSED'] }).notNull(),
  status: text('status', { enum: ['OPEN', 'RESOLVED'] }).notNull().default('OPEN'),
  consecutiveFailures: integer('consecutive_failures').notNull().default(0),
  causeCode: text('cause_code'),
  openedAt: text('opened_at').notNull(),
  resolvedAt: text('resolved_at'),
  lastAlertAt: text('last_alert_at'),
  alertCount: integer('alert_count').notNull().default(0),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
}, (table) => ({
  openUnique: uniqueIndex('notification_incidents_open_unique').on(table.tenantId, table.kind).where(sql`${table.status} = 'OPEN'`),
  history: index('notification_incidents_tenant_status_idx').on(table.tenantId, table.status, table.openedAt),
  kindCheck: check('notification_incidents_kind_check', sql`${table.kind} IN ('DELIVERY_FAILURE','PROVIDER_PAUSED')`),
  statusCheck: check('notification_incidents_status_check', sql`${table.status} IN ('OPEN','RESOLVED')`),
  failuresCheck: check('notification_incidents_failures_check', sql`${table.consecutiveFailures} >= 0`),
}))
