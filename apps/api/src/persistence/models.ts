/** Modelos internos de persistência; não expõem tabelas nem tipos Drizzle. */
import type { AssistantApprovalStatus, AssistantEventType, AssistantRunStatus } from '@azy-board/assistant-contracts'
import type { ActivityActorType, ActivitySource, BoardMode, ColumnBaseStatus, GlobalGroup, ItemDependencyType, ItemType, MemberRole, Priority, SprintStatus, StatusMappingMode, TaskStatus } from '@azy-board/domain'
import type { CardOpenMode, KeyboardShortcutsPreference, Language, LightShellTheme, Theme } from '@azy-board/ui-contracts'

export interface PersistenceContext {
  tenantId: string
  actorUserId: string | null
  actorKind: 'USER' | 'SYSTEM'
  globalGroup?: GlobalGroup | null
}

/** Metadados imutáveis da mutação que o adapter deve preservar em logs/eventos. */
export interface MutationMetadata {
  origin: string
  correlationId?: string | null
  actorType: ActivityActorType
  actorSource: ActivitySource
  actorLabel: string | null
  activity?: string
}

export interface MutationContext extends PersistenceContext {
  mutation: MutationMetadata
  /**
   * [T38] Journal idempotente transacional. Quando presente, o comando reserva
   * a chave, grava a resposta/estado e os efeitos no MESMO commit. Ausente =
   * pedido sem chave: os efeitos continuam atômicos, mas sem replay/dedup.
   */
  idempotency?: CommandIdempotency
  /**
   * [T38] Eventos de domínio gravados na MESMA transação do comando. O payload
   * é mínimo (delta factual ou invalidação); a sequência durável é alocada pelo
   * adapter no commit e publicada pelo dispatcher após o commit.
   */
  domainEvents?: CommandDomainEvent[]
}

export interface CommandDomainEvent {
  type: string
  payload: unknown
  operationId?: string | null
  correlationId?: string | null
  schemaVersion?: number
}

export type IdempotencyStatus = 'PENDING' | 'COMMITTED'

/** Chave versionada do journal: namespace + escopo explícito de projeto + chave. */
export interface CommandIdempotency {
  /** Namespace do comando versionado (ex.: `create_item.v1`). */
  namespace: string
  /** Id do projeto ou sentinela (ex.: `__global__`) para operação sem projeto. */
  projectScope: string
  key: string
  payloadHash: string
  expiresAt: string
}

export interface UserCredentialRecord {
  id: string
  tenantId: string
  email: string
  passwordHash: string
  name: string
  globalGroup: GlobalGroup
  avatarUrl: string | null
  theme: Theme
  lightShellTheme: LightShellTheme
  language: Language
  autoThemeByTime: boolean
  // Ciclo de vida da conta: status, último login humano e corte de sessões antigas.
  isActive: boolean
  lastLoginAt: string | null
  sessionsInvalidatedAt: string | null
  // P2 — preferências no servidor; `keyboardShortcuts.keys` guarda só overrides.
  cardOpenMode: CardOpenMode
  keyboardShortcuts: KeyboardShortcutsPreference
  // Card T45 — identidade externa vinculada (nullable para usuários locais).
  externalIdp?: 'MICROSOFT' | 'GOOGLE' | null
  externalSubject?: string | null
}

export type PublicUserRecord = Omit<UserCredentialRecord, 'passwordHash' | 'sessionsInvalidatedAt'>

export interface PresenceUserRecord {
  id: string
  name: string
  avatarUrl: string | null
}

export interface TenantRecord {
  id: string
  name: string
  slug: string
  createdAt: string
}

export interface ApiKeyRecord {
  id: string
  tenantId: string
  ownerId: string
  name: string
  keyHash: string
  aiModelName: string | null
  projectScope: string | null
  permissionScope: string | null
  expiresAt: string | null
  revokedAt: string | null
  createdAt: string
  lastUsedAt: string | null
}

export interface ApiKeyListRecord {
  id: string
  name: string
  aiModelName: string | null
  createdAt: string
  lastUsedAt: string | null
}

export interface LoginAttemptCounts {
  ipCount: number
  ipOldest: string | null
  identityFailureCount: number
  identityFailureOldest: string | null
}

export interface ProjectRecord {
  id: string
  tenantId: string
  name: string
  description: string | null
  boardMode: BoardMode
  simpleStoryId: string | null
  hideModules: boolean
  hideEpics: boolean
  managerUserId: string | null
  isRestricted: boolean
  isHidden: boolean
  isArchived: boolean
  advancedChecklists: boolean
  /** Mapeamento status → coluna: LEGACY (1 status por coluna) ou MAPPED (N status por coluna). */
  statusMappingMode: StatusMappingMode
  startDate: string | null
  plannedEndDate: string | null
  plannedPoints: number | null
  plannedHours: number | null
  scope: string | null
  icon: string | null
  color: string | null
  createdAt: string
}

/** Agregado de folhas por projeto/coluna para o progresso da listagem de projetos. */
export interface ProjectProgressAggregateRow {
  projectId: string
  columnId: string | null
  columnBaseStatus: ColumnBaseStatus | null
  columnPosition: number | null
  columnProgressWeight: number | null
  status: TaskStatus
  count: number
}

export interface ColumnRecord {
  id: string
  tenantId: string
  projectId: string
  name: string
  baseStatus: ColumnBaseStatus
  /** Peso de avanço explícito (0–100); nulo = derivado do status base e da posição. */
  progressWeight: number | null
  /** Status aceitos no modo MAPPED (o primeiro é o padrão); nulo = coluna clássica. */
  statuses: ColumnBaseStatus[] | null
  position: number
}

export interface ModuleRecord {
  id: string
  tenantId: string
  projectId: string
  name: string
  description: string | null
  position: number
}

export interface SquadRecord {
  id: string
  tenantId: string
  projectId: string
  name: string
  createdAt: string
}

export interface SquadSummaryRecord extends SquadRecord {
  memberCount: number
}

export interface ProjectMemberDetails {
  userId: string
  role: MemberRole
  squadId: string | null
  squadName: string | null
  name: string
  email: string
  avatarUrl: string | null
}

/**
 * change member-batch-add-grid — candidato a membro do projeto: usuário do tenant
 * cruzado com a membership do projeto. `isMember` continua exposto para quem pede a
 * listagem completa (sem `eligibleOnly`).
 */
export interface MemberCandidateRecord {
  id: string
  name: string
  email: string
  avatarUrl: string | null
  globalGroup: GlobalGroup
  isMember: boolean
}

/**
 * Filtro e paginação da listagem de candidatos. A busca (`q`) e o recorte de elegíveis
 * (`eligibleOnly`) são resolvidos na consulta, nunca cruzando listas inteiras em memória.
 */
export interface MemberCandidateQuery {
  q?: string | null
  eligibleOnly?: boolean
  limit: number
  offset: number
}

export interface MemberCandidatePage {
  items: MemberCandidateRecord[]
  total: number
}

export interface CostCenterRecord {
  id: string
  tenantId: string
  projectId: string
  code: string
  description: string | null
  sortOrder: number
  createdAt: string
}

export interface ProjectVersionRecord {
  id: string
  tenantId: string
  projectId: string
  name: string
  releaseDate: string | null
  description: string | null
  status: 'PLANNED' | 'IN_DEV' | 'RELEASED' | 'CANCELLED'
  position: number
  createdAt: string
}

export interface ItemRelationLinkRecord {
  itemId: string
  relatedId: string
}

export interface BatchUpdateReadSnapshot {
  project: { id: string; boardMode: BoardMode; simpleStoryId: string | null; statusMappingMode: StatusMappingMode }
  items: ItemRecord[]
  modules: Array<Pick<ModuleRecord, 'id' | 'name'>>
  sprints: Array<Pick<SprintRecord, 'id' | 'name' | 'status'>>
  versions: Array<Pick<ProjectVersionRecord, 'id' | 'name' | 'status'>>
  columns: Array<Pick<ColumnRecord, 'id' | 'name' | 'baseStatus' | 'statuses' | 'position'>>
  costCenters: Array<Pick<CostCenterRecord, 'id' | 'code' | 'sortOrder'>>
  tags: Array<Pick<TagRecord, 'id' | 'name'>>
  memberships: Array<Pick<MembershipRecord, 'userId'>>
  users: Array<Pick<PublicUserRecord, 'id' | 'name' | 'email'>>
  sprintLinks: ItemRelationLinkRecord[]
  tagLinks: ItemRelationLinkRecord[]
}

/** Captura de leitura para T26; não reutiliza o journal T38 de mutações. */
export interface PlanningGapSnapshotItemRecord {
  itemId: string
  revision: string
  type: ItemType
  status: TaskStatus
  isLeaf: boolean
  dueDate: string | null
  points: number | null
  sprintIds: string[]
  versionId: string | null
  assigneeId: string | null
  assigneeApiKeyId: string | null
  title: string
  columnId: string | null
  parentId: string | null
  moduleId: string | null
  sequenceCode: string | null
  position: number
}

export interface PlanningGapSnapshotRecord {
  resultId: string
  tenantId: string
  projectId: string
  actorUserId: string
  capturedAt: string
  expiresAt: string
  referenceDate: string | null
  timeZone: string | null
  scopeJson: string
  expressionJson: string
  items: PlanningGapSnapshotItemRecord[]
  totalDistinct: number
  groups: Array<{ field: 'dueDate' | 'points' | 'sprint' | 'version' | 'assignee'; count: number; overlapping: true }>
  exclusiveCombinations: Array<{ fields: string[]; count: number }>
}

// Card T28 — plano de duplicação de estrutura de trabalho como modelo novo.
export type DuplicationAssignablePolicy =
  | { mode: 'CLEAR' }
  | { mode: 'COPY' }
  | { mode: 'SET'; userId: string }
export type DuplicationSprintPolicy =
  | { mode: 'CLEAR' }
  | { mode: 'COPY' }
  | { mode: 'SET'; sprintIds: string[] }
export type DuplicationVersionPolicy =
  | { mode: 'CLEAR' }
  | { mode: 'COPY' }
  | { mode: 'SET'; versionId: string | null }
export interface StructureDuplicationPolicy {
  points: 'CLEAR' | 'COPY'
  assignee: DuplicationAssignablePolicy
  sprint: DuplicationSprintPolicy
  version: DuplicationVersionPolicy
  links: 'EXCLUDE' | 'COPY'
  attachments: 'EXCLUDE'
}
export interface StructureDuplicationChecklistStep {
  text: string
  description: string | null
  // Responsável do passo copiado apenas sob advancedChecklists e política COPY.
  assigneeId: string | null
}
export interface StructureDuplicationChecklist {
  name: string
  steps: StructureDuplicationChecklistStep[]
}
export interface StructureDuplicationLink {
  name: string
  url: string
  description: string | null
}
export interface StructureDuplicationPlanItem {
  sourceId: string
  parentSourceId: string | null
  type: ItemType
  title: string
  description: string | null
  persona: string | null
  goal: string | null
  benefit: string | null
  acceptanceCriteria: string | null
  notes: string | null
  priority: Priority
  points: number | null
  icon: string | null
  color: string | null
  costCenterId: string | null
  tagIds: string[]
  sprintIds: string[]
  versionId: string | null
  assigneeId: string | null
  assigneeApiKeyId: string | null
  checklists: StructureDuplicationChecklist[]
  links: StructureDuplicationLink[]
}
export interface StructureDuplicationPlan {
  planVersion: 1
  projectId: string
  sourceRootId: string
  sourceRootType: ItemType
  destinationParentId: string | null
  destinationMode: 'SIMPLE' | 'HIERARCHICAL'
  hierarchy: 'STORY' | 'SUBTREE'
  policies: StructureDuplicationPolicy
  fingerprint: string
  items: StructureDuplicationPlanItem[]
  totalSteps: number
  excluded: { attachments: number; hours: number; history: true }
}
export interface StructureDuplicationResult {
  planVersion: 1
  sourceRootId: string
  rootCopyId: string
  createdItemIds: string[]
  itemMap: Array<{ sourceId: string; copyId: string }>
  createdChecklistCount: number
  createdStepCount: number
  createdLinkCount: number
  effectsPending: boolean
}

// Card T27 — plano e resultado da transição revisável de sprint.
export interface SprintTransitionCandidate {
  itemId: string
  revision: string
  status: TaskStatus
  points: number | null
  sprintIds: string[]
}
export interface SprintTransitionPlan {
  planVersion: 1
  projectId: string
  sourceSprintId: string
  sourceSprintName: string
  sourceCycleId: string
  sourceRevision: string
  destinationSprintId: string
  destinationSprintName: string
  destinationStatus: SprintStatus
  candidates: SprintTransitionCandidate[]
  excluded: { done: number; cancelled: number; archived: number; aggregators: number }
  knownPoints: number
  unknownPointsCount: number
  totalCandidates: number
  fingerprint: string
}
export interface SprintTransitionResult {
  planVersion: 1
  sourceSprintId: string
  destinationSprintId: string
  appliedItemIds: string[]
  closedCycleId: string
  sourceStatus: 'CLOSED'
  destinationStatus: SprintStatus
  effectsPending: boolean
}

export type PlanningGapQueryOperator = 'ALL' | 'ANY' | 'IS_EMPTY' | 'IS_NOT_EMPTY' | 'EQ' | 'LT' | 'LTE' | 'GT' | 'GTE'
export interface PlanningGapQueryNode {
  field: 'dueDate' | 'points' | 'sprint' | 'version' | 'assignee' | null
  operator: PlanningGapQueryOperator
  value: string | number | null
  conditions: PlanningGapQueryNode[] | null
}
export interface PlanningGapQueryRequest {
  projectId: string
  scope: { types?: ItemType[] | null; statuses?: TaskStatus[] | null; moduleId?: string | null; assignee?: string | null; includeArchived?: boolean | null } | null
  where: PlanningGapQueryNode
  limit: number
  cursor?: string | null
  resultId?: string | null
  referenceDate?: string | null
  timeZone?: string | null
}

export interface MembershipRecord {
  id: string
  tenantId: string
  projectId: string
  userId: string
  squadId: string | null
  role: MemberRole
  createdAt: string
}

export interface ItemRecord {
  id: string
  tenantId: string
  projectId: string
  type: ItemType
  sequenceCode: string | null
  parentId: string | null
  moduleId: string | null
  columnId: string | null
  ancestryPath: string
  title: string
  description: string | null
  persona: string | null
  goal: string | null
  benefit: string | null
  acceptanceCriteria: string | null
  notes: string | null
  status: TaskStatus
  statusBeforeArchive: Exclude<TaskStatus, 'ARCHIVED'> | null
  costCenterId: string | null
  priority: Priority
  points: number | null
  tokensInput: number | null
  tokensOutput: number | null
  assigneeId: string | null
  assigneeApiKeyId: string | null
  blockedReason: string | null
  position: number
  startDate: string | null
  dueDate: string | null
  // Metadados de rastreio do tracker: chave externa informativa, responsável
  // sem conta e datas realizadas.
  externalSource: string | null
  externalRef: string | null
  assigneeLabel: string | null
  actualStartDate: string | null
  actualDueDate: string | null
  authorId: string | null
  versionId: string | null
  icon: string | null
  color: string | null
  /** Quando o item entrou em DONE (mantido por trigger no banco); null fora de DONE. */
  completedAt?: string | null
  createdAt: string
  updatedAt: string
}

export interface TagRecord {
  id: string
  tenantId: string
  projectId: string
  name: string
  color: string
}

export interface ItemWithRelationsRecord extends ItemRecord {
  itemTags: Array<{ tag: TagRecord }>
  itemSprints: Array<{ sprintId: string }>
  assignee: { id: string; name: string; avatarUrl: string | null } | null
  assigneeApiKey: { id: string; name: string; aiModelName: string | null } | null
  author: { id: string; name: string; avatarUrl: string | null } | null
  version: { id: string; name: string; status: string } | null
}

export interface SprintRecord {
  id: string
  tenantId: string
  projectId: string
  name: string
  status: SprintStatus
  startDate: string
  endDate: string
  createdAt: string
}

export interface AttachmentRecord {
  id: string
  tenantId: string
  itemId: string
  fileName: string
  originalName: string
  mimeType: string
  sizeBytes: number
  storagePath: string
  storageProvider: 'local' | 's3'
  /** Nome amigável de exibição (T10); default materializado = originalName no upload. */
  label: string | null
  /** Data de referência do documento (ISO YYYY-MM-DD); default = data do upload. */
  referenceDate: string | null
  /** Descrição em Markdown canônico. */
  description: string | null
  createdAt: string
}

export interface ItemLinkRecord {
  id: string
  tenantId: string
  projectId: string
  itemId: string
  name: string
  url: string
  description: string | null
  createdAt: string
  updatedAt: string
}

export type NewItemLinkRecord = Pick<ItemLinkRecord, 'name' | 'url'> & Partial<Pick<ItemLinkRecord, 'description'>>
export type ItemLinkPatch = Partial<Pick<ItemLinkRecord, 'name' | 'url' | 'description'>>

export interface ItemDependencyRecord {
  id: string
  tenantId: string
  projectId: string
  /** Item de origem (quem depende). */
  itemId: string
  /** Item do qual o item de origem depende. */
  dependsOnItemId: string
  /** Projeto do item dependido; null em linhas legadas (mesmo projeto). */
  dependsOnProjectId: string | null
  dependencyType: ItemDependencyType
  /** Retardo em dias; positivo = folga, negativo = antecipação. */
  lagDays: number
  createdAt: string
  updatedAt: string
}

/** Resumo do item dependido, embutido nas leituras para exibição. */
export interface ItemDependencyTargetSummary {
  id: string
  title: string
  type: ItemType
  sequenceCode: string | null
  /** Projeto do item dependido; relevante para dependências cross-project. */
  projectId: string
  projectName: string | null
}

export interface ItemDependencyWithTarget extends ItemDependencyRecord {
  dependsOn: ItemDependencyTargetSummary
}

export type NewItemDependencyRecord = Pick<ItemDependencyRecord, 'dependsOnItemId'> & Partial<Pick<ItemDependencyRecord, 'dependsOnProjectId' | 'dependencyType' | 'lagDays'>>
export type ItemDependencyPatch = Partial<Pick<ItemDependencyRecord, 'dependsOnItemId' | 'dependsOnProjectId' | 'dependencyType' | 'lagDays'>>

export interface TenantAttachmentSettingsRecord {
  tenantId: string
  enabled: boolean
  provider: 'local' | 's3'
  endpoint: string | null
  region: string | null
  bucket: string | null
  prefix: string | null
  accessKeyId: string | null
  secretCiphertext: string | null
  secretVersion: number | null
  updatedAt: string
}

export interface ChecklistItemRecord {
  id: string
  tenantId: string
  checklistId: string
  text: string
  checked: boolean
  position: number
  dueDate: string | null
  assigneeId: string | null
  description: string | null
}

export interface ChecklistRecord {
  id: string
  tenantId: string
  itemId: string
  name: string
  position: number
  createdAt: string
  items: ChecklistItemRecord[]
}

export interface ItemLogRecord {
  id: string
  tenantId: string
  itemId: string
  authorId: string | null
  type: 'auto' | 'manual'
  actorType: ActivityActorType
  actorLabel: string | null
  source: ActivitySource
  activity: string
  durationMin: number | null
  createdAt: string
  updatedAt: string
  author: { id: string; name: string; avatarUrl: string | null } | null
}

export interface CommentAuthorRecord {
  id: string
  name: string
  avatarUrl: string | null
}

export interface CommentRecord {
  id: string
  tenantId: string
  projectId: string
  itemId: string
  parentId: string | null
  authorId: string
  body: string
  createdAt: string
  updatedAt: string
  editedAt: string | null
  author: CommentAuthorRecord | null
  likesCount: number
  likedByMe: boolean
}

export interface CommentThreadRecord extends CommentRecord {
  replyCount: number
}

export interface CommentSummaryRecord {
  commentsCount: number
  repliesCount: number
  likesCount: number
}

export interface CommentPageRecord {
  data: CommentThreadRecord[]
  total: number
  page: number
  limit: number
  summary: CommentSummaryRecord
}

export interface CommentReplyPageRecord {
  data: CommentRecord[]
  total: number
  page: number
  limit: number
}

export interface CommentLikeResult {
  commentId: string
  likesCount: number
  likedByMe: boolean
}

export interface CommentNotificationTarget {
  userId: string
  email: string
  name: string
}

export interface NewCommentRecord {
  body: string
  parentId?: string | null
}

export interface CommentCreateNotification {
  authorName: string
  /** Menções válidas do comentário, já sem o autor. */
  mentions: CommentNotificationTarget[]
  /** Ids únicos de menções (sem o autor), usados para excluir seguidores duplicados. */
  mentionedUserIds: string[]
}

export interface CommentUpdateNotification {
  authorName: string
  /** Apenas menções recém-adicionadas em relação ao corpo anterior. */
  newMentions: CommentNotificationTarget[]
}

export interface ChecklistProgressRecord {
  checked: number
  total: number
}

export interface NewAttachmentRecord {
  fileName: string
  originalName: string
  mimeType: string
  sizeBytes: number
  storagePath: string
  storageProvider?: 'local' | 's3'
  label?: string | null
  referenceDate?: string | null
  description?: string | null
}

/** Patch parcial de metadados do anexo: chave ausente = não alterada; null = limpar. */
export interface AttachmentPatch {
  label?: string | null
  referenceDate?: string | null
  description?: string | null
}

export interface StoredAvatarRecord {
  mimeType: string
  sizeBytes: number
  width: number
  height: number
  contentHash: string
  data: Buffer
  updatedAt: string
}

export interface SaveAvatarRecord {
  tenantId: string
  userId: string
  mimeType: string
  width: number
  height: number
  contentHash: string
  data: Buffer
}

export interface ItemEventRecord {
  id: string
  tenantId: string
  projectId: string
  itemId: string | null
  eventType: string
  occurredAt: string
  sequence: number
  actorId: string
  origin: string
  correlationId: string
  beforeSnapshot: string | null
  afterSnapshot: string | null
}

export interface SprintCycleRecord {
  id: string
  tenantId: string
  projectId: string
  sprintId: string
  startedAt: string
  endedAt: string | null
  endReason: 'SUSPENDED' | 'CLOSED' | null
  source: 'OPENED' | 'MIGRATION'
}

export interface SprintCycleItemRecord {
  cycleId: string
  tenantId: string
  projectId: string
  itemId: string
  type: string
  isLeaf: boolean
  points: number | null
  status: string
  moduleId: string | null
  versionId: string | null
}

export interface DashboardTransitionRecord {
  id: string
  itemId: string | null
  occurredAt: string
  afterSnapshot: string | null
  beforeSnapshot: string | null
}

export interface DashboardMemberRow {
  userId: string
  squadId: string | null
  userName: string
  squadName: string | null
}

export interface DashboardPopulationFilter {
  moduleIds: string[]
  versionIds: string[]
  assigneeIds: string[]
  types: string[]
  sprintIds: string[]
  squadIds: string[]
}

export interface DashboardSnapshotAggregateRow {
  status: string
  assigneeId: string | null
  /** Coluna do item — base do avanço no dashboard (média ponderada pelo peso da coluna). */
  columnId: string | null
  count: number
  estimatedCount: number
  points: number
  donePoints: number
  overdueCount: number
  overduePoints: number
  /** Itens da linha sem nenhum responsável: sem usuário, sem API key e sem rótulo externo. */
  unassignedCount: number
  unassignedEstimatedCount: number
  unassignedPoints: number
  /** Itens da linha sem usuário do time, mas com responsável externo registrado em `assigneeLabel`. */
  labelOnlyCount: number
  labelOnlyEstimatedCount: number
  labelOnlyPoints: number
}

/**
 * População do dashboard.
 * - `WORK`: folhas de trabalho (TASK/BUG) — base de progresso, WIP, atraso e higiene.
 * - `EXTERNAL`: dependências externas (EXTERNAL), contadas à parte e fora do progresso.
 */
export type DashboardLeafPopulation = 'WORK' | 'EXTERNAL'

/** E5 — integração de entrada do Teams por projeto. */
// OAuth do MCP remoto (change mcp-oauth). Tokens e codes trafegam só como hash.
export interface OAuthClientRecord {
  id: string
  clientName: string
  redirectUris: string[]
  createdAt: string
}

export interface OAuthAuthorizationCodeRecord {
  codeHash: string
  clientId: string
  tenantId: string
  userId: string
  redirectUri: string
  codeChallenge: string
  scope: string
  resource: string
  projectId: string | null
  expiresAt: string
}

export interface OAuthGrantRecord {
  id: string
  tenantId: string
  userId: string
  clientId: string
  clientName: string
  scope: string
  resource: string
  projectId: string | null
  createdAt: string
  lastUsedAt: string | null
  revokedAt: string | null
}

export type OAuthTokenKind = 'ACCESS' | 'REFRESH'

export interface OAuthTokenRecord {
  tokenHash: string
  grantId: string
  kind: OAuthTokenKind
  expiresAt: string
  usedAt: string | null
}

export interface ProjectIntegrationRecord {
  id: string
  tenantId: string
  projectId: string
  kind: string
  publicToken: string
  teamsSecret: string
  defaultType: string
  defaultColumnId: string | null
  parentItemId: string | null
  moduleId: string | null
  enabled: boolean
  createdBy: string | null
  createdByEmail: string | null
  createdAt: string
  updatedAt: string
}

export interface ProjectIntegrationInput {
  teamsSecret: string
  createdByEmail?: string | null
  defaultType?: string
  defaultColumnId?: string | null
  parentItemId?: string | null
  moduleId?: string | null
  enabled?: boolean
}

export type IntegrationMessageStatus = 'CREATED' | 'IGNORED' | 'ERROR'

export interface IntegrationMessageRecord {
  id: string
  integrationId: string
  tenantId: string
  projectId: string
  teamsMessageId: string
  status: IntegrationMessageStatus
  itemId: string | null
  error: string | null
  createdAt: string
}

export interface DashboardLeafItemPageOptions {
  limit: number
  afterId?: string
  statuses?: string[]
  overdue?: { asOf: string; match: boolean }
}

export interface DashboardAgingDetailItem extends ItemRecord {
  startedAt: string
  minimumKnown: boolean
}

export interface DashboardDimensionSnapshotRecord {
  metricDate: string
  moduleKey: string
  versionKey: string
  sprintSetHash: string
  sprintIdsJson: string
  type: string
  total: number
  done: number
  points: number
  donePoints: number
  tokensInput: number
  tokensOutput: number
  doneTokensInput: number
  doneTokensOutput: number
}

// T80 — dimensões suportadas nos recortes de tokens do Dashboard.
export type DashboardTokenGroupBy = 'status' | 'type' | 'moduleId' | 'versionId' | 'sprintId' | 'assigneeId' | 'squadId'

export interface DashboardTokenGroupRow {
  key: string | null
  tokensInput: number
  tokensOutput: number
  doneTokensInput: number
  doneTokensOutput: number
  count: number
}

export interface DashboardDimensionProjectionMeta {
  projectionVersion: number
  status: 'BUILDING' | 'READY' | 'FAILED'
  lastSequence: number
  targetSequence: number | null
}

export interface DashboardHoursFilter {
  from?: string
  to?: string
  sprintId?: string
  authorId?: string
  squadId?: string
  moduleIds: string[]
  versionIds: string[]
  types: string[]
}

export interface DashboardHoursRow {
  id: string
  authorId: string | null
  authorName: string | null
  squadName: string | null
  itemId: string
  versionId: string | null
  moduleId: string | null
  durationMin: number | null
  createdAt: string
}

export interface DashboardHoursAuthorRow {
  authorId: string | null
  authorName: string | null
  squadName: string | null
  totalMinutes: number
}

export interface StorageCleanupJobRecord {
  id: string
  tenantId: string
  storagePath: string
  resourceType: 'ATTACHMENT'
  status: 'PENDING' | 'DONE' | 'FAILED'
  attempts: number
  lastError: string | null
  availableAt: string
  createdAt: string
  updatedAt: string
  completedAt: string | null
}

export interface AgentRunRecord {
  id: string
  tenantId: string
  conversationId: string
  userId: string
  status: AssistantRunStatus
  currentCursor: number
  createdAt: string
  expiresAt: string | null
}

export interface AgentEventRecord {
  id: string
  tenantId: string
  runId: string
  sequence: number
  eventType: AssistantEventType
  payloadJson: string
  createdAt: string
}

export interface AgentApprovalRecord {
  id: string
  tenantId: string
  runId: string
  status: AssistantApprovalStatus
  operationHash: string
  expiresAt: string
}

export interface AssistantSettingsRecord {
  tenantId: string
  enabled: boolean
  provider: 'OPENAI' | 'OPENROUTER' | null
  model: string | null
  credentialMode: 'API_KEY' | null
  credentialId: string | null
  validationStatus: 'UNVALIDATED' | 'VALID' | 'INVALID'
  validatedAt: string | null
  updatedAt: string
  requestsPerMinute: number
  maxActivePerUser: number
  maxActivePerTenant: number
  dailyBudgetMicros: number
  tenantDailyBudgetMicros: number
  maxSteps: number
  maxToolCalls: number
  maxInputTokens: number
  maxOutputTokens: number
  maxPayloadBytes: number
  timeoutMs: number
}

export interface AssistantCredentialRecord {
  id: string
  tenantId: string
  provider: 'OPENAI' | 'OPENROUTER'
  ciphertext: string
  ciphertextVersion: number
  revokedAt: string | null
}

export interface AssistantModelConfigRecord {
  id: string
  tenantId: string
  provider: 'OPENAI' | 'OPENROUTER'
  model: string
  credentialId: string
  keyPrefix: string | null
  position: number
  enabled: boolean
  validationStatus: 'UNVALIDATED' | 'VALID' | 'INVALID'
  validatedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface AssistantConversationRecord {
  id: string
  tenantId: string
  userId: string
  projectId: string | null
  title: string | null
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export interface AssistantMessageRecord {
  id: string
  tenantId: string
  conversationId: string
  userId: string | null
  role: 'USER' | 'ASSISTANT' | 'SYSTEM' | 'TOOL'
  content: string
  metadataJson: string | null
  createdAt: string
}

export interface AssistantRunDetailRecord {
  id: string
  tenantId: string
  conversationId: string
  userId: string
  status: AssistantRunStatus
  model: string | null
  currentCursor: number
  inputTokens: number | null
  outputTokens: number | null
  costMicros: number | null
  errorCode: string | null
  executionContextJson: string | null
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
  expiresAt: string | null
  // Job queue: lease/claim columns for persistent worker execution
  claimedBy: string | null
  claimExpiresAt: string | null
  attempts: number
  nextAttemptAt: string | null
  cancelRequested: boolean
  /** [T37] Geração monotônica de lease (fencing). */
  leaseGeneration: number
  /** [T37] Tentativas de recuperação desde o último checkpoint confirmado. */
  recoveryAttempts: number
}

export interface AssistantToolCallRecord {
  id: string
  tenantId: string
  runId: string
  toolName: string
  riskLevel: 'READ' | 'LOW' | 'MEDIUM' | 'HIGH' | 'DESTRUCTIVE'
  status: 'PENDING' | 'WAITING_APPROVAL' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'REJECTED' | 'CANCELLED'
  argumentsJson: string
  resultSummary: string | null
  operationHash: string | null
  idempotencyKey: string | null
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
}

export interface AssistantApprovalDetailRecord {
  id: string
  tenantId: string
  runId: string
  toolCallId: string | null
  status: AssistantApprovalStatus
  previewJson: string
  operationHash: string
  expiresAt: string
  decidedBy: string | null
  decidedAt: string | null
  createdAt: string
}

export type AssistantEventTypeName = 'RUN_CREATED' | 'RUN_STARTED' | 'TEXT_DELTA' | 'TOOL_STARTED' | 'TOOL_COMPLETED' | 'QUESTION' | 'APPROVAL_REQUIRED' | 'APPROVAL_DECIDED' | 'RUN_FAILED' | 'RUN_CANCELLED' | 'RUN_COMPLETED'

export interface AssistantEventFullRecord {
  id: string
  tenantId: string
  runId: string
  sequence: number
  eventType: string
  payloadJson: string
  createdAt: string
}

// Mapeamentos de exportação usam os contratos compartilhados de @azy-board/domain.
export type { ExportMappingField, ExportMappingInput, ExportMappingRecord } from '@azy-board/domain'

// ---------------------------------------------------------------------------
// Notificações — configurações por tenant (change notifications-module)
// ---------------------------------------------------------------------------

export interface TenantNotificationSettingsRecord {
  tenantId: string
  enabled: boolean
  queueIntervalMinutes: number
  maxAttempts: number
  batchSize: number
  businessDays: string
  businessStartMinutes: number
  businessEndMinutes: number
  digestTimeMinutes: number
  retentionDays: number
  purgeIntervalHours: number
  timezone: string
  digestItemLimit: number
  lastPurgeAt: string | null
  lastPurgeRemoved: number
  updatedAt: string
}

export interface TenantEmailSettingsRecord {
  tenantId: string
  provider: 'SMTP' | 'MICROSOFT_GRAPH' | null
  enabled: boolean
  fromAddress: string | null
  fromName: string | null
  replyTo: string | null
  smtpHost: string | null
  smtpPort: number | null
  smtpSecure: boolean
  smtpUser: string | null
  graphTenantId: string | null
  graphClientId: string | null
  graphSender: string | null
  secretCiphertext: string | null
  secretVersion: number | null
  validationStatus: 'UNVALIDATED' | 'VALID' | 'INVALID'
  validatedAt: string | null
  lastTestedAt: string | null
  pausedAt: string | null
  pauseReason: string | null
  updatedAt: string
}

export type NotificationEventStatus = 'PENDING' | 'EXPANDED' | 'FAILED'
export type NotificationActorKind = 'USER' | 'AGENT' | 'SYSTEM' | 'API_KEY'

export interface NotificationEventInput {
  projectId: string | null
  eventKey: string
  actorId: string | null
  actorKind: NotificationActorKind
  itemId: string | null
  itemTitleSnapshot: string | null
  payload: Record<string, unknown>
  occurredAt: string
  idempotencyKey: string
}

export interface NotificationEventRecord {
  id: string
  tenantId: string
  projectId: string | null
  eventKey: string
  actorId: string | null
  actorKind: NotificationActorKind
  itemId: string | null
  itemTitleSnapshot: string | null
  payloadJson: string
  occurredAt: string
  idempotencyKey: string
  status: NotificationEventStatus
  attempts: number
  lastError: string | null
  expandedAt: string | null
  createdAt: string
}

export interface NotificationPreferenceRow {
  userId: string
  eventKey: string
  enabled: boolean
  emailEnabled: boolean
  emailTiming: 'IMMEDIATE' | 'DIGEST' | 'BOTH'
}

export interface NotificationCatalogOverrideRow {
  eventKey: string
  enabled: boolean
  mandatory: boolean
  defaultEnabled: boolean
  defaultEmailEnabled: boolean
  defaultEmailTiming: 'IMMEDIATE' | 'DIGEST' | 'BOTH'
}

export interface NewNotificationRecord {
  tenantId: string
  userId: string
  eventId: string
  eventKey: string
  projectId: string | null
  itemId: string | null
  title: string
  body: string
  payloadJson: string
  reasonCode: string | null
  linkUrl: string | null
  dedupeKey: string
  expiresAt: string
  createdAt: string
}

export interface CreatedNotificationRecord {
  id: string
  userId: string
  eventId: string
}

export interface NewNotificationDeliveryRecord {
  tenantId: string
  notificationId: string
  userId: string
  nextAttemptAt: string
}

export interface NotificationItemSnapshot {
  id: string
  projectId: string
  title: string
  assigneeId: string | null
}

export interface NotificationRecord {
  id: string
  tenantId: string
  userId: string
  eventId: string
  eventKey: string
  projectId: string | null
  itemId: string | null
  title: string
  body: string
  payloadJson: string
  reasonCode: string | null
  linkUrl: string | null
  readAt: string | null
  expiresAt: string
  createdAt: string
}

export interface NotificationListQuery {
  unread?: boolean
  projectId?: string | null
  cursor?: string | null
  limit: number
  nowIso: string
  retentionCutoff: string
}

export interface NotificationPage {
  items: NotificationRecord[]
  nextCursor: string | null
  unreadCount: number
}

export interface NotificationDeliveryRecord {
  id: string
  tenantId: string
  notificationId: string
  userId: string
  channel: 'EMAIL'
  status: 'PENDING' | 'SENDING' | 'SENT' | 'FAILED' | 'DEAD_LETTER' | 'SUPPRESSED' | 'PAUSED'
  attempts: number
  nextAttemptAt: string
  leaseOwner: string | null
  leaseExpiresAt: string | null
  lastErrorCode: string | null
  lastErrorAt: string | null
  sentAt: string | null
  createdAt: string
  updatedAt: string
}

export interface NotificationDeliveryWithContent extends NotificationDeliveryRecord {
  title: string
  body: string
  linkUrl: string | null
  email: string | null
  language: string
  projectId: string | null
}

export interface NotificationDeliveryStats {
  pending: number
  sending: number
  oldestAgeSeconds: number
  deadLetters: number
}

export interface DigestUserRecord {
  userId: string
  email: string
  language: string
  timezone: string
}

export type UserInvitationStatus = 'PENDING' | 'SENT' | 'FAILED' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED'

export interface UserInvitationRecord {
  id: string
  tenantId: string
  userId: string
  email: string
  tokenHash: string
  status: UserInvitationStatus
  expiresAt: string
  sentAt: string | null
  acceptedAt: string | null
  revokedAt: string | null
  emailAttempts: number
  emailNextAttemptAt: string | null
  emailLeaseOwner: string | null
  emailLeaseExpiresAt: string | null
  lastError: string | null
  createdBy: string | null
  createdAt: string
  updatedAt: string
}

export interface UserInvitationWithUser extends UserInvitationRecord {
  userName: string
  language: string
}


export type NotificationIncidentKind = 'DELIVERY_FAILURE' | 'PROVIDER_PAUSED'
export type NotificationIncidentStatus = 'OPEN' | 'RESOLVED'

export interface NotificationIncidentRecord {
  id: string
  tenantId: string
  kind: NotificationIncidentKind
  status: NotificationIncidentStatus
  consecutiveFailures: number
  causeCode: string | null
  openedAt: string
  resolvedAt: string | null
  lastAlertAt: string | null
  alertCount: number
  createdAt: string
  updatedAt: string
}

export interface NotificationIncidentRecipient {
  userId: string
  email: string
  name: string
  language: string
}
