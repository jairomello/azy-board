import { AlertTriangle, Info } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { diagnoseMapping, orderMappableColumns } from '@azy-board/domain'
import type { Column } from '../model/types'
import { mappingIssueText } from './statusMappingText'

/**
 * Modo clássico (projetos existentes): a seção "Colunas" continua igual e só ganha este
 * aviso, com o diagnóstico do mapeamento em modo leitura. Nada é alterado no projeto.
 */
export function LegacyMappingNotice({ columns }: { columns: Column[] }) {
  const { t } = useTranslation(['settings', 'common'])
  const ordered = orderMappableColumns(columns)
  const warnings = diagnoseMapping(ordered)
  return (
    <div role="note" data-legacy-mapping-notice className="mb-3 rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm text-foreground">
      <p className="flex gap-2"><Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden /><span>{t('settings:statusMappingLegacy')}</span></p>
      {warnings.length > 0 && (
        <details className="mt-1.5 pl-6">
          <summary className="cursor-pointer text-xs font-semibold text-muted-foreground">{t('settings:statusMappingLegacyDiagnosis', { count: warnings.length })}</summary>
          <ul aria-label={t('settings:statusMappingWarnings')} className="mt-1 space-y-1">
            {warnings.map((issue, index) => (
              <li key={`${issue.code}-${issue.columnId ?? issue.status}-${index}`} data-mapping-warning={issue.code} className="flex gap-1.5 text-xs text-amber-800 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />{mappingIssueText(issue, ordered, t)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
