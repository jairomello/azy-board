import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Loader2, X } from 'lucide-react'
import { orderMappableColumns, statusCategory } from '@azy-board/domain'
import { STATUS_CATEGORY_CHIP, STATUS_CATEGORY_DOT } from '../../../lib/statusCategory'
import type { Column } from '../model/types'
import { mappingIssueText, type StatusMappingConversion, type StatusMappingEntry } from './statusMappingText'

interface Props {
  columns: Column[]
  onLoad: () => Promise<StatusMappingConversion>
  onConvert: (mapping: StatusMappingEntry[]) => Promise<void>
  onClose: () => void
}

/**
 * Conversão de um projeto clássico para "Colunas e status": mostra o status que cada coluna
 * recebe, as colunas que ficam sem status e quantos cards ficam com alerta. Nenhum card
 * muda de lugar; o ajuste fino é feito depois, no editor.
 */
export function LegacyConversionDialog({ columns, onLoad, onConvert, onClose }: Props) {
  const { t } = useTranslation(['settings', 'common'])
  const [preview, setPreview] = useState<StatusMappingConversion | null>(null)
  const [loading, setLoading] = useState(true)
  const [converting, setConverting] = useState(false)
  const [error, setError] = useState('')
  const ordered = orderMappableColumns(columns)
  // A prévia é carregada ao abrir e depois de uma falha; a referência evita recarregar a
  // cada render quando o pai passa uma função nova.
  const onLoadRef = useRef(onLoad)
  onLoadRef.current = onLoad

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setPreview(await onLoadRef.current())
    } catch (caught) {
      setPreview(null)
      setError(caught instanceof Error ? caught.message : t('settings:statusMappingConvertError'))
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => { void load() }, [load])

  async function convert() {
    if (!preview) return
    setConverting(true)
    setError('')
    try {
      await onConvert(preview.mapping)
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('settings:statusMappingConvertError'))
      // As colunas podem ter mudado desde a prévia: recalcula para o admin rever.
      await load()
    } finally {
      setConverting(false)
    }
  }

  const name = (id: string) => columns.find(column => column.id === id)?.name ?? ''
  const statusesOf = (columnId: string) => preview?.mapping.find(entry => entry.columnId === columnId)?.statuses ?? []

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50" onClick={converting ? undefined : onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby="legacy-conversion-title" data-legacy-conversion className="relative flex max-h-[85vh] w-full max-w-lg flex-col rounded-xl border border-border bg-card shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <h3 id="legacy-conversion-title" className="font-semibold text-foreground">{t('settings:statusMappingConvertTitle')}</h3>
          <button type="button" onClick={onClose} disabled={converting} aria-label={t('common:close')} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-3 overflow-y-auto px-5 py-4 text-sm">
          <p className="text-muted-foreground">{t('settings:statusMappingConvertIntro')}</p>
          {loading && <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />{t('settings:statusMappingConvertLoading')}</p>}
          {preview && !loading && <>
            <ul aria-label={t('settings:statusMappingConvertColumns')} className="space-y-1.5">
              {ordered.map(column => {
                const statuses = statusesOf(column.id)
                return (
                  <li key={column.id} data-conversion-column={column.name} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2">
                    <span className="font-medium text-foreground">{column.name}</span>
                    <span className="flex flex-wrap justify-end gap-1">
                      {statuses.length === 0 && <span className="text-xs italic text-muted-foreground">{t('settings:statusMappingConvertNoStatus')}</span>}
                      {statuses.map(status => {
                        const category = statusCategory(status)
                        return (
                          <span key={status} className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ring-1 ${category ? STATUS_CATEGORY_CHIP[category] : 'ring-border'}`}>
                            {category && <span className={`h-1.5 w-1.5 rounded-full ${STATUS_CATEGORY_DOT[category]}`} aria-hidden />}
                            {t(`common:status.${status}`)}
                          </span>
                        )
                      })}
                    </span>
                  </li>
                )
              })}
            </ul>
            {preview.duplicates.map(duplicate => (
              <p key={duplicate.status} data-conversion-duplicate={duplicate.status} className="text-xs text-muted-foreground">
                {t('settings:statusMappingConvertDuplicate', {
                  status: t(`common:status.${duplicate.status}`),
                  kept: name(duplicate.keptColumnId),
                  columns: duplicate.emptiedColumnIds.map(name).join(', '),
                  count: duplicate.emptiedColumnIds.length,
                })}
              </p>
            ))}
            <p data-conversion-alerted={preview.alertedCount} className="font-medium text-foreground">
              {preview.alertedCount > 0
                ? t('settings:statusMappingConvertAlerted', { count: preview.alertedCount })
                : t('settings:statusMappingConvertNoAlerts')}
            </p>
            {preview.alertedCount > 0 && (
              <p data-conversion-realign className="text-xs text-muted-foreground">{t('settings:statusMappingConvertRealign')}</p>
            )}
            {preview.warnings.length > 0 && (
              <details>
                <summary className="cursor-pointer text-xs font-semibold text-muted-foreground">{t('settings:statusMappingConvertWarnings', { count: preview.warnings.length })}</summary>
                <ul aria-label={t('settings:statusMappingWarnings')} className="mt-1 space-y-1">
                  {preview.warnings.map((issue, index) => (
                    <li key={`${issue.code}-${issue.columnId ?? issue.status}-${index}`} data-mapping-warning={issue.code} className="flex gap-1.5 text-xs text-amber-800 dark:text-amber-200">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />{mappingIssueText(issue, columns, t)}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
          <button type="button" onClick={onClose} disabled={converting} className="rounded-lg bg-muted px-3 py-1.5 text-sm">{t('common:cancel')}</button>
          <button type="button" onClick={() => void convert()} disabled={!preview || loading || converting} className="flex items-center gap-1.5 rounded-lg bg-primary px-4 py-1.5 text-sm font-semibold text-primary-foreground disabled:opacity-50">
            {converting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{t('settings:statusMappingConvertConfirm')}
          </button>
        </div>
      </div>
    </div>
  )
}
