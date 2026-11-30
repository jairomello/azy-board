import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Column } from '../model/types'

// Peso de avanço da coluna: o valor derivado aparece como sugestão (placeholder) e a ação
// de restaurar volta ao derivado. Sem override, o campo fica vazio e vale o derivado.
export function ColumnWeightControl({ column, derivedWeight, isAdmin, onUpdate }: {
  column: Column
  derivedWeight: number
  isAdmin: boolean
  onUpdate: (id: string, weight: number | null) => Promise<void>
}) {
  const { t } = useTranslation('settings')
  const override = column.progressWeightOverride ?? null
  const effective = column.progressWeight ?? derivedWeight
  const [draft, setDraft] = useState(override === null ? '' : String(override))

  function commit() {
    const trimmed = draft.trim()
    if (trimmed === '') {
      if (override !== null) void onUpdate(column.id, null)
      return
    }
    const parsed = Number.parseInt(trimmed, 10)
    if (!Number.isFinite(parsed)) { setDraft(override === null ? '' : String(override)); return }
    const clamped = Math.max(0, Math.min(100, parsed))
    if (clamped === override) { setDraft(String(clamped)); return }
    void onUpdate(column.id, clamped)
  }

  return (
    <span className="flex items-center gap-1.5">
      <label className="text-xs text-muted-foreground" htmlFor={`column-weight-${column.id}`}>{t('columnProgressWeight')}</label>
      <input
        id={`column-weight-${column.id}`}
        type="number"
        min={0}
        max={100}
        inputMode="numeric"
        value={draft}
        placeholder={String(derivedWeight)}
        disabled={!isAdmin}
        onChange={event => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); commit() } }}
        className="w-16 rounded-lg border border-input bg-background px-2 py-1 text-xs tabular-nums disabled:opacity-60"
        aria-label={`${t('columnProgressWeight')} ${column.name}`}
      />
      <span className="text-xs tabular-nums text-muted-foreground" data-column-weight-effective={column.id}>{effective}%</span>
      {isAdmin && override !== null && (
        <button
          type="button"
          onClick={() => { setDraft(''); void onUpdate(column.id, null) }}
          title={t('columnProgressWeightReset')}
          aria-label={`${t('columnProgressWeightReset')} ${column.name}`}
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      )}
    </span>
  )
}
