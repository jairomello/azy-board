import { Component, Suspense, lazy, useMemo, useState, type ComponentProps, type ErrorInfo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SettingsSection } from './SettingsSection'

// Integrações (Teams e MCP) carregam sob demanda. Se o código não carregar (rede, versão
// nova publicada), só o card da seção mostra o erro: a tela e os rascunhos dos outros
// grupos continuam. "Tentar novamente" cria um novo carregamento (o anterior falhou e
// fica guardado pelo `lazy`).
const load = () => import('./IntegrationSettingsSections').then(module => ({ default: module.IntegrationSettingsSections }))

type Props = ComponentProps<Awaited<ReturnType<typeof load>>['default']>

class LoadBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Falha ao carregar as integrações do projeto', error, info.componentStack)
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

export function LazyIntegrationSettingsSections(props: Props) {
  const { t } = useTranslation('settings')
  const [attempt, setAttempt] = useState(0)
  // Cada tentativa (attempt) cria um novo carregamento.
  const Sections = useMemo(() => lazy(load), [attempt])
  const fallback = (
    <SettingsSection id="integrations" title={t('integrations')} isOpen onToggle={() => {}}>
      <div role="alert" className="flex flex-col items-start gap-2 text-sm text-muted-foreground">
        <span>{t('integrationsLoadError')}</span>
        <button type="button" className="font-semibold text-primary underline" onClick={() => setAttempt(value => value + 1)}>{t('integrationsLoadRetry')}</button>
      </div>
    </SettingsSection>
  )
  return (
    <LoadBoundary key={attempt} fallback={fallback}>
      <Suspense fallback={null}><Sections {...props} /></Suspense>
    </LoadBoundary>
  )
}
