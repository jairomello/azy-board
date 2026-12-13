export const MAX_FOCUS_IDS = 20

/** Normaliza o contrato `?focus=id1,id2`: trim, dedupe, vazios fora e limite. */
export function parseFocusIds(value: string | null | undefined): string[] {
  if (!value) return []
  const seen = new Set<string>()
  const ids: string[] = []
  for (const raw of value.split(',')) {
    const id = raw.trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    ids.push(id)
    if (ids.length >= MAX_FOCUS_IDS) break
  }
  return ids
}

export interface FocusTarget {
  id: string
  status?: string | null
}

/** Separa alvos exibíveis de IDs ausentes/arquivados, sem expor conteúdo. */
export function resolveFocusTargets(ids: readonly string[], items: readonly FocusTarget[]): { validIds: string[]; missing: number } {
  const byId = new Map(items.map(item => [item.id, item]))
  const validIds: string[] = []
  for (const id of ids) {
    const item = byId.get(id)
    if (item && item.status !== 'ARCHIVED') validIds.push(id)
  }
  return { validIds, missing: ids.length - validIds.length }
}
