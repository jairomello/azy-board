import { screen } from '../../test/setup'
import { beforeEach, describe, expect, test } from 'bun:test'
import { act, configure, render, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useNavigate, type NavigateFunction } from 'react-router-dom'
import * as bunTest from 'bun:test'
import i18n from '../../i18n'

configure({ asyncUtilTimeout: 5000 })
const { setDefaultTimeout } = bunTest as unknown as { setDefaultTimeout: (ms: number) => void }
setDefaultTimeout(20000)

// P9 — formulário do projeto e servidor (casos provados na refutação 6). O formulário é
// semeado uma vez por projeto e não acompanha mudanças de outra pessoa (como antes do P9);
// a resposta de uma gravação é somada ao cache, sem substituí-lo.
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

let reconectar: () => void = () => {}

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
  useWebSocket: (_id: unknown, _handlers: unknown, onReconnect?: () => void) => { if (onReconnect) reconectar = onReconnect; return 'live' },
}))
mockModule('../../components/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }))
mockModule('../../components/Toast', () => ({ useToast: () => ({ toast: () => {} }) }))
mockModule('../../components/RichTextEditor', () => ({ RichTextEditor: () => <textarea aria-label="Escopo" /> }))

const { default: ProjectSettingsScreen } = await import('./ProjectSettingsScreen')

// Troca de grupo pela URL (mesmo projeto: o formulário continua montado).
let navegar: NavigateFunction = () => {}
function Navegador() {
  navegar = useNavigate()
  return null
}
const irPara = (hash: string) => act(async () => { navegar(`/projects/p-1/settings${hash}`) })

function renderTela(entrada: string) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={cliente}>
      <MemoryRouter initialEntries={[entrada]}>
        <Routes><Route path="/projects/:projectId/settings" element={<><ProjectSettingsScreen /><Navegador /></>} /></Routes>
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
const irAoProjeto = (id: string, hash: string) => act(async () => { navegar(`/projects/${id}/settings${hash}`) })
const restrito = () => screen.getByRole('switch', { name: 'Restrito' }) as HTMLButtonElement
const restritoLigado = () => restrito().getAttribute('aria-checked') === 'true'
const pontos = () => document.getElementById('planned-points') as HTMLInputElement

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
  mutacoesEnviadas = []
  segurarGet.clear()
  gets.clear()
  falharGet.clear()
  servidor = { ...SERVIDOR_ORIGINAL }
  reconectar = () => {}
  falharProximoPatch = null
  segurarProximoPatch = null
})

describe('R6-1 — gerente some da tela depois de qualquer gravação do projeto', () => {
  test('controle: ao abrir, o gerente (Ana) aparece no cartão e no seletor', async () => {
    renderTela('/projects/p-1/settings#pessoas')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(selectGerente().value).toBe('u1'))
    expect(cartaoGerente()).toBe(true)
  })
  test('ligar "Restrito" não pode apagar o gerente da tela (o servidor continua com Ana)', async () => {
    const user = userEvent.setup()
    renderTela('/projects/p-1/settings#pessoas')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(selectGerente().value).toBe('u1'))
    await irPara('#geral')
    await user.click(restrito())
    await waitFor(() => expect(mutacoesEnviadas).toHaveLength(1))
    await esperar()
    await irPara('#pessoas')
    await esperar()
    expect({ servidor: servidor.managerUserId, seletor: selectGerente().value, cartaoComAna: cartaoGerente() })
      .toEqual({ servidor: 'u1', seletor: 'u1', cartaoComAna: true })
  })
  test('e "Salvar" do gerente em seguida não pode tirar o gerente do servidor', async () => {
    const user = userEvent.setup()
    renderTela('/projects/p-1/settings#pessoas')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(selectGerente().value).toBe('u1'))
    await irPara('#geral')
    await user.click(restrito())
    await waitFor(() => expect(mutacoesEnviadas).toHaveLength(1))
    await esperar()
    await irPara('#pessoas')
    await esperar()
    await user.click(screen.getByRole('button', { name: 'Salvar' }))
    await esperar()
    expect({ gerenteNoServidor: servidor.managerUserId }).toEqual({ gerenteNoServidor: 'u1' })
  })
  test('gravar, ir ao projeto 2 e voltar: o gerente continua na tela (a resposta não apaga o gerente do cache)', async () => {
    const user = userEvent.setup()
    renderTela('/projects/p-1/settings#geral')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(restrito().disabled).toBe(false))
    await user.click(restrito())
    await waitFor(() => expect(servidor.isRestricted).toBe(true))
    await esperar()
    await irAoProjeto('p-2', '#pessoas')
    await nomeDoProjeto('Projeto Dois')
    await irAoProjeto('p-1', '#pessoas')
    await nomeDoProjeto('Projeto Um')
    await esperar()
    expect({ seletor: selectGerente().value, cartaoComAna: cartaoGerente() }).toEqual({ seletor: 'u1', cartaoComAna: true })
  })
  test('trocar o gerente para Bruno: o cartão mostra Bruno', async () => {
    const user = userEvent.setup()
    renderTela('/projects/p-1/settings#pessoas')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(selectGerente().value).toBe('u1'))
    await user.selectOptions(selectGerente(), 'u2')
    await user.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(servidor.managerUserId).toBe('u2'))
    await esperar()
    expect({ cartaoComBruno: cartaoCom('bruno@empresa.com'), cartaoComAna: cartaoGerente() }).toEqual({ cartaoComBruno: true, cartaoComAna: false })
  })
  test('troca de gerente que termina depois de 1 → 2 → 1: a tela nova mostra Bruno', async () => {
    const user = userEvent.setup()
    renderTela('/projects/p-1/settings#pessoas')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(selectGerente().value).toBe('u1'))
    let liberar: () => void = () => {}
    segurarProximoPatch = l => { liberar = l }
    await user.selectOptions(selectGerente(), 'u2')
    await user.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(mutacoesEnviadas).toHaveLength(1))
    await irAoProjeto('p-2', '#pessoas')
    await nomeDoProjeto('Projeto Dois')
    await irAoProjeto('p-1', '#pessoas')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(selectGerente().value).toBe('u1'))
    await act(async () => { liberar() })
    await esperar()
    expect({ servidor: servidor.managerUserId, seletor: selectGerente().value, cartaoComBruno: cartaoCom('bruno@empresa.com') })
      .toEqual({ servidor: 'u2', seletor: 'u2', cartaoComBruno: true })
  })
})

describe('R6-2 — consulta do projeto com erro: o campo aceita digitação que nunca grava, sem aviso', () => {
  test('controle: projeto carregado — digitar pontos e sair do campo grava', async () => {
    const user = userEvent.setup()
    renderTela('/projects/p-1/settings#entrega')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(pontos().value).toBe('100'))
    await user.clear(pontos())
    await user.type(pontos(), '42')
    await user.tab()
    await waitFor(() => expect(servidor.plannedPoints).toBe(42))
  })
  test('GET do projeto com erro: o que o campo aceita é gravado ou a tela avisa', async () => {
    const user = userEvent.setup()
    falharGet.add('/projects/p-1')
    renderTela('/projects/p-1/settings#entrega')
    await waitFor(() => expect(pontos()).not.toBeNull())
    await esperar()
    await user.type(pontos(), '42')
    await user.tab()
    await esperar()
    const aceitou = pontos().value === '42'
    const gravou = mutacoesEnviadas.length > 0
    const avisou = document.body.textContent?.includes('Não foi possível') ?? false
    expect({ campoMostra: pontos().value, servidor: servidor.plannedPoints, aceitouSemGravarNemAvisar: aceitou && !gravou && !avisou })
      .toEqual({ campoMostra: pontos().value, servidor: servidor.plannedPoints, aceitouSemGravarNemAvisar: false })
  })
  test('projeto carregando: o que o admin digita não some em silêncio quando o projeto chega', async () => {
    const user = userEvent.setup()
    segurarGet.add('/projects/p-1')
    renderTela('/projects/p-1/settings#entrega')
    await waitFor(() => expect(pontos()).not.toBeNull())
    await esperar()
    await user.type(pontos(), '42')
    await user.tab()
    await esperar()
    const aceitou = pontos().value === '42'
    await act(async () => { gets.get('/projects/p-1')!() })
    await nomeDoProjeto('Projeto Um')
    await esperar()
    const gravou = mutacoesEnviadas.length > 0
    const mostraDigitado = pontos().value === '42'
    expect({ aceitouDigitacaoEDescartou: aceitou && !gravou && !mostraDigitado }).toEqual({ aceitouDigitacaoEDescartou: false })
  })
  test('projeto carregando: formato e visibilidade desabilitados, sem o aviso de "somente administradores"; habilitam quando o projeto chega', async () => {
    segurarGet.add('/projects/p-1')
    renderTela('/projects/p-1/settings#geral')
    await waitFor(() => expect(gets.has('/projects/p-1')).toBe(true))
    await esperar()
    const formato = () => document.querySelector<HTMLInputElement>('input[name="board-mode"][value="HIERARCHICAL"]')!
    const durante = { restrito: restrito().disabled, formato: formato().disabled, aviso: document.body.textContent?.includes('Somente administradores') ?? false }
    await act(async () => { gets.get('/projects/p-1')!() })
    await nomeDoProjeto('Projeto Um')
    await esperar()
    expect({ durante, depois: { restrito: restrito().disabled, formato: formato().disabled } })
      .toEqual({ durante: { restrito: true, formato: true, aviso: false }, depois: { restrito: false, formato: false } })
  })
  test('GET do projeto com erro: seletor e "Salvar" do gerente desabilitados', async () => {
    falharGet.add('/projects/p-1')
    renderTela('/projects/p-1/settings#pessoas')
    await waitFor(() => expect(selectGerente()).toBeTruthy())
    await esperar()
    expect({ seletor: selectGerente().disabled, salvar: (screen.getByRole('button', { name: 'Salvar' }) as HTMLButtonElement).disabled })
      .toEqual({ seletor: true, salvar: true })
  })
})

describe('R6-3 — resposta velha de uma consulta em voo desfaz na tela uma gravação concluída', () => {
  test('controle: sem consulta em voo, ligar "Restrito" fica ligado', async () => {
    const user = userEvent.setup()
    renderTela('/projects/p-1/settings#geral')
    await nomeDoProjeto('Projeto Um')
    await user.click(restrito())
    await waitFor(() => expect(servidor.isRestricted).toBe(true))
    await esperar()
    expect(restritoLigado()).toBe(true)
  })
  test('consulta lida antes da gravação e entregue depois: o switch acompanha a velha e desliga', async () => {
    const user = userEvent.setup()
    renderTela('/projects/p-1/settings#geral')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(restrito().disabled).toBe(false))
    // Reconexão do WebSocket (ou evento de outra seção do projeto): a consulta do projeto
    // é refeita e lida antes da gravação; a resposta demora.
    segurarGet.add('/projects/p-1')
    await act(async () => { reconectar() })
    await waitFor(() => expect(gets.has('/projects/p-1')).toBe(true))
    await user.click(restrito())
    await waitFor(() => expect(servidor.isRestricted).toBe(true))
    await esperar()
    const antes = restritoLigado()
    await act(async () => { gets.get('/projects/p-1')!() })
    await esperar()
    expect({ servidor: servidor.isRestricted, switchAntes: antes, switchDepois: restritoLigado() })
      .toEqual({ servidor: true, switchAntes: true, switchDepois: true })
  })
  test('depois da consulta velha, uma gravação que falha volta ao valor que o servidor tem', async () => {
    const user = userEvent.setup()
    renderTela('/projects/p-1/settings#geral')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(restrito().disabled).toBe(false))
    segurarGet.add('/projects/p-1')
    await act(async () => { reconectar() })
    await waitFor(() => expect(gets.has('/projects/p-1')).toBe(true))
    await user.click(restrito())
    await waitFor(() => expect(servidor.isRestricted).toBe(true))
    await esperar()
    // A consulta lida antes da gravação chega agora (Restrito desligado).
    await act(async () => { gets.get('/projects/p-1')!() })
    await esperar()
    // Desligar falha: a tela volta para o valor do servidor (ligado), não para o retrato velho.
    let rejeitar: () => void = () => {}
    falharProximoPatch = r => { rejeitar = r }
    await user.click(restrito())
    await act(async () => { rejeitar() })
    await esperar()
    expect({ servidor: servidor.isRestricted, switch: restritoLigado() }).toEqual({ servidor: true, switch: true })
  })
})

describe('R6-5 — gravação que falha depois de o servidor mudar desfaz a tela para um valor que o servidor não tem', () => {
  test('"Restrito": minha gravação falha, outra pessoa já tinha ligado — a tela fica desligada para sempre', async () => {
    const user = userEvent.setup()
    renderTela('/projects/p-1/settings#geral')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(restrito().disabled).toBe(false))
    let rejeitar: () => void = () => {}
    falharProximoPatch = r => { rejeitar = r }
    await user.click(restrito())
    // Enquanto a minha gravação está em voo, outra pessoa liga "Restrito"; a tela recebe.
    servidor = { ...servidor, isRestricted: true }
    await act(async () => { reconectar() })
    await esperar()
    await act(async () => { rejeitar() })
    await esperar()
    // Nova consulta (evento seguinte do servidor, mesmo valor).
    await act(async () => { reconectar() })
    await esperar()
    expect({ servidor: servidor.isRestricted, switch: restritoLigado() }).toEqual({ servidor: true, switch: true })
  })
})
