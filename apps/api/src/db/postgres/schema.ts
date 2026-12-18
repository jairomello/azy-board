import { customType, pgTable, text, integer, boolean, doublePrecision, index, uniqueIndex, primaryKey, check } from 'drizzle-orm/pg-core'
import { sql } from 'drizzle-orm'

// [DB-SWAP] Schema PostgreSQL — equivalente ao SQLite em schema.ts.
// IDs permanecem TEXT (UUIDs gerados pela aplicação). Timestamps usam TEXT
// UTC ISO para manter compatibilidade de contrato. FKs compostas (tenant_id, id)
// são adicionadas nas migrations como SQL bruto; o pg-core não as tipifica bem.

const defaultNowIso = () => sql`(to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))`
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' })

// ---------------------------------------------------------------------------
// INSTALLATION METADATA
// ---------------------------------------------------------------------------
export const installationMetadata = pgTable('installation_metadata', {
  id: integer('id').primaryKey(),
  instanceId: text('instance_id').notNull(),
  profile: text('profile').notNull(),
  databaseFingerprint: text('database_fingerprint').notNull(),
  schemaRevision: integer('schema_revision').notNull(),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  singleton: check('installation_metadata_singleton_check', sql`${table.id} = 1`),
  profileCheck: check('installation_metadata_profile_check', sql`${table.profile} IN ('SIMPLE','ADVANCED')`),
  schemaRevisionCheck: check('installation_metadata_revision_check', sql`${table.schemaRevision} >= 1`),
}))

// ---------------------------------------------------------------------------
// TENANTS
// ---------------------------------------------------------------------------
export const tenants = pgTable('tenants', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
})

// ---------------------------------------------------------------------------
// USERS
// ---------------------------------------------------------------------------
export const users = pgTable('users', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  email: text('email').notNull(),
  passwordHash: text('password_hash').notNull(),
  // [TENANT] Identidade externa vinculada (login integrado Microsoft/Google).
  // Nullable: usuários locais não possuem vínculo. Par (idp, subject) é único.
  externalIdp: text('external_idp'),
  externalSubject: text('external_subject'),
  name: text('name').notNull(),
  globalGroup: text('global_group').notNull().default('TEAM_MEMBER'),
  avatarUrl: text('avatar_url'),
  theme: text('theme').notNull().default('light'),
  lightShellTheme: text('light_shell_theme').notNull().default('petroleum'),
  language: text('language').notNull().default('pt-BR'),
  // Fuso IANA do usuário para janela comercial e boletim; null usa o default do tenant.
  timezone: text('timezone'),
  autoThemeByTime: boolean('auto_theme_by_time').notNull().default(false),
  // Ciclo de vida da conta: status ativo/inativo, último login humano e corte de sessões antigas.
  isActive: boolean('is_active').notNull().default(true),
  lastLoginAt: text('last_login_at'),
  sessionsInvalidatedAt: text('sessions_invalidated_at'),
  // P2 — modo de abertura do card e atalhos (JSON só com overrides; nulo = padrão).
  cardOpenMode: text('card_open_mode').notNull().default('modal'),
  keyboardShortcuts: text('keyboard_shortcuts'),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  tenantIdUnique: uniqueIndex('users_tenant_id_id_unique').on(table.tenantId, table.id),
  emailUnique: uniqueIndex('users_email_unique').on(sql`lower(${table.email})`),
  externalIdentityUnique: uniqueIndex('users_external_identity_unique').on(table.externalIdp, table.externalSubject),
  groupCheck: check('users_global_group_check', sql`${table.globalGroup} IN ('TEAM_MEMBER','MANAGER','ADMIN','ROOT')`),
  themeCheck: check('users_theme_check', sql`${table.theme} IN ('light','dark')`),
  shellThemeCheck: check('users_shell_theme_check', sql`${table.lightShellTheme} IN ('petroleum','ocean','emerald','graphite','classic','ruby','amber','amethyst','rose','silver')`),
  languageCheck: check('users_language_check', sql`${table.language} IN ('pt-BR','en','es')`),
  cardOpenModeCheck: check('users_card_open_mode_check', sql`${table.cardOpenMode} IN ('modal','drawer')`),
}))

// ---------------------------------------------------------------------------
// USER AVATARS
// ---------------------------------------------------------------------------
export const userAvatars = pgTable('user_avatars', {
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  contentHash: text('content_hash').notNull(),
  data: bytea('data').notNull(),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
}, (table) => ({
  pk: primaryKey({ columns: [table.tenantId, table.userId] }),
}))

// ---------------------------------------------------------------------------
// LOGIN ATTEMPTS
// ---------------------------------------------------------------------------
export const loginAttempts = pgTable('login_attempts', {
  id: text('id').primaryKey(),
  ip: text('ip').notNull(),
  emailCanonical: text('email_canonical').notNull(),
  outcome: text('outcome').notNull(),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  createdAtIdx: index('login_attempts_created_idx').on(table.createdAt),
  ipCreatedIdx: index('login_attempts_ip_created_idx').on(table.ip, table.createdAt),
  emailCreatedIdx: index('login_attempts_email_created_idx').on(table.emailCanonical, table.createdAt),
  outcomeCheck: check('login_attempts_outcome_check', sql`${table.outcome} IN ('SUCCESS','FAILURE','THROTTLED')`),
}))

// ---------------------------------------------------------------------------
// API KEYS
// ---------------------------------------------------------------------------
export const apiKeys = pgTable('api_keys', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  ownerId: text('owner_id').notNull(),
  name: text('name').notNull(),
  keyHash: text('key_hash').notNull().unique(),
  aiModelName: text('ai_model_name'),
  projectScope: text('project_scope'),
  permissionScope: text('permission_scope'),
  expiresAt: text('expires_at'),
  revokedAt: text('revoked_at'),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
  lastUsedAt: text('last_used_at'),
}, (table) => ({
  tenantIdUnique: uniqueIndex('api_keys_tenant_id_id_unique').on(table.tenantId, table.id),
}))

// ---------------------------------------------------------------------------
// IDEMPOTENCY
// ---------------------------------------------------------------------------
export const idempotencyRecords = pgTable('idempotency_records', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  ownerId: text('owner_id').notNull(),
  tool: text('tool').notNull(),
  idempotencyKey: text('idempotency_key').notNull(),
  payloadHash: text('payload_hash').notNull(),
  responseJson: text('response_json').notNull(),
  createdAt: text('created_at').notNull(),
  expiresAt: text('expires_at').notNull(),
}, (table) => ({
  scopeUnique: uniqueIndex('idempotency_records_tenant_owner_tool_key_unique').on(table.tenantId, table.ownerId, table.tool, table.idempotencyKey),
}))

// [T26] Captura de leitura paginada; não participa do journal/outbox de mutações.
export const planningGapSnapshots = pgTable('planning_gap_snapshots', {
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
// PROJECTS
// ---------------------------------------------------------------------------
export const projects = pgTable('projects', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  name: text('name').notNull(),
  description: text('description'),
  boardMode: text('board_mode').notNull().default('HIERARCHICAL'),
  simpleStoryId: text('simple_story_id'),
  managerUserId: text('manager_user_id'),
  isRestricted: boolean('is_restricted').notNull().default(false),
  isHidden: boolean('is_hidden').notNull().default(false),
  // [TENANT] Estado compartilhado de arquivamento, sempre consultado no tenant do projeto.
  isArchived: boolean('is_archived').notNull().default(false),
  advancedChecklists: boolean('advanced_checklists').notNull().default(false),
  // [TENANT] Modo do mapeamento status → coluna (migração 0033). LEGACY nos projetos existentes.
  statusMappingMode: text('status_mapping_mode').notNull().default('LEGACY'),
  startDate: text('start_date'),
  plannedEndDate: text('planned_end_date'),
  plannedPoints: integer('planned_points'),
  plannedHours: doublePrecision('planned_hours'),
  scope: text('scope'),
  // [DB-SWAP] Aparência do projeto: colunas text nativas, iguais em SQLite e PG.
  // [TENANT] Lidas sempre dentro do tenant do projeto; validação ocorre no serviço.
  icon: text('icon'),
  color: text('color'),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  tenantIdUnique: uniqueIndex('projects_tenant_id_id_unique').on(table.tenantId, table.id),
  boardModeCheck: check('projects_board_mode_check', sql`${table.boardMode} IN ('HIERARCHICAL','SIMPLE')`),
  statusMappingModeCheck: check('projects_status_mapping_mode_check', sql`${table.statusMappingMode} IN ('LEGACY','MAPPED')`),
  plannedPointsCheck: check('projects_planned_points_check', sql`${table.plannedPoints} IS NULL OR ${table.plannedPoints} >= 0`),
  plannedHoursCheck: check('projects_planned_hours_check', sql`${table.plannedHours} IS NULL OR ${table.plannedHours} >= 0`),
  plannedDatesCheck: check('projects_planned_dates_check', sql`${table.startDate} IS NULL OR ${table.plannedEndDate} IS NULL OR ${table.plannedEndDate} >= ${table.startDate}`),
}))

// ---------------------------------------------------------------------------
// SQUADS
// ---------------------------------------------------------------------------
export const squads = pgTable('squads', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  projectId: text('project_id').notNull(),
  name: text('name').notNull(),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  tenantIdUnique: uniqueIndex('squads_tenant_id_id_unique').on(table.tenantId, table.id),
}))

// ---------------------------------------------------------------------------
// PROJECT COST CENTERS
// ---------------------------------------------------------------------------
export const projectCostCenters = pgTable('project_cost_centers', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  projectId: text('project_id').notNull(),
  code: text('code').notNull(),
  description: text('description'),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  tenantIdUnique: uniqueIndex('project_cost_centers_tenant_id_id_unique').on(table.tenantId, table.id),
  sortOrderCheck: check('project_cost_centers_sort_order_check', sql`${table.sortOrder} >= 0`),
}))

// ---------------------------------------------------------------------------
// MEMBERSHIPS
// ---------------------------------------------------------------------------
export const memberships = pgTable('memberships', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  userId: text('user_id').notNull(),
  projectId: text('project_id').notNull(),
  squadId: text('squad_id'),
  role: text('role').notNull().default('MEMBER'),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  uniqueMember: uniqueIndex('memberships_tenant_project_user_unique').on(table.tenantId, table.projectId, table.userId),
  roleCheck: check('memberships_role_check', sql`${table.role} IN ('ADMIN','MEMBER','VIEWER')`),
}))

// ---------------------------------------------------------------------------
// MODULES
// ---------------------------------------------------------------------------
export const modules = pgTable('modules', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  projectId: text('project_id').notNull(),
  name: text('name').notNull(),
  description: text('description'),
  position: integer('position').notNull().default(0),
}, (table) => ({
  tenantIdUnique: uniqueIndex('modules_tenant_id_id_unique').on(table.tenantId, table.id),
  positionCheck: check('modules_position_check', sql`${table.position} >= 0`),
}))

// ---------------------------------------------------------------------------
// COLUMNS
// ---------------------------------------------------------------------------
export const columns = pgTable('columns', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  projectId: text('project_id').notNull(),
  name: text('name').notNull(),
  baseStatus: text('base_status').notNull().default('NOT_STARTED'),
  // Status aceitos no modo MAPPED, em JSON (migração 0033); nulo = coluna clássica.
  statuses: text('statuses'),
  position: integer('position').notNull().default(0),
}, (table) => ({
  tenantIdUnique: uniqueIndex('columns_tenant_id_id_unique').on(table.tenantId, table.id),
  positionCheck: check('columns_position_check', sql`${table.position} >= 0`),
  baseStatusCheck: check('columns_base_status_check', sql`${table.baseStatus} IN ('NOT_STARTED','PLANNED','IN_PROGRESS','IN_HOMOLOGATION','BLOCKED','DONE','CANCELLED')`),
}))

// ---------------------------------------------------------------------------
// SPRINTS
// ---------------------------------------------------------------------------
export const sprints = pgTable('sprints', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  projectId: text('project_id').notNull(),
  name: text('name').notNull(),
  status: text('status').notNull().default('PROPOSED'),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  tenantIdUnique: uniqueIndex('sprints_tenant_id_id_unique').on(table.tenantId, table.id),
  datesCheck: check('sprints_dates_check', sql`${table.endDate} >= ${table.startDate}`),
  statusCheck: check('sprints_status_check', sql`${table.status} IN ('PROPOSED','OPEN','CLOSED')`),
}))

// ---------------------------------------------------------------------------
// PROJECT VERSIONS
// ---------------------------------------------------------------------------
export const projectVersions = pgTable('project_versions', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  projectId: text('project_id').notNull(),
  name: text('name').notNull(),
  releaseDate: text('release_date'),
  description: text('description'),
  status: text('status').notNull().default('PLANNED'),
  position: integer('position').notNull().default(0),
  createdAt: text('created_at').notNull(),
}, (table) => ({
  tenantIdUnique: uniqueIndex('project_versions_tenant_id_id_unique').on(table.tenantId, table.id),
  positionCheck: check('project_versions_position_check', sql`${table.position} >= 0`),
  statusCheck: check('project_versions_status_check', sql`${table.status} IN ('PLANNED','IN_DEV','RELEASED','CANCELLED')`),
}))

// EXPORT_MAPPINGS — mapeamentos nomeados da exportação dinâmica (por projeto).
export const exportMappings = pgTable('export_mappings', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  projectId: text('project_id').notNull(),
  name: text('name').notNull(),
  fieldsJson: text('fields_json').notNull(),
  createdBy: text('created_by'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => ({
  tenantIdUnique: uniqueIndex('export_mappings_tenant_id_id_unique').on(table.tenantId, table.id),
  nameUnique: uniqueIndex('export_mappings_tenant_project_name_unique').on(table.tenantId, table.projectId, table.name),
}))

// ---------------------------------------------------------------------------
// ITEMS
// ---------------------------------------------------------------------------
export const items = pgTable('items', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  projectId: text('project_id').notNull(),
  type: text('type').notNull().default('TASK'),
  sequenceCode: text('sequence_code'),
  parentId: text('parent_id'),
  moduleId: text('module_id'),
  columnId: text('column_id'),
  ancestryPath: text('ancestry_path').notNull().default('[]'),
  title: text('title').notNull(),
  description: text('description'),
  persona: text('persona'),
  goal: text('goal'),
  benefit: text('benefit'),
  acceptanceCriteria: text('acceptance_criteria'),
  notes: text('notes'),
  status: text('status').notNull().default('NOT_STARTED'),
  statusBeforeArchive: text('status_before_archive'),
  costCenterId: text('cost_center_id'),
  priority: text('priority').notNull().default('MEDIUM'),
  points: integer('points'),
  // Consumo de tokens de IA na implementação do card (opcional). O total é
  // sempre derivado da soma e nunca persistido como valor independente.
  tokensInput: integer('tokens_input'),
  tokensOutput: integer('tokens_output'),
  assigneeId: text('assignee_id'),
  assigneeApiKeyId: text('assignee_api_key_id'),
  assigneeOauthGrantId: text('assignee_oauth_grant_id'),
  blockedReason: text('blocked_reason'),
  position: integer('position').notNull().default(0),
  startDate: text('start_date'),
  dueDate: text('due_date'),
  // [TENANT] Metadados de rastreio do tracker: chave externa estável (planilha/Jira)
  // e responsável externo sem conta. O par source/ref é único por projeto.
  externalSource: text('external_source'),
  externalRef: text('external_ref'),
  assigneeLabel: text('assignee_label'),
  // Datas realizadas, separadas das datas previstas acima.
  actualStartDate: text('actual_start_date'),
  actualDueDate: text('actual_due_date'),
  authorId: text('author_id'),
  versionId: text('version_id'),
  // [DB-SWAP] Aparência do item: colunas text nativas, iguais em SQLite e PG.
  // [TENANT] Lidas sempre dentro do tenant do item; validação ocorre no serviço.
  icon: text('icon'),
  color: text('color'),
  // Quando o item entrou em DONE; mantido pelo trigger items_completed_at (migration 0035).
  completedAt: text('completed_at'),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
}, (table) => ({
  tenantIdUnique: uniqueIndex('items_tenant_id_id_unique').on(table.tenantId, table.id),
  hierarchyLookup: index('items_tenant_project_parent_idx').on(table.tenantId, table.projectId, table.parentId),
  actualDatesCheck: check('items_actual_dates_check', sql`${table.actualStartDate} IS NULL OR ${table.actualDueDate} IS NULL OR ${table.actualDueDate} >= ${table.actualStartDate}`),
  pointsCheck: check('items_points_check', sql`${table.points} IS NULL OR ${table.points} >= 0`),
  tokensInputCheck: check('items_tokens_input_check', sql`${table.tokensInput} IS NULL OR ${table.tokensInput} >= 0`),
  tokensOutputCheck: check('items_tokens_output_check', sql`${table.tokensOutput} IS NULL OR ${table.tokensOutput} >= 0`),
  positionCheck: check('items_position_check', sql`${table.position} >= 0`),
  datesCheck: check('items_dates_check', sql`${table.startDate} IS NULL OR ${table.dueDate} IS NULL OR ${table.dueDate} >= ${table.startDate}`),
  typeCheck: check('items_type_check', sql`${table.type} IN ('EPIC','STORY','TASK','BUG','EXTERNAL')`),
  statusCheck: check('items_status_check', sql`${table.status} IN ('NOT_STARTED','PLANNED','IN_PROGRESS','IN_HOMOLOGATION','BLOCKED','DONE','CANCELLED','ARCHIVED')`),
  statusBeforeArchiveCheck: check('items_status_before_archive_check', sql`${table.statusBeforeArchive} IS NULL OR ${table.statusBeforeArchive} IN ('NOT_STARTED','PLANNED','IN_PROGRESS','IN_HOMOLOGATION','BLOCKED','DONE','CANCELLED')`),
  priorityCheck: check('items_priority_check', sql`${table.priority} IN ('LOW','MEDIUM','HIGH','CRITICAL')`),
}))

// ---------------------------------------------------------------------------
// ITEM LOGS
// ---------------------------------------------------------------------------
export const itemLogs = pgTable('item_logs', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  itemId: text('item_id').notNull(),
  authorId: text('author_id'),
  type: text('type').notNull(),
  actorType: text('actor_type').notNull().default('UNKNOWN'),
  actorLabel: text('actor_label'),
  source: text('source').notNull().default('UNKNOWN'),
  activity: text('activity').notNull(),
  durationMin: integer('duration_min'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => ({
  itemTypeDateIdx: index('item_logs_tenant_item_type_date_idx').on(table.tenantId, table.itemId, table.type, table.createdAt),
  tenantCreatedIdx: index('item_logs_tenant_created_idx').on(table.tenantId, table.type, table.createdAt, table.id),
  durationCheck: check('item_logs_duration_check', sql`${table.durationMin} IS NULL OR ${table.durationMin} >= 0`),
  typeCheck: check('item_logs_type_check', sql`${table.type} IN ('auto','manual')`),
  actorTypeCheck: check('item_logs_actor_type_check', sql`${table.actorType} IN ('HUMAN','AGENT','SYSTEM','UNKNOWN')`),
  sourceCheck: check('item_logs_source_check', sql`${table.source} IN ('REST','MCP','SYSTEM','UNKNOWN')`),
}))

// ---------------------------------------------------------------------------
// TAGS
// ---------------------------------------------------------------------------
export const tags = pgTable('tags', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  projectId: text('project_id').notNull(),
  name: text('name').notNull(),
  color: text('color').notNull().default('#6366f1'),
}, (table) => ({
  tenantIdUnique: uniqueIndex('tags_tenant_id_id_unique').on(table.tenantId, table.id),
}))

// ---------------------------------------------------------------------------
// ITEM TAGS
// ---------------------------------------------------------------------------
export const itemTags = pgTable('item_tags', {
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  itemId: text('item_id').notNull(),
  tagId: text('tag_id').notNull(),
}, (table) => ({
  pk: primaryKey({ columns: [table.itemId, table.tagId] }),
}))

// ---------------------------------------------------------------------------
// ITEM SPRINTS
// ---------------------------------------------------------------------------
export const itemSprints = pgTable('item_sprints', {
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  itemId: text('item_id').notNull(),
  sprintId: text('sprint_id').notNull(),
}, (table) => ({
  pairUnique: uniqueIndex('item_sprints_item_sprint_unique').on(table.itemId, table.sprintId),
}))

// ---------------------------------------------------------------------------
// ANALYTICS
// ---------------------------------------------------------------------------
export const projectAnalyticsCoverage = pgTable('project_analytics_coverage', {
  projectId: text('project_id').primaryKey().references(() => projects.id, { onDelete: 'cascade' }),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  coverageStartedAt: text('coverage_started_at').notNull(),
  baselineEventId: text('baseline_event_id'),
  createdAt: text('created_at').notNull(),
}, (table) => ({
  tenantProject: index('coverage_tenant_project_idx').on(table.tenantId, table.projectId),
}))

export const projectAnalyticsDimensionState = pgTable('project_analytics_dimension_state', {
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

export const projectAnalyticsDimensionSnapshots = pgTable('project_analytics_dimension_snapshots', {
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

export const projectAnalyticsDimensionItems = pgTable('project_analytics_dimension_items', {
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  itemId: text('item_id').notNull(),
  snapshotJson: text('snapshot_json').notNull(),
}, (table) => ({
  pk: primaryKey({ columns: [table.tenantId, table.projectId, table.itemId] }),
}))

export const projectAnalyticsDimensionMeta = pgTable('project_analytics_dimension_meta', {
  projectId: text('project_id').primaryKey().references(() => projects.id, { onDelete: 'cascade' }),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectionVersion: integer('projection_version').notNull(),
  status: text('status').notNull(),
  lastSequence: integer('last_sequence').notNull().default(-1),
  targetSequence: integer('target_sequence'),
  updatedAt: text('updated_at').notNull(),
}, (table) => ({
  tenantProject: index('dimension_meta_tenant_project_idx').on(table.tenantId, table.projectId),
  statusCheck: check('project_analytics_dimension_meta_status_check', sql`${table.status} IN ('BUILDING','READY','FAILED')`),
}))

export const itemEvents = pgTable('item_events', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  itemId: text('item_id'),
  eventType: text('event_type').notNull(),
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
  eventTypeCheck: check('item_events_event_type_check', sql`${table.eventType} IN ('ANALYTICS_BASELINE','ITEM_CREATED','STATUS_CHANGED','POINTS_CHANGED','TYPE_CHANGED','SPRINT_CHANGED','VERSION_CHANGED','ITEM_REPARENTED','MODULE_CHANGED','LEAF_CHANGED','ITEM_ARCHIVED','ITEM_UNARCHIVED','ITEM_DELETED','TOKENS_CHANGED')`),
}))

export const sprintCycles = pgTable('sprint_cycles', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  sprintId: text('sprint_id').notNull().references(() => sprints.id, { onDelete: 'cascade' }),
  startedAt: text('started_at').notNull(),
  endedAt: text('ended_at'),
  endReason: text('end_reason'),
  source: text('source').notNull(),
}, (table) => ({
  active: index('sprint_cycles_active_idx').on(table.tenantId, table.projectId, table.sprintId, table.endedAt),
  endReasonCheck: check('sprint_cycles_end_reason_check', sql`${table.endReason} IS NULL OR ${table.endReason} IN ('SUSPENDED','CLOSED')`),
  sourceCheck: check('sprint_cycles_source_check', sql`${table.source} IN ('OPENED','MIGRATION')`),
}))

export const sprintCycleItems = pgTable('sprint_cycle_items', {
  cycleId: text('cycle_id').notNull().references(() => sprintCycles.id, { onDelete: 'cascade' }),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  itemId: text('item_id').notNull(),
  type: text('type').notNull(),
  isLeaf: boolean('is_leaf').notNull(),
  points: integer('points'),
  status: text('status').notNull(),
  moduleId: text('module_id'),
  versionId: text('version_id'),
}, (table) => ({
  pair: uniqueIndex('sprint_cycle_items_unique').on(table.cycleId, table.itemId),
}))

// ---------------------------------------------------------------------------
// ATTACHMENTS
// ---------------------------------------------------------------------------
export const attachments = pgTable('attachments', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  itemId: text('item_id').notNull(),
  filename: text('filename').notNull(),
  originalName: text('original_name').notNull(),
  mimeType: text('mime_type').notNull(),
  size: integer('size').notNull(),
  storagePath: text('storage_path').notNull(),
  storageProvider: text('storage_provider').notNull().default('local'),
  // Metadados humanos opcionais (T10): label default = original_name no upload;
  // reference_date default = data do upload; description em Markdown canônico.
  label: text('label'),
  referenceDate: text('reference_date'),
  description: text('description'),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  sizeCheck: check('attachments_size_check', sql`${table.size} >= 0`),
}))

export const tenantAttachmentSettings = pgTable('tenant_attachment_settings', {
  tenantId: text('tenant_id').primaryKey().references(() => tenants.id, { onDelete: 'cascade' }),
  enabled: boolean('enabled').notNull().default(false),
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
// CHECKLISTS
// ---------------------------------------------------------------------------
export const checklists = pgTable('checklists', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  itemId: text('item_id').notNull(),
  name: text('name').notNull(),
  position: integer('position').notNull().default(0),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  tenantIdUnique: uniqueIndex('checklists_tenant_id_id_unique').on(table.tenantId, table.id),
  positionCheck: check('checklists_position_check', sql`${table.position} >= 0`),
}))

// ---------------------------------------------------------------------------
// CHECKLIST ITEMS
// ---------------------------------------------------------------------------
export const checklistItems = pgTable('checklist_items', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  checklistId: text('checklist_id').notNull(),
  text: text('text').notNull(),
  checked: boolean('checked').notNull().default(false),
  position: integer('position').notNull().default(0),
  dueDate: text('due_date'),
  assigneeId: text('assignee_id'),
  description: text('description'),
}, (table) => ({
  positionCheck: check('checklist_items_position_check', sql`${table.position} >= 0`),
}))

// ---------------------------------------------------------------------------
// ITEM DEPENDENCIES
// ---------------------------------------------------------------------------
export const itemDependencies = pgTable('item_dependencies', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  itemId: text('item_id').notNull(),
  dependsOnItemId: text('depends_on_item_id').notNull(),
  // [TENANT] Projeto do item alvo — permite dependência cross-project.
  dependsOnProjectId: text('depends_on_project_id'),
  dependencyType: text('dependency_type').notNull().default('FS'),
  lagDays: integer('lag_days').notNull().default(0),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
}, (table) => ({
  pairUnique: uniqueIndex('item_dependencies_pair_unique').on(table.tenantId, table.itemId, table.dependsOnItemId),
  itemList: index('item_dependencies_tenant_project_item_idx').on(table.tenantId, table.projectId, table.itemId, table.createdAt),
  dependsOnList: index('item_dependencies_depends_on_idx').on(table.tenantId, table.dependsOnItemId),
  selfCheck: check('item_dependencies_self_check', sql`${table.itemId} <> ${table.dependsOnItemId}`),
  typeCheck: check('item_dependencies_type_check', sql`${table.dependencyType} IN ('FS','SS','SF','FF')`),
}))

// ---------------------------------------------------------------------------
// STORAGE CLEANUP JOBS
// ---------------------------------------------------------------------------
export const storageCleanupJobs = pgTable('storage_cleanup_jobs', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id),
  storagePath: text('storage_path').notNull(),
  resourceType: text('resource_type').notNull().default('ATTACHMENT'),
  status: text('status').notNull().default('PENDING'),
  attempts: integer('attempts').notNull().default(0),
  lastError: text('last_error'),
  availableAt: text('available_at').notNull(),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
  completedAt: text('completed_at'),
}, (table) => ({
  tenantIdUnique: uniqueIndex('storage_cleanup_jobs_tenant_id_id_unique').on(table.tenantId, table.id),
  pendingPathUnique: uniqueIndex('storage_cleanup_pending_path_unique').on(table.tenantId, table.storagePath).where(sql`${table.status} = 'PENDING'`),
  queueScan: index('storage_cleanup_queue_scan_idx').on(table.status, table.availableAt),
  attemptsCheck: check('storage_cleanup_jobs_attempts_check', sql`${table.attempts} >= 0`),
  resourceTypeCheck: check('storage_cleanup_jobs_resource_type_check', sql`${table.resourceType} IN ('ATTACHMENT')`),
  statusCheck: check('storage_cleanup_jobs_status_check', sql`${table.status} IN ('PENDING','DONE','FAILED')`),
}))

// ---------------------------------------------------------------------------
// PROJECT METRICS DAILY
// ---------------------------------------------------------------------------
export const projectMetricsDaily = pgTable('project_metrics_daily', {
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  metricDate: text('metric_date').notNull(),
  total: integer('total').notNull().default(0),
  done: integer('done').notNull().default(0),
  points: integer('points').notNull().default(0),
  donePoints: integer('done_points').notNull().default(0),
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
// ASSISTANT / AGENT
// ---------------------------------------------------------------------------
export const assistantCredentials = pgTable('assistant_credentials', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull(),
  credentialMode: text('credential_mode').notNull(),
  ciphertext: text('ciphertext').notNull(),
  ciphertextVersion: integer('ciphertext_version').notNull().default(1),
  keyPrefix: text('key_prefix'),
  scopesJson: text('scopes_json').notNull().default('[]'),
  expiresAt: text('expires_at'),
  revokedAt: text('revoked_at'),
  createdBy: text('created_by').notNull(),
  createdAt: text('created_at').notNull(),
}, (table) => ({
  tenantIdUnique: uniqueIndex('assistant_credentials_tenant_id_id_unique').on(table.tenantId, table.id),
  providerCheck: check('assistant_credentials_provider_check', sql`${table.provider} IN ('OPENAI','OPENROUTER')`),
  modeCheck: check('assistant_credentials_mode_check', sql`${table.credentialMode} IN ('API_KEY')`),
}))

export const assistantSettings = pgTable('assistant_settings', {
  tenantId: text('tenant_id').primaryKey().references(() => tenants.id, { onDelete: 'cascade' }),
  enabled: boolean('enabled').notNull().default(false),
  provider: text('provider'),
  model: text('model'),
  credentialMode: text('credential_mode'),
  credentialId: text('credential_id'),
  validationStatus: text('validation_status').notNull().default('UNVALIDATED'),
  validatedAt: text('validated_at'),
  requestsPerMinute: integer('requests_per_minute').notNull().default(10),
  maxActivePerUser: integer('max_active_per_user').notNull().default(1),
  maxActivePerTenant: integer('max_active_per_tenant').notNull().default(3),
  dailyBudgetMicros: integer('daily_budget_micros').notNull().default(100000),
  tenantDailyBudgetMicros: integer('tenant_daily_budget_micros').notNull().default(1000000),
  maxSteps: integer('max_steps').notNull().default(4),
  maxToolCalls: integer('max_tool_calls').notNull().default(8),
  maxInputTokens: integer('max_input_tokens').notNull().default(65000),
  maxOutputTokens: integer('max_output_tokens').notNull().default(4000),
  maxPayloadBytes: integer('max_payload_bytes').notNull().default(50000),
  timeoutMs: integer('timeout_ms').notNull().default(90000),
  updatedAt: text('updated_at').notNull(),
}, (table) => ({
  providerCheck: check('assistant_settings_provider_check', sql`${table.provider} IS NULL OR ${table.provider} IN ('OPENAI','OPENROUTER')`),
  validationCheck: check('assistant_settings_validation_check', sql`${table.validationStatus} IN ('UNVALIDATED','VALID','INVALID')`),
}))

export const assistantModelConfigs = pgTable('assistant_model_configs', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull(),
  model: text('model').notNull(),
  credentialId: text('credential_id').notNull(),
  position: integer('position').notNull().default(0),
  enabled: boolean('enabled').notNull().default(true),
  validationStatus: text('validation_status').notNull().default('UNVALIDATED'),
  validatedAt: text('validated_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => ({
  tenantIdUnique: uniqueIndex('assistant_model_configs_tenant_id_id_unique').on(table.tenantId, table.id),
  tenantPosition: index('assistant_model_configs_tenant_position_idx').on(table.tenantId, table.position),
  providerCheck: check('assistant_model_configs_provider_check', sql`${table.provider} IN ('OPENAI','OPENROUTER')`),
  validationCheck: check('assistant_model_configs_validation_check', sql`${table.validationStatus} IN ('UNVALIDATED','VALID','INVALID')`),
  positionCheck: check('assistant_model_configs_position_check', sql`${table.position} >= 0`),
}))

export const assistantConversations = pgTable('assistant_conversations', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull(),
  projectId: text('project_id'),
  title: text('title'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  deletedAt: text('deleted_at'),
}, (table) => ({
  userUpdated: index('assistant_conversations_tenant_user_updated_idx').on(table.tenantId, table.userId, table.updatedAt),
}))

export const assistantMessages = pgTable('assistant_messages', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  conversationId: text('conversation_id').notNull(),
  userId: text('user_id'),
  role: text('role').notNull(),
  content: text('content').notNull(),
  metadataJson: text('metadata_json'),
  createdAt: text('created_at').notNull(),
}, (table) => ({
  conversationCreated: index('assistant_messages_tenant_conversation_created_idx').on(table.tenantId, table.conversationId, table.createdAt),
  roleCheck: check('assistant_messages_role_check', sql`${table.role} IN ('USER','ASSISTANT','SYSTEM','TOOL')`),
}))

export const assistantRuns = pgTable('assistant_runs', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  conversationId: text('conversation_id').notNull(),
  userId: text('user_id').notNull(),
  credentialId: text('credential_id'),
  model: text('model'),
  status: text('status').notNull().default('QUEUED'),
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
  cancelRequested: integer('cancel_requested').notNull().default(0),
}, (table) => ({
  conversationStatus: index('assistant_runs_tenant_conversation_status_idx').on(table.tenantId, table.conversationId, table.status),
  idempotency: uniqueIndex('assistant_runs_tenant_user_idempotency_unique').on(table.tenantId, table.userId, table.idempotencyKey),
  queueScan: index('agent_queue_scan_idx').on(table.status, table.nextAttemptAt),
  statusCheck: check('assistant_runs_status_check', sql`${table.status} IN ('QUEUED','RUNNING','WAITING_USER','WAITING_APPROVAL','COMPLETED','FAILED','CANCELLED','EXPIRED')`),
}))

export const assistantEvents = pgTable('assistant_events', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  runId: text('run_id').notNull(),
  sequence: integer('sequence').notNull(),
  eventType: text('event_type').notNull(),
  payloadJson: text('payload_json').notNull().default('{}'),
  createdAt: text('created_at').notNull(),
}, (table) => ({
  runSequence: uniqueIndex('assistant_events_tenant_run_sequence_unique').on(table.tenantId, table.runId, table.sequence),
  runCreated: index('assistant_events_tenant_run_created_idx').on(table.tenantId, table.runId, table.createdAt),
  eventTypeCheck: check('assistant_events_event_type_check', sql`${table.eventType} IN ('RUN_CREATED','RUN_STARTED','TEXT_DELTA','TOOL_STARTED','TOOL_COMPLETED','QUESTION','APPROVAL_REQUIRED','APPROVAL_DECIDED','RUN_FAILED','RUN_CANCELLED','RUN_COMPLETED')`),
}))

export const assistantToolCalls = pgTable('assistant_tool_calls', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  runId: text('run_id').notNull(),
  toolName: text('tool_name').notNull(),
  riskLevel: text('risk_level').notNull(),
  status: text('status').notNull().default('PENDING'),
  argumentsJson: text('arguments_json').notNull().default('{}'),
  resultSummary: text('result_summary'),
  operationHash: text('operation_hash'),
  idempotencyKey: text('idempotency_key'),
  createdAt: text('created_at').notNull(),
  startedAt: text('started_at'),
  finishedAt: text('finished_at'),
}, (table) => ({
  runCreated: index('assistant_tool_calls_tenant_run_created_idx').on(table.tenantId, table.runId, table.createdAt),
  operation: index('assistant_tool_calls_tenant_operation_hash_idx').on(table.tenantId, table.operationHash),
  riskLevelCheck: check('assistant_tool_calls_risk_level_check', sql`${table.riskLevel} IN ('READ','LOW','MEDIUM','HIGH','DESTRUCTIVE')`),
  statusCheck: check('assistant_tool_calls_status_check', sql`${table.status} IN ('PENDING','WAITING_APPROVAL','RUNNING','COMPLETED','FAILED','REJECTED','CANCELLED')`),
}))

export const assistantApprovals = pgTable('assistant_approvals', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  runId: text('run_id').notNull(),
  toolCallId: text('tool_call_id'),
  status: text('status').notNull().default('PENDING'),
  previewJson: text('preview_json').notNull(),
  operationHash: text('operation_hash').notNull(),
  expiresAt: text('expires_at').notNull(),
  decidedBy: text('decided_by'),
  decidedAt: text('decided_at'),
  createdAt: text('created_at').notNull(),
}, (table) => ({
  pending: index('assistant_approvals_tenant_status_expiry_idx').on(table.tenantId, table.status, table.expiresAt),
  operation: uniqueIndex('assistant_approvals_run_operation_hash_unique').on(table.tenantId, table.runId, table.operationHash),
  statusCheck: check('assistant_approvals_status_check', sql`${table.status} IN ('PENDING','APPROVED','REJECTED','EXPIRED','CANCELLED')`),
}))

// Preferências do Board por usuário e projeto (change concluidas-recentes).
// FKs compostas com cascade declaradas na migration 0036.
export const userProjectPreferences = pgTable('user_project_preferences', {
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull(),
  projectId: text('project_id').notNull(),
  preferences: text('preferences').notNull().default('{}'),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
}, (table) => ({
  pk: primaryKey({ columns: [table.tenantId, table.userId, table.projectId] }),
}))

// ---------------------------------------------------------------------------
// NOTIFICAÇÕES — módulo opcional por tenant (change notifications-module)
// FKs compostas, índices parciais e defaults são replicados na migration manual.
// ---------------------------------------------------------------------------

export const notificationEvents = pgTable('notification_events', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId: text('project_id'),
  eventKey: text('event_key').notNull(),
  actorId: text('actor_id'),
  actorKind: text('actor_kind').notNull().default('SYSTEM'),
  itemId: text('item_id'),
  itemTitleSnapshot: text('item_title_snapshot'),
  payloadJson: text('payload_json').notNull().default('{}'),
  occurredAt: text('occurred_at').notNull(),
  idempotencyKey: text('idempotency_key').notNull(),
  status: text('status').notNull().default('PENDING'),
  attempts: integer('attempts').notNull().default(0),
  lastError: text('last_error'),
  expandedAt: text('expanded_at'),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  idempotencyUnique: uniqueIndex('notification_events_tenant_idempotency_unique').on(table.tenantId, table.idempotencyKey),
  queueScan: index('notification_events_queue_scan_idx').on(table.status, table.occurredAt),
  tenantProjectDate: index('notification_events_tenant_project_date_idx').on(table.tenantId, table.projectId, table.occurredAt),
  tenantItem: index('notification_events_tenant_item_idx').on(table.tenantId, table.itemId),
  actorCheck: check('notification_events_actor_check', sql`${table.actorKind} IN ('USER','AGENT','SYSTEM','API_KEY')`),
  statusCheck: check('notification_events_status_check', sql`${table.status} IN ('PENDING','EXPANDED','FAILED')`),
  attemptsCheck: check('notification_events_attempts_check', sql`${table.attempts} >= 0`),
}))

export const notifications = pgTable('notifications', {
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
}))

export const notificationDeliveries = pgTable('notification_deliveries', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  notificationId: text('notification_id').notNull(),
  userId: text('user_id').notNull(),
  channel: text('channel').notNull().default('EMAIL'),
  status: text('status').notNull().default('PENDING'),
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
  channelCheck: check('notification_deliveries_channel_check', sql`${table.channel} = 'EMAIL'`),
  statusCheck: check('notification_deliveries_status_check', sql`${table.status} IN ('PENDING','SENDING','SENT','FAILED','DEAD_LETTER','SUPPRESSED','PAUSED')`),
  attemptsCheck: check('notification_deliveries_attempts_check', sql`${table.attempts} >= 0`),
}))

export const notificationDigestRuns = pgTable('notification_digest_runs', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull(),
  localDate: text('local_date').notNull(),
  status: text('status').notNull().default('PENDING'),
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
  statusCheck: check('notification_digest_runs_status_check', sql`${table.status} IN ('PENDING','SENDING','SENT','EMPTY','FAILED')`),
  attemptsCheck: check('notification_digest_runs_attempts_check', sql`${table.attempts} >= 0`),
}))

export const itemWatchers = pgTable('item_watchers', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId: text('project_id').notNull(),
  itemId: text('item_id').notNull(),
  userId: text('user_id').notNull(),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  watcherUnique: uniqueIndex('item_watchers_tenant_item_user_unique').on(table.tenantId, table.itemId, table.userId),
  watcherUser: index('item_watchers_tenant_user_idx').on(table.tenantId, table.userId),
}))

// ---------------------------------------------------------------------------
// ITEM_COMMENTS — comentários e respostas em thread (profundidade 2)
// [TENANT] tenant_id obrigatório em toda query
// ---------------------------------------------------------------------------
export const itemComments = pgTable('item_comments', {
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
}))

export const itemCommentLikes = pgTable('item_comment_likes', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  commentId: text('comment_id').notNull(),
  userId: text('user_id').notNull(),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  likeUnique: uniqueIndex('item_comment_likes_tenant_comment_user_unique').on(table.tenantId, table.commentId, table.userId),
  commentIdx: index('item_comment_likes_tenant_comment_idx').on(table.tenantId, table.commentId),
}))

export const userNotificationPreferences = pgTable('user_notification_preferences', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull(),
  eventKey: text('event_key').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  emailEnabled: boolean('email_enabled').notNull().default(true),
  emailTiming: text('email_timing').notNull().default('IMMEDIATE'),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
}, (table) => ({
  preferenceUnique: uniqueIndex('user_notification_preferences_tenant_user_event_unique').on(table.tenantId, table.userId, table.eventKey),
  timingCheck: check('user_notification_preferences_timing_check', sql`${table.emailTiming} IN ('IMMEDIATE','DIGEST','BOTH')`),
}))

export const userNotificationProjectExclusions = pgTable('user_notification_project_exclusions', {
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull(),
  projectId: text('project_id').notNull(),
  createdAt: text('created_at').notNull().default(defaultNowIso()),
}, (table) => ({
  pk: primaryKey({ columns: [table.tenantId, table.userId, table.projectId] }),
  userScan: index('user_notification_project_exclusions_user_idx').on(table.tenantId, table.userId),
}))

export const notificationCatalogSettings = pgTable('notification_catalog_settings', {
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  eventKey: text('event_key').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  mandatory: boolean('mandatory').notNull().default(false),
  defaultEnabled: boolean('default_enabled').notNull().default(true),
  defaultEmailEnabled: boolean('default_email_enabled').notNull().default(true),
  defaultEmailTiming: text('default_email_timing').notNull().default('IMMEDIATE'),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
}, (table) => ({
  pk: primaryKey({ columns: [table.tenantId, table.eventKey] }),
  timingCheck: check('notification_catalog_settings_timing_check', sql`${table.defaultEmailTiming} IN ('IMMEDIATE','DIGEST','BOTH')`),
}))

export const tenantNotificationSettings = pgTable('tenant_notification_settings', {
  tenantId: text('tenant_id').primaryKey().references(() => tenants.id, { onDelete: 'cascade' }),
  enabled: boolean('enabled').notNull().default(false),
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

export const tenantEmailSettings = pgTable('tenant_email_settings', {
  tenantId: text('tenant_id').primaryKey().references(() => tenants.id, { onDelete: 'cascade' }),
  provider: text('provider'),
  enabled: boolean('enabled').notNull().default(false),
  fromAddress: text('from_address'),
  fromName: text('from_name'),
  replyTo: text('reply_to'),
  smtpHost: text('smtp_host'),
  smtpPort: integer('smtp_port'),
  smtpSecure: boolean('smtp_secure').notNull().default(true),
  smtpUser: text('smtp_user'),
  graphTenantId: text('graph_tenant_id'),
  graphClientId: text('graph_client_id'),
  graphSender: text('graph_sender'),
  secretCiphertext: text('secret_ciphertext'),
  secretVersion: integer('secret_version'),
  validationStatus: text('validation_status').notNull().default('UNVALIDATED'),
  validatedAt: text('validated_at'),
  lastTestedAt: text('last_tested_at'),
  pausedAt: text('paused_at'),
  pauseReason: text('pause_reason'),
  updatedAt: text('updated_at').notNull().default(defaultNowIso()),
}, (table) => ({
  providerCheck: check('tenant_email_settings_provider_check', sql`${table.provider} IS NULL OR ${table.provider} IN ('SMTP','MICROSOFT_GRAPH')`),
  statusCheck: check('tenant_email_settings_status_check', sql`${table.validationStatus} IN ('UNVALIDATED','VALID','INVALID')`),
}))

export const userInvitations = pgTable('user_invitations', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull(),
  email: text('email').notNull(),
  tokenHash: text('token_hash').notNull(),
  status: text('status').notNull().default('PENDING'),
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
  statusCheck: check('user_invitations_status_check', sql`${table.status} IN ('PENDING','SENT','FAILED','ACCEPTED','EXPIRED','REVOKED')`),
  attemptsCheck: check('user_invitations_attempts_check', sql`${table.emailAttempts} >= 0`),
}))

// ---------------------------------------------------------------------------
// PROJECT_PRESENCE — presença leve por projeto (uma linha por usuário/projeto)
// [TENANT] Presente sempre isolada por tenant e projeto; FKs compostas e cascata
// são declaradas na migration PostgreSQL.
// ---------------------------------------------------------------------------
export const projectPresence = pgTable('project_presence', {
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  projectId: text('project_id').notNull(),
  userId: text('user_id').notNull(),
  lastSeenAt: text('last_seen_at').notNull().default(defaultNowIso()),
}, (table) => ({
  pk: primaryKey({ columns: [table.tenantId, table.projectId, table.userId] }),
  activeLookup: index('project_presence_tenant_project_last_seen_idx').on(table.tenantId, table.projectId, table.lastSeenAt),
}))

export const notificationIncidents = pgTable('notification_incidents', {
  id: text('id').primaryKey(),
  tenantId: text('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  status: text('status').notNull().default('OPEN'),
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
