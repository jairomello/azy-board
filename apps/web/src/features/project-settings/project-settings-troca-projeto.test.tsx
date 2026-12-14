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

// P9 — trocar de projeto sem sair da tela (voltar/avançar entre as configurações de dois
// projetos): a tela remonta, gravações do projeto 1 não escrevem no 2 e nada é editável
// antes de os dados do projeto chegarem. Nasceu da quarta rodada de refutação do P9.
// Diferente das outras suítes, usa o hook de dados DE VERDADE (useProjectSettingsData,
// com react-query); só a API, a autenticação e a casca são simuladas.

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

// Servidor: dois projetos, ambos em board SIMPLES; p-2 é restrito, p-1 não.
const PROJETOS: Record<string, Record<string, unknown>> = {
  'p-1': { id: 'p-1', name: 'Projeto Um', boardMode: 'SIMPLE', isRestricted: false, plannedPoints: 100, isHidden: false, statusMappingMode: 'LEGACY', manager: null },
  'p-2': { id: 'p-2', name: 'Projeto Dois', boardMode: 'SIMPLE', isRestricted: true, plannedPoints: 7, isHidden: false, statusMappingMode: 'LEGACY', manager: null },
}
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
const restrito = () => screen.getByRole('switch', { name: 'Restrito' })

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
  mutacoesEnviadas = []
  segurar.clear()
  seguras.clear()
  segurarGet.clear()
  gets.clear()
})

describe('R4-1 — formato do board gravado no projeto 1 não aparece no projeto 2', () => {
  // Controle: a mesma gravação termina ANTES da troca; o projeto 2 mostra o servidor.
  test('controle: gravação termina antes de trocar de projeto', async () => {
    const user = userEvent.setup()
    renderTela('/projects/p-1/settings#geral')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(radio('SIMPLE').checked).toBe(true))
    segurar.add('PATCH /projects/p-1')
    await user.click(radio('HIERARCHICAL'))
    await act(async () => { seguras.get('PATCH /projects/p-1')!.resolve({ ...PROJETOS['p-1'], boardMode: 'HIERARCHICAL' }) })
    await waitFor(() => expect(radio('HIERARCHICAL').checked).toBe(true))
    await act(async () => { navegarSemFoco('/projects/p-2/settings#geral') })
    await nomeDoProjeto('Projeto Dois')
    await waitFor(() => expect(radio('SIMPLE').checked).toBe(true))
    expect({ simplesMarcado: radio('SIMPLE').checked, hierarquicoMarcado: radio('HIERARCHICAL').checked })
      .toEqual({ simplesMarcado: true, hierarquicoMarcado: false })
  })

  test('o projeto 2 continua mostrando o formato do servidor (Simples)', async () => {
    const user = userEvent.setup()
    renderTela('/projects/p-1/settings#geral')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(radio('SIMPLE').checked).toBe(true))
    // Projeto 1: Simples → Hierárquico grava na hora (sem confirmação); a resposta demora.
    segurar.add('PATCH /projects/p-1')
    await user.click(radio('HIERARCHICAL'))
    expect(mutacoesEnviadas).toEqual([{ metodo: 'PATCH', caminho: '/projects/p-1', corpo: { boardMode: 'HIERARCHICAL' } }])
    // Voltar no navegador para as configurações do projeto 2 (Simples no servidor).
    await act(async () => { navegarSemFoco('/projects/p-2/settings#geral') })
    await nomeDoProjeto('Projeto Dois')
    await waitFor(() => expect(radio('SIMPLE').checked).toBe(true))
    // A gravação do projeto 1 termina com o projeto 2 na tela.
    await act(async () => { seguras.get('PATCH /projects/p-1')!.resolve({ ...PROJETOS['p-1'], boardMode: 'HIERARCHICAL' }) })
    await act(async () => { await new Promise(r => setTimeout(r, 50)) })
    expect({ projeto: 'Projeto Dois', simplesMarcado: radio('SIMPLE').checked, hierarquicoMarcado: radio('HIERARCHICAL').checked })
      .toEqual({ projeto: 'Projeto Dois', simplesMarcado: true, hierarquicoMarcado: false })
  })
})

describe('R4-2 — falha ao gravar a visibilidade do projeto 1 não chega ao projeto 2', () => {
  test('controle: a falha chega antes de trocar de projeto', async () => {
    const user = userEvent.setup()
    renderTela('/projects/p-1/settings#geral')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(restrito().getAttribute('aria-checked')).toBe('false'))
    segurar.add('PATCH /projects/p-1')
    await user.click(restrito())
    await act(async () => { seguras.get('PATCH /projects/p-1')!.reject(new ErroDaApi('Falha ao gravar o projeto 1')) })
    await screen.findByText('Falha ao gravar o projeto 1')
    await act(async () => { navegarSemFoco('/projects/p-2/settings#geral') })
    await nomeDoProjeto('Projeto Dois')
    await waitFor(() => expect(restrito().getAttribute('aria-checked')).toBe('true'))
    expect({ restritoNoProjeto2: restrito().getAttribute('aria-checked'), erroDoProjeto1: screen.queryByText('Falha ao gravar o projeto 1') !== null })
      .toEqual({ restritoNoProjeto2: 'true', erroDoProjeto1: false })
  })

  test('o projeto 2 mantém "Restrito" ligado e não mostra o erro do projeto 1', async () => {
    const user = userEvent.setup()
    renderTela('/projects/p-1/settings#geral')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(restrito().getAttribute('aria-checked')).toBe('false'))
    segurar.add('PATCH /projects/p-1')
    await user.click(restrito())
    expect(mutacoesEnviadas).toEqual([{ metodo: 'PATCH', caminho: '/projects/p-1', corpo: { isRestricted: true } }])
    await act(async () => { navegarSemFoco('/projects/p-2/settings#geral') })
    await nomeDoProjeto('Projeto Dois')
    await waitFor(() => expect(restrito().getAttribute('aria-checked')).toBe('true'))
    // A gravação do projeto 1 falha com o projeto 2 na tela.
    await act(async () => { seguras.get('PATCH /projects/p-1')!.reject(new ErroDaApi('Falha ao gravar o projeto 1')) })
    await act(async () => { await new Promise(r => setTimeout(r, 50)) })
    expect({ restritoNoProjeto2: restrito().getAttribute('aria-checked'), erroDoProjeto1: screen.queryByText('Falha ao gravar o projeto 1') !== null })
      .toEqual({ restritoNoProjeto2: 'true', erroDoProjeto1: false })
  })
})

describe('R4-3 — projeto 2 ainda carregando não mostra nem grava os valores do projeto 1', () => {
  const pontos = () => screen.getByLabelText('Total de Pontos Previsto') as HTMLInputElement
  // Controle: com o projeto 2 já carregado, passar pelo campo grava o valor do projeto 2.
  test('controle: projeto 2 carregado — perder o foco grava o valor do próprio projeto 2', async () => {
    const user = userEvent.setup()
    renderTela('/projects/p-1/settings#entrega')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(pontos().value).toBe('100'))
    await act(async () => { navegarSemFoco('/projects/p-2/settings#entrega') })
    await nomeDoProjeto('Projeto Dois')
    await waitFor(() => expect(pontos().value).toBe('7'))
    await user.click(pontos()); await user.tab()
    expect(mutacoesEnviadas).toEqual([{ metodo: 'PATCH', caminho: '/projects/p-2', corpo: { plannedPoints: 7 } }])
  })
  test('passar pelo campo enquanto o projeto 2 carrega não grava no projeto 2 o valor do projeto 1', async () => {
    const user = userEvent.setup()
    renderTela('/projects/p-1/settings#entrega')
    await nomeDoProjeto('Projeto Um')
    await waitFor(() => expect(pontos().value).toBe('100'))
    // Voltar no navegador para o projeto 2; a consulta do projeto 2 demora.
    segurarGet.add('/projects/p-2')
    await act(async () => { navegarSemFoco('/projects/p-2/settings#entrega') })
    const naTela = { valorNoCampo: pontos().value, nomeNoCabecalho: screen.queryByText('Projeto Um', { selector: 'p' }) !== null }
    await user.click(pontos()); await user.tab()
    await act(async () => { gets.get('/projects/p-2')!() })
    await nomeDoProjeto('Projeto Dois')
    expect({
      valorDoProjeto1NoCampo: naTela.valorNoCampo === '100', nomeDoProjeto1NoCabecalho: naTela.nomeNoCabecalho,
      gravadoNoProjeto2: mutacoesEnviadas.filter(m => m.caminho === '/projects/p-2'),
    }).toEqual({ valorDoProjeto1NoCampo: false, nomeDoProjeto1NoCabecalho: false, gravadoNoProjeto2: [] })
  })
})
