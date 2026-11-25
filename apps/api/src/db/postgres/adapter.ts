import { randomBytes, randomUUID } from 'node:crypto'
import { createPostgresNotificationExpansionPort } from './notificationExpansion'
import { createPostgresItemWatchPort } from './itemWatches'
import { createPostgresCommentPort } from './comments'
import { createPostgresNotificationCenterPort } from './notificationCenter'
import { createPostgresNotificationDeliveryPort } from './notificationDeliveries'
import { createPostgresNotificationDigestPort } from './notificationDigest'
import { createPostgresNotificationMaintenancePort } from './notificationMaintenance'
import { createPostgresNotificationIncidentPort } from './notificationIncidents'
import { createPostgresUserInvitationPort } from './userInvitations'
import { createPostgresNotificationPreferencesPort } from './notificationPreferences'
import { createPostgresNotificationProjectFilterPort } from './notificationProjectFilters'
import { DEFAULT_NOTIFICATION_SETTINGS, extractMentionEmails } from '@azy-board/domain'
import type { Pool, PoolClient } from 'pg'
import type {
  ApiKeyListRecord,
  ApiKeyRecord,
  ColumnRecord,
  CostCenterRecord,
  ExportMappingRecord,
  ItemLogRecord,
  ItemLinkRecord,
  ItemDependencyRecord,
  ItemDependencyWithTarget,
  ItemRecord,
  MembershipRecord,
  MemberCandidatePage,
  MemberCandidateQuery,
  MemberCandidateRecord,
  PlanningGapQueryRequest,
  PlanningGapSnapshotRecord,
  StructureDuplicationResult,
  SprintTransitionCandidate,
  SprintTransitionResult,
  ModuleRecord,
  MutationContext,
  PersistenceContext,
  ProjectMemberDetails,
  ProjectProgressAggregateRow,
  ProjectRecord,
  ProjectIntegrationRecord,
  OAuthAuthorizationCodeRecord,
  OAuthClientRecord,
  OAuthGrantRecord,
  OAuthTokenRecord,
  IntegrationMessageRecord,
  IntegrationMessageStatus,
  ProjectVersionRecord,
  PublicUserRecord,
  SquadRecord,
  SquadSummaryRecord,
  TagRecord,
  TenantRecord,
  UserCredentialRecord,
} from '../../persistence/models'
import type {
  AttachmentRecord,
  AttachmentPatch,
  ChecklistItemRecord,
  ChecklistProgressRecord,
  ChecklistRecord,
  DashboardHoursAuthorRow,
  DashboardHoursFilter,
  DashboardAgingDetailItem,
  DashboardLeafItemPageOptions,
  DashboardLeafPopulation,
  DashboardDimensionProjectionMeta,
  DashboardDimensionSnapshotRecord,
  DashboardMemberRow,
  DashboardPopulationFilter,
  DashboardSnapshotAggregateRow,
  DashboardTokenGroupBy,
  DashboardTokenGroupRow,
  DashboardTransitionRecord,
  ItemEventRecord,
  ItemWithRelationsRecord,
  AssistantModelConfigRecord,
  NewAttachmentRecord,
  NewItemLinkRecord,
  ItemDependencyPatch,
  NewItemDependencyRecord,
  SaveAvatarRecord,
  SprintCycleItemRecord,
  SprintCycleRecord,
  SprintRecord,
  StorageCleanupJobRecord,
  StoredAvatarRecord,
  NotificationEventRecord,
  TenantAttachmentSettingsRecord,
  TenantEmailSettingsRecord,
  TenantNotificationSettingsRecord,
} from '../../persistence/models'
import type {
  BatchItemCreateOperation,
  BatchItemCreateResult,
  BatchItemUpdate,
  ChecklistItemPatch,
  ColumnPatch,
  CostCenterPatch,
  DomainEventRecord,
  ItemLogPatch,
  ItemLinkPatch,
  ItemPatch,
  ModulePatch,
  NewApiKeyRecord,
  NewColumnRecord,
  NewModuleRecord,
  NewProjectMembership,
  NewProjectRecord,
  NewSquadRecord,
  NewTenantRecord,
  NewUserRecord,
  PersistencePorts,
  ProjectMembershipPatch,
  ProjectPatch,
  TagPatch,
  UserPreferencesPatch,
  UserListPage,
  UserListQuery,
  AssistantModelConfigPatch,
  NewAssistantModelConfig,
} from '../../persistence/ports'
import { generateId } from '../../utils/id'
import { nextSequenceCode as computeNextSequenceCode, sequencePrefix } from '../../utils/sequenceCode'
import { IdempotencyConflictError, IdempotentReplaySignal } from '../../persistence/idempotency'
import { buildBatchUpdateResponse } from '../../persistence/commandResponses'
import { DOMAIN_EVENT_TYPES } from '../../persistence/domainEvents'
import { applyDimensionProjectionBackfill, applyDimensionProjectionBaselineBackfill, readItemSnapshot, readItemSnapshots, recordDeletedItemEventsBatch, recordItemEvent, type PgItemSnapshot } from './itemAnalytics'
import { DASHBOARD_DIMENSION_PROJECTION_VERSION } from '../../services/dashboardDimensionProjection'
import { fingerprintSource, validateDuplicationDestination, StructureDuplicationError, type SourceChecklistFact, type SourceFacts, type SourceLinkFact } from '../../services/structureDuplication'
import { fingerprintTransition } from '../../services/sprintTransition'
import { buildPlanningGapSnapshot, planningGapPage, type PlanningGapCandidate } from '../../services/planningGaps'
import { parseAncestorIds, touchedItemIds } from '../itemTouch'
import { statusMappingRelocationActivity } from '../statusMappingActivity'
import { foldNameForSearch, likeContainsPattern, nameSortKeySql } from '../nameNormalization'
import { parseColumnStatuses, serializeColumnStatuses } from '../columnStatuses'
import type { BoardMode, ColumnBaseStatus, TaskStatus } from '@azy-board/domain'
import { DEFAULT_CARD_OPEN_MODE, isCardOpenMode, parseStoredKeyboardShortcuts, serializeKeyboardShortcuts } from '@azy-board/ui-contracts'

/** Mesmo limite de profundidade hierárquica usado pelos comandos SQLite. */
const MAX_HIERARCHY_DEPTH = 50

// ---------------------------------------------------------------------------
// Mapeamento de linhas SQL para records de domínio
// ---------------------------------------------------------------------------

interface PgRow {
  [key: string]: unknown
}

/** Documento de preferências gravado como JSON; ausente ou corrompido vira `{}`. */
function parsePgPreferencesDocument(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {}
  } catch {
    return {}
  }
}

function mapUser(row: PgRow): UserCredentialRecord {
  return {
    id: row.id as string, tenantId: row.tenant_id as string, email: row.email as string,
    passwordHash: row.password_hash as string, name: row.name as string,
    globalGroup: row.global_group as UserCredentialRecord['globalGroup'],
    avatarUrl: row.avatar_url as string | null,
    theme: row.theme as UserCredentialRecord['theme'],
    lightShellTheme: row.light_shell_theme as UserCredentialRecord['lightShellTheme'],
    language: row.language as UserCredentialRecord['language'],
    autoThemeByTime: row.auto_theme_by_time as boolean,
    isActive: (row.is_active as boolean | undefined) ?? true,
    lastLoginAt: (row.last_login_at as string | null | undefined) ?? null,
    sessionsInvalidatedAt: (row.sessions_invalidated_at as string | null | undefined) ?? null,
    // P2 — nulo/inválido no banco vira o padrão (usuário que nunca escolheu).
    cardOpenMode: isCardOpenMode(row.card_open_mode) ? row.card_open_mode : DEFAULT_CARD_OPEN_MODE,
    keyboardShortcuts: parseStoredKeyboardShortcuts(row.keyboard_shortcuts),
  }
}

function mapPublicUser(row: PgRow): PublicUserRecord {
  const { passwordHash: _, sessionsInvalidatedAt: _sessionsInvalidatedAt, ...rest } = mapUser(row)
  return rest
}

function mapTenant(row: PgRow): TenantRecord {
  return { id: row.id as string, name: row.name as string, slug: row.slug as string, createdAt: row.created_at as string }
}

function mapOAuthGrantRow(row: PgRow): OAuthGrantRecord {
  return {
    id: String(row.id), tenantId: String(row.tenant_id), userId: String(row.user_id), clientId: String(row.client_id),
    clientName: String(row.client_name), scope: String(row.scope), resource: String(row.resource),
    projectId: (row.project_id as string | null) ?? null, createdAt: String(row.created_at),
    lastUsedAt: (row.last_used_at as string | null) ?? null, revokedAt: (row.revoked_at as string | null) ?? null,
  }
}

function mapApiKey(row: PgRow): ApiKeyRecord {
  return {
    id: row.id as string, tenantId: row.tenant_id as string, ownerId: row.owner_id as string,
    name: row.name as string, keyHash: row.key_hash as string,
    aiModelName: row.ai_model_name as string | null,
    projectScope: row.project_scope as string | null,
    permissionScope: row.permission_scope as string | null,
    expiresAt: row.expires_at as string | null,
    revokedAt: row.revoked_at as string | null,
    createdAt: row.created_at as string,
    lastUsedAt: row.last_used_at as string | null,
  }
}

function mapProject(row: PgRow): ProjectRecord {
  return {
    id: row.id as string, tenantId: row.tenant_id as string, name: row.name as string,
    description: row.description as string | null,
    boardMode: row.board_mode as ProjectRecord['boardMode'],
    simpleStoryId: row.simple_story_id as string | null,
    hideModules: row.hide_modules as boolean,
    hideEpics: row.hide_epics as boolean,
    managerUserId: row.manager_user_id as string | null,
    isRestricted: row.is_restricted as boolean,
    isHidden: row.is_hidden as boolean,
    isArchived: row.is_archived as boolean,
    advancedChecklists: row.advanced_checklists as boolean,
    statusMappingMode: (row.status_mapping_mode as ProjectRecord['statusMappingMode'] | null) ?? 'LEGACY',
    startDate: row.start_date as string | null,
    plannedEndDate: row.planned_end_date as string | null,
    plannedPoints: row.planned_points as number | null,
    plannedHours: row.planned_hours as number | null,
    scope: row.scope as string | null,
    icon: row.icon as string | null,
    color: row.color as string | null,
    createdAt: row.created_at as string,
  }
}

function mapColumn(row: PgRow): ColumnRecord {
  return {
    id: row.id as string, tenantId: row.tenant_id as string, projectId: row.project_id as string,
    name: row.name as string, baseStatus: row.base_status as ColumnRecord['baseStatus'],
    progressWeight: (row.progress_weight as number | null) ?? null,
    statuses: parseColumnStatuses(row.statuses),
    position: row.position as number,
  }
}

function mapModule(row: PgRow): ModuleRecord {
  return {
    id: row.id as string, tenantId: row.tenant_id as string, projectId: row.project_id as string,
    name: row.name as string, description: row.description as string | null,
    position: row.position as number,
  }
}

function mapSquad(row: PgRow): SquadRecord {
  return {
    id: row.id as string, tenantId: row.tenant_id as string, projectId: row.project_id as string,
    name: row.name as string, createdAt: row.created_at as string,
  }
}

function mapMembership(row: PgRow): MembershipRecord {
  return {
    id: row.id as string, tenantId: row.tenant_id as string, projectId: row.project_id as string,
    userId: row.user_id as string, squadId: row.squad_id as string | null,
    role: row.role as MembershipRecord['role'], createdAt: row.created_at as string,
  }
}

function mapItem(row: PgRow): ItemRecord {
  return {
    id: row.id as string, tenantId: row.tenant_id as string, projectId: row.project_id as string,
    type: row.type as ItemRecord['type'], sequenceCode: row.sequence_code as string | null,
    parentId: row.parent_id as string | null, moduleId: row.module_id as string | null,
    columnId: row.column_id as string | null, ancestryPath: row.ancestry_path as string,
    title: row.title as string, description: row.description as string | null,
    persona: row.persona as string | null, goal: row.goal as string | null,
    benefit: row.benefit as string | null,
    acceptanceCriteria: row.acceptance_criteria as string | null,
    notes: row.notes as string | null,
    status: row.status as ItemRecord['status'],
    statusBeforeArchive: row.status_before_archive as ItemRecord['statusBeforeArchive'],
    costCenterId: row.cost_center_id as string | null,
    priority: row.priority as ItemRecord['priority'],
    points: row.points as number | null,
    tokensInput: row.tokens_input as number | null,
    tokensOutput: row.tokens_output as number | null,
    assigneeId: row.assignee_id as string | null,
    assigneeApiKeyId: row.assignee_api_key_id as string | null,
    blockedReason: row.blocked_reason as string | null,
    position: row.position as number,
    startDate: row.start_date as string | null,
    dueDate: row.due_date as string | null,
    externalSource: row.external_source as string | null,
    externalRef: row.external_ref as string | null,
    assigneeLabel: row.assignee_label as string | null,
    actualStartDate: row.actual_start_date as string | null,
    actualDueDate: row.actual_due_date as string | null,
    authorId: row.author_id as string | null,
    versionId: row.version_id as string | null,
    icon: row.icon as string | null,
    color: row.color as string | null,
    completedAt: (row.completed_at as string | null | undefined) ?? null,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  }
}

function mapSprint(row: PgRow): SprintRecord {
  return {
    id: row.id as string, tenantId: row.tenant_id as string, projectId: row.project_id as string,
    name: row.name as string, status: row.status as SprintRecord['status'],
    startDate: row.start_date as string, endDate: row.end_date as string,
    createdAt: row.created_at as string,
  }
}

function mapVersion(row: PgRow): ProjectVersionRecord {
  return {
    id: row.id as string, tenantId: row.tenant_id as string, projectId: row.project_id as string,
    name: row.name as string, releaseDate: row.release_date as string | null,
    description: row.description as string | null,
    status: row.status as ProjectVersionRecord['status'],
    position: row.position as number, createdAt: row.created_at as string,
  }
}

// [TENANT] O JSON é persistido como texto; a leitura tolera registros legados
// inválidos sem derrubar a listagem do projeto.
function mapExportMapping(row: PgRow): ExportMappingRecord {
  let fields: ExportMappingRecord['fields'] = []
  try {
    const parsed = JSON.parse(String(row.fields_json ?? '[]')) as unknown
    if (Array.isArray(parsed)) {
      fields = parsed.filter((field): field is ExportMappingRecord['fields'][number] => (
        Boolean(field) && typeof field === 'object'
        && typeof (field as { source?: unknown }).source === 'string'
        && typeof (field as { target?: unknown }).target === 'string'
      ))
    }
  } catch {
    fields = []
  }
  return {
    id: row.id as string, projectId: row.project_id as string, name: row.name as string, fields,
    createdAt: row.created_at as string, updatedAt: row.updated_at as string,
  }
}

function mapCostCenter(row: PgRow): CostCenterRecord {
  return {
    id: row.id as string, tenantId: row.tenant_id as string, projectId: row.project_id as string,
    code: row.code as string, description: row.description as string | null,
    sortOrder: row.sort_order as number, createdAt: row.created_at as string,
  }
}

function mapTag(row: PgRow): TagRecord {
  return {
    id: row.id as string, tenantId: row.tenant_id as string, projectId: row.project_id as string,
    name: row.name as string, color: row.color as string,
  }
}

function mapChecklistItem(row: PgRow): ChecklistItemRecord {
  return {
    id: row.id as string, tenantId: row.tenant_id as string,
    checklistId: row.checklist_id as string, text: row.text as string,
    checked: row.checked as boolean, position: row.position as number,
    dueDate: row.due_date as string | null,
    assigneeId: row.assignee_id as string | null,
    description: row.description as string | null,
  }
}

function mapChecklist(row: PgRow, items: ChecklistItemRecord[]): ChecklistRecord {
  return {
    id: row.id as string, tenantId: row.tenant_id as string,
    itemId: row.item_id as string, name: row.name as string,
    position: row.position as number, createdAt: row.created_at as string, items,
  }
}

// [B20] O autor do log é hidratado pela junção com `users` na leitura. Sem isso o
// painel Histórico não tem nome para exibir e cai no rótulo genérico "Humano".
function mapItemLog(row: PgRow, author: { id: string; name: string; avatarUrl: string | null } | null = null): ItemLogRecord {
  return {
    id: row.id as string, tenantId: row.tenant_id as string, itemId: row.item_id as string,
    authorId: row.author_id as string | null, type: row.type as ItemLogRecord['type'],
    actorType: row.actor_type as ItemLogRecord['actorType'],
    actorLabel: row.actor_label as string | null,
    source: row.source as ItemLogRecord['source'],
    activity: row.activity as string,
    durationMin: row.duration_min as number | null,
    createdAt: row.created_at as string, updatedAt: row.updated_at as string,
    author,
  }
}

// Colunas extras do LEFT JOIN em `users` usadas para montar o autor do log.
const itemLogAuthorColumns = 'u.name AS author_name, u.avatar_url AS author_avatar_url'
const itemLogAuthorJoin = 'LEFT JOIN users u ON u.tenant_id = l.tenant_id AND u.id = l.author_id'

function mapItemLogRow(row: PgRow): ItemLogRecord {
  const authorName = row.author_name as string | null
  const authorId = row.author_id as string | null
  return mapItemLog(row, authorId && authorName
    ? { id: authorId, name: authorName, avatarUrl: (row.author_avatar_url as string | null) ?? null }
    : null)
}

function mapAttachment(row: PgRow): AttachmentRecord {
  return {
    id: row.id as string, tenantId: row.tenant_id as string, itemId: row.item_id as string,
    fileName: row.filename as string, originalName: row.original_name as string,
    mimeType: row.mime_type as string, sizeBytes: row.size as number,
    storagePath: row.storage_path as string, storageProvider: (row.storage_provider ?? 'local') as 'local' | 's3',
    label: (row.label ?? null) as string | null, referenceDate: (row.reference_date ?? null) as string | null,
    description: (row.description ?? null) as string | null,
    createdAt: row.created_at as string,
  }
}

function mapItemLink(row: PgRow): ItemLinkRecord {
  return {
    id: row.id as string, tenantId: row.tenant_id as string, projectId: row.project_id as string,
    itemId: row.item_id as string, name: row.name as string, url: row.url as string,
    description: row.description as string | null,
    createdAt: row.created_at as string, updatedAt: row.updated_at as string,
  }
}

function mapItemDependency(row: PgRow): ItemDependencyRecord {
  return {
    id: row.id as string, tenantId: row.tenant_id as string, projectId: row.project_id as string,
    itemId: row.item_id as string, dependsOnItemId: row.depends_on_item_id as string,
    dependsOnProjectId: (row.depends_on_project_id ?? null) as string | null,
    dependencyType: row.dependency_type as ItemDependencyRecord['dependencyType'],
    lagDays: Number(row.lag_days), createdAt: row.created_at as string, updatedAt: row.updated_at as string,
  }
}

function mapItemDependencyWithTarget(row: PgRow): ItemDependencyWithTarget {
  return {
    ...mapItemDependency(row),
    dependsOn: {
      id: row.depends_on_item_id as string,
      title: (row.target_title ?? '') as string,
      type: row.target_type as ItemDependencyWithTarget['dependsOn']['type'],
      sequenceCode: (row.target_sequence_code ?? null) as string | null,
      projectId: (row.target_project_id ?? row.project_id) as string,
      projectName: (row.target_project_name ?? null) as string | null,
    },
  }
}

async function readItemDependencyWithTargetPg(client: PoolClient, tenantId: string, itemId: string, dependencyId: string): Promise<ItemDependencyWithTarget> {
  const result = await client.query(
    `SELECT d.*, i.title AS target_title, i.type AS target_type, i.sequence_code AS target_sequence_code,
            i.project_id AS target_project_id, p.name AS target_project_name
     FROM item_dependencies d
     JOIN items i ON i.id = d.depends_on_item_id AND i.tenant_id = d.tenant_id
     LEFT JOIN projects p ON p.id = i.project_id AND p.tenant_id = d.tenant_id
     WHERE d.tenant_id = $1 AND d.item_id = $2 AND d.id = $3`,
    [tenantId, itemId, dependencyId],
  )
  return mapItemDependencyWithTarget(result.rows[0] as PgRow)
}

function mapStorageCleanupJob(row: PgRow): StorageCleanupJobRecord {
  return {
    id: row.id as string, tenantId: row.tenant_id as string,
    storagePath: row.storage_path as string,
    resourceType: row.resource_type as StorageCleanupJobRecord['resourceType'],
    status: row.status as StorageCleanupJobRecord['status'],
    attempts: row.attempts as number,
    lastError: row.last_error as string | null,
    availableAt: row.available_at as string,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    completedAt: row.completed_at as string | null,
  }
}

function mapAssistantSettings(row: PgRow) {
  return {
    tenantId: row.tenant_id as string, enabled: row.enabled as boolean,
    provider: row.provider as 'OPENAI' | 'OPENROUTER' | null, model: row.model as string | null,
    credentialMode: row.credential_mode as 'API_KEY' | null, credentialId: row.credential_id as string | null,
    validationStatus: row.validation_status as 'UNVALIDATED' | 'VALID' | 'INVALID',
    validatedAt: row.validated_at as string | null,
    updatedAt: row.updated_at as string,
    requestsPerMinute: row.requests_per_minute as number,
    maxActivePerUser: row.max_active_per_user as number,
    maxActivePerTenant: row.max_active_per_tenant as number,
    dailyBudgetMicros: row.daily_budget_micros as number,
    tenantDailyBudgetMicros: row.tenant_daily_budget_micros as number,
    maxSteps: row.max_steps as number, maxToolCalls: row.max_tool_calls as number,
    maxInputTokens: row.max_input_tokens as number, maxOutputTokens: row.max_output_tokens as number,
    maxPayloadBytes: row.max_payload_bytes as number, timeoutMs: row.timeout_ms as number,
  }
}

const governanceSqlColumns = {
  requestsPerMinute: 'requests_per_minute',
  maxActivePerUser: 'max_active_per_user',
  maxActivePerTenant: 'max_active_per_tenant',
  dailyBudgetMicros: 'daily_budget_micros',
  tenantDailyBudgetMicros: 'tenant_daily_budget_micros',
  maxSteps: 'max_steps',
  maxToolCalls: 'max_tool_calls',
  maxInputTokens: 'max_input_tokens',
  maxOutputTokens: 'max_output_tokens',
  maxPayloadBytes: 'max_payload_bytes',
  timeoutMs: 'timeout_ms',
} as const

function mapAssistantModelConfig(row: PgRow): AssistantModelConfigRecord {
  return {
    id: row.id as string, tenantId: row.tenant_id as string,
    provider: row.provider as AssistantModelConfigRecord['provider'], model: row.model as string,
    credentialId: row.credential_id as string, keyPrefix: row.key_prefix as string | null,
    position: row.position as number, enabled: row.enabled as boolean,
    validationStatus: row.validation_status as AssistantModelConfigRecord['validationStatus'],
    validatedAt: row.validated_at as string | null, createdAt: row.created_at as string, updatedAt: row.updated_at as string,
  }
}

function mapAssistantCredential(row: PgRow) {
  return {
    id: row.id as string, tenantId: row.tenant_id as string,
    provider: row.provider as 'OPENAI' | 'OPENROUTER', ciphertext: row.ciphertext as string,
    ciphertextVersion: row.ciphertext_version as number,
    revokedAt: row.revoked_at as string | null,
  }
}

function mapAssistantConversation(row: PgRow) {
  return {
    id: row.id as string, tenantId: row.tenant_id as string, userId: row.user_id as string,
    projectId: row.project_id as string | null, title: row.title as string | null,
    createdAt: row.created_at as string, updatedAt: row.updated_at as string,
    deletedAt: row.deleted_at as string | null,
  }
}

function mapAssistantMessage(row: PgRow) {
  return {
    id: row.id as string, tenantId: row.tenant_id as string,
    conversationId: row.conversation_id as string, userId: row.user_id as string | null,
    role: row.role as 'USER' | 'ASSISTANT' | 'SYSTEM' | 'TOOL', content: row.content as string,
    metadataJson: row.metadata_json as string | null, createdAt: row.created_at as string,
  }
}

function mapAssistantRun(row: PgRow) {
  return {
    id: row.id as string, tenantId: row.tenant_id as string,
    conversationId: row.conversation_id as string, userId: row.user_id as string,
    status: row.status as 'QUEUED' | 'RUNNING' | 'WAITING_USER' | 'WAITING_APPROVAL' | 'COMPLETED' | 'FAILED' | 'CANCELLED' | 'EXPIRED',
    model: row.model as string | null,
    currentCursor: row.current_cursor as number,
    inputTokens: row.input_tokens as number | null, outputTokens: row.output_tokens as number | null,
    costMicros: row.cost_micros as number | null, errorCode: row.error_code as string | null,
    executionContextJson: row.execution_context_json as string | null,
    createdAt: row.created_at as string, startedAt: row.started_at as string | null,
    finishedAt: row.finished_at as string | null, expiresAt: row.expires_at as string | null,
    claimedBy: row.claimed_by as string | null, claimExpiresAt: row.claim_expires_at as string | null,
    attempts: (row.attempts as number | null) ?? 0, nextAttemptAt: row.next_attempt_at as string | null,
    cancelRequested: Boolean(row.cancel_requested),
    leaseGeneration: (row.lease_generation as number | null) ?? 0,
    recoveryAttempts: (row.recovery_attempts as number | null) ?? 0,
  }
}

function mapAssistantToolCall(row: PgRow) {
  return {
    id: row.id as string, tenantId: row.tenant_id as string, runId: row.run_id as string,
    toolName: row.tool_name as string,
    riskLevel: row.risk_level as 'READ' | 'LOW' | 'MEDIUM' | 'HIGH' | 'DESTRUCTIVE',
    status: row.status as 'PENDING' | 'WAITING_APPROVAL' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'REJECTED' | 'CANCELLED',
    argumentsJson: row.arguments_json as string,
    resultSummary: row.result_summary as string | null,
    operationHash: row.operation_hash as string | null,
    idempotencyKey: row.idempotency_key as string | null,
    createdAt: row.created_at as string, startedAt: row.started_at as string | null,
    finishedAt: row.finished_at as string | null,
  }
}

function mapAssistantApproval(row: PgRow) {
  return {
    id: row.id as string, tenantId: row.tenant_id as string, runId: row.run_id as string,
    toolCallId: row.tool_call_id as string | null, status: row.status as 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED' | 'CANCELLED',
    previewJson: row.preview_json as string, operationHash: row.operation_hash as string,
    expiresAt: row.expires_at as string, decidedBy: row.decided_by as string | null,
    decidedAt: row.decided_at as string | null, createdAt: row.created_at as string,
  }
}

function mapAssistantEvent(row: PgRow) {
  return {
    id: row.id as string, tenantId: row.tenant_id as string, runId: row.run_id as string,
    sequence: row.sequence as number,
    eventType: row.event_type as 'RUN_CREATED' | 'RUN_STARTED' | 'TEXT_DELTA' | 'TOOL_STARTED' | 'TOOL_COMPLETED' | 'QUESTION' | 'APPROVAL_REQUIRED' | 'APPROVAL_DECIDED' | 'RUN_FAILED' | 'RUN_CANCELLED' | 'RUN_COMPLETED',
    payloadJson: row.payload_json as string, createdAt: row.created_at as string,
  }
}

// ---------------------------------------------------------------------------
// Factory principal
// ---------------------------------------------------------------------------

function _asMutation(context: PersistenceContext): MutationContext {
  return {
    ...context,
    mutation: {
      origin: 'SYSTEM',
      actorType: context.actorKind === 'SYSTEM' ? 'SYSTEM' : 'HUMAN',
      actorSource: 'SYSTEM',
      actorLabel: null,
    },
  }
}

// Recalcula o ancestry de uma raiz já atualizada e de todos os descendentes
// com uma CTE de leitura e updates em batches. Chamada dentro da transação do
// UnitOfWork, após alterar parent_id e/ou title da raiz.
async function refreshPostgresDescendantAncestry(client: PoolClient, tenantId: string, projectId: string, rootId: string): Promise<void> {
  const result = await client.query(
    `WITH RECURSIVE subtree(id, parent_id, title, type, ancestry_path, depth) AS (
       SELECT id, parent_id, title, type, ancestry_path, 0
       FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3
       UNION ALL
       SELECT child.id, child.parent_id, child.title, child.type, child.ancestry_path, subtree.depth + 1
       FROM items AS child
       INNER JOIN subtree ON child.parent_id = subtree.id
       WHERE child.tenant_id = $1 AND child.project_id = $2 AND subtree.depth <= $4
     )
     SELECT id, parent_id, title, type, ancestry_path, depth FROM subtree ORDER BY depth, id`,
    [tenantId, projectId, rootId, 50],
  )
  const rows = result.rows as Array<{ id: string; parent_id: string | null; title: string; type: ItemRecord['type']; ancestry_path: string; depth: number }>
  const root = rows[0]
  if (!root) throw new Error('ITEM_NOT_FOUND')
  if (rows.some(row => row.depth > 50)) throw new Error('MAX_ANCESTRY_DEPTH')
  const subtreeIds = new Set(rows.map(row => row.id))

  let rootPath: Array<{ id: string; title: string; type: string }> = []
  if (root.parent_id) {
    if (subtreeIds.has(root.parent_id)) throw new Error('HIERARCHY_CYCLE')
    const parentResult = await client.query(
      'SELECT id, title, type, ancestry_path FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
      [tenantId, projectId, root.parent_id],
    )
    const parent = parentResult.rows[0] as { id: string; title: string; type: ItemRecord['type']; ancestry_path: string } | undefined
    if (!parent) throw new Error('PARENT_NOT_FOUND')
    try { rootPath = JSON.parse(parent.ancestry_path || '[]') } catch { throw new Error('HIERARCHY_INVALID_ANCESTRY') }
    if (rootPath.some(node => node.id === rootId)) throw new Error('HIERARCHY_CYCLE')
    rootPath = [...rootPath, { id: parent.id, title: parent.title, type: parent.type }]
  }
  const maxDepth = rows.reduce((depth, row) => Math.max(depth, row.depth), 0)
  if (rootPath.length + maxDepth > 50) throw new Error('MAX_ANCESTRY_DEPTH')
  await client.query(
    'UPDATE items SET ancestry_path = $1 WHERE tenant_id = $2 AND project_id = $3 AND id = $4',
    [JSON.stringify(rootPath), tenantId, projectId, rootId],
  )

  const rowById = new Map(rows.map(row => [row.id, row]))
  const pathById = new Map<string, Array<{ id: string; title: string; type: string }>>([[rootId, rootPath]])
  const updates: Array<{ id: string; path: string }> = []
  for (const row of rows.slice(1)) {
    if (!row.parent_id) throw new Error('HIERARCHY_INVALID_PARENT')
    const parent = rowById.get(row.parent_id)
    const parentPath = pathById.get(row.parent_id)
    if (!parent || !parentPath) throw new Error('HIERARCHY_ORDER_INVALID')
    const path = [...parentPath, { id: parent.id, title: parent.title, type: parent.type }]
    pathById.set(row.id, path)
    updates.push({ id: row.id, path: JSON.stringify(path) })
  }
  for (let offset = 0; offset < updates.length; offset += 200) {
    const batch = updates.slice(offset, offset + 200)
    const values = batch.map((_, index) => `($${index * 2 + 1}::text, $${index * 2 + 2}::text)`).join(', ')
    const params: unknown[] = []
    for (const update of batch) params.push(update.id, update.path)
    params.push(tenantId, projectId)
    await client.query(
      `UPDATE items AS target SET ancestry_path = paths.path, updated_at = now()
       FROM (VALUES ${values}) AS paths(id, path)
       WHERE target.tenant_id = $${batch.length * 2 + 1} AND target.project_id = $${batch.length * 2 + 2} AND target.id = paths.id`,
      params,
    )
  }
}

export function createPostgresPersistencePorts(pool: Pool): PersistencePorts {
  // Helper: executa query e retorna rows
  async function q(sql: string, params: unknown[] = []): Promise<PgRow[]> {
    const result = await pool.query(sql, params)
    return result.rows as PgRow[]
  }

  // Helper: executa query e retorna primeira row ou null
  async function q1(sql: string, params: unknown[] = []): Promise<PgRow | null> {
    const rows = await q(sql, params)
    return rows[0] ?? null
  }

  function dashboardLeafWhere(context: PersistenceContext, projectId: string, filter?: DashboardPopulationFilter, population: DashboardLeafPopulation = 'WORK') {
    const params: unknown[] = [context.tenantId, projectId]
    const conditions = [
      'i.tenant_id = $1', 'i.project_id = $2', // B19: folha de trabalho é qualquer TASK, BUG, STORY ou EPIC sem filhos; EXTERNAL fica à parte.
      population === 'EXTERNAL' ? "i.type = 'EXTERNAL'" : "i.type IN ('TASK', 'BUG', 'STORY', 'EPIC')", "i.status <> 'ARCHIVED'",
      'NOT EXISTS (SELECT 1 FROM items child WHERE child.tenant_id = i.tenant_id AND child.project_id = i.project_id AND child.parent_id = i.id)',
      // A STORY fixa do modo SIMPLE é contêiner, nunca item de trabalho.
      'NOT EXISTS (SELECT 1 FROM projects p WHERE p.tenant_id = i.tenant_id AND p.id = i.project_id AND p.simple_story_id = i.id)',
    ]
    const addArray = (column: string, values: string[]) => {
      if (!values.length) return
      params.push(values)
      conditions.push(`${column} = ANY($${params.length}::text[])`)
    }
    if (filter) {
      addArray('i.module_id', filter.moduleIds)
      addArray('i.version_id', filter.versionIds)
      addArray('i.assignee_id', filter.assigneeIds)
      addArray('i.type', filter.types)
      if (filter.sprintIds.length) {
        params.push(filter.sprintIds)
        conditions.push(`EXISTS (
          SELECT 1 FROM item_sprints s
          INNER JOIN sprints sp ON sp.tenant_id = s.tenant_id AND sp.id = s.sprint_id
          WHERE s.tenant_id = i.tenant_id AND s.item_id = i.id AND sp.project_id = i.project_id
            AND s.sprint_id = ANY($${params.length}::text[])
        )`)
      }
      if (filter.squadIds.length) {
        params.push(filter.squadIds)
        conditions.push(`EXISTS (
          SELECT 1 FROM memberships m
          INNER JOIN squads sq ON sq.tenant_id = m.tenant_id AND sq.project_id = m.project_id AND sq.id = m.squad_id
          WHERE m.tenant_id = i.tenant_id AND m.project_id = i.project_id AND m.user_id = i.assignee_id
            AND m.squad_id = ANY($${params.length}::text[])
        )`)
      }
    }
    return { where: conditions.join(' AND '), params }
  }

  // Helper: executa dentro de transação
  async function tx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const result = await fn(client)
      await client.query('COMMIT')
      return result
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  }

  async function syncAssistantPrimary(client: PoolClient, tenantId: string, updatedAt: string) {
    await client.query(`INSERT INTO assistant_settings (tenant_id, enabled, validation_status, updated_at)
      VALUES ($1, false, 'UNVALIDATED', $2) ON CONFLICT (tenant_id) DO NOTHING`, [tenantId, updatedAt])
    await client.query(`SELECT tenant_id FROM assistant_settings WHERE tenant_id = $1 FOR UPDATE`, [tenantId])
    const result = await client.query(`SELECT m.provider, m.model, m.credential_id, m.validation_status, m.validated_at
      FROM assistant_model_configs AS m
      JOIN assistant_credentials AS c ON c.id = m.credential_id AND c.tenant_id = m.tenant_id AND c.provider = m.provider
      WHERE m.tenant_id = $1 AND m.enabled = true AND m.validation_status = 'VALID' AND c.revoked_at IS NULL
      ORDER BY m.position, m.created_at, m.id LIMIT 1`, [tenantId])
    const primary = result.rows[0] as PgRow | undefined
    if (primary) {
      await client.query(`UPDATE assistant_settings SET provider = $1, model = $2, credential_mode = 'API_KEY', credential_id = $3,
        validation_status = $4, validated_at = $5, updated_at = $6 WHERE tenant_id = $7`,
      [primary.provider, primary.model, primary.credential_id, primary.validation_status, primary.validated_at, updatedAt, tenantId])
    } else {
      await client.query(`UPDATE assistant_settings SET provider = NULL, model = NULL, credential_mode = NULL, credential_id = NULL,
        validation_status = 'UNVALIDATED', validated_at = NULL, updated_at = $1 WHERE tenant_id = $2`, [updatedAt, tenantId])
    }
  }

  // -------------------------------------------------------------------------
  // [T38] Helpers transacionais do journal e do lote (PostgreSQL).
  // -------------------------------------------------------------------------
  const ITEM_FIELD_COLUMNS: Record<string, string> = {
    type: 'type', sequenceCode: 'sequence_code', parentId: 'parent_id', moduleId: 'module_id',
    columnId: 'column_id', ancestryPath: 'ancestry_path', title: 'title', description: 'description',
    persona: 'persona', goal: 'goal', benefit: 'benefit', acceptanceCriteria: 'acceptance_criteria',
    notes: 'notes', status: 'status', statusBeforeArchive: 'status_before_archive',
    costCenterId: 'cost_center_id', priority: 'priority', points: 'points',
    tokensInput: 'tokens_input', tokensOutput: 'tokens_output',
    assigneeId: 'assignee_id', assigneeApiKeyId: 'assignee_api_key_id', blockedReason: 'blocked_reason',
    position: 'position', startDate: 'start_date', dueDate: 'due_date',
    externalSource: 'external_source', externalRef: 'external_ref', assigneeLabel: 'assignee_label',
    actualStartDate: 'actual_start_date', actualDueDate: 'actual_due_date',
    versionId: 'version_id',
    icon: 'icon', color: 'color',
  }

  function mapDomainEventRow(row: PgRow): DomainEventRecord {
    let payload: unknown = null
    try { payload = JSON.parse(row.payload_json as string) } catch { payload = null }
    return {
      id: row.id as string, tenantId: row.tenant_id as string, projectId: row.project_id as string,
      sequence: row.sequence as number, type: row.type as string, payload,
      schemaVersion: row.schema_version as number, operationId: row.operation_id as string | null,
      correlationId: row.correlation_id as string | null, status: row.status as 'PENDING' | 'PUBLISHED',
      attempts: row.attempts as number, availableAt: row.available_at as string,
      createdAt: row.created_at as string, publishedAt: row.published_at as string | null,
    }
  }

  async function appendDomainEventPg(
    client: PoolClient,
    input: { tenantId: string; projectId: string; type: string; payload: unknown; correlationId?: string | null; operationId?: string | null },
  ): Promise<void> {
    const now = new Date().toISOString()
    const seqRow = await client.query(
      `INSERT INTO domain_event_counters (tenant_id, project_id, last_sequence)
       VALUES ($1, $2, 1)
       ON CONFLICT (tenant_id, project_id) DO UPDATE SET last_sequence = domain_event_counters.last_sequence + 1
       RETURNING last_sequence`,
      [input.tenantId, input.projectId],
    )
    const sequence = (seqRow.rows[0] as { last_sequence: number }).last_sequence
    await client.query(
      `INSERT INTO domain_event_outbox
         (id, tenant_id, project_id, sequence, type, payload_json, schema_version, operation_id, correlation_id, status, attempts, available_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, 1, $7, $8, 'PENDING', 0, $9, $10)`,
      [generateId(), input.tenantId, input.projectId, sequence, input.type, JSON.stringify(input.payload ?? null),
       input.operationId ?? null, input.correlationId ?? null, now, now],
    )
  }

  /** [T38] Evento de metadados gravado na transação do comando. */
  async function emitMetadataEventPg(client: PoolClient, tenantId: string, projectId: string, section: string): Promise<void> {
    await appendDomainEventPg(client, { tenantId, projectId, type: DOMAIN_EVENT_TYPES.projectMetadataChanged, payload: { section } })
  }

  // -------------------------------------------------------------------------
  // [notifications] Captura transacional de eventos notificáveis (paridade
  // com o adapter SQLite). Tudo roda no client da transação da mutação.
  // -------------------------------------------------------------------------
  type NotificationCaptureContext = PersistenceContext | MutationContext

  function notificationCorrelation(context: NotificationCaptureContext): string {
    const mutation = 'mutation' in context ? context.mutation : null
    const idempotency = 'idempotency' in context ? context.idempotency : undefined
    return idempotency?.key ?? mutation?.correlationId ?? generateId()
  }

  async function appendNotificationEventPg(
    client: PoolClient,
    tenantId: string,
    input: {
      projectId: string | null
      eventKey: string
      actorId: string | null
      actorKind: 'USER' | 'SYSTEM'
      itemId: string | null
      itemTitleSnapshot: string | null
      payload: Record<string, unknown>
      occurredAt: string
      idempotencyKey: string
    },
  ): Promise<void> {
    await client.query(
      `INSERT INTO notification_events
         (id, tenant_id, project_id, event_key, actor_id, actor_kind, item_id, item_title_snapshot,
          payload_json, occurred_at, idempotency_key)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (tenant_id, idempotency_key) DO NOTHING`,
      [
        generateId(), tenantId, input.projectId, input.eventKey, input.actorId, input.actorKind,
        input.itemId, input.itemTitleSnapshot, JSON.stringify(input.payload), input.occurredAt, input.idempotencyKey,
      ],
    )
  }

  async function captureItemNotificationPg(
    client: PoolClient,
    context: NotificationCaptureContext,
    input: { projectId: string; itemId: string; eventKey: string; title: string | null; payload: Record<string, unknown>; suffix: string },
  ): Promise<void> {
    const correlation = notificationCorrelation(context)
    let title = input.title
    if (title === null) {
      const row = await client.query('SELECT title FROM items WHERE tenant_id = $1 AND id = $2', [context.tenantId, input.itemId])
      title = (row.rows[0] as { title?: string } | undefined)?.title ?? null
    }
    await appendNotificationEventPg(client, context.tenantId, {
      projectId: input.projectId,
      eventKey: input.eventKey,
      actorId: context.actorUserId,
      actorKind: context.actorKind,
      itemId: input.itemId,
      itemTitleSnapshot: title,
      payload: input.payload,
      occurredAt: new Date().toISOString(),
      idempotencyKey: `${input.eventKey}:${input.itemId}:${correlation}:${input.suffix}`,
    })
  }

  async function captureProjectNotificationPg(
    client: PoolClient,
    context: NotificationCaptureContext,
    input: { projectId: string; eventKey: string; payload: Record<string, unknown>; suffix: string },
  ): Promise<void> {
    const correlation = notificationCorrelation(context)
    await appendNotificationEventPg(client, context.tenantId, {
      projectId: input.projectId,
      eventKey: input.eventKey,
      actorId: context.actorUserId,
      actorKind: context.actorKind,
      itemId: null,
      itemTitleSnapshot: null,
      payload: input.payload,
      occurredAt: new Date().toISOString(),
      idempotencyKey: `${input.eventKey}:${input.projectId}:${correlation}:${input.suffix}`,
    })
  }

  async function captureMentionNotificationsPg(
    client: PoolClient,
    context: NotificationCaptureContext,
    input: { projectId: string; itemId: string; text: string | null | undefined; source: 'log' | 'description' },
  ): Promise<void> {
    for (const email of extractMentionEmails(input.text)) {
      await captureItemNotificationPg(client, context, {
        projectId: input.projectId,
        itemId: input.itemId,
        eventKey: 'mention.created',
        title: null,
        payload: { mentionedEmail: email, source: input.source },
        suffix: `mention:${email}`,
      })
    }
  }

  async function readItemSprintIdsPg(client: PoolClient, tenantId: string, itemId: string): Promise<string[]> {
    const rows = await client.query(
      'SELECT sprint_id FROM item_sprints WHERE tenant_id = $1 AND item_id = $2 ORDER BY sprint_id',
      [tenantId, itemId],
    )
    return (rows.rows as Array<{ sprint_id: string }>).map(row => row.sprint_id)
  }

  async function captureSprintScopeNotificationsPg(
    client: PoolClient,
    context: NotificationCaptureContext,
    input: { projectId: string; itemId: string; title: string | null; beforeSprintIds: string[]; afterSprintIds: string[] },
  ): Promise<void> {
    const before = new Set(input.beforeSprintIds)
    const after = new Set(input.afterSprintIds)
    const changes = [
      ...[...after].filter(sprintId => !before.has(sprintId)).sort().map(sprintId => ({ sprintId, action: 'added' as const })),
      ...[...before].filter(sprintId => !after.has(sprintId)).sort().map(sprintId => ({ sprintId, action: 'removed' as const })),
    ]
    for (const change of changes) {
      const sprintResult = await client.query(
        'SELECT name FROM sprints WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
        [context.tenantId, input.projectId, change.sprintId],
      )
      const sprintName = (sprintResult.rows[0] as { name?: string } | undefined)?.name
      if (!sprintName) continue
      await captureItemNotificationPg(client, context, {
        projectId: input.projectId,
        itemId: input.itemId,
        eventKey: 'sprint.scope_changed',
        title: input.title,
        payload: { sprintId: change.sprintId, sprintName, action: change.action },
        suffix: `sprint:${change.sprintId}:${change.action}`,
      })
    }
  }

  /** [T38] Progresso de checklist calculado dentro da transação do comando. */
  async function checklistProgressPg(client: PoolClient, tenantId: string, itemId: string): Promise<ChecklistProgressRecord> {
    const row = await client.query(
      `SELECT count(*)::int AS total, count(*) FILTER (WHERE ci.checked)::int AS done
       FROM checklist_items ci JOIN checklists c ON c.id = ci.checklist_id
       WHERE ci.tenant_id = $1 AND c.item_id = $2`,
      [tenantId, itemId],
    )
    return { checked: (row.rows[0]?.done as number) ?? 0, total: (row.rows[0]?.total as number) ?? 0 }
  }

  /** [T38] CHECKLIST_UPDATED com progresso consolidado, na transação do comando. */
  async function emitChecklistUpdatedPg(
    client: PoolClient,
    context: NotificationCaptureContext,
    projectId: string,
    itemId: string,
    checklistId: string,
  ): Promise<void> {
    // [T57] Alterar checklist marca o card dono (e ancestrais) como alterado.
    await touchItemMarkerPg(client, context.tenantId, projectId, itemId)
    await appendDomainEventPg(client, {
      tenantId: context.tenantId, projectId, type: 'CHECKLIST_UPDATED',
      payload: { itemId, checklistId, progress: await checklistProgressPg(client, context.tenantId, itemId) },
    })
    await captureItemNotificationPg(client, context, {
      projectId, itemId, eventKey: 'card.followed.activity', title: null,
      payload: { section: 'checklist', checklistId }, suffix: `checklist:${checklistId}`,
    })
  }

  // [T57] Marca o item dono e seus ancestrais como alterados em UMA sentença.
  // [TENANT] Restringe a atualização ao tenant e ao projeto do item.
  async function touchItemMarkerPg(client: PoolClient, tenantId: string, projectId: string, itemId: string, now = new Date().toISOString()): Promise<void> {
    const row = await client.query('SELECT ancestry_path FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3', [tenantId, projectId, itemId])
    if (!row.rows[0]) return
    const ids = touchedItemIds(itemId, row.rows[0].ancestry_path as string)
    await client.query('UPDATE items SET updated_at = $1 WHERE tenant_id = $2 AND project_id = $3 AND id = ANY($4::text[])', [now, tenantId, projectId, ids])
  }

  // [T57] Registro dependente alterado: marca o card dono + ancestrais e emite o
  // evento de domínio de invalidação na MESMA transação.
  async function emitItemUpdatedPg(
    client: PoolClient,
    context: NotificationCaptureContext,
    projectId: string,
    itemId: string,
    section = 'related',
  ): Promise<void> {
    await touchItemMarkerPg(client, context.tenantId, projectId, itemId)
    await appendDomainEventPg(client, { tenantId: context.tenantId, projectId, type: DOMAIN_EVENT_TYPES.itemUpdated, payload: { itemIds: [itemId] } })
    await captureItemNotificationPg(client, context, {
      projectId, itemId, eventKey: 'card.followed.activity', title: null,
      payload: { section }, suffix: `item:${section}`,
    })
  }

  // [T57] Marca somente ancestrais (item removido) — usado no delete de subtask.
  async function touchAncestorsOnlyPg(client: PoolClient, tenantId: string, projectId: string, ancestryPath: string | null | undefined, now = new Date().toISOString()): Promise<void> {
    const ids = parseAncestorIds(ancestryPath)
    if (!ids.length) return
    await client.query('UPDATE items SET updated_at = $1 WHERE tenant_id = $2 AND project_id = $3 AND id = ANY($4::text[])', [now, tenantId, projectId, ids])
  }

  async function _appendDomainEventsInTx(client: PoolClient, context: MutationContext, projectId: string): Promise<void> {
    for (const event of context.domainEvents ?? []) {
      await appendDomainEventPg(client, {
        tenantId: context.tenantId, projectId, type: event.type, payload: event.payload,
        correlationId: event.correlationId ?? null, operationId: event.operationId ?? null,
      })
    }
  }

  async function assertJournalAvailablePg(client: PoolClient, context: MutationContext): Promise<void> {
    const command = context.idempotency
    if (!command) return
    const existing = await client.query(
      'SELECT payload_hash, response_json, status FROM idempotency_records WHERE tenant_id = $1 AND owner_id = $2 AND tool = $3 AND project_scope = $4 AND idempotency_key = $5',
      [context.tenantId, context.actorUserId ?? '', command.namespace, command.projectScope, command.key],
    )
    const row = existing.rows[0] as { payload_hash: string; response_json: string; status: 'PENDING' | 'COMMITTED' } | undefined
    if (!row) return
    if (row.payload_hash !== command.payloadHash) throw new IdempotencyConflictError()
    throw new IdempotentReplaySignal({ responseJson: row.response_json, status: row.status })
  }

  /**
   * Insere a reserva do journal tratando a corrida entre processos: se outra
   * transação venceu a chave (unique violation 23505), relê o vencedor e
   * converge para replay (mesmo hash) ou conflito (hash divergente). Nunca
   * deixa reserva órfã nem duplica a operação.
   */
  async function insertIdempotencyOrSignal(client: PoolClient, context: MutationContext, command: NonNullable<MutationContext['idempotency']>, responseJson: string): Promise<string> {
    const operationId = generateId()
    // SAVEPOINT para que um unique violation (corrida) não aborte a transação:
    // assim podemos reler o vencedor e convergir para replay/conflito.
    await client.query('SAVEPOINT idem_reserve')
    try {
      await client.query(
        `INSERT INTO idempotency_records
           (id, tenant_id, owner_id, tool, idempotency_key, project_scope, payload_hash, response_json, status, created_at, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'PENDING', $9, $10)`,
        [operationId, context.tenantId, context.actorUserId ?? '', command.namespace, command.key, command.projectScope,
         command.payloadHash, responseJson, new Date().toISOString(), command.expiresAt],
      )
      await client.query('RELEASE SAVEPOINT idem_reserve')
      return operationId
    } catch (error) {
      await client.query('ROLLBACK TO SAVEPOINT idem_reserve')
      await client.query('RELEASE SAVEPOINT idem_reserve')
      if ((error as { code?: string }).code === '23505') {
        const winner = await client.query(
          'SELECT payload_hash, response_json, status FROM idempotency_records WHERE tenant_id = $1 AND owner_id = $2 AND tool = $3 AND project_scope = $4 AND idempotency_key = $5',
          [context.tenantId, context.actorUserId ?? '', command.namespace, command.key, command.projectScope],
        )
        const row = winner.rows[0] as { payload_hash: string; response_json: string; status: 'PENDING' | 'COMMITTED' } | undefined
        if (row) {
          if (row.payload_hash !== command.payloadHash) throw new IdempotencyConflictError()
          throw new IdempotentReplaySignal({ responseJson: row.response_json, status: row.status })
        }
      }
      throw error
    }
  }

  async function reserveJournalPg(client: PoolClient, context: MutationContext, responseJson: string): Promise<string | null> {
    const command = context.idempotency
    if (!command) return null
    return insertIdempotencyOrSignal(client, context, command, responseJson)
  }

  async function nextBatchSequenceCodePg(client: PoolClient, tenantId: string, projectId: string, type: string): Promise<string> {
    const prefix = sequencePrefix(type)
    const rows = await client.query('SELECT sequence_code FROM items WHERE tenant_id = $1 AND project_id = $2 AND sequence_code LIKE $3',
      [tenantId, projectId, `${prefix}%`])
    return computeNextSequenceCode(rows.rows.map(row => (row as { sequence_code: string | null }).sequence_code), type)
  }

  async function replaceItemSprintsPg(client: PoolClient, tenantId: string, projectId: string, itemId: string, sprintIds: string[]): Promise<void> {
    await client.query('DELETE FROM item_sprints WHERE tenant_id = $1 AND item_id = $2', [tenantId, itemId])
    for (const sprintId of [...new Set(sprintIds)]) {
      await client.query(
        `INSERT INTO item_sprints (tenant_id, item_id, sprint_id)
         SELECT $1, $2, $3 WHERE EXISTS (SELECT 1 FROM sprints WHERE tenant_id = $1 AND project_id = $4 AND id = $3)
         ON CONFLICT DO NOTHING`,
        [tenantId, itemId, sprintId, projectId],
      )
    }
  }

  async function insertItemActivityPg(client: PoolClient, context: MutationContext, itemId: string, activity: string, now: string): Promise<void> {
    await client.query(
      `INSERT INTO item_logs (id, tenant_id, item_id, author_id, type, actor_type, actor_label, source, activity, duration_min, created_at, updated_at)
       VALUES ($1, $2, $3, $4, 'auto', $5, $6, $7, $8, NULL, $9, $10)`,
      [generateId(), context.tenantId, itemId, context.actorUserId, context.mutation.actorType,
       context.mutation.actorLabel, context.mutation.actorSource, activity, now, now],
    )
  }

  async function createBatchItemInsideTx(
    client: PoolClient, context: MutationContext, projectId: string,
    operation: BatchItemCreateOperation,
    moduleCreates: Array<{ id: string; name: string; position: number; description: string | null }>,
  ): Promise<BatchItemCreateResult> {
    if (operation.tool !== 'create_task' && operation.tool !== 'create_item') throw new Error('VALIDATION_ERROR')
    if (!operation.title?.trim()) throw new Error('VALIDATION_ERROR')
    if (operation.invalidType) throw new Error('INTERNAL_ERROR')
    const projectRow = (await client.query('SELECT board_mode, simple_story_id FROM projects WHERE tenant_id = $1 AND id = $2',
      [context.tenantId, projectId])).rows[0] as { board_mode: 'SIMPLE' | 'HIERARCHICAL'; simple_story_id: string | null } | undefined
    if (!projectRow) throw new Error('VALIDATION_ERROR')

    const type = operation.type ?? 'TASK'
    const parentId = projectRow.board_mode === 'SIMPLE' && (type === 'TASK' || type === 'BUG')
      ? projectRow.simple_story_id
      : operation.parentId ?? null
    if (type === 'STORY' && !parentId) throw new Error('VALIDATION_ERROR')
    if ((type === 'TASK' || type === 'BUG') && !parentId) throw new Error('HIERARCHY_REQUIRED')
    if (type === 'EPIC' && (parentId || (!operation.moduleId && !operation.moduleName))) throw new Error('VALIDATION_ERROR')

    let moduleId = operation.moduleId ?? null
    const moduleRows = (await client.query('SELECT id, name FROM modules WHERE tenant_id = $1 AND project_id = $2 ORDER BY position',
      [context.tenantId, projectId])).rows as Array<{ id: string; name: string }>
    const projectModules = [...moduleRows]
    if (operation.moduleName) {
      const name = operation.moduleName.trim()
      if (!name) throw new Error('VALIDATION_ERROR')
      const existing = projectModules.find(module => module.name.localeCompare(name, undefined, { sensitivity: 'accent' }) === 0)
      if (existing) moduleId = existing.id
      else {
        const id = generateId()
        const position = projectModules.length
        await client.query('INSERT INTO modules (id, tenant_id, project_id, name, description, position) VALUES ($1, $2, $3, $4, NULL, $5)',
          [id, context.tenantId, projectId, name, position])
        moduleId = id
        projectModules.push({ id, name })
        moduleCreates.push({ id, name, position, description: null })
      }
    }
    if (moduleId && !projectModules.some(module => module.id === moduleId)) throw new Error('RELATION_OUT_OF_SCOPE')

    let ancestryPath: Array<{ id: string; title: string; type: string }> = []
    if (parentId) {
      const parentRow = (await client.query('SELECT id, type, title, ancestry_path FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
        [context.tenantId, projectId, parentId])).rows[0] as { id: string; type: string; title: string; ancestry_path: string } | undefined
      if (!parentRow) throw new Error('RELATION_OUT_OF_SCOPE')
      if (type === 'STORY' && parentRow.type !== 'EPIC') throw new Error('VALIDATION_ERROR')
      if ((type === 'TASK' || type === 'BUG' || type === 'EXTERNAL') && !['STORY', 'TASK', 'BUG', 'EXTERNAL'].includes(parentRow.type)) throw new Error('VALIDATION_ERROR')
      ancestryPath = [...(JSON.parse(parentRow.ancestry_path) as Array<{ id: string; title: string; type: string }>), { id: parentRow.id, title: parentRow.title, type: parentRow.type }]
    }

    const firstColumn = (type === 'TASK' || type === 'BUG')
      ? (await client.query('SELECT id FROM columns WHERE tenant_id = $1 AND project_id = $2 ORDER BY position LIMIT 1',
        [context.tenantId, projectId])).rows[0] as { id: string } | undefined
      : undefined
    const columnId = firstColumn?.id ?? null
    const id = generateId()
    const now = new Date().toISOString()
    const title = operation.title.trim()
    const priority = operation.priority ?? 'MEDIUM'
    const assigneeId = operation.assignToCurrentUser ? context.actorUserId : null
    const sequenceCode = await nextBatchSequenceCodePg(client, context.tenantId, projectId, type)
    await client.query(
      `INSERT INTO items (id, tenant_id, project_id, type, sequence_code, parent_id, module_id, column_id, ancestry_path, title, description,
         status, priority, points, assignee_id, author_id, version_id, icon, start_date, due_date, position, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'NOT_STARTED', $12, $13, $14, $15, $16, $17, $18, $19, 0, $20, $21)`,
      [id, context.tenantId, projectId, type, sequenceCode, parentId, moduleId, columnId, JSON.stringify(ancestryPath), title,
       operation.description ?? null, priority, operation.points ?? null, assigneeId, context.actorUserId ?? null,
       operation.versionId ?? null, operation.icon ?? null, operation.startDate ?? null, operation.dueDate ?? null, now, now],
    )
    if (operation.sprintIds !== undefined) {
      await replaceItemSprintsPg(client, context.tenantId, projectId, id, operation.sprintIds)
      await captureSprintScopeNotificationsPg(client, context, {
        projectId, itemId: id, title,
        beforeSprintIds: [], afterSprintIds: await readItemSprintIdsPg(client, context.tenantId, id),
      })
    }
    const after = await readItemSnapshot(client, context.tenantId, projectId, id)
    await recordItemEvent(client, context, { projectId, itemId: id, eventType: 'ITEM_CREATED', correlationId: id, after })
    return {
      id, title, type, projectId, parentId, moduleId, columnId, sequenceCode,
      ancestryPath: JSON.stringify(ancestryPath), description: operation.description ?? null,
      priority, points: operation.points ?? null, assigneeId, status: 'NOT_STARTED',
      versionId: operation.versionId ?? null, icon: operation.icon ?? null, sprintIds: operation.sprintIds ?? [],
    }
  }

  async function applyItemBatchTx(
    client: PoolClient, context: MutationContext, projectId: string, updates: BatchItemUpdate[],
  ): Promise<Array<{ id: string; identity: Record<string, unknown>; changes: Record<string, unknown> }>> {
    const output: Array<{ id: string; identity: Record<string, unknown>; changes: Record<string, unknown> }> = []
    for (const operation of updates) {
      const exists = await client.query('SELECT id, title FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
        [context.tenantId, projectId, operation.itemId])
      if (!exists.rows[0]) throw new Error('ITEM_NOT_FOUND')
      const existingTitle = (exists.rows[0] as { title: string }).title
      const before = await readItemSnapshot(client, context.tenantId, projectId, operation.itemId)
      const now = new Date().toISOString()
      const sets: string[] = []
      const params: unknown[] = [context.tenantId, projectId, operation.itemId]
      let idx = 4
      for (const [property, column] of Object.entries(ITEM_FIELD_COLUMNS)) {
        const value = operation.patch[property as keyof ItemPatch]
        if (value !== undefined) { sets.push(`${column} = $${idx++}`); params.push(value) }
      }
      sets.push(`updated_at = $${idx++}`)
      params.push(now)
      await client.query(`UPDATE items SET ${sets.join(', ')} WHERE tenant_id = $1 AND project_id = $2 AND id = $3`, params)
      // [T57] Alteração em lote marca os ancestrais de cada item.
      await touchItemMarkerPg(client, context.tenantId, projectId, operation.itemId, now)
      const sprintIdsBefore = operation.sprintIds !== undefined
        ? await readItemSprintIdsPg(client, context.tenantId, operation.itemId)
        : []
      if (operation.sprintIds !== undefined) {
        await replaceItemSprintsPg(client, context.tenantId, projectId, operation.itemId, operation.sprintIds)
      }
      if (operation.activity) await insertItemActivityPg(client, context, operation.itemId, operation.activity, now)
      const after = await readItemSnapshot(client, context.tenantId, projectId, operation.itemId)
      if (before && after) {
        const eventFields: Array<[string, string]> = [
          ['status', 'STATUS_CHANGED'], ['points', 'POINTS_CHANGED'], ['type', 'TYPE_CHANGED'],
          ['sprint', 'SPRINT_CHANGED'], ['version', 'VERSION_CHANGED'],
          ['parent', 'ITEM_REPARENTED'], ['module', 'MODULE_CHANGED'],
        ]
        for (const [field, eventType] of eventFields) {
          if (operation.changedFields?.includes(field)) {
            await recordItemEvent(client, context, { projectId, itemId: operation.itemId, eventType, before, after })
          }
        }
        // T80 — lote registra um evento de tokens por item quando os valores mudam.
        if (operation.changedFields?.includes('tokensInput') || operation.changedFields?.includes('tokensOutput')) {
          await recordItemEvent(client, context, { projectId, itemId: operation.itemId, eventType: 'TOKENS_CHANGED', before, after })
        }
      }
      if (operation.sprintIds !== undefined) {
        await captureSprintScopeNotificationsPg(client, context, {
          projectId, itemId: operation.itemId,
          title: operation.patch.title ?? existingTitle,
          beforeSprintIds: sprintIdsBefore,
          afterSprintIds: await readItemSprintIdsPg(client, context.tenantId, operation.itemId),
        })
      }
      if (operation.responseChanges) {
        output.push({ id: operation.itemId, identity: operation.responseIdentity ?? { id: operation.itemId }, changes: operation.responseChanges })
      }
    }
    return output
  }

  /** IDs de uma subárvore de itens, com o mesmo limite de profundidade do SQLite. */
  async function collectItemSubtreeIdsPg(client: PoolClient, tenantId: string, projectId: string, rootId: string): Promise<string[]> {
    const result = await client.query(
      `WITH RECURSIVE subtree(id, depth) AS (
         SELECT id, 0 FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3
         UNION ALL
         SELECT child.id, subtree.depth + 1
         FROM items AS child
         INNER JOIN subtree ON child.parent_id = subtree.id
         WHERE child.tenant_id = $1 AND child.project_id = $2 AND subtree.depth <= $4
       )
       SELECT id, depth FROM subtree ORDER BY depth, id`,
      [tenantId, projectId, rootId, MAX_HIERARCHY_DEPTH],
    )
    const rows = result.rows as Array<{ id: string; depth: number }>
    if (rows.some(row => row.depth > MAX_HIERARCHY_DEPTH)) throw new Error('MAX_ANCESTRY_DEPTH')
    return rows.map(row => String(row.id))
  }

  /**
   * Remoção em bloco de itens e das relações dependentes, na transação corrente.
   * Paridade com `deleteItemsInsideTransaction` do adapter SQLite: anexos viram
   * jobs de limpeza, analytics são registrados antes do delete e os pais
   * externos recebem `LEAF_CHANGED`.
   */
  async function deleteItemsInsideTx(
    client: PoolClient,
    context: MutationContext,
    projectId: string,
    itemIds: string[],
    options: { recordAnalyticsEvents?: boolean; touchAncestors?: Array<string | null | undefined> } = {},
  ): Promise<void> {
    if (!itemIds.length) return
    const recordAnalytics = options.recordAnalyticsEvents ?? true
    const itemIdSet = new Set(itemIds)
    const snapshots = await readItemSnapshots(client, context.tenantId, projectId, itemIds)
    const parentIds = [...new Set([...snapshots.values()].flatMap(snapshot => snapshot.parentId ? [snapshot.parentId] : []))]
      .filter(parentId => !itemIdSet.has(parentId))
    const parentSnapshots = await readItemSnapshots(client, context.tenantId, projectId, parentIds)
    const attachmentRows = await client.query(
      'SELECT storage_path FROM attachments WHERE tenant_id = $1 AND item_id = ANY($2::text[])',
      [context.tenantId, itemIds],
    )
    const storagePaths = (attachmentRows.rows as Array<{ storage_path: string }>).map(row => row.storage_path)
    if (storagePaths.length) {
      const now = new Date().toISOString()
      for (let offset = 0; offset < storagePaths.length; offset += 500) {
        const batch = storagePaths.slice(offset, offset + 500)
        const values: string[] = []
        const params: unknown[] = []
        for (const storagePath of batch) {
          const base = params.length
          values.push(`($${base + 1}, $${base + 2}, $${base + 3}, 'ATTACHMENT', 'PENDING', 0, $${base + 4}, $${base + 5}, $${base + 6})`)
          params.push(generateId(), context.tenantId, storagePath, now, now, now)
        }
        await client.query(
          `INSERT INTO storage_cleanup_jobs (id, tenant_id, storage_path, resource_type, status, attempts, available_at, created_at, updated_at)
           VALUES ${values.join(', ')} ON CONFLICT (tenant_id, storage_path) WHERE status = 'PENDING' DO NOTHING`,
          params,
        )
      }
    }

    if (recordAnalytics) await recordDeletedItemEventsBatch(client, context, projectId, snapshots)

    const checklistRows = await client.query(
      'SELECT id FROM checklists WHERE tenant_id = $1 AND item_id = ANY($2::text[])',
      [context.tenantId, itemIds],
    )
    const checklistIds = (checklistRows.rows as Array<{ id: string }>).map(row => row.id)
    if (checklistIds.length) {
      await client.query('DELETE FROM checklist_items WHERE tenant_id = $1 AND checklist_id = ANY($2::text[])', [context.tenantId, checklistIds])
    }
    await client.query('DELETE FROM checklists WHERE tenant_id = $1 AND item_id = ANY($2::text[])', [context.tenantId, itemIds])
    await client.query('DELETE FROM item_tags WHERE tenant_id = $1 AND item_id = ANY($2::text[])', [context.tenantId, itemIds])
    await client.query('DELETE FROM item_sprints WHERE tenant_id = $1 AND item_id = ANY($2::text[])', [context.tenantId, itemIds])
    await client.query('DELETE FROM attachments WHERE tenant_id = $1 AND item_id = ANY($2::text[])', [context.tenantId, itemIds])
    await client.query('DELETE FROM item_links WHERE tenant_id = $1 AND item_id = ANY($2::text[])', [context.tenantId, itemIds])
    // [TENANT] Dependências em que os itens excluídos figuram como origem OU alvo
    await client.query('DELETE FROM item_dependencies WHERE tenant_id = $1 AND item_id = ANY($2::text[])', [context.tenantId, itemIds])
    await client.query('DELETE FROM item_dependencies WHERE tenant_id = $1 AND depends_on_item_id = ANY($2::text[])', [context.tenantId, itemIds])
    await client.query('DELETE FROM item_logs WHERE tenant_id = $1 AND item_id = ANY($2::text[])', [context.tenantId, itemIds])
    await client.query('DELETE FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = ANY($3::text[])', [context.tenantId, projectId, itemIds])

    for (const ancestryPath of options.touchAncestors ?? []) {
      await touchAncestorsOnlyPg(client, context.tenantId, projectId, ancestryPath)
    }

    if (recordAnalytics && parentIds.length) {
      const remainingChildRows = await client.query(
        'SELECT DISTINCT parent_id FROM items WHERE tenant_id = $1 AND project_id = $2 AND parent_id = ANY($3::text[])',
        [context.tenantId, projectId, parentIds],
      )
      const parentsWithRemainingChildren = new Set((remainingChildRows.rows as Array<{ parent_id: string }>).map(row => row.parent_id))
      for (const [parentId, before] of parentSnapshots) {
        const after = { ...before, isLeaf: !parentsWithRemainingChildren.has(parentId) }
        await recordItemEvent(client, context, { projectId, itemId: parentId, eventType: 'LEAF_CHANGED', before, after })
      }
    }
  }

  /** STORY fixa do modo SIMPLE: reusa a existente ou cria "Fluxo contínuo". */
  async function findOrCreateStoryPg(
    client: PoolClient,
    context: MutationContext,
    projectId: string,
    storyId: string | null,
  ): Promise<{ id: string; title: string; type: string }> {
    if (storyId) {
      const existing = await client.query(
        "SELECT id, title, type FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3 AND type = 'STORY'",
        [context.tenantId, projectId, storyId],
      )
      const row = existing.rows[0] as { id: string; title: string; type: string } | undefined
      if (row) return row
    }
    const id = generateId()
    const now = new Date().toISOString()
    await client.query(
      `INSERT INTO items (id, tenant_id, project_id, type, parent_id, module_id, ancestry_path, title, status, priority, position, created_at, updated_at)
       VALUES ($1, $2, $3, 'STORY', NULL, NULL, '[]', 'Fluxo contínuo', 'NOT_STARTED', 'MEDIUM', 0, $4, $5)`,
      [id, context.tenantId, projectId, now, now],
    )
    return { id, title: 'Fluxo contínuo', type: 'STORY' }
  }

  const projectPatchColumns: Record<string, string> = {
    name: 'name', description: 'description', managerUserId: 'manager_user_id',
    hideModules: 'hide_modules', hideEpics: 'hide_epics',
    isRestricted: 'is_restricted', isHidden: 'is_hidden', isArchived: 'is_archived',
    advancedChecklists: 'advanced_checklists', startDate: 'start_date',
    plannedEndDate: 'planned_end_date', plannedPoints: 'planned_points',
    plannedHours: 'planned_hours', scope: 'scope', icon: 'icon', color: 'color',
  }

  async function updateProjectRowTx(
    client: PoolClient,
    context: MutationContext,
    projectId: string,
    boardMode: BoardMode,
    simpleStoryId: string | null,
    patch: ProjectPatch,
  ): Promise<void> {
    const values: Record<string, unknown> = { board_mode: boardMode, simple_story_id: simpleStoryId }
    for (const [property, column] of Object.entries(projectPatchColumns)) {
      const value = (patch as Record<string, unknown>)[property]
      if (value !== undefined) values[column] = value
    }
    const columns = Object.keys(values)
    const params = [...columns.map(column => values[column]), context.tenantId, projectId]
    await client.query(
      `UPDATE projects SET ${columns.map((column, index) => `${column} = $${index + 1}`).join(', ')}
       WHERE tenant_id = $${columns.length + 1} AND id = $${columns.length + 2}`,
      params,
    )
  }

  function mapProjectIntegrationRow(row: PgRow): ProjectIntegrationRecord {
    return {
      id: row.id as string, tenantId: row.tenant_id as string, projectId: row.project_id as string, kind: row.kind as string,
      publicToken: row.public_token as string, teamsSecret: row.teams_secret as string,
      defaultType: row.default_type as string, defaultColumnId: (row.default_column_id as string | null) ?? null,
      parentItemId: (row.parent_item_id as string | null) ?? null, moduleId: (row.module_id as string | null) ?? null,
      enabled: Boolean(row.enabled), createdBy: (row.created_by as string | null) ?? null,
      createdByEmail: (row.created_by_email as string | null) ?? null,
      createdAt: row.created_at as string, updatedAt: row.updated_at as string,
    }
  }

  function mapIntegrationMessageRow(row: PgRow): IntegrationMessageRecord {
    return {
      id: row.id as string, integrationId: row.integration_id as string, tenantId: row.tenant_id as string,
      projectId: row.project_id as string, teamsMessageId: row.teams_message_id as string,
      status: row.status as IntegrationMessageStatus, itemId: (row.item_id as string | null) ?? null,
      error: (row.error as string | null) ?? null, createdAt: row.created_at as string,
    }
  }

  return {
    // -----------------------------------------------------------------------
    // HealthPort
    // -----------------------------------------------------------------------
    oauth: {
      async createClient(input): Promise<OAuthClientRecord> {
        const id = `mcp-${randomUUID()}`
        const createdAt = new Date().toISOString()
        await q('INSERT INTO oauth_clients (id, client_name, redirect_uris, created_at) VALUES ($1, $2, $3, $4)',
          [id, input.clientName, JSON.stringify(input.redirectUris), createdAt])
        return { id, clientName: input.clientName, redirectUris: [...input.redirectUris], createdAt }
      },
      async getClient(clientId): Promise<OAuthClientRecord | null> {
        const row = await q1('SELECT * FROM oauth_clients WHERE id = $1', [clientId])
        return row ? { id: String(row.id), clientName: String(row.client_name), redirectUris: JSON.parse(String(row.redirect_uris)) as string[], createdAt: String(row.created_at) } : null
      },
      async createCode(input): Promise<void> {
        await q(`INSERT INTO oauth_authorization_codes
                 (code_hash, client_id, tenant_id, user_id, redirect_uri, code_challenge, scope, resource, project_id, expires_at, created_at)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [input.codeHash, input.clientId, input.tenantId, input.userId, input.redirectUri, input.codeChallenge,
            input.scope, input.resource, input.projectId, input.expiresAt, new Date().toISOString()])
      },
      async consumeCode(codeHash): Promise<OAuthAuthorizationCodeRecord | null> {
        // DELETE ... RETURNING é atômico: só a primeira troca recebe o code.
        const row = await q1('DELETE FROM oauth_authorization_codes WHERE code_hash = $1 RETURNING *', [codeHash])
        return row ? {
          codeHash: String(row.code_hash), clientId: String(row.client_id), tenantId: String(row.tenant_id), userId: String(row.user_id),
          redirectUri: String(row.redirect_uri), codeChallenge: String(row.code_challenge), scope: String(row.scope),
          resource: String(row.resource), projectId: (row.project_id as string | null) ?? null, expiresAt: String(row.expires_at),
        } : null
      },
      async createGrant(input): Promise<OAuthGrantRecord> {
        const id = randomUUID()
        const createdAt = new Date().toISOString()
        await q(`INSERT INTO oauth_grants (id, tenant_id, user_id, client_id, client_name, scope, resource, project_id, created_at)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [id, input.tenantId, input.userId, input.clientId, input.clientName, input.scope, input.resource, input.projectId, createdAt])
        return { id, ...input, createdAt, lastUsedAt: null, revokedAt: null }
      },
      async getGrant(grantId): Promise<OAuthGrantRecord | null> {
        const row = await q1('SELECT * FROM oauth_grants WHERE id = $1', [grantId])
        return row ? mapOAuthGrantRow(row) : null
      },
      async listUserGrants(tenantId, userId): Promise<OAuthGrantRecord[]> {
        const rows = await q('SELECT * FROM oauth_grants WHERE tenant_id = $1 AND user_id = $2 AND revoked_at IS NULL ORDER BY created_at DESC', [tenantId, userId])
        return rows.map(mapOAuthGrantRow)
      },
      async revokeUserGrant(tenantId, userId, grantId, revokedAt): Promise<boolean> {
        const rows = await q('UPDATE oauth_grants SET revoked_at = $1 WHERE id = $2 AND tenant_id = $3 AND user_id = $4 AND revoked_at IS NULL RETURNING id',
          [revokedAt, grantId, tenantId, userId])
        return rows.length > 0
      },
      async revokeGrant(grantId, revokedAt): Promise<void> {
        await q('UPDATE oauth_grants SET revoked_at = $1 WHERE id = $2 AND revoked_at IS NULL', [revokedAt, grantId])
      },
      async touchGrant(grantId, usedAt): Promise<void> {
        await q('UPDATE oauth_grants SET last_used_at = $1 WHERE id = $2', [usedAt, grantId])
      },
      async createToken(input): Promise<void> {
        await q('INSERT INTO oauth_tokens (token_hash, grant_id, kind, expires_at, created_at) VALUES ($1, $2, $3, $4, $5)',
          [input.tokenHash, input.grantId, input.kind, input.expiresAt, new Date().toISOString()])
      },
      async findToken(tokenHash): Promise<OAuthTokenRecord | null> {
        const row = await q1('SELECT * FROM oauth_tokens WHERE token_hash = $1', [tokenHash])
        return row ? {
          tokenHash: String(row.token_hash), grantId: String(row.grant_id), kind: row.kind as OAuthTokenRecord['kind'],
          expiresAt: String(row.expires_at), usedAt: (row.used_at as string | null) ?? null,
        } : null
      },
      async markTokenUsed(tokenHash, usedAt): Promise<boolean> {
        const rows = await q('UPDATE oauth_tokens SET used_at = $1 WHERE token_hash = $2 AND used_at IS NULL RETURNING token_hash', [usedAt, tokenHash])
        return rows.length > 0
      },
      async deleteToken(tokenHash): Promise<void> {
        await q('DELETE FROM oauth_tokens WHERE token_hash = $1', [tokenHash])
      },
    },
    integrations: {
      async getByProject(context: PersistenceContext, projectId: string, kind: string): Promise<ProjectIntegrationRecord | null> {
        const row = await q1('SELECT * FROM project_integrations WHERE tenant_id = $1 AND project_id = $2 AND kind = $3', [context.tenantId, projectId, kind])
        return row ? mapProjectIntegrationRow(row) : null
      },
      async getByPublicToken(token: string): Promise<ProjectIntegrationRecord | null> {
        // [TENANT] O token público é global e resolve tenant/projeto da própria integração.
        const row = await q1('SELECT * FROM project_integrations WHERE public_token = $1', [token])
        return row ? mapProjectIntegrationRow(row) : null
      },
      async upsert(context, projectId, kind, input): Promise<ProjectIntegrationRecord> {
        const now = new Date().toISOString()
        const existing = await q1('SELECT id FROM project_integrations WHERE tenant_id = $1 AND project_id = $2 AND kind = $3', [context.tenantId, projectId, kind])
        if (existing) {
          await q(`UPDATE project_integrations SET teams_secret = $1, default_type = COALESCE($2, default_type),
                   default_column_id = $3, parent_item_id = $4, module_id = $5, enabled = COALESCE($6, enabled), updated_at = $7
                   WHERE id = $8`,
            [input.teamsSecret, input.defaultType ?? null, input.defaultColumnId ?? null, input.parentItemId ?? null,
              input.moduleId ?? null, input.enabled ?? null, now, existing.id])
          const updated = await q1('SELECT * FROM project_integrations WHERE id = $1', [existing.id])
          if (!updated) throw new Error('Falha ao atualizar integração no adapter PostgreSQL.')
          return mapProjectIntegrationRow(updated)
        }
        const id = randomBytes(16).toString('hex')
        await q(`INSERT INTO project_integrations
                 (id, tenant_id, project_id, kind, public_token, teams_secret, default_type, default_column_id, parent_item_id, module_id, enabled, created_by, created_by_email, created_at, updated_at)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
          [id, context.tenantId, projectId, kind, randomBytes(24).toString('hex'), input.teamsSecret,
            input.defaultType ?? 'TASK', input.defaultColumnId ?? null, input.parentItemId ?? null, input.moduleId ?? null,
            input.enabled ?? true, context.actorUserId, input.createdByEmail ?? null, now, now])
        const created = await q1('SELECT * FROM project_integrations WHERE id = $1', [id])
        if (!created) throw new Error('Falha ao criar integração no adapter PostgreSQL.')
        return mapProjectIntegrationRow(created)
      },
      async remove(context, projectId, kind): Promise<boolean> {
        const existing = await q1('SELECT id FROM project_integrations WHERE tenant_id = $1 AND project_id = $2 AND kind = $3', [context.tenantId, projectId, kind])
        if (!existing) return false
        // O histórico pertence à integração: sai junto para respeitar a FK.
        await q('DELETE FROM integration_messages WHERE integration_id = $1', [existing.id])
        const rows = await q('DELETE FROM project_integrations WHERE id = $1 RETURNING id', [existing.id])
        return rows.length > 0
      },
      async findMessage(integrationId, teamsMessageId): Promise<IntegrationMessageRecord | null> {
        const row = await q1('SELECT * FROM integration_messages WHERE integration_id = $1 AND teams_message_id = $2', [integrationId, teamsMessageId])
        return row ? mapIntegrationMessageRow(row) : null
      },
      async recordMessage(record): Promise<void> {
        await q(`INSERT INTO integration_messages (id, integration_id, tenant_id, project_id, teams_message_id, status, item_id, error, created_at)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [randomBytes(16).toString('hex'), record.integrationId, record.tenantId, record.projectId, record.teamsMessageId, record.status, record.itemId, record.error, new Date().toISOString()])
      },
      async countRecentMessages(integrationId, since): Promise<number> {
        const row = await q1('SELECT COUNT(*)::int AS value FROM integration_messages WHERE integration_id = $1 AND created_at >= $2', [integrationId, since])
        return Number(row?.value ?? 0)
      },
      async listMessages(context, projectId, kind, limit): Promise<IntegrationMessageRecord[]> {
        const integration = await q1('SELECT id FROM project_integrations WHERE tenant_id = $1 AND project_id = $2 AND kind = $3', [context.tenantId, projectId, kind])
        if (!integration) return []
        const rows = await q('SELECT * FROM integration_messages WHERE integration_id = $1 ORDER BY created_at DESC LIMIT $2', [integration.id, limit])
        return rows.map(mapIntegrationMessageRow)
      },
    },
    health: {
      // [DB-SWAP] Consulta trivial; sem varredura de histórico/backfill por req.
      async ping(): Promise<void> {
        await pool.query('SELECT 1')
      },
    },

    // -----------------------------------------------------------------------
    // DomainEventPort [T38]
    // -----------------------------------------------------------------------
    domainEvents: {
      async append(input) {
        const now = input.createdAt ?? new Date().toISOString()
        const id = generateId()
        const seqRow = await q1(
          `INSERT INTO domain_event_counters (tenant_id, project_id, last_sequence)
           VALUES ($1, $2, 1)
           ON CONFLICT (tenant_id, project_id) DO UPDATE SET last_sequence = domain_event_counters.last_sequence + 1
           RETURNING last_sequence`,
          [input.tenantId, input.projectId],
        )
        const sequence = (seqRow?.last_sequence as number) ?? 1
        await q(
          `INSERT INTO domain_event_outbox
             (id, tenant_id, project_id, sequence, type, payload_json, schema_version, operation_id, correlation_id, status, attempts, available_at, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'PENDING', 0, $10, $11)`,
          [id, input.tenantId, input.projectId, sequence, input.type, JSON.stringify(input.payload ?? null),
           input.schemaVersion ?? 1, input.operationId ?? null, input.correlationId ?? null, now, now],
        )
        return {
          id, tenantId: input.tenantId, projectId: input.projectId, sequence, type: input.type,
          payload: input.payload ?? null, schemaVersion: input.schemaVersion ?? 1,
          operationId: input.operationId ?? null, correlationId: input.correlationId ?? null,
          status: 'PENDING', attempts: 0, availableAt: now, createdAt: now, publishedAt: null,
        }
      },
      async listAfter({ tenantId, projectId, cursor, limit }) {
        const rows = await q(
          'SELECT * FROM domain_event_outbox WHERE tenant_id = $1 AND project_id = $2 AND sequence > $3 ORDER BY sequence LIMIT $4',
          [tenantId, projectId, cursor, limit],
        )
        return rows.map(mapDomainEventRow)
      },
      async watermark(tenantId, projectId) {
        const row = await q1('SELECT last_sequence FROM domain_event_counters WHERE tenant_id = $1 AND project_id = $2', [tenantId, projectId])
        return (row?.last_sequence as number) ?? 0
      },
      async claimDue({ now, limit, workerId, leaseMs }) {
        const leaseExpiresAt = new Date(Date.parse(now) + leaseMs).toISOString()
        const rows = await q(
          `WITH due AS (
             SELECT id FROM domain_event_outbox
             WHERE status = 'PENDING' AND available_at <= $1 AND (lease_expires_at IS NULL OR lease_expires_at < $1)
             ORDER BY sequence LIMIT $2 FOR UPDATE SKIP LOCKED
           )
           UPDATE domain_event_outbox o SET lease_owner = $3, lease_expires_at = $4
           WHERE o.id IN (SELECT id FROM due) RETURNING o.*`,
          [now, limit, workerId, leaseExpiresAt],
        )
        return rows.map(mapDomainEventRow)
      },
      async markPublished(eventId, tenantId, now) {
        await q("UPDATE domain_event_outbox SET status = 'PUBLISHED', published_at = $1, lease_owner = NULL, lease_expires_at = NULL WHERE id = $2 AND tenant_id = $3", [now, eventId, tenantId])
      },
      async markRetry(eventId, tenantId, { attempts, availableAt }) {
        await q('UPDATE domain_event_outbox SET attempts = $1, available_at = $2, lease_owner = NULL, lease_expires_at = NULL WHERE id = $3 AND tenant_id = $4', [attempts, availableAt, eventId, tenantId])
      },
      async prunePublishedBefore(cutoff) {
        const result = await pool.query("DELETE FROM domain_event_outbox WHERE status = 'PUBLISHED' AND published_at < $1", [cutoff])
        return result.rowCount ?? 0
      },
      async pendingStats() {
        const row = await q1(
          `SELECT count(*)::int AS pending, min(available_at) AS oldest, coalesce(max(attempts), 0)::int AS "maxAttempts"
           FROM domain_event_outbox WHERE status = 'PENDING'`,
        )
        return {
          pending: (row?.pending as number) ?? 0,
          oldestAvailableAt: (row?.oldest as string | null) ?? null,
          maxAttempts: (row?.maxAttempts as number) ?? 0,
        }
      },
      async hasPendingForOperation(tenantId, operationId) {
        const row = await q1("SELECT 1 AS present FROM domain_event_outbox WHERE tenant_id = $1 AND operation_id = $2 AND status = 'PENDING' LIMIT 1", [tenantId, operationId])
        return Boolean(row)
      },
    },

    // -----------------------------------------------------------------------
    // IdentityPort
    // -----------------------------------------------------------------------
    identity: {
      async findUserByCanonicalEmail(email: string): Promise<UserCredentialRecord | null> {
        const row = await q1('SELECT * FROM users WHERE lower(email) = lower($1) LIMIT 1', [email.trim()])
        return row ? mapUser(row) : null
      },
      async findUser(context: PersistenceContext, userId: string): Promise<UserCredentialRecord | null> {
        const row = await q1('SELECT * FROM users WHERE tenant_id = $1 AND id = $2', [context.tenantId, userId])
        return row ? mapUser(row) : null
      },
      async listUsers(context: PersistenceContext): Promise<PublicUserRecord[]> {
        const rows = await q('SELECT * FROM users WHERE tenant_id = $1', [context.tenantId])
        return rows.map(mapPublicUser)
      },
      async listUsersPage(context: PersistenceContext, query: UserListQuery): Promise<UserListPage> {
        const conditions = ['tenant_id = $1']
        const params: unknown[] = [context.tenantId]
        let idx = 2
        const term = query.q?.trim() ?? ''
        if (term) {
          // Mesma dobra de acentos usada na grade de membros.
          conditions.push(`(${nameSortKeySql('name')} LIKE $${idx} ESCAPE '\\' OR lower(email) LIKE $${idx} ESCAPE '\\')`)
          params.push(likeContainsPattern(foldNameForSearch(term)))
          idx += 1
        }
        if (query.globalGroup) {
          conditions.push(`global_group = $${idx}`)
          params.push(query.globalGroup)
          idx += 1
        }
        const where = conditions.join(' AND ')
        const rows = await q(
          `SELECT * FROM users WHERE ${where} ORDER BY ${nameSortKeySql('name')}, id LIMIT $${idx} OFFSET $${idx + 1}`,
          [...params, query.limit, query.offset],
        )
        const totals = await q1(`SELECT count(*)::int AS total FROM users WHERE ${where}`, params)
        return { items: rows.map(mapPublicUser), total: (totals?.total as number | undefined) ?? 0 }
      },
      async createUser(context: PersistenceContext, input: NewUserRecord): Promise<UserCredentialRecord> {
        const id = generateId()
        const row = await q1(
          `INSERT INTO users (id, tenant_id, email, password_hash, name, global_group, avatar_url, theme, light_shell_theme, language, auto_theme_by_time, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, NULL, 'light', 'petroleum', 'pt-BR', false, now())
           RETURNING *`,
          [id, context.tenantId, input.email.trim().toLowerCase(), input.passwordHash, input.name, input.globalGroup],
        )
        if (!row) throw new Error('Falha ao criar usuário no adapter PostgreSQL.')
        return mapUser(row)
      },
      async updateUserGroup(context: PersistenceContext, userId: string, group: string): Promise<void> {
        await q('UPDATE users SET global_group = $1 WHERE tenant_id = $2 AND id = $3', [group, context.tenantId, userId])
      },
      async updateUserStatus(context: PersistenceContext, userId: string, active: boolean, changedAt: string): Promise<void> {
        // [TENANT] Status sempre escopado por tenant e usuário; desativar corta sessões antigas.
        if (active) {
          await q('UPDATE users SET is_active = true WHERE tenant_id = $1 AND id = $2', [context.tenantId, userId])
        } else {
          await q('UPDATE users SET is_active = false, sessions_invalidated_at = $3 WHERE tenant_id = $1 AND id = $2', [context.tenantId, userId, changedAt])
        }
      },
      async recordUserLogin(context: PersistenceContext, userId: string, loggedInAt: string): Promise<void> {
        // [TENANT] Último login humano gravado apenas no usuário do tenant ativo. [DB-SWAP] Coluna `last_login_at`.
        await q('UPDATE users SET last_login_at = $3 WHERE tenant_id = $1 AND id = $2', [context.tenantId, userId, loggedInAt])
      },
      async updateUserPreferences(context: PersistenceContext, userId: string, patch: UserPreferencesPatch): Promise<PublicUserRecord | null> {
        const sets: string[] = []
        const params: unknown[] = [context.tenantId, userId]
        let idx = 3
        if (patch.theme !== undefined) { sets.push(`theme = $${idx++}`); params.push(patch.theme) }
        if (patch.lightShellTheme !== undefined) { sets.push(`light_shell_theme = $${idx++}`); params.push(patch.lightShellTheme) }
        if (patch.language !== undefined) { sets.push(`language = $${idx++}`); params.push(patch.language) }
        if (patch.autoThemeByTime !== undefined) { sets.push(`auto_theme_by_time = $${idx++}`); params.push(patch.autoThemeByTime) }
        if (patch.cardOpenMode !== undefined) { sets.push(`card_open_mode = $${idx++}`); params.push(patch.cardOpenMode) }
        if (patch.keyboardShortcuts !== undefined) { sets.push(`keyboard_shortcuts = $${idx++}`); params.push(serializeKeyboardShortcuts(patch.keyboardShortcuts)) }
        if (!sets.length) return null
        await q(`UPDATE users SET ${sets.join(', ')} WHERE tenant_id = $1 AND id = $2`, params)
        const row = await q1('SELECT * FROM users WHERE tenant_id = $1 AND id = $2', [context.tenantId, userId])
        return row ? mapPublicUser(row) : null
      },
      async updateUserName(context: PersistenceContext, userId: string, name: string): Promise<PublicUserRecord | null> {
        // [TENANT] Nome de exibição: atualização escopada por tenant e usuário.
        await q('UPDATE users SET name = $1 WHERE tenant_id = $2 AND id = $3', [name, context.tenantId, userId])
        const row = await q1('SELECT * FROM users WHERE tenant_id = $1 AND id = $2', [context.tenantId, userId])
        return row ? mapPublicUser(row) : null
      },
      async updateUserPassword(context: PersistenceContext, userId: string, passwordHash: string): Promise<PublicUserRecord | null> {
        // [TENANT] Hash de senha: atualização escopada por tenant e usuário; o
        // retorno é público (sem passwordHash). [DB-SWAP] Coluna `password_hash`.
        await q('UPDATE users SET password_hash = $1 WHERE tenant_id = $2 AND id = $3', [passwordHash, context.tenantId, userId])
        const row = await q1('SELECT * FROM users WHERE tenant_id = $1 AND id = $2', [context.tenantId, userId])
        return row ? mapPublicUser(row) : null
      },
      async updateAvatarUrl(context: PersistenceContext, userId: string, avatarUrl: string | null): Promise<void> {
        await q('UPDATE users SET avatar_url = $1 WHERE tenant_id = $2 AND id = $3', [avatarUrl, context.tenantId, userId])
      },
      async linkExternalIdentity(context: PersistenceContext, userId: string, idp: 'MICROSOFT' | 'GOOGLE', subject: string): Promise<void> {
        const rows = await q('SELECT external_subject FROM users WHERE tenant_id = $1 AND id = $2', [context.tenantId, userId])
        const current = rows[0] as { external_subject: string | null } | undefined
        if (!current) throw new Error('USER_NOT_FOUND')
        if (current.external_subject !== null && current.external_subject !== subject) throw new Error('EXTERNAL_IDENTITY_CONFLICT')
        await q('UPDATE users SET external_idp = $1, external_subject = $2 WHERE tenant_id = $3 AND id = $4', [idp, subject, context.tenantId, userId])
      },
      async getProjectPreferences(context: PersistenceContext, userId: string, projectId: string): Promise<Record<string, unknown>> {
        // [TENANT] Preferência do próprio usuário: tenant + usuário + projeto.
        const row = await q1('SELECT preferences FROM user_project_preferences WHERE tenant_id = $1 AND user_id = $2 AND project_id = $3', [context.tenantId, userId, projectId])
        return parsePgPreferencesDocument(row?.preferences as string | null | undefined)
      },
      async mergeProjectPreferences(context: PersistenceContext, userId: string, projectId: string, patch: Record<string, unknown>): Promise<Record<string, unknown>> {
        // [TENANT] Merge raso sobre o documento atual do (tenant, usuário, projeto).
        const row = await q1('SELECT preferences FROM user_project_preferences WHERE tenant_id = $1 AND user_id = $2 AND project_id = $3', [context.tenantId, userId, projectId])
        const next = { ...parsePgPreferencesDocument(row?.preferences as string | null | undefined), ...patch }
        await q(
          `INSERT INTO user_project_preferences (tenant_id, user_id, project_id, preferences, updated_at) VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (tenant_id, user_id, project_id) DO UPDATE SET preferences = EXCLUDED.preferences, updated_at = EXCLUDED.updated_at`,
          [context.tenantId, userId, projectId, JSON.stringify(next), new Date().toISOString()],
        )
        return next
      },
    },

    // -----------------------------------------------------------------------
    // TenantPort
    // -----------------------------------------------------------------------
    tenants: {
      async getTenant(tenantId: string): Promise<TenantRecord | null> {
        const row = await q1('SELECT * FROM tenants WHERE id = $1', [tenantId])
        return row ? mapTenant(row) : null
      },
      async createTenant(input: NewTenantRecord): Promise<TenantRecord> {
        const id = generateId()
        const row = await q1(
          'INSERT INTO tenants (id, name, slug, created_at) VALUES ($1, $2, $3, now()) RETURNING *',
          [id, input.name, input.slug],
        )
        if (!row) throw new Error('Falha ao criar tenant no adapter PostgreSQL.')
        return mapTenant(row)
      },
    },

    attachmentSettings: {
      async get(tenantId: string): Promise<TenantAttachmentSettingsRecord | null> {
        const row = await q1('SELECT * FROM tenant_attachment_settings WHERE tenant_id = $1', [tenantId])
        return row ? {
          tenantId: row.tenant_id as string, enabled: row.enabled as boolean,
          provider: row.provider as 'local' | 's3', endpoint: row.endpoint as string | null,
          region: row.region as string | null, bucket: row.bucket as string | null,
          prefix: row.prefix as string | null, accessKeyId: row.access_key_id as string | null,
          secretCiphertext: row.secret_ciphertext as string | null,
          secretVersion: row.secret_version as number | null, updatedAt: row.updated_at as string,
        } : null
      },
      async save(tenantId: string, input) {
        const row = await q1(`INSERT INTO tenant_attachment_settings
          (tenant_id, enabled, provider, endpoint, region, bucket, prefix, access_key_id, secret_ciphertext, secret_version, updated_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
          ON CONFLICT (tenant_id) DO UPDATE SET enabled=EXCLUDED.enabled, provider=EXCLUDED.provider,
          endpoint=EXCLUDED.endpoint, region=EXCLUDED.region, bucket=EXCLUDED.bucket, prefix=EXCLUDED.prefix,
          access_key_id=EXCLUDED.access_key_id, secret_ciphertext=EXCLUDED.secret_ciphertext,
          secret_version=EXCLUDED.secret_version, updated_at=EXCLUDED.updated_at RETURNING *`,
        [tenantId, input.enabled, input.provider, input.endpoint, input.region, input.bucket, input.prefix,
          input.accessKeyId, input.secretCiphertext, input.secretVersion, new Date().toISOString()])
        if (!row) throw new Error('Falha ao salvar configurações de anexos no adapter PostgreSQL.')
        return {
          tenantId: row.tenant_id as string, enabled: row.enabled as boolean, provider: row.provider as 'local' | 's3',
          endpoint: row.endpoint as string | null, region: row.region as string | null, bucket: row.bucket as string | null,
          prefix: row.prefix as string | null, accessKeyId: row.access_key_id as string | null,
          secretCiphertext: row.secret_ciphertext as string | null, secretVersion: row.secret_version as number | null,
          updatedAt: row.updated_at as string,
        }
      },
    },

    // -----------------------------------------------------------------------
    // ApiKeyPort
    // -----------------------------------------------------------------------
    notifications: {
      async listEnabledTenants() {
        const rows = await q('SELECT tenant_id, timezone FROM tenant_notification_settings WHERE enabled = true')
        return rows.map(row => ({ tenantId: row.tenant_id as string, timezone: row.timezone as string }))
      },
      async listConfiguredTenants() {
        const rows = await q('SELECT tenant_id FROM tenant_notification_settings')
        return rows.map(row => row.tenant_id as string)
      },
      async getTenantSettings(context): Promise<TenantNotificationSettingsRecord | null> {
        const row = await q1('SELECT * FROM tenant_notification_settings WHERE tenant_id = $1', [context.tenantId])
        if (!row) return null
        return {
          tenantId: row.tenant_id as string,
          enabled: Boolean(row.enabled),
          queueIntervalMinutes: Number(row.queue_interval_minutes),
          maxAttempts: Number(row.max_attempts),
          batchSize: Number(row.batch_size),
          businessDays: row.business_days as string,
          businessStartMinutes: Number(row.business_start_minutes),
          businessEndMinutes: Number(row.business_end_minutes),
          digestTimeMinutes: Number(row.digest_time_minutes),
          retentionDays: Number(row.retention_days),
          purgeIntervalHours: Number(row.purge_interval_hours),
          timezone: row.timezone as string,
          digestItemLimit: Number(row.digest_item_limit),
          lastPurgeAt: (row.last_purge_at as string | null) ?? null,
          lastPurgeRemoved: Number(row.last_purge_removed ?? 0),
          updatedAt: row.updated_at as string,
        }
      },
      async saveTenantSettings(context, input): Promise<TenantNotificationSettingsRecord> {
        const patch = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)) as Partial<TenantNotificationSettingsRecord>
        const value = { ...DEFAULT_NOTIFICATION_SETTINGS, ...patch } as TenantNotificationSettingsRecord
        const updatedAt = new Date().toISOString()
        // Upsert parcial: no conflito, apenas os campos enviados são alterados. Sem isso,
        // um patch de expurgo reaplicaria os defaults e desligaria o módulo.
        const columnByKey: Record<string, string> = {
          enabled: 'enabled', queueIntervalMinutes: 'queue_interval_minutes', maxAttempts: 'max_attempts',
          batchSize: 'batch_size', businessDays: 'business_days', businessStartMinutes: 'business_start_minutes',
          businessEndMinutes: 'business_end_minutes', digestTimeMinutes: 'digest_time_minutes',
          retentionDays: 'retention_days', purgeIntervalHours: 'purge_interval_hours', timezone: 'timezone',
          digestItemLimit: 'digest_item_limit', lastPurgeAt: 'last_purge_at', lastPurgeRemoved: 'last_purge_removed',
        }
        const setClauses = Object.keys(patch)
          .filter(key => columnByKey[key])
          .map(key => `${columnByKey[key]}=EXCLUDED.${columnByKey[key]}`)
        setClauses.push('updated_at=EXCLUDED.updated_at')
        const row = await q1(`INSERT INTO tenant_notification_settings
          (tenant_id, enabled, queue_interval_minutes, max_attempts, batch_size, business_days,
           business_start_minutes, business_end_minutes, digest_time_minutes, retention_days,
           purge_interval_hours, timezone, digest_item_limit, last_purge_at, last_purge_removed, updated_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
          ON CONFLICT (tenant_id) DO UPDATE SET ${setClauses.join(', ')} RETURNING *`,
        [context.tenantId, value.enabled, value.queueIntervalMinutes, value.maxAttempts, value.batchSize,
          value.businessDays, value.businessStartMinutes, value.businessEndMinutes, value.digestTimeMinutes,
          value.retentionDays, value.purgeIntervalHours, value.timezone, value.digestItemLimit,
          value.lastPurgeAt ?? null, value.lastPurgeRemoved ?? 0, updatedAt])
        if (!row) throw new Error('Falha ao salvar configurações de notificações no adapter PostgreSQL.')
        return {
          tenantId: row.tenant_id as string,
          enabled: Boolean(row.enabled),
          queueIntervalMinutes: Number(row.queue_interval_minutes),
          maxAttempts: Number(row.max_attempts),
          batchSize: Number(row.batch_size),
          businessDays: row.business_days as string,
          businessStartMinutes: Number(row.business_start_minutes),
          businessEndMinutes: Number(row.business_end_minutes),
          digestTimeMinutes: Number(row.digest_time_minutes),
          retentionDays: Number(row.retention_days),
          purgeIntervalHours: Number(row.purge_interval_hours),
          timezone: row.timezone as string,
          digestItemLimit: Number(row.digest_item_limit),
          lastPurgeAt: (row.last_purge_at as string | null) ?? null,
          lastPurgeRemoved: Number(row.last_purge_removed ?? 0),
          updatedAt: row.updated_at as string,
        }
      },
      async isEnabled(context): Promise<boolean> {
        const row = await q1('SELECT enabled FROM tenant_notification_settings WHERE tenant_id = $1', [context.tenantId])
        return Boolean(row?.enabled)
      },
      async saveEmailSettings(context, input): Promise<TenantEmailSettingsRecord> {
        const patch = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined))
        const current = await this.getEmailSettings(context)
        const base = current ?? {
          tenantId: context.tenantId, provider: null, enabled: false, fromAddress: null, fromName: null, replyTo: null,
          smtpHost: null, smtpPort: null, smtpSecure: true, smtpUser: null, graphTenantId: null, graphClientId: null,
          graphSender: null, secretCiphertext: null, secretVersion: null, validationStatus: 'UNVALIDATED' as const,
          validatedAt: null, lastTestedAt: null, pausedAt: null, pauseReason: null, updatedAt: new Date().toISOString(),
        }
        const value = { ...base, ...patch }
        const row = await q1(`INSERT INTO tenant_email_settings
          (tenant_id, provider, enabled, from_address, from_name, reply_to, smtp_host, smtp_port, smtp_secure, smtp_user,
           graph_tenant_id, graph_client_id, graph_sender, secret_ciphertext, secret_version, validation_status,
           validated_at, last_tested_at, paused_at, pause_reason, updated_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
          ON CONFLICT (tenant_id) DO UPDATE SET
            provider=EXCLUDED.provider, enabled=EXCLUDED.enabled, from_address=EXCLUDED.from_address,
            from_name=EXCLUDED.from_name, reply_to=EXCLUDED.reply_to, smtp_host=EXCLUDED.smtp_host,
            smtp_port=EXCLUDED.smtp_port, smtp_secure=EXCLUDED.smtp_secure, smtp_user=EXCLUDED.smtp_user,
            graph_tenant_id=EXCLUDED.graph_tenant_id, graph_client_id=EXCLUDED.graph_client_id,
            graph_sender=EXCLUDED.graph_sender, secret_ciphertext=EXCLUDED.secret_ciphertext,
            secret_version=EXCLUDED.secret_version, validation_status=EXCLUDED.validation_status,
            validated_at=EXCLUDED.validated_at, last_tested_at=EXCLUDED.last_tested_at,
            paused_at=EXCLUDED.paused_at, pause_reason=EXCLUDED.pause_reason, updated_at=EXCLUDED.updated_at
          RETURNING *`,
        [context.tenantId, value.provider, value.enabled, value.fromAddress, value.fromName, value.replyTo,
          value.smtpHost, value.smtpPort, value.smtpSecure, value.smtpUser, value.graphTenantId, value.graphClientId,
          value.graphSender, value.secretCiphertext, value.secretVersion, value.validationStatus, value.validatedAt,
          value.lastTestedAt, value.pausedAt, value.pauseReason, new Date().toISOString()])
        if (!row) throw new Error('Falha ao salvar configuração de e-mail no adapter PostgreSQL.')
        return {
          tenantId: row.tenant_id as string, provider: (row.provider as 'SMTP' | 'MICROSOFT_GRAPH' | null) ?? null,
          enabled: Boolean(row.enabled), fromAddress: (row.from_address as string | null) ?? null,
          fromName: (row.from_name as string | null) ?? null, replyTo: (row.reply_to as string | null) ?? null,
          smtpHost: (row.smtp_host as string | null) ?? null, smtpPort: row.smtp_port == null ? null : Number(row.smtp_port),
          smtpSecure: Boolean(row.smtp_secure), smtpUser: (row.smtp_user as string | null) ?? null,
          graphTenantId: (row.graph_tenant_id as string | null) ?? null, graphClientId: (row.graph_client_id as string | null) ?? null,
          graphSender: (row.graph_sender as string | null) ?? null, secretCiphertext: (row.secret_ciphertext as string | null) ?? null,
          secretVersion: row.secret_version == null ? null : Number(row.secret_version),
          validationStatus: row.validation_status as 'UNVALIDATED' | 'VALID' | 'INVALID',
          validatedAt: (row.validated_at as string | null) ?? null, lastTestedAt: (row.last_tested_at as string | null) ?? null,
          pausedAt: (row.paused_at as string | null) ?? null, pauseReason: (row.pause_reason as string | null) ?? null,
          updatedAt: row.updated_at as string,
        }
      },
      async getEmailSettings(context): Promise<TenantEmailSettingsRecord | null> {
        const row = await q1('SELECT * FROM tenant_email_settings WHERE tenant_id = $1', [context.tenantId])
        if (!row) return null
        return {
          tenantId: row.tenant_id as string,
          provider: (row.provider as 'SMTP' | 'MICROSOFT_GRAPH' | null) ?? null,
          enabled: Boolean(row.enabled),
          fromAddress: (row.from_address as string | null) ?? null,
          fromName: (row.from_name as string | null) ?? null,
          replyTo: (row.reply_to as string | null) ?? null,
          smtpHost: (row.smtp_host as string | null) ?? null,
          smtpPort: row.smtp_port == null ? null : Number(row.smtp_port),
          smtpSecure: Boolean(row.smtp_secure),
          smtpUser: (row.smtp_user as string | null) ?? null,
          graphTenantId: (row.graph_tenant_id as string | null) ?? null,
          graphClientId: (row.graph_client_id as string | null) ?? null,
          graphSender: (row.graph_sender as string | null) ?? null,
          secretCiphertext: (row.secret_ciphertext as string | null) ?? null,
          secretVersion: row.secret_version == null ? null : Number(row.secret_version),
          validationStatus: row.validation_status as 'UNVALIDATED' | 'VALID' | 'INVALID',
          validatedAt: (row.validated_at as string | null) ?? null,
          lastTestedAt: (row.last_tested_at as string | null) ?? null,
          pausedAt: (row.paused_at as string | null) ?? null,
          pauseReason: (row.pause_reason as string | null) ?? null,
          updatedAt: row.updated_at as string,
        }
      },
    },
    notificationExpansion: createPostgresNotificationExpansionPort(pool),
    itemWatches: createPostgresItemWatchPort(pool),
    comments: createPostgresCommentPort(pool),
    notificationCenter: createPostgresNotificationCenterPort(pool),
    notificationDeliveries: createPostgresNotificationDeliveryPort(pool),
    notificationDigest: createPostgresNotificationDigestPort(pool),
    notificationMaintenance: createPostgresNotificationMaintenancePort(pool),
    notificationIncidents: createPostgresNotificationIncidentPort(pool),
    userInvitations: createPostgresUserInvitationPort(pool),
    presence: {
      async heartbeat(context, projectId, seenAt, pruneBefore) {
        const userId = context.actorUserId
        if (!userId) throw new Error('PRESENCE_USER_REQUIRED')
        // [TENANT] Limpeza e upsert restritos ao tenant e projeto da sessão.
        await q('DELETE FROM project_presence WHERE tenant_id = $1 AND project_id = $2 AND last_seen_at < $3', [context.tenantId, projectId, pruneBefore])
        await q(`INSERT INTO project_presence (tenant_id, project_id, user_id, last_seen_at)
          VALUES ($1, $2, $3, $4)
          ON CONFLICT (tenant_id, project_id, user_id) DO UPDATE SET last_seen_at = EXCLUDED.last_seen_at`,
          [context.tenantId, projectId, userId, seenAt])
      },
      async listOnline(context, projectId, since) {
        // [TENANT] Presença e usuário filtrados pelo tenant e projeto da sessão; só contas ativas.
        const rows = await q(`SELECT u.id, u.name, u.avatar_url
          FROM project_presence p
          INNER JOIN users u ON u.tenant_id = p.tenant_id AND u.id = p.user_id
          WHERE p.tenant_id = $1 AND p.project_id = $2 AND p.last_seen_at >= $3 AND u.is_active = true
          ORDER BY ${nameSortKeySql('u.name')}, u.id`,
          [context.tenantId, projectId, since])
        return rows.map(row => ({
          id: String(row.id),
          name: String(row.name),
          avatarUrl: (row.avatar_url as string | null) ?? null,
        }))
      },
    },
    notificationPreferences: createPostgresNotificationPreferencesPort(pool),
    notificationProjectFilters: createPostgresNotificationProjectFilterPort(pool),
    notificationEvents: {
      async append(context, input): Promise<NotificationEventRecord> {
        const id = randomUUID()
        const row = await q1(`INSERT INTO notification_events
          (id, tenant_id, project_id, event_key, actor_id, actor_kind, item_id, item_title_snapshot,
           payload_json, occurred_at, idempotency_key)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
          ON CONFLICT (tenant_id, idempotency_key) DO NOTHING RETURNING *`,
        [id, context.tenantId, input.projectId, input.eventKey, input.actorId, input.actorKind,
          input.itemId, input.itemTitleSnapshot, JSON.stringify(input.payload), input.occurredAt, input.idempotencyKey])
        const stored = row ?? await q1(
          'SELECT * FROM notification_events WHERE tenant_id = $1 AND idempotency_key = $2',
          [context.tenantId, input.idempotencyKey],
        )
        if (!stored) throw new Error('Falha ao persistir evento de notificação no PostgreSQL.')
        return {
          id: stored.id as string,
          tenantId: stored.tenant_id as string,
          projectId: (stored.project_id as string | null) ?? null,
          eventKey: stored.event_key as string,
          actorId: (stored.actor_id as string | null) ?? null,
          actorKind: stored.actor_kind as NotificationEventRecord['actorKind'],
          itemId: (stored.item_id as string | null) ?? null,
          itemTitleSnapshot: (stored.item_title_snapshot as string | null) ?? null,
          payloadJson: stored.payload_json as string,
          occurredAt: stored.occurred_at as string,
          idempotencyKey: stored.idempotency_key as string,
          status: stored.status as NotificationEventRecord['status'],
          attempts: Number(stored.attempts),
          lastError: (stored.last_error as string | null) ?? null,
          expandedAt: (stored.expanded_at as string | null) ?? null,
          createdAt: stored.created_at as string,
        }
      },
      async listPendingForExpansion(limit): Promise<NotificationEventRecord[]> {
        const rows = await q(`SELECT * FROM notification_events WHERE status = 'PENDING' ORDER BY occurred_at ASC, id ASC LIMIT $1`, [limit])
        return rows.map(stored => ({
          id: stored.id as string,
          tenantId: stored.tenant_id as string,
          projectId: (stored.project_id as string | null) ?? null,
          eventKey: stored.event_key as string,
          actorId: (stored.actor_id as string | null) ?? null,
          actorKind: stored.actor_kind as NotificationEventRecord['actorKind'],
          itemId: (stored.item_id as string | null) ?? null,
          itemTitleSnapshot: (stored.item_title_snapshot as string | null) ?? null,
          payloadJson: stored.payload_json as string,
          occurredAt: stored.occurred_at as string,
          idempotencyKey: stored.idempotency_key as string,
          status: stored.status as NotificationEventRecord['status'],
          attempts: Number(stored.attempts),
          lastError: (stored.last_error as string | null) ?? null,
          expandedAt: (stored.expanded_at as string | null) ?? null,
          createdAt: stored.created_at as string,
        }))
      },
      async markExpanded(context, eventId, expandedAt) {
        await q(`UPDATE notification_events SET status = 'EXPANDED', expanded_at = $1, last_error = NULL WHERE tenant_id = $2 AND id = $3`,
          [expandedAt, context.tenantId, eventId])
      },
      async markFailed(context, eventId, error) {
        await q(`UPDATE notification_events SET status = 'FAILED', attempts = attempts + 1, last_error = $1 WHERE tenant_id = $2 AND id = $3`,
          [error, context.tenantId, eventId])
      },
    },
    apiKeys: {
      async findByHash(keyHash: string): Promise<ApiKeyRecord | null> {
        const row = await q1('SELECT * FROM api_keys WHERE key_hash = $1', [keyHash])
        return row ? mapApiKey(row) : null
      },
      async create(context: PersistenceContext, input: NewApiKeyRecord): Promise<ApiKeyRecord> {
        const ownerId = context.actorUserId
        if (!ownerId || ownerId !== input.ownerId) throw new Error('API_KEY_OWNER_CONTEXT_MISMATCH')
        const id = generateId()
        const row = await q1(
          `INSERT INTO api_keys (id, tenant_id, owner_id, name, key_hash, ai_model_name, project_scope, permission_scope, expires_at, revoked_at, created_at, last_used_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NULL, now(), NULL)
           RETURNING *`,
          [id, context.tenantId, ownerId, input.name, input.keyHash,
           input.aiModelName ?? null, input.projectScope ?? null, input.permissionScope ?? null, input.expiresAt ?? null],
        )
        if (!row) throw new Error('Falha ao criar API Key no adapter PostgreSQL.')
        return mapApiKey(row)
      },
      async listOwned(context: PersistenceContext): Promise<ApiKeyListRecord[]> {
        const rows = await q(
          'SELECT id, name, ai_model_name, created_at, last_used_at FROM api_keys WHERE tenant_id = $1 AND owner_id = $2',
          [context.tenantId, context.actorUserId ?? ''],
        )
        return rows.map(r => ({
          id: r.id as string, name: r.name as string,
          aiModelName: r.ai_model_name as string | null,
          createdAt: r.created_at as string,
          lastUsedAt: r.last_used_at as string | null,
        }))
      },
      async revokeOwned(context: PersistenceContext, keyId: string, revokedAt: string): Promise<boolean> {
        const rows = await q(
          'UPDATE api_keys SET revoked_at = $1 WHERE id = $2 AND tenant_id = $3 AND owner_id = $4 RETURNING id',
          [revokedAt, keyId, context.tenantId, context.actorUserId ?? ''],
        )
        return rows.length > 0
      },
      async updateLastUsed(context: PersistenceContext, keyId: string, usedAt: string): Promise<void> {
        await q('UPDATE api_keys SET last_used_at = $1 WHERE id = $2 AND tenant_id = $3', [usedAt, keyId, context.tenantId])
      },
    },

    // -----------------------------------------------------------------------
    // LoginAttemptPort
    // -----------------------------------------------------------------------
    loginAttempts: {
      async getCounts(input: { ip: string; emailCanonical: string; since: string }) {
        const [ipRow, identityRow] = await Promise.all([
          q1('SELECT count(*)::int AS cnt, min(created_at) AS oldest FROM login_attempts WHERE ip = $1 AND created_at >= $2', [input.ip, input.since]),
          q1('SELECT count(*)::int AS cnt, min(created_at) AS oldest FROM login_attempts WHERE email_canonical = $1 AND outcome = \'FAILURE\' AND created_at >= $2', [input.emailCanonical, input.since]),
        ])
        return {
          ipCount: (ipRow?.cnt as number) ?? 0,
          ipOldest: (ipRow?.oldest as string | null) ?? null,
          identityFailureCount: (identityRow?.cnt as number) ?? 0,
          identityFailureOldest: (identityRow?.oldest as string | null) ?? null,
        }
      },
      async record(input: { ip: string; emailCanonical: string; outcome: string; createdAt: string }): Promise<void> {
        await q('INSERT INTO login_attempts (id, ip, email_canonical, outcome, created_at) VALUES ($1, $2, $3, $4, $5)',
          [generateId(), input.ip, input.emailCanonical, input.outcome, input.createdAt])
      },
      async resetIdentityFailures(emailCanonical: string): Promise<void> {
        await q('DELETE FROM login_attempts WHERE email_canonical = $1 AND outcome = \'FAILURE\'', [emailCanonical])
      },
      async pruneBefore(createdBefore: string): Promise<void> {
        await q('DELETE FROM login_attempts WHERE created_at < $1', [createdBefore])
      },
    },

    // -----------------------------------------------------------------------
    // IdempotencyPort
    // -----------------------------------------------------------------------
    idempotency: {
      async find(context: PersistenceContext, tool: string, key: string, projectScope = '') {
        const row = await q1(
          'SELECT id, payload_hash, response_json, status, project_scope FROM idempotency_records WHERE tenant_id = $1 AND owner_id = $2 AND tool = $3 AND project_scope = $4 AND idempotency_key = $5',
          [context.tenantId, context.actorUserId ?? '', tool, projectScope, key],
        )
        return row
          ? { id: row.id as string, payloadHash: row.payload_hash as string, responseJson: row.response_json as string, status: row.status as 'PENDING' | 'COMMITTED', projectScope: row.project_scope as string }
          : null
      },
      async findById(context: PersistenceContext, operationId: string) {
        const row = await q1(
          'SELECT id, payload_hash, response_json, status, project_scope FROM idempotency_records WHERE tenant_id = $1 AND id = $2',
          [context.tenantId, operationId],
        )
        return row
          ? { id: row.id as string, payloadHash: row.payload_hash as string, responseJson: row.response_json as string, status: row.status as 'PENDING' | 'COMMITTED', projectScope: row.project_scope as string }
          : null
      },
      async save(context: PersistenceContext, input: { tool: string; key: string; projectScope?: string; payloadHash: string; responseJson: string; status?: 'PENDING' | 'COMMITTED'; createdAt: string; expiresAt: string }): Promise<void> {
        await q(
          `INSERT INTO idempotency_records (id, tenant_id, owner_id, tool, idempotency_key, project_scope, payload_hash, response_json, status, created_at, expires_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           ON CONFLICT (tenant_id, owner_id, tool, project_scope, idempotency_key) DO NOTHING`,
          [generateId(), context.tenantId, context.actorUserId ?? '', input.tool, input.key, input.projectScope ?? '', input.payloadHash, input.responseJson, input.status ?? 'COMMITTED', input.createdAt, input.expiresAt],
        )
      },
      async complete(context: PersistenceContext, input: { tool: string; key: string; projectScope?: string; responseJson: string }): Promise<void> {
        await q(
          `UPDATE idempotency_records SET response_json = $1, status = 'COMMITTED'
           WHERE tenant_id = $2 AND owner_id = $3 AND tool = $4 AND project_scope = $5 AND idempotency_key = $6`,
          [input.responseJson, context.tenantId, context.actorUserId ?? '', input.tool, input.projectScope ?? '', input.key],
        )
      },
      async pruneExpired(nowIso: string): Promise<void> {
        // [T38] Nunca poda reservas PENDING (retomáveis).
        await q("DELETE FROM idempotency_records WHERE expires_at < $1 AND status = 'COMMITTED'", [nowIso])
      },
    },

    // -----------------------------------------------------------------------
    // ProjectTeamPort
    // -----------------------------------------------------------------------
    projects: {
      async getProject(context: PersistenceContext, projectId: string): Promise<ProjectRecord | null> {
        const row = await q1('SELECT * FROM projects WHERE tenant_id = $1 AND id = $2', [context.tenantId, projectId])
        return row ? mapProject(row) : null
      },
      async listProjects(context: PersistenceContext, options: { includeHidden: boolean; includeArchived?: boolean }): Promise<ProjectRecord[]> {
        // [TENANT] Recorte de arquivados é exclusivo (visão ativos x visão arquivados);
        // ocultos são um filtro independente, sempre no tenant do chamador.
        const conditions = ['tenant_id = $1', `is_archived = ${options.includeArchived === true ? 'true' : 'false'}`]
        if (!options.includeHidden) conditions.push('is_hidden = false')
        const rows = await q(`SELECT * FROM projects WHERE ${conditions.join(' AND ')}`, [context.tenantId])
        return rows.map(mapProject)
      },
      // [TENANT] O agregado é sempre restrito ao tenant do chamador e aos projetos já autorizados.
      // [DB-SWAP] Espelha o recorte do adapter SQLite para a paridade SIMPLE ↔ ADVANCED.
      async listProjectProgress(context: PersistenceContext, projectIds: string[]): Promise<ProjectProgressAggregateRow[]> {
        if (projectIds.length === 0) return []
        const placeholders = projectIds.map((_, index) => `$${index + 2}`).join(', ')
        const rows = await q(
          `SELECT i.project_id, i.column_id, c.base_status, c.position, c.progress_weight, i.status, COUNT(*)::int AS count
           FROM items i
           LEFT JOIN columns c ON c.tenant_id = i.tenant_id AND c.project_id = i.project_id AND c.id = i.column_id
           WHERE i.tenant_id = $1 AND i.project_id IN (${placeholders})
             AND i.type IN ('TASK', 'BUG', 'STORY', 'EPIC')
             AND i.status NOT IN ('ARCHIVED', 'CANCELLED')
             AND NOT EXISTS (
               SELECT 1 FROM items child
               WHERE child.tenant_id = i.tenant_id AND child.project_id = i.project_id AND child.parent_id = i.id
             )
             AND NOT EXISTS (
               SELECT 1 FROM projects p
               WHERE p.tenant_id = i.tenant_id AND p.id = i.project_id AND p.simple_story_id = i.id
             )
           GROUP BY i.project_id, i.column_id, c.base_status, c.position, c.progress_weight, i.status`,
          [context.tenantId, ...projectIds],
        )
        return rows.map(row => ({
          projectId: row.project_id as string,
          columnId: (row.column_id as string | null) ?? null,
          columnBaseStatus: (row.base_status as ColumnBaseStatus | null) ?? null,
          columnPosition: row.position == null ? null : Number(row.position),
          columnProgressWeight: row.progress_weight == null ? null : Number(row.progress_weight),
          status: row.status as TaskStatus,
          count: Number(row.count),
        }))
      },
      async createProject(context: PersistenceContext, input: NewProjectRecord): Promise<ProjectRecord> {
        const id = generateId()
        const row = await q1(
          `INSERT INTO projects (id, tenant_id, name, description, board_mode, simple_story_id, hide_modules, hide_epics, manager_user_id, is_restricted, is_hidden, is_archived, advanced_checklists, start_date, planned_end_date, planned_points, planned_hours, scope, icon, color, status_mapping_mode, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, now())
           RETURNING *`,
          [id, context.tenantId, input.name, input.description ?? null, input.boardMode,
           input.simpleStoryId ?? null, input.hideModules ?? false, input.hideEpics ?? false,
           input.managerUserId ?? context.actorUserId,
           input.isRestricted ?? false, input.isHidden ?? false, input.isArchived ?? false, input.advancedChecklists ?? false,
           input.startDate ?? null, input.plannedEndDate ?? null, input.plannedPoints ?? null,
           input.plannedHours ?? null, input.scope ?? null, input.icon ?? null, input.color ?? null,
           input.statusMappingMode ?? 'LEGACY'],
        )
        if (!row) throw new Error('Falha ao criar projeto no adapter PostgreSQL.')
        return mapProject(row)
      },
      async updateProject(context: PersistenceContext, projectId: string, patch: ProjectPatch): Promise<ProjectRecord | null> {
        const sets: string[] = []
        const params: unknown[] = [context.tenantId, projectId]
        let idx = 3
        const fields: Record<string, string> = {
          name: 'name', description: 'description', boardMode: 'board_mode',
          simpleStoryId: 'simple_story_id', managerUserId: 'manager_user_id',
          hideModules: 'hide_modules', hideEpics: 'hide_epics',
          isRestricted: 'is_restricted', isHidden: 'is_hidden', isArchived: 'is_archived',
          advancedChecklists: 'advanced_checklists', startDate: 'start_date',
          plannedEndDate: 'planned_end_date', plannedPoints: 'planned_points',
          plannedHours: 'planned_hours', scope: 'scope',
          icon: 'icon', color: 'color',
        }
        for (const [key, col] of Object.entries(fields)) {
          if (key in patch) { sets.push(`${col} = $${idx++}`); params.push((patch as Record<string, unknown>)[key]) }
        }
        if (!sets.length) return null
        return tx(async (client) => {
          const result = await client.query(`UPDATE projects SET ${sets.join(', ')} WHERE tenant_id = $1 AND id = $2 RETURNING *`, params)
          if (!result.rows[0]) return null
          await emitMetadataEventPg(client, context.tenantId, projectId, 'project')
          if (patch.isArchived === true) {
            await captureProjectNotificationPg(client, context, {
              projectId, eventKey: 'project.archived', payload: { projectId }, suffix: 'archived',
            })
          }
          return mapProject(result.rows[0] as PgRow)
        })
      },
      async getMembership(context: PersistenceContext, projectId: string, userId: string): Promise<MembershipRecord | null> {
        const row = await q1('SELECT * FROM memberships WHERE tenant_id = $1 AND project_id = $2 AND user_id = $3',
          [context.tenantId, projectId, userId])
        return row ? mapMembership(row) : null
      },
      async listColumns(context: PersistenceContext, projectId: string): Promise<ColumnRecord[]> {
        const rows = await q('SELECT * FROM columns WHERE tenant_id = $1 AND project_id = $2 ORDER BY position',
          [context.tenantId, projectId])
        return rows.map(mapColumn)
      },
      // [TENANT] Leitura em massa sempre restrita ao tenant e aos projetos autorizados.
      async listColumnsForProjects(context: PersistenceContext, projectIds: string[]): Promise<ColumnRecord[]> {
        if (projectIds.length === 0) return []
        const placeholders = projectIds.map((_, index) => `$${index + 2}`).join(', ')
        const rows = await q(
          `SELECT * FROM columns WHERE tenant_id = $1 AND project_id IN (${placeholders}) ORDER BY position, id`,
          [context.tenantId, ...projectIds],
        )
        return rows.map(mapColumn)
      },
      async getColumn(context: PersistenceContext, projectId: string, columnId: string): Promise<ColumnRecord | null> {
        const row = await q1('SELECT * FROM columns WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
          [context.tenantId, projectId, columnId])
        return row ? mapColumn(row) : null
      },
      async createColumn(context: PersistenceContext, projectId: string, input: NewColumnRecord): Promise<ColumnRecord> {
        return tx(async (client) => {
          const posResult = await client.query('SELECT count(*)::int AS cnt FROM columns WHERE tenant_id = $1 AND project_id = $2',
            [context.tenantId, projectId])
          const position = (posResult.rows[0]?.cnt as number) ?? 0
          const id = generateId()
          const result = await client.query(
            'INSERT INTO columns (id, tenant_id, project_id, name, base_status, progress_weight, statuses, position) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *',
            [id, context.tenantId, projectId, input.name, input.baseStatus, input.progressWeight ?? null, serializeColumnStatuses(input.statuses), position],
          )
          if (!result.rows[0]) throw new Error('Falha ao criar coluna no adapter PostgreSQL.')
          await emitMetadataEventPg(client, context.tenantId, projectId, 'columns')
          return mapColumn(result.rows[0] as PgRow)
        })
      },
      async updateColumn(context: PersistenceContext, projectId: string, columnId: string, patch: ColumnPatch): Promise<ColumnRecord | null> {
        const sets: string[] = []
        const params: unknown[] = [context.tenantId, projectId, columnId]
        let idx = 4
        if (patch.name !== undefined) { sets.push(`name = $${idx++}`); params.push(patch.name) }
        if (patch.baseStatus !== undefined) { sets.push(`base_status = $${idx++}`); params.push(patch.baseStatus) }
        // `null` limpa o peso explícito (volta ao derivado); ausente não altera.
        if (patch.progressWeight !== undefined) { sets.push(`progress_weight = $${idx++}`); params.push(patch.progressWeight) }
        if (!sets.length) return null
        return tx(async (client) => {
          const previous = await client.query<{ base_status: string; statuses: string | null }>(
            'SELECT base_status, statuses FROM columns WHERE tenant_id = $1 AND project_id = $2 AND id = $3 FOR UPDATE',
            [context.tenantId, projectId, columnId],
          )
          if (!previous.rows[0]) return null
          const result = await client.query(`UPDATE columns SET ${sets.join(', ')} WHERE tenant_id = $1 AND project_id = $2 AND id = $3 RETURNING *`, params)
          if (!result.rows[0]) return null
          // Cards sincronizados com o status anterior acompanham a coluna; status
          // divergente (ex.: bloqueio explícito) é preservado. Na coluna mapeada
          // (statuses não nulo) o baseStatus é só o status padrão: os cards não mudam.
          if (patch.baseStatus !== undefined && patch.baseStatus !== previous.rows[0].base_status && previous.rows[0].statuses === null) {
            await client.query(`UPDATE items SET status = $1, updated_at = now()
              WHERE tenant_id = $2 AND project_id = $3 AND column_id = $4 AND status = $5`,
              [patch.baseStatus, context.tenantId, projectId, columnId, previous.rows[0].base_status])
          }
          await emitMetadataEventPg(client, context.tenantId, projectId, 'columns')
          return mapColumn(result.rows[0] as PgRow)
        })
      },
      async reorderColumns(context: PersistenceContext, projectId: string, columnIds: string[]): Promise<void> {
        await tx(async (client) => {
          const uniqueIds = [...new Set(columnIds)]
          if (uniqueIds.length !== columnIds.length) throw new Error('DUPLICATE_COLUMN_IN_ORDER')
          for (const [position, columnId] of uniqueIds.entries()) {
            const result = await client.query(
              'UPDATE columns SET position = $1 WHERE tenant_id = $2 AND project_id = $3 AND id = $4',
              [position, context.tenantId, projectId, columnId],
            )
            if (result.rowCount !== 1) throw new Error('COLUMN_NOT_IN_PROJECT')
          }
          await emitMetadataEventPg(client, context.tenantId, projectId, 'columns')
        })
      },
      async deleteColumn(context: PersistenceContext, projectId: string, columnId: string, moveItemsToColumnId?: string): Promise<boolean> {
        return tx(async (client) => {
          const source = await client.query('SELECT id FROM columns WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
            [context.tenantId, projectId, columnId])
          if (!source.rows[0]) return false
          if (moveItemsToColumnId) {
            const target = await client.query('SELECT id FROM columns WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
              [context.tenantId, projectId, moveItemsToColumnId])
            if (!target.rows[0] || (target.rows[0] as PgRow).id === (source.rows[0] as PgRow).id) throw new Error('INVALID_COLUMN_DESTINATION')
            await client.query('UPDATE items SET column_id = $1 WHERE tenant_id = $2 AND project_id = $3 AND column_id = $4',
              [moveItemsToColumnId, context.tenantId, projectId, columnId])
          }
          const result = await client.query('DELETE FROM columns WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
            [context.tenantId, projectId, columnId])
          if (result.rowCount === 1) await emitMetadataEventPg(client, context.tenantId, projectId, 'columns')
          return result.rowCount === 1
        })
      },
      // [TENANT] Mapeamento inteiro do projeto e realocação dos cards na mesma transação.
      async replaceStatusMapping(context: MutationContext, projectId: string, input): Promise<{ relocated: number }> {
        return tx(async (client) => {
          if (input.modeChange) {
            // FOR UPDATE: duas conversões simultâneas do mesmo projeto não passam ambas pela pré-condição.
            const project = await client.query('SELECT status_mapping_mode FROM projects WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [context.tenantId, projectId])
            if (((project.rows[0]?.status_mapping_mode as string | null | undefined) ?? 'LEGACY') !== input.modeChange.from) throw new Error('STATUS_MAPPING_MODE_CHANGED')
            const current = (await client.query('SELECT id FROM columns WHERE tenant_id = $1 AND project_id = $2', [context.tenantId, projectId])).rows.map(row => row.id as string)
            const written = new Set(input.columns.map(column => column.columnId))
            if (current.length !== written.size || current.some(id => !written.has(id))) throw new Error('STATUS_MAPPING_COLUMNS_CHANGED')
            await client.query('UPDATE projects SET status_mapping_mode = $1 WHERE tenant_id = $2 AND id = $3', [input.modeChange.to, context.tenantId, projectId])
            await emitMetadataEventPg(client, context.tenantId, projectId, 'project')
          }
          for (const column of input.columns) {
            const result = await client.query(
              'UPDATE columns SET statuses = $1, base_status = $2 WHERE tenant_id = $3 AND project_id = $4 AND id = $5',
              [serializeColumnStatuses(column.statuses), column.baseStatus, context.tenantId, projectId, column.columnId],
            )
            if (result.rowCount !== 1) throw new Error('COLUMN_NOT_IN_PROJECT')
          }
          let relocated = 0
          const columnNames = new Map((await client.query('SELECT id, name FROM columns WHERE tenant_id = $1 AND project_id = $2', [context.tenantId, projectId]))
            .rows.map(row => [row.id as string, row.name as string]))
          for (const relocation of input.relocations) {
            // Pré-condição: o status não mudou desde o cálculo da realocação.
            const current = await client.query(
              'SELECT column_id FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3 AND status = $4 FOR UPDATE',
              [context.tenantId, projectId, relocation.itemId, relocation.status],
            )
            if (!current.rows[0]) continue
            const fromColumnId = (current.rows[0] as PgRow).column_id as string | null
            const result = await client.query(
              `UPDATE items SET column_id = $1, updated_at = now()
               WHERE tenant_id = $2 AND project_id = $3 AND id = $4 AND status = $5`,
              [relocation.toColumnId, context.tenantId, projectId, relocation.itemId, relocation.status],
            )
            if (result.rowCount !== 1) continue
            relocated += 1
            // Como no move: ancestrais marcados como alterados e a mudança no histórico do card.
            await touchItemMarkerPg(client, context.tenantId, projectId, relocation.itemId)
            const now = new Date().toISOString()
            await client.query(
              `INSERT INTO item_logs (id, tenant_id, item_id, author_id, type, actor_type, actor_label, source, activity, duration_min, created_at, updated_at)
               VALUES ($1, $2, $3, $4, 'auto', $5, $6, $7, $8, NULL, $9, $10)`,
              [generateId(), context.tenantId, relocation.itemId, context.actorUserId, context.mutation.actorType,
               context.mutation.actorLabel, context.mutation.actorSource,
               statusMappingRelocationActivity(fromColumnId ? columnNames.get(fromColumnId) ?? null : null, columnNames.get(relocation.toColumnId) ?? ''),
               now, now],
            )
          }
          await emitMetadataEventPg(client, context.tenantId, projectId, 'columns')
          return { relocated }
        })
      },
      async listProjectIds(context: PersistenceContext, projectIds: string[]): Promise<string[]> {
        if (!projectIds.length) return []
        const unique = [...new Set(projectIds)]
        const placeholders = unique.map((_, i) => `$${i + 2}`).join(', ')
        const rows = await q(`SELECT id FROM projects WHERE tenant_id = $1 AND id IN (${placeholders})`,
          [context.tenantId, ...unique])
        return rows.map(r => r.id as string)
      },
      async listModules(context: PersistenceContext, projectId: string): Promise<ModuleRecord[]> {
        const rows = await q('SELECT * FROM modules WHERE tenant_id = $1 AND project_id = $2 ORDER BY position',
          [context.tenantId, projectId])
        return rows.map(mapModule)
      },
      async getModule(context: PersistenceContext, projectId: string, moduleId: string): Promise<ModuleRecord | null> {
        const row = await q1('SELECT * FROM modules WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
          [context.tenantId, projectId, moduleId])
        return row ? mapModule(row) : null
      },
      async createModule(context: PersistenceContext, projectId: string, input: NewModuleRecord): Promise<ModuleRecord> {
        return tx(async (client) => {
          const existing = await client.query('SELECT id FROM modules WHERE tenant_id = $1 AND project_id = $2', [context.tenantId, projectId])
          const result = await client.query(
            'INSERT INTO modules (id, tenant_id, project_id, name, description, position) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *',
            [generateId(), context.tenantId, projectId, input.name, input.description ?? null, input.position ?? existing.rows.length],
          )
          if (!result.rows[0]) throw new Error('Falha ao criar módulo no adapter PostgreSQL.')
          const module = mapModule(result.rows[0] as PgRow)
          await appendDomainEventPg(client, { tenantId: context.tenantId, projectId, type: 'MODULE_CREATED', payload: module })
          return module
        })
      },
      async updateModule(context: PersistenceContext, projectId: string, moduleId: string, patch: ModulePatch): Promise<boolean> {
        const sets: string[] = []
        const params: unknown[] = [context.tenantId, projectId, moduleId]
        let idx = 4
        if (patch.name !== undefined) { sets.push(`name = $${idx++}`); params.push(patch.name) }
        if (patch.description !== undefined) { sets.push(`description = $${idx++}`); params.push(patch.description) }
        if (patch.position !== undefined) { sets.push(`position = $${idx++}`); params.push(patch.position) }
        return tx(async (client) => {
          // Card T25 — pré-condição de concorrência e no-op explícito.
          if (patch.expectedName !== undefined) {
            const current = await client.query('SELECT name FROM modules WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
              [context.tenantId, projectId, moduleId])
            if (!current.rows[0]) return false
            if (current.rows[0].name !== patch.expectedName) throw new Error('PRECONDITION_FAILED')
          }
          if (!sets.length) return true
          const result = await client.query(`UPDATE modules SET ${sets.join(', ')} WHERE tenant_id = $1 AND project_id = $2 AND id = $3 RETURNING id`, params)
          if ((result.rowCount ?? 0) === 0) return false
          await emitMetadataEventPg(client, context.tenantId, projectId, 'modules')
          return true
        })
      },
      async listSquads(context: PersistenceContext, projectId: string): Promise<SquadSummaryRecord[]> {
        const rows = await q(
          `SELECT s.id, s.tenant_id, s.project_id, s.name, s.created_at, count(m.id)::int AS member_count
           FROM squads s LEFT JOIN memberships m ON m.tenant_id = s.tenant_id AND m.project_id = s.project_id AND m.squad_id = s.id
           WHERE s.tenant_id = $1 AND s.project_id = $2
           GROUP BY s.id ORDER BY s.created_at`,
          [context.tenantId, projectId],
        )
        return rows.map(r => ({
          id: r.id as string, tenantId: r.tenant_id as string, projectId: r.project_id as string,
          name: r.name as string, createdAt: r.created_at as string,
          memberCount: r.member_count as number,
        }))
      },
      async createSquad(context: PersistenceContext, projectId: string, input: NewSquadRecord): Promise<SquadRecord> {
        return tx(async (client) => {
          const result = await client.query('INSERT INTO squads (id, tenant_id, project_id, name, created_at) VALUES ($1, $2, $3, $4, now()) RETURNING *',
            [generateId(), context.tenantId, projectId, input.name])
          if (!result.rows[0]) throw new Error('Falha ao criar squad no adapter PostgreSQL.')
          await emitMetadataEventPg(client, context.tenantId, projectId, 'squads')
          return mapSquad(result.rows[0] as PgRow)
        })
      },
      async getSquad(context: PersistenceContext, projectId: string, squadId: string): Promise<SquadRecord | null> {
        const row = await q1('SELECT * FROM squads WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
          [context.tenantId, projectId, squadId])
        return row ? mapSquad(row) : null
      },
      async updateSquad(context: PersistenceContext, projectId: string, squadId: string, name: string, expectedName?: string | null): Promise<boolean> {
        return tx(async (client) => {
          // Card T25 — pré-condição de concorrência: nome aprovado precisa bater.
          if (expectedName !== undefined) {
            const current = await client.query('SELECT name FROM squads WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
              [context.tenantId, projectId, squadId])
            if (!current.rows[0]) return false
            if (current.rows[0].name !== expectedName) throw new Error('PRECONDITION_FAILED')
          }
          const result = await client.query('UPDATE squads SET name = $1 WHERE tenant_id = $2 AND project_id = $3 AND id = $4 RETURNING id',
            [name, context.tenantId, projectId, squadId])
          if ((result.rowCount ?? 0) === 0) return false
          await emitMetadataEventPg(client, context.tenantId, projectId, 'squads')
          return true
        })
      },
      async deleteSquad(context: PersistenceContext, projectId: string, squadId: string): Promise<boolean> {
        return tx(async (client) => {
          const squad = await client.query('SELECT id FROM squads WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
            [context.tenantId, projectId, squadId])
          if (!squad.rows[0]) return false
          await client.query('UPDATE memberships SET squad_id = NULL WHERE tenant_id = $1 AND project_id = $2 AND squad_id = $3',
            [context.tenantId, projectId, squadId])
          const result = await client.query('DELETE FROM squads WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
            [context.tenantId, projectId, squadId])
          if ((result.rowCount ?? 0) !== 1) return false
          await emitMetadataEventPg(client, context.tenantId, projectId, 'squads')
          await emitMetadataEventPg(client, context.tenantId, projectId, 'members')
          return true
        })
      },
      async addProjectMember(context: PersistenceContext, projectId: string, input: NewProjectMembership): Promise<MembershipRecord> {
        const squadId = input.squadId ?? null
        const id = await tx(async (client) => {
          if (squadId) {
            const squad = await client.query('SELECT id FROM squads WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
              [context.tenantId, projectId, squadId])
            if (!squad.rows[0]) throw new Error('SQUAD_NOT_IN_PROJECT')
          }
          const membershipId = generateId()
          await client.query(
            'INSERT INTO memberships (id, tenant_id, user_id, project_id, squad_id, role, created_at) VALUES ($1, $2, $3, $4, $5, $6, now())',
            [membershipId, context.tenantId, input.userId, projectId, squadId, input.role],
          )
          await emitMetadataEventPg(client, context.tenantId, projectId, 'members')
          await emitMetadataEventPg(client, context.tenantId, projectId, 'squads')
          await captureProjectNotificationPg(client, context, {
            projectId, eventKey: 'project.member_added',
            payload: { userId: input.userId, role: input.role, squadId }, suffix: `added:${input.userId}`,
          })
          return membershipId
        })
        const row = await q1('SELECT * FROM memberships WHERE id = $1', [id])
        if (!row) throw new Error('Falha ao criar membership no adapter PostgreSQL.')
        return mapMembership(row)
      },
      async updateProjectMember(context: PersistenceContext, projectId: string, userId: string, patch: ProjectMembershipPatch): Promise<boolean> {
        return tx(async (client) => {
          if (patch.squadId) {
            const squad = await client.query('SELECT id FROM squads WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
              [context.tenantId, projectId, patch.squadId])
            if (!squad.rows[0]) throw new Error('SQUAD_NOT_IN_PROJECT')
          }
          // Card T25 — pré-condições transacionais no commit.
          const current = await client.query('SELECT role, squad_id FROM memberships WHERE tenant_id = $1 AND project_id = $2 AND user_id = $3',
            [context.tenantId, projectId, userId])
          if (!current.rows[0]) return false
          if (patch.expectedSquadId !== undefined && current.rows[0].squad_id !== patch.expectedSquadId) throw new Error('PRECONDITION_FAILED')
          if (patch.expectedRole !== undefined && current.rows[0].role !== patch.expectedRole) throw new Error('PRECONDITION_FAILED')
          const currentRole = current.rows[0].role as string
          const sets: string[] = []
          const params: unknown[] = [context.tenantId, projectId, userId]
          let idx = 4
          if (patch.role !== undefined) { sets.push(`role = $${idx++}`); params.push(patch.role) }
          if (patch.squadId !== undefined) { sets.push(`squad_id = $${idx++}`); params.push(patch.squadId || null) }
          if (!sets.length) return true
          const result = await client.query(`UPDATE memberships SET ${sets.join(', ')} WHERE tenant_id = $1 AND project_id = $2 AND user_id = $3`, params)
          if ((result.rowCount ?? 0) === 0) return false
          await emitMetadataEventPg(client, context.tenantId, projectId, 'members')
          await emitMetadataEventPg(client, context.tenantId, projectId, 'squads')
          if (patch.role !== undefined && patch.role !== currentRole) {
            await captureProjectNotificationPg(client, context, {
              projectId, eventKey: 'project.member_role_changed',
              payload: { userId, fromRole: currentRole, toRole: patch.role }, suffix: `role:${userId}`,
            })
          }
          return true
        })
      },
      async removeProjectMember(context: PersistenceContext, projectId: string, userId: string): Promise<boolean> {
        return tx(async (client) => {
          const result = await client.query('DELETE FROM memberships WHERE tenant_id = $1 AND project_id = $2 AND user_id = $3 RETURNING id',
            [context.tenantId, projectId, userId])
          if ((result.rowCount ?? 0) === 0) return false
          await emitMetadataEventPg(client, context.tenantId, projectId, 'members')
          await emitMetadataEventPg(client, context.tenantId, projectId, 'squads')
          await captureProjectNotificationPg(client, context, {
            projectId, eventKey: 'project.member_removed', payload: { userId }, suffix: `removed:${userId}`,
          })
          return true
        })
      },
      async addSquadMember(context: PersistenceContext, projectId: string, squadId: string, input: NewProjectMembership): Promise<MembershipRecord> {
        return this.addProjectMember(context, projectId, { ...input, squadId })
      },
      async removeSquadMember(context: PersistenceContext, projectId: string, squadId: string, userId: string): Promise<boolean> {
        return tx(async (client) => {
          const result = await client.query('UPDATE memberships SET squad_id = NULL WHERE tenant_id = $1 AND project_id = $2 AND squad_id = $3 AND user_id = $4 RETURNING id',
            [context.tenantId, projectId, squadId, userId])
          if ((result.rowCount ?? 0) === 0) return false
          await emitMetadataEventPg(client, context.tenantId, projectId, 'squads')
          await emitMetadataEventPg(client, context.tenantId, projectId, 'members')
          return true
        })
      },
      async addProjectMembers(context: PersistenceContext, projectId: string, inputs: NewProjectMembership[]): Promise<string[]> {
        if (inputs.length === 0) return []
        return tx(async (client) => {
          const created: string[] = []
          for (const input of inputs) {
            const squadId = input.squadId ?? null
            if (squadId) {
              const squad = await client.query('SELECT id FROM squads WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
                [context.tenantId, projectId, squadId])
              if (!squad.rows[0]) throw new Error('SQUAD_NOT_IN_PROJECT')
            }
            const existing = await client.query('SELECT id FROM memberships WHERE tenant_id = $1 AND project_id = $2 AND user_id = $3',
              [context.tenantId, projectId, input.userId])
            if (existing.rows[0]) continue
            await client.query(
              'INSERT INTO memberships (id, tenant_id, user_id, project_id, squad_id, role, created_at) VALUES ($1, $2, $3, $4, $5, $6, now())',
              [generateId(), context.tenantId, input.userId, projectId, squadId, input.role],
            )
            created.push(input.userId)
            await captureProjectNotificationPg(client, context, {
              projectId, eventKey: 'project.member_added',
              payload: { userId: input.userId, role: input.role, squadId }, suffix: `added:${input.userId}`,
            })
          }
          if (created.length > 0) {
            await emitMetadataEventPg(client, context.tenantId, projectId, 'members')
            await emitMetadataEventPg(client, context.tenantId, projectId, 'squads')
          }
          return created
        })
      },
      async listProjectMembers(context: PersistenceContext, projectId: string): Promise<ProjectMemberDetails[]> {
        const rows = await q(
          `SELECT m.user_id, m.role, m.squad_id, sq.name AS squad_name, u.name, u.email, u.avatar_url
           FROM memberships m
           INNER JOIN users u ON u.tenant_id = m.tenant_id AND u.id = m.user_id
           LEFT JOIN squads sq ON sq.tenant_id = m.tenant_id AND sq.project_id = $2 AND sq.id = m.squad_id
           WHERE m.tenant_id = $1 AND m.project_id = $2`,
          [context.tenantId, projectId],
        )
        return rows.map(r => ({
          userId: r.user_id as string, role: r.role as ProjectMemberDetails['role'],
          squadId: r.squad_id as string | null, squadName: r.squad_name as string | null,
          name: r.name as string, email: r.email as string,
          avatarUrl: r.avatar_url as string | null,
        }))
      },
      // change member-batch-add-grid — candidatos a membro paginados e filtráveis.
      // [TENANT] Leitura escopada por (tenant_id, project_id): nenhum usuário de outro
      // tenant entra na contagem nem na página.
      async listMemberCandidates(context: PersistenceContext, projectId: string, query: MemberCandidateQuery): Promise<MemberCandidatePage> {
        // O escopo do projeto fica só na condição do JOIN: em `WHERE`, `m.project_id = $2`
        // descartaria quem não tem membership (NULL = $2 nunca é verdadeiro).
        const conditions = ['u.tenant_id = $1']
        const params: unknown[] = [context.tenantId, projectId]
        let idx = 3
        const term = query.q?.trim() ?? ''
        if (term) {
          // Mesma dobra de acentos do adapter SQLite (ver db/nameNormalization): mantém a
          // busca idêntica nos dois drivers e preserva "Álvaro" ao procurar por "alvaro".
          const pattern = likeContainsPattern(foldNameForSearch(term))
          conditions.push(`(${nameSortKeySql('u.name')} LIKE $${idx} ESCAPE '\\' OR lower(u.email) LIKE $${idx} ESCAPE '\\')`)
          params.push(pattern)
          idx += 1
        }
        if (query.eligibleOnly) conditions.push('m.id IS NULL')
        const where = conditions.join(' AND ')
        const join = `FROM users u
           LEFT JOIN memberships m ON m.tenant_id = u.tenant_id AND m.project_id = $2 AND m.user_id = u.id`

        const rows = await q(
          `SELECT u.id, u.name, u.email, u.avatar_url, u.global_group, m.id AS membership_id
           ${join}
           WHERE ${where}
           ORDER BY ${nameSortKeySql('u.name')}, u.id
           LIMIT $${idx} OFFSET $${idx + 1}`,
          [...params, query.limit, query.offset],
        )
        const totals = await q1(`SELECT count(*)::int AS total ${join} WHERE ${where}`, params)

        return {
          items: rows.map(r => ({
            id: r.id as string, name: r.name as string, email: r.email as string,
            avatarUrl: r.avatar_url as string | null, globalGroup: r.global_group as MemberCandidateRecord['globalGroup'],
            isMember: r.membership_id !== null,
          })),
          total: (totals?.total as number | undefined) ?? 0,
        }
      },
    },

    // -----------------------------------------------------------------------
    // WorkItemPort (mínimo para 4.5 — completo em 4.6)
    // -----------------------------------------------------------------------
    items: {
      async getItem(context: PersistenceContext, projectId: string, itemId: string): Promise<ItemRecord | null> {
        const row = await q1('SELECT * FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
          [context.tenantId, projectId, itemId])
        return row ? mapItem(row) : null
      },
      async listItems(context: PersistenceContext, projectId: string, filter = {}): Promise<ItemRecord[]> {
        const conditions = ['tenant_id = $1', 'project_id = $2']
        const params: unknown[] = [context.tenantId, projectId]
        let idx = 3
        if (filter.types?.length) {
          const ph = filter.types.map(() => `$${idx++}`).join(', ')
          conditions.push(`type IN (${ph})`); params.push(...filter.types)
        }
        if (filter.status?.length) {
          const ph = filter.status.map(() => `$${idx++}`).join(', ')
          conditions.push(`status IN (${ph})`); params.push(...filter.status)
        }
        if (filter.moduleId !== undefined) {
          conditions.push(filter.moduleId === null ? 'module_id IS NULL' : `module_id = $${idx++}`)
          if (filter.moduleId !== null) params.push(filter.moduleId)
        }
        if (filter.columnId !== undefined) {
          conditions.push(filter.columnId === null ? 'column_id IS NULL' : `column_id = $${idx++}`)
          if (filter.columnId !== null) params.push(filter.columnId)
        }
        const rows = await q(`SELECT * FROM items WHERE ${conditions.join(' AND ')} ORDER BY position`, params)
        return rows.map(mapItem)
      },
      async listSubtree(context: PersistenceContext, projectId: string, rootItemId: string, maxDepth = 50): Promise<ItemRecord[]> {
        const rows = await q(
          `WITH RECURSIVE subtree(id, depth, visited) AS (
             SELECT id, 0, ARRAY[id]::text[]
             FROM items
             WHERE tenant_id = $1 AND project_id = $2 AND id = $3
             UNION ALL
             SELECT child.id, subtree.depth + 1, subtree.visited || child.id
             FROM items AS child
             INNER JOIN subtree ON child.parent_id = subtree.id
             WHERE child.tenant_id = $1 AND child.project_id = $2
               AND subtree.depth <= $4
               AND NOT child.id = ANY(subtree.visited)
           )
           SELECT id, depth FROM subtree ORDER BY depth, id`,
          [context.tenantId, projectId, rootItemId, maxDepth],
        )
        if (rows.some(row => Number(row.depth) > maxDepth)) throw new Error('MAX_ANCESTRY_DEPTH')
        if (!rows.length) return []
        const ids = rows.map(row => String(row.id))
        const itemsById = await q(
          'SELECT * FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = ANY($3::text[])',
          [context.tenantId, projectId, ids],
        )
        const byId = new Map(itemsById.map(row => [String(row.id), mapItem(row)]))
        return rows.map(row => byId.get(String(row.id))).filter((row): row is ItemRecord => row !== undefined)
      },
      async hasChildren(context: PersistenceContext, projectId: string, itemId: string): Promise<boolean> {
        const child = await q1(
          'SELECT id FROM items WHERE tenant_id = $1 AND project_id = $2 AND parent_id = $3 LIMIT 1',
          [context.tenantId, projectId, itemId],
        )
        return child !== null
      },
      async listItemsWithRelations(context: PersistenceContext, projectId: string): Promise<ItemWithRelationsRecord[]> {
        // [TENANT] Relações carregadas em lote por tenant/projeto (sem N+1).
        const rows = await q('SELECT * FROM items WHERE tenant_id = $1 AND project_id = $2 ORDER BY position',
          [context.tenantId, projectId])
        if (rows.length === 0) return []
        const ids = rows.map(row => String(row.id))
        const [tagLinks, sprintLinks, userRows, apiKeyRows, versionRows, grantRows] = await Promise.all([
          q(`SELECT it.item_id, t.id, t.tenant_id, t.project_id, t.name, t.color
             FROM item_tags it JOIN tags t ON t.tenant_id = it.tenant_id AND t.id = it.tag_id
             WHERE it.tenant_id = $1 AND it.item_id = ANY($2::text[])`, [context.tenantId, ids]),
          q('SELECT item_id, sprint_id FROM item_sprints WHERE tenant_id = $1 AND item_id = ANY($2::text[])', [context.tenantId, ids]),
          q('SELECT id, name, avatar_url FROM users WHERE tenant_id = $1', [context.tenantId]),
          q('SELECT id, name, ai_model_name FROM api_keys WHERE tenant_id = $1', [context.tenantId]),
          q('SELECT id, name, status FROM project_versions WHERE tenant_id = $1 AND project_id = $2', [context.tenantId, projectId]),
          q('SELECT id, client_name FROM oauth_grants WHERE tenant_id = $1', [context.tenantId]),
        ])
        const tagsByItem = new Map<string, ItemWithRelationsRecord['itemTags']>()
        for (const link of tagLinks) {
          const list = tagsByItem.get(String(link.item_id)) ?? []
          list.push({ tag: { id: String(link.id), tenantId: String(link.tenant_id), projectId: String(link.project_id), name: String(link.name), color: String(link.color ?? '') } })
          tagsByItem.set(String(link.item_id), list)
        }
        const sprintsByItem = new Map<string, ItemWithRelationsRecord['itemSprints']>()
        for (const link of sprintLinks) {
          const list = sprintsByItem.get(String(link.item_id)) ?? []
          list.push({ sprintId: String(link.sprint_id) })
          sprintsByItem.set(String(link.item_id), list)
        }
        const usersById = new Map(userRows.map(row => [String(row.id), row]))
        const apiKeysById = new Map(apiKeyRows.map(row => [String(row.id), row]))
        const versionsById = new Map(versionRows.map(row => [String(row.id), row]))
        const grantsById = new Map(grantRows.map(row => [String(row.id), row]))
        return rows.map(row => {
          const item = mapItem(row)
          const assignee = item.assigneeId ? usersById.get(item.assigneeId) : undefined
          const apiKey = item.assigneeApiKeyId ? apiKeysById.get(item.assigneeApiKeyId) : undefined
          const grant = row.assignee_oauth_grant_id ? grantsById.get(String(row.assignee_oauth_grant_id)) : undefined
          const author = item.authorId ? usersById.get(item.authorId) : undefined
          const version = item.versionId ? versionsById.get(item.versionId) : undefined
          return {
            ...item,
            itemTags: tagsByItem.get(item.id) ?? [],
            itemSprints: sprintsByItem.get(item.id) ?? [],
            assignee: assignee ? { id: String(assignee.id), name: String(assignee.name), avatarUrl: (assignee.avatar_url as string | null) ?? null } : null,
            // Conexão OAuth do MCP usa o nome do app registrado como rótulo do agente.
            assigneeApiKey: apiKey
              ? { id: String(apiKey.id), name: String(apiKey.name), aiModelName: (apiKey.ai_model_name as string | null) ?? null }
              : grant ? { id: String(grant.id), name: String(grant.client_name), aiModelName: String(grant.client_name) } : null,
            author: author ? { id: String(author.id), name: String(author.name), avatarUrl: (author.avatar_url as string | null) ?? null } : null,
            version: version ? { id: String(version.id), name: String(version.name), status: String(version.status) } : null,
          }
        })
      },
      async createItem(_context: PersistenceContext, _input: Record<string, unknown>): Promise<ItemRecord> {
        throw new Error('NOT_IMPLEMENTED: createItem completo em 4.6')
      },
      async updateItem(_context: PersistenceContext, _projectId: string, _itemId: string, _patch: Record<string, unknown>): Promise<ItemRecord | null> {
        throw new Error('NOT_IMPLEMENTED: updateItem completo em 4.6')
      },
      async moveItem(_context: PersistenceContext, _projectId: string, _itemId: string, _columnId: string): Promise<ItemRecord | null> {
        throw new Error('NOT_IMPLEMENTED: moveItem completo em 4.6')
      },
      // Reordenação vertical do board (ADVANCED). Mesma semântica do adapter SQLite:
      // só os cards móveis da coluna entram na lista, a posição é o índice na ordem
      // e qualquer item fora da coluna (ou arquivado) invalida a operação inteira.
      async reorderItems(context: PersistenceContext, projectId: string, columnId: string, itemIds: string[]): Promise<void> {
        const uniqueIds = [...new Set(itemIds)]
        if (uniqueIds.length !== itemIds.length) throw new Error('DUPLICATE_ITEM_IN_ORDER')
        await tx(async (client) => {
          const column = await client.query(
            'SELECT id FROM columns WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
            [context.tenantId, projectId, columnId],
          )
          if (!column.rows[0]) throw new Error('COLUMN_NOT_FOUND')
          for (const [position, itemId] of uniqueIds.entries()) {
            const result = await client.query(
              `UPDATE items SET position = $1, updated_at = now()
               WHERE tenant_id = $2 AND project_id = $3 AND column_id = $4 AND id = $5 AND status <> 'ARCHIVED'`,
              [position, context.tenantId, projectId, columnId, itemId],
            )
            if (result.rowCount !== 1) throw new Error('ITEM_NOT_IN_COLUMN')
          }
        })
      },
    },

    // -----------------------------------------------------------------------
    // PlanningPort
    // -----------------------------------------------------------------------
    planning: {
      async listSprints(context: PersistenceContext, projectId: string): Promise<SprintRecord[]> {
        const rows = await q('SELECT * FROM sprints WHERE tenant_id = $1 AND project_id = $2 ORDER BY created_at',
          [context.tenantId, projectId])
        return rows.map(mapSprint)
      },
      async getSprint(context: PersistenceContext, projectId: string, sprintId: string): Promise<SprintRecord | null> {
        const row = await q1('SELECT * FROM sprints WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
          [context.tenantId, projectId, sprintId])
        return row ? mapSprint(row) : null
      },
      async createSprint(context: PersistenceContext, projectId: string, input: Record<string, unknown>): Promise<SprintRecord> {
        return tx(async (client) => {
          const result = await client.query(
            `INSERT INTO sprints (id, tenant_id, project_id, name, status, start_date, end_date, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, now()) RETURNING *`,
            [generateId(), context.tenantId, projectId, input.name, input.status ?? 'PROPOSED', input.startDate, input.endDate],
          )
          if (!result.rows[0]) throw new Error('Falha ao criar sprint no adapter PostgreSQL.')
          const sprint = mapSprint(result.rows[0] as PgRow)
          await appendDomainEventPg(client, { tenantId: context.tenantId, projectId, type: 'SPRINT_CHANGED', payload: { action: 'created', sprintId: sprint.id } })
          return sprint
        })
      },
      async updateSprint(context: PersistenceContext, projectId: string, sprintId: string, patch: Record<string, unknown>): Promise<SprintRecord | null> {
        const sets: string[] = []
        const params: unknown[] = [context.tenantId, projectId, sprintId]
        let idx = 4
        if (patch.name !== undefined) { sets.push(`name = $${idx++}`); params.push(patch.name) }
        if (patch.startDate !== undefined) { sets.push(`start_date = $${idx++}`); params.push(patch.startDate) }
        if (patch.endDate !== undefined) { sets.push(`end_date = $${idx++}`); params.push(patch.endDate) }
        if (!sets.length) return null
        return tx(async (client) => {
          const result = await client.query(`UPDATE sprints SET ${sets.join(', ')} WHERE tenant_id = $1 AND project_id = $2 AND id = $3 RETURNING *`, params)
          if (!result.rows[0]) return null
          await appendDomainEventPg(client, { tenantId: context.tenantId, projectId, type: 'SPRINT_CHANGED', payload: { action: 'updated', sprintId } })
          return mapSprint(result.rows[0] as PgRow)
        })
      },
      async transitionSprint(context: PersistenceContext, projectId: string, sprintId: string, targetStatus: string): Promise<SprintRecord | null> {
        return tx(async client => {
          const current = await client.query('SELECT id, status FROM sprints WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
            [context.tenantId, projectId, sprintId])
          if (!current.rows[0]) return null
          const now = new Date().toISOString()

          if (targetStatus === 'OPEN') {
            const active = await client.query("SELECT id FROM sprints WHERE tenant_id = $1 AND project_id = $2 AND status = 'OPEN' LIMIT 1",
              [context.tenantId, projectId])
            const activeId = (active.rows[0] as { id: string } | undefined)?.id
            if (activeId && activeId !== sprintId) {
              await client.query(`UPDATE sprint_cycles SET ended_at = $1, end_reason = 'SUSPENDED'
                WHERE tenant_id = $2 AND project_id = $3 AND sprint_id = $4 AND ended_at IS NULL`,
              [now, context.tenantId, projectId, activeId])
              await client.query("UPDATE sprints SET status = 'PROPOSED' WHERE tenant_id = $1 AND project_id = $2 AND id = $3",
                [context.tenantId, projectId, activeId])
            }
            await client.query("UPDATE sprints SET status = 'OPEN' WHERE tenant_id = $1 AND project_id = $2 AND id = $3",
              [context.tenantId, projectId, sprintId])
            const cycleId = generateId()
            await client.query(
              `INSERT INTO sprint_cycles (id, tenant_id, project_id, sprint_id, started_at, ended_at, end_reason, source)
               VALUES ($1, $2, $3, $4, $5, NULL, NULL, 'OPENED')`,
              [cycleId, context.tenantId, projectId, sprintId, now],
            )
            // Snapshot de compromisso set-based: uma seleção de vínculos + Leaf Rule,
            // sem duas consultas adicionais por item candidato.
            await client.query(
              `INSERT INTO sprint_cycle_items (cycle_id, tenant_id, project_id, item_id, type, is_leaf, points, status, module_id, version_id)
               SELECT $1, item.tenant_id, item.project_id, item.id, item.type, TRUE,
                      item.points, item.status, item.module_id, item.version_id
               FROM items AS item
               INNER JOIN item_sprints AS link
                 ON link.tenant_id = item.tenant_id AND link.item_id = item.id AND link.sprint_id = $2
               WHERE item.tenant_id = $3 AND item.project_id = $4 AND item.type IN ('TASK', 'BUG', 'EXTERNAL')
                 AND NOT EXISTS (
                   SELECT 1 FROM items AS child
                   WHERE child.tenant_id = item.tenant_id AND child.project_id = item.project_id AND child.parent_id = item.id
                 )`,
              [cycleId, sprintId, context.tenantId, projectId],
            )
          } else if (targetStatus === 'CLOSED') {
            await client.query("UPDATE sprints SET status = 'CLOSED' WHERE tenant_id = $1 AND project_id = $2 AND id = $3",
              [context.tenantId, projectId, sprintId])
            await client.query(`UPDATE sprint_cycles SET ended_at = $1, end_reason = 'CLOSED'
              WHERE tenant_id = $2 AND project_id = $3 AND sprint_id = $4 AND ended_at IS NULL`,
            [now, context.tenantId, projectId, sprintId])
          } else {
            await client.query('UPDATE sprints SET status = $1 WHERE tenant_id = $2 AND project_id = $3 AND id = $4',
              [targetStatus, context.tenantId, projectId, sprintId])
          }
          const row = await client.query('SELECT * FROM sprints WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
            [context.tenantId, projectId, sprintId])
          if (!row.rows[0]) return null
          await appendDomainEventPg(client, { tenantId: context.tenantId, projectId, type: 'SPRINT_CHANGED', payload: { action: targetStatus === 'OPEN' ? 'opened' : targetStatus === 'CLOSED' ? 'closed' : 'updated', sprintId } })
          const sprint = mapSprint(row.rows[0] as PgRow)
          if (targetStatus === 'OPEN' || targetStatus === 'CLOSED') {
            await captureProjectNotificationPg(client, context, {
              projectId, eventKey: targetStatus === 'OPEN' ? 'sprint.started' : 'sprint.finished',
              payload: { sprintId, sprintName: sprint.name }, suffix: `${targetStatus}:${sprintId}`,
            })
          }
          return sprint
        })
      },
      async listTags(context: PersistenceContext, projectId: string): Promise<TagRecord[]> {
        const rows = await q('SELECT * FROM tags WHERE tenant_id = $1 AND project_id = $2', [context.tenantId, projectId])
        return rows.map(mapTag)
      },
      async createTag(context: PersistenceContext, projectId: string, input: { name: string; color?: string | null }): Promise<TagRecord> {
        return tx(async (client) => {
          const result = await client.query('INSERT INTO tags (id, tenant_id, project_id, name, color) VALUES ($1, $2, $3, $4, $5) RETURNING *',
            [generateId(), context.tenantId, projectId, input.name, input.color ?? '#6366f1'])
          if (!result.rows[0]) throw new Error('Falha ao criar tag no adapter PostgreSQL.')
          await emitMetadataEventPg(client, context.tenantId, projectId, 'tags')
          return mapTag(result.rows[0] as PgRow)
        })
      },
      async updateTag(context: PersistenceContext, projectId: string, tagId: string, patch: TagPatch): Promise<TagRecord | null> {
        const sets: string[] = []
        const params: unknown[] = [context.tenantId, projectId, tagId]
        let idx = 4
        if (patch.name !== undefined) { sets.push(`name = $${idx++}`); params.push(patch.name) }
        if (patch.color !== undefined) { sets.push(`color = $${idx++}`); params.push(patch.color) }
        return tx(async (client) => {
          // Card T25 — pré-condições de concorrência e no-op explícito.
          if (patch.expectedName !== undefined || patch.expectedColor !== undefined) {
            const current = await client.query('SELECT name, color FROM tags WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
              [context.tenantId, projectId, tagId])
            if (!current.rows[0]) return null
            if (patch.expectedName !== undefined && current.rows[0].name !== patch.expectedName) throw new Error('PRECONDITION_FAILED')
            if (patch.expectedColor !== undefined && current.rows[0].color !== patch.expectedColor) throw new Error('PRECONDITION_FAILED')
          }
          if (!sets.length) {
            const current = await q1('SELECT * FROM tags WHERE tenant_id = $1 AND project_id = $2 AND id = $3', [context.tenantId, projectId, tagId])
            return current ? mapTag(current) : null
          }
          const result = await client.query(`UPDATE tags SET ${sets.join(', ')} WHERE tenant_id = $1 AND project_id = $2 AND id = $3 RETURNING *`, params)
          if (!result.rows[0]) return null
          await emitMetadataEventPg(client, context.tenantId, projectId, 'tags')
          return mapTag(result.rows[0] as PgRow)
        })
      },
      async deleteTag(context: PersistenceContext, projectId: string, tagId: string): Promise<boolean> {
        return tx(async (client) => {
          const result = await client.query('DELETE FROM tags WHERE tenant_id = $1 AND project_id = $2 AND id = $3 RETURNING id',
            [context.tenantId, projectId, tagId])
          if (result.rowCount && result.rowCount > 0) await emitMetadataEventPg(client, context.tenantId, projectId, 'tags')
          return (result.rowCount ?? 0) > 0
        })
      },
      async setItemTags(context: PersistenceContext, _projectId: string, itemId: string, tagIds: string[]): Promise<void> {
        await tx(async (client) => {
          await client.query('DELETE FROM item_tags WHERE tenant_id = $1 AND item_id = $2', [context.tenantId, itemId])
          for (const tagId of tagIds) {
            await client.query('INSERT INTO item_tags (tenant_id, item_id, tag_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
              [context.tenantId, itemId, tagId])
          }
        })
      },
      async addItemSprint(context: PersistenceContext, projectId: string, itemId: string, sprintId: string): Promise<void> {
        await tx(async (client) => {
          const beforeSprintIds = await readItemSprintIdsPg(client, context.tenantId, itemId)
          await client.query(
            'INSERT INTO item_sprints (tenant_id, item_id, sprint_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
            [context.tenantId, itemId, sprintId],
          )
          const item = await client.query('SELECT title FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
            [context.tenantId, projectId, itemId])
          if (!item.rows[0]) return
          await captureSprintScopeNotificationsPg(client, context, {
            projectId, itemId, title: (item.rows[0] as { title: string }).title,
            beforeSprintIds, afterSprintIds: await readItemSprintIdsPg(client, context.tenantId, itemId),
          })
        })
      },
      async setItemSprints(context: PersistenceContext, projectId: string, itemId: string, sprintIds: string[]): Promise<void> {
        await tx(async (client) => {
          const beforeSprintIds = await readItemSprintIdsPg(client, context.tenantId, itemId)
          await client.query('DELETE FROM item_sprints WHERE tenant_id = $1 AND item_id = $2', [context.tenantId, itemId])
          for (const sprintId of sprintIds) {
            await client.query('INSERT INTO item_sprints (tenant_id, item_id, sprint_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
              [context.tenantId, itemId, sprintId])
          }
          const item = await client.query('SELECT title FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
            [context.tenantId, projectId, itemId])
          if (!item.rows[0]) return
          await captureSprintScopeNotificationsPg(client, context, {
            projectId, itemId, title: (item.rows[0] as { title: string }).title,
            beforeSprintIds, afterSprintIds: await readItemSprintIdsPg(client, context.tenantId, itemId),
          })
        })
      },
      async listVersions(context: PersistenceContext, projectId: string): Promise<ProjectVersionRecord[]> {
        const rows = await q('SELECT * FROM project_versions WHERE tenant_id = $1 AND project_id = $2 ORDER BY position',
          [context.tenantId, projectId])
        return rows.map(mapVersion)
      },
      async getVersion(context: PersistenceContext, projectId: string, versionId: string): Promise<ProjectVersionRecord | null> {
        const row = await q1('SELECT * FROM project_versions WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
          [context.tenantId, projectId, versionId])
        return row ? mapVersion(row) : null
      },
      async createVersion(context: PersistenceContext, projectId: string, input: Record<string, unknown>): Promise<ProjectVersionRecord> {
        return tx(async (client) => {
          const result = await client.query(
            `INSERT INTO project_versions (id, tenant_id, project_id, name, release_date, description, status, position, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now()) RETURNING *`,
            [generateId(), context.tenantId, projectId, input.name, input.releaseDate ?? null, input.description ?? null,
             input.status ?? 'PLANNED', input.position ?? 0],
          )
          if (!result.rows[0]) throw new Error('Falha ao criar versão no adapter PostgreSQL.')
          await emitMetadataEventPg(client, context.tenantId, projectId, 'versions')
          return mapVersion(result.rows[0] as PgRow)
        })
      },
      async updateVersion(context: PersistenceContext, projectId: string, versionId: string, patch: Record<string, unknown>): Promise<ProjectVersionRecord | null> {
        const sets: string[] = []
        const params: unknown[] = [context.tenantId, projectId, versionId]
        let idx = 4
        const fields: Record<string, string> = { name: 'name', releaseDate: 'release_date', description: 'description', status: 'status', position: 'position' }
        for (const [key, col] of Object.entries(fields)) {
          if (key in patch) { sets.push(`${col} = $${idx++}`); params.push((patch as Record<string, unknown>)[key]) }
        }
        if (!sets.length) return null
        return tx(async (client) => {
          const result = await client.query(`UPDATE project_versions SET ${sets.join(', ')} WHERE tenant_id = $1 AND project_id = $2 AND id = $3 RETURNING *`, params)
          if (!result.rows[0]) return null
          await emitMetadataEventPg(client, context.tenantId, projectId, 'versions')
          return mapVersion(result.rows[0] as PgRow)
        })
      },
      async deleteVersion(context: PersistenceContext, projectId: string, versionId: string): Promise<boolean> {
        return tx(async (client) => {
          const result = await client.query('DELETE FROM project_versions WHERE tenant_id = $1 AND project_id = $2 AND id = $3 RETURNING id',
            [context.tenantId, projectId, versionId])
          if ((result.rowCount ?? 0) > 0) await emitMetadataEventPg(client, context.tenantId, projectId, 'versions')
          return (result.rowCount ?? 0) > 0
        })
      },
      async listVersionItems(context: PersistenceContext, projectId: string, versionId: string, options: { page: number; limit: number }) {
        const offset = (options.page - 1) * options.limit
        const [countRow, rows] = await Promise.all([
          q1('SELECT count(*)::int AS cnt FROM items WHERE tenant_id = $1 AND project_id = $2 AND version_id = $3',
            [context.tenantId, projectId, versionId]),
          q('SELECT * FROM items WHERE tenant_id = $1 AND project_id = $2 AND version_id = $3 ORDER BY position LIMIT $4 OFFSET $5',
            [context.tenantId, projectId, versionId, options.limit, offset]),
        ])
        return {
          data: rows.map(row => ({ ...mapItem(row), itemTags: [], itemSprints: [], assignee: null, assigneeApiKey: null, author: null, version: null })),
          total: (countRow?.cnt as number) ?? 0,
        }
      },
      async listCostCenters(context: PersistenceContext, projectId: string): Promise<CostCenterRecord[]> {
        const rows = await q('SELECT * FROM project_cost_centers WHERE tenant_id = $1 AND project_id = $2 ORDER BY sort_order',
          [context.tenantId, projectId])
        return rows.map(mapCostCenter)
      },
      async getCostCenter(context: PersistenceContext, projectId: string, costCenterId: string): Promise<CostCenterRecord | null> {
        const row = await q1('SELECT * FROM project_cost_centers WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
          [context.tenantId, projectId, costCenterId])
        return row ? mapCostCenter(row) : null
      },
      async createCostCenter(context: PersistenceContext, projectId: string, input: Record<string, unknown>): Promise<CostCenterRecord> {
        return tx(async (client) => {
          const result = await client.query(
            `INSERT INTO project_cost_centers (id, tenant_id, project_id, code, description, sort_order, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, now()) RETURNING *`,
            [generateId(), context.tenantId, projectId, input.code, input.description ?? null, input.sortOrder ?? 0],
          )
          if (!result.rows[0]) throw new Error('Falha ao criar centro de custo no adapter PostgreSQL.')
          await emitMetadataEventPg(client, context.tenantId, projectId, 'costCenters')
          return mapCostCenter(result.rows[0] as PgRow)
        })
      },
      async updateCostCenter(context: PersistenceContext, projectId: string, costCenterId: string, patch: CostCenterPatch): Promise<CostCenterRecord | null> {
        const sets: string[] = []
        const params: unknown[] = [context.tenantId, projectId, costCenterId]
        let idx = 4
        const fields: Record<string, string> = { code: 'code', description: 'description', sortOrder: 'sort_order' }
        for (const [key, col] of Object.entries(fields)) {
          if (key in patch) { sets.push(`${col} = $${idx++}`); params.push((patch as Record<string, unknown>)[key]) }
        }
        return tx(async (client) => {
          // Card T25 — pré-condição de concorrência e no-op explícito.
          if (patch.expectedCode !== undefined) {
            const current = await client.query('SELECT code FROM project_cost_centers WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
              [context.tenantId, projectId, costCenterId])
            if (!current.rows[0]) return null
            if (current.rows[0].code !== patch.expectedCode) throw new Error('PRECONDITION_FAILED')
          }
          if (!sets.length) {
            const current = await q1('SELECT * FROM project_cost_centers WHERE tenant_id = $1 AND project_id = $2 AND id = $3', [context.tenantId, projectId, costCenterId])
            return current ? mapCostCenter(current) : null
          }
          const result = await client.query(`UPDATE project_cost_centers SET ${sets.join(', ')} WHERE tenant_id = $1 AND project_id = $2 AND id = $3 RETURNING *`, params)
          if (!result.rows[0]) return null
          await emitMetadataEventPg(client, context.tenantId, projectId, 'costCenters')
          return mapCostCenter(result.rows[0] as PgRow)
        })
      },
      async deleteCostCenter(context: PersistenceContext, projectId: string, costCenterId: string): Promise<boolean> {
        return tx(async (client) => {
          const result = await client.query('DELETE FROM project_cost_centers WHERE tenant_id = $1 AND project_id = $2 AND id = $3 RETURNING id',
            [context.tenantId, projectId, costCenterId])
          if ((result.rowCount ?? 0) > 0) await emitMetadataEventPg(client, context.tenantId, projectId, 'costCenters')
          return (result.rowCount ?? 0) > 0
        })
      },
    },

    // -----------------------------------------------------------------------
    // ChecklistPort
    // -----------------------------------------------------------------------
    checklists: {
      async listChecklists(context: PersistenceContext, _projectId: string, itemId: string): Promise<ChecklistRecord[]> {
        const rows = await q('SELECT * FROM checklists WHERE tenant_id = $1 AND item_id = $2 ORDER BY position',
          [context.tenantId, itemId])
        const result: ChecklistRecord[] = []
        for (const row of rows) {
          const items = await q('SELECT * FROM checklist_items WHERE tenant_id = $1 AND checklist_id = $2 ORDER BY position',
            [context.tenantId, row.id])
          result.push(mapChecklist(row, items.map(mapChecklistItem)))
        }
        return result
      },
      async getChecklist(context: PersistenceContext, _projectId: string, itemId: string, checklistId: string): Promise<ChecklistRecord | null> {
        const row = await q1('SELECT * FROM checklists WHERE tenant_id = $1 AND item_id = $2 AND id = $3',
          [context.tenantId, itemId, checklistId])
        if (!row) return null
        const items = await q('SELECT * FROM checklist_items WHERE tenant_id = $1 AND checklist_id = $2 ORDER BY position',
          [context.tenantId, checklistId])
        return mapChecklist(row, items.map(mapChecklistItem))
      },
      async createChecklist(context: MutationContext, projectId: string, itemId: string, name: string): Promise<ChecklistRecord> {
        return tx(async (client) => {
          await assertJournalAvailablePg(client, context)
          const result = await client.query(
            'INSERT INTO checklists (id, tenant_id, item_id, name, position, created_at) VALUES ($1, $2, $3, $4, 0, now()) RETURNING *',
            [generateId(), context.tenantId, itemId, name],
          )
          if (!result.rows[0]) throw new Error('Falha ao criar checklist no adapter PostgreSQL.')
          const checklist = mapChecklist(result.rows[0] as PgRow, [])
          await emitChecklistUpdatedPg(client, context, projectId, itemId, checklist.id)
          await reserveJournalPg(client, context, JSON.stringify({ status: 201, body: checklist }))
          return checklist
        })
      },
      async updateChecklist(context: PersistenceContext, projectId: string, itemId: string, checklistId: string, patch: { name?: string; position?: number }): Promise<ChecklistRecord | null> {
        const sets: string[] = []
        const params: unknown[] = [context.tenantId, itemId, checklistId]
        let idx = 4
        if (patch.name !== undefined) { sets.push(`name = $${idx++}`); params.push(patch.name) }
        if (patch.position !== undefined) { sets.push(`position = $${idx++}`); params.push(patch.position) }
        if (!sets.length) return null
        return tx(async (client) => {
          const result = await client.query(`UPDATE checklists SET ${sets.join(', ')} WHERE tenant_id = $1 AND item_id = $2 AND id = $3 RETURNING *`, params)
          if (!result.rows[0]) return null
          const items = await client.query('SELECT * FROM checklist_items WHERE tenant_id = $1 AND checklist_id = $2 ORDER BY position',
            [context.tenantId, checklistId])
          await emitChecklistUpdatedPg(client, context, projectId, itemId, checklistId)
          return mapChecklist(result.rows[0] as PgRow, items.rows.map(r => mapChecklistItem(r as PgRow)))
        })
      },
      async deleteChecklist(context: PersistenceContext, projectId: string, itemId: string, checklistId: string): Promise<boolean> {
        return tx(async (client) => {
          const result = await client.query('DELETE FROM checklists WHERE tenant_id = $1 AND item_id = $2 AND id = $3 RETURNING id',
            [context.tenantId, itemId, checklistId])
          if ((result.rowCount ?? 0) === 0) return false
          await emitChecklistUpdatedPg(client, context, projectId, itemId, checklistId)
          return true
        })
      },
      async createChecklistItem(context: MutationContext, projectId: string, itemId: string, checklistId: string, input: Record<string, unknown>): Promise<ChecklistItemRecord> {
        return tx(async (client) => {
          await assertJournalAvailablePg(client, context)
          const result = await client.query(
            `INSERT INTO checklist_items (id, tenant_id, checklist_id, text, checked, position, due_date, assignee_id, description)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
            [generateId(), context.tenantId, checklistId, input.text, input.checked ?? false, input.position ?? 0,
             input.dueDate ?? null, input.assigneeId ?? null, input.description ?? null],
          )
          if (!result.rows[0]) throw new Error('Falha ao criar item de checklist no adapter PostgreSQL.')
          await emitChecklistUpdatedPg(client, context, projectId, itemId, checklistId)
          const created = mapChecklistItem(result.rows[0] as PgRow)
          await reserveJournalPg(client, context, JSON.stringify({ status: 201, body: created }))
          return created
        })
      },
      async updateChecklistItem(context: PersistenceContext, projectId: string, itemId: string, checklistId: string, checklistItemId: string, patch: ChecklistItemPatch): Promise<ChecklistItemRecord | null> {
        const sets: string[] = []
        const params: unknown[] = [context.tenantId, checklistId, checklistItemId]
        let idx = 4
        if (patch.text !== undefined) { sets.push(`text = $${idx++}`); params.push(patch.text) }
        if (patch.checked !== undefined) { sets.push(`checked = $${idx++}`); params.push(patch.checked) }
        if (patch.position !== undefined) { sets.push(`position = $${idx++}`); params.push(patch.position) }
        if (patch.dueDate !== undefined) { sets.push(`due_date = $${idx++}`); params.push(patch.dueDate) }
        if (patch.assigneeId !== undefined) { sets.push(`assignee_id = $${idx++}`); params.push(patch.assigneeId) }
        if (patch.description !== undefined) { sets.push(`description = $${idx++}`); params.push(patch.description) }
        if (!sets.length) return null
        return tx(async (client) => {
          const result = await client.query(`UPDATE checklist_items SET ${sets.join(', ')} WHERE tenant_id = $1 AND checklist_id = $2 AND id = $3 RETURNING *`, params)
          if (!result.rows[0]) return null
          await emitChecklistUpdatedPg(client, context, projectId, itemId, checklistId)
          return mapChecklistItem(result.rows[0] as PgRow)
        })
      },
      async deleteChecklistItem(context: PersistenceContext, projectId: string, itemId: string, checklistId: string, checklistItemId: string): Promise<boolean> {
        return tx(async (client) => {
          const result = await client.query('DELETE FROM checklist_items WHERE tenant_id = $1 AND checklist_id = $2 AND id = $3 RETURNING id',
            [context.tenantId, checklistId, checklistItemId])
          if ((result.rowCount ?? 0) === 0) return false
          await emitChecklistUpdatedPg(client, context, projectId, itemId, checklistId)
          return true
        })
      },
      async getChecklistProgress(context: PersistenceContext, itemId: string): Promise<ChecklistProgressRecord> {
        const row = await q1(
          `SELECT count(*)::int AS total, count(*) FILTER (WHERE checked)::int AS done
           FROM checklist_items ci JOIN checklists c ON c.id = ci.checklist_id
           WHERE ci.tenant_id = $1 AND c.item_id = $2`,
          [context.tenantId, itemId],
        )
        return { checked: (row?.done as number) ?? 0, total: (row?.total as number) ?? 0 }
      },
      // [TENANT] Progresso de checklist do projeto inteiro em uma consulta agregada.
      async listChecklistProgressByProject(context: PersistenceContext, projectId: string): Promise<Map<string, ChecklistProgressRecord>> {
        const rows = await q(
          `SELECT c.item_id, count(ci.id)::int AS total, count(ci.id) FILTER (WHERE ci.checked)::int AS done
           FROM checklists c
           LEFT JOIN checklist_items ci ON ci.checklist_id = c.id
           JOIN items i ON i.id = c.item_id AND i.tenant_id = c.tenant_id
           WHERE c.tenant_id = $1 AND i.project_id = $2
           GROUP BY c.item_id`,
          [context.tenantId, projectId],
        )
        return new Map(rows.map(row => [row.item_id as string, { checked: (row.done as number) ?? 0, total: (row.total as number) ?? 0 }]))
      },
    },

    // -----------------------------------------------------------------------
    // WorkLogPort
    // -----------------------------------------------------------------------
    workLogs: {
      async listItemLogs(context: PersistenceContext, _projectId: string, itemId: string, options: { type?: string; page: number; limit: number }) {
        // [B20] Condições qualificadas com `l.` porque a leitura junta `users`.
        const conditions = ['l.tenant_id = $1', 'l.item_id = $2']
        const params: unknown[] = [context.tenantId, itemId]
        let idx = 3
        if (options.type) { conditions.push(`l.type = $${idx++}`); params.push(options.type) }
        const offset = (options.page - 1) * options.limit
        const [countRow, rows] = await Promise.all([
          q1(`SELECT count(*)::int AS cnt, COALESCE(sum(l.duration_min), 0)::int AS total_dur FROM item_logs l WHERE ${conditions.join(' AND ')}`, params),
          q(`SELECT l.*, ${itemLogAuthorColumns} FROM item_logs l ${itemLogAuthorJoin}
             WHERE ${conditions.join(' AND ')} ORDER BY l.created_at DESC LIMIT $${idx++} OFFSET $${idx++}`,
            [...params, options.limit, offset]),
        ])
        return {
          data: rows.map(mapItemLogRow),
          total: (countRow?.cnt as number) ?? 0,
          totalDurationMin: (countRow?.total_dur as number) ?? 0,
        }
      },
      async getItemLog(context: PersistenceContext, _projectId: string, itemId: string, logId: string): Promise<ItemLogRecord | null> {
        const row = await q1(`SELECT l.*, ${itemLogAuthorColumns} FROM item_logs l ${itemLogAuthorJoin}
          WHERE l.tenant_id = $1 AND l.item_id = $2 AND l.id = $3`,
          [context.tenantId, itemId, logId])
        return row ? mapItemLogRow(row) : null
      },
      async createItemLog(context: MutationContext, projectId: string, itemId: string, input: Record<string, unknown>): Promise<ItemLogRecord> {
        return tx(async (client) => {
          // [T38] Reserva/replay idempotente na MESMA transação do log.
          await assertJournalAvailablePg(client, context)
          const id = generateId()
          const now = new Date().toISOString()
          const result = await client.query(
            `INSERT INTO item_logs (id, tenant_id, item_id, author_id, type, actor_type, actor_label, source, activity, duration_min, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING *`,
            [id, context.tenantId, itemId, context.actorUserId, input.type ?? 'auto',
             context.mutation.actorType, context.mutation.actorLabel, context.mutation.actorSource,
             input.activity, input.durationMin ?? null, now, now],
          )
          if (!result.rows[0]) throw new Error('Falha ao criar log no adapter PostgreSQL.')
          // [T57] Apontamento de trabalho marca o card dono + ancestrais.
          await touchItemMarkerPg(client, context.tenantId, projectId, itemId, now)
          const log = mapItemLog(result.rows[0] as PgRow)
          const activityText = typeof input.activity === 'string' ? input.activity : null
          await captureItemNotificationPg(client, context, {
            projectId, itemId,
            eventKey: input.type === 'manual' ? 'card.followed.comment' : 'card.followed.activity',
            title: null, payload: { section: 'log', logId: log.id, activity: activityText }, suffix: `log:${log.id}`,
          })
          await captureMentionNotificationsPg(client, context, { projectId, itemId, text: activityText, source: 'log' })
          await reserveJournalPg(client, context, JSON.stringify({ status: 201, body: { id: log.id, durationMin: log.durationMin } }))
          return log
        })
      },
      async updateItemLog(context: PersistenceContext, projectId: string, itemId: string, logId: string, patch: ItemLogPatch): Promise<ItemLogRecord | null> {
        const sets: string[] = []
        const params: unknown[] = [context.tenantId, itemId, logId]
        let idx = 4
        if (patch.activity !== undefined) { sets.push(`activity = $${idx++}`); params.push(patch.activity) }
        if (patch.durationMin !== undefined) { sets.push(`duration_min = $${idx++}`); params.push(patch.durationMin) }
        if (!sets.length) return null
        sets.push(`updated_at = $${idx++}`); params.push(new Date().toISOString())
        return tx(async (client) => {
          const row = (await client.query(`UPDATE item_logs SET ${sets.join(', ')} WHERE tenant_id = $1 AND item_id = $2 AND id = $3 RETURNING *`, params)).rows[0]
          if (!row) return null
          // [T57] Apontamento editado marca o card dono + ancestrais.
          await touchItemMarkerPg(client, context.tenantId, projectId, itemId)
          return mapItemLog(row as PgRow)
        })
      },
      async deleteItemLog(context: PersistenceContext, projectId: string, itemId: string, logId: string): Promise<boolean> {
        return tx(async (client) => {
          const rows = (await client.query('DELETE FROM item_logs WHERE tenant_id = $1 AND item_id = $2 AND id = $3 RETURNING id',
            [context.tenantId, itemId, logId])).rows
          if (!rows.length) return false
          // [T57] Apontamento removido marca o card dono + ancestrais.
          await touchItemMarkerPg(client, context.tenantId, projectId, itemId)
          return true
        })
      },
    },

    // -----------------------------------------------------------------------
    // FilePort
    // -----------------------------------------------------------------------
    files: {
      async listAttachments(context: PersistenceContext, projectId: string, itemId: string): Promise<AttachmentRecord[]> {
        // [TENANT] Ancoragem defensiva por projeto: o item precisa pertencer ao
        // projeto informado (mesma garantia do adapter SQLite).
        const rows = await q(
          `SELECT a.* FROM attachments a
           JOIN items i ON i.tenant_id = a.tenant_id AND i.id = a.item_id
           WHERE a.tenant_id = $1 AND i.project_id = $2 AND a.item_id = $3`,
          [context.tenantId, projectId, itemId],
        )
        return rows.map(mapAttachment)
      },
      async listAttachmentsByProject(context: PersistenceContext, projectId: string): Promise<AttachmentRecord[]> {
        // [TENANT] Anexos de todos os cards do projeto; escopo por tenant + projeto via join em items.
        const rows = await q(
          `SELECT a.* FROM attachments a
           JOIN items i ON i.tenant_id = a.tenant_id AND i.id = a.item_id
           WHERE a.tenant_id = $1 AND i.project_id = $2
           ORDER BY a.created_at, a.id`,
          [context.tenantId, projectId],
        )
        return rows.map(mapAttachment)
      },
      async getAttachment(context: PersistenceContext, projectId: string, itemId: string, attachmentId: string): Promise<AttachmentRecord | null> {
        const row = await q1(
          `SELECT a.* FROM attachments a
           JOIN items i ON i.tenant_id = a.tenant_id AND i.id = a.item_id
           WHERE a.tenant_id = $1 AND i.project_id = $2 AND a.item_id = $3 AND a.id = $4`,
          [context.tenantId, projectId, itemId, attachmentId],
        )
        return row ? mapAttachment(row) : null
      },
      async createAttachment(context: PersistenceContext, projectId: string, itemId: string, input: NewAttachmentRecord): Promise<AttachmentRecord> {
        return tx(async (client) => {
          const result = await client.query(
            `INSERT INTO attachments (id, tenant_id, item_id, filename, original_name, mime_type, size, storage_path, storage_provider, label, reference_date, description, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, now()) RETURNING *`,
            [generateId(), context.tenantId, itemId, input.fileName, input.originalName, input.mimeType, input.sizeBytes, input.storagePath, input.storageProvider ?? 'local', input.label ?? null, input.referenceDate ?? null, input.description ?? null],
          )
          if (!result.rows[0]) throw new Error('Falha ao criar anexo no adapter PostgreSQL.')
          await emitItemUpdatedPg(client, context, projectId, itemId)
          return mapAttachment(result.rows[0] as PgRow)
        })
      },
      async updateAttachment(context: PersistenceContext, projectId: string, itemId: string, attachmentId: string, patch: AttachmentPatch): Promise<AttachmentRecord | null> {
        const sets: string[] = []
        const values: unknown[] = []
        if ('label' in patch) { values.push(patch.label ?? null); sets.push(`label = $${values.length}`) }
        if ('referenceDate' in patch) { values.push(patch.referenceDate ?? null); sets.push(`reference_date = $${values.length}`) }
        if ('description' in patch) { values.push(patch.description ?? null); sets.push(`description = $${values.length}`) }
        if (sets.length === 0) {
          return tx(async (client) => {
            const existing = await client.query('SELECT * FROM attachments WHERE tenant_id = $1 AND item_id = $2 AND id = $3', [context.tenantId, itemId, attachmentId])
            if (!existing.rows[0]) return null
            await emitItemUpdatedPg(client, context, projectId, itemId)
            return mapAttachment(existing.rows[0] as PgRow)
          })
        }
        values.push(context.tenantId, itemId, attachmentId)
        return tx(async (client) => {
          const result = await client.query(
            `UPDATE attachments SET ${sets.join(', ')} WHERE tenant_id = $${values.length - 2} AND item_id = $${values.length - 1} AND id = $${values.length} RETURNING *`,
            values,
          )
          if (!result.rows[0]) return null
          await emitItemUpdatedPg(client, context, projectId, itemId)
          return mapAttachment(result.rows[0] as PgRow)
        })
      },
      async deleteAttachmentWithCleanup(context: PersistenceContext, projectId: string, itemId: string, attachmentId: string): Promise<AttachmentRecord | null> {
        return tx(async (client) => {
          const result = await client.query('DELETE FROM attachments WHERE tenant_id = $1 AND item_id = $2 AND id = $3 RETURNING *',
            [context.tenantId, itemId, attachmentId])
          if (!result.rows[0]) return null
          const attachment = mapAttachment(result.rows[0] as PgRow)
          await client.query(
            `INSERT INTO storage_cleanup_jobs (id, tenant_id, storage_path, resource_type, status, attempts, available_at, created_at, updated_at)
             VALUES ($1, $2, $3, 'ATTACHMENT', 'PENDING', 0, now(), now(), now())
             ON CONFLICT (tenant_id, storage_path) WHERE status = 'PENDING' DO NOTHING`,
            [generateId(), context.tenantId, attachment.storagePath],
          )
          await emitItemUpdatedPg(client, context, projectId, itemId)
          return attachment
        })
      },
    },

    itemLinks: {
      async list(context: PersistenceContext, projectId: string, itemId: string): Promise<ItemLinkRecord[]> {
        const rows = await q(
          `SELECT links.* FROM item_links links JOIN items ON items.id = links.item_id AND items.tenant_id = links.tenant_id
           WHERE links.tenant_id = $1 AND links.project_id = $2 AND links.item_id = $3 AND items.project_id = $2
           ORDER BY links.created_at, links.id`,
          [context.tenantId, projectId, itemId],
        )
        return rows.map(mapItemLink)
      },
      async listByProject(context: PersistenceContext, projectId: string): Promise<ItemLinkRecord[]> {
        // [TENANT] Links de todos os itens do projeto; escopo por tenant + projeto.
        const rows = await q(
          `SELECT links.* FROM item_links links JOIN items ON items.id = links.item_id AND items.tenant_id = links.tenant_id
           WHERE links.tenant_id = $1 AND links.project_id = $2 AND items.project_id = $2
           ORDER BY links.created_at, links.id`,
          [context.tenantId, projectId],
        )
        return rows.map(mapItemLink)
      },
      async create(context: MutationContext, projectId: string, itemId: string, input: NewItemLinkRecord): Promise<ItemLinkRecord> {
        return tx(async (client) => {
          // [T38] Reserva/replay idempotente na MESMA transação do link.
          await assertJournalAvailablePg(client, context)
          const result = await client.query(
            `INSERT INTO item_links (id, tenant_id, project_id, item_id, name, url, description, created_at, updated_at)
             SELECT $1, $2, $3, $4, $5, $6, $7, now(), now()
             WHERE EXISTS (SELECT 1 FROM items WHERE tenant_id = $2 AND project_id = $3 AND id = $4) RETURNING *`,
            [generateId(), context.tenantId, projectId, itemId, input.name, input.url, input.description ?? null],
          )
          if (!result.rows[0]) throw new Error('ITEM_NOT_FOUND')
          await emitItemUpdatedPg(client, context, projectId, itemId)
          const link = mapItemLink(result.rows[0] as PgRow)
          await reserveJournalPg(client, context, JSON.stringify({ status: 201, body: link }))
          return link
        })
      },
      async update(context: PersistenceContext, projectId: string, itemId: string, linkId: string, patch: ItemLinkPatch): Promise<ItemLinkRecord | null> {
        const sets: string[] = []
        const values: unknown[] = []
        if ('name' in patch) { values.push(patch.name); sets.push(`name = $${values.length}`) }
        if ('url' in patch) { values.push(patch.url); sets.push(`url = $${values.length}`) }
        if ('description' in patch) { values.push(patch.description ?? null); sets.push(`description = $${values.length}`) }
        if (!sets.length) return null
        values.push(new Date().toISOString()); sets.push(`updated_at = $${values.length}`)
        values.push(context.tenantId, projectId, itemId, linkId)
        return tx(async (client) => {
          const result = await client.query(
            `UPDATE item_links SET ${sets.join(', ')} WHERE tenant_id = $${values.length - 3} AND project_id = $${values.length - 2} AND item_id = $${values.length - 1} AND id = $${values.length} RETURNING *`,
            values,
          )
          if (!result.rows[0]) return null
          await emitItemUpdatedPg(client, context, projectId, itemId)
          return mapItemLink(result.rows[0] as PgRow)
        })
      },
      async delete(context: PersistenceContext, projectId: string, itemId: string, linkId: string): Promise<boolean> {
        return tx(async (client) => {
          const result = await client.query('DELETE FROM item_links WHERE tenant_id = $1 AND project_id = $2 AND item_id = $3 AND id = $4 RETURNING id', [context.tenantId, projectId, itemId, linkId])
          if ((result.rowCount ?? 0) === 0) return false
          await emitItemUpdatedPg(client, context, projectId, itemId)
          return true
        })
      },
    },

    itemDependencies: {
      async list(context: PersistenceContext, projectId: string, itemId: string): Promise<ItemDependencyWithTarget[]> {
        const rows = await q(
          `SELECT d.*, i.title AS target_title, i.type AS target_type, i.sequence_code AS target_sequence_code,
            i.project_id AS target_project_id, p.name AS target_project_name
           FROM item_dependencies d
           JOIN items i ON i.id = d.depends_on_item_id AND i.tenant_id = d.tenant_id
           LEFT JOIN projects p ON p.id = i.project_id AND p.tenant_id = d.tenant_id
           WHERE d.tenant_id = $1 AND d.project_id = $2 AND d.item_id = $3
           ORDER BY d.created_at, d.id`,
          [context.tenantId, projectId, itemId],
        )
        return rows.map(mapItemDependencyWithTarget)
      },
      async listByProject(context: PersistenceContext, projectId: string): Promise<ItemDependencyRecord[]> {
        const rows = await q(
          `SELECT * FROM item_dependencies WHERE tenant_id = $1 AND project_id = $2 ORDER BY created_at, id`,
          [context.tenantId, projectId],
        )
        return rows.map(mapItemDependency)
      },
      async get(context: PersistenceContext, projectId: string, itemId: string, dependencyId: string): Promise<ItemDependencyRecord | null> {
        const rows = await q(
          `SELECT * FROM item_dependencies WHERE tenant_id = $1 AND project_id = $2 AND item_id = $3 AND id = $4`,
          [context.tenantId, projectId, itemId, dependencyId],
        )
        return rows[0] ? mapItemDependency(rows[0]) : null
      },
      async create(context: MutationContext, projectId: string, itemId: string, input: NewItemDependencyRecord): Promise<ItemDependencyWithTarget> {
        return tx(async (client) => {
          // [T38] Reserva/replay idempotente na MESMA transação da dependência.
          await assertJournalAvailablePg(client, context)
          const result = await client.query(
            `INSERT INTO item_dependencies (id, tenant_id, project_id, item_id, depends_on_item_id, depends_on_project_id, dependency_type, lag_days, created_at, updated_at)
             SELECT $1, $2, $3, $4, $5, $6, $7, $8, now(), now()
             RETURNING *`,
            [generateId(), context.tenantId, projectId, itemId, input.dependsOnItemId, input.dependsOnProjectId ?? null, input.dependencyType ?? 'FS', input.lagDays ?? 0],
          )
          if (!result.rows[0]) throw new Error('ITEM_NOT_FOUND')
          const withTarget = await readItemDependencyWithTargetPg(client, context.tenantId, itemId, (result.rows[0] as PgRow).id as string)
          await emitItemUpdatedPg(client, context, projectId, itemId)
          await reserveJournalPg(client, context, JSON.stringify({ status: 201, body: withTarget }))
          return withTarget
        })
      },
      async update(context: PersistenceContext, projectId: string, itemId: string, dependencyId: string, patch: ItemDependencyPatch): Promise<ItemDependencyWithTarget | null> {
        const sets: string[] = []
        const values: unknown[] = []
        if ('dependsOnItemId' in patch) { values.push(patch.dependsOnItemId); sets.push(`depends_on_item_id = $${values.length}`) }
        if ('dependsOnProjectId' in patch) { values.push(patch.dependsOnProjectId); sets.push(`depends_on_project_id = $${values.length}`) }
        if ('dependencyType' in patch) { values.push(patch.dependencyType); sets.push(`dependency_type = $${values.length}`) }
        if ('lagDays' in patch) { values.push(patch.lagDays); sets.push(`lag_days = $${values.length}`) }
        if (!sets.length) return null
        values.push(new Date().toISOString()); sets.push(`updated_at = $${values.length}`)
        values.push(context.tenantId, projectId, itemId, dependencyId)
        return tx(async (client) => {
          const result = await client.query(
            `UPDATE item_dependencies SET ${sets.join(', ')} WHERE tenant_id = $${values.length - 3} AND project_id = $${values.length - 2} AND item_id = $${values.length - 1} AND id = $${values.length} RETURNING id`,
            values,
          )
          if (!result.rows[0]) return null
          await emitItemUpdatedPg(client, context, projectId, itemId)
          return readItemDependencyWithTargetPg(client, context.tenantId, itemId, dependencyId)
        })
      },
      async delete(context: PersistenceContext, projectId: string, itemId: string, dependencyId: string): Promise<boolean> {
        return tx(async (client) => {
          const result = await client.query('DELETE FROM item_dependencies WHERE tenant_id = $1 AND project_id = $2 AND item_id = $3 AND id = $4 RETURNING id', [context.tenantId, projectId, itemId, dependencyId])
          if ((result.rowCount ?? 0) === 0) return false
          await emitItemUpdatedPg(client, context, projectId, itemId)
          return true
        })
      },
    },

    // -----------------------------------------------------------------------
    // AvatarPort
    // -----------------------------------------------------------------------
    avatars: {
      async save(input: SaveAvatarRecord): Promise<void> {
        await q(
          `INSERT INTO user_avatars (tenant_id, user_id, mime_type, size_bytes, width, height, content_hash, data, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())
           ON CONFLICT (tenant_id, user_id) DO UPDATE SET mime_type = $3, size_bytes = $4, width = $5, height = $6, content_hash = $7, data = $8, updated_at = now()`,
          [input.tenantId, input.userId, input.mimeType, input.data.length, input.width, input.height, input.contentHash, input.data],
        )
      },
      async remove(tenantId: string, userId: string): Promise<void> {
        await q('DELETE FROM user_avatars WHERE tenant_id = $1 AND user_id = $2', [tenantId, userId])
      },
      async get(tenantId: string, userId: string): Promise<StoredAvatarRecord | null> {
        const row = await q1('SELECT * FROM user_avatars WHERE tenant_id = $1 AND user_id = $2', [tenantId, userId])
        if (!row) return null
        return {
          mimeType: row.mime_type as string, sizeBytes: row.size_bytes as number,
          width: row.width as number, height: row.height as number,
          contentHash: row.content_hash as string, data: row.data as Buffer,
          updatedAt: row.updated_at as string,
        }
      },
    },

    // -----------------------------------------------------------------------
    // StorageCleanupPort
    // -----------------------------------------------------------------------
    storageCleanup: {
      async enqueue(tenantId: string, entries: Array<{ storagePath: string; resourceType?: string }>): Promise<number> {
        let count = 0
        for (const entry of entries) {
          const rows = await q(
            `INSERT INTO storage_cleanup_jobs (id, tenant_id, storage_path, resource_type, status, attempts, available_at, created_at, updated_at)
             VALUES ($1, $2, $3, $4, 'PENDING', 0, now(), now(), now())
             ON CONFLICT (tenant_id, storage_path) WHERE status = 'PENDING' DO NOTHING RETURNING id`,
            [generateId(), tenantId, entry.storagePath, entry.resourceType ?? 'ATTACHMENT'],
          )
          if (rows.length > 0) count++
        }
        return count
      },
      async listDue(nowIso: string, limit: number): Promise<StorageCleanupJobRecord[]> {
        const rows = await q(
          'SELECT * FROM storage_cleanup_jobs WHERE status = \'PENDING\' AND available_at <= $1 ORDER BY available_at LIMIT $2',
          [nowIso, limit],
        )
        return rows.map(mapStorageCleanupJob)
      },
      async markDone(jobId: string, tenantId: string, completedAt: string): Promise<void> {
        await q('UPDATE storage_cleanup_jobs SET status = \'DONE\', completed_at = $1, updated_at = $1 WHERE id = $2 AND tenant_id = $3',
          [completedAt, jobId, tenantId])
      },
      async markRetry(jobId: string, tenantId: string, attempts: number, lastError: string, availableAt: string, updatedAt: string): Promise<void> {
        await q('UPDATE storage_cleanup_jobs SET attempts = $1, last_error = $2, available_at = $3, updated_at = $4 WHERE id = $5 AND tenant_id = $6',
          [attempts, lastError, availableAt, updatedAt, jobId, tenantId])
      },
      async markFailed(jobId: string, tenantId: string, attempts: number, lastError: string, updatedAt: string): Promise<void> {
        await q('UPDATE storage_cleanup_jobs SET status = \'FAILED\', attempts = $1, last_error = $2, updated_at = $3 WHERE id = $4 AND tenant_id = $5',
          [attempts, lastError, updatedAt, jobId, tenantId])
      },
    },

    // -----------------------------------------------------------------------
    // AnalyticsPort
    // -----------------------------------------------------------------------
    analytics: {
      async ensureProjectCoverage(context: PersistenceContext, projectId: string, coverageStartedAt: string, baselineEventId?: string | null): Promise<void> {
        await q(
          `INSERT INTO project_analytics_coverage (project_id, tenant_id, coverage_started_at, baseline_event_id, created_at)
           VALUES ($1, $2, $3, $4, now())
           ON CONFLICT (project_id) DO NOTHING`,
          [projectId, context.tenantId, coverageStartedAt, baselineEventId ?? null],
        )
      },
      async readProjectRollup(context: PersistenceContext, projectId: string, from: string, to: string) {
        const rows = await q(
          'SELECT metric_date, total, done, points, done_points, tokens_input, tokens_output, done_tokens_input, done_tokens_output FROM project_metrics_daily WHERE tenant_id = $1 AND project_id = $2 AND metric_date >= $3 AND metric_date <= $4 ORDER BY metric_date',
          [context.tenantId, projectId, from, to],
        )
        return rows.map(r => ({
          date: r.metric_date as string, total: r.total as number,
          done: r.done as number, points: r.points as number, donePoints: r.done_points as number,
          tokensInput: r.tokens_input as number, tokensOutput: r.tokens_output as number,
          doneTokensInput: r.done_tokens_input as number, doneTokensOutput: r.done_tokens_output as number,
        }))
      },
      async assertCutoverReady(): Promise<void> {
        const row = await q1(
          'SELECT count(*)::int AS cnt FROM projects p WHERE NOT EXISTS (SELECT 1 FROM project_analytics_coverage c WHERE c.project_id = p.id)',
        )
        if ((row?.cnt as number) > 0) throw new Error(`Analytics cutover incompleto: ${row?.cnt} projeto(s) sem cobertura`)
      },
      async backfillRollups(): Promise<void> {
        // Backfill simplificado: marcar para implementação completa em 4.7
      },
      async backfillDimensionProjections(projectId?: string): Promise<void> {
        const covered = await q(
          `SELECT tenant_id, project_id FROM project_analytics_coverage ${projectId ? 'WHERE project_id = $1' : ''} ORDER BY tenant_id, project_id`,
          projectId ? [projectId] : [],
        )
        if (projectId && covered.length === 0) throw new Error('DASHBOARD_DIMENSION_BACKFILL_PROJECT_NOT_COVERED')
        for (const project of covered) {
          const tenantId = project.tenant_id as string
          const projectId = project.project_id as string
          let meta = await q1('SELECT projection_version, status, last_sequence FROM project_analytics_dimension_meta WHERE tenant_id = $1 AND project_id = $2', [tenantId, projectId])
          if (meta?.status === 'READY' && Number(meta.projection_version) === DASHBOARD_DIMENSION_PROJECTION_VERSION) continue
          if (!meta) {
            await tx(async client => {
              await client.query(`INSERT INTO project_analytics_dimension_meta
                (project_id, tenant_id, projection_version, status, last_sequence, target_sequence, updated_at)
                VALUES ($1, $2, $3, 'BUILDING', -1, NULL, $4) ON CONFLICT (project_id) DO NOTHING`,
              [projectId, tenantId, DASHBOARD_DIMENSION_PROJECTION_VERSION, new Date().toISOString()])
            })
            meta = await q1('SELECT projection_version, status, last_sequence FROM project_analytics_dimension_meta WHERE tenant_id = $1 AND project_id = $2', [tenantId, projectId])
          }
          if (!meta) continue
          if (Number(meta.projection_version) !== DASHBOARD_DIMENSION_PROJECTION_VERSION) {
            await tx(async client => {
              await client.query('DELETE FROM project_analytics_dimension_state WHERE tenant_id = $1 AND project_id = $2', [tenantId, projectId])
              await client.query('DELETE FROM project_analytics_dimension_snapshots WHERE tenant_id = $1 AND project_id = $2', [tenantId, projectId])
              await client.query('DELETE FROM project_analytics_dimension_items WHERE tenant_id = $1 AND project_id = $2', [tenantId, projectId])
              await client.query(`UPDATE project_analytics_dimension_meta SET projection_version = $1, status = 'BUILDING', last_sequence = -1,
                target_sequence = NULL, updated_at = $2 WHERE tenant_id = $3 AND project_id = $4`, [DASHBOARD_DIMENSION_PROJECTION_VERSION, new Date().toISOString(), tenantId, projectId])
            })
            meta = { ...meta, projection_version: DASHBOARD_DIMENSION_PROJECTION_VERSION, status: 'BUILDING', last_sequence: -1 }
          } else {
            await q(`UPDATE project_analytics_dimension_meta SET status = 'BUILDING', updated_at = $1 WHERE tenant_id = $2 AND project_id = $3`, [new Date().toISOString(), tenantId, projectId])
          }

          let lastSequence = Number(meta.last_sequence ?? -1)
          while (true) {
            const batch = await q(
              `SELECT sequence, item_id, event_type, occurred_at, before_snapshot, after_snapshot
               FROM item_events WHERE tenant_id = $1 AND project_id = $2 AND sequence > $3
               ORDER BY sequence LIMIT 250`,
              [tenantId, projectId, lastSequence],
            )
            if (batch.length) {
              await tx(async client => {
                await client.query('SELECT status FROM project_analytics_dimension_meta WHERE tenant_id = $1 AND project_id = $2 FOR UPDATE', [tenantId, projectId])
                for (const event of batch) {
                  const sequence = Number(event.sequence)
                  const occurredAt = event.occurred_at as string
                  if (event.event_type === 'ANALYTICS_BASELINE' && event.after_snapshot) {
                    const baseline = JSON.parse(String(event.after_snapshot)) as Array<{ itemId: string } & PgItemSnapshot>
                    await applyDimensionProjectionBaselineBackfill(client, tenantId, projectId, occurredAt, sequence, baseline)
                  } else if (event.item_id) {
                    const before = event.before_snapshot ? JSON.parse(String(event.before_snapshot)) as PgItemSnapshot : null
                    const after = event.after_snapshot ? JSON.parse(String(event.after_snapshot)) as PgItemSnapshot : null
                    await applyDimensionProjectionBackfill(client, tenantId, projectId, String(event.item_id), occurredAt, sequence, before, after)
                  }
                  lastSequence = sequence
                }
                const max = await client.query('SELECT COALESCE(MAX(sequence), -1)::int AS value FROM item_events WHERE tenant_id = $1 AND project_id = $2', [tenantId, projectId])
                const targetSequence = Number((max.rows[0] as { value: number }).value)
                await client.query(`UPDATE project_analytics_dimension_meta SET last_sequence = $1, target_sequence = $2, updated_at = $3
                  WHERE tenant_id = $4 AND project_id = $5`, [lastSequence, targetSequence, new Date().toISOString(), tenantId, projectId])
              })
              continue
            }

            const complete = await tx(async client => {
              await client.query('SELECT status FROM project_analytics_dimension_meta WHERE tenant_id = $1 AND project_id = $2 FOR UPDATE', [tenantId, projectId])
              const max = await client.query('SELECT COALESCE(MAX(sequence), -1)::int AS value FROM item_events WHERE tenant_id = $1 AND project_id = $2', [tenantId, projectId])
              if (Number((max.rows[0] as { value: number }).value) > lastSequence) return false
              await client.query(`UPDATE project_analytics_dimension_meta SET status = 'READY', last_sequence = $1, target_sequence = NULL, updated_at = $2
                WHERE tenant_id = $3 AND project_id = $4`, [lastSequence, new Date().toISOString(), tenantId, projectId])
              return true
            })
            if (complete) break
          }
        }
      },
    },

    planningGapSnapshots: {
      async capture(context, request: PlanningGapQueryRequest): Promise<PlanningGapSnapshotRecord> {
        if (!context.actorUserId) throw new Error('PLANNING_GAP_ACTOR_REQUIRED')
        const capturedAt = new Date().toISOString()
        const resultId = generateId()
        return tx(async client => {
          // [TENANT] Uma única leitura MVCC reúne itens, folhas e todos os vínculos históricos.
          const result = await client.query(`SELECT i.id, i.updated_at AS revision, i.type, i.status,
            NOT EXISTS (SELECT 1 FROM items child WHERE child.tenant_id = i.tenant_id AND child.project_id = i.project_id AND child.parent_id = i.id) AS is_leaf,
            i.title, i.column_id, i.parent_id, i.module_id, i.sequence_code, i.position, i.due_date, i.points,
            COALESCE((SELECT string_agg(s.sprint_id, ',' ORDER BY s.sprint_id) FROM item_sprints s WHERE s.tenant_id = i.tenant_id AND s.item_id = i.id), '') AS sprint_ids,
            i.version_id, i.assignee_id, i.assignee_api_key_id
            FROM items i WHERE i.tenant_id = $1 AND i.project_id = $2`, [context.tenantId, request.projectId])
          const candidates = result.rows.map((raw: PgRow) => ({
            id: raw.id as string, revision: raw.revision as string, type: raw.type as PlanningGapCandidate['type'],
            status: raw.status as PlanningGapCandidate['status'], isLeaf: raw.is_leaf as boolean,
            title: raw.title as string, columnId: raw.column_id as string | null, parentId: raw.parent_id as string | null,
            moduleId: raw.module_id as string | null, sequenceCode: raw.sequence_code as string | null, position: Number(raw.position),
            dueDate: raw.due_date as string | null, points: raw.points as number | null,
            sprintIds: raw.sprint_ids ? String(raw.sprint_ids).split(',').sort() : [], versionId: raw.version_id as string | null,
            assigneeId: raw.assignee_id as string | null, assigneeApiKeyId: raw.assignee_api_key_id as string | null,
          }))
          const snapshot = buildPlanningGapSnapshot({ context, request, resultId, capturedAt, candidates })
          await client.query(`INSERT INTO planning_gap_snapshots (result_id, tenant_id, project_id, actor_user_id, captured_at, expires_at, snapshot_json)
            VALUES ($1, $2, $3, $4, $5, $6, $7)`, [resultId, context.tenantId, request.projectId, context.actorUserId, capturedAt, snapshot.expiresAt, JSON.stringify(snapshot)])
          return snapshot
        })
      },
      async get(context, projectId, resultId): Promise<PlanningGapSnapshotRecord | null> {
        if (!context.actorUserId) return null
        const row = await q1(`SELECT snapshot_json, expires_at FROM planning_gap_snapshots
          WHERE tenant_id = $1 AND project_id = $2 AND actor_user_id = $3 AND result_id = $4`, [context.tenantId, projectId, context.actorUserId, resultId])
        if (!row) return null
        if (Date.parse(row.expires_at as string) <= Date.now()) throw new Error('PLANNING_GAP_RESULT_EXPIRED')
        return JSON.parse(row.snapshot_json as string) as PlanningGapSnapshotRecord
      },
      async page(context, projectId, resultId, cursor, limit) {
        const snapshot = await this.get(context, projectId, resultId)
        return snapshot ? planningGapPage(snapshot, cursor, limit) : null
      },
      async pruneExpired(nowIso) {
        const result = await pool.query('DELETE FROM planning_gap_snapshots WHERE expires_at <= $1', [nowIso])
        return result.rowCount ?? 0
      },
    },

    // -----------------------------------------------------------------------
    // DashboardReadPort
    // -----------------------------------------------------------------------
    dashboard: {
      async projectExists(context: PersistenceContext, projectId: string): Promise<boolean> {
        const row = await q1('SELECT 1 FROM projects WHERE tenant_id = $1 AND id = $2', [context.tenantId, projectId])
        return !!row
      },
      // [TENANT] Query builder fixa tenant/projeto antes de aplicar filtros do usuário.
      async listLeafItems(context: PersistenceContext, projectId: string, filter?: DashboardPopulationFilter, page?: DashboardLeafItemPageOptions): Promise<ItemRecord[]> {
        const query = dashboardLeafWhere(context, projectId, filter)
        const conditions = [query.where]
        const params = [...query.params]
        if (page?.statuses?.length) {
          params.push(page.statuses)
          conditions.push(`i.status = ANY($${params.length}::text[])`)
        }
        if (page?.overdue) {
          params.push(page.overdue.asOf)
          const dateParam = `$${params.length}`
          conditions.push(page.overdue.match
            ? `i.due_date IS NOT NULL AND i.due_date < ${dateParam} AND i.status NOT IN ('DONE','CANCELLED')`
            : `(i.due_date IS NULL OR i.due_date >= ${dateParam} OR i.status IN ('DONE','CANCELLED'))`)
        }
        if (page?.afterId) {
          params.push(page.afterId)
          conditions.push(`i.id > $${params.length}`)
        }
        const limit = page ? ` LIMIT $${params.push(page.limit)}` : ''
        const rows = await q(`SELECT i.* FROM items i WHERE ${conditions.join(' AND ')} ORDER BY ${page ? 'i.id' : 'i.position, i.id'}${limit}`, params)
        return rows.map(mapItem)
      },
      async listAgingDetailPage(context: PersistenceContext, projectId: string, filter: DashboardPopulationFilter, target: 'WIP' | 'BLOCKED', limit: number, after?: { startedAt: string; id: string }): Promise<DashboardAgingDetailItem[]> {
        const query = dashboardLeafWhere(context, projectId, filter)
        const conditions = [query.where, target === 'BLOCKED' ? "i.status = 'BLOCKED'" : "i.status IN ('IN_PROGRESS','IN_HOMOLOGATION','BLOCKED')"]
        const params = [...query.params]
        const entryPredicate = target === 'BLOCKED'
          ? `(after_snapshot::jsonb ->> 'status') = 'BLOCKED' AND COALESCE(before_snapshot::jsonb ->> 'status', '') <> 'BLOCKED'`
          : `(after_snapshot::jsonb ->> 'status') IN ('IN_PROGRESS','IN_HOMOLOGATION','BLOCKED') AND COALESCE(before_snapshot::jsonb ->> 'status', '') NOT IN ('IN_PROGRESS','IN_HOMOLOGATION','BLOCKED')`
        const transitionAt = `(SELECT e.occurred_at FROM item_events e
          WHERE e.tenant_id = $1 AND e.project_id = $2 AND e.item_id = i.id
            AND e.event_type = 'STATUS_CHANGED' AND ${entryPredicate}
          ORDER BY e.occurred_at DESC, e.sequence DESC, e.id DESC LIMIT 1)`
        const startedAt = `COALESCE(${transitionAt},
          (SELECT coverage_started_at FROM project_analytics_coverage WHERE tenant_id = $1 AND project_id = $2),
          i.created_at)`
        if (after) {
          params.push(after.startedAt, after.id)
          const startedParam = `$${params.length - 1}`
          const idParam = `$${params.length}`
          conditions.push(`(${startedAt}) > ${startedParam} OR ((${startedAt}) = ${startedParam} AND i.id > ${idParam})`)
        }
        params.push(limit)
        const rows = await q(
          `SELECT i.*, ${transitionAt} AS transition_at, ${startedAt} AS started_at
           FROM items i WHERE ${conditions.map(condition => `(${condition})`).join(' AND ')}
           ORDER BY started_at ASC, i.id ASC LIMIT $${params.length}`,
          params,
        )
        return rows.map(row => ({
          ...mapItem(row), startedAt: row.started_at as string,
          minimumKnown: row.transition_at == null,
        } satisfies DashboardAgingDetailItem))
      },
      async getDimensionProjectionMeta(context: PersistenceContext, projectId: string): Promise<DashboardDimensionProjectionMeta | null> {
        const row = await q1('SELECT projection_version, status, last_sequence, target_sequence FROM project_analytics_dimension_meta WHERE tenant_id = $1 AND project_id = $2', [context.tenantId, projectId])
        return row ? {
          projectionVersion: row.projection_version as number,
          status: row.status as DashboardDimensionProjectionMeta['status'],
          lastSequence: row.last_sequence as number,
          targetSequence: row.target_sequence as number | null,
        } : null
      },
      async listDimensionSnapshots(context: PersistenceContext, projectId: string, filter: DashboardPopulationFilter, from: string, to: string): Promise<DashboardDimensionSnapshotRecord[]> {
        const params: unknown[] = [context.tenantId, projectId, to]
        const conditions = ['d.tenant_id = $1', 'd.project_id = $2', 'd.metric_date <= $3']
        const addArray = (column: string, values: string[]) => {
          if (!values.length) return
          params.push(values)
          conditions.push(`${column} = ANY($${params.length}::text[])`)
        }
        addArray('d.module_key', filter.moduleIds)
        addArray('d.version_key', filter.versionIds)
        addArray('d.type', filter.types)
        if (filter.sprintIds.length) {
          params.push(filter.sprintIds)
          conditions.push(`EXISTS (SELECT 1 FROM jsonb_array_elements_text(d.sprint_ids_json::jsonb) AS sprint_dim(value) WHERE sprint_dim.value = ANY($${params.length}::text[]))`)
        }
        const where = conditions.join(' AND ')
        params.push(from, from, to)
        const rows = await q(
          `WITH filtered AS (
             SELECT d.* FROM project_analytics_dimension_snapshots d WHERE ${where}
           ), ranked AS (
             SELECT filtered.*, ROW_NUMBER() OVER (
               PARTITION BY module_key, version_key, sprint_set_hash, sprint_ids_json, type
               ORDER BY metric_date DESC
             ) AS row_num
             FROM filtered WHERE metric_date < $${params.length - 2}
           )
           SELECT metric_date, module_key, version_key, sprint_set_hash, sprint_ids_json, type, total, done, points, done_points, tokens_input, tokens_output, done_tokens_input, done_tokens_output
           FROM ranked WHERE row_num = 1
           UNION ALL
           SELECT metric_date, module_key, version_key, sprint_set_hash, sprint_ids_json, type, total, done, points, done_points, tokens_input, tokens_output, done_tokens_input, done_tokens_output
           FROM filtered WHERE metric_date >= $${params.length - 1} AND metric_date <= $${params.length}
           ORDER BY metric_date, module_key, version_key, sprint_set_hash, type`,
          params,
        )
        return rows.map(row => ({
          metricDate: row.metric_date as string, moduleKey: row.module_key as string, versionKey: row.version_key as string,
          sprintSetHash: row.sprint_set_hash as string, sprintIdsJson: row.sprint_ids_json as string, type: row.type as string,
          total: row.total as number, done: row.done as number, points: row.points as number, donePoints: row.done_points as number,
          tokensInput: row.tokens_input as number, tokensOutput: row.tokens_output as number,
          doneTokensInput: row.done_tokens_input as number, doneTokensOutput: row.done_tokens_output as number,
        } satisfies DashboardDimensionSnapshotRecord))
      },
      // [DB-SWAP] Usa os mesmos agregados sem hidratar população completa na aplicação.
      async aggregateLeafItems(context: PersistenceContext, projectId: string, filter: DashboardPopulationFilter, today: string, population: DashboardLeafPopulation = 'WORK'): Promise<DashboardSnapshotAggregateRow[]> {
        const query = dashboardLeafWhere(context, projectId, filter, population)
        const params = [...query.params, today]
        const rows = await q(
          `SELECT i.status, i.assignee_id, i.column_id,
                  COUNT(*)::int AS count,
                  COUNT(i.points)::int AS estimated_count,
                  COALESCE(SUM(i.points), 0)::int AS points,
                   COALESCE(SUM(CASE WHEN i.status = 'DONE' THEN i.points ELSE 0 END), 0)::int AS done_points,
                  COUNT(*) FILTER (WHERE i.due_date IS NOT NULL AND i.due_date < $${params.length} AND i.status NOT IN ('DONE', 'CANCELLED'))::int AS overdue_count,
                  COALESCE(SUM(i.points) FILTER (WHERE i.due_date IS NOT NULL AND i.due_date < $${params.length} AND i.status NOT IN ('DONE', 'CANCELLED')), 0)::int AS overdue_points,
                  COUNT(*) FILTER (WHERE i.assignee_id IS NULL AND i.assignee_api_key_id IS NULL AND NULLIF(btrim(i.assignee_label), '') IS NULL)::int AS unassigned_count,
                  COUNT(i.points) FILTER (WHERE i.assignee_id IS NULL AND i.assignee_api_key_id IS NULL AND NULLIF(btrim(i.assignee_label), '') IS NULL)::int AS unassigned_estimated_count,
                  COALESCE(SUM(i.points) FILTER (WHERE i.assignee_id IS NULL AND i.assignee_api_key_id IS NULL AND NULLIF(btrim(i.assignee_label), '') IS NULL), 0)::int AS unassigned_points,
                  COUNT(*) FILTER (WHERE i.assignee_id IS NULL AND i.assignee_api_key_id IS NULL AND NULLIF(btrim(i.assignee_label), '') IS NOT NULL)::int AS label_only_count,
                  COUNT(i.points) FILTER (WHERE i.assignee_id IS NULL AND i.assignee_api_key_id IS NULL AND NULLIF(btrim(i.assignee_label), '') IS NOT NULL)::int AS label_only_estimated_count,
                  COALESCE(SUM(i.points) FILTER (WHERE i.assignee_id IS NULL AND i.assignee_api_key_id IS NULL AND NULLIF(btrim(i.assignee_label), '') IS NOT NULL), 0)::int AS label_only_points
           FROM items i WHERE ${query.where}
           GROUP BY i.status, i.assignee_id, i.column_id`,
          params,
        )
        return rows.map(row => ({
          status: row.status as string, assigneeId: row.assignee_id as string | null, columnId: row.column_id as string | null,
          count: row.count as number, estimatedCount: row.estimated_count as number,
          points: row.points as number, donePoints: row.done_points as number, overdueCount: row.overdue_count as number, overduePoints: row.overdue_points as number,
          unassignedCount: row.unassigned_count as number, unassignedEstimatedCount: row.unassigned_estimated_count as number, unassignedPoints: row.unassigned_points as number,
          labelOnlyCount: row.label_only_count as number, labelOnlyEstimatedCount: row.label_only_estimated_count as number, labelOnlyPoints: row.label_only_points as number,
        }))
      },
      // T80 — recortes de tokens por dimensão, sempre por agregação SQL da população filtrada.
      async groupLeafTokens(context: PersistenceContext, projectId: string, filter: DashboardPopulationFilter, groupBy: DashboardTokenGroupBy): Promise<DashboardTokenGroupRow[]> {
        const query = dashboardLeafWhere(context, projectId, filter)
        const sums = `COALESCE(SUM(i.tokens_input), 0)::int AS tokens_input,
                 COALESCE(SUM(i.tokens_output), 0)::int AS tokens_output,
                 COALESCE(SUM(CASE WHEN i.status = 'DONE' THEN i.tokens_input ELSE 0 END), 0)::int AS done_tokens_input,
                 COALESCE(SUM(CASE WHEN i.status = 'DONE' THEN i.tokens_output ELSE 0 END), 0)::int AS done_tokens_output,
                 COUNT(*)::int AS count`
        const toRows = (rows: Array<Record<string, unknown>>) => rows.map(row => ({
          key: (row.key as string | null) ?? null,
          tokensInput: row.tokens_input as number, tokensOutput: row.tokens_output as number,
          doneTokensInput: row.done_tokens_input as number, doneTokensOutput: row.done_tokens_output as number,
          count: row.count as number,
        } satisfies DashboardTokenGroupRow))
        if (groupBy === 'sprintId') {
          const rows = await q(
            `SELECT s.sprint_id AS key, ${sums}
             FROM items i INNER JOIN item_sprints s ON s.tenant_id = i.tenant_id AND s.item_id = i.id
             WHERE ${query.where}
             GROUP BY s.sprint_id`,
            query.params,
          )
          return toRows(rows)
        }
        if (groupBy === 'squadId') {
          const rows = await q(
            `SELECT m.squad_id AS key, ${sums}
             FROM items i LEFT JOIN memberships m ON m.tenant_id = i.tenant_id AND m.project_id = i.project_id AND m.user_id = i.assignee_id
             WHERE ${query.where}
             GROUP BY m.squad_id`,
            query.params,
          )
          return toRows(rows)
        }
        const column = groupBy === 'status' ? 'i.status'
          : groupBy === 'type' ? 'i.type'
            : groupBy === 'moduleId' ? 'i.module_id'
              : groupBy === 'versionId' ? 'i.version_id'
                : 'i.assignee_id'
        // Tokens são consumo: contam em qualquer status (inclusive N/A), como na série do rollup.
        const rows = await q(
          `SELECT ${column} AS key, ${sums} FROM items i WHERE ${query.where} GROUP BY ${column}`,
          query.params,
        )
        return toRows(rows)
      },
      async listSprintItemIds(context: PersistenceContext, projectId: string, sprintIds: string[]): Promise<string[]> {
        if (!sprintIds.length) return []
        const ph = sprintIds.map((_, i) => `$${i + 3}`).join(', ')
        const rows = await q(
          `SELECT s.item_id FROM item_sprints s
           INNER JOIN items i ON i.tenant_id = s.tenant_id AND i.id = s.item_id AND i.project_id = $2
           WHERE s.tenant_id = $1 AND s.sprint_id IN (${ph})`,
          [context.tenantId, projectId, ...sprintIds],
        )
        return rows.map(r => r.item_id as string)
      },
      async listSquadUserIds(context: PersistenceContext, projectId: string, squadIds: string[]): Promise<string[]> {
        if (!squadIds.length) return []
        const ph = squadIds.map((_, i) => `$${i + 3}`).join(', ')
        const rows = await q(`SELECT user_id FROM memberships WHERE tenant_id = $1 AND project_id = $2 AND squad_id IN (${ph})`,
          [context.tenantId, projectId, ...squadIds])
        return rows.map(r => r.user_id as string)
      },
      async listMembersWithSquads(context: PersistenceContext, projectId: string): Promise<DashboardMemberRow[]> {
        const rows = await q(
          `SELECT m.user_id, m.squad_id, sq.name AS squad_name, u.name
           FROM memberships m
           INNER JOIN users u ON u.tenant_id = m.tenant_id AND u.id = m.user_id
           LEFT JOIN squads sq ON sq.tenant_id = m.tenant_id AND sq.project_id = $2 AND sq.id = m.squad_id
           WHERE m.tenant_id = $1 AND m.project_id = $2`,
          [context.tenantId, projectId],
        )
        return rows.map(r => ({
          userId: r.user_id as string, name: r.name as string, userName: r.name as string,
          squadId: r.squad_id as string | null, squadName: r.squad_name as string | null,
        }))
      },
      async getCoverage(context: PersistenceContext, projectId: string) {
        const row = await q1('SELECT coverage_started_at FROM project_analytics_coverage WHERE project_id = $1 AND tenant_id = $2',
          [projectId, context.tenantId])
        return row ? { coverageStartedAt: row.coverage_started_at as string } : null
      },
      async listTransitionStarts(context: PersistenceContext, projectId: string, itemIds: string[], target: 'BLOCKED' | 'WIP'): Promise<DashboardTransitionRecord[]> {
        if (!itemIds.length) return []
        const enters = target === 'BLOCKED'
          ? `(after_snapshot::jsonb ->> 'status') = 'BLOCKED' AND COALESCE(before_snapshot::jsonb ->> 'status', '') <> 'BLOCKED'`
          : `(after_snapshot::jsonb ->> 'status') IN ('IN_PROGRESS', 'IN_HOMOLOGATION', 'BLOCKED') AND COALESCE(before_snapshot::jsonb ->> 'status', '') NOT IN ('IN_PROGRESS', 'IN_HOMOLOGATION', 'BLOCKED')`
        const rows = await q(
          `WITH ranked AS (
             SELECT id, item_id, before_snapshot, after_snapshot, occurred_at,
                    ROW_NUMBER() OVER (PARTITION BY item_id ORDER BY occurred_at DESC, sequence DESC, id DESC) AS row_num
             FROM item_events
             WHERE tenant_id = $1 AND project_id = $2 AND event_type = 'STATUS_CHANGED'
               AND item_id = ANY($3::text[]) AND ${enters}
           )
           SELECT id, item_id, before_snapshot, after_snapshot, occurred_at FROM ranked
           WHERE row_num = 1 ORDER BY occurred_at, id`,
          [context.tenantId, projectId, itemIds],
        )
        return rows.map(r => ({
          id: r.id as string, itemId: r.item_id as string,
          beforeSnapshot: r.before_snapshot as string | null,
          afterSnapshot: r.after_snapshot as string | null,
          occurredAt: r.occurred_at as string,
        }))
      },
      async listEvents(context: PersistenceContext, projectId: string, from: string, to: string): Promise<ItemEventRecord[]> {
        const rows = await q(
          'SELECT * FROM item_events WHERE tenant_id = $1 AND project_id = $2 AND occurred_at >= $3 AND occurred_at <= $4 ORDER BY occurred_at, sequence',
          [context.tenantId, projectId, from, to],
        )
        return rows.map(r => ({
          id: r.id as string, tenantId: r.tenant_id as string, projectId: r.project_id as string,
          itemId: r.item_id as string | null, eventType: r.event_type as ItemEventRecord['eventType'],
          occurredAt: r.occurred_at as string, sequence: r.sequence as number,
          actorId: r.actor_id as string, origin: r.origin as string,
          correlationId: r.correlation_id as string,
          beforeSnapshot: r.before_snapshot as string | null,
          afterSnapshot: r.after_snapshot as string | null,
        }))
      },
      async getBaselineEvent(context: PersistenceContext, projectId: string): Promise<ItemEventRecord | null> {
        const row = await q1(
          'SELECT * FROM item_events WHERE tenant_id = $1 AND project_id = $2 AND event_type = \'ANALYTICS_BASELINE\' ORDER BY occurred_at LIMIT 1',
          [context.tenantId, projectId],
        )
        if (!row) return null
        return {
          id: row.id as string, tenantId: row.tenant_id as string, projectId: row.project_id as string,
          itemId: row.item_id as string | null, eventType: row.event_type as ItemEventRecord['eventType'],
          occurredAt: row.occurred_at as string, sequence: row.sequence as number,
          actorId: row.actor_id as string, origin: row.origin as string,
          correlationId: row.correlation_id as string,
          beforeSnapshot: row.before_snapshot as string | null,
          afterSnapshot: row.after_snapshot as string | null,
        }
      },
      async listSprintCycles(context: PersistenceContext, projectId: string): Promise<SprintCycleRecord[]> {
        const rows = await q('SELECT * FROM sprint_cycles WHERE tenant_id = $1 AND project_id = $2 ORDER BY started_at',
          [context.tenantId, projectId])
        return rows.map(r => ({
          id: r.id as string, tenantId: r.tenant_id as string, projectId: r.project_id as string,
          sprintId: r.sprint_id as string, startedAt: r.started_at as string,
          endedAt: r.ended_at as string | null,
          endReason: r.end_reason as SprintCycleRecord['endReason'],
          source: r.source as SprintCycleRecord['source'],
        }))
      },
      async listSprintCyclesPage(context: PersistenceContext, projectId: string, limit: number, after?: { startedAt: string; id: string }) {
        const params: unknown[] = [context.tenantId, projectId]
        let afterClause = ''
        if (after) {
          params.push(after.startedAt, after.id)
          afterClause = `AND (started_at, id) > ($3, $4)`
        }
        const [count, rows] = await Promise.all([
          q1('SELECT count(*)::int AS total FROM sprint_cycles WHERE tenant_id = $1 AND project_id = $2', [context.tenantId, projectId]),
          q(`SELECT * FROM sprint_cycles WHERE tenant_id = $1 AND project_id = $2 ${afterClause} ORDER BY started_at, id LIMIT $${params.push(limit)}`, params),
        ])
        return {
          total: (count?.total as number) ?? 0,
          rows: rows.map(row => ({
            id: row.id as string, tenantId: row.tenant_id as string, projectId: row.project_id as string,
            sprintId: row.sprint_id as string, startedAt: row.started_at as string,
            endedAt: row.ended_at as string | null, endReason: row.end_reason as SprintCycleRecord['endReason'],
            source: row.source as SprintCycleRecord['source'],
          })),
        }
      },
      async getSprintCycle(context: PersistenceContext, projectId: string, cycleId: string): Promise<SprintCycleRecord | null> {
        const row = await q1('SELECT * FROM sprint_cycles WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
          [context.tenantId, projectId, cycleId])
        if (!row) return null
        return {
          id: row.id as string, tenantId: row.tenant_id as string, projectId: row.project_id as string,
          sprintId: row.sprint_id as string, startedAt: row.started_at as string,
          endedAt: row.ended_at as string | null,
          endReason: row.end_reason as SprintCycleRecord['endReason'],
          source: row.source as SprintCycleRecord['source'],
        }
      },
      async getSprintCycleCommitmentCounts(context: PersistenceContext, projectId: string, cycleId: string) {
        const row = await q1(
          `SELECT COUNT(*)::int AS commitment,
                  COUNT(*) FILTER (WHERE status = 'DONE')::int AS committed_done,
                  COUNT(*) FILTER (WHERE status NOT IN ('DONE', 'CANCELLED'))::int AS uncompleted_commitment
           FROM sprint_cycle_items WHERE tenant_id = $1 AND project_id = $2 AND cycle_id = $3`,
          [context.tenantId, projectId, cycleId],
        )
        return {
          commitment: (row?.commitment as number) ?? 0,
          committedDone: (row?.committed_done as number) ?? 0,
          uncompletedCommitment: (row?.uncompleted_commitment as number) ?? 0,
        }
      },
      async listSprintCycleItems(context: PersistenceContext, _projectId: string, cycleId: string): Promise<SprintCycleItemRecord[]> {
        const rows = await q('SELECT * FROM sprint_cycle_items WHERE tenant_id = $1 AND cycle_id = $2',
          [context.tenantId, cycleId])
        return rows.map(r => ({
          cycleId: r.cycle_id as string, tenantId: r.tenant_id as string, projectId: r.project_id as string,
          itemId: r.item_id as string, type: r.type as string,
          isLeaf: r.is_leaf as boolean, points: r.points as number | null,
          status: r.status as string, moduleId: r.module_id as string | null,
          versionId: r.version_id as string | null,
        }))
      },
      async getCurrentSprintCycleCounts(context: PersistenceContext, projectId: string, sprintId: string) {
        const row = await q1(
          `SELECT COUNT(*)::int AS current_scope,
                  COUNT(*) FILTER (WHERE i.status = 'DONE')::int AS current_done
           FROM items i
           INNER JOIN item_sprints s ON s.tenant_id = i.tenant_id AND s.item_id = i.id
           WHERE i.tenant_id = $1 AND i.project_id = $2 AND s.sprint_id = $3 AND i.status <> 'ARCHIVED'
             AND NOT EXISTS (
               SELECT 1 FROM items child
               WHERE child.tenant_id = i.tenant_id AND child.project_id = i.project_id AND child.parent_id = i.id
             )`,
          [context.tenantId, projectId, sprintId],
        )
        return { currentScope: (row?.current_scope as number) ?? 0, currentDone: (row?.current_done as number) ?? 0 }
      },
      async listHoursLogs(context: PersistenceContext, projectId: string, filter: DashboardHoursFilter, limit: number, after?: { createdAt: string; id: string }) {
        const conditions = ["l.tenant_id = $1", "l.type = 'manual'", 'l.duration_min IS NOT NULL', 'l.duration_min > 0', 'i.tenant_id = $1', 'i.project_id = $2']
        const params: unknown[] = [context.tenantId, projectId]
        let idx = 3
        if (filter.from) { conditions.push(`l.created_at >= $${idx++}`); params.push(filter.from) }
        if (filter.to) { conditions.push(`l.created_at <= $${idx++}`); params.push(`${filter.to}T23:59:59.999Z`) }
        if (filter.sprintId) {
          conditions.push(`EXISTS (SELECT 1 FROM item_sprints s WHERE s.tenant_id = $1 AND s.item_id = i.id AND s.sprint_id = $${idx++})`)
          params.push(filter.sprintId)
        }
        if (filter.authorId) { conditions.push(`l.author_id = $${idx++}`); params.push(filter.authorId) }
        if (filter.squadId) {
          conditions.push(`EXISTS (SELECT 1 FROM memberships m WHERE m.tenant_id = $1 AND m.project_id = $2 AND m.user_id = l.author_id AND m.squad_id = $${idx++})`)
          params.push(filter.squadId)
        }
        if (filter.moduleIds.length) { conditions.push(`i.module_id = ANY($${idx++}::text[])`); params.push(filter.moduleIds) }
        if (filter.versionIds.length) { conditions.push(`i.version_id = ANY($${idx++}::text[])`); params.push(filter.versionIds) }
        if (filter.types.length) { conditions.push(`i.type = ANY($${idx++}::text[])`); params.push(filter.types) }
        const rowConditions = [...conditions]
        const rowParams = [...params]
        if (after) {
          rowConditions.push(`(l.created_at, l.id) > ($${idx}, $${idx + 1})`)
          rowParams.push(after.createdAt, after.id)
          idx += 2
        }
        const limitParam = `$${idx}`
        const [totalRow, countRow, rows, byAuthor] = await Promise.all([
          q1(`SELECT COALESCE(sum(l.duration_min), 0)::int AS total FROM item_logs l JOIN items i ON i.id = l.item_id WHERE ${conditions.join(' AND ')}`, params),
          q1(`SELECT count(*)::int AS total FROM item_logs l JOIN items i ON i.id = l.item_id WHERE ${conditions.join(' AND ')}`, params),
          q(`SELECT l.*, u.name AS author_name, sq.name AS squad_name, i.module_id, i.version_id
             FROM item_logs l JOIN items i ON i.tenant_id = l.tenant_id AND i.id = l.item_id
             LEFT JOIN users u ON u.tenant_id = l.tenant_id AND u.id = l.author_id
             LEFT JOIN memberships m ON m.tenant_id = l.tenant_id AND m.project_id = i.project_id AND m.user_id = l.author_id
             LEFT JOIN squads sq ON sq.tenant_id = m.tenant_id AND sq.project_id = m.project_id AND sq.id = m.squad_id
             WHERE ${rowConditions.join(' AND ')} ORDER BY l.created_at ASC, l.id ASC LIMIT ${limitParam}`,
             [...rowParams, limit]),
          q(`SELECT l.author_id, u.name AS author_name, sq.name AS squad_name, COALESCE(sum(l.duration_min), 0)::int AS total_minutes
             FROM item_logs l JOIN items i ON i.tenant_id = l.tenant_id AND i.id = l.item_id
             LEFT JOIN users u ON u.tenant_id = l.tenant_id AND u.id = l.author_id
             LEFT JOIN memberships m ON m.tenant_id = l.tenant_id AND m.project_id = i.project_id AND m.user_id = l.author_id
             LEFT JOIN squads sq ON sq.tenant_id = m.tenant_id AND sq.project_id = m.project_id AND sq.id = m.squad_id
             WHERE ${conditions.join(' AND ')} GROUP BY l.author_id, u.name, sq.name ORDER BY l.author_id, sq.name`, params),
        ])
        return {
          totalMinutes: (totalRow?.total as number) ?? 0,
          totalRows: (countRow?.total as number) ?? 0,
          byAuthor: byAuthor.map(row => ({
            authorId: row.author_id as string | null, authorName: row.author_name as string | null,
            squadName: row.squad_name as string | null, totalMinutes: row.total_minutes as number,
          } satisfies DashboardHoursAuthorRow)),
          rows: rows.map(r => ({
            id: r.id as string,
            itemId: r.item_id as string, activity: r.activity as string,
            durationMin: r.duration_min as number, createdAt: r.created_at as string,
            authorId: r.author_id as string | null,
            authorName: r.author_name as string | null,
            squadName: r.squad_name as string | null,
            versionId: r.version_id as string | null,
            moduleId: r.module_id as string | null,
          })),
        }
      },
    },

    // -----------------------------------------------------------------------
    // AgentPort
    // -----------------------------------------------------------------------
    agent: {
      async getSettings(context) {
        const row = await q1('SELECT * FROM assistant_settings WHERE tenant_id = $1', [context.tenantId])
        return row ? mapAssistantSettings(row) : null
      },
      // [TENANT] Toda leitura e mutação de modelos inclui tenant_id e, quando houver ID, o ID dentro desse mesmo tenant.
      async listModelConfigs(context) {
        const rows = await q(`SELECT m.*, c.key_prefix FROM assistant_model_configs AS m
          JOIN assistant_credentials AS c ON c.id = m.credential_id AND c.tenant_id = m.tenant_id
          WHERE m.tenant_id = $1 ORDER BY m.position, m.created_at, m.id`, [context.tenantId])
        return rows.map(mapAssistantModelConfig)
      },
      // [TENANT] Insere o modelo usando exclusivamente o tenant do contexto.
      async createModelConfig(context, input: NewAssistantModelConfig) {
        await tx(async (client) => {
          await client.query(`INSERT INTO assistant_settings (tenant_id, enabled, validation_status, updated_at)
            VALUES ($1, false, 'UNVALIDATED', $2) ON CONFLICT (tenant_id) DO NOTHING`, [context.tenantId, input.updatedAt])
          await client.query(`SELECT tenant_id FROM assistant_settings WHERE tenant_id = $1 FOR UPDATE`, [context.tenantId])
          const lastPosition = await client.query(`SELECT COALESCE(MAX(position), -1)::int AS position FROM assistant_model_configs WHERE tenant_id = $1`, [context.tenantId])
          const position = Number((lastPosition.rows[0] as PgRow | undefined)?.position ?? -1) + 1
          await client.query(`INSERT INTO assistant_model_configs (
            id, tenant_id, provider, model, credential_id, position, enabled, validation_status, validated_at, created_at, updated_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`, [
            input.id, context.tenantId, input.provider, input.model, input.credentialId, position,
            input.enabled, input.validationStatus, input.validatedAt, input.createdAt, input.updatedAt,
          ])
          await syncAssistantPrimary(client, context.tenantId, input.updatedAt)
        })
        return true
      },
      // [TENANT] Localiza e atualiza somente o modelo pertencente ao tenant do contexto.
      async updateModelConfig(context, modelConfigId, patch: AssistantModelConfigPatch) {
        return tx(async (client) => {
          const currentResult = await client.query(`SELECT credential_id FROM assistant_model_configs WHERE tenant_id = $1 AND id = $2`, [context.tenantId, modelConfigId])
          const current = currentResult.rows[0] as PgRow | undefined
          if (!current) return false
          const fields: Record<string, string> = {
            provider: 'provider', model: 'model', credentialId: 'credential_id', position: 'position',
            enabled: 'enabled', validationStatus: 'validation_status', validatedAt: 'validated_at',
          }
          const sets: string[] = []
          const params: unknown[] = [context.tenantId, modelConfigId]
          let index = 3
          for (const [key, column] of Object.entries(fields)) {
            if (!(key in patch)) continue
            sets.push(`${column} = $${index++}`)
            params.push((patch as unknown as Record<string, unknown>)[key])
          }
          sets.push(`updated_at = $${index++}`)
          params.push(patch.updatedAt)
          await client.query(`UPDATE assistant_model_configs SET ${sets.join(', ')} WHERE tenant_id = $1 AND id = $2`, params)
          const previousCredentialId = current.credential_id as string
          if (patch.credentialId && patch.credentialId !== previousCredentialId) {
            const usage = await client.query(`SELECT count(*)::int AS count FROM assistant_model_configs WHERE tenant_id = $1 AND credential_id = $2`, [context.tenantId, previousCredentialId])
            if (Number((usage.rows[0] as PgRow | undefined)?.count ?? 0) === 0) {
              await client.query(`UPDATE assistant_credentials SET revoked_at = $1 WHERE tenant_id = $2 AND id = $3 AND revoked_at IS NULL`, [patch.updatedAt, context.tenantId, previousCredentialId])
            }
          }
          await syncAssistantPrimary(client, context.tenantId, patch.updatedAt)
          return true
        })
      },
      // [TENANT] Valida e reordena a lista completa dentro do tenant em uma transação.
      async reorderModelConfigs(context, orderedIds, updatedAt) {
        return tx(async (client) => {
          const result = await client.query(`SELECT id FROM assistant_model_configs WHERE tenant_id = $1 ORDER BY position, created_at, id`, [context.tenantId])
          const existing = (result.rows as PgRow[]).map(row => row.id as string)
          if (existing.length !== orderedIds.length || new Set(orderedIds).size !== orderedIds.length || orderedIds.some(id => !existing.includes(id))) return false
          for (let position = 0; position < orderedIds.length; position++) {
            await client.query(`UPDATE assistant_model_configs SET position = $1, updated_at = $2 WHERE tenant_id = $3 AND id = $4`, [position, updatedAt, context.tenantId, orderedIds[position]])
          }
          await syncAssistantPrimary(client, context.tenantId, updatedAt)
          return true
        })
      },
      // [TENANT] Remove modelo e revoga sua credencial somente no tenant do contexto.
      async deleteModelConfig(context, modelConfigId, updatedAt) {
        return tx(async (client) => {
          const result = await client.query(`SELECT credential_id FROM assistant_model_configs WHERE tenant_id = $1 AND id = $2`, [context.tenantId, modelConfigId])
          const current = result.rows[0] as PgRow | undefined
          if (!current) return false
          const credentialId = current.credential_id as string
          await client.query(`DELETE FROM assistant_model_configs WHERE tenant_id = $1 AND id = $2`, [context.tenantId, modelConfigId])
          const usage = await client.query(`SELECT count(*)::int AS count FROM assistant_model_configs WHERE tenant_id = $1 AND credential_id = $2`, [context.tenantId, credentialId])
          if (Number((usage.rows[0] as PgRow | undefined)?.count ?? 0) === 0) {
            await client.query(`UPDATE assistant_credentials SET revoked_at = $1 WHERE tenant_id = $2 AND id = $3 AND revoked_at IS NULL`, [updatedAt, context.tenantId, credentialId])
          }
          await syncAssistantPrimary(client, context.tenantId, updatedAt)
          return true
        })
      },
      // [TENANT] Limpa a lista e credenciais referenciadas somente no tenant do contexto.
      async clearModelConfigs(context, updatedAt) {
        await tx(async (client) => {
          await client.query(`UPDATE assistant_credentials SET revoked_at = $1 WHERE tenant_id = $2 AND id IN
            (SELECT credential_id FROM assistant_model_configs WHERE tenant_id = $2
             UNION SELECT credential_id FROM assistant_settings WHERE tenant_id = $2 AND credential_id IS NOT NULL) AND revoked_at IS NULL`, [updatedAt, context.tenantId])
          await client.query(`DELETE FROM assistant_model_configs WHERE tenant_id = $1`, [context.tenantId])
          await syncAssistantPrimary(client, context.tenantId, updatedAt)
          await client.query(`UPDATE assistant_settings SET enabled = false, updated_at = $1 WHERE tenant_id = $2`, [updatedAt, context.tenantId])
        })
      },
      async saveAvailability(context, enabled, updatedAt) {
        await q(
          `INSERT INTO assistant_settings (tenant_id, enabled, validation_status, updated_at)
           VALUES ($1, $2, 'UNVALIDATED', $3)
           ON CONFLICT (tenant_id) DO UPDATE SET enabled = $2, updated_at = $3`,
          [context.tenantId, enabled, updatedAt],
        )
      },
      async saveGovernance(context, patch, updatedAt) {
        const entries = Object.entries(patch).map(([key, value]) => {
          const column = governanceSqlColumns[key as keyof typeof governanceSqlColumns]
          if (!column) throw new Error(`Unsupported governance field: ${key}`)
          return { column, value }
        })
        const columns = entries.map(entry => entry.column)
        const sets = columns.map((column, i) => `${column} = $${i + 3}`).join(', ')
        await q(
          `INSERT INTO assistant_settings (tenant_id, enabled, validation_status, updated_at, ${columns.join(', ')})
           VALUES ($1, false, 'UNVALIDATED', $2, ${entries.map((_, i) => `$${i + 3}`).join(', ')})
           ON CONFLICT (tenant_id) DO UPDATE SET ${sets}, updated_at = $2`,
          [context.tenantId, updatedAt, ...entries.map(entry => entry.value)],
        )
      },
      async saveProvider(context, input, previousCredentialId) {
        await q(
          `INSERT INTO assistant_settings (tenant_id, provider, model, credential_mode, credential_id, validation_status, validated_at, updated_at)
           VALUES ($1, $2, $3, 'API_KEY', $4, 'VALID', $5, $6)
           ON CONFLICT (tenant_id) DO UPDATE SET provider = $2, model = $3, credential_id = $4, validation_status = 'VALID', validated_at = $5, updated_at = $6`,
          [context.tenantId, input.provider, input.model, input.credentialId, input.validatedAt, input.updatedAt],
        )
        if (previousCredentialId) {
          await q('UPDATE assistant_credentials SET revoked_at = $1 WHERE id = $2 AND tenant_id = $3 AND revoked_at IS NULL',
            [input.updatedAt, previousCredentialId, context.tenantId])
        }
      },
      async activateProvider(context, updatedAt) {
        await q('UPDATE assistant_settings SET enabled = true, updated_at = $1 WHERE tenant_id = $2', [updatedAt, context.tenantId])
      },
      async revokeProvider(context, updatedAt) {
        await tx(async (client) => {
          const row = await client.query('SELECT credential_id FROM assistant_settings WHERE tenant_id = $1', [context.tenantId])
          const credentialId = (row.rows[0] as PgRow | undefined)?.credential_id as string | null
          if (credentialId) {
            await client.query('UPDATE assistant_credentials SET revoked_at = $1 WHERE id = $2 AND tenant_id = $3',
              [updatedAt, credentialId, context.tenantId])
          }
          await client.query('UPDATE assistant_settings SET enabled = false, credential_id = NULL, validation_status = \'UNVALIDATED\', validated_at = NULL, updated_at = $1 WHERE tenant_id = $2',
            [updatedAt, context.tenantId])
        })
      },
      async getActiveCredential(context, credentialId) {
        const row = await q1('SELECT * FROM assistant_credentials WHERE id = $1 AND tenant_id = $2 AND revoked_at IS NULL',
          [credentialId, context.tenantId])
        return row ? mapAssistantCredential(row) : null
      },
      async createCredential(context, input) {
        await q(
          `INSERT INTO assistant_credentials (id, tenant_id, provider, credential_mode, ciphertext, ciphertext_version, key_prefix, scopes_json, revoked_at, created_by, created_at)
           VALUES ($1, $2, $3, 'API_KEY', $4, $5, $6, '[]', NULL, $7, $8)`,
          [input.id, context.tenantId, input.provider, input.ciphertext, input.ciphertextVersion, input.keyPrefix, input.createdBy, input.createdAt],
        )
      },
      async revokeCredential(context, credentialId, revokedAt) {
        await q('UPDATE assistant_credentials SET revoked_at = $1 WHERE id = $2 AND tenant_id = $3',
          [revokedAt, credentialId, context.tenantId])
      },

      async listConversations(context, userId) {
        const rows = await q('SELECT * FROM assistant_conversations WHERE tenant_id = $1 AND user_id = $2 AND deleted_at IS NULL ORDER BY updated_at DESC',
          [context.tenantId, userId])
        return rows.map(mapAssistantConversation)
      },
      async createConversation(context, input) {
        const row = await q1(
          'INSERT INTO assistant_conversations (id, tenant_id, user_id, project_id, title, created_at, updated_at, deleted_at) VALUES ($1, $2, $3, $4, $5, $6, $7, NULL) RETURNING *',
          [input.id, context.tenantId, input.userId, input.projectId, input.title, input.now, input.now],
        )
        if (!row) throw new Error('Falha ao criar conversa no adapter PostgreSQL.')
        return mapAssistantConversation(row)
      },
      async getOwnedConversation(context, userId, conversationId) {
        const row = await q1('SELECT * FROM assistant_conversations WHERE id = $1 AND tenant_id = $2 AND user_id = $3 AND deleted_at IS NULL',
          [conversationId, context.tenantId, userId])
        return row ? mapAssistantConversation(row) : null
      },
      async softDeleteConversation(context, userId, conversationId, now) {
        await q('UPDATE assistant_conversations SET deleted_at = $1, updated_at = $2 WHERE id = $3 AND tenant_id = $4 AND user_id = $5',
          [now, now, conversationId, context.tenantId, userId])
      },
      async listMessages(context, conversationId) {
        const rows = await q('SELECT * FROM assistant_messages WHERE tenant_id = $1 AND conversation_id = $2 ORDER BY created_at',
          [context.tenantId, conversationId])
        return rows.map(mapAssistantMessage)
      },
      async listRecentMessages(context, conversationId, limit) {
        const rows = await q('SELECT * FROM assistant_messages WHERE tenant_id = $1 AND conversation_id = $2 ORDER BY created_at DESC LIMIT $3',
          [context.tenantId, conversationId, limit])
        return rows.map(mapAssistantMessage)
      },
      async createMessage(context, input) {
        await q(
          'INSERT INTO assistant_messages (id, tenant_id, conversation_id, user_id, role, content, metadata_json, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
          [generateId(), context.tenantId, input.conversationId, input.userId, input.role, input.content, input.metadataJson, input.createdAt],
        )
      },
      async findMessageByRunId(context, runId) {
        const row = await q1(
          'SELECT * FROM assistant_messages WHERE tenant_id = $1 AND metadata_json LIKE $2 LIMIT 1',
          [context.tenantId, `%"runId":"${runId}"%`],
        )
        return row ? mapAssistantMessage(row as PgRow) : null
      },
      async hasRunEvent(tenantId, runId, eventType) {
        const row = await q1(
          'SELECT 1 AS present FROM assistant_events WHERE tenant_id = $1 AND run_id = $2 AND event_type = $3 LIMIT 1',
          [tenantId, runId, eventType],
        )
        return Boolean(row)
      },
      async touchConversation(context, userId, conversationId, now) {
        await q('UPDATE assistant_conversations SET updated_at = $1 WHERE id = $2 AND tenant_id = $3 AND user_id = $4',
          [now, conversationId, context.tenantId, userId])
      },

      async listRuns(context, conversationId) {
        const rows = await q('SELECT * FROM assistant_runs WHERE tenant_id = $1 AND conversation_id = $2 ORDER BY created_at DESC',
          [context.tenantId, conversationId])
        return rows.map(mapAssistantRun)
      },
      async getRun(context, runId) {
        const row = await q1('SELECT * FROM assistant_runs WHERE tenant_id = $1 AND id = $2', [context.tenantId, runId])
        return row ? mapAssistantRun(row) : null
      },
      async getOwnedRun(context, userId, runId) {
        const row = await q1('SELECT * FROM assistant_runs WHERE id = $1 AND tenant_id = $2 AND user_id = $3',
          [runId, context.tenantId, userId])
        return row ? mapAssistantRun(row) : null
      },
      async findRunByIdempotencyKey(context, userId, idempotencyKey) {
        const row = await q1('SELECT * FROM assistant_runs WHERE tenant_id = $1 AND user_id = $2 AND idempotency_key = $3',
          [context.tenantId, userId, idempotencyKey])
        return row ? mapAssistantRun(row) : null
      },
      async findResumableRun(context, userId, conversationId) {
        const row = await q1(
          `SELECT * FROM assistant_runs WHERE tenant_id = $1 AND conversation_id = $2 AND user_id = $3 AND status IN ('WAITING_USER', 'WAITING_APPROVAL') ORDER BY created_at DESC LIMIT 1`,
          [context.tenantId, conversationId, userId],
        )
        return row ? mapAssistantRun(row) : null
      },
      async insertRun(context, input) {
        await q(
          'INSERT INTO assistant_runs (id, tenant_id, conversation_id, user_id, model, idempotency_key, status, created_at, expires_at, claimed_by, claim_expires_at, attempts, next_attempt_at, cancel_requested, execution_context_json) VALUES ($1, $2, $3, $4, $5, $6, \'QUEUED\', $7, $8, $9, $10, $11, $12, $13, $14)',
          [input.id, context.tenantId, input.conversationId, input.userId, input.model, input.idempotencyKey, input.createdAt, input.expiresAt,
            input.claimedBy ?? null, input.claimExpiresAt ?? null, input.attempts ?? 0, input.nextAttemptAt ?? null, input.cancelRequested ? 1 : 0, input.executionContextJson ?? null],
        )
      },
      async updateRun(runId, tenantId, patch) {
        const sets: string[] = []
        const params: unknown[] = [runId, tenantId]
        let idx = 3
        const fields: Record<string, string> = {
          status: 'status', model: 'model', currentCursor: 'current_cursor',
          inputTokens: 'input_tokens', outputTokens: 'output_tokens', costMicros: 'cost_micros',
          errorCode: 'error_code', executionContextJson: 'execution_context_json', startedAt: 'started_at', finishedAt: 'finished_at',
          claimedBy: 'claimed_by', claimExpiresAt: 'claim_expires_at',
          attempts: 'attempts', nextAttemptAt: 'next_attempt_at', cancelRequested: 'cancel_requested',
        }
        for (const [key, col] of Object.entries(fields)) {
          if (key in patch) { sets.push(`${col} = $${idx++}`); params.push((patch as Record<string, unknown>)[key]) }
        }
        if (sets.length) await q(`UPDATE assistant_runs SET ${sets.join(', ')} WHERE id = $1 AND tenant_id = $2`, params)
      },
      async updateRunInStatuses(runId, tenantId, userId, statuses, patch) {
        const sets: string[] = []
        const params: unknown[] = [runId, tenantId, userId]
        let idx = 4
        const ph = statuses.map(() => `$${idx++}`).join(', ')
        params.push(...statuses)
        const fields: Record<string, string> = { status: 'status', errorCode: 'error_code', finishedAt: 'finished_at' }
        for (const [key, col] of Object.entries(fields)) {
          if (key in patch) { sets.push(`${col} = $${idx++}`); params.push((patch as Record<string, unknown>)[key]) }
        }
        if (!sets.length) return false
        const rows = await q(`UPDATE assistant_runs SET ${sets.join(', ')} WHERE id = $1 AND tenant_id = $2 AND user_id = $3 AND status IN (${ph}) RETURNING id`, params)
        return rows.length > 0
      },
      async expireStaleRuns(tenantId, _cutoff, now) {
        await q(
          `UPDATE assistant_runs SET status = 'EXPIRED', error_code = 'TIMEOUT', finished_at = $1
           WHERE tenant_id = $2 AND status IN ('QUEUED', 'RUNNING') AND (
             (status = 'QUEUED' AND (claimed_by IS NULL OR claim_expires_at < $1) AND (next_attempt_at IS NULL OR next_attempt_at <= $1))
             OR (status = 'RUNNING' AND claim_expires_at < $1)
           )`,
          [now, tenantId],
        )
      },
      async countActiveRuns(tenantId, userId) {
        const params: unknown[] = [tenantId]
        let sql = `SELECT count(*)::int AS cnt FROM assistant_runs WHERE tenant_id = $1 AND status IN ('QUEUED', 'RUNNING', 'WAITING_USER', 'WAITING_APPROVAL')`
        if (userId) { sql += ' AND user_id = $2'; params.push(userId) }
        const row = await q1(sql, params)
        return (row?.cnt as number) ?? 0
      },
      async sumDailyCostMicros(tenantId, userId, since) {
        const params: unknown[] = [tenantId, since]
        let sql = 'SELECT COALESCE(sum(cost_micros), 0)::int AS total FROM assistant_runs WHERE tenant_id = $1 AND created_at > $2'
        if (userId) { sql += ' AND user_id = $3'; params.push(userId) }
        const row = await q1(sql, params)
        return (row?.total as number) ?? 0
      },

      // Job queue: lease/claim methods
      async claimRun(runId, tenantId, workerId, leaseExpiresAt, now) {
        const rows = await q(
          `UPDATE assistant_runs SET claimed_by = $1, claim_expires_at = $2, status = 'RUNNING', started_at = $3,
             attempts = attempts + 1, lease_generation = lease_generation + 1,
             recovery_attempts = recovery_attempts + 1
           WHERE id = $4 AND tenant_id = $5 AND status = 'QUEUED' AND (claimed_by IS NULL OR claim_expires_at < $3)
           RETURNING lease_generation`,
          [workerId, leaseExpiresAt, now, runId, tenantId],
        )
        return rows.length > 0 ? (rows[0]!.lease_generation as number) : null
      },
      async heartbeatRun(runId, tenantId, workerId, generation, leaseExpiresAt) {
        const now = new Date().toISOString()
        const rows = await q(
          `UPDATE assistant_runs SET claim_expires_at = $1
           WHERE id = $2 AND tenant_id = $3 AND claimed_by = $4 AND lease_generation = $5
             AND status = 'RUNNING' AND claim_expires_at IS NOT NULL AND claim_expires_at >= $6
           RETURNING id`,
          [leaseExpiresAt, runId, tenantId, workerId, generation, now],
        )
        return rows.length > 0
      },
      async releaseRun(runId, tenantId, workerId, generation, nextAttemptAt, incrementAttempts) {
        const sets = ['claimed_by = NULL', 'claim_expires_at = NULL', 'status = \'QUEUED\'']
        const params: unknown[] = [runId, tenantId, workerId, generation]
        let idx = 5
        if (nextAttemptAt) { sets.push(`next_attempt_at = $${idx++}`); params.push(nextAttemptAt) }
        if (incrementAttempts) sets.push('attempts = attempts + 1')
        const rows = await q(
          `UPDATE assistant_runs SET ${sets.join(', ')}
           WHERE id = $1 AND tenant_id = $2 AND claimed_by = $3 AND lease_generation = $4 AND status = 'RUNNING' RETURNING id`,
          params,
        )
        return rows.length > 0
      },
      async finishRunFenced(runId, tenantId, workerId, generation, patch, options) {
        const sets: string[] = []
        const params: unknown[] = []
        if (patch.status !== undefined) { params.push(patch.status); sets.push(`status = $${params.length}`) }
        if (patch.errorCode !== undefined) { params.push(patch.errorCode); sets.push(`error_code = $${params.length}`) }
        if (patch.finishedAt !== undefined) { params.push(patch.finishedAt); sets.push(`finished_at = $${params.length}`) }
        if (!sets.length) return false
        sets.push('claimed_by = NULL', 'claim_expires_at = NULL')
        params.push(runId, tenantId, workerId, generation)
        const cancelClause = options?.requireCancelRequested === true
          ? ' AND cancel_requested = 1'
          : options?.requireCancelRequested === false ? ' AND cancel_requested = 0' : ''
        const rows = await q(
          `UPDATE assistant_runs SET ${sets.join(', ')}
           WHERE id = $${params.length - 3} AND tenant_id = $${params.length - 2} AND claimed_by = $${params.length - 1} AND lease_generation = $${params.length} AND status = 'RUNNING'${cancelClause} RETURNING id`,
          params,
        )
        return rows.length > 0
      },
      async updateRunFenced(runId, tenantId, workerId, generation, patch, options) {
        const fields: Array<[keyof typeof patch, string]> = [
          ['status', 'status'], ['model', 'model'], ['currentCursor', 'current_cursor'],
          ['inputTokens', 'input_tokens'], ['outputTokens', 'output_tokens'], ['costMicros', 'cost_micros'],
          ['errorCode', 'error_code'], ['executionContextJson', 'execution_context_json'],
          ['startedAt', 'started_at'], ['finishedAt', 'finished_at'], ['cancelRequested', 'cancel_requested'],
        ]
        const sets: string[] = []
        const params: unknown[] = []
        for (const [key, column] of fields) {
          const value = patch[key]
          if (value === undefined) continue
          const stored = key === 'cancelRequested' ? (value ? 1 : 0) : value
          params.push(stored); sets.push(`${column} = $${params.length}`)
        }
        if (!sets.length) return false
        // [T37] Checkpoint confirmado reinicia o budget de recuperação.
        if (patch.executionContextJson !== undefined) sets.push('recovery_attempts = 0')
        params.push(runId, tenantId, workerId, generation)
        const cancelClause = options?.requireCancelRequested === true
          ? ' AND cancel_requested = 1'
          : options?.requireCancelRequested === false ? ' AND cancel_requested = 0' : ''
        const rows = await q(
          `UPDATE assistant_runs SET ${sets.join(', ')}
           WHERE id = $${params.length - 3} AND tenant_id = $${params.length - 2} AND claimed_by = $${params.length - 1} AND lease_generation = $${params.length} AND status = 'RUNNING'${cancelClause} RETURNING id`,
          params,
        )
        return rows.length > 0
      },
      async requestCancel(runId, tenantId, now) {
        void now
        // [T37] CAS repetível: run já cancelada → true coerente; terminal recusada.
        return tx(async (client) => {
          const current = await client.query('SELECT status, cancel_requested FROM assistant_runs WHERE id = $1 AND tenant_id = $2',
            [runId, tenantId])
          const row = current.rows[0] as { status: string; cancel_requested: number | boolean } | undefined
          if (!row) return false
          if (row.cancel_requested || row.status === 'CANCELLED') return true
          if (!['QUEUED', 'RUNNING', 'WAITING_USER', 'WAITING_APPROVAL'].includes(row.status)) return false
          await client.query('UPDATE assistant_runs SET cancel_requested = 1 WHERE id = $1 AND tenant_id = $2', [runId, tenantId])
          return true
        })
      },
      async listDueRuns(tenantId, now, limit) {
        const params: unknown[] = [now, limit]
        let sql = `SELECT * FROM assistant_runs WHERE status = 'QUEUED' AND (next_attempt_at IS NULL OR next_attempt_at <= $1) AND (claimed_by IS NULL OR claim_expires_at < $1)`
        if (tenantId) { sql += ' AND tenant_id = $3'; params.push(tenantId) }
        sql += ' ORDER BY created_at ASC LIMIT $2 FOR UPDATE SKIP LOCKED'
        const rows = await q(sql, params)
        return rows.map(mapAssistantRun)
      },
      async countQueuedRuns(tenantId, now) {
        const params: unknown[] = [now]
        let sql = `SELECT count(*)::int AS count FROM assistant_runs
          WHERE status = 'QUEUED' AND (next_attempt_at IS NULL OR next_attempt_at <= $1) AND (claimed_by IS NULL OR claim_expires_at < $1)`
        if (tenantId) { sql += ' AND tenant_id = $2'; params.push(tenantId) }
        const row = await q1(sql, params)
        return (row?.count as number | undefined) ?? 0
      },
      async oldestQueuedAt(tenantId, now) {
        const params: unknown[] = [now]
        let sql = `SELECT min(created_at) AS oldest FROM assistant_runs
          WHERE status = 'QUEUED' AND (next_attempt_at IS NULL OR next_attempt_at <= $1) AND (claimed_by IS NULL OR claim_expires_at < $1)`
        if (tenantId) { sql += ' AND tenant_id = $2'; params.push(tenantId) }
        const row = await q1(sql, params)
        return (row?.oldest as string | null | undefined) ?? null
      },

      async insertToolCall(context, input) {
        await q(
          `INSERT INTO assistant_tool_calls (id, tenant_id, run_id, tool_name, risk_level, status, arguments_json, operation_hash, idempotency_key, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [input.id, context.tenantId, input.runId, input.toolName, input.riskLevel, input.status,
           input.argumentsJson, input.operationHash, input.idempotencyKey, input.createdAt],
        )
      },
      async updateToolCall(toolCallId, tenantId, patch) {
        const sets: string[] = []
        const params: unknown[] = [toolCallId, tenantId]
        let idx = 3
        const fields: Record<string, string> = { status: 'status', resultSummary: 'result_summary', startedAt: 'started_at', finishedAt: 'finished_at' }
        for (const [key, col] of Object.entries(fields)) {
          if (key in patch) { sets.push(`${col} = $${idx++}`); params.push((patch as Record<string, unknown>)[key]) }
        }
        if (sets.length) await q(`UPDATE assistant_tool_calls SET ${sets.join(', ')} WHERE id = $1 AND tenant_id = $2`, params)
      },
      async updateToolCallInStatuses(toolCallId, tenantId, statuses, patch) {
        const sets: string[] = []
        const params: unknown[] = [toolCallId, tenantId]
        let idx = 3
        const ph = statuses.map(() => `$${idx++}`).join(', ')
        params.push(...statuses)
        const fields: Record<string, string> = { status: 'status', resultSummary: 'result_summary', startedAt: 'started_at', finishedAt: 'finished_at' }
        for (const [key, col] of Object.entries(fields)) {
          if (key in patch) { sets.push(`${col} = $${idx++}`); params.push((patch as Record<string, unknown>)[key]) }
        }
        if (!sets.length) return false
        const rows = await q(`UPDATE assistant_tool_calls SET ${sets.join(', ')} WHERE id = $1 AND tenant_id = $2 AND status IN (${ph}) RETURNING id`, params)
        return rows.length > 0
      },
      async getToolCall(context, runId, toolCallId) {
        const row = await q1('SELECT * FROM assistant_tool_calls WHERE id = $1 AND tenant_id = $2 AND run_id = $3',
          [toolCallId, context.tenantId, runId])
        return row ? mapAssistantToolCall(row) : null
      },
      async listToolCalls(context, runId) {
        const rows = await q('SELECT * FROM assistant_tool_calls WHERE tenant_id = $1 AND run_id = $2', [context.tenantId, runId])
        return rows.map(mapAssistantToolCall)
      },

      async insertApproval(context, input) {
        await q(
          `INSERT INTO assistant_approvals (id, tenant_id, run_id, tool_call_id, status, preview_json, operation_hash, expires_at, created_at)
           VALUES ($1, $2, $3, $4, 'PENDING', $5, $6, $7, $8)`,
          [input.id, context.tenantId, input.runId, input.toolCallId, input.previewJson, input.operationHash, input.expiresAt, input.createdAt],
        )
      },
      async findApproval(context, runId, operationHash, status) {
        const row = await q1('SELECT * FROM assistant_approvals WHERE run_id = $1 AND tenant_id = $2 AND operation_hash = $3 AND status = $4',
          [runId, context.tenantId, operationHash, status])
        return row ? mapAssistantApproval(row) : null
      },
      async listPendingApproval(context, runId) {
        const row = await q1('SELECT * FROM assistant_approvals WHERE tenant_id = $1 AND run_id = $2 AND status = \'PENDING\'',
          [context.tenantId, runId])
        return row ? mapAssistantApproval(row) : null
      },
      async getApprovalByStatus(context, runId, status) {
        const row = await q1('SELECT * FROM assistant_approvals WHERE tenant_id = $1 AND run_id = $2 AND status = $3',
          [context.tenantId, runId, status])
        return row ? mapAssistantApproval(row) : null
      },
      async updateApproval(approvalId, patch) {
        const sets: string[] = []
        const params: unknown[] = [approvalId]
        let idx = 2
        const fields: Record<string, string> = { status: 'status', decidedBy: 'decided_by', decidedAt: 'decided_at' }
        for (const [key, col] of Object.entries(fields)) {
          if (key in patch) { sets.push(`${col} = $${idx++}`); params.push((patch as Record<string, unknown>)[key]) }
        }
        if (sets.length) await q(`UPDATE assistant_approvals SET ${sets.join(', ')} WHERE id = $1`, params)
      },
      async updateApprovalInStatuses(runId, tenantId, operationHash, statuses, patch) {
        const sets: string[] = []
        const params: unknown[] = [runId, tenantId, operationHash]
        let idx = 4
        const ph = statuses.map(() => `$${idx++}`).join(', ')
        params.push(...statuses)
        const fields: Record<string, string> = { status: 'status', decidedBy: 'decided_by', decidedAt: 'decided_at' }
        for (const [key, col] of Object.entries(fields)) {
          if (key in patch) { sets.push(`${col} = $${idx++}`); params.push((patch as Record<string, unknown>)[key]) }
        }
        if (!sets.length) return false
        const rows = await q(`UPDATE assistant_approvals SET ${sets.join(', ')} WHERE run_id = $1 AND tenant_id = $2 AND operation_hash = $3 AND status IN (${ph}) RETURNING id`, params)
        return rows.length > 0
      },
      async cancelApprovalAndRun(context, input) {
        await tx(async (client) => {
          await client.query(
            'UPDATE assistant_approvals SET status = \'CANCELLED\', decided_by = $1, decided_at = $2 WHERE id = $3 AND tenant_id = $4 AND status = \'PENDING\'',
            [context.actorUserId, input.now, input.approvalId, context.tenantId],
          )
          await client.query(
            'UPDATE assistant_tool_calls SET status = \'CANCELLED\', finished_at = $1 WHERE id = $2 AND tenant_id = $3 AND status = \'WAITING_APPROVAL\'',
            [input.now, input.toolCallId, context.tenantId],
          )
          await client.query(
            'UPDATE assistant_runs SET status = \'CANCELLED\', finished_at = $1 WHERE id = $2 AND tenant_id = $3 AND status = \'WAITING_APPROVAL\'',
            [input.now, input.runId, context.tenantId],
          )
          const last = await client.query(
            'SELECT sequence FROM assistant_events WHERE tenant_id = $1 AND run_id = $2 ORDER BY sequence DESC LIMIT 1',
            [context.tenantId, input.runId],
          )
          let sequence = (((last.rows[0] as PgRow | undefined)?.sequence as number) ?? 0) + 1
          for (const event of input.events) {
            await client.query(
              'INSERT INTO assistant_events (id, tenant_id, run_id, sequence, event_type, payload_json, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
              [generateId(), context.tenantId, input.runId, sequence, event.eventType, event.payloadJson, input.now],
            )
            sequence++
          }
        })
      },

      async listEventsAfter(context, runId, cursor) {
        const rows = await q('SELECT * FROM assistant_events WHERE tenant_id = $1 AND run_id = $2 AND sequence > $3 ORDER BY sequence',
          [context.tenantId, runId, cursor])
        return rows.map(mapAssistantEvent)
      },
      async getLastEvent(context, runId) {
        const row = await q1('SELECT * FROM assistant_events WHERE tenant_id = $1 AND run_id = $2 ORDER BY sequence DESC LIMIT 1',
          [context.tenantId, runId])
        return row ? mapAssistantEvent(row) : null
      },
      async insertEvent(context, runId, eventType, payloadJson, now) {
        const last = await q1('SELECT sequence FROM assistant_events WHERE tenant_id = $1 AND run_id = $2 ORDER BY sequence DESC LIMIT 1',
          [context.tenantId, runId])
        const sequence = (((last as PgRow | null)?.sequence as number) ?? 0) + 1
        await q('INSERT INTO assistant_events (id, tenant_id, run_id, sequence, event_type, payload_json, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
          [generateId(), context.tenantId, runId, sequence, eventType, payloadJson, now])
        return sequence
      },
      async listModuleNames(context, projectId) {
        const rows = await q('SELECT name FROM modules WHERE project_id = $1 AND tenant_id = $2', [projectId, context.tenantId])
        return rows.map(r => r.name as string)
      },
      async countProjectConversations(context, projectId) {
        const row = await q1('SELECT count(*)::int AS cnt FROM assistant_conversations WHERE tenant_id = $1 AND project_id = $2',
          [context.tenantId, projectId])
        return (row?.cnt as number) ?? 0
      },
    },
    batch: {
      async loadItemUpdateSnapshot(context, projectId) {
        const [project, items, modules, sprints, versions, columns, costCenters, tags, memberships, users, sprintLinks, tagLinks] = await Promise.all([
          q1('SELECT id, board_mode, simple_story_id, status_mapping_mode FROM projects WHERE tenant_id = $1 AND id = $2', [context.tenantId, projectId]),
          q('SELECT * FROM items WHERE tenant_id = $1 AND project_id = $2', [context.tenantId, projectId]),
          q('SELECT id, name FROM modules WHERE tenant_id = $1 AND project_id = $2', [context.tenantId, projectId]),
          q('SELECT id, name, status FROM sprints WHERE tenant_id = $1 AND project_id = $2', [context.tenantId, projectId]),
          q('SELECT id, name, status FROM project_versions WHERE tenant_id = $1 AND project_id = $2', [context.tenantId, projectId]),
          q('SELECT id, name, base_status, statuses, position FROM columns WHERE tenant_id = $1 AND project_id = $2', [context.tenantId, projectId]),
          q('SELECT id, code, sort_order FROM project_cost_centers WHERE tenant_id = $1 AND project_id = $2', [context.tenantId, projectId]),
          q('SELECT id, name FROM tags WHERE tenant_id = $1 AND project_id = $2', [context.tenantId, projectId]),
          q('SELECT user_id FROM memberships WHERE tenant_id = $1 AND project_id = $2', [context.tenantId, projectId]),
          q('SELECT id, name, email FROM users WHERE tenant_id = $1', [context.tenantId]),
          q(`SELECT spr.item_id, spr.sprint_id AS related_id FROM item_sprints spr
             INNER JOIN items i ON i.id = spr.item_id AND i.tenant_id = spr.tenant_id
             WHERE spr.tenant_id = $1 AND i.project_id = $2`, [context.tenantId, projectId]),
          q(`SELECT tag.item_id, tag.tag_id AS related_id FROM item_tags tag
             INNER JOIN items i ON i.id = tag.item_id AND i.tenant_id = tag.tenant_id
             WHERE tag.tenant_id = $1 AND i.project_id = $2`, [context.tenantId, projectId]),
        ])
        if (!project) return null
        return {
          project: {
            id: project.id as string, boardMode: project.board_mode as 'SIMPLE' | 'HIERARCHICAL', simpleStoryId: project.simple_story_id as string | null,
            statusMappingMode: (project.status_mapping_mode as 'LEGACY' | 'MAPPED' | null) ?? 'LEGACY',
          },
          items: items.map(mapItem),
          modules: modules.map(r => ({ id: r.id as string, name: r.name as string })),
          sprints: sprints.map(r => ({ id: r.id as string, name: r.name as string, status: r.status as 'PROPOSED' | 'OPEN' | 'CLOSED' })),
          versions: versions.map(r => ({ id: r.id as string, name: r.name as string, status: r.status as 'PLANNED' | 'IN_DEV' | 'RELEASED' | 'CANCELLED' })),
          columns: columns.map(r => ({
            id: r.id as string, name: r.name as string,
            baseStatus: r.base_status as 'NOT_STARTED' | 'PLANNED' | 'IN_PROGRESS' | 'IN_HOMOLOGATION' | 'BLOCKED' | 'DONE' | 'CANCELLED',
            statuses: parseColumnStatuses(r.statuses), position: r.position as number,
          })),
          costCenters: costCenters.map(r => ({ id: r.id as string, code: r.code as string, sortOrder: r.sort_order as number })),
          tags: tags.map(r => ({ id: r.id as string, name: r.name as string })),
          memberships: memberships.map(r => ({ userId: r.user_id as string })),
          users: users.map(r => ({ id: r.id as string, name: r.name as string, email: r.email as string })),
          sprintLinks: sprintLinks.map(r => ({ itemId: r.item_id as string, relatedId: r.related_id as string })),
          tagLinks: tagLinks.map(r => ({ itemId: r.item_id as string, relatedId: r.related_id as string })),
        }
      },
    },
    // [TENANT] Mapeamentos são sempre lidos/escritos com tenant_id + project_id.
    exportMappings: {
      async listMappings(context: PersistenceContext, projectId: string): Promise<ExportMappingRecord[]> {
        // [TENANT] Mapeamentos são privados do usuário que os criou.
        const rows = await q('SELECT * FROM export_mappings WHERE tenant_id = $1 AND project_id = $2 AND created_by = $3 ORDER BY name',
          [context.tenantId, projectId, context.actorUserId ?? ''])
        return rows.map(mapExportMapping)
      },
      async getMapping(context: PersistenceContext, projectId: string, mappingId: string): Promise<ExportMappingRecord | null> {
        const row = await q1('SELECT * FROM export_mappings WHERE tenant_id = $1 AND project_id = $2 AND id = $3 AND created_by = $4',
          [context.tenantId, projectId, mappingId, context.actorUserId ?? ''])
        return row ? mapExportMapping(row) : null
      },
      async createMapping(context: MutationContext, projectId: string, input: { name: string; fields: ExportMappingRecord['fields'] }): Promise<ExportMappingRecord> {
        const now = new Date().toISOString()
        const row = await q1(`INSERT INTO export_mappings (id, tenant_id, project_id, name, fields_json, created_by, created_at, updated_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
          [generateId(), context.tenantId, projectId, input.name, JSON.stringify(input.fields), context.actorUserId, now, now])
        if (!row) throw new Error('Falha ao criar mapeamento de exportação no adapter PostgreSQL.')
        return mapExportMapping(row)
      },
      async updateMapping(context: MutationContext, projectId: string, mappingId: string, patch: { name?: string; fields?: ExportMappingRecord['fields'] }): Promise<ExportMappingRecord | null> {
        const sets: string[] = ['updated_at = $5']
        const params: unknown[] = [context.tenantId, projectId, mappingId, context.actorUserId ?? '', new Date().toISOString()]
        if (patch.name !== undefined) { params.push(patch.name); sets.push(`name = $${params.length}`) }
        if (patch.fields !== undefined) { params.push(JSON.stringify(patch.fields)); sets.push(`fields_json = $${params.length}`) }
        const row = await q1(`UPDATE export_mappings SET ${sets.join(', ')} WHERE tenant_id = $1 AND project_id = $2 AND id = $3 AND created_by = $4 RETURNING *`, params)
        return row ? mapExportMapping(row) : null
      },
      async deleteMapping(context: MutationContext, projectId: string, mappingId: string): Promise<boolean> {
        const rows = await q('DELETE FROM export_mappings WHERE tenant_id = $1 AND project_id = $2 AND id = $3 AND created_by = $4 RETURNING id',
          [context.tenantId, projectId, mappingId, context.actorUserId ?? ''])
        return rows.length > 0
      },
    },
    unitOfWork: {
      async createProjectAggregate(context, input) {
        return tx(async (client) => {
          const now = new Date().toISOString()
          const projectId = generateId()
          const projectInput = input.project
          const simpleStoryId = projectInput.boardMode === 'SIMPLE' ? generateId() : null
          await client.query(
            `INSERT INTO projects (id, tenant_id, name, description, board_mode, simple_story_id, hide_modules, hide_epics, manager_user_id, is_restricted, is_hidden, is_archived, advanced_checklists, start_date, planned_end_date, planned_points, planned_hours, scope, created_at, status_mapping_mode)
             VALUES ($1, $2, $3, $4, $5, NULL, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)`,
            [projectId, context.tenantId, projectInput.name, projectInput.description ?? null, projectInput.boardMode,
             projectInput.hideModules ?? false, projectInput.hideEpics ?? false,
             projectInput.managerUserId ?? context.actorUserId, projectInput.isRestricted ?? false, projectInput.isHidden ?? false,
             projectInput.isArchived ?? false, projectInput.advancedChecklists ?? false, projectInput.startDate ?? null, projectInput.plannedEndDate ?? null,
             projectInput.plannedPoints ?? null, projectInput.plannedHours ?? null, projectInput.scope ?? null, now,
             projectInput.statusMappingMode ?? 'LEGACY'],
          )
          await client.query(
            'INSERT INTO memberships (id, tenant_id, user_id, project_id, squad_id, role, created_at) VALUES ($1, $2, $3, $4, NULL, \'ADMIN\', $5)',
            [generateId(), context.tenantId, context.actorUserId, projectId, now],
          )
          if (simpleStoryId) {
            await client.query(
              `INSERT INTO items (id, tenant_id, project_id, type, parent_id, module_id, ancestry_path, title, status, priority, position, created_at, updated_at)
               VALUES ($1, $2, $3, 'STORY', NULL, NULL, '[]', $4, 'NOT_STARTED', 'MEDIUM', 0, $5, $6)`,
              [simpleStoryId, context.tenantId, projectId, input.simpleStoryTitle, now, now],
            )
            await client.query('UPDATE projects SET simple_story_id = $1 WHERE tenant_id = $2 AND id = $3',
              [simpleStoryId, context.tenantId, projectId])
          } else {
            await client.query('INSERT INTO modules (id, tenant_id, project_id, name, description, position) VALUES ($1, $2, $3, $4, NULL, 0)',
              [generateId(), context.tenantId, projectId, input.defaultModuleName])
          }
          for (const [position, column] of input.defaultColumns.entries()) {
            await client.query('INSERT INTO columns (id, tenant_id, project_id, name, base_status, statuses, position) VALUES ($1, $2, $3, $4, $5, $6, $7)',
              [generateId(), context.tenantId, projectId, column.name, column.baseStatus, serializeColumnStatuses(column.statuses), position])
          }
          await client.query(
            'INSERT INTO project_analytics_coverage (project_id, tenant_id, coverage_started_at, baseline_event_id, created_at) VALUES ($1, $2, $3, NULL, $4)',
            [projectId, context.tenantId, now, now],
          )
          await client.query(
            "INSERT INTO project_analytics_dimension_meta (project_id, tenant_id, projection_version, status, last_sequence, target_sequence, updated_at) VALUES ($1, $2, $3, 'READY', -1, NULL, $4)",
            [projectId, context.tenantId, DASHBOARD_DIMENSION_PROJECTION_VERSION, now],
          )
          const row = await client.query('SELECT * FROM projects WHERE tenant_id = $1 AND id = $2', [context.tenantId, projectId])
          return mapProject(row.rows[0] as PgRow)
        })
      },
      async convertProjectBoardMode(context, projectId, targetBoardMode, patch = {}) {
        return tx(async (client) => {
          const projectRes = await client.query('SELECT * FROM projects WHERE tenant_id = $1 AND id = $2', [context.tenantId, projectId])
          const project = projectRes.rows[0] as PgRow | undefined
          if (!project) return null
          const currentMode = project.board_mode as BoardMode
          let simpleStoryId = (project.simple_story_id as string | null) ?? null

          if (currentMode !== targetBoardMode && targetBoardMode === 'SIMPLE') {
            // HIERARCHICAL → SIMPLE: tudo pendura na STORY fixa; módulos e a
            // hierarquia antiga (épicos/outras histórias) são removidos.
            const story = await findOrCreateStoryPg(client, context, projectId, simpleStoryId)
            simpleStoryId = story.id
            const storyBefore = await readItemSnapshot(client, context.tenantId, projectId, story.id)
            const storyPath = JSON.stringify([{ id: story.id, title: story.title, type: story.type }])
            const rows = (await client.query('SELECT id, type FROM items WHERE tenant_id = $1 AND project_id = $2',
              [context.tenantId, projectId])).rows as Array<{ id: string; type: string }>
            for (const task of rows.filter(row => row.type === 'TASK' || row.type === 'BUG')) {
              const before = await readItemSnapshot(client, context.tenantId, projectId, task.id)
              await client.query(
                'UPDATE items SET parent_id = $1, module_id = NULL, ancestry_path = $2, updated_at = now() WHERE tenant_id = $3 AND project_id = $4 AND id = $5',
                [story.id, storyPath, context.tenantId, projectId, task.id],
              )
              const after = await readItemSnapshot(client, context.tenantId, projectId, task.id)
              if (before && after) await recordItemEvent(client, context, { projectId, itemId: task.id, eventType: 'ITEM_REPARENTED', before, after })
            }

            const removedHierarchyIds = rows
              .filter(row => (row.type === 'STORY' || row.type === 'EPIC') && row.id !== story.id)
              .sort((left, right) => (left.type === 'EPIC' ? 0 : 1) - (right.type === 'EPIC' ? 0 : 1))
              .map(row => row.id)
            await deleteItemsInsideTx(client, context, projectId, removedHierarchyIds, { recordAnalyticsEvents: true })
            await client.query('DELETE FROM modules WHERE tenant_id = $1 AND project_id = $2', [context.tenantId, projectId])
            await client.query(
              "UPDATE items SET parent_id = NULL, module_id = NULL, ancestry_path = '[]', updated_at = now() WHERE tenant_id = $1 AND project_id = $2 AND id = $3",
              [context.tenantId, projectId, story.id],
            )
            const storyAfter = await readItemSnapshot(client, context.tenantId, projectId, story.id)
            if (storyBefore && storyAfter && JSON.stringify(storyBefore) !== JSON.stringify(storyAfter)) {
              await recordItemEvent(client, context, { projectId, itemId: story.id, eventType: 'LEAF_CHANGED', before: storyBefore, after: storyAfter })
            }
          } else if (currentMode !== targetBoardMode && targetBoardMode === 'HIERARCHICAL') {
            // SIMPLE → HIERARCHICAL: cria/reusa módulo e épico de fluxo e pendura
            // a STORY fixa no épico; as folhas continuam na STORY.
            const story = await findOrCreateStoryPg(client, context, projectId, simpleStoryId)
            simpleStoryId = story.id
            let module = (await client.query(
              'SELECT id FROM modules WHERE tenant_id = $1 AND project_id = $2 ORDER BY position LIMIT 1',
              [context.tenantId, projectId],
            )).rows[0] as { id: string } | undefined
            if (!module) {
              const moduleId = generateId()
              await client.query('INSERT INTO modules (id, tenant_id, project_id, name, description, position) VALUES ($1, $2, $3, $4, NULL, 0)',
                [moduleId, context.tenantId, projectId, 'Geral'])
              module = { id: moduleId }
            }
            let epic = (await client.query(
              "SELECT id, title FROM items WHERE tenant_id = $1 AND project_id = $2 AND type = 'EPIC' AND module_id = $3 ORDER BY position LIMIT 1",
              [context.tenantId, projectId, module.id],
            )).rows[0] as { id: string; title: string } | undefined
            if (!epic) {
              const epicId = generateId()
              await client.query(
                `INSERT INTO items (id, tenant_id, project_id, type, parent_id, module_id, ancestry_path, title, status, priority, position, created_at, updated_at)
                 VALUES ($1, $2, $3, 'EPIC', NULL, $4, '[]', 'Fluxo contínuo', 'NOT_STARTED', 'MEDIUM', 0, now(), now())`,
                [epicId, context.tenantId, projectId, module.id],
              )
              epic = { id: epicId, title: 'Fluxo contínuo' }
            }
            const storyBefore = await readItemSnapshot(client, context.tenantId, projectId, story.id)
            const storyPath = JSON.stringify([{ id: epic.id, title: epic.title, type: 'EPIC' }])
            await client.query(
              'UPDATE items SET parent_id = $1, module_id = NULL, ancestry_path = $2, updated_at = now() WHERE tenant_id = $3 AND project_id = $4 AND id = $5',
              [epic.id, storyPath, context.tenantId, projectId, story.id],
            )

            const tasks = (await client.query(
              "SELECT id FROM items WHERE tenant_id = $1 AND project_id = $2 AND type IN ('TASK', 'BUG', 'EXTERNAL')",
              [context.tenantId, projectId],
            )).rows as Array<{ id: string }>
            const taskPath = JSON.stringify([
              { id: epic.id, title: epic.title, type: 'EPIC' },
              { id: story.id, title: story.title, type: 'STORY' },
            ])
            for (const task of tasks) {
              const before = await readItemSnapshot(client, context.tenantId, projectId, task.id)
              await client.query(
                'UPDATE items SET parent_id = $1, module_id = NULL, ancestry_path = $2, updated_at = now() WHERE tenant_id = $3 AND project_id = $4 AND id = $5',
                [story.id, taskPath, context.tenantId, projectId, task.id],
              )
              const after = await readItemSnapshot(client, context.tenantId, projectId, task.id)
              if (before && after) await recordItemEvent(client, context, { projectId, itemId: task.id, eventType: 'ITEM_REPARENTED', before, after })
            }
            const storyAfter = await readItemSnapshot(client, context.tenantId, projectId, story.id)
            if (storyBefore && storyAfter && JSON.stringify(storyBefore) !== JSON.stringify(storyAfter)) {
              await recordItemEvent(client, context, { projectId, itemId: story.id, eventType: 'LEAF_CHANGED', before: storyBefore, after: storyAfter })
            }
          }

          await updateProjectRowTx(client, context, projectId, targetBoardMode, simpleStoryId, patch)
          await emitMetadataEventPg(client, context.tenantId, projectId, 'project')
          const updated = (await client.query('SELECT * FROM projects WHERE tenant_id = $1 AND id = $2',
            [context.tenantId, projectId])).rows[0] as PgRow | undefined
          return updated ? mapProject(updated) : null
        })
      },
      // T61 — recolhe módulos/épicos a um item único (paridade com o adapter SQLite).
      async collapseProjectHierarchy(context: MutationContext, projectId: string, options: { hideModules: boolean; hideEpics: boolean }) {
        return tx(async (client) => {
          const projectRow = (await client.query('SELECT * FROM projects WHERE tenant_id = $1 AND id = $2', [context.tenantId, projectId])).rows[0] as PgRow | undefined
          if (!projectRow) return null

          if ((projectRow.board_mode as string) === 'SIMPLE') {
            await client.query('UPDATE projects SET hide_modules = false, hide_epics = false WHERE tenant_id = $1 AND id = $2', [context.tenantId, projectId])
            await emitMetadataEventPg(client, context.tenantId, projectId, 'project')
            const row = (await client.query('SELECT * FROM projects WHERE tenant_id = $1 AND id = $2', [context.tenantId, projectId])).rows[0] as PgRow
            return mapProject(row)
          }

          let primaryModuleId: string | null = null
          if (options.hideModules) {
            const first = await client.query('SELECT id FROM modules WHERE tenant_id = $1 AND project_id = $2 ORDER BY position, id LIMIT 1', [context.tenantId, projectId])
            primaryModuleId = (first.rows[0] as { id: string } | undefined)?.id ?? null
            if (!primaryModuleId) {
              primaryModuleId = generateId()
              await client.query('INSERT INTO modules (id, tenant_id, project_id, name, description, position) VALUES ($1, $2, $3, $4, NULL, 0)',
                [primaryModuleId, context.tenantId, projectId, 'Geral'])
            }
            await client.query("UPDATE items SET module_id = $1, updated_at = now() WHERE tenant_id = $2 AND project_id = $3 AND type = 'EPIC' AND (module_id IS NULL OR module_id <> $1)",
              [primaryModuleId, context.tenantId, projectId])
            await client.query('DELETE FROM modules WHERE tenant_id = $1 AND project_id = $2 AND id <> $3', [context.tenantId, projectId, primaryModuleId])
          }

          if (options.hideEpics) {
            const modulesRes = await client.query('SELECT id FROM modules WHERE tenant_id = $1 AND project_id = $2 ORDER BY position, id', [context.tenantId, projectId])
            const moduleIds = (modulesRes.rows as Array<{ id: string }>).map(row => row.id)
            const targets = moduleIds.length > 0 ? moduleIds : (primaryModuleId ? [primaryModuleId] : [])

            for (const moduleId of targets) {
              const epicRes = await client.query("SELECT id, title FROM items WHERE tenant_id = $1 AND project_id = $2 AND type = 'EPIC' AND module_id = $3 ORDER BY position, id LIMIT 1",
                [context.tenantId, projectId, moduleId])
              let epic = epicRes.rows[0] as { id: string; title: string } | undefined
              if (!epic) {
                const epicId = generateId()
                await client.query(`INSERT INTO items (id, tenant_id, project_id, type, parent_id, module_id, ancestry_path, title, status, priority, position, created_at, updated_at)
                  VALUES ($1, $2, $3, 'EPIC', NULL, $4, '[]', 'Fluxo contínuo', 'NOT_STARTED', 'MEDIUM', 0, now(), now())`,
                  [epicId, context.tenantId, projectId, moduleId])
                epic = { id: epicId, title: 'Fluxo contínuo' }
              }

              const othersRes = await client.query("SELECT id FROM items WHERE tenant_id = $1 AND project_id = $2 AND type = 'EPIC' AND module_id = $3 AND id <> $4",
                [context.tenantId, projectId, moduleId, epic.id])
              const otherIds = (othersRes.rows as Array<{ id: string }>).map(row => row.id)
              const storyPath = JSON.stringify([{ id: epic.id, title: epic.title, type: 'EPIC' }])
              for (const otherId of otherIds) {
                const stories = await client.query("SELECT id FROM items WHERE tenant_id = $1 AND project_id = $2 AND type = 'STORY' AND parent_id = $3",
                  [context.tenantId, projectId, otherId])
                for (const story of stories.rows as Array<{ id: string }>) {
                  const before = await readItemSnapshot(client, context.tenantId, projectId, story.id)
                  await client.query('UPDATE items SET parent_id = $1, ancestry_path = $2, updated_at = now() WHERE tenant_id = $3 AND project_id = $4 AND id = $5',
                    [epic.id, storyPath, context.tenantId, projectId, story.id])
                  const after = await readItemSnapshot(client, context.tenantId, projectId, story.id)
                  if (before && after) await recordItemEvent(client, context, { projectId, itemId: story.id, eventType: 'ITEM_REPARENTED', before, after })
                }
              }
              if (otherIds.length > 0) {
                await client.query('DELETE FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = ANY($3::text[])', [context.tenantId, projectId, otherIds])
              }
            }
          }

          await client.query('UPDATE projects SET hide_modules = $3, hide_epics = $4 WHERE tenant_id = $1 AND id = $2',
            [context.tenantId, projectId, options.hideModules, options.hideEpics])
          await emitMetadataEventPg(client, context.tenantId, projectId, 'project')
          const row = (await client.query('SELECT * FROM projects WHERE tenant_id = $1 AND id = $2', [context.tenantId, projectId])).rows[0] as PgRow
          return mapProject(row)
        })
      },
      async createItemWithRelations(context, input, relations) {
        return tx(async (client) => {
          const now = new Date().toISOString()
          const id = generateId()
          // [T38] Reserva/replay da chave no MESMO commit da mutação.
          const command = context.idempotency
          if (command) {
            const existing = await client.query(
              'SELECT payload_hash, response_json, status FROM idempotency_records WHERE tenant_id = $1 AND owner_id = $2 AND tool = $3 AND project_scope = $4 AND idempotency_key = $5',
              [context.tenantId, context.actorUserId ?? '', command.namespace, command.projectScope, command.key],
            )
            const row = existing.rows[0] as { payload_hash: string; response_json: string; status: 'PENDING' | 'COMMITTED' } | undefined
            if (row) {
              if (row.payload_hash !== command.payloadHash) throw new IdempotencyConflictError()
              throw new IdempotentReplaySignal({ responseJson: row.response_json, status: row.status })
            }
          }
          let ancestryPath = '[]'
          if (input.parentId) {
            const parent = await client.query('SELECT ancestry_path, title, type FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
              [context.tenantId, input.projectId, input.parentId])
            if (parent.rows[0]) {
              const p = parent.rows[0] as PgRow
              const parentPath = JSON.parse(p.ancestry_path as string) as Array<{ id: string; title: string; type: string }>
              ancestryPath = JSON.stringify([...parentPath, { id: input.parentId, title: p.title as string, type: p.type as string }])
            }
          }
          await client.query(
            `INSERT INTO items (
               id, tenant_id, project_id, type, sequence_code, parent_id, module_id, column_id,
               ancestry_path, title, description, persona, goal, benefit, acceptance_criteria, notes,
               status, status_before_archive, cost_center_id, priority, points, tokens_input, tokens_output,
               assignee_id, assignee_api_key_id, blocked_reason, position, start_date, due_date,
               external_source, external_ref, assignee_label, actual_start_date, actual_due_date,
               author_id, version_id, icon, color, created_at, updated_at
             )
             VALUES (
               $1, $2, $3, $4, $5, $6, $7, $8,
               $9, $10, $11, $12, $13, $14, $15, $16,
               $17, $18, $19, $20, $21, $22, $23,
               $24, $25, $26, $27, $28, $29,
               $30, $31, $32, $33, $34,
               $35, $36, $37, $38, $39, $40
             )`,
            [id, context.tenantId, input.projectId, input.type ?? 'TASK', input.sequenceCode ?? null,
             input.parentId ?? null, input.moduleId ?? null, input.columnId ?? null, ancestryPath,
             input.title, input.description ?? null, input.persona ?? null, input.goal ?? null, input.benefit ?? null,
             input.acceptanceCriteria ?? null, input.notes ?? null, input.status ?? 'NOT_STARTED', null,
             input.costCenterId ?? null, input.priority ?? 'MEDIUM', input.points ?? null,
             input.tokensInput ?? null, input.tokensOutput ?? null,
             input.assigneeId ?? null, input.assigneeApiKeyId ?? null, input.blockedReason ?? null,
             input.position ?? 0, input.startDate ?? null, input.dueDate ?? null,
             input.externalSource ?? null, input.externalRef ?? null, input.assigneeLabel ?? null,
             input.actualStartDate ?? null, input.actualDueDate ?? null,
             context.actorUserId ?? null, input.versionId ?? null, input.icon ?? null, input.color ?? null, now, now],
          )
          // [T57] Criar subtask marca o item e seus ancestrais como alterados.
          await touchItemMarkerPg(client, context.tenantId, input.projectId, id, now)
          if (relations?.tagIds?.length) {
            for (const tagId of [...new Set(relations.tagIds)]) {
              await client.query('INSERT INTO item_tags (tenant_id, item_id, tag_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
                [context.tenantId, id, tagId])
            }
          }
          if (relations?.sprintIds?.length) {
            for (const sprintId of [...new Set(relations.sprintIds)]) {
              await client.query('INSERT INTO item_sprints (tenant_id, item_id, sprint_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
                [context.tenantId, id, sprintId])
            }
          }
          if (relations?.activity) {
            await client.query(
              `INSERT INTO item_logs (id, tenant_id, item_id, author_id, type, actor_type, actor_label, source, activity, duration_min, created_at, updated_at)
               VALUES ($1, $2, $3, $4, 'auto', $5, $6, $7, $8, NULL, $9, $10)`,
              [generateId(), context.tenantId, id, context.actorUserId, context.mutation.actorType,
               context.mutation.actorLabel, context.mutation.actorSource, relations.activity, now, now],
            )
          }
          const after = await readItemSnapshot(client, context.tenantId, input.projectId, id)
          await recordItemEvent(client, context, { projectId: input.projectId, itemId: id, eventType: 'ITEM_CREATED', before: null, after })
          const operationId = command
            ? await insertIdempotencyOrSignal(client, context, command, JSON.stringify({ status: 201, body: { __pendingOperationId: id } }))
            : null
          // [T38] Evento de domínio durável no MESMO commit (invalidação).
          await appendDomainEventPg(client, {
            tenantId: context.tenantId, projectId: input.projectId, type: DOMAIN_EVENT_TYPES.itemCreated,
            payload: { itemIds: [id], parentId: input.parentId ?? null },
            correlationId: context.mutation.correlationId ?? null, operationId,
          })
          const row = await client.query('SELECT * FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
            [context.tenantId, input.projectId, id])
          const created = mapItem(row.rows[0] as PgRow)
          await captureMentionNotificationsPg(client, context, {
            projectId: input.projectId, itemId: id, text: input.description, source: 'description',
          })
          if (created.assigneeId && created.assigneeId !== context.actorUserId) {
            await captureItemNotificationPg(client, context, {
              projectId: input.projectId, itemId: id, eventKey: 'card.assigned',
              title: created.title, payload: { assigneeId: created.assigneeId }, suffix: 'created',
            })
          }
          await captureSprintScopeNotificationsPg(client, context, {
            projectId: input.projectId, itemId: id, title: created.title,
            beforeSprintIds: [], afterSprintIds: await readItemSprintIdsPg(client, context.tenantId, id),
          })
          return created
        })
      },
      async updateItemWithRelations(context, projectId, itemId, patch, relations) {
        return tx(async (client) => {
          const before = await readItemSnapshot(client, context.tenantId, projectId, itemId)
          const currentResult = await client.query(
            'SELECT parent_id, updated_at, title, assignee_id, description FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
            [context.tenantId, projectId, itemId],
          )
          // Concorrência otimista: mesma semântica do adapter SQLite.
          const currentRow = currentResult.rows[0] as {
            parent_id: string | null; updated_at: string; title: string; assignee_id: string | null; description: string | null
          } | undefined
          if (relations?.expectedUpdatedAt !== undefined && currentRow?.updated_at !== relations.expectedUpdatedAt) {
            throw new Error('PERSISTENCE_CONFLICT: o item foi alterado por outra operação.')
          }
          const oldParentId = currentRow?.parent_id ?? null
          const newParentId = patch.parentId !== undefined ? patch.parentId : oldParentId
          const parentChanged = newParentId !== oldParentId
          const oldParentBefore = parentChanged && oldParentId
            ? await readItemSnapshot(client, context.tenantId, projectId, oldParentId)
            : null
          const newParentBefore = parentChanged && newParentId
            ? await readItemSnapshot(client, context.tenantId, projectId, newParentId)
            : null
          const sets: string[] = []
          const params: unknown[] = [context.tenantId, projectId, itemId]
          let idx = 4
          // Usa o mesmo mapa do INSERT para não divergir: qualquer campo novo do
          // item passa a ser persistido também no update.
          const fields = ITEM_FIELD_COLUMNS
          for (const [key, col] of Object.entries(fields)) {
            if (key in patch) { sets.push(`${col} = $${idx++}`); params.push((patch as Record<string, unknown>)[key]) }
          }
          if (sets.length) {
            sets.push(`updated_at = $${idx++}`); params.push(new Date().toISOString())
            await client.query(`UPDATE items SET ${sets.join(', ')} WHERE tenant_id = $1 AND project_id = $2 AND id = $3`, params)
            // [T57] Alterar um item marca seus ancestrais como alterados.
            await touchItemMarkerPg(client, context.tenantId, projectId, itemId)
          }
          if (relations?.tagIds) {
            await client.query('DELETE FROM item_tags WHERE tenant_id = $1 AND item_id = $2', [context.tenantId, itemId])
            for (const tagId of [...new Set(relations.tagIds)]) {
              await client.query('INSERT INTO item_tags (tenant_id, item_id, tag_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
                [context.tenantId, itemId, tagId])
            }
          }
          const beforeSprintIds = relations?.sprintIds !== undefined
            ? await readItemSprintIdsPg(client, context.tenantId, itemId)
            : []
          if (relations?.sprintIds) {
            await client.query('DELETE FROM item_sprints WHERE tenant_id = $1 AND item_id = $2', [context.tenantId, itemId])
            for (const sprintId of [...new Set(relations.sprintIds)]) {
              await client.query('INSERT INTO item_sprints (tenant_id, item_id, sprint_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
                [context.tenantId, itemId, sprintId])
            }
          }
          if (patch.parentId !== undefined || patch.title !== undefined) {
            await refreshPostgresDescendantAncestry(client, context.tenantId, projectId, itemId)
          }
          if (relations?.activity) {
            const now = new Date().toISOString()
            await client.query(
              `INSERT INTO item_logs (id, tenant_id, item_id, author_id, type, actor_type, actor_label, source, activity, duration_min, created_at, updated_at)
               VALUES ($1, $2, $3, $4, 'auto', $5, $6, $7, $8, NULL, $9, $10)`,
              [generateId(), context.tenantId, itemId, context.actorUserId, context.mutation.actorType,
               context.mutation.actorLabel, context.mutation.actorSource, relations.activity, now, now],
            )
          }
          const after = await readItemSnapshot(client, context.tenantId, projectId, itemId)
          if (before && after && JSON.stringify(before) !== JSON.stringify(after)) {
            // T80 — mudança só de tokens recebe o evento próprio; caso contrário mantém o evento de estado.
            const statusChanged = before.status !== after.status
            const tokensChanged = before.tokensInput !== after.tokensInput || before.tokensOutput !== after.tokensOutput
            const eventType = parentChanged ? 'ITEM_REPARENTED' : (!statusChanged && tokensChanged) ? 'TOKENS_CHANGED' : 'STATUS_CHANGED'
            await recordItemEvent(client, context, { projectId, itemId, eventType, before, after })
          }
          if (oldParentBefore && oldParentId) {
            await recordItemEvent(client, context, {
              projectId, itemId: oldParentId, eventType: 'LEAF_CHANGED', before: oldParentBefore,
              after: await readItemSnapshot(client, context.tenantId, projectId, oldParentId),
            })
          }
          if (newParentBefore && newParentId) {
            await recordItemEvent(client, context, {
              projectId, itemId: newParentId, eventType: 'LEAF_CHANGED', before: newParentBefore,
              after: await readItemSnapshot(client, context.tenantId, projectId, newParentId),
            })
          }
          const row = await client.query('SELECT * FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
            [context.tenantId, projectId, itemId])
          const updated = row.rows[0] ? mapItem(row.rows[0] as PgRow) : null
          if (!updated || !currentRow) return updated
          const assigneeChanged = patch.assigneeId !== undefined && patch.assigneeId !== currentRow.assignee_id
          if (patch.description !== undefined && patch.description !== currentRow.description) {
            await captureMentionNotificationsPg(client, context, {
              projectId, itemId, text: patch.description, source: 'description',
            })
          }
          if (assigneeChanged) {
            await captureItemNotificationPg(client, context, {
              projectId, itemId, eventKey: updated.assigneeId ? 'card.assigned' : 'card.unassigned',
              title: updated.title,
              payload: { fromAssigneeId: currentRow.assignee_id, toAssigneeId: updated.assigneeId },
              suffix: 'assignee',
            })
          } else if (before) {
            await captureItemNotificationPg(client, context, {
              projectId, itemId, eventKey: 'card.followed.activity', title: updated.title,
              payload: { fields: Object.keys(patch) }, suffix: 'update',
            })
          }
          if (relations?.sprintIds !== undefined) {
            await captureSprintScopeNotificationsPg(client, context, {
              projectId, itemId, title: updated.title,
              beforeSprintIds, afterSprintIds: await readItemSprintIdsPg(client, context.tenantId, itemId),
            })
          }
          return updated
        })
      },
      async reparentSubtree(context, projectId, itemId, newParentId) {
        await tx(async (client) => {
          const subtreeResult = await client.query(
            `WITH RECURSIVE subtree(id, parent_id, title, type, ancestry_path, depth) AS (
               SELECT id, parent_id, title, type, ancestry_path, 0
               FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3
               UNION ALL
               SELECT child.id, child.parent_id, child.title, child.type, child.ancestry_path, subtree.depth + 1
               FROM items AS child
               INNER JOIN subtree ON child.parent_id = subtree.id
               WHERE child.tenant_id = $1 AND child.project_id = $2 AND subtree.depth <= $4
             )
             SELECT id, parent_id, title, type, ancestry_path, depth FROM subtree ORDER BY depth, id`,
            [context.tenantId, projectId, itemId, 50],
          )
          const subtree = subtreeResult.rows as Array<{ id: string; parent_id: string | null; title: string; type: ItemRecord['type']; ancestry_path: string; depth: number }>
          const root = subtree[0]
          if (!root) throw new Error('ITEM_NOT_FOUND')
          if (root.parent_id === newParentId) return
          if (subtree.some(row => row.depth > 50)) throw new Error('MAX_ANCESTRY_DEPTH')

          const subtreeIds = new Set(subtree.map(row => row.id))
          let parent: { id: string; title: string; type: ItemRecord['type']; ancestry_path: string } | undefined
          if (newParentId) {
            const parentResult = await client.query(
              'SELECT id, title, type, ancestry_path FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
              [context.tenantId, projectId, newParentId],
            )
            parent = parentResult.rows[0] as { id: string; title: string; type: ItemRecord['type']; ancestry_path: string } | undefined
            if (!parent) throw new Error('PARENT_NOT_FOUND')
            if (subtreeIds.has(newParentId)) throw new Error('HIERARCHY_CYCLE')
          }

          const before = await readItemSnapshot(client, context.tenantId, projectId, itemId)
          const oldParentBefore = root.parent_id
            ? await readItemSnapshot(client, context.tenantId, projectId, root.parent_id)
            : null
          const newParentBefore = newParentId
            ? await readItemSnapshot(client, context.tenantId, projectId, newParentId)
            : null
          let parentPath: Array<{ id: string; title: string; type: string }> = []
          if (parent) {
            try { parentPath = JSON.parse(parent.ancestry_path || '[]') } catch { throw new Error('HIERARCHY_INVALID_ANCESTRY') }
            if (parentPath.some(node => node.id === itemId)) throw new Error('HIERARCHY_CYCLE')
          }
          const rootPath = parent ? [...parentPath, { id: parent.id, title: parent.title, type: parent.type }] : []
          const maxDepth = subtree.reduce((depth, row) => Math.max(depth, row.depth), 0)
          if (rootPath.length + maxDepth > 50) throw new Error('MAX_ANCESTRY_DEPTH')

          await client.query(
            'UPDATE items SET parent_id = $1, ancestry_path = $2, updated_at = now() WHERE tenant_id = $3 AND project_id = $4 AND id = $5',
            [newParentId, JSON.stringify(rootPath), context.tenantId, projectId, itemId],
          )

          const pathById = new Map<string, Array<{ id: string; title: string; type: string }>>([[itemId, rootPath]])
          const updates: Array<{ id: string; path: string }> = []
          const subtreeById = new Map(subtree.map(row => [row.id, row]))
          for (const row of subtree.slice(1)) {
            if (!row.parent_id) throw new Error('HIERARCHY_INVALID_PARENT')
            const parentRow = subtreeById.get(row.parent_id)
            const currentParentPath = pathById.get(row.parent_id)
            if (!parentRow || !currentParentPath) throw new Error('HIERARCHY_ORDER_INVALID')
            const path = [...currentParentPath, { id: parentRow.id, title: parentRow.title, type: parentRow.type }]
            pathById.set(row.id, path)
            updates.push({ id: row.id, path: JSON.stringify(path) })
          }

          const batchSize = 200
          for (let offset = 0; offset < updates.length; offset += batchSize) {
            const batch = updates.slice(offset, offset + batchSize)
            const valueRows = batch.map((_, index) => `($${index * 2 + 1}::text, $${index * 2 + 2}::text)`).join(', ')
            const params: unknown[] = []
            for (const update of batch) params.push(update.id, update.path)
            params.push(context.tenantId, projectId)
            await client.query(
              `UPDATE items AS target SET ancestry_path = changes.ancestry_path, updated_at = now()
               FROM (VALUES ${valueRows}) AS changes(id, ancestry_path)
               WHERE target.tenant_id = $${batch.length * 2 + 1}
                 AND target.project_id = $${batch.length * 2 + 2}
                 AND target.id = changes.id`,
              params,
            )
          }

          const after = await readItemSnapshot(client, context.tenantId, projectId, itemId)
          if (before && after) await recordItemEvent(client, context, { projectId, itemId, eventType: 'ITEM_REPARENTED', before, after })
          // [T57] Reparentar marca o item e a nova cadeia de ancestrais.
          await touchItemMarkerPg(client, context.tenantId, projectId, itemId)
          if (oldParentBefore && root.parent_id) {
            await recordItemEvent(client, context, {
              projectId, itemId: root.parent_id, eventType: 'LEAF_CHANGED', before: oldParentBefore,
              after: await readItemSnapshot(client, context.tenantId, projectId, root.parent_id),
            })
          }
          if (newParentBefore && newParentId) {
            await recordItemEvent(client, context, {
              projectId, itemId: newParentId, eventType: 'LEAF_CHANGED', before: newParentBefore,
              after: await readItemSnapshot(client, context.tenantId, projectId, newParentId),
            })
          }
        })
      },
      async claimItem(context, projectId, itemId, assigneeId, apiKeyId, columnId, oauthGrantId, status) {
        return tx(async (client) => {
          const current = await client.query('SELECT title FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
            [context.tenantId, projectId, itemId])
          // Modo MAPPED informa o status (IN_PROGRESS); sem ele, o status gravado é mantido.
          const rows = (await client.query(
            `UPDATE items SET assignee_id = $1, assignee_api_key_id = $2, column_id = COALESCE($3, column_id), assignee_oauth_grant_id = $7,
               status = COALESCE($8, status), updated_at = now()
             WHERE tenant_id = $4 AND project_id = $5 AND id = $6 AND assignee_id IS NULL RETURNING id`,
            [assigneeId, apiKeyId ?? null, columnId ?? null, context.tenantId, projectId, itemId, oauthGrantId ?? null, status ?? null],
          )).rows
          if (!rows.length) return false
          // [T57] Card assumido marca os ancestrais como alterados.
          await touchItemMarkerPg(client, context.tenantId, projectId, itemId)
          await captureItemNotificationPg(client, context, {
            projectId, itemId, eventKey: 'card.assigned',
            title: (current.rows[0] as { title: string } | undefined)?.title ?? null,
            payload: { assigneeId }, suffix: 'claim',
          })
          return true
        })
      },
      async releaseItem(context, projectId, itemId, activity, status) {
        await tx(async (client) => {
          const current = await client.query('SELECT title, assignee_id FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
            [context.tenantId, projectId, itemId])
          // O status acompanha o baseStatus da coluna atual (paridade com o SQLite);
          // sem coluna conhecida, mantém o status gravado. Modo MAPPED: status informado.
          await client.query(`UPDATE items SET assignee_id = NULL, assignee_api_key_id = NULL, assignee_oauth_grant_id = NULL,
            status = COALESCE($4, (SELECT c.base_status FROM columns c
              WHERE c.tenant_id = items.tenant_id AND c.project_id = items.project_id AND c.id = items.column_id), status),
            updated_at = now()
            WHERE tenant_id = $1 AND project_id = $2 AND id = $3`,
            [context.tenantId, projectId, itemId, status ?? null])
          if (activity) {
            const now = new Date().toISOString()
            await client.query(
              `INSERT INTO item_logs (id, tenant_id, item_id, author_id, type, actor_type, actor_label, source, activity, duration_min, created_at, updated_at)
               VALUES ($1, $2, $3, $4, 'auto', $5, $6, $7, $8, NULL, $9, $10)`,
              [generateId(), context.tenantId, itemId, context.actorUserId, context.mutation.actorType,
               context.mutation.actorLabel, context.mutation.actorSource, activity, now, now],
            )
          }
          // [T57] Trabalho liberado marca os ancestrais como alterados.
          await touchItemMarkerPg(client, context.tenantId, projectId, itemId)
          const currentRow = current.rows[0] as { title: string; assignee_id: string | null } | undefined
          if (currentRow) {
            await captureItemNotificationPg(client, context, {
              projectId, itemId, eventKey: 'card.unassigned', title: currentRow.title,
              payload: { fromAssigneeId: currentRow.assignee_id }, suffix: 'release',
            })
          }
        })
      },
      async moveItem(context, projectId, itemId, column, fromColumnName, status) {
        // Modo MAPPED: o status resolvido (zona de status, status mantido) prevalece sobre o padrão.
        const finalStatus = status ?? column.baseStatus
        await tx(async (client) => {
          // [T38] Reserva/replay idempotente na MESMA transação do movimento.
          await assertJournalAvailablePg(client, context)
          const before = await readItemSnapshot(client, context.tenantId, projectId, itemId)
          await client.query('UPDATE items SET column_id = $1, status = $2, updated_at = now() WHERE tenant_id = $3 AND project_id = $4 AND id = $5',
            [column.id, finalStatus, context.tenantId, projectId, itemId])
          // [T57] Mover o card marca seus ancestrais como alterados.
          await touchItemMarkerPg(client, context.tenantId, projectId, itemId)
          const now = new Date().toISOString()
          await client.query(
            `INSERT INTO item_logs (id, tenant_id, item_id, author_id, type, actor_type, actor_label, source, activity, duration_min, created_at, updated_at)
             VALUES ($1, $2, $3, $4, 'auto', $5, $6, $7, $8, NULL, $9, $10)`,
            [generateId(), context.tenantId, itemId, context.actorUserId, context.mutation.actorType,
             context.mutation.actorLabel, context.mutation.actorSource,
             `Movido de "${fromColumnName}" para "${column.name}"`, now, now],
          )
          const after = await readItemSnapshot(client, context.tenantId, projectId, itemId)
          if (before && after) await recordItemEvent(client, context, { projectId, itemId, eventType: 'STATUS_CHANGED', before, after })
          if (before) {
            const current = await client.query('SELECT title FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
              [context.tenantId, projectId, itemId])
            await captureItemNotificationPg(client, context, {
              projectId, itemId, eventKey: 'card.followed.activity',
              title: (current.rows[0] as { title: string } | undefined)?.title ?? null,
              payload: { fromColumnName, toColumnName: column.name, status: finalStatus }, suffix: 'move',
            })
          }
          await reserveJournalPg(client, context, JSON.stringify({ status: 200, body: { itemId, columnId: column.id, status: finalStatus } }))
        })
      },
      async deleteItemSubtree(context, projectId, itemId, options) {
        return tx(async (client) => {
          const itemIds = await collectItemSubtreeIdsPg(client, context.tenantId, projectId, itemId)
          if (!itemIds.length) throw new Error('ITEM_NOT_FOUND')
          // [T57] Ancestrais do item removido são lidos antes do delete.
          const rootAncestryRow = await client.query('SELECT ancestry_path FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
            [context.tenantId, projectId, itemId])
          const rootAncestry = (rootAncestryRow.rows[0] as { ancestry_path: string } | undefined)?.ancestry_path
          await deleteItemsInsideTx(client, context, projectId, itemIds, {
            recordAnalyticsEvents: options?.recordAnalyticsEvents,
            touchAncestors: [rootAncestry],
          })
          return itemIds
        })
      },
      async deleteProjectAggregate(context, projectId, _options = {}) {
        await tx(async (client) => {
          const project = await client.query('SELECT id FROM projects WHERE tenant_id = $1 AND id = $2', [context.tenantId, projectId])
          if (!project.rows[0]) return
          const itemRows = await client.query('SELECT id FROM items WHERE tenant_id = $1 AND project_id = $2', [context.tenantId, projectId])
          const itemIds = (itemRows.rows as Array<{ id: string }>).map(row => row.id)
          await client.query('UPDATE projects SET simple_story_id = NULL WHERE tenant_id = $1 AND id = $2', [context.tenantId, projectId])
          await deleteItemsInsideTx(client, context, projectId, itemIds, { recordAnalyticsEvents: false })

          await client.query('DELETE FROM memberships WHERE tenant_id = $1 AND project_id = $2', [context.tenantId, projectId])
          await client.query('DELETE FROM tags WHERE tenant_id = $1 AND project_id = $2', [context.tenantId, projectId])
          await client.query('DELETE FROM sprints WHERE tenant_id = $1 AND project_id = $2', [context.tenantId, projectId])
          await client.query('DELETE FROM project_versions WHERE tenant_id = $1 AND project_id = $2', [context.tenantId, projectId])
          await client.query('DELETE FROM project_cost_centers WHERE tenant_id = $1 AND project_id = $2', [context.tenantId, projectId])
          await client.query('DELETE FROM modules WHERE tenant_id = $1 AND project_id = $2', [context.tenantId, projectId])
          await client.query('DELETE FROM columns WHERE tenant_id = $1 AND project_id = $2', [context.tenantId, projectId])
          await client.query('DELETE FROM squads WHERE tenant_id = $1 AND project_id = $2', [context.tenantId, projectId])
          await client.query('DELETE FROM assistant_conversations WHERE tenant_id = $1 AND project_id = $2', [context.tenantId, projectId])
          await client.query('DELETE FROM projects WHERE tenant_id = $1 AND id = $2', [context.tenantId, projectId])
          await emitMetadataEventPg(client, context.tenantId, projectId, 'project')
        })
      },
      async deleteModuleAggregate(context, projectId, moduleId, options = {}) {
        return tx(async (client) => {
          const module = await client.query('SELECT id FROM modules WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
            [context.tenantId, projectId, moduleId])
          if (!module.rows[0]) return { deleted: false, epicCount: 0, deletedItemCount: 0 }

          const epicRows = await client.query(
            "SELECT id FROM items WHERE tenant_id = $1 AND project_id = $2 AND module_id = $3 AND type = 'EPIC'",
            [context.tenantId, projectId, moduleId],
          )
          const epics = epicRows.rows as Array<{ id: string }>
          let deletedItemCount = 0
          if (epics.length && options.targetModuleId) {
            const target = await client.query('SELECT id FROM modules WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
              [context.tenantId, projectId, options.targetModuleId])
            if (!target.rows[0] || options.targetModuleId === moduleId) throw new Error('INVALID_MODULE_DESTINATION')
            await client.query("UPDATE items SET module_id = $1 WHERE tenant_id = $2 AND project_id = $3 AND module_id = $4 AND type = 'EPIC'",
              [options.targetModuleId, context.tenantId, projectId, moduleId])
          } else if (epics.length && options.cascade) {
            const subtreeRows = await client.query(
              `WITH RECURSIVE subtree(id, depth) AS (
                 SELECT id, 0 FROM items WHERE tenant_id = $1 AND project_id = $2 AND module_id = $3 AND type = 'EPIC'
                 UNION ALL
                 SELECT child.id, subtree.depth + 1
                 FROM items AS child
                 INNER JOIN subtree ON child.parent_id = subtree.id
                 WHERE child.tenant_id = $1 AND child.project_id = $2 AND subtree.depth <= $4
               )
               SELECT id, depth FROM subtree ORDER BY depth, id`,
              [context.tenantId, projectId, moduleId, MAX_HIERARCHY_DEPTH],
            )
            const rows = subtreeRows.rows as Array<{ id: string; depth: number }>
            if (rows.some(row => row.depth > MAX_HIERARCHY_DEPTH)) throw new Error('MAX_ANCESTRY_DEPTH')
            const subtreeIds = rows.map(row => String(row.id))
            deletedItemCount = subtreeIds.length
            await deleteItemsInsideTx(client, context, projectId, subtreeIds, { recordAnalyticsEvents: true })
          } else if (epics.length) {
            throw new Error('MODULE_HAS_EPICS')
          }

          const deleted = (await client.query('DELETE FROM modules WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
            [context.tenantId, projectId, moduleId])).rowCount === 1
          if (deleted) await emitMetadataEventPg(client, context.tenantId, projectId, 'modules')
          return { deleted, epicCount: epics.length, deletedItemCount }
        })
      },
      async archiveItemSubtree(context, projectId, itemId) {
        return tx(async (client) => {
          const itemIds = await collectItemSubtreeIdsPg(client, context.tenantId, projectId, itemId)
          if (!itemIds.length) throw new Error('ITEM_NOT_FOUND')
          const rows = (await client.query(
            'SELECT id, status, title FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = ANY($3::text[]) ORDER BY id',
            [context.tenantId, projectId, itemIds],
          )).rows as Array<{ id: string; status: string; title: string }>
          for (const row of rows) {
            if (row.status === 'ARCHIVED') continue
            const before = await readItemSnapshot(client, context.tenantId, projectId, row.id)
            const now = new Date().toISOString()
            await client.query(
              "UPDATE items SET status = 'ARCHIVED', status_before_archive = $1, updated_at = $2 WHERE tenant_id = $3 AND project_id = $4 AND id = $5",
              [row.status, now, context.tenantId, projectId, row.id],
            )
            await insertItemActivityPg(client, context, row.id, context.mutation.activity ?? 'Card arquivado', now)
            if (before) {
              await recordItemEvent(client, context, {
                projectId, itemId: row.id, eventType: 'ITEM_ARCHIVED', before,
                after: { ...before, status: 'ARCHIVED' },
              })
              await captureItemNotificationPg(client, context, {
                projectId, itemId: row.id, eventKey: 'card.archived', title: row.title,
                payload: { status: 'ARCHIVED' }, suffix: 'archive',
              })
            }
          }
          return itemIds
        })
      },
      async unarchiveItemSubtree(context, projectId, itemId) {
        return tx(async (client) => {
          const rootRes = await client.query(
            'SELECT id, status, ancestry_path FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
            [context.tenantId, projectId, itemId],
          )
          const root = rootRes.rows[0] as { id: string; status: string; ancestry_path: string } | undefined
          if (!root) throw new Error('ITEM_NOT_FOUND')
          if (root.status !== 'ARCHIVED') throw new Error('ITEM_NOT_ARCHIVED')

          const allIds = [itemId]
          const queue = [itemId]
          const visited = new Set<string>()
          while (queue.length > 0) {
            const parentId = queue.shift()!
            if (visited.has(parentId)) continue
            visited.add(parentId)
            const children = await client.query(
              "SELECT id FROM items WHERE tenant_id = $1 AND project_id = $2 AND parent_id = $3 AND status = 'ARCHIVED' ORDER BY id",
              [context.tenantId, projectId, parentId],
            )
            for (const child of children.rows as Array<{ id: string }>) {
              allIds.push(child.id)
              queue.push(child.id)
            }
          }

          const ancestorPath = JSON.parse(root.ancestry_path || '[]') as Array<{ id: string }>
          for (const ancestor of ancestorPath) {
            const row = (await client.query(
              'SELECT id, status, status_before_archive FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
              [context.tenantId, projectId, ancestor.id],
            )).rows[0] as { id: string; status: string; status_before_archive: string | null } | undefined
            if (!row || row.status !== 'ARCHIVED') continue
            await client.query(
              'UPDATE items SET status = $1, status_before_archive = NULL, updated_at = now() WHERE tenant_id = $2 AND project_id = $3 AND id = $4',
              [row.status_before_archive ?? 'NOT_STARTED', context.tenantId, projectId, ancestor.id],
            )
          }

          for (const currentId of allIds) {
            const current = (await client.query(
              'SELECT id, status, status_before_archive, title FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3',
              [context.tenantId, projectId, currentId],
            )).rows[0] as { id: string; status: string; status_before_archive: string | null; title: string } | undefined
            if (!current) continue
            const before = await readItemSnapshot(client, context.tenantId, projectId, currentId)
            const now = new Date().toISOString()
            await client.query(
              'UPDATE items SET status = $1, status_before_archive = NULL, updated_at = $2 WHERE tenant_id = $3 AND project_id = $4 AND id = $5',
              [current.status_before_archive ?? 'NOT_STARTED', now, context.tenantId, projectId, currentId],
            )
            await insertItemActivityPg(client, context, currentId, context.mutation.activity ?? 'Card restaurado', now)
            if (before) {
              await recordItemEvent(client, context, {
                projectId, itemId: currentId, eventType: 'ITEM_UNARCHIVED', before,
                after: await readItemSnapshot(client, context.tenantId, projectId, currentId),
              })
              await captureItemNotificationPg(client, context, {
                projectId, itemId: currentId, eventKey: 'card.followed.activity', title: current.title,
                payload: { status: 'UNARCHIVED' }, suffix: 'unarchive',
              })
            }
          }
          return allIds
        })
      },
      async applyItemBatch(context, projectId, updates) {
        return tx(async (client) => {
          // [T38] Reserva/replay e resultado integral no mesmo commit.
          await assertJournalAvailablePg(client, context)
          const output = await applyItemBatchTx(client, context, projectId, updates)
          const operationId = await reserveJournalPg(client, context, JSON.stringify({ status: 200, body: buildBatchUpdateResponse(output) }))
          if (output.length) {
            await appendDomainEventPg(client, {
              tenantId: context.tenantId, projectId, type: DOMAIN_EVENT_TYPES.itemUpdated,
              payload: { itemIds: output.map(entry => entry.id) }, operationId,
            })
          }
          return output
        })
      },
      async createItemsBatch(context, projectId, operations, options) {
        const agentRunId = options.agentRunId ?? null
        const envelope = (results: Array<{ ok: boolean; data?: BatchItemCreateResult; code?: string }>, atomic: boolean) =>
          JSON.stringify({ status: 200, body: { atomic, agentRunId, results } })
        return tx(async (client) => {
          await assertJournalAvailablePg(client, context)
          const refs = new Map<string, string>()
          const createdModules: Array<{ id: string; name: string; position: number; description: string | null }> = []
          const resolveOperation = (operation: BatchItemCreateOperation) => {
            const parentId = operation.parentRef ? refs.get(operation.parentRef) : operation.parentId
            if (operation.parentRef && !parentId) throw new Error('RELATION_OUT_OF_SCOPE')
            if (operation.ref && refs.has(operation.ref)) throw new Error('VALIDATION_ERROR')
            return { ...operation, parentId: parentId ?? null }
          }
          const results: Array<{ ok: boolean; data?: BatchItemCreateResult; code?: string }> = []

          if (options.atomic) {
            for (let index = 0; index < operations.length; index += 1) {
              const operation = operations[index]!
              const moduleCreates: typeof createdModules = []
              try {
                const resolved = resolveOperation(operation)
                const data = await createBatchItemInsideTx(client, context, projectId, resolved, moduleCreates)
                if (operation.ref) refs.set(operation.ref, data.id)
                createdModules.push(...moduleCreates)
                results.push({ ok: true, data })
              } catch (error) {
                const reason = error instanceof Error ? error.message : 'INTERNAL_ERROR'
                throw new Error(`BATCH_ITEM:${index}:${reason}`)
              }
            }
          } else {
            for (let index = 0; index < operations.length; index += 1) {
              const operation = operations[index]!
              const savepoint = `batch_op_${index}`
              await client.query(`SAVEPOINT ${savepoint}`)
              const moduleCreates: typeof createdModules = []
              try {
                const resolved = resolveOperation(operation)
                const data = await createBatchItemInsideTx(client, context, projectId, resolved, moduleCreates)
                if (operation.ref) refs.set(operation.ref, data.id)
                createdModules.push(...moduleCreates)
                results.push({ ok: true, data })
                await client.query(`RELEASE SAVEPOINT ${savepoint}`)
              } catch (error) {
                await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`)
                await client.query(`RELEASE SAVEPOINT ${savepoint}`)
                const code = error instanceof Error && ['VALIDATION_ERROR', 'RELATION_OUT_OF_SCOPE', 'HIERARCHY_REQUIRED'].includes(error.message)
                  ? error.message
                  : 'INTERNAL_ERROR'
                results.push({ ok: false, code })
              }
            }
          }

          const operationId = await reserveJournalPg(client, context, envelope(results, options.atomic))
          const okIds = results.filter(entry => entry.ok && entry.data).map(entry => entry.data!.id)
          if (okIds.length) {
            await appendDomainEventPg(client, { tenantId: context.tenantId, projectId, type: DOMAIN_EVENT_TYPES.itemCreated, payload: { itemIds: okIds }, operationId })
          }
          return { atomic: options.atomic, agentRunId, results, createdModules }
        })
      },

      // Card T28 — cópia atômica e idempotente de estrutura como modelo novo.
      // [TENANT] leitura/escrita restritas ao tenant/projeto do plano.
      // [DB-SWAP] uma transação cobre itens, relações, checklists/passos e links.
      async duplicateStructure(context, plan) {
        return tx(async (client) => {
          await assertJournalAvailablePg(client, context)
          const tenantId = context.tenantId
          const projectId = plan.projectId
          const projectRow = (await client.query('SELECT board_mode, simple_story_id FROM projects WHERE tenant_id = $1 AND id = $2', [tenantId, projectId])).rows[0] as { board_mode: 'SIMPLE' | 'HIERARCHICAL'; simple_story_id: string | null } | undefined
          if (!projectRow) throw new StructureDuplicationError('PROJECT_NOT_FOUND')

          const subtree = (await client.query(`
            WITH RECURSIVE subtree(id, depth) AS (
              SELECT id, 0 FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3
              UNION ALL
              SELECT child.id, subtree.depth + 1 FROM items AS child
              INNER JOIN subtree ON child.parent_id = subtree.id
              WHERE child.tenant_id = $1 AND child.project_id = $2 AND subtree.depth <= 50
            )
            SELECT items.* FROM subtree INNER JOIN items ON items.tenant_id = $1 AND items.project_id = $2 AND items.id = subtree.id
            ORDER BY subtree.depth, subtree.id`, [tenantId, projectId, plan.sourceRootId])).rows as PgRow[]
          if (subtree.length === 0) throw new StructureDuplicationError('SOURCE_NOT_FOUND')
          const byId = new Map(subtree.map(row => [row.id as string, row]))
          const sourceIds = plan.items.map(item => item.sourceId)
          for (const id of sourceIds) if (!byId.has(id)) throw new StructureDuplicationError('DUPLICATION_SOURCE_CHANGED')

          const checklistFacts: SourceChecklistFact[] = []
          if (sourceIds.length) {
            const lists = (await client.query('SELECT id, item_id, name, position FROM checklists WHERE tenant_id = $1 AND item_id = ANY($2::text[])', [tenantId, sourceIds])).rows as PgRow[]
            for (const list of lists) {
              const steps = (await client.query('SELECT text, checked, position, description FROM checklist_items WHERE tenant_id = $1 AND checklist_id = $2 ORDER BY position, id', [tenantId, list.id])).rows as PgRow[]
              checklistFacts.push({ itemId: list.item_id as string, name: list.name as string, position: Number(list.position), steps: steps.map(step => ({ text: step.text as string, checked: step.checked === true, position: Number(step.position), description: step.description as string | null })) })
            }
          }
          const linkFacts: SourceLinkFact[] = plan.policies.links === 'COPY' && sourceIds.length
            ? ((await client.query('SELECT item_id, name, url, description FROM item_links WHERE tenant_id = $1 AND item_id = ANY($2::text[])', [tenantId, sourceIds])).rows as PgRow[]).map(link => ({ itemId: link.item_id as string, name: link.name as string, url: link.url as string, description: link.description as string | null }))
            : []
          const facts: SourceFacts = { items: sourceIds.map(id => factsFromPgItemRow(byId.get(id)!)), checklists: checklistFacts, links: linkFacts }
          if (fingerprintSource(facts) !== plan.fingerprint) throw new StructureDuplicationError('DUPLICATION_SOURCE_CHANGED')

          const sourceRoot = byId.get(plan.sourceRootId)!
          const destinationRow = plan.destinationParentId
            ? ((await client.query('SELECT id, type, title, ancestry_path FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3', [tenantId, projectId, plan.destinationParentId])).rows[0] as PgRow | undefined) ?? null
            : null
          validateDuplicationDestination({
            project: { boardMode: projectRow.board_mode, simpleStoryId: projectRow.simple_story_id },
            sourceRoot: { id: sourceRoot.id as string, type: sourceRoot.type as ItemRecord['type'] },
            destinationParent: destinationRow ? { id: destinationRow.id as string, type: destinationRow.type as ItemRecord['type'] } as ItemRecord : null,
          })

          const firstColumn = (await client.query('SELECT id FROM columns WHERE tenant_id = $1 AND project_id = $2 ORDER BY position LIMIT 1', [tenantId, projectId])).rows[0] as { id: string } | undefined
          const columnId = firstColumn?.id ?? null
          const now = new Date().toISOString()
          const map = new Map<string, string>()
          const createdItemIds: string[] = []
          let createdChecklistCount = 0
          let createdStepCount = 0
          let createdLinkCount = 0

          for (const planItem of plan.items) {
            const newId = generateId()
            map.set(planItem.sourceId, newId)
            const parentCopyId = planItem.parentSourceId ? (map.get(planItem.parentSourceId) ?? plan.destinationParentId) : plan.destinationParentId
            let ancestryPath: Array<{ id: string; title: string; type: string }> = []
            if (parentCopyId) {
              const parent = (await client.query('SELECT id, type, title, ancestry_path FROM items WHERE tenant_id = $1 AND project_id = $2 AND id = $3', [tenantId, projectId, parentCopyId])).rows[0] as PgRow | undefined
              if (parent) ancestryPath = [...(JSON.parse(parent.ancestry_path as string) as Array<{ id: string; title: string; type: string }>), { id: parent.id as string, title: parent.title as string, type: parent.type as string }]
            }
            const sequenceCode = await nextBatchSequenceCodePg(client, tenantId, projectId, planItem.type)
            await client.query(
              `INSERT INTO items (id, tenant_id, project_id, type, sequence_code, parent_id, module_id, column_id, ancestry_path, title, description, persona, goal, benefit,
                 acceptance_criteria, notes, status, priority, points, assignee_id, author_id, version_id, icon, color, cost_center_id, position, created_at, updated_at)
               VALUES ($1,$2,$3,$4,$5,$6,NULL,$7,$8,$9,$10,$11,$12,$13,$14,$15,'NOT_STARTED',$16,$17,$18,$19,$20,$21,$22,$23,0,$24,$24)`,
              [newId, tenantId, projectId, planItem.type, sequenceCode, parentCopyId, columnId, JSON.stringify(ancestryPath), planItem.title, planItem.description,
                planItem.persona, planItem.goal, planItem.benefit, planItem.acceptanceCriteria, planItem.notes, planItem.priority, planItem.points, planItem.assigneeId,
                context.actorUserId, planItem.versionId, planItem.icon, planItem.color, planItem.costCenterId, now],
            )
            await replaceItemSprintsPg(client, tenantId, projectId, newId, planItem.sprintIds)
            if (planItem.tagIds.length) {
              await client.query('DELETE FROM item_tags WHERE tenant_id = $1 AND item_id = $2', [tenantId, newId])
              await client.query(`INSERT INTO item_tags (tenant_id, item_id, tag_id)
                SELECT $1, $2, tag_id FROM unnest($3::text[]) AS tag_id
                WHERE EXISTS (SELECT 1 FROM tags WHERE tenant_id = $1 AND project_id = $4 AND id = tag_id)
                ON CONFLICT DO NOTHING`, [tenantId, newId, [...new Set(planItem.tagIds)], projectId])
            }
            for (const checklist of planItem.checklists) {
              const checklistId = generateId()
              await client.query('INSERT INTO checklists (id, tenant_id, item_id, name, position, created_at) VALUES ($1,$2,$3,$4,$5,$6)', [checklistId, tenantId, newId, checklist.name, createdChecklistCount, now])
              createdChecklistCount += 1
              for (const [index, step] of checklist.steps.entries()) {
                await client.query(`INSERT INTO checklist_items (id, tenant_id, checklist_id, text, checked, position, due_date, assignee_id, description)
                  VALUES ($1,$2,$3,$4,false,$5,NULL,$6,$7)`, [generateId(), tenantId, checklistId, step.text, index, step.assigneeId, step.description])
                createdStepCount += 1
              }
            }
            for (const link of planItem.links) {
              await client.query('INSERT INTO item_links (id, tenant_id, project_id, item_id, name, url, description, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)',
                [generateId(), tenantId, projectId, newId, link.name, link.url, link.description, now])
              createdLinkCount += 1
            }
            await recordItemEvent(client, context, { projectId, itemId: newId, eventType: 'ITEM_CREATED', correlationId: newId, after: await readItemSnapshot(client, tenantId, projectId, newId) })
            createdItemIds.push(newId)
          }

          if (destinationRow) {
            const before = await readItemSnapshot(client, tenantId, projectId, destinationRow.id as string)
            if (before?.isLeaf) await recordItemEvent(client, context, { projectId, itemId: destinationRow.id as string, eventType: 'LEAF_CHANGED', before, after: { ...before, isLeaf: false } })
          }

          const result: StructureDuplicationResult = {
            planVersion: 1,
            sourceRootId: plan.sourceRootId,
            rootCopyId: map.get(plan.sourceRootId) ?? createdItemIds[0] ?? '',
            createdItemIds,
            itemMap: [...map.entries()].map(([sourceId, copyId]) => ({ sourceId, copyId })),
            createdChecklistCount,
            createdStepCount,
            createdLinkCount,
            effectsPending: false,
          }
          const operationId = await reserveJournalPg(client, context, JSON.stringify({ status: 200, body: result }))
          await appendDomainEventPg(client, { tenantId, projectId, type: DOMAIN_EVENT_TYPES.itemCreated, payload: { itemIds: createdItemIds, parentId: plan.destinationParentId ?? null }, correlationId: result.rootCopyId, operationId })
          return result
        })
      },

      // Card T27 — carry-over revisável + fechamento atômico da origem.
      // [TENANT] sprints/ciclos/vínculos restritos ao tenant/projeto do plano.
      // [DB-SWAP] transação única com serialização implícita da linha de origem.
      async applySprintTransition(context, plan) {
        return tx(async (client) => {
          await assertJournalAvailablePg(client, context)
          const tenantId = context.tenantId
          const projectId = plan.projectId
          const source = (await client.query('SELECT id, status FROM sprints WHERE tenant_id = $1 AND project_id = $2 AND id = $3', [tenantId, projectId, plan.sourceSprintId])).rows[0] as { id: string; status: string } | undefined
          if (!source || source.status !== 'OPEN') throw new Error('SOURCE_NOT_OPEN')
          const cycle = (await client.query('SELECT id FROM sprint_cycles WHERE tenant_id = $1 AND project_id = $2 AND sprint_id = $3 AND ended_at IS NULL', [tenantId, projectId, plan.sourceSprintId])).rows[0] as { id: string } | undefined
          if (!cycle || cycle.id !== plan.sourceCycleId) throw new Error('SOURCE_CYCLE_CHANGED')
          const destination = (await client.query('SELECT id, status FROM sprints WHERE tenant_id = $1 AND project_id = $2 AND id = $3', [tenantId, projectId, plan.destinationSprintId])).rows[0] as { id: string; status: string } | undefined
          if (!destination) throw new Error('DESTINATION_NOT_FOUND')
          if (destination.status === 'CLOSED') throw new Error('DESTINATION_CLOSED')

          const candidateRows = (await client.query(`
            SELECT i.id, i.updated_at AS revision, i.status, i.points,
              COALESCE((SELECT string_agg(s.sprint_id, ',' ORDER BY s.sprint_id) FROM item_sprints s WHERE s.tenant_id = i.tenant_id AND s.item_id = i.id), '') AS sprint_ids
            FROM items i
            WHERE i.tenant_id = $1 AND i.project_id = $2
              AND i.type IN ('TASK', 'BUG', 'EXTERNAL') AND i.status IN ('NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IN_HOMOLOGATION', 'BLOCKED')
              AND NOT EXISTS (SELECT 1 FROM items child WHERE child.tenant_id = i.tenant_id AND child.project_id = i.project_id AND child.parent_id = i.id)
              AND EXISTS (SELECT 1 FROM item_sprints link WHERE link.tenant_id = i.tenant_id AND link.item_id = i.id AND link.sprint_id = $3)
            ORDER BY i.id`, [tenantId, projectId, plan.sourceSprintId])).rows as PgRow[]
          const candidates: SprintTransitionCandidate[] = candidateRows.map(row => ({
            itemId: row.id as string, revision: row.revision as string, status: row.status as SprintTransitionCandidate['status'],
            points: row.points as number | null, sprintIds: row.sprint_ids ? String(row.sprint_ids).split(',').sort() : [],
          }))
          const fingerprint = fingerprintTransition({
            sourceSprintId: plan.sourceSprintId, sourceCycleId: plan.sourceCycleId, sourceRevision: source.status,
            destinationSprintId: plan.destinationSprintId, destinationStatus: destination.status as SprintTransitionResult['destinationStatus'], candidates,
          })
          if (fingerprint !== plan.fingerprint) throw new Error('TRANSITION_SOURCE_CHANGED')

          const now = new Date().toISOString()
          const appliedItemIds: string[] = []
          for (const candidate of plan.candidates) {
            const before = await readItemSnapshot(client, tenantId, projectId, candidate.itemId)
            // Acréscimo aditivo: preserva origem e demais vínculos, sem duplicar.
            await client.query(`INSERT INTO item_sprints (tenant_id, item_id, sprint_id)
              SELECT $1, $2, $3 WHERE NOT EXISTS (SELECT 1 FROM item_sprints WHERE tenant_id = $1 AND item_id = $2 AND sprint_id = $3)`,
              [tenantId, candidate.itemId, plan.destinationSprintId])
            const after = await readItemSnapshot(client, tenantId, projectId, candidate.itemId)
            if (before && after) await recordItemEvent(client, context, { projectId, itemId: candidate.itemId, eventType: 'SPRINT_CHANGED', before, after })
            appliedItemIds.push(candidate.itemId)
          }
          await client.query("UPDATE sprints SET status = 'CLOSED' WHERE tenant_id = $1 AND project_id = $2 AND id = $3", [tenantId, projectId, plan.sourceSprintId])
          await client.query("UPDATE sprint_cycles SET ended_at = $1, end_reason = 'CLOSED' WHERE tenant_id = $2 AND project_id = $3 AND sprint_id = $4 AND ended_at IS NULL", [now, tenantId, projectId, plan.sourceSprintId])

          const result: SprintTransitionResult = {
            planVersion: 1, sourceSprintId: plan.sourceSprintId, destinationSprintId: plan.destinationSprintId,
            appliedItemIds, closedCycleId: plan.sourceCycleId, sourceStatus: 'CLOSED',
            destinationStatus: destination.status as SprintTransitionResult['destinationStatus'], effectsPending: false,
          }
          const operationId = await reserveJournalPg(client, context, JSON.stringify({ status: 200, body: result }))
          await appendDomainEventPg(client, { tenantId, projectId, type: 'SPRINT_CHANGED', payload: { action: 'closed', sprintId: plan.sourceSprintId, carriedTo: plan.destinationSprintId, itemIds: appliedItemIds }, operationId })
          return result
        })
      },
    },
  }
}

function factsFromPgItemRow(row: PgRow): SourceFacts['items'][number] {
  return {
    id: row.id as string, parentId: row.parent_id as string | null, type: row.type as ItemRecord['type'],
    title: row.title as string, description: row.description as string | null, persona: row.persona as string | null,
    goal: row.goal as string | null, benefit: row.benefit as string | null, acceptanceCriteria: row.acceptance_criteria as string | null,
    notes: row.notes as string | null, priority: row.priority as ItemRecord['priority'], points: row.points as number | null,
    icon: row.icon as string | null, color: row.color as string | null, costCenterId: row.cost_center_id as string | null,
    versionId: row.version_id as string | null, assigneeId: row.assignee_id as string | null, status: row.status as ItemRecord['status'],
  }
}
