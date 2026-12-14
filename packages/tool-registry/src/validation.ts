import { isRegisteredTool, PROJECTION_FIELDS, requiredFieldsFor, toolFields } from './fields.js'
import { normalizeDurationArguments } from './duration.js'
import { PLANNING_GAP_LIMITS, TOOL_TEXT_LIMITS } from './limits.js'
import { isIconName } from '@azy-board/ui-contracts'
import { parseCommentBody, UPDATED_WITHIN_VALUES } from '@azy-board/domain'

// Campos internos injetados por harness/executores que não fazem parte do schema
// exposto (ex.: assistantHarness adiciona atomic: true em batch; T25 injeta as
// pré-condições aprovadas expected* na execução).
export const INTERNAL_ARG_ALLOWLIST: ReadonlySet<string> = new Set(['atomic', 'idempotencyKey', 'agentRunId', 'expectedSquadId', 'expectedRole', 'expectedName', 'expectedColor', 'expectedCode'])

export function assertNonEmptyString(value: unknown, field: string, maxLength = 200): asserts value is string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`${field} deve ser uma string não vazia`)
  }
  if (value.trim().length > maxLength) {
    throw new Error(`${field} excede o limite de ${maxLength} caracteres (recebido: ${value.trim().length})`)
  }
}

export function assertEnum(value: unknown, field: string, values: readonly string[]): void {
  if (typeof value !== 'string' || !values.includes(value)) {
    throw new Error(`${field} inválido; valores aceitos: ${values.join(', ')}`)
  }
}

export function assertStringArray(value: unknown, field: string, maxLength = 100): asserts value is string[] {
  if (!Array.isArray(value) || value.length > maxLength || value.some(item => typeof item !== 'string' || !item.trim())) {
    throw new Error(`${field} deve ser uma lista de até ${maxLength} strings não vazias`)
  }
}

export function assertNonNegativeNumber(value: unknown, field: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(`${field} deve ser um número não negativo`)
  }
}

function assertNonNegativeInteger(value: unknown, field: string): void {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new Error(`${field} deve ser um inteiro não negativo`)
  }
}

export function assertIsoDate(value: unknown, field: string): void {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) {
    throw new Error(`${field} deve ser uma data ISO válida`)
  }
}

// Link externo: mesma regra da API (itemLinkUrlSchema) — HTTP/HTTPS sem
// credenciais embutidas, dentro do limite de tamanho.
export function assertHttpUrl(value: unknown, field: string): void {
  assertNonEmptyString(value, field, TOOL_TEXT_LIMITS.url)
  try {
    const parsed = new URL(value as string)
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error('invalid')
  } catch {
    throw new Error(`${field} deve ser uma URL HTTP ou HTTPS válida, sem credenciais`)
  }
}

// Card T24 — edição de sprint/versão por `changes` (SET/CLEAR), com campos
// permitidos e campos anuláveis por entidade.
const SPRINT_EDIT_FIELDS = ['name', 'startDate', 'endDate'] as const
const VERSION_EDIT_FIELDS = ['name', 'releaseDate', 'description', 'status'] as const
const VERSION_CLEARABLE_FIELDS = ['releaseDate', 'description'] as const
const VERSION_STATUSES = ['PLANNED', 'IN_DEV', 'RELEASED', 'CANCELLED'] as const

function assertIsoDay(value: unknown, field: string): void {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`${field} deve ser uma data no formato AAAA-MM-DD`)
}

function isValidIsoDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function addCalendarDays(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + count)
  return date.toISOString().slice(0, 10)
}

/** Normaliza somente a ferramenta nova; list_tasks mantém seu contrato intacto. */
export function normalizePlanningGapArguments(args: Record<string, unknown>, actorUserId?: string): Record<string, unknown> {
  // O modelo às vezes envia `scope` como texto livre; scope é opcional e um
  // texto nunca é um escopo válido — coage para null para não falhar a consulta.
  if (args.scope != null && (typeof args.scope !== 'object' || Array.isArray(args.scope))) {
    args = { ...args, scope: null }
  }
  const referenceDate = args.referenceDate
  const timeZone = args.timeZone
  const hasReference = referenceDate !== undefined && referenceDate !== null
  const hasTimeZone = timeZone !== undefined && timeZone !== null
  if (hasReference !== hasTimeZone) throw new Error('referenceDate e timeZone devem ser informados juntos')
  if (hasReference && !isValidIsoDay(referenceDate)) throw new Error('referenceDate deve ser uma data válida no formato AAAA-MM-DD')
  if (hasTimeZone) {
    if (typeof timeZone !== 'string' || !timeZone.trim()) throw new Error('timeZone deve ser um fuso IANA válido')
    try { new Intl.DateTimeFormat('en', { timeZone }).format(0) } catch { throw new Error('timeZone deve ser um fuso IANA válido') }
  }

  const visit = (node: unknown, depth: number): unknown => {
    if (!node || typeof node !== 'object' || Array.isArray(node)) return node
    const current = node as Record<string, unknown>
    if (current.operator === 'ALL' || current.operator === 'ANY') {
      if (!Array.isArray(current.conditions)) return node
      return { ...current, conditions: current.conditions.map(child => visit(child, depth + 1)) }
    }
    if (current.field === 'assignee' && current.operator === 'EQ' && current.value === 'me') {
      if (!actorUserId) throw new Error('O filtro assignee=me requer o ator autenticado')
      return { ...current, value: actorUserId }
    }
    if (current.field === 'dueDate' && ['EQ', 'LT', 'LTE', 'GT', 'GTE'].includes(String(current.operator))) {
      if (current.value === 'hoje' || current.value === 'amanhã') {
        if (!hasReference || !hasTimeZone) throw new Error('Datas relativas exigem referenceDate e timeZone explícitos')
        return { ...current, value: addCalendarDays(referenceDate as string, current.value === 'amanhã' ? 1 : 0) }
      }
    }
    return { ...current }
  }
  return { ...args, where: visit(args.where, 1) }
}

function validatePlanningGapWhere(where: unknown): void {
  let count = 0
  const fields = ['dueDate', 'points', 'sprint', 'version', 'assignee'] as const
  const dateOperators = ['EQ', 'LT', 'LTE', 'GT', 'GTE']
  const visit = (raw: unknown, depth: number): void => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('where.conditions[] deve ser um grupo ou condição tipada')
    count += 1
    if (count > PLANNING_GAP_LIMITS.maxConditions) throw new Error(`where excede o limite de ${PLANNING_GAP_LIMITS.maxConditions} condições`)
    const node = raw as Record<string, unknown>
    if (node.operator === 'ALL' || node.operator === 'ANY') {
      if (depth > PLANNING_GAP_LIMITS.maxDepth) throw new Error(`where excede a profundidade máxima de ${PLANNING_GAP_LIMITS.maxDepth}`)
      if (node.field != null || node.value != null || !Array.isArray(node.conditions) || node.conditions.length < 1) throw new Error('Grupos ALL/ANY exigem conditions não vazias e field/value nulos')
      for (const child of node.conditions) {
        const childOperator = child && typeof child === 'object' && !Array.isArray(child) ? (child as Record<string, unknown>).operator : null
        visit(child, childOperator === 'ALL' || childOperator === 'ANY' ? depth + 1 : depth)
      }
      return
    }
    if (typeof node.field !== 'string' || !fields.includes(node.field as typeof fields[number])) throw new Error(`field inválido; valores aceitos: ${fields.join(', ')}`)
    // Folha pode trazer conditions vazio/null (clientes strict enviam o campo);
    // apenas conditions com itens é inválido.
    if (node.conditions != null && !(Array.isArray(node.conditions) && node.conditions.length === 0)) {
      throw new Error('Condição folha não aceita conditions com itens; use conditions vazio ou null')
    }
    if (node.operator === 'IS_EMPTY' || node.operator === 'IS_NOT_EMPTY') {
      if (node.value != null) throw new Error(`${node.operator} não recebe value; use null, e não um valor inferido`)
      return
    }
    if (node.value == null) throw new Error('value null não significa IS_EMPTY; use operator IS_EMPTY explicitamente')
    if (node.field === 'dueDate') {
      if (!dateOperators.includes(String(node.operator))) throw new Error('dueDate aceita EQ ou comparações de data LT/LTE/GT/GTE')
      if (!isValidIsoDay(node.value)) throw new Error('dueDate deve ser YYYY-MM-DD, hoje ou amanhã')
    } else {
      if (node.operator !== 'EQ') throw new Error(`${node.field} aceita apenas EQ, IS_EMPTY ou IS_NOT_EMPTY`)
      if (node.field === 'points' ? typeof node.value !== 'number' || !Number.isFinite(node.value) || node.value < 0 : typeof node.value !== 'string' || !node.value.trim()) {
        throw new Error(`value inválido para ${node.field}`)
      }
    }
  }
  if (!where || typeof where !== 'object' || Array.isArray(where)) throw new Error('where deve ser um grupo ALL/ANY tipado')
  const rootOperator = (where as Record<string, unknown>).operator
  if (rootOperator !== 'ALL' && rootOperator !== 'ANY') throw new Error('where raiz deve usar operator ALL ou ANY')
  visit(where, 1)
}

// Card T25 — cor de tag no mesmo formato aceito pela UI/rotas (#RRGGBB).
function assertHexColor(value: unknown, field: string): void {
  if (typeof value !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(value)) throw new Error(`${field} deve ser um hex no formato #RRGGBB`)
}

function validatePlanningChanges(changes: unknown, allowedFields: readonly string[], clearableFields: readonly string[]): void {
  if (!Array.isArray(changes) || changes.length < 1 || changes.length > 20) throw new Error('changes deve conter entre 1 e 20 alterações')
  const seen = new Set<string>()
  for (const raw of changes as Array<Record<string, unknown>>) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || typeof raw.field !== 'string' || !allowedFields.includes(raw.field)) throw new Error(`changes[] deve conter field e operation (campos aceitos: ${allowedFields.join(', ')})`)
    if (seen.has(raw.field)) throw new Error(`Campo duplicado em changes: ${raw.field}`)
    seen.add(raw.field)
    const operation = String(raw.operation)
    if (!['SET', 'CLEAR'].includes(operation)) throw new Error(`changes[] deve informar operation para ${raw.field} (SET ou CLEAR)`)
    if (operation === 'CLEAR') {
      if (!clearableFields.includes(raw.field)) throw new Error(`${raw.field} não pode ser limpo`)
      continue
    }
    if (typeof raw.value !== 'string' || !raw.value.trim()) throw new Error(`Valor obrigatório para ${raw.field}`)
    if (raw.field === 'name') assertNonEmptyString(raw.value, 'name', TOOL_TEXT_LIMITS.name)
    if (raw.field === 'description' && raw.value.length > TOOL_TEXT_LIMITS.description) throw new Error(`description excede o limite de ${TOOL_TEXT_LIMITS.description} caracteres`)
    if (raw.field === 'status') assertEnum(raw.value, 'status', VERSION_STATUSES)
    if (raw.field === 'startDate' || raw.field === 'endDate' || raw.field === 'releaseDate') assertIsoDay(raw.value, raw.field)
  }
}

function assertCommentBody(value: unknown): void {
  if (typeof value !== 'string') throw new Error('body deve ser um texto simples')
  const parsed = parseCommentBody(value)
  if (!parsed.visibleText.trim()) throw new Error('body não pode estar vazio')
  if (parsed.invalidTokens.length > 0) throw new Error('body contém menção inválida')
  if (parsed.segments.some(segment => segment.type === 'mention')) {
    throw new Error('body deve ser texto simples com @Nome; declare as menções no campo mentions')
  }
  if (parsed.visibleLength > TOOL_TEXT_LIMITS.commentBody) {
    throw new Error(`body excede o limite de ${TOOL_TEXT_LIMITS.commentBody} caracteres visíveis`)
  }
}

export function validateToolArguments(name: string, args: Record<string, unknown> | undefined): void {
  // Fonte única: os obrigatórios vêm do registry (mesma definição que gera o
  // schema exposto), eliminando a tabela paralela que já divergiu no passado.
  if (!isRegisteredTool(name)) throw new Error(`Ferramenta desconhecida: ${name}`)
  const required = requiredFieldsFor(name)
  // Card T25 — set_member_squad.squadId é obrigatório mas aceita null (CLEAR).
  const nullableRequired = new Set(['set_member_squad.squadId'])
  for (const field of required) {
    const value = args?.[field]
    const nullable = nullableRequired.has(`${name}.${field}`)
    if (value === undefined || (value === null && !nullable) || (typeof value === 'string' && !value.trim())) throw new Error(`Campo obrigatório ausente: ${field}`)
  }
  const input = args ?? {}
  // O schema declara additionalProperties: false — aceitar campo desconhecido
  // produzia resultado silenciosamente errado (ex.: titleContains/itemIds em
  // list_tasks eram ignorados e a resposta vinha sem filtro).
  const declaredFields = toolFields[name]!.fields
  for (const key of Object.keys(input)) {
    if (!declaredFields.includes(key) && !INTERNAL_ARG_ALLOWLIST.has(key)) {
      throw new Error(`Campo desconhecido: ${key} em ${name}; campos aceitos: ${declaredFields.join(', ')}`)
    }
  }
  for (const field of ['projectId', 'itemId', 'taskId', 'sprintId', 'tagId', 'versionId', 'userId', 'columnId', 'moduleId', 'checklistId', 'checklistItemId', 'assigneeId', 'linkId', 'commentId', 'parentId']) if (field in input && input[field] != null) assertNonEmptyString(input[field], field, 128)
  if (input.page != null && (typeof input.page !== 'number' || !Number.isInteger(input.page) || input.page < 1 || input.page > 1_000_000)) {
    throw new Error('page, quando informado, deve ser um inteiro entre 1 e 1000000')
  }
  if (input.body != null) assertCommentBody(input.body)
  if (input.mentions != null) {
    if (!Array.isArray(input.mentions) || input.mentions.length > TOOL_TEXT_LIMITS.commentMentionMax || input.mentions.some(item => typeof item !== 'string' || !item.trim() || item.trim().length > 320)) {
      throw new Error(`mentions deve ser uma lista de até ${TOOL_TEXT_LIMITS.commentMentionMax} seletores não vazios (ID, e-mail ou nome exato)`)
    }
  }
  // null é tratado como "não informado" (clients strict enviam todos os campos).
  if (input.name != null) assertNonEmptyString(input.name, 'name', TOOL_TEXT_LIMITS.name)
  if (input.title != null) assertNonEmptyString(input.title, 'title', TOOL_TEXT_LIMITS.title)
  if (input.activity != null) assertNonEmptyString(input.activity, 'activity', TOOL_TEXT_LIMITS.activity)
  if (input.text != null) assertNonEmptyString(input.text, 'text', TOOL_TEXT_LIMITS.text)
  if (input.description != null) assertNonEmptyString(input.description, 'description', TOOL_TEXT_LIMITS.description)
  if (input.dueDate != null) assertIsoDate(input.dueDate, 'dueDate')
  if (input.advancedChecklists != null && typeof input.advancedChecklists !== 'boolean') throw new Error('advancedChecklists deve ser booleano')
  if (input.hideModules != null && typeof input.hideModules !== 'boolean') throw new Error('hideModules deve ser booleano')
  if (input.hideEpics != null && typeof input.hideEpics !== 'boolean') throw new Error('hideEpics deve ser booleano')
  if (input.dryRun != null && typeof input.dryRun !== 'boolean') throw new Error('dryRun deve ser booleano')
  if (input.ref != null) assertNonEmptyString(input.ref, 'ref', TOOL_TEXT_LIMITS.ref)
  if (input.columnName != null) assertNonEmptyString(input.columnName, 'columnName', TOOL_TEXT_LIMITS.columnName)
  if (input.url != null) assertHttpUrl(input.url, 'url')
  if (input.tagIds != null) assertStringArray(input.tagIds, 'tagIds')
  if (input.order != null) assertStringArray(input.order, 'order')
  if (input.durationMin != null && name !== 'create_item_log') assertNonNegativeNumber(input.durationMin, 'durationMin')
  if (name === 'create_item_log') normalizeDurationArguments(name, input)
  if (input.limit != null && (typeof input.limit !== 'number' || !Number.isInteger(input.limit) || input.limit < 1 || input.limit > 100)) {
    throw new Error('limit, quando informado, deve ser um inteiro entre 1 e 100 (omita ou envie null para o padrão)')
  }
  if (name === 'query_planning_gaps') {
    if (input.scope != null && (typeof input.scope !== 'object' || Array.isArray(input.scope))) {
      throw new Error('scope deve ser um objeto { types, statuses, moduleId, assignee, includeArchived } ou null; use where para as lacunas')
    }
    validatePlanningGapWhere(input.where)
  }
  if (input.offset != null && (typeof input.offset !== 'number' || !Number.isInteger(input.offset) || input.offset < 0)) {
    throw new Error('offset, quando informado, deve ser um inteiro não negativo')
  }
  if (name === 'list_tasks' && input.fields != null) {
    if (!Array.isArray(input.fields) || input.fields.length > 30 || input.fields.some(field => typeof field !== 'string' || !field.trim())) throw new Error('fields deve ser uma lista de até 30 nomes não vazios')
    const allowed = new Set(PROJECTION_FIELDS)
    const unknown = (input.fields as string[]).find(field => !allowed.has(field))
    if (unknown) throw new Error(`fields contém campo desconhecido: ${unknown}`)
  }
  if (name === 'list_tasks' && input.updatedWithin != null) {
    assertEnum(input.updatedWithin, 'updatedWithin', UPDATED_WITHIN_VALUES)
  }
  if ((name === 'update_item' || name === 'update_items')) {
    if (!Array.isArray(input.changes) || input.changes.length < 1 || input.changes.length > 20) throw new Error('changes deve conter entre 1 e 20 alterações')
    const fields = new Set<string>()
    const dateFields = new Set(['startDate', 'dueDate'])
    const clearableFields = new Set(['description', 'points', 'tokensInput', 'tokensOutput', 'assignee', 'assigneeLabel', 'column', 'module', 'startDate', 'dueDate', 'actualStartDate', 'actualDueDate', 'externalSource', 'externalRef', 'blockedReason', 'persona', 'goal', 'benefit', 'acceptanceCriteria', 'notes', 'version', 'costCenter', 'sprint', 'sequenceCode', 'icon', 'color'])
    const allowedFields = new Set(['title', 'description', 'priority', 'type', 'status', 'points', 'tokensInput', 'tokensOutput', 'assignee', 'assigneeLabel', 'column', 'parent', 'module', 'startDate', 'dueDate', 'actualStartDate', 'actualDueDate', 'externalSource', 'externalRef', 'blockedReason', 'persona', 'goal', 'benefit', 'acceptanceCriteria', 'notes', 'version', 'costCenter', 'sprint', 'sequenceCode', 'icon', 'color'])
    for (const raw of input.changes as Array<Record<string, unknown>>) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw) || typeof raw.field !== 'string' || !allowedFields.has(raw.field)) throw new Error('changes[] deve conter field e operation (forma mínima: [{ "field": "title", "operation": "SET" }])')
      if (fields.has(raw.field)) throw new Error(`Campo duplicado em changes: ${raw.field}`)
      fields.add(raw.field)
      if (!['SET', 'CLEAR', 'TODAY', 'OFFSET_DAYS', 'COPY_CREATED_DATE'].includes(String(raw.operation))) throw new Error(`changes[] deve informar operation para ${raw.field} (forma mínima: { "field": "${raw.field}", "operation": "SET" })`)
      if (raw.operation === 'SET' && (typeof raw.value !== 'string' || !raw.value.trim())) throw new Error(`Valor obrigatório para ${raw.field}`)
      if (raw.operation === 'CLEAR' && !clearableFields.has(raw.field)) throw new Error(`${raw.field} não pode ser limpo`)
      if (['TODAY', 'OFFSET_DAYS', 'COPY_CREATED_DATE'].includes(String(raw.operation)) && !dateFields.has(raw.field)) throw new Error(`${raw.operation} só pode ser usado em datas`)
      if (raw.operation === 'OFFSET_DAYS' && (typeof raw.value !== 'string' || !/^-?\d+$/.test(raw.value) || Math.abs(Number(raw.value)) > 36_500)) throw new Error(`Deslocamento inválido para ${raw.field}`)
      if (raw.field === 'priority' && raw.operation === 'SET') assertEnum(raw.value, 'priority', ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'])
      if (raw.field === 'type' && raw.operation === 'SET') assertEnum(raw.value, 'type', ['TASK', 'BUG'])
      if (raw.field === 'status' && raw.operation === 'SET') assertEnum(raw.value, 'status', ['NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IN_HOMOLOGATION', 'BLOCKED', 'DONE', 'CANCELLED'])
      if (raw.field === 'points' && raw.operation === 'SET' && (typeof raw.value !== 'string' || !/^\d+$/.test(raw.value))) throw new Error('points deve ser um inteiro não negativo')
      if ((raw.field === 'tokensInput' || raw.field === 'tokensOutput') && raw.operation === 'SET' && (typeof raw.value !== 'string' || !/^\d+$/.test(raw.value))) throw new Error(`${raw.field} deve ser um inteiro não negativo`)
      if (raw.field === 'sequenceCode' && raw.operation === 'SET' && (typeof raw.value !== 'string' || !/^[ESTB]\d+$/.test(raw.value))) throw new Error('sequenceCode deve seguir o padrão [ESTB]\\d+ (ex.: T12)')
      if (raw.field === 'icon' && raw.operation === 'SET' && (typeof raw.value !== 'string' || !isIconName(raw.value))) throw new Error('icon deve pertencer ao catálogo de ícones')
      if (raw.field === 'color' && raw.operation === 'SET' && (typeof raw.value !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(raw.value))) throw new Error('color deve ser um hex no formato #RRGGBB')
    }
  } else if (name === 'check_item') {
    const hasIds = typeof input.checklistId === 'string' && typeof input.checklistItemId === 'string'
    const hasSemantic = typeof input.checklistName === 'string' && (typeof input.text === 'string' || typeof input.position === 'number')
    if ((input.checklistId !== undefined && input.checklistId !== null) !== (input.checklistItemId !== undefined && input.checklistItemId !== null)) throw new Error('check_item exige checklistId e checklistItemId juntos')
    if (!hasIds && !hasSemantic) throw new Error('check_item requer IDs ou checklistName + text/position (forma mínima: { "checklistName": "Checklist", "text": "Passo", "checked": true })')
  } else if (name === 'check_items') {
    if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 100) throw new Error('items deve conter entre 1 e 100 entradas')
    for (const [index, raw] of (input.items as unknown[]).entries()) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`items[${index}] deve ser um objeto`)
      const entry = raw as Record<string, unknown>
      if (typeof entry.itemId !== 'string' || !entry.itemId.trim()) throw new Error(`items[${index}].itemId é obrigatório`)
      if (typeof entry.checked !== 'boolean') throw new Error(`items[${index}].checked deve ser booleano`)
      const hasIds = typeof entry.checklistId === 'string' && typeof entry.checklistItemId === 'string'
      const hasSemantic = typeof entry.checklistName === 'string' && (typeof entry.text === 'string' || typeof entry.position === 'number')
      if ((entry.checklistId != null) !== (entry.checklistItemId != null)) throw new Error(`items[${index}] exige checklistId e checklistItemId juntos`)
      if (!hasIds && !hasSemantic) throw new Error(`items[${index}] requer IDs ou checklistName + text/position`)
    }
  } else if (name === 'set_item_tokens') {
    if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 500) throw new Error('items deve conter entre 1 e 500 entradas')
    for (const [index, raw] of (input.items as unknown[]).entries()) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`items[${index}] deve ser um objeto`)
      const entry = raw as Record<string, unknown>
      if (typeof entry.itemId !== 'string' || !entry.itemId.trim()) throw new Error(`items[${index}].itemId é obrigatório`)
      const hasInput = entry.tokensInput !== undefined && entry.tokensInput !== null
      const hasOutput = entry.tokensOutput !== undefined && entry.tokensOutput !== null
      if (!hasInput && !hasOutput) throw new Error(`items[${index}] requer tokensInput e/ou tokensOutput (forma mínima: { "itemId": "<id>", "tokensInput": 1200 })`)
      for (const tokenField of ['tokensInput', 'tokensOutput'] as const) {
        const value = entry[tokenField]
        if (value === undefined || value === null) continue
        assertNonNegativeInteger(value, `items[${index}].${tokenField}`)
      }
    }
  } else if (name === 'update_checklist_item') {
    const changes = input.changes
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new Error('changes deve ser um objeto')
    const value = changes as Record<string, unknown>
    const allowed = new Set(['text', 'checked', 'dueDate', 'assigneeId', 'description'])
    for (const key of Object.keys(value)) if (!allowed.has(key)) throw new Error(`Campo de alteração inválido: ${key}`)
    if (value.text !== undefined && value.text !== null) assertNonEmptyString(value.text, 'text', TOOL_TEXT_LIMITS.text)
    if (value.checked !== undefined && value.checked !== null && typeof value.checked !== 'boolean') throw new Error('checked deve ser booleano')
    if (value.dueDate !== undefined && value.dueDate !== null) assertIsoDate(value.dueDate, 'dueDate')
    if (value.assigneeId !== undefined && value.assigneeId !== null) assertNonEmptyString(value.assigneeId, 'assigneeId', 128)
    if (value.description !== undefined && value.description !== null && typeof value.description !== 'string') throw new Error('description deve ser uma string')
    if (typeof value.description === 'string' && value.description.length > TOOL_TEXT_LIMITS.description) throw new Error(`description excede o limite de ${TOOL_TEXT_LIMITS.description} caracteres`)
    const hasIds = typeof input.checklistId === 'string' && typeof input.checklistItemId === 'string'
    const hasSemantic = typeof input.checklistName === 'string' && (typeof input.text === 'string' || typeof input.position === 'number')
    if ((input.checklistId !== undefined && input.checklistId !== null) !== (input.checklistItemId !== undefined && input.checklistItemId !== null)) throw new Error('update_checklist_item exige checklistId e checklistItemId juntos')
    if (!hasIds && !hasSemantic) throw new Error('update_checklist_item requer IDs ou checklistName + text/position')
  } else if (name === 'update_checklist') {
    const changes = input.changes
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new Error('changes deve ser um objeto com name e/ou position (forma mínima: { "name": "Nova checklist" })')
    const value = changes as Record<string, unknown>
    for (const key of Object.keys(value)) if (!['name', 'position'].includes(key)) throw new Error(`Campo de alteração inválido: ${key}`)
    if (value.name !== undefined && value.name !== null) assertNonEmptyString(value.name, 'name', TOOL_TEXT_LIMITS.name)
    if (value.position !== undefined && value.position !== null) assertNonNegativeInteger(value.position, 'position')
  } else if (name === 'update_item_log') {
    const changes = input.changes
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new Error('changes deve ser um objeto com activity e/ou durationMin (forma mínima: { "activity": "Texto" })')
    const value = changes as Record<string, unknown>
    for (const key of Object.keys(value)) if (!['activity', 'durationMin'].includes(key)) throw new Error(`Campo de alteração inválido: ${key}`)
    if (value.activity !== undefined && value.activity !== null) assertNonEmptyString(value.activity, 'activity', TOOL_TEXT_LIMITS.activity)
    if (value.durationMin !== undefined && value.durationMin !== null) assertNonNegativeNumber(value.durationMin, 'durationMin')
  } else if (name === 'update_sprint') {
    validatePlanningChanges(input.changes, SPRINT_EDIT_FIELDS, [])
  } else if (name === 'update_version') {
    validatePlanningChanges(input.changes, VERSION_EDIT_FIELDS, VERSION_CLEARABLE_FIELDS)
  } else if ('changes' in input && (typeof input.changes !== 'object' || input.changes === null || Array.isArray(input.changes))) throw new Error('changes deve ser um objeto')
  // Card T25 — composição de squad e edições de cadastros.
  if (name === 'set_member_squad') {
    if (input.squadId !== null && input.squadId !== undefined) assertNonEmptyString(input.squadId, 'squadId', 128)
  }
  if (name === 'update_tag') {
    const hasChange = ['name', 'color'].some(field => input[field] !== undefined && input[field] !== null)
    if (!hasChange) throw new Error('update_tag exige ao menos um de name ou color')
    if (input.color != null) assertHexColor(input.color, 'color')
  }
  if (name === 'update_cost_center') {
    const hasChange = ['code', 'description'].some(field => input[field] !== undefined && input[field] !== null)
    if (!hasChange) throw new Error('update_cost_center exige ao menos um de code ou description')
  }
  if (name === 'update_items') {
    const filters = input.filters
    if (!filters || typeof filters !== 'object' || Array.isArray(filters)) throw new Error('filters deve ser um objeto')
    const value = filters as Record<string, unknown>
    const hasFilter = ['itemIds', 'types', 'statuses', 'sprint', 'version', 'module', 'assignee', 'parent', 'column', 'tag', 'titleContains', 'onlyLeaves'].some(field => value[field] !== null && value[field] !== undefined)
    if (!hasFilter && value.matchAll !== true) throw new Error('Informe filtros ou confirme matchAll (forma mínima: { "matchAll": true } ou { "sprint": "CURRENT" })')
    if (value.itemIds !== null && value.itemIds !== undefined) assertStringArray(value.itemIds, 'itemIds', 500)
    if (value.types !== null && value.types !== undefined) {
      assertStringArray(value.types, 'types', 4)
      for (const type of value.types) assertEnum(type, 'type', ['EPIC', 'STORY', 'TASK', 'BUG'])
    }
    if (value.statuses !== null && value.statuses !== undefined) {
      assertStringArray(value.statuses, 'statuses', 5)
      for (const status of value.statuses) assertEnum(status, 'status', ['NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IN_HOMOLOGATION', 'BLOCKED', 'DONE', 'CANCELLED'])
    }
  }
  if (name === 'update_item_link') {
    const hasChange = ['name', 'url', 'description'].some(field => input[field] !== undefined && input[field] !== null)
    if (!hasChange) throw new Error('update_item_link exige ao menos um de name, url ou description')
  }
  // Card T52 — dependências entre itens (grafo FS/SS/SF/FF).
  if (name === 'create_item_dependency' || name === 'update_item_dependency') {
    if (name === 'create_item_dependency' && (input.dependsOnItemId == null || input.dependsOnItemId === '')) throw new Error('create_item_dependency requer dependsOnItemId')
    if (name === 'update_item_dependency') {
      const hasChange = ['dependsOnItemId', 'dependsOnProjectId', 'dependencyType', 'lagDays'].some(field => input[field] !== undefined && input[field] !== null)
      if (!hasChange) throw new Error('update_item_dependency exige ao menos um de dependsOnItemId, dependsOnProjectId, dependencyType ou lagDays')
    }
    if (input.dependsOnItemId != null) assertNonEmptyString(input.dependsOnItemId, 'dependsOnItemId', 128)
    if (input.dependsOnProjectId != null) assertNonEmptyString(input.dependsOnProjectId, 'dependsOnProjectId', 128)
    if (input.dependencyType != null) assertEnum(input.dependencyType, 'dependencyType', ['FS', 'SS', 'SF', 'FF'])
    if (input.lagDays != null && !Number.isInteger(input.lagDays)) throw new Error('lagDays deve ser um inteiro')
  }
  if (name === 'create_version') {
    if (input.status != null) assertEnum(input.status, 'status', VERSION_STATUSES)
    if (input.releaseDate != null) assertIsoDay(input.releaseDate, 'releaseDate')
  }
  // Coluna com vários status (modo mapeado): o status escolhido precisa pertencer à coluna.
  if (name === 'move_task' && input.status != null) {
    assertEnum(input.status, 'status', ['NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IN_HOMOLOGATION', 'BLOCKED', 'DONE', 'CANCELLED'])
  }
  if (name === 'create_task' && input.status != null) {
    assertEnum(input.status, 'status', ['NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'IN_HOMOLOGATION', 'BLOCKED', 'DONE', 'CANCELLED'])
  }
  if (name === 'get_dashboard_metrics') {
    assertEnum(input.metric, 'metric', ['snapshot', 'burnup', 'aging', 'hours', 'sprint', 'tokens'])
    if (input.type != null) assertEnum(input.type, 'type', ['TASK', 'BUG'])
    if (input.from != null) assertIsoDate(input.from, 'from')
    if (input.to != null) assertIsoDate(input.to, 'to')
    if (input.includeItems != null && typeof input.includeItems !== 'boolean') throw new Error('includeItems deve ser booleano')
    if (input.limit != null && (!Number.isInteger(input.limit) || (input.limit as number) < 1 || (input.limit as number) > 100)) throw new Error('limit deve ser inteiro entre 1 e 100')
    if (input.cursor != null) assertNonEmptyString(input.cursor, 'cursor', 4096)
    if (input.detail != null) assertEnum(input.detail, 'detail', ['wip', 'blocked', 'overdue', 'remaining'])
  }
  if (name === 'batch_move') {
    assertStringArray(input.itemIds, 'itemIds', 500)
    if ((input.itemIds as string[]).length < 1) throw new Error('itemIds deve conter entre 1 e 500 IDs')
    assertNonEmptyString(input.columnName, 'columnName', TOOL_TEXT_LIMITS.columnName)
  }
  if (name === 'batch' || name === 'create_project_structure') {
    if (!Array.isArray(input.operations) || input.operations.length < 1 || input.operations.length > 50) throw new Error('operations deve conter entre 1 e 50 entradas')
    const refs = new Set<string>()
    const typesByRef = new Map<string, string>()
    for (const operation of input.operations as Array<{ tool?: unknown; args?: Record<string, unknown> }>) {
      if (operation.tool !== 'create_task' || !operation.args) throw new Error('Operação de lote inválida')
      assertNonEmptyString(operation.args.ref, 'ref', TOOL_TEXT_LIMITS.ref)
      assertNonEmptyString(operation.args.title, 'title', TOOL_TEXT_LIMITS.title)
      assertEnum(operation.args.type, 'type', ['EPIC', 'STORY', 'TASK', 'BUG'])
      if (operation.args.assignToCurrentUser != null && typeof operation.args.assignToCurrentUser !== 'boolean') throw new Error('assignToCurrentUser deve ser booleano')
      const type = operation.args.type as string
      const parentRef = typeof operation.args.parentRef === 'string' ? operation.args.parentRef : null
      if (parentRef && !refs.has(parentRef)) throw new Error(`parentRef desconhecido ou fora de ordem: ${parentRef}`)
      // EPIC sempre precisa de moduleName e não tem parent
      if (type === 'EPIC') {
        if (parentRef) throw new Error('EPIC não pode ter parentRef')
        if (typeof operation.args.moduleName !== 'string' || !operation.args.moduleName.trim()) throw new Error('EPIC deve informar moduleName')
      }
      if (type !== 'EPIC' && operation.args.moduleName !== null && operation.args.moduleName !== undefined) throw new Error(`${type} não deve informar moduleName`)
      // Validação de hierarquia: STORY precisa de EPIC como parent; TASK/BUG precisa de STORY, TASK ou BUG.
      // Para projetos SIMPLE, TASK/BUG podem não ter parentRef (o servidor atribui ao simpleStoryId automaticamente).
      if (type === 'STORY' && (!parentRef || typesByRef.get(parentRef) !== 'EPIC')) throw new Error('STORY deve ter um EPIC anterior como parentRef')
      if ((type === 'TASK' || type === 'BUG') && parentRef && !['STORY', 'TASK', 'BUG'].includes(typesByRef.get(parentRef) ?? '')) throw new Error(`${type} com parentRef deve apontar para uma STORY, TASK ou BUG anterior`)
      if (refs.has(operation.args.ref)) throw new Error(`ref duplicado: ${operation.args.ref}`)
      refs.add(operation.args.ref)
      typesByRef.set(operation.args.ref as string, type)
    }
  }
}
