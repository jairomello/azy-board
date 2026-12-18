/**
 * Ports de persistência independentes de Drizzle e do dialect físico.
 * Toda operação com dados de negócio recebe tenant/ator explicitamente; o
 * lookup global por e-mail é a única exceção de escopo (identidade global).
 */
import type { AssistantApprovalStatus, AssistantRunStatus } from '@azy-board/assistant-contracts'
import type { BoardMode, ColumnBaseStatus, ExportMappingInput, ExportMappingRecord, GlobalGroup, ItemType, MemberRole, Priority, StatusMappingMode, TaskStatus } from '@azy-board/domain'
import type {
  AssistantApprovalDetailRecord,
  AssistantConversationRecord,
  AssistantCredentialRecord,
  AssistantModelConfigRecord,
  AssistantEventFullRecord,
  AssistantEventTypeName,
  AssistantMessageRecord,
  AssistantRunDetailRecord,
  AssistantSettingsRecord,
  AssistantToolCallRecord,
  ApiKeyListRecord,
  ApiKeyRecord,
  BatchUpdateReadSnapshot,
  AttachmentRecord,
  AttachmentPatch,
  ChecklistItemRecord,
  ChecklistProgressRecord,
  ChecklistRecord,
  ColumnRecord,
  CostCenterRecord,
  DashboardHoursFilter,
  DashboardHoursAuthorRow,
  DashboardHoursRow,
  DashboardAgingDetailItem,
  DashboardDimensionProjectionMeta,
  DashboardDimensionSnapshotRecord,
  DashboardLeafItemPageOptions,
  DashboardLeafPopulation,
  DashboardMemberRow,
  DashboardPopulationFilter,
  DashboardSnapshotAggregateRow,
  DashboardTokenGroupBy,
  DashboardTokenGroupRow,
  DashboardTransitionRecord,
  ProjectIntegrationRecord,
  ProjectIntegrationInput,
  OAuthClientRecord,
  OAuthAuthorizationCodeRecord,
  OAuthGrantRecord,
  OAuthTokenRecord,
  IntegrationMessageRecord,
  PlanningGapQueryRequest,
  PlanningGapSnapshotRecord,
  StructureDuplicationPlan,
  StructureDuplicationResult,
  SprintTransitionPlan,
  SprintTransitionResult,
  ItemEventRecord,
  ItemLogRecord,
  CommentCreateNotification,
  CommentLikeResult,
  CommentPageRecord,
  CommentRecord,
  CommentReplyPageRecord,
  CommentUpdateNotification,
  NewCommentRecord,
  ItemLinkRecord,
  ItemLinkPatch,
  NewItemLinkRecord,
  ItemDependencyRecord,
  ItemDependencyWithTarget,
  ItemDependencyPatch,
  NewItemDependencyRecord,
  ItemRecord,
  ItemWithRelationsRecord,
  MembershipRecord,
  MemberCandidatePage,
  MemberCandidateQuery,
  ModuleRecord,
  MutationContext,
  LoginAttemptCounts,
  NewAttachmentRecord,
  ProjectVersionRecord,
  PublicUserRecord,
  PersistenceContext,
  PresenceUserRecord,
  ProjectProgressAggregateRow,
  ProjectRecord,
  ProjectMemberDetails,
  SaveAvatarRecord,
  SquadRecord,
  SquadSummaryRecord,
  SprintCycleItemRecord,
  SprintCycleRecord,
  SprintRecord,
  StorageCleanupJobRecord,
  StoredAvatarRecord,
  TenantAttachmentSettingsRecord,
  CreatedNotificationRecord,
  NewNotificationDeliveryRecord,
  NotificationDeliveryRecord,
  NotificationDeliveryStats,
  NotificationDeliveryWithContent,
  UserInvitationRecord,
  NotificationIncidentKind,
  NotificationIncidentRecord,
  NotificationIncidentRecipient,
  UserInvitationStatus,
  UserInvitationWithUser,
  DigestUserRecord,
  NewNotificationRecord,
  NotificationListQuery,
  NotificationPage,
  NotificationRecord,
  NotificationCatalogOverrideRow,
  NotificationEventInput,
  NotificationEventRecord,
  NotificationItemSnapshot,
  NotificationPreferenceRow,
  TenantEmailSettingsRecord,
  TenantNotificationSettingsRecord,
  TagRecord,
  TenantRecord,
  UserCredentialRecord,
} from './models'
export type { ItemLinkPatch, NewItemLinkRecord } from './models'

export type NewUserRecord = Pick<UserCredentialRecord, 'email' | 'passwordHash' | 'name' | 'globalGroup'>
export type NewTenantRecord = Pick<TenantRecord, 'name' | 'slug'>
export type NewColumnRecord = Pick<ColumnRecord, 'name' | 'baseStatus'> & { progressWeight?: number | null; statuses?: ColumnBaseStatus[] | null }
/** Mapeamento status → coluna gravado de uma vez (modo MAPPED), com a realocação dos cards. */
export interface StatusMappingWrite {
  /** `statuses: null` = coluna clássica (aceita só o `baseStatus`); usado ao voltar ao modo clássico. */
  columns: Array<{ columnId: string; statuses: ColumnBaseStatus[] | null; baseStatus: ColumnBaseStatus }>
  /** Cards cujo status passou a estar mapeado em outra coluna; `status` é a pré-condição. */
  relocations: Array<{ itemId: string; status: string; toColumnId: string }>
  /**
   * Troca de modo do projeto na mesma transação (conversão para MAPPED ou volta ao clássico).
   * Pré-condições: o projeto ainda está em `from` (senão `STATUS_MAPPING_MODE_CHANGED`) e
   * `columns` cobre exatamente as colunas atuais (senão `STATUS_MAPPING_COLUMNS_CHANGED`).
   */
  modeChange?: { from: StatusMappingMode; to: StatusMappingMode }
}
// `progressWeight: null` limpa o valor explícito e volta ao derivado; ausente não altera.
export type ColumnPatch = Partial<Pick<ColumnRecord, 'name' | 'baseStatus'>> & { progressWeight?: number | null }
export type NewModuleRecord = Pick<ModuleRecord, 'name'> & Partial<Pick<ModuleRecord, 'description' | 'position'>>
export type ModulePatch = Partial<Pick<ModuleRecord, 'name' | 'description' | 'position'>> & {
  // Card T25 — pré-condição de concorrência: nome anterior aprovado.
  expectedName?: string | null
}
export type NewSquadRecord = Pick<SquadRecord, 'name'>
export type NewProjectMembership = Pick<MembershipRecord, 'userId' | 'role'> & Partial<Pick<MembershipRecord, 'squadId'>>
export type ProjectMembershipPatch = Partial<Pick<MembershipRecord, 'role' | 'squadId'>> & {
  // Card T25 — pré-condições transacionais: squad anterior aprovado e papel
  // esperado. `expectedSquadId: null` exige que o squad esteja nulo.
  expectedSquadId?: string | null
  expectedRole?: MembershipRecord['role']
}
export type UserPreferencesPatch = Partial<Pick<UserCredentialRecord, 'theme' | 'lightShellTheme' | 'language' | 'autoThemeByTime' | 'cardOpenMode' | 'keyboardShortcuts'>>
export type NewApiKeyRecord = Pick<ApiKeyRecord, 'ownerId' | 'name' | 'keyHash'> & Partial<Pick<ApiKeyRecord, 'aiModelName' | 'projectScope' | 'permissionScope' | 'expiresAt'>>
export type NewProjectRecord = Pick<ProjectRecord, 'name' | 'boardMode'> & Partial<Omit<ProjectRecord, 'id' | 'tenantId' | 'name' | 'boardMode' | 'createdAt'>>
export type ProjectPatch = Partial<Omit<ProjectRecord, 'id' | 'tenantId' | 'createdAt'>>
export interface CreateProjectAggregateInput {
  project: NewProjectRecord
  defaultColumns: NewColumnRecord[]
  defaultModuleName: string
  simpleStoryTitle: string
}
export type NewItemRecord = Pick<ItemRecord, 'projectId' | 'type' | 'title'> & Partial<Omit<ItemRecord, 'id' | 'tenantId' | 'projectId' | 'type' | 'title' | 'createdAt' | 'updatedAt'>>
export type ItemPatch = Partial<Omit<ItemRecord, 'id' | 'tenantId' | 'projectId' | 'createdAt'>>
export type NewSprintRecord = Omit<SprintRecord, 'id' | 'tenantId' | 'projectId' | 'createdAt'>
export type NewVersionRecord = Pick<ProjectVersionRecord, 'name'> & Partial<Pick<ProjectVersionRecord, 'releaseDate' | 'description' | 'status' | 'position'>>
export type VersionPatch = Partial<Pick<ProjectVersionRecord, 'name' | 'releaseDate' | 'description' | 'status' | 'position'>>
export type NewCostCenterRecord = Pick<CostCenterRecord, 'code'> & Partial<Pick<CostCenterRecord, 'description' | 'sortOrder'>>
export type CostCenterPatch = Partial<Pick<CostCenterRecord, 'code' | 'description' | 'sortOrder'>> & {
  // Card T25 — pré-condição de concorrência: código anterior aprovado.
  expectedCode?: string | null
}

// Card T25 — edição de tag com pré-condição opcional de nome/cor anteriores.
export type TagPatch = { name?: string; color?: string; expectedName?: string | null; expectedColor?: string | null }
export type NewChecklistItemRecord = Pick<ChecklistItemRecord, 'text'> & Partial<Pick<ChecklistItemRecord, 'checked' | 'dueDate' | 'assigneeId' | 'description'>>
export type ChecklistItemPatch = Partial<Pick<ChecklistItemRecord, 'text' | 'checked' | 'position' | 'dueDate' | 'assigneeId' | 'description'>>
export type NewItemLogRecord = Pick<ItemLogRecord, 'type' | 'activity'> & Partial<Pick<ItemLogRecord, 'durationMin'>>
export type ItemLogPatch = Partial<Pick<ItemLogRecord, 'activity' | 'durationMin'>>

// Listagem administrativa de usuários: busca e filtro no banco, com paginação.
export interface UserListQuery {
  q?: string
  globalGroup?: GlobalGroup
  limit: number
  offset: number
}

export interface UserListPage {
  items: PublicUserRecord[]
  total: number
}

export interface IdentityPort {
  /** Resolução global de login: o tenant vem da identidade encontrada. */
  findUserByCanonicalEmail(email: string): Promise<UserCredentialRecord | null>
  findUser(context: PersistenceContext, userId: string): Promise<UserCredentialRecord | null>
  listUsers(context: PersistenceContext): Promise<PublicUserRecord[]>
  /** Página ordenada por nome (dobra de acentos), com busca e recorte por grupo. */
  listUsersPage(context: PersistenceContext, query: UserListQuery): Promise<UserListPage>
  createUser(context: PersistenceContext, input: NewUserRecord): Promise<UserCredentialRecord>
  updateUserGroup(context: PersistenceContext, userId: string, group: GlobalGroup): Promise<void>
  /** Ativa/desativa a conta; desativar grava também o corte de sessões antigas. */
  updateUserStatus(context: PersistenceContext, userId: string, active: boolean, changedAt: string): Promise<void>
  /** Grava o instante do último login humano bem-sucedido, sempre no tenant ativo. */
  recordUserLogin(context: PersistenceContext, userId: string, loggedInAt: string): Promise<void>
  updateUserPreferences(context: PersistenceContext, userId: string, patch: UserPreferencesPatch): Promise<PublicUserRecord | null>
  // Card T54 — atualiza o nome de exibição do próprio usuário, sempre escopado
  // por (tenant_id, userId); o e-mail (login) não é alterável por este caminho.
  updateUserName(context: PersistenceContext, userId: string, name: string): Promise<PublicUserRecord | null>
  // change account-password-change — grava o novo hash de senha, sempre escopado
  // por (tenant_id, userId); nunca expõe o hash ao retorno público.
  updateUserPassword(context: PersistenceContext, userId: string, passwordHash: string): Promise<PublicUserRecord | null>
  updateAvatarUrl(context: PersistenceContext, userId: string, avatarUrl: string | null): Promise<void>
  // Card T45 — vincula a identidade externa (login integrado) a um usuário existente.
  // Rejeita conflito quando o usuário já está vinculado a outro subject.
  linkExternalIdentity(context: PersistenceContext, userId: string, idp: 'MICROSOFT' | 'GOOGLE', subject: string): Promise<void>
  // Change concluidas-recentes — preferências do Board do próprio usuário em um projeto,
  // como documento JSON (`{}` quando nunca gravou). Sempre escopado por
  // (tenant_id, userId, projectId); o merge é raso, por chave de preferência.
  getProjectPreferences(context: PersistenceContext, userId: string, projectId: string): Promise<Record<string, unknown>>
  mergeProjectPreferences(context: PersistenceContext, userId: string, projectId: string, patch: Record<string, unknown>): Promise<Record<string, unknown>>
}

export interface TenantPort {
  getTenant(tenantId: string): Promise<TenantRecord | null>
  createTenant(input: NewTenantRecord): Promise<TenantRecord>
}

export interface ApiKeyPort {
  findByHash(keyHash: string): Promise<ApiKeyRecord | null>
  create(context: PersistenceContext, input: NewApiKeyRecord): Promise<ApiKeyRecord>
  listOwned(context: PersistenceContext): Promise<ApiKeyListRecord[]>
  revokeOwned(context: PersistenceContext, keyId: string, revokedAt: string): Promise<boolean>
  updateLastUsed(context: PersistenceContext, keyId: string, usedAt: string): Promise<void>
}

export interface LoginAttemptPort {
  getCounts(input: { ip: string; emailCanonical: string; since: string }): Promise<LoginAttemptCounts>
  record(input: { ip: string; emailCanonical: string; outcome: 'SUCCESS' | 'FAILURE' | 'THROTTLED'; createdAt: string }): Promise<void>
  resetIdentityFailures(emailCanonical: string): Promise<void>
  pruneBefore(createdBefore: string): Promise<void>
}

export interface PresencePort {
  /** Registra/renova a presença do ator do contexto e remove linhas antigas do projeto. */
  heartbeat(context: PersistenceContext, projectId: string, seenAt: string, pruneBefore: string): Promise<void>
  /** Lista usuários ativos com batida a partir de `since`, sem duplicatas. */
  listOnline(context: PersistenceContext, projectId: string, since: string): Promise<PresenceUserRecord[]>
}

export interface IdempotencyRecordRef {
  id: string
  payloadHash: string
  responseJson: string
  status: 'PENDING' | 'COMMITTED'
  projectScope: string
}

export interface IdempotencyPort {
  find(context: PersistenceContext, tool: string, key: string, projectScope?: string): Promise<IdempotencyRecordRef | null>
  /** Consulta de operação escopada por tenant: id do journal = operationId. */
  findById(context: PersistenceContext, operationId: string): Promise<IdempotencyRecordRef | null>
  save(context: PersistenceContext, input: { tool: string; key: string; projectScope?: string; payloadHash: string; responseJson: string; status?: 'PENDING' | 'COMMITTED'; createdAt: string; expiresAt: string }): Promise<void>
  /** Substitui o corpo de uma reserva PENDING pela resposta final (pós-commit). */
  complete(context: PersistenceContext, input: { tool: string; key: string; projectScope?: string; responseJson: string }): Promise<void>
  pruneExpired(nowIso: string): Promise<void>
}

export interface BatchMutationPort {
  loadItemUpdateSnapshot(context: PersistenceContext, projectId: string): Promise<BatchUpdateReadSnapshot | null>
}

/**
 * Persistência da população de leitura fixada; nunca reserva idempotency/outbox.
 * capture rejeita mais de 10.000 IDs e persiste expiração de 30 minutos;
 * o contexto do chamador vincula o resultado a tenant, projeto e ator.
 */
export interface PlanningGapSnapshotPort {
  /** Avalia e grava no mesmo snapshot transacional, sem lacuna entre leitura e captura. */
  capture(context: PersistenceContext, input: PlanningGapQueryRequest): Promise<PlanningGapSnapshotRecord>
  get(context: PersistenceContext, projectId: string, resultId: string): Promise<PlanningGapSnapshotRecord | null>
  page(context: PersistenceContext, projectId: string, resultId: string, cursor: string | null, limit: number): Promise<{ items: PlanningGapSnapshotRecord['items']; nextCursor: string | null } | null>
  pruneExpired(nowIso: string): Promise<number>
}

export interface ProjectTeamPort {
  getProject(context: PersistenceContext, projectId: string): Promise<ProjectRecord | null>
  /** `includeArchived` é opcional e, quando ausente, exclui projetos arquivados. */
  listProjects(context: PersistenceContext, options: { includeHidden: boolean; includeArchived?: boolean }): Promise<ProjectRecord[]>
  /** Agregado em massa das folhas de progresso por projeto, sem hidratar itens. */
  listProjectProgress(context: PersistenceContext, projectIds: string[]): Promise<ProjectProgressAggregateRow[]>
  /** Colunas dos projetos em uma única leitura, para derivar os pesos sem N+1. */
  listColumnsForProjects(context: PersistenceContext, projectIds: string[]): Promise<ColumnRecord[]>
  createProject(context: PersistenceContext, input: NewProjectRecord): Promise<ProjectRecord>
  updateProject(context: PersistenceContext, projectId: string, patch: ProjectPatch): Promise<ProjectRecord | null>
  getMembership(context: PersistenceContext, projectId: string, userId: string): Promise<MembershipRecord | null>
  listColumns(context: PersistenceContext, projectId: string): Promise<ColumnRecord[]>
  getColumn(context: PersistenceContext, projectId: string, columnId: string): Promise<ColumnRecord | null>
  createColumn(context: PersistenceContext, projectId: string, input: NewColumnRecord): Promise<ColumnRecord>
  updateColumn(context: PersistenceContext, projectId: string, columnId: string, patch: ColumnPatch): Promise<ColumnRecord | null>
  reorderColumns(context: PersistenceContext, projectId: string, columnIds: string[]): Promise<void>
  deleteColumn(context: PersistenceContext, projectId: string, columnId: string, moveItemsToColumnId?: string): Promise<boolean>
  /** Grava o mapeamento status → coluna inteiro e realoca os cards, na mesma transação. */
  replaceStatusMapping(context: MutationContext, projectId: string, input: StatusMappingWrite): Promise<{ relocated: number }>
  listProjectIds(context: PersistenceContext, projectIds: string[]): Promise<string[]>
  listModules(context: PersistenceContext, projectId: string): Promise<ModuleRecord[]>
  getModule(context: PersistenceContext, projectId: string, moduleId: string): Promise<ModuleRecord | null>
  createModule(context: PersistenceContext, projectId: string, input: NewModuleRecord): Promise<ModuleRecord>
  updateModule(context: PersistenceContext, projectId: string, moduleId: string, patch: ModulePatch): Promise<boolean>
  listSquads(context: PersistenceContext, projectId: string): Promise<SquadSummaryRecord[]>
  createSquad(context: PersistenceContext, projectId: string, input: NewSquadRecord): Promise<SquadRecord>
  getSquad(context: PersistenceContext, projectId: string, squadId: string): Promise<SquadRecord | null>
  updateSquad(context: PersistenceContext, projectId: string, squadId: string, name: string, expectedName?: string | null): Promise<boolean>
  deleteSquad(context: PersistenceContext, projectId: string, squadId: string): Promise<boolean>
  addProjectMember(context: PersistenceContext, projectId: string, input: NewProjectMembership): Promise<MembershipRecord>
  // change member-batch-add-grid — adição em lote em uma única transação: cria todas as
  // entradas válidas e devolve os `userId` efetivamente criados, na ordem recebida.
  // Entradas repetidas já existentes são ignoradas pelo chamador antes da chamada.
  addProjectMembers(context: PersistenceContext, projectId: string, inputs: NewProjectMembership[]): Promise<string[]>
  updateProjectMember(context: PersistenceContext, projectId: string, userId: string, patch: ProjectMembershipPatch): Promise<boolean>
  removeProjectMember(context: PersistenceContext, projectId: string, userId: string): Promise<boolean>
  addSquadMember(context: PersistenceContext, projectId: string, squadId: string, input: NewProjectMembership): Promise<MembershipRecord>
  removeSquadMember(context: PersistenceContext, projectId: string, squadId: string, userId: string): Promise<boolean>
  listProjectMembers(context: PersistenceContext, projectId: string): Promise<ProjectMemberDetails[]>
  // change member-batch-add-grid — candidatos a membro paginados e filtráveis no banco,
  // escopados por (tenant_id, project_id). `eligibleOnly` omite quem já tem membership.
  listMemberCandidates(context: PersistenceContext, projectId: string, query: MemberCandidateQuery): Promise<MemberCandidatePage>
}

export interface WorkItemPort {
  getItem(context: PersistenceContext, projectId: string, itemId: string): Promise<ItemRecord | null>
  listItems(context: PersistenceContext, projectId: string, filter?: { types?: ItemType[]; status?: TaskStatus[]; moduleId?: string | null; columnId?: string | null; costCenterId?: string | null; versionId?: string | null }): Promise<ItemRecord[]>
  /** Carrega uma subárvore em uma leitura recursiva, ordenada por nível e id. */
  listSubtree(context: PersistenceContext, projectId: string, rootItemId: string, maxDepth?: number): Promise<ItemRecord[]>
  /** Consulta indexada; não materializa os itens do projeto. */
  hasChildren(context: PersistenceContext, projectId: string, itemId: string): Promise<boolean>
  listItemsWithRelations(context: PersistenceContext, projectId: string): Promise<ItemWithRelationsRecord[]>
  createItem(context: PersistenceContext, input: NewItemRecord): Promise<ItemRecord>
  updateItem(context: PersistenceContext, projectId: string, itemId: string, patch: ItemPatch): Promise<ItemRecord | null>
  moveItem(context: PersistenceContext, projectId: string, itemId: string, columnId: string): Promise<ItemRecord | null>
  reorderItems(context: PersistenceContext, projectId: string, columnId: string, itemIds: string[]): Promise<void>
}

export interface PlanningPort {
  listSprints(context: PersistenceContext, projectId: string): Promise<SprintRecord[]>
  getSprint(context: PersistenceContext, projectId: string, sprintId: string): Promise<SprintRecord | null>
  createSprint(context: PersistenceContext, projectId: string, input: NewSprintRecord): Promise<SprintRecord>
  updateSprint(context: PersistenceContext, projectId: string, sprintId: string, patch: Partial<Pick<NewSprintRecord, 'name' | 'startDate' | 'endDate'>>): Promise<SprintRecord | null>
  transitionSprint(context: PersistenceContext, projectId: string, sprintId: string, targetStatus: SprintRecord['status']): Promise<SprintRecord | null>
  listTags(context: PersistenceContext, projectId: string): Promise<TagRecord[]>
  createTag(context: PersistenceContext, projectId: string, input: { name: string; color?: string | null }): Promise<TagRecord>
  updateTag(context: PersistenceContext, projectId: string, tagId: string, patch: TagPatch): Promise<TagRecord | null>
  deleteTag(context: PersistenceContext, projectId: string, tagId: string): Promise<boolean>
  setItemTags(context: PersistenceContext, projectId: string, itemId: string, tagIds: string[]): Promise<void>
  addItemSprint(context: PersistenceContext, projectId: string, itemId: string, sprintId: string): Promise<void>
  setItemSprints(context: PersistenceContext, projectId: string, itemId: string, sprintIds: string[]): Promise<void>
  listVersions(context: PersistenceContext, projectId: string): Promise<ProjectVersionRecord[]>
  getVersion(context: PersistenceContext, projectId: string, versionId: string): Promise<ProjectVersionRecord | null>
  createVersion(context: PersistenceContext, projectId: string, input: NewVersionRecord): Promise<ProjectVersionRecord>
  updateVersion(context: PersistenceContext, projectId: string, versionId: string, patch: VersionPatch): Promise<ProjectVersionRecord | null>
  deleteVersion(context: PersistenceContext, projectId: string, versionId: string): Promise<boolean>
  listVersionItems(context: PersistenceContext, projectId: string, versionId: string, options: { page: number; limit: number }): Promise<{ data: ItemWithRelationsRecord[]; total: number }>
  listCostCenters(context: PersistenceContext, projectId: string): Promise<CostCenterRecord[]>
  getCostCenter(context: PersistenceContext, projectId: string, costCenterId: string): Promise<CostCenterRecord | null>
  createCostCenter(context: PersistenceContext, projectId: string, input: NewCostCenterRecord): Promise<CostCenterRecord>
  updateCostCenter(context: PersistenceContext, projectId: string, costCenterId: string, patch: CostCenterPatch): Promise<CostCenterRecord | null>
  deleteCostCenter(context: PersistenceContext, projectId: string, costCenterId: string): Promise<boolean>
}

export interface ChecklistPort {
  listChecklists(context: PersistenceContext, projectId: string, itemId: string): Promise<ChecklistRecord[]>
  getChecklist(context: PersistenceContext, projectId: string, itemId: string, checklistId: string): Promise<ChecklistRecord | null>
  createChecklist(context: MutationContext, projectId: string, itemId: string, name: string): Promise<ChecklistRecord>
  updateChecklist(context: PersistenceContext, projectId: string, itemId: string, checklistId: string, patch: { name?: string; position?: number }): Promise<ChecklistRecord | null>
  deleteChecklist(context: PersistenceContext, projectId: string, itemId: string, checklistId: string): Promise<boolean>
  createChecklistItem(context: MutationContext, projectId: string, itemId: string, checklistId: string, input: NewChecklistItemRecord): Promise<ChecklistItemRecord>
  updateChecklistItem(context: PersistenceContext, projectId: string, itemId: string, checklistId: string, checklistItemId: string, patch: ChecklistItemPatch): Promise<ChecklistItemRecord | null>
  deleteChecklistItem(context: PersistenceContext, projectId: string, itemId: string, checklistId: string, checklistItemId: string): Promise<boolean>
  getChecklistProgress(context: PersistenceContext, itemId: string): Promise<ChecklistProgressRecord>
  /** Progresso de checklist de todos os itens do projeto em uma consulta (evita N+1 na árvore). */
  listChecklistProgressByProject(context: PersistenceContext, projectId: string): Promise<Map<string, ChecklistProgressRecord>>
}

export interface WorkLogPort {
  listItemLogs(context: PersistenceContext, projectId: string, itemId: string, options: { type?: 'auto' | 'manual'; page: number; limit: number }): Promise<{ data: ItemLogRecord[]; total: number; totalDurationMin: number }>
  getItemLog(context: PersistenceContext, projectId: string, itemId: string, logId: string): Promise<ItemLogRecord | null>
  createItemLog(context: MutationContext, projectId: string, itemId: string, input: NewItemLogRecord): Promise<ItemLogRecord>
  updateItemLog(context: PersistenceContext, projectId: string, itemId: string, logId: string, patch: ItemLogPatch): Promise<ItemLogRecord | null>
  deleteItemLog(context: PersistenceContext, projectId: string, itemId: string, logId: string): Promise<boolean>
}

export interface CommentPort {
  /** Raízes paginadas (mais recentes primeiro) + resumo total do item. */
  listCommentThreads(
    context: PersistenceContext,
    projectId: string,
    itemId: string,
    options: { page: number; limit: number; viewerId: string },
  ): Promise<CommentPageRecord>
  /** Respostas de uma raiz, em ordem cronológica ascendente. */
  listCommentReplies(
    context: PersistenceContext,
    projectId: string,
    itemId: string,
    commentId: string,
    options: { page: number; limit: number; viewerId: string },
  ): Promise<CommentReplyPageRecord | null>
  getComment(context: PersistenceContext, projectId: string, itemId: string, commentId: string, viewerId?: string): Promise<CommentRecord | null>
  createComment(
    context: MutationContext,
    projectId: string,
    itemId: string,
    input: NewCommentRecord,
    notification: CommentCreateNotification,
  ): Promise<CommentRecord>
  updateComment(
    context: MutationContext,
    projectId: string,
    itemId: string,
    commentId: string,
    input: { body: string },
    notification: CommentUpdateNotification,
  ): Promise<CommentRecord | null>
  deleteComment(context: PersistenceContext, projectId: string, itemId: string, commentId: string): Promise<boolean>
  setCommentLike(
    context: PersistenceContext,
    projectId: string,
    itemId: string,
    commentId: string,
    userId: string,
    liked: boolean,
  ): Promise<CommentLikeResult | null>
}

export interface FilePort {
  listAttachments(context: PersistenceContext, projectId: string, itemId: string): Promise<AttachmentRecord[]>
  /** Anexos de todos os cards do projeto (T59). Somente leitura agregada no escopo do projeto. */
  listAttachmentsByProject(context: PersistenceContext, projectId: string): Promise<AttachmentRecord[]>
  getAttachment(context: PersistenceContext, projectId: string, itemId: string, attachmentId: string): Promise<AttachmentRecord | null>
  createAttachment(context: PersistenceContext, projectId: string, itemId: string, input: NewAttachmentRecord): Promise<AttachmentRecord>
  /** Atualiza metadados opcionais (patch parcial; null limpa o campo). Last-write-wins. */
  updateAttachment(context: PersistenceContext, projectId: string, itemId: string, attachmentId: string, patch: AttachmentPatch): Promise<AttachmentRecord | null>
  /** Remove metadados e enfileira a limpeza do objeto na MESMA transação (outbox). */
  deleteAttachmentWithCleanup(context: PersistenceContext, projectId: string, itemId: string, attachmentId: string): Promise<AttachmentRecord | null>
}

export interface ItemLinkPort {
  list(context: PersistenceContext, projectId: string, itemId: string): Promise<ItemLinkRecord[]>
  /** Links de todos os itens do projeto (T59). Somente leitura agregada no escopo do projeto. */
  listByProject(context: PersistenceContext, projectId: string): Promise<ItemLinkRecord[]>
  // [T38] create recebe MutationContext para reserva/replay idempotente no commit.
  create(context: MutationContext, projectId: string, itemId: string, input: NewItemLinkRecord): Promise<ItemLinkRecord>
  update(context: PersistenceContext, projectId: string, itemId: string, linkId: string, patch: ItemLinkPatch): Promise<ItemLinkRecord | null>
  delete(context: PersistenceContext, projectId: string, itemId: string, linkId: string): Promise<boolean>
}

export interface ItemDependencyPort {
  /** Dependências em que o item é origem, com resumo do item dependido. */
  list(context: PersistenceContext, projectId: string, itemId: string): Promise<ItemDependencyWithTarget[]>
  /** Arestas do projeto, para detecção de ciclo e contagens agregadas. */
  listByProject(context: PersistenceContext, projectId: string): Promise<ItemDependencyRecord[]>
  get(context: PersistenceContext, projectId: string, itemId: string, dependencyId: string): Promise<ItemDependencyRecord | null>
  // [T38] create recebe MutationContext para reserva/replay idempotente no commit.
  create(context: MutationContext, projectId: string, itemId: string, input: NewItemDependencyRecord): Promise<ItemDependencyWithTarget>
  update(context: PersistenceContext, projectId: string, itemId: string, dependencyId: string, patch: ItemDependencyPatch): Promise<ItemDependencyWithTarget | null>
  delete(context: PersistenceContext, projectId: string, itemId: string, dependencyId: string): Promise<boolean>
}

export interface TenantAttachmentSettingsPort {
  get(tenantId: string): Promise<TenantAttachmentSettingsRecord | null>
  save(tenantId: string, input: Omit<TenantAttachmentSettingsRecord, 'tenantId' | 'updatedAt'>): Promise<TenantAttachmentSettingsRecord>
}

export interface AvatarPort {
  save(input: SaveAvatarRecord): Promise<void>
  remove(tenantId: string, userId: string): Promise<void>
  get(tenantId: string, userId: string): Promise<StoredAvatarRecord | null>
}

export interface StorageCleanupPort {
  /** Enfileira caminhos no outbox; idempotente por (tenant, path, PENDING). */
  enqueue(tenantId: string, entries: Array<{ storagePath: string; resourceType?: 'ATTACHMENT' }>): Promise<number>
  listDue(nowIso: string, limit: number): Promise<StorageCleanupJobRecord[]>
  markDone(jobId: string, tenantId: string, completedAt: string): Promise<void>
  markRetry(jobId: string, tenantId: string, attempts: number, lastError: string, availableAt: string, updatedAt: string): Promise<void>
  markFailed(jobId: string, tenantId: string, attempts: number, lastError: string, updatedAt: string): Promise<void>
}

export interface AnalyticsPort {
  ensureProjectCoverage(context: PersistenceContext, projectId: string, coverageStartedAt: string, baselineEventId?: string | null): Promise<void>
  readProjectRollup(context: PersistenceContext, projectId: string, from: string, to: string): Promise<Array<{ date: string; total: number; done: number; points: number; donePoints: number; tokensInput: number; tokensOutput: number; doneTokensInput: number; doneTokensOutput: number }>>
  /** Falha se algum projeto não tiver cobertura de analytics registrada. */
  assertCutoverReady(): Promise<void>
  /** Backfill idempotente do rollup diário para projetos com cobertura e sem linhas. */
  backfillRollups(): Promise<void>
  /** Backfill de snapshots filtráveis, retomável por sequência e projeto. */
  backfillDimensionProjections(projectId?: string): Promise<void>
}

export interface DashboardReadPort {
  projectExists(context: PersistenceContext, projectId: string): Promise<boolean>
  listLeafItems(context: PersistenceContext, projectId: string, filter?: DashboardPopulationFilter, page?: DashboardLeafItemPageOptions): Promise<ItemRecord[]>
  /** WIP/BLOCKED detalhe limitado e ordenado pela idade real do episódio, desempate por ID. */
  listAgingDetailPage(context: PersistenceContext, projectId: string, filter: DashboardPopulationFilter, target: 'WIP' | 'BLOCKED', limit: number, after?: { startedAt: string; id: string }): Promise<DashboardAgingDetailItem[]>
  getDimensionProjectionMeta(context: PersistenceContext, projectId: string): Promise<DashboardDimensionProjectionMeta | null>
  listDimensionSnapshots(context: PersistenceContext, projectId: string, filter: DashboardPopulationFilter, from: string, to: string): Promise<DashboardDimensionSnapshotRecord[]>
  /** Agregados de status/points/atrasos e carga por responsável sem hidratar itens. */
  aggregateLeafItems(context: PersistenceContext, projectId: string, filter: DashboardPopulationFilter, today: string, population?: DashboardLeafPopulation): Promise<DashboardSnapshotAggregateRow[]>
  /** T80 — agregado de tokens por uma dimensão (status/tipo/módulo/versão/sprint/responsável/squad). */
  groupLeafTokens(context: PersistenceContext, projectId: string, filter: DashboardPopulationFilter, groupBy: DashboardTokenGroupBy): Promise<DashboardTokenGroupRow[]>
  listSprintItemIds(context: PersistenceContext, projectId: string, sprintIds: string[]): Promise<string[]>
  listSquadUserIds(context: PersistenceContext, projectId: string, squadIds: string[]): Promise<string[]>
  listMembersWithSquads(context: PersistenceContext, projectId: string): Promise<DashboardMemberRow[]>
  getCoverage(context: PersistenceContext, projectId: string): Promise<{ coverageStartedAt: string } | null>
  /** Última transição de entrada em BLOCKED ou WIP por item, sem carregar histórico completo. */
  listTransitionStarts(context: PersistenceContext, projectId: string, itemIds: string[], target: 'BLOCKED' | 'WIP'): Promise<DashboardTransitionRecord[]>
  listEvents(context: PersistenceContext, projectId: string, from: string, to: string): Promise<ItemEventRecord[]>
  getBaselineEvent(context: PersistenceContext, projectId: string): Promise<ItemEventRecord | null>
  listSprintCycles(context: PersistenceContext, projectId: string): Promise<SprintCycleRecord[]>
  listSprintCyclesPage(context: PersistenceContext, projectId: string, limit: number, after?: { startedAt: string; id: string }): Promise<{ total: number; rows: SprintCycleRecord[] }>
  getSprintCycle(context: PersistenceContext, projectId: string, cycleId: string): Promise<SprintCycleRecord | null>
  getSprintCycleCommitmentCounts(context: PersistenceContext, projectId: string, cycleId: string): Promise<{ commitment: number; committedDone: number; uncompletedCommitment: number }>
  listSprintCycleItems(context: PersistenceContext, projectId: string, cycleId: string): Promise<SprintCycleItemRecord[]>
  getCurrentSprintCycleCounts(context: PersistenceContext, projectId: string, sprintId: string): Promise<{ currentScope: number; currentDone: number }>
  listHoursLogs(context: PersistenceContext, projectId: string, filter: DashboardHoursFilter, limit: number, after?: { createdAt: string; id: string }): Promise<{ totalMinutes: number; totalRows: number; byAuthor: DashboardHoursAuthorRow[]; rows: DashboardHoursRow[] }>
}



export interface NewAssistantMessage {
  conversationId: string
  userId: string | null
  role: 'USER' | 'ASSISTANT' | 'SYSTEM' | 'TOOL'
  content: string
  metadataJson: string
  createdAt: string
}

export interface NewAssistantRun {
  id: string
  conversationId: string
  userId: string
  model: string | null
  idempotencyKey: string | null
  executionContextJson?: string | null
  expiresAt: string | null
  createdAt: string
  // Job queue: lease/claim columns
  claimedBy?: string | null
  claimExpiresAt?: string | null
  attempts?: number
  nextAttemptAt?: string | null
  cancelRequested?: boolean
}

export interface NewAssistantToolCall {
  id: string
  runId: string
  toolName: string
  riskLevel: 'READ' | 'LOW' | 'MEDIUM' | 'HIGH' | 'DESTRUCTIVE'
  status: 'PENDING' | 'WAITING_APPROVAL' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'REJECTED' | 'CANCELLED'
  argumentsJson: string
  operationHash: string | null
  idempotencyKey: string | null
  createdAt: string
}

export interface NewAssistantApproval {
  id: string
  runId: string
  toolCallId: string | null
  previewJson: string
  operationHash: string
  expiresAt: string
  createdAt: string
}

export interface NewAssistantModelConfig {
  id: string
  provider: 'OPENAI' | 'OPENROUTER'
  model: string
  credentialId: string
  position: number
  enabled: boolean
  validationStatus: 'UNVALIDATED' | 'VALID' | 'INVALID'
  validatedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface AssistantModelConfigPatch {
  provider?: 'OPENAI' | 'OPENROUTER'
  model?: string
  credentialId?: string
  position?: number
  enabled?: boolean
  validationStatus?: 'UNVALIDATED' | 'VALID' | 'INVALID'
  validatedAt?: string | null
  updatedAt: string
}

/** Azy Agent: settings, credenciais, conversas, runs, aprovações, tool calls e eventos. */
export interface AgentPort {
  getSettings(context: PersistenceContext): Promise<AssistantSettingsRecord | null>
  listModelConfigs(context: PersistenceContext): Promise<AssistantModelConfigRecord[]>
  createModelConfig(context: PersistenceContext, input: NewAssistantModelConfig): Promise<boolean>
  updateModelConfig(context: PersistenceContext, modelConfigId: string, patch: AssistantModelConfigPatch): Promise<boolean>
  reorderModelConfigs(context: PersistenceContext, orderedIds: string[], updatedAt: string): Promise<boolean>
  deleteModelConfig(context: PersistenceContext, modelConfigId: string, updatedAt: string): Promise<boolean>
  clearModelConfigs(context: PersistenceContext, updatedAt: string): Promise<void>
  saveAvailability(context: PersistenceContext, enabled: boolean, updatedAt: string): Promise<void>
  saveGovernance(context: PersistenceContext, patch: Record<string, number>, updatedAt: string): Promise<void>
  saveProvider(context: PersistenceContext, input: { provider: 'OPENAI' | 'OPENROUTER'; model: string; credentialId: string; validatedAt: string; updatedAt: string }, previousCredentialId: string | null): Promise<void>
  activateProvider(context: PersistenceContext, updatedAt: string): Promise<void>
  revokeProvider(context: PersistenceContext, updatedAt: string): Promise<void>
  getActiveCredential(context: PersistenceContext, credentialId: string): Promise<AssistantCredentialRecord | null>
  createCredential(context: PersistenceContext, input: { id: string; provider: 'OPENAI' | 'OPENROUTER'; ciphertext: string; ciphertextVersion: number; keyPrefix: string; createdBy: string; createdAt: string }): Promise<void>
  revokeCredential(context: PersistenceContext, credentialId: string, revokedAt: string): Promise<void>

  listConversations(context: PersistenceContext, userId: string): Promise<AssistantConversationRecord[]>
  createConversation(context: PersistenceContext, input: { id: string; userId: string; projectId: string | null; title: string | null; now: string }): Promise<AssistantConversationRecord>
  getOwnedConversation(context: PersistenceContext, userId: string, conversationId: string): Promise<AssistantConversationRecord | null>
  softDeleteConversation(context: PersistenceContext, userId: string, conversationId: string, now: string): Promise<void>
  listMessages(context: PersistenceContext, conversationId: string): Promise<AssistantMessageRecord[]>
  listRecentMessages(context: PersistenceContext, conversationId: string, limit: number): Promise<AssistantMessageRecord[]>
  createMessage(context: PersistenceContext, input: NewAssistantMessage): Promise<void>
  // [T37] Dedup de mensagem terminal: localiza mensagem já persistida para a run.
  findMessageByRunId(context: PersistenceContext, runId: string): Promise<AssistantMessageRecord | null>
  // [T37] Dedup de evento terminal por identidade lógica (run + tipo).
  hasRunEvent(tenantId: string, runId: string, eventType: string): Promise<boolean>
  touchConversation(context: PersistenceContext, userId: string, conversationId: string, now: string): Promise<void>

  listRuns(context: PersistenceContext, conversationId: string): Promise<AssistantRunDetailRecord[]>
  getRun(context: PersistenceContext, runId: string): Promise<AssistantRunDetailRecord | null>
  getOwnedRun(context: PersistenceContext, userId: string, runId: string): Promise<AssistantRunDetailRecord | null>
  findRunByIdempotencyKey(context: PersistenceContext, userId: string, idempotencyKey: string): Promise<AssistantRunDetailRecord | null>
  findResumableRun(context: PersistenceContext, userId: string, conversationId: string): Promise<AssistantRunDetailRecord | null>
  insertRun(context: PersistenceContext, input: NewAssistantRun): Promise<void>
  updateRun(runId: string, tenantId: string, patch: Partial<Pick<AssistantRunDetailRecord, 'status' | 'model' | 'currentCursor' | 'inputTokens' | 'outputTokens' | 'costMicros' | 'errorCode' | 'executionContextJson' | 'startedAt' | 'finishedAt' | 'claimedBy' | 'claimExpiresAt' | 'attempts' | 'nextAttemptAt' | 'cancelRequested'>>): Promise<void>
  updateRunInStatuses(runId: string, tenantId: string, userId: string, statuses: AssistantRunStatus[], patch: Partial<Pick<AssistantRunDetailRecord, 'status' | 'errorCode' | 'finishedAt'>>): Promise<boolean>
  expireStaleRuns(tenantId: string, cutoff: string, now: string): Promise<void>
  countActiveRuns(tenantId: string, userId?: string): Promise<number>
  sumDailyCostMicros(tenantId: string, userId: string | null, since: string): Promise<number>

  // Job queue: lease/claim methods for persistent worker execution (T37 fencing)
  // claimRun incrementa leaseGeneration de forma atômica e devolve a nova geração
  // (null quando a run não é elegível / já possui proprietário vigente).
  claimRun(runId: string, tenantId: string, workerId: string, leaseExpiresAt: string, now: string): Promise<number | null>
  // heartbeat/release comparam proprietário E geração vigente (CAS), sem renovar lease vencido.
  heartbeatRun(runId: string, tenantId: string, workerId: string, generation: number, leaseExpiresAt: string): Promise<boolean>
  releaseRun(runId: string, tenantId: string, workerId: string, generation: number, nextAttemptAt: string | null, incrementAttempts: boolean): Promise<boolean>
  // [T37] Finalização terminal fenced por proprietário+geração+status RUNNING.
  // requireCancelRequested=true exige cancelamento presente (CANCELLED);
  // =false exige ausência (efeitos/conclusão normal); ausente não filtra.
  finishRunFenced(
    runId: string, tenantId: string, workerId: string, generation: number,
    patch: Partial<Pick<AssistantRunDetailRecord, 'status' | 'errorCode' | 'finishedAt'>>,
    options?: { requireCancelRequested?: boolean },
  ): Promise<boolean>
  // [T37] Escrita não-terminal da execução fenced por proprietário+geração
  // (checkpoint, status de progresso, tokens/custo, cursor, modelo). Rejeita
  // gerações obsoletas sob o mesmo CAS do efeito.
  updateRunFenced(
    runId: string, tenantId: string, workerId: string, generation: number,
    patch: Partial<Pick<AssistantRunDetailRecord, 'status' | 'model' | 'currentCursor' | 'inputTokens' | 'outputTokens' | 'costMicros' | 'errorCode' | 'executionContextJson' | 'startedAt' | 'finishedAt' | 'cancelRequested'>>,
    options?: { requireCancelRequested?: boolean },
  ): Promise<boolean>
  requestCancel(runId: string, tenantId: string, now: string): Promise<boolean>
  listDueRuns(tenantId: string | null, now: string, limit: number): Promise<AssistantRunDetailRecord[]>
  // [T37] Profundidade real da fila (agregação), independente do limite de polling.
  countQueuedRuns(tenantId: string | null, now: string): Promise<number>
  // [T37] Instante da run elegível mais antiga (idade agregada da fila).
  oldestQueuedAt(tenantId: string | null, now: string): Promise<string | null>

  insertToolCall(context: PersistenceContext, input: NewAssistantToolCall): Promise<void>
  updateToolCall(toolCallId: string, tenantId: string, patch: Partial<Pick<AssistantToolCallRecord, 'status' | 'resultSummary' | 'startedAt' | 'finishedAt'>>): Promise<void>
  updateToolCallInStatuses(toolCallId: string, tenantId: string, statuses: AssistantToolCallRecord['status'][], patch: Partial<Pick<AssistantToolCallRecord, 'status' | 'resultSummary' | 'startedAt' | 'finishedAt'>>): Promise<boolean>
  getToolCall(context: PersistenceContext, runId: string, toolCallId: string): Promise<AssistantToolCallRecord | null>
  listToolCalls(context: PersistenceContext, runId: string): Promise<AssistantToolCallRecord[]>

  insertApproval(context: PersistenceContext, input: NewAssistantApproval): Promise<void>
  findApproval(context: PersistenceContext, runId: string, operationHash: string, status: AssistantApprovalStatus): Promise<AssistantApprovalDetailRecord | null>
  listPendingApproval(context: PersistenceContext, runId: string): Promise<AssistantApprovalDetailRecord | null>
  getApprovalByStatus(context: PersistenceContext, runId: string, status: AssistantApprovalStatus): Promise<AssistantApprovalDetailRecord | null>
  updateApproval(approvalId: string, patch: Partial<Pick<AssistantApprovalDetailRecord, 'status' | 'decidedBy' | 'decidedAt'>>): Promise<void>
  updateApprovalInStatuses(runId: string, tenantId: string, operationHash: string, statuses: AssistantApprovalStatus[], patch: Partial<Pick<AssistantApprovalDetailRecord, 'status' | 'decidedBy' | 'decidedAt'>>): Promise<boolean>
  cancelApprovalAndRun(context: PersistenceContext, input: { approvalId: string; toolCallId: string; runId: string; now: string; events: Array<{ eventType: string; payloadJson: string }> }): Promise<void>

  listEventsAfter(context: PersistenceContext, runId: string, cursor: number): Promise<AssistantEventFullRecord[]>
  getLastEvent(context: PersistenceContext, runId: string): Promise<AssistantEventFullRecord | null>
  insertEvent(context: PersistenceContext, runId: string, eventType: AssistantEventTypeName, payloadJson: string, now: string): Promise<number>
  listModuleNames(context: PersistenceContext, projectId: string): Promise<string[]>
  countProjectConversations(context: PersistenceContext, projectId: string): Promise<number>
}

/** Probe limitada de banco para readiness; nunca varre histórico nem reaplica backfill. */
export interface HealthPort {
  ping(): Promise<void>
}

/** [T38] Evento de domínio confirmado e durável na outbox. */
export interface DomainEventRecord {
  id: string
  tenantId: string
  projectId: string
  sequence: number
  type: string
  payload: unknown
  schemaVersion: number
  operationId: string | null
  correlationId: string | null
  status: 'PENDING' | 'PUBLISHED'
  attempts: number
  availableAt: string
  createdAt: string
  publishedAt: string | null
}

export interface DomainEventInput {
  tenantId: string
  projectId: string
  type: string
  payload: unknown
  operationId?: string | null
  correlationId?: string | null
  schemaVersion?: number
  createdAt?: string
}

export interface DomainEventPort {
  /** Grava o evento e aloca a sequência durável (append standalone). */
  append(input: DomainEventInput): Promise<DomainEventRecord>
  /** Replay paginado por cursor, tenant/projeto escopados. */
  listAfter(input: { tenantId: string; projectId: string; cursor: number; limit: number }): Promise<DomainEventRecord[]>
  watermark(tenantId: string, projectId: string): Promise<number>
  /** Dispatcher: reivindica lote due com lease. */
  claimDue(input: { now: string; limit: number; workerId: string; leaseMs: number }): Promise<DomainEventRecord[]>
  markPublished(eventId: string, tenantId: string, now: string): Promise<void>
  markRetry(eventId: string, tenantId: string, input: { attempts: number; availableAt: string }): Promise<void>
  /** Poda somente eventos publicados antes do cutoff; nunca remove pendências. */
  prunePublishedBefore(cutoff: string): Promise<number>
  /** Observabilidade: pendências, idade do mais antigo e maior nº de tentativas. */
  pendingStats(): Promise<{ pending: number; oldestAvailableAt: string | null; maxAttempts: number }>
  /** Publicação pendente (evento não despachado) para uma operação. */
  hasPendingForOperation(tenantId: string, operationId: string): Promise<boolean>
}

export interface PersistenceTransaction {
  identity: IdentityPort
  projects: ProjectTeamPort
  items: WorkItemPort
  planning: PlanningPort
  checklists: ChecklistPort
  workLogs: WorkLogPort
  comments: CommentPort
  files: FilePort
  itemLinks: ItemLinkPort
  itemDependencies: ItemDependencyPort
  avatars: AvatarPort
  storageCleanup: StorageCleanupPort
  analytics: AnalyticsPort
  dashboard: DashboardReadPort
  agent: AgentPort
}

export interface ItemRelationsMutation {
  tagIds?: string[]
  sprintIds?: string[]
  expectedUpdatedAt?: string
  activity?: string
}

export interface DeleteMutationOptions {
  /** Exclusões internas de agregados podem suprimir eventos por item. */
  recordAnalyticsEvents?: boolean
}

export interface DeleteModuleMutationOptions {
  targetModuleId?: string | null
  cascade?: boolean
}

export interface BatchItemUpdate {
  itemId: string
  patch: ItemPatch
  sprintIds?: string[]
  changedFields?: string[]
  activity?: string
  responseIdentity?: Record<string, unknown>
  responseChanges?: Record<string, unknown>
}

export interface BatchItemCreateOperation {
  tool: string
  title: string | null
  type?: ItemType
  invalidType?: string
  ref?: string | null
  parentRef?: string | null
  parentId?: string | null
  moduleId?: string | null
  moduleName?: string | null
  description?: string | null
  priority?: Priority
  points?: number | null
  assignToCurrentUser?: boolean
  // Card T35 — defaults determinísticos de criação (apenas TASK/BUG).
  sprintIds?: string[]
  versionId?: string | null
  icon?: string | null
  // [T58] Datas herdadas da sprint quando a criação não as informa.
  startDate?: string | null
  dueDate?: string | null
}

export interface BatchItemCreateResult {
  id: string
  title: string
  type: ItemType
  projectId: string
  parentId: string | null
  moduleId: string | null
  columnId: string | null
  sequenceCode: string | null
  ancestryPath: string
  description: string | null
  priority: Priority
  points: number | null
  assigneeId: string | null
  status: 'NOT_STARTED'
  versionId: string | null
  icon: string | null
  sprintIds: string[]
}

/**
 * UnitOfWork de comandos atômicos. O adapter é dono do escopo da transação;
 * não expõe callback com I/O assíncrono, pois bun:sqlite confirma sua transação
 * síncrona antes da continuação de um callback que faz await.
 */
export interface UnitOfWork {
  createProjectAggregate(context: MutationContext, input: CreateProjectAggregateInput): Promise<ProjectRecord>
  convertProjectBoardMode(context: MutationContext, projectId: string, targetBoardMode: BoardMode, patch?: ProjectPatch): Promise<ProjectRecord | null>
  /** T61 — recolhe módulos/épicos a um item único conforme as opções de ocultar níveis. */
  collapseProjectHierarchy(context: MutationContext, projectId: string, options: { hideModules: boolean; hideEpics: boolean }, patch?: ProjectPatch): Promise<ProjectRecord | null>
  createItemWithRelations(context: MutationContext, input: NewItemRecord, relations?: ItemRelationsMutation): Promise<ItemRecord>
  updateItemWithRelations(context: MutationContext, projectId: string, itemId: string, patch: ItemPatch, relations?: ItemRelationsMutation): Promise<ItemRecord | null>
  reparentSubtree(context: MutationContext, projectId: string, itemId: string, newParentId: string | null): Promise<void>
  /** `status` informado (modo MAPPED) é gravado; ausente mantém a regra de cada adapter. */
  claimItem(context: MutationContext, projectId: string, itemId: string, assigneeId: string, apiKeyId?: string, columnId?: string | null, oauthGrantId?: string, status?: ColumnBaseStatus): Promise<boolean>
  /** `status` informado (modo MAPPED) é gravado; ausente volta ao baseStatus da coluna. */
  releaseItem(context: MutationContext, projectId: string, itemId: string, activity?: string, status?: ColumnBaseStatus): Promise<void>
  /** `status` informado (modo MAPPED, zona de status) prevalece sobre o `baseStatus` da coluna. */
  moveItem(context: MutationContext, projectId: string, itemId: string, column: { id: string; name: string; baseStatus: ColumnBaseStatus }, fromColumnName: string, status?: ColumnBaseStatus): Promise<void>
  deleteItemSubtree(context: MutationContext, projectId: string, itemId: string, options?: DeleteMutationOptions): Promise<string[]>
  deleteProjectAggregate(context: MutationContext, projectId: string, options?: DeleteMutationOptions): Promise<void>
  deleteModuleAggregate(context: MutationContext, projectId: string, moduleId: string, options?: DeleteModuleMutationOptions): Promise<{ deleted: boolean; epicCount: number; deletedItemCount: number }>
  archiveItemSubtree(context: MutationContext, projectId: string, itemId: string): Promise<string[]>
  unarchiveItemSubtree(context: MutationContext, projectId: string, itemId: string): Promise<string[]>
  applyItemBatch(context: MutationContext, projectId: string, updates: BatchItemUpdate[]): Promise<Array<{ id: string; identity: Record<string, unknown>; changes: Record<string, unknown> }>>
  createItemsBatch(context: MutationContext, projectId: string, operations: BatchItemCreateOperation[], options: { atomic: boolean; agentRunId?: string | null }): Promise<{ atomic: boolean; agentRunId: string | null; results: Array<{ ok: boolean; data?: BatchItemCreateResult; code?: string }>; createdModules: Array<{ id: string; name: string; position: number; description: string | null }> }>
  /** Card T28 — cópia atômica e idempotente de estrutura como modelo novo. */
  duplicateStructure(context: MutationContext, plan: StructureDuplicationPlan): Promise<StructureDuplicationResult>
  /** Card T27 — carry-over revisável e fechamento atômico da sprint de origem. */
  applySprintTransition(context: MutationContext, plan: SprintTransitionPlan): Promise<SprintTransitionResult>
}

export interface ExportMappingPort {
  listMappings(context: PersistenceContext, projectId: string): Promise<ExportMappingRecord[]>
  getMapping(context: PersistenceContext, projectId: string, mappingId: string): Promise<ExportMappingRecord | null>
  createMapping(context: MutationContext, projectId: string, input: ExportMappingInput): Promise<ExportMappingRecord>
  updateMapping(context: MutationContext, projectId: string, mappingId: string, patch: Partial<ExportMappingInput>): Promise<ExportMappingRecord | null>
  deleteMapping(context: MutationContext, projectId: string, mappingId: string): Promise<boolean>
}

export interface IntegrationPort {
  getByProject(context: PersistenceContext, projectId: string, kind: string): Promise<ProjectIntegrationRecord | null>
  /** Resolve a integração pelo token público (endpoint sem sessão). */
  getByPublicToken(token: string): Promise<ProjectIntegrationRecord | null>
  upsert(context: MutationContext, projectId: string, kind: string, input: ProjectIntegrationInput): Promise<ProjectIntegrationRecord>
  remove(context: MutationContext, projectId: string, kind: string): Promise<boolean>
  findMessage(integrationId: string, teamsMessageId: string): Promise<IntegrationMessageRecord | null>
  recordMessage(record: Omit<IntegrationMessageRecord, 'id' | 'createdAt'>): Promise<void>
  countRecentMessages(integrationId: string, since: string): Promise<number>
  listMessages(context: PersistenceContext, projectId: string, kind: string, limit: number): Promise<IntegrationMessageRecord[]>
}

/**
 * Authorization server do MCP remoto. Clientes são globais (registro dinâmico
 * público); grants e tokens carregam o tenant do usuário que aprovou.
 */
export interface OAuthPort {
  createClient(input: Omit<OAuthClientRecord, 'id' | 'createdAt'>): Promise<OAuthClientRecord>
  getClient(clientId: string): Promise<OAuthClientRecord | null>
  createCode(input: OAuthAuthorizationCodeRecord): Promise<void>
  /** Consome o code de forma atômica: só a primeira chamada o recebe. */
  consumeCode(codeHash: string): Promise<OAuthAuthorizationCodeRecord | null>
  createGrant(input: Omit<OAuthGrantRecord, 'id' | 'createdAt' | 'lastUsedAt' | 'revokedAt'>): Promise<OAuthGrantRecord>
  getGrant(grantId: string): Promise<OAuthGrantRecord | null>
  listUserGrants(tenantId: string, userId: string): Promise<OAuthGrantRecord[]>
  /** Revoga o grant do próprio usuário; false quando não existe ou é de outro usuário. */
  revokeUserGrant(tenantId: string, userId: string, grantId: string, revokedAt: string): Promise<boolean>
  revokeGrant(grantId: string, revokedAt: string): Promise<void>
  touchGrant(grantId: string, usedAt: string): Promise<void>
  createToken(input: Omit<OAuthTokenRecord, 'usedAt'>): Promise<void>
  findToken(tokenHash: string): Promise<OAuthTokenRecord | null>
  /** Marca o refresh como usado de forma atômica; false se já estava usado. */
  markTokenUsed(tokenHash: string, usedAt: string): Promise<boolean>
  deleteToken(tokenHash: string): Promise<void>
}

export interface NotificationEventPort {
  /** Grava o evento na transação atual; idempotente por (tenant, idempotency_key). */
  append(context: PersistenceContext, input: NotificationEventInput): Promise<NotificationEventRecord>
  listPendingForExpansion(limit: number): Promise<NotificationEventRecord[]>
  markExpanded(context: PersistenceContext, eventId: string, expandedAt: string): Promise<void>
  markFailed(context: PersistenceContext, eventId: string, error: string): Promise<void>
}

export interface UserInvitationPort {
  create(context: PersistenceContext, input: { userId: string; email: string; tokenHash: string; expiresAt: string; createdBy: string | null; nowIso: string }): Promise<UserInvitationRecord>
  findByTokenHash(tokenHash: string): Promise<UserInvitationWithUser | null>
  findPendingForUser(context: PersistenceContext, userId: string): Promise<UserInvitationRecord | null>
  latestForUsers(context: PersistenceContext, userIds: string[]): Promise<Map<string, UserInvitationRecord>>
  updateToken(context: PersistenceContext, invitationId: string, tokenHash: string, updatedAt: string): Promise<void>
  markSent(context: PersistenceContext, invitationId: string, sentAt: string): Promise<void>
  markFailed(context: PersistenceContext, invitationId: string, error: string, attempts: number, nextAttemptAt: string, updatedAt: string): Promise<void>
  revoke(context: PersistenceContext, invitationId: string, revokedAt: string): Promise<boolean>
  accept(context: PersistenceContext, invitationId: string, acceptedAt: string, passwordHash: string | null): Promise<boolean>
  acceptByEmail(tenantId: string, email: string, acceptedAt: string): Promise<boolean>
  listDueForEmail(nowIso: string, limit: number): Promise<UserInvitationWithUser[]>
}

export interface NotificationDigestPort {
  listDigestUsers(tenantId: string): Promise<DigestUserRecord[]>
  listDigestNotifications(tenantId: string, userId: string, sinceIso: string, nowIso: string): Promise<Array<{ id: string; title: string; body: string; projectId: string | null; itemId: string | null; linkUrl: string | null; createdAt: string; projectArchived: boolean | null }>>
  lastDigestAt(tenantId: string, userId: string): Promise<string | null>
  claimRun(tenantId: string, userId: string, localDate: string, nowIso: string): Promise<string | null>
  markRunSent(tenantId: string, runId: string, itemCount: number, sentAt: string): Promise<void>
  markRunEmpty(tenantId: string, runId: string, sentAt: string): Promise<void>
  markRunFailed(tenantId: string, runId: string, error: string, updatedAt: string): Promise<void>
}

export interface NotificationDeliveryPort {
  listDue(nowIso: string, limit: number): Promise<NotificationDeliveryWithContent[]>
  claim(tenantId: string, deliveryId: string, workerId: string, leaseExpiresAt: string, nowIso: string): Promise<boolean>
  markSent(tenantId: string, deliveryId: string, workerId: string, sentAt: string): Promise<boolean>
  markRetry(tenantId: string, deliveryId: string, workerId: string, attempts: number, errorCode: string, nextAttemptAt: string, updatedAt: string): Promise<boolean>
  markDeadLetter(tenantId: string, deliveryId: string, workerId: string, attempts: number, errorCode: string, updatedAt: string): Promise<boolean>
  markSuppressed(tenantId: string, deliveryId: string, workerId: string, errorCode: string, updatedAt: string): Promise<boolean>
  suppressPendingForProject(tenantId: string, projectId: string, errorCode: string, updatedAt: string): Promise<number>
  markPaused(tenantId: string, deliveryId: string, workerId: string, errorCode: string, updatedAt: string): Promise<boolean>
  listDeadLetters(tenantId: string, limit: number): Promise<NotificationDeliveryWithContent[]>
  requeueDeadLetter(tenantId: string, deliveryId: string, nextAttemptAt: string): Promise<boolean>
  stats(tenantId: string, nowIso: string): Promise<NotificationDeliveryStats>
}

export interface NotificationProjectFilterItem {
  projectId: string
  name: string
  enabled: boolean
}

export interface NotificationProjectFilterPageResult {
  items: NotificationProjectFilterItem[]
  total: number
}

export interface NotificationProjectFilterPort {
  listEligibleProjects(tenantId: string, userId: string, page: { limit: number; offset: number }): Promise<NotificationProjectFilterPageResult>
  isEligibleProject(tenantId: string, userId: string, projectId: string): Promise<boolean>
  setExcluded(context: PersistenceContext, projectId: string, excluded: boolean): Promise<void>
  listExclusions(tenantId: string): Promise<Array<{ userId: string; projectId: string }>>
}

export interface NotificationPreferencesPort {
  getUserPreferences(tenantId: string, userId: string): Promise<NotificationPreferenceRow[]>
  saveUserPreference(tenantId: string, userId: string, eventKey: string, input: { enabled: boolean; emailEnabled: boolean; emailTiming: 'IMMEDIATE' | 'DIGEST' | 'BOTH' }): Promise<void>
  deleteUserPreferences(tenantId: string, userId: string): Promise<void>
  getUserTimezone(tenantId: string, userId: string): Promise<string | null>
  saveUserTimezone(tenantId: string, userId: string, timezone: string): Promise<void>
}

export interface NotificationCenterPort {
  list(context: PersistenceContext, query: NotificationListQuery): Promise<NotificationPage>
  get(context: PersistenceContext, notificationId: string, nowIso: string): Promise<NotificationRecord | null>
  countUnread(context: PersistenceContext, nowIso: string, retentionCutoff: string): Promise<number>
  markRead(context: PersistenceContext, notificationId: string, readAt: string): Promise<boolean>
  markAllRead(context: PersistenceContext, readAt: string, nowIso: string, retentionCutoff: string): Promise<number>
}

export interface ItemWatchPort {
  isWatching(tenantId: string, itemId: string, userId: string): Promise<boolean>
  watch(context: PersistenceContext, projectId: string, itemId: string, userId: string): Promise<void>
  unwatch(context: PersistenceContext, projectId: string, itemId: string, userId: string): Promise<void>
}

export interface NotificationCatalogOverrideInput {
  eventKey: string
  enabled: boolean
  mandatory: boolean
  defaultEnabled: boolean
  defaultEmailEnabled: boolean
  defaultEmailTiming: 'IMMEDIATE' | 'DIGEST' | 'BOTH'
}

export interface NotificationExpansionPort {
  getItem(tenantId: string, projectId: string, itemId: string): Promise<NotificationItemSnapshot | null>
  getProjectNotificationState(tenantId: string, projectId: string): Promise<{ isArchived: boolean } | null>
  listItemWatchers(tenantId: string, itemId: string): Promise<string[]>
  listProjectRecipients(tenantId: string, projectId: string): Promise<string[]>
  findUserByEmailInProject(tenantId: string, projectId: string, email: string): Promise<string | null>
  listUserPreferences(tenantId: string): Promise<NotificationPreferenceRow[]>
  listCatalogOverrides(tenantId: string): Promise<NotificationCatalogOverrideRow[]>
  saveCatalogOverrides(context: PersistenceContext, entries: NotificationCatalogOverrideInput[]): Promise<void>
  getUserEmail(tenantId: string, userId: string): Promise<string | null>
  listDueItems(tenantId: string, horizonDate: string): Promise<Array<{ id: string; projectId: string; title: string; dueDate: string; assigneeId: string | null }>>
  createNotifications(inputs: NewNotificationRecord[]): Promise<CreatedNotificationRecord[]>
  createDeliveries(inputs: NewNotificationDeliveryRecord[]): Promise<void>
}

export type TenantNotificationSettingsPatch = Partial<Omit<TenantNotificationSettingsRecord, 'tenantId' | 'updatedAt'>>

export interface NotificationSettingsPort {
  listEnabledTenants(): Promise<Array<{ tenantId: string; timezone: string }>>
  listConfiguredTenants(): Promise<string[]>

  getTenantSettings(context: PersistenceContext): Promise<TenantNotificationSettingsRecord | null>
  saveTenantSettings(context: PersistenceContext, input: TenantNotificationSettingsPatch): Promise<TenantNotificationSettingsRecord>
  isEnabled(context: PersistenceContext): Promise<boolean>
  getEmailSettings(context: PersistenceContext): Promise<TenantEmailSettingsRecord | null>
  saveEmailSettings(context: PersistenceContext, input: Partial<Omit<TenantEmailSettingsRecord, 'tenantId' | 'updatedAt'>>): Promise<TenantEmailSettingsRecord>
}

export interface NotificationIncidentPort {
  findOpen(tenantId: string, kind: NotificationIncidentKind): Promise<NotificationIncidentRecord | null>
  create(tenantId: string, kind: NotificationIncidentKind, causeCode: string | null, nowIso: string): Promise<NotificationIncidentRecord>
  increment(tenantId: string, incidentId: string, causeCode: string | null, nowIso: string): Promise<NotificationIncidentRecord | null>
  markAlert(tenantId: string, incidentId: string, alertAt: string, cooldownCutoffIso: string): Promise<boolean>
  resolve(tenantId: string, incidentId: string, resolvedAt: string): Promise<boolean>
  remove(tenantId: string, incidentId: string): Promise<void>
  list(tenantId: string, limit: number): Promise<NotificationIncidentRecord[]>
  listAlertRecipients(tenantId: string): Promise<NotificationIncidentRecipient[]>
}

export interface NotificationMaintenancePort {
  purgeNotifications(tenantId: string, cutoffIso: string, limit: number): Promise<number>
  purgeEvents(tenantId: string, cutoffIso: string, limit: number): Promise<number>
  purgeDeliveries(tenantId: string, cutoffIso: string, limit: number): Promise<number>
}

export interface PersistencePorts extends PersistenceTransaction {
  health: HealthPort
  domainEvents: DomainEventPort
  attachmentSettings: TenantAttachmentSettingsPort
  notifications: NotificationSettingsPort
  notificationEvents: NotificationEventPort
  notificationExpansion: NotificationExpansionPort
  itemWatches: ItemWatchPort
  notificationCenter: NotificationCenterPort
  notificationPreferences: NotificationPreferencesPort
  notificationProjectFilters: NotificationProjectFilterPort
  notificationDeliveries: NotificationDeliveryPort
  notificationDigest: NotificationDigestPort
  notificationMaintenance: NotificationMaintenancePort
  notificationIncidents: NotificationIncidentPort
  userInvitations: UserInvitationPort
  presence: PresencePort
  tenants: TenantPort
  apiKeys: ApiKeyPort
  loginAttempts: LoginAttemptPort
  idempotency: IdempotencyPort
  batch: BatchMutationPort
  planningGapSnapshots: PlanningGapSnapshotPort
  exportMappings: ExportMappingPort
  integrations: IntegrationPort
  oauth: OAuthPort
  unitOfWork: UnitOfWork
}

/** Status/column transition inputs use shared domain enums, not database enums. */
export interface ItemStatusTransition {
  status: TaskStatus
  columnBaseStatus: ColumnBaseStatus
  priority?: Priority
  boardMode?: BoardMode
  memberRole?: MemberRole
}
