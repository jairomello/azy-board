/**
 * Texto do histórico do card realocado pela gravação do mapeamento de status. Fica num só
 * lugar para os dois adapters gravarem a mesma entrada.
 */
export function statusMappingRelocationActivity(fromColumnName: string | null, toColumnName: string): string {
  return `Movido de '${fromColumnName ?? 'sem coluna'}' para '${toColumnName}' pelo mapeamento de status`
}
