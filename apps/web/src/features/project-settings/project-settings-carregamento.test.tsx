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

// P9 — carregamento do projeto e remontagem por projeto: a consulta do projeto falhando
// ou demorando não tira do admin a edição das outras seções nem o rotula como não-admin,
// e uma gravação que termina depois de 1 → 2 → 1 aparece na tela nova do projeto. Nasceu
// da quinta rodada de refutação do P9. Usa o hook de dados
// DE VERDADE (useProjectSettingsData, com react-query); só a API, a autenticação e a casca
// são simuladas (mesmo cabeçalho de project-settings-troca-projeto.test.tsx).

class ErroDaApi extends Error {
  status: number
  constructor(mensagem: string, status = 500) { super(mensagem); this.status = status }
}

type Mutacao = { metodo: string; caminho: string; corpo?: unknown }
let mutacoesEnviadas: Mutacao[] = []
const segurar = new Set<string>()
const seguras = new Map<string, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>()
function registrar(metodo: string, caminho: string, corpo?: unknown) {
  mutacoesEnviadas.push(corpo === undefined ? { metodo, caminho } : { metodo, caminho, corpo })
  const chave = `${metodo} ${caminho}`
  if (segurar.has(chave)) {
    segurar.delete(chave)
    return new Promise((resolve, reject) => { seguras.set(chave, { resolve, reject }) })
  }
  // PATCH do projeto devolve o projeto atualizado, como o servidor.
  const projeto = metodo === 'PATCH' ? caminho.match(/^\/projects\/(p-\d)$/) : null
  if (projeto) return Promise.resolve({ ...PROJETOS[projeto[1]!], ...(corpo as object) })
  return Promise.resolve(metodo === 'PUT' ? { relocatedCount: 0 } : {})
}

// GETs segurados: o projeto 2 ainda carregando (rede lenta).
const segurarGet = new Set<string>()
const gets = new Map<string, () => void>()
// GETs que falham (ApiError 500): o react-query do app não repete ApiError.
const falharGet = new Set<string>()

// Servidor: dois projetos, ambos em board SIMPLES; p-2 é restrito, p-1 não.
const PROJETOS: Record<string, Record<string, unknown>> = {
  'p-1': { id: 'p-1', name: 'Projeto Um', boardMode: 'SIMPLE', isRestricted: false, plannedPoints: 100, isHidden: false, statusMappingMode: 'LEGACY', manager: null },
  'p-2': { id: 'p-2', name: 'Projeto Dois', boardMode: 'SIMPLE', isRestricted: true, plannedPoints: 7, isHidden: false, statusMappingMode: 'LEGACY', manager: null },
}
const PROJETO_1_ORIGINAL = { ...PROJETOS['p-1'] }
function responderGet(caminho: string): unknown {
  const projeto = caminho.match(/^\/projects\/(p-\d)$/)
  if (projeto) return PROJETOS[projeto[1]!]
  if (caminho.endsWith('/columns')) return [{ id: 'c1', name: 'A Fazer', baseStatus: 'NOT_STARTED', position: 0, progressWeight: 0, progressWeightOverride: null }]
  if (caminho.endsWith('/members')) return [{ userId: 'u1', name: 'Ana', email: 'ana@empresa.com', role: 'ADMIN', squadId: null, squadName: null }]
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
      if (segurarGet.has(caminho)) {
        segurarGet.delete(caminho)
        return new Promise(resolve => { gets.set(caminho, () => resolve(responderGet(caminho))) })
      }
      return Promise.resolve(responderGet(caminho))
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
mockModule('../../hooks/useWebSocket', () => ({ useWebSocket: () => 'live' }))
mockModule('../../components/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }))
mockModule('../../components/Toast', () => ({ useToast: () => ({ toast: () => {} }) }))
mockModule('../../components/RichTextEditor', () => ({ RichTextEditor: () => <textarea aria-label="Escopo" /> }))

const { default: ProjectSettingsScreen } = await import('./ProjectSettingsScreen')

// Voltar/avançar do navegador: troca de rota sem mexer no foco.
let navegarSemFoco: NavigateFunction = () => {}
function Navegador() {
  navegarSemFoco = useNavigate()
  return null
}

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
const radio = (valor: 'SIMPLE' | 'HIERARCHICAL') => document.querySelector<HTMLInputElement>(`input[name="board-mode"][value="${valor}"]`)!

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
  mutacoesEnviadas = []
  segurar.clear()
  seguras.clear()
  segurarGet.clear()
  gets.clear()
  falharGet.clear()
  PROJETOS['p-1'] = { ...PROJETO_1_ORIGINAL }
})


const esperar = () => act(async () => { await new Promise(r => setTimeout(r, 50)) })
const AVISO_SO_ADMIN = 'Somente administradores podem alterar esta configuração.'

describe('R5-1 — falha ao carregar o projeto não tira do admin a edição de colunas e membros', () => {
  // Colunas e membros vêm das próprias consultas, que responderam; só GET /projects/p-1 falhou
  // (500). O app não repete ApiError nem refaz a consulta ao focar a janela: o admin fica
  // sem editar até um evento do servidor invalidar a seção `project`.
  test('controle: projeto carregado — o admin cria coluna', async () => {
    renderTela('/projects/p-1/settings#fluxo')
    await screen.findByText('A Fazer')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(screen.queryByPlaceholderText('Nome da coluna')).not.toBeNull())
  })
  test('GET do projeto com erro: o admin continua podendo criar coluna', async () => {
    falharGet.add('/projects/p-1')
    renderTela('/projects/p-1/settings#fluxo')
    await screen.findByText('A Fazer')
    await esperar()
    expect({ criarColuna: screen.queryByPlaceholderText('Nome da coluna') !== null }).toEqual({ criarColuna: true })
  })
  test('controle: projeto carregado — o admin adiciona membro', async () => {
    renderTela('/projects/p-1/settings#pessoas')
    await screen.findByText('Ana')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(screen.queryByRole('button', { name: /Adicionar membro/ })).not.toBeNull())
  })
  test('GET do projeto com erro: o admin continua podendo adicionar membro', async () => {
    falharGet.add('/projects/p-1')
    renderTela('/projects/p-1/settings#pessoas')
    await screen.findByText('Ana')
    await esperar()
    expect({ adicionarMembro: screen.queryByRole('button', { name: /Adicionar membro/ }) !== null }).toEqual({ adicionarMembro: true })
  })
})

describe('R5-2 — admin não lê "Somente administradores" enquanto o projeto carrega', () => {
  test('controle: projeto carregado — sem o aviso de "somente administradores"', async () => {
    renderTela('/projects/p-1/settings#geral')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(radio('SIMPLE').disabled).toBe(false))
    expect(screen.queryAllByText(AVISO_SO_ADMIN)).toHaveLength(0)
  })
  test('projeto carregando: o admin não é informado de que só administradores alteram', async () => {
    segurarGet.add('/projects/p-1')
    renderTela('/projects/p-1/settings#geral')
    await screen.findByRole('switch', { name: 'Restrito' })
    await esperar()
    const avisos = screen.queryAllByText(AVISO_SO_ADMIN).length
    await act(async () => { gets.get('/projects/p-1')!() })
    expect({ avisosDeSomenteAdminParaOAdmin: avisos }).toEqual({ avisosDeSomenteAdminParaOAdmin: 0 })
  })
})

describe('R5-3 — formato gravado no projeto 1 aparece ao voltar a ele antes da resposta (1 → 2 → 1)', () => {
  test('controle: a gravação termina antes de sair e voltar — o projeto 1 mostra Hierárquico', async () => {
    const user = userEvent.setup()
    renderTela('/projects/p-1/settings#geral')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(radio('SIMPLE').checked).toBe(true))
    segurar.add('PATCH /projects/p-1')
    await user.click(radio('HIERARCHICAL'))
    PROJETOS['p-1'] = { ...PROJETOS['p-1'], boardMode: 'HIERARCHICAL' }
    await act(async () => { seguras.get('PATCH /projects/p-1')!.resolve({ ...PROJETOS['p-1'] }) })
    await act(async () => { navegarSemFoco('/projects/p-2/settings#geral') })
    await nomeDoProjeto('Projeto Dois')
    await act(async () => { navegarSemFoco('/projects/p-1/settings#geral') })
    await nomeDoProjeto('Projeto Um')
    await esperar()
    expect({ hierarquicoMarcado: radio('HIERARCHICAL').checked }).toEqual({ hierarquicoMarcado: true })
  })
  test('a gravação termina depois de voltar ao projeto 1 — a tela mostra o que o servidor gravou', async () => {
    const user = userEvent.setup()
    renderTela('/projects/p-1/settings#geral')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(radio('SIMPLE').checked).toBe(true))
    // Simples → Hierárquico grava na hora; a resposta demora.
    segurar.add('PATCH /projects/p-1')
    await user.click(radio('HIERARCHICAL'))
    // Voltar e avançar no navegador antes da resposta: projeto 2 e de novo o projeto 1.
    await act(async () => { navegarSemFoco('/projects/p-2/settings#geral') })
    await nomeDoProjeto('Projeto Dois')
    await act(async () => { navegarSemFoco('/projects/p-1/settings#geral') })
    await nomeDoProjeto('Projeto Um')
    await esperar()
    // O servidor grava e responde com o projeto 1 já na tela.
    PROJETOS['p-1'] = { ...PROJETOS['p-1'], boardMode: 'HIERARCHICAL' }
    await act(async () => { seguras.get('PATCH /projects/p-1')!.resolve({ ...PROJETOS['p-1'] }) })
    await esperar()
    expect({ servidor: PROJETOS['p-1']!.boardMode, hierarquicoMarcado: radio('HIERARCHICAL').checked, simplesMarcado: radio('SIMPLE').checked })
      .toEqual({ servidor: 'HIERARCHICAL', hierarquicoMarcado: true, simplesMarcado: false })
  })
  const pontos = () => document.getElementById('planned-points') as HTMLInputElement
  async function gravarPontosESairEVoltar(user: ReturnType<typeof userEvent.setup>) {
    renderTela('/projects/p-1/settings#entrega')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(pontos().value).toBe('100'))
    segurar.add('PATCH /projects/p-1')
    await user.clear(pontos())
    await user.type(pontos(), '42')
    await user.tab()
    await waitFor(() => expect(seguras.has('PATCH /projects/p-1')).toBe(true))
    await act(async () => { navegarSemFoco('/projects/p-2/settings#entrega') })
    await nomeDoProjeto('Projeto Dois')
    await act(async () => { navegarSemFoco('/projects/p-1/settings#entrega') })
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(pontos().value).toBe('100'))
  }
  test('controle: pontos gravados na tela anterior aparecem quando a resposta chega', async () => {
    const user = userEvent.setup()
    await gravarPontosESairEVoltar(user)
    PROJETOS['p-1'] = { ...PROJETOS['p-1'], plannedPoints: 42 }
    await act(async () => { seguras.get('PATCH /projects/p-1')!.resolve({ ...PROJETOS['p-1'] }) })
    await esperar()
    expect(pontos().value).toBe('42')
  })
  test('o que foi digitado na tela nova não é trocado pela resposta da gravação da tela anterior', async () => {
    const user = userEvent.setup()
    await gravarPontosESairEVoltar(user)
    await user.clear(pontos())
    await user.type(pontos(), '55')
    PROJETOS['p-1'] = { ...PROJETOS['p-1'], plannedPoints: 42 }
    await act(async () => { seguras.get('PATCH /projects/p-1')!.resolve({ ...PROJETOS['p-1'] }) })
    await esperar()
    expect(pontos().value).toBe('55')
  })
})

describe('R5-4 — projeto carregando: os controles do formulário do projeto não gravam', () => {
  test('controle: projeto carregado — ligar "Restrito" grava', async () => {
    const user = userEvent.setup()
    renderTela('/projects/p-1/settings#geral')
    await nomeDoProjeto('Projeto Um')
    await user.click(screen.getByRole('switch', { name: 'Restrito' }))
    await waitFor(() => expect(mutacoesEnviadas.filter(m => m.caminho === '/projects/p-1')).toHaveLength(1))
  })
  test('ligar "Restrito" ou escolher o formato antes de o projeto chegar não grava nada', async () => {
    const user = userEvent.setup()
    segurarGet.add('/projects/p-1')
    renderTela('/projects/p-1/settings#geral')
    await user.click(await screen.findByRole('switch', { name: 'Restrito' }))
    await user.click(radio('SIMPLE'))
    await esperar()
    const gravadas = mutacoesEnviadas.filter(m => m.caminho === '/projects/p-1')
    await act(async () => { gets.get('/projects/p-1')!() })
    await nomeDoProjeto('Projeto Um')
    expect(gravadas).toEqual([])
  })
})
