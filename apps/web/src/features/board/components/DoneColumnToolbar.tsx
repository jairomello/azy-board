// Change concluidas-recentes — controles da coluna de concluídas: ordem (mais recentes
// no topo ou manual) e período. Fica fora da alça de arraste do cabeçalho para que o
// clique nos seletores não inicie o arraste da coluna.
import { useTranslation } from 'react-i18next'
import { ArrowDownWideNarrow, CalendarRange } from 'lucide-react'
import { DONE_COLUMN_PERIODS, type DoneColumnOrder, type DoneColumnPeriod, type DoneColumnView } from '../model/doneColumnView'

export function DoneColumnToolbar({ view, onChange }: { view: DoneColumnView; onChange: (view: DoneColumnView) => void }) {
  const { t } = useTranslation('board')
  const periodLabels: Record<DoneColumnPeriod, string> = {
    all: t('donePeriodAll'),
    '7d': t('donePeriod7d'),
    '14d': t('donePeriod14d'),
    '30d': t('donePeriod30d'),
  }
  // `bg-surface` (e não `bg-transparent`): o popup nativo do <select> usa o fundo do
  // próprio controle. Transparente fazia o navegador cair no branco padrão, e no tema
  // escuro o texto claro ficava ilegível sobre branco. A cor é a mesma do cabeçalho,
  // então o controle fechado continua sem fundo visível.
  const selectClass = 'min-w-0 bg-surface text-[11px] text-muted-foreground hover:text-foreground outline-none focus-visible:ring-1 focus-visible:ring-primary rounded cursor-pointer'
  return (
    <div className="board-done-toolbar flex items-center gap-3 px-3 py-1.5 border-b border-border/70 bg-surface" data-done-order={view.order} data-done-period={view.period}>
      <label className="flex min-w-0 items-center gap-1">
        <ArrowDownWideNarrow className="w-3 h-3 flex-shrink-0 text-muted-foreground" aria-hidden />
        <select aria-label={t('doneViewOrder')} value={view.order} onChange={event => onChange({ ...view, order: event.target.value as DoneColumnOrder })} className={selectClass}>
          <option value="recent">{t('doneOrderRecent')}</option>
          <option value="manual">{t('doneOrderManual')}</option>
        </select>
      </label>
      <label className="flex min-w-0 items-center gap-1">
        <CalendarRange className="w-3 h-3 flex-shrink-0 text-muted-foreground" aria-hidden />
        <select aria-label={t('doneViewPeriod')} value={view.period} onChange={event => onChange({ ...view, period: event.target.value as DoneColumnPeriod })} className={selectClass}>
          {DONE_COLUMN_PERIODS.map(period => <option key={period} value={period}>{periodLabels[period]}</option>)}
        </select>
      </label>
    </div>
  )
}
