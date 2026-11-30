import { COLUMN_STATUS_CATALOG, type ColumnBaseStatus } from '@azy-board/domain'

/**
 * Rascunho do mapeamento status → coluna no editor "Colunas e status": para cada coluna
 * (pelo id), a lista de status na ordem da coluna (o primeiro é o padrão). Os status
 * fora de todas as colunas formam o painel "Status não mapeados".
 */
export type MappingDraft = Record<string, ColumnBaseStatus[]>

/** Contêiner do painel "Status não mapeados" no arrasto. */
export const UNMAPPED_CONTAINER = '__unmapped__'

export function draftFrom(entries: Array<{ id: string; statuses: ColumnBaseStatus[] }>): MappingDraft {
  return Object.fromEntries(entries.map(entry => [entry.id, [...entry.statuses]]))
}

/** Assinatura estável do rascunho: muda só quando colunas ou status mudam. */
export function draftSignature(draft: MappingDraft): string {
  return Object.keys(draft).sort().map(id => id + ':' + draft[id]!.join(',')).join('|')
}

export function sameDraft(a: MappingDraft, b: MappingDraft): boolean {
  return draftSignature(a) === draftSignature(b)
}

/** Status sem coluna no rascunho, na ordem do catálogo. */
export function unmappedStatuses(draft: MappingDraft): ColumnBaseStatus[] {
  const mapped = new Set(Object.values(draft).flat())
  return COLUMN_STATUS_CATALOG.filter(status => !mapped.has(status))
}

/** Coluna onde o status está no rascunho, ou o painel de não mapeados. */
export function containerOf(draft: MappingDraft, status: ColumnBaseStatus): string {
  for (const [id, statuses] of Object.entries(draft)) if (statuses.includes(status)) return id
  return UNMAPPED_CONTAINER
}

/**
 * Move o status para o contêiner de destino, na posição pedida (no fim, se omitida).
 * Um status fica em uma única coluna: ele sai de onde estava. Levar ao painel de não
 * mapeados só o tira das colunas.
 */
export function moveStatus(draft: MappingDraft, status: ColumnBaseStatus, target: string, index?: number): MappingDraft {
  const next: MappingDraft = Object.fromEntries(Object.entries(draft).map(([id, statuses]) => [id, statuses.filter(item => item !== status)]))
  if (target === UNMAPPED_CONTAINER || !(target in next)) return next
  const list = next[target]!
  const at = index === undefined ? list.length : Math.max(0, Math.min(index, list.length))
  list.splice(at, 0, status)
  return next
}

/** Torna o status o padrão da coluna (primeiro da lista). */
export function makeDefault(draft: MappingDraft, columnId: string, status: ColumnBaseStatus): MappingDraft {
  return moveStatus(draft, status, columnId, 0)
}

/**
 * Concilia um rascunho com alterações ainda não salvas quando as colunas do servidor
 * mudam (coluna criada, renomeada, excluída ou peso alterado): as colunas que já
 * existiam mantêm o rascunho; a coluna excluída sai (os status dela ficam sem coluna);
 * a coluna nova entra com os status do servidor que o rascunho ainda não usa.
 */
export function reconcileDraft(draft: MappingDraft, server: MappingDraft): MappingDraft {
  const kept = Object.keys(server).filter(id => id in draft)
  const used = new Set(kept.flatMap(id => draft[id]!))
  return Object.fromEntries(Object.keys(server).map(id => [id, id in draft ? [...draft[id]!] : server[id]!.filter(status => !used.has(status))]))
}
