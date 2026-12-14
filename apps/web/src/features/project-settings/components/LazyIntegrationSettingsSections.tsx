import { Component, Suspense, lazy, type ComponentProps, type ErrorInfo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SettingsSection } from './SettingsSection'
import { isStaleBuildError } from '../../../lib/staleBuild'

// Integrações (Teams e MCP) carregam sob demanda. Falha ao carregar o código segue a
// recuperação de versão nova do app (`vite:preloadError` → uma recarga, como nas outras
// partes sob demanda); se a recarga já foi tentada, só o card da seção mostra o erro, com
// "Recarregar a página" (o navegador guarda a falha do import), e a tela e os rascunhos dos
// outros grupos continuam. Qualquer outro erro sobe para o AppErrorBoundary, que relata.
// No build, a recuperação de versão nova cancela o `vite:preloadError` e o import resolve
// sem o módulo (mesmo quando a trava impede a recarga): isso também é falha de carregamento.
const IntegrationSettingsSections = lazy(() => import('./IntegrationSettingsSections').then(module => {
  if (!module?.IntegrationSettingsSections) throw new Error('Failed to fetch dynamically imported module: IntegrationSettingsSections')
  return { default: module.IntegrationSettingsSections }
}))

class LoadBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { error: unknown }> {
  state = { error: null as unknown }

  static getDerivedStateFromError(error: unknown): { error: unknown } {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (isStaleBuildError(error)) console.error('Falha ao carregar as integrações do projeto', error, info.componentStack)
  }

  render() {
    if (this.state.error === null) return this.props.children
    // Não é carregamento: sobe para o AppErrorBoundary (relato e referência para suporte).
    if (!isStaleBuildError(this.state.error)) throw this.state.error
    return this.props.fallback
  }
}

export function LazyIntegrationSettingsSections(props: ComponentProps<typeof IntegrationSettingsSections>) {
  const { t } = useTranslation('settings')
  const fallback = (
    <SettingsSection id="integrations" title={t('integrations')} isOpen onToggle={() => {}}>
      <div role="alert" className="flex flex-col items-start gap-2 text-sm text-muted-foreground">
        <span>{t('integrationsLoadError')}</span>
        <button type="button" className="font-semibold text-primary underline" onClick={() => globalThis.location.reload()}>{t('integrationsLoadRetry')}</button>
      </div>
    </SettingsSection>
  )
  return (
    <LoadBoundary fallback={fallback}>
      <Suspense fallback={null}><IntegrationSettingsSections {...props} /></Suspense>
    </LoadBoundary>
  )
}
