import { screen } from '../../test/setup'
import { beforeEach, describe, expect, test } from 'bun:test'
import { act, configure, render, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import * as bunTest from 'bun:test'
import i18n from '../../i18n'

configure({ asyncUtilTimeout: 5000 })
const { setDefaultTimeout } = bunTest as unknown as { setDefaultTimeout: (ms: number) => void }
setDefaultTimeout(20000)

// P9 — formulário do projeto: gravação do gerente com membros indisponíveis e gravações
// que falham (gerente, planejamento). Casos provados na sétima rodada de refutação.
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
  if (caminho.includes('/integrations/teams')) return { enabled: true, configured: false, url: null, moduleId: null, parentItemId: null, defaultType: 'TASK', messages: [] }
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

const { default: ProjectSettingsScreen } = await import('./ProjectSettingsScreen')

function renderTela(entrada: string) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={cliente}>
      <MemoryRouter initialEntries={[entrada]}>
        <Routes><Route path="/projects/:projectId/settings" element={<ProjectSettingsScreen />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const nomeDoProjeto = (nome: string) => screen.findByText(nome, { selector: 'p' })
const esperar = () => act(async () => { await new Promise(r => setTimeout(r, 50)) })
// O <select> do gerente é o único com a opção "Sem gerente".
const selectGerente = () => Array.from(document.querySelectorAll('select')).find(s => Array.from(s.options).some(o => o.textContent === 'Sem gerente'))!
// Cartão do gerente: o bloco com o avatar (inicial) acima do seletor.
const cartaoCom = (email: string) => Array.from(document.querySelectorAll('div.mb-3.flex.items-center')).some(div => div.textContent?.includes(email))
const cartaoGerente = () => cartaoCom('ana@empresa.com')
const pontos = () => document.getElementById('planned-points') as HTMLInputElement

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
  mutacoesEnviadas = []
  segurarGet.clear()
  gets.clear()
  falharGet.clear()
  servidor = { ...SERVIDOR_ORIGINAL }
  falharProximoPatch = null
  segurarProximoPatch = null
})


const salvar = () => screen.getByRole('button', { name: 'Salvar' }) as HTMLButtonElement

describe('A — gerente some do cartão ao salvar com a lista de membros ainda carregando', () => {
  test('controle: membros carregados — "Salvar" sem trocar mantém Ana no cartão', async () => {
    const user = userEvent.setup()
    renderTela('/projects/p-1/settings#pessoas')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(selectGerente().options.length).toBe(3))
    await waitFor(() => expect(cartaoGerente()).toBe(true))
    await user.click(salvar())
    await waitFor(() => expect(mutacoesEnviadas).toHaveLength(1))
    await esperar()
    expect({ servidor: servidor.managerUserId, cartaoComAna: cartaoGerente() }).toEqual({ servidor: 'u1', cartaoComAna: true })
  })
  test('membros ainda carregando: "Salvar" (gerente Ana) não pode tirar Ana do cartão — o servidor continua com Ana', async () => {
    const user = userEvent.setup()
    segurarGet.add('/projects/p-1/members')
    renderTela('/projects/p-1/settings#pessoas')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(cartaoGerente()).toBe(true))
    await waitFor(() => expect(salvar().disabled).toBe(false))
    await user.click(salvar())
    await waitFor(() => expect(mutacoesEnviadas).toHaveLength(1))
    await esperar()
    // Membros chegam depois.
    await act(async () => { gets.get('/projects/p-1/members')?.() })
    await esperar()
    expect({ servidor: servidor.managerUserId, cartaoComAna: cartaoGerente() }).toEqual({ servidor: 'u1', cartaoComAna: true })
  })
  test('GET de membros com erro: "Salvar" (gerente Ana) não pode tirar Ana do cartão', async () => {
    const user = userEvent.setup()
    falharGet.add('/projects/p-1/members')
    renderTela('/projects/p-1/settings#pessoas')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(cartaoGerente()).toBe(true))
    await waitFor(() => expect(salvar().disabled).toBe(false))
    await user.click(salvar())
    await waitFor(() => expect(mutacoesEnviadas).toHaveLength(1))
    await esperar()
    expect({ servidor: servidor.managerUserId, cartaoComAna: cartaoGerente() }).toEqual({ servidor: 'u1', cartaoComAna: true })
  })
})

describe('B — gravação do gerente que falha: campo não volta e erro não aparece', () => {
  test('controle: trocar para Bruno e salvar com sucesso — seletor Bruno', async () => {
    const user = userEvent.setup()
    renderTela('/projects/p-1/settings#pessoas')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(selectGerente().options.length).toBe(3))
    await user.selectOptions(selectGerente(), 'u2')
    await user.click(salvar())
    await waitFor(() => expect(servidor.managerUserId).toBe('u2'))
    await esperar()
    expect(selectGerente().value).toBe('u2')
  })
  test('trocar para Bruno e a gravação falhar: seletor volta para Ana e o erro aparece', async () => {
    const user = userEvent.setup()
    renderTela('/projects/p-1/settings#pessoas')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(selectGerente().options.length).toBe(3))
    let rejeitar: () => void = () => {}
    falharProximoPatch = r => { rejeitar = r }
    const capturadas: unknown[] = []
    const capturar = (e: PromiseRejectionEvent | unknown) => { capturadas.push(e) }
    process.on('unhandledRejection', capturar)
    try {
      await user.selectOptions(selectGerente(), 'u2')
      await user.click(salvar())
      await waitFor(() => expect(mutacoesEnviadas).toHaveLength(1))
      await act(async () => { rejeitar() })
      await esperar()
    } finally { process.off('unhandledRejection', capturar) }
    expect({ servidor: servidor.managerUserId, seletor: selectGerente()?.value, erroNaTela: document.body.textContent?.includes('Erro interno') ?? false })
      .toEqual({ servidor: 'u1', seletor: 'u1', erroNaTela: true })
  })
})

describe('C — gravação de planejamento que falha: campo não volta ao valor do servidor', () => {
  test('controle: pontos gravados com sucesso ficam no campo', async () => {
    const user = userEvent.setup()
    renderTela('/projects/p-1/settings#entrega')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(pontos().value).toBe('100'))
    await user.clear(pontos())
    await user.type(pontos(), '42')
    await user.tab()
    await waitFor(() => expect(servidor.plannedPoints).toBe(42))
    await esperar()
    expect(pontos().value).toBe('42')
  })
  test('pontos 100 → 42 e a gravação falha: o campo volta a 100 (servidor) e o erro aparece', async () => {
    const user = userEvent.setup()
    renderTela('/projects/p-1/settings#entrega')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(pontos().value).toBe('100'))
    let rejeitar: () => void = () => {}
    falharProximoPatch = r => { rejeitar = r }
    await user.clear(pontos())
    await user.type(pontos(), '42')
    await user.tab()
    await waitFor(() => expect(mutacoesEnviadas).toHaveLength(1))
    await act(async () => { rejeitar() })
    await esperar()
    expect({ servidor: servidor.plannedPoints, campo: pontos().value, erroNaTela: document.body.textContent?.includes('Erro interno') ?? false })
      .toEqual({ servidor: 100, campo: '100', erroNaTela: true })
  })
})

describe('D — aparência gravada aparece na tela', () => {
  test('escolher o ícone "rocket": grava e o cabeçalho mostra o ícone novo', async () => {
    const user = userEvent.setup()
    renderTela('/projects/p-1/settings#geral')
    await nomeDoProjeto('Projeto Um')
    const gatilho = () => within(screen.getByRole('region', { name: 'Aparência' })).getAllByRole('button')[0] as HTMLButtonElement
    await waitFor(() => expect(gatilho().disabled).toBe(false))
    await user.click(gatilho())
    await user.click(within(screen.getByRole('dialog', { name: 'Aparência' })).getByRole('option', { name: 'rocket' }))
    await waitFor(() => expect(servidor.icon).toBe('rocket'))
    await esperar()
    expect(screen.getByTestId('shell').getAttribute('data-icon')).toBe('rocket')
  })
})
