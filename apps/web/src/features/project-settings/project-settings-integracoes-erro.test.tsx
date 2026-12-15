import { screen } from '../../test/setup'
import { beforeEach, describe, expect, test } from 'bun:test'
import { act, configure, render, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import * as bunTest from 'bun:test'
import i18n from '../../i18n'
import { SettingsTestNav } from './test/settings-test-nav'

configure({ asyncUtilTimeout: 5000 })
const { setDefaultTimeout } = bunTest as unknown as { setDefaultTimeout: (ms: number) => void }
setDefaultTimeout(20000)

// P9 — Integrações sob demanda: um erro que NÃO é de carregamento do código (dado
// inesperado da API ao desenhar) sobe para o AppErrorBoundary, que relata e mostra a
// referência para suporte, como na main. Caso provado na nona rodada de refutação.
// Hook de dados REAL (useProjectSettingsData com react-query); API simulada com o formato
// DO SERVIDOR DE VERDADE (apps/api/src/routes/projects.ts):
// - GET /projects/:id devolve { ...projeto, modules, manager } (manager resolvido);
// - PATCH /projects/:id devolve { ...updatedProject, role } — o ProjectRecord, SEM `manager`
//   (só managerUserId).
// - um GET devolve o estado do servidor no momento em que foi lido (não no que chega).

class ErroDaApi extends Error {
  status: number
  constructor(mensagem: string, status = 500) { super(mensagem); this.status = status }
}

type Mutacao = { metodo: string; caminho: string; corpo?: unknown }
let mutacoesEnviadas: Mutacao[] = []

const ANA = { id: 'u1', name: 'Ana', email: 'ana@empresa.com', avatarUrl: null }
const BRUNO = { id: 'u2', name: 'Bruno', email: 'bruno@empresa.com', avatarUrl: null }
const USUARIOS: Record<string, typeof ANA> = { u1: ANA, u2: BRUNO }

// Servidor (ProjectRecord: só managerUserId).
let servidor: Record<string, unknown> = {}
const SERVIDOR_ORIGINAL = {
  id: 'p-1', name: 'Projeto Um', boardMode: 'SIMPLE', isRestricted: false, isHidden: false,
  advancedChecklists: false, hideModules: false, hideEpics: false, statusMappingMode: 'LEGACY',
  plannedPoints: 100, plannedHours: null, startDate: null, plannedEndDate: null, scope: null,
  icon: null, color: null, managerUserId: 'u1',
}
function getProjeto() {
  const managerId = servidor.managerUserId as string | null
  return { ...servidor, modules: [], manager: managerId ? USUARIOS[managerId] ?? null : null }
}

// PATCH segurado que termina em erro (ex.: 500/timeout), decidido pelo teste.
let falharProximoPatch: ((rejeitar: () => void) => void) | null = null
// PATCH segurado que termina bem quando o teste liberar (resposta lenta).
let segurarProximoPatch: ((liberar: () => void) => void) | null = null
function registrar(metodo: string, caminho: string, corpo?: unknown) {
  mutacoesEnviadas.push(corpo === undefined ? { metodo, caminho } : { metodo, caminho, corpo })
  if (metodo === 'PATCH' && falharProximoPatch) {
    const avisar = falharProximoPatch
    falharProximoPatch = null
    return new Promise((_, reject) => { avisar(() => reject(new ErroDaApi('Erro interno', 500))) })
  }
  if (metodo === 'PATCH' && segurarProximoPatch) {
    const avisar = segurarProximoPatch
    segurarProximoPatch = null
    return new Promise(resolve => { avisar(() => { servidor = { ...servidor, ...(corpo as object) }; resolve({ ...servidor, role: 'ADMIN' }) }) })
  }
  if (metodo === 'PATCH' && caminho === '/projects/p-1') {
    servidor = { ...servidor, ...(corpo as object) }
    return Promise.resolve({ ...servidor, role: 'ADMIN' })
  }
  return Promise.resolve(metodo === 'PUT' ? { relocatedCount: 0 } : {})
}

// GET do projeto segurado: lido agora (estado do servidor agora), entregue depois.
const segurarGet = new Set<string>()
const gets = new Map<string, () => void>()
const falharGet = new Set<string>()

function responderGet(caminho: string): unknown {
  if (caminho === '/projects/p-1') return getProjeto()
  if (caminho === '/projects/p-2') return { id: 'p-2', name: 'Projeto Dois', boardMode: 'SIMPLE', statusMappingMode: 'LEGACY', modules: [], manager: null }
  if (caminho.endsWith('/columns')) return [{ id: 'c1', name: 'A Fazer', baseStatus: 'NOT_STARTED', position: 0, progressWeight: 0, progressWeightOverride: null }]
  if (caminho.endsWith('/members')) return [
    { userId: 'u1', name: 'Ana', email: 'ana@empresa.com', role: 'ADMIN', squadId: null, squadName: null },
    { userId: 'u2', name: 'Bruno', email: 'bruno@empresa.com', role: 'MEMBER', squadId: null, squadName: null },
  ]
  if (caminho.includes('/integrations/teams')) return { enabled: true, configured: true, url: 'https://x/hook', moduleId: null, parentItemId: null, defaultType: 'TASK', messages: [{ teamsMessageId: 'm1', status: null, itemId: null, error: null, createdAt: '2026-12-01T10:00:00Z' }] }
  if (caminho.includes('/items')) return { data: [] }
  return []
}


const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module
mockModule('../../lib/api', () => ({
  ApiError: ErroDaApi,
  isAbortError: () => false,
  api: {
    get: (caminho: string) => {
      if (falharGet.has(caminho)) return Promise.reject(new ErroDaApi('Erro interno', 500))
      const resposta = responderGet(caminho)
      if (segurarGet.has(caminho)) {
        segurarGet.delete(caminho)
        return new Promise(resolve => { gets.set(caminho, () => resolve(resposta)) })
      }
      return Promise.resolve(resposta)
    },
    post: (caminho: string, corpo: unknown) => registrar('POST', caminho, corpo),
    put: (caminho: string, corpo: unknown) => registrar('PUT', caminho, corpo),
    patch: (caminho: string, corpo: unknown) => registrar('PATCH', caminho, corpo),
    delete: (caminho: string, corpo?: unknown) => registrar('DELETE', caminho, corpo),
  },
}))
mockModule('../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', name: 'Ana', email: 'ana@empresa.com', globalGroup: 'ADMIN' } }),
}))
// Reconexão do WebSocket: a tela chama invalidateAll (refaz todas as consultas).
mockModule('../../hooks/useWebSocket', () => ({
  useWebSocket: () => 'live',
}))
mockModule('../../components/AppShell', () => ({
  AppShell: ({ children, projectIcon }: { children: React.ReactNode; projectIcon?: string | null }) => <div><span data-testid="shell" data-icon={projectIcon ?? ''} />{children}</div>,
}))
mockModule('../../components/Toast', () => ({ useToast: () => ({ toast: () => {} }) }))
mockModule('../../components/RichTextEditor', () => ({ RichTextEditor: () => <textarea aria-label="Escopo" /> }))


const { AppErrorBoundary } = await import('../../components/AppErrorBoundary')
const { IntegrationSettingsSections } = await import('./components/IntegrationSettingsSections')
const { default: ProjectSettingsScreen } = await import('./ProjectSettingsScreen')

// reportRenderError (lib/renderError) é o ponto único de observabilidade (Sentry + referência):
// ele loga console.error('[ErrorBoundary]', {...}). Conta quantas vezes foi chamado.
let relatados: unknown[] = []
console.error = (...args: unknown[]) => { if (args[0] === '[ErrorBoundary]') relatados.push(args[1]) }

function renderTela(entrada: string) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={cliente}>
      <AppErrorBoundary isProduction recoverStaleBuild={() => false} reloadPage={() => {}}>
      <MemoryRouter initialEntries={[entrada]}>
      <SettingsTestNav />
        <Routes><Route path="/projects/:projectId/settings" element={<ProjectSettingsScreen />} /></Routes>
      </MemoryRouter>
      </AppErrorBoundary>
    </QueryClientProvider>,
  )
}

const nomeDoProjeto = (nome: string) => screen.findByText(nome, { selector: 'p' })
const esperar = () => act(async () => { await new Promise(r => setTimeout(r, 50)) })

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
  mutacoesEnviadas = []
  servidor = { ...SERVIDOR_ORIGINAL }
})
const navegacao = () => screen.getByRole('navigation', { name: 'Seções de configuração' })
const linkDoGrupo = (nome: string) => within(navegacao()).getByRole('link', { name: nome })


beforeEach(() => { relatados = [] })

// Dado inesperado da API do Teams (status null numa mensagem): o bloco de Integrações
// lança ao renderizar (statusLabel lê status[0]). Não é falha de carregamento do código.
describe('R9-C — erro de renderização em Integrações (não é carregamento)', () => {
  test('controle (composição da main 589bdd6: import estático, sem proteção local): o erro chega ao AppErrorBoundary e é relatado', async () => {
    const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={cliente}><AppErrorBoundary isProduction recoverStaleBuild={() => false} reloadPage={() => {}}>
      <IntegrationSettingsSections projectId="p-1" modules={[]} isAdmin openSections={new Set(['integrations'])} onToggleSection={() => {}} />
    </AppErrorBoundary></QueryClientProvider>)
    await esperar(); await esperar()
    expect(relatados.length).toBeGreaterThan(0)
    expect(screen.getByRole('alert').textContent).toContain('Ref')
  })
  test('na tela: o erro é relatado (reportRenderError, com referência) como na main, e não aparece como "não foi possível carregar"', async () => {
    const user = userEvent.setup()
    renderTela('/projects/p-1/settings#geral')
    await nomeDoProjeto('Projeto Um')
    await user.click(linkDoGrupo('Integrações'))
    await waitFor(() => expect(relatados.length).toBeGreaterThan(0))
    const alertas: string[] = screen.queryAllByRole('alert').map((a: HTMLElement) => a.textContent ?? '')
    expect({ referencia: alertas.some((a: string) => a.includes('Ref')), naoCarregou: alertas.some((a: string) => a.includes('Não foi possível carregar as integrações')) })
      .toEqual({ referencia: true, naoCarregou: false })
  })
})
