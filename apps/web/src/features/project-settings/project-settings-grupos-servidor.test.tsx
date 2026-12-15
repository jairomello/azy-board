import { screen } from '../../test/setup'
import { beforeEach, describe, expect, test } from 'bun:test'
import { act, configure, render, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate, type NavigateFunction } from 'react-router-dom'
import * as bunTest from 'bun:test'
import i18n from '../../i18n'
import { SettingsTestNav } from './test/settings-test-nav'

// A tela inteira montada é pesada: sob carga (suíte inteira em paralelo) um teste longo
// passa dos 5 s padrão e, ao estourar, continua rodando por baixo do teste seguinte.
// Mesmos tempos dos outros testes de tela inteira da suíte.
configure({ asyncUtilTimeout: 5000 })
const { setDefaultTimeout } = bunTest as unknown as { setDefaultTimeout: (ms: number) => void }
setDefaultTimeout(20000)

// P9 — o editor "Colunas e status" acompanha o servidor mesmo fora da tela (troca de
// grupo) e no carregamento que muda o modo (LEGACY → MAPPED); confirmações da tela não
// passam de um projeto para outro. Nasceu da terceira rodada de refutação do P9 (D1–D3).

class ErroDaApi extends Error {
  status: number
  constructor(mensagem: string, status = 500) { super(mensagem); this.status = status }
}

// Mutações enviadas à API, para provar o que a troca de grupo grava (ou não grava).
type Mutacao = { metodo: string; caminho: string; corpo?: unknown }
let mutacoesEnviadas: Mutacao[] = []
const falhas = new Map<string, Error>()
// Requisições seguradas: a próxima com a chave fica pendente até o teste soltar.
const segurar = new Set<string>()
const seguras = new Map<string, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>()
function registrar(metodo: string, caminho: string, corpo?: unknown) {
  mutacoesEnviadas.push(corpo === undefined ? { metodo, caminho } : { metodo, caminho, corpo })
  const chave = `${metodo} ${caminho}`
  if (segurar.has(chave)) {
    segurar.delete(chave)
    return new Promise((resolve, reject) => { seguras.set(chave, { resolve, reject }) })
  }
  const falha = falhas.get(chave)
  if (falha) { falhas.delete(chave); return Promise.reject(falha) }
  return Promise.resolve(metodo === 'PUT' ? { relocatedCount: 0 } : {})
}
const mutacoes = () => mutacoesEnviadas

const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module
mockModule('../../lib/api', () => ({
  ApiError: ErroDaApi,
  isAbortError: () => false,
  api: {
    get: async (caminho: string) => caminho.includes('/conversion') ? { mapping: [{ columnId: 'c1', statuses: ['NOT_STARTED'] }], duplicates: [], warnings: [], alertedCount: 0 } : caminho.includes('/items') ? { data: [] } : { enabled: true, configured: false, url: null, moduleId: null, parentItemId: null, defaultType: 'TASK', messages: [] },
    post: (caminho: string, corpo: unknown) => registrar('POST', caminho, corpo),
    put: (caminho: string, corpo: unknown) => registrar('PUT', caminho, corpo),
    patch: (caminho: string, corpo: unknown) => registrar('PATCH', caminho, corpo),
    delete: (caminho: string, corpo?: unknown) => registrar('DELETE', caminho, corpo),
  },
}))
mockModule('../../hooks/useWebSocket', () => ({ useWebSocket: () => 'live' }))
mockModule('../../components/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }))
mockModule('../../components/Toast', () => ({ useToast: () => ({ toast: () => {} }) }))
mockModule('../../components/RichTextEditor', () => ({ RichTextEditor: () => <textarea aria-label="Escopo" /> }))

let estado: Record<string, unknown> = {}
mockModule('./hooks/useProjectSettingsData', () => ({
  useProjectSettingsData: () => {
    // Os campos de planejamento guardam o que é digitado, como o hook de verdade:
    // o valor do campo sobrevive à troca de grupo e é o que sai ao perder o foco.
    const [planejamento, setPlanejamento] = useState<Record<string, string>>({})
    const editar = (campo: string) => (valor: string) => setPlanejamento(atual => ({ ...atual, [campo]: valor }))
    return {
      ...estado,
      ...planejamento,
      invalidate: async () => [], invalidateAll: async () => {}, applyProject: () => {},
      setBoardMode: () => {}, setIsRestricted: () => {}, setIsHidden: () => {}, setAdvancedChecklists: () => {},
      setHideModules: () => {}, setHideEpics: () => {}, setStartDate: editar('startDate'), setPlannedEndDate: editar('plannedEndDate'),
      setPlannedPoints: editar('plannedPoints'), setPlannedHours: editar('plannedHours'), setScope: () => {}, setManagerUserId: () => {},
    }
  },
}))

const { default: ProjectSettingsScreen } = await import('./ProjectSettingsScreen')

function Local() {
  const local = useLocation()
  return <output data-testid="local">{local.hash}</output>
}

function Voltar() {
  const navegar = useNavigate()
  return <button type="button" onClick={() => navegar(-1)}>voltar-no-navegador</button>
}

// Voltar/avançar e troca de hash sem mexer no foco, como os botões do navegador.
let navegarSemFoco: NavigateFunction = () => {}
function Navegador() {
  navegarSemFoco = useNavigate()
  return null
}

function renderTela(overrides: Record<string, unknown> = {}, entrada = '/projects/p-1/settings') {
  estado = {
    user: { id: 'u1', name: 'Ana', globalGroup: 'ADMIN' },
    projectName: 'Projeto Azul', manager: null, managerUserId: '', boardMode: 'HIERARCHICAL',
    isRestricted: false, isHidden: false, advancedChecklists: false, hideModules: false, hideEpics: false,
    startDate: '', plannedEndDate: '', plannedPoints: '', plannedHours: '', scope: '', icon: null, color: null,
    columns: [{ id: 'c1', name: 'A Fazer', baseStatus: 'NOT_STARTED', position: 0, progressWeight: 0, progressWeightOverride: null }],
    members: [{ userId: 'u1', name: 'Ana', email: 'ana@empresa.com', role: 'ADMIN', squadId: null, squadName: null }],
    squads: [], modules: [], versions: [], costCenters: [], sprints: [], isAdmin: true,
    ...overrides,
  }
  return render(
    <MemoryRouter initialEntries={[entrada]}>
      <SettingsTestNav />
      <Routes><Route path="/projects/:projectId/settings" element={<><ProjectSettingsScreen /><Local /><Voltar /><Navegador /></>} /></Routes>
    </MemoryRouter>,
  )
}

const navegacao = () => screen.getByRole('navigation', { name: 'Seções de configuração' })
const linkDoGrupo = (nome: string) => within(navegacao()).getByRole('link', { name: nome })

// Títulos das seções visíveis no conteúdo, na ordem do DOM.

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
  mutacoesEnviadas = []
  falhas.clear()
  segurar.clear()
  seguras.clear()
})


const MAPEADO2 = { statusMappingMode: 'MAPPED', columns: [
  { id: 'c1', name: 'A Fazer', baseStatus: 'NOT_STARTED', position: 0, progressWeight: 0, progressWeightOverride: null, statuses: ['NOT_STARTED', 'PLANNED'] },
  { id: 'c2', name: 'Feito', baseStatus: 'DONE', position: 1, progressWeight: 100, progressWeightOverride: null, statuses: ['DONE', 'CANCELLED'] },
] }
const regiaoColunas = () => screen.getByRole('region', { name: 'Colunas e status' })


// Re-renderiza a tela com o `estado` atual (dados novos do hook, como após invalidar).
function arvore(entrada: string) {
  return <MemoryRouter initialEntries={[entrada]}>
      <SettingsTestNav />
    <Routes><Route path="/projects/:projectId/settings" element={<><ProjectSettingsScreen /><Local /><Voltar /><Navegador /></>} /></Routes>
  </MemoryRouter>
}

const coluna = (nome: string) => within(regiaoColunas()).getByRole('listitem', { name: nome })
const cartoes = (nome: string) => Array.from(coluna(nome).querySelectorAll('[data-status-card]')).map(c => c.getAttribute('data-status-card'))
type CorpoPut = { mapping: Array<{ columnId: string; statuses: string[] }> }
const ultimoPut = () => { const puts = mutacoes().filter(m => m.metodo === 'PUT'); return puts[puts.length - 1]?.corpo as CorpoPut | undefined }
const comStatuses = (c1: string[], c2: string[]) => ({ statusMappingMode: 'MAPPED', columns: [
  { ...MAPEADO2.columns[0]!, baseStatus: c1[0], statuses: c1 },
  { ...MAPEADO2.columns[1]!, baseStatus: c2[0], statuses: c2 },
] })

describe('D1 — editor que volta à tela mostra o servidor atual', () => {
  // Controle: com o editor na tela o tempo todo, a mesma sequência de dados do servidor
  // termina com a tela igual ao servidor.
  test('controle: editor sempre na tela acompanha o servidor', async () => {
    const user = userEvent.setup()
    const tela = renderTela(MAPEADO2, '/projects/p-1/settings#fluxo')
    await within(regiaoColunas()).findByRole('listitem', { name: 'A Fazer' })
    await user.click(within(coluna('A Fazer')).getByRole('button', { name: 'Tornar Planejada o status padrão' }))
    // invalidate('columns') depois de gravar: o servidor devolve o que foi gravado.
    estado = { ...estado, ...comStatuses(['PLANNED', 'NOT_STARTED'], ['DONE', 'CANCELLED']) }
    tela.rerender(arvore('/projects/p-1/settings#fluxo'))
    // Outra pessoa torna "Cancelada" o padrão de "Feito" (evento do websocket → refetch).
    estado = { ...estado, ...comStatuses(['PLANNED', 'NOT_STARTED'], ['CANCELLED', 'DONE']) }
    tela.rerender(arvore('/projects/p-1/settings#fluxo'))
    await waitFor(() => expect(cartoes('Feito')).toEqual(['CANCELLED', 'DONE']))
  })

  test('gravação conclui e o servidor muda (outra pessoa) com o editor fora da tela: ao voltar, a tela mostra o servidor', async () => {
    const user = userEvent.setup()
    const tela = renderTela(MAPEADO2, '/projects/p-1/settings#fluxo')
    await within(regiaoColunas()).findByRole('listitem', { name: 'A Fazer' })
    await user.click(within(coluna('A Fazer')).getByRole('button', { name: 'Tornar Planejada o status padrão' }))
    // Sai do grupo antes do refetch voltar.
    await user.click(linkDoGrupo('Geral'))
    estado = { ...estado, ...comStatuses(['PLANNED', 'NOT_STARTED'], ['DONE', 'CANCELLED']) }
    tela.rerender(arvore('/projects/p-1/settings#fluxo'))
    estado = { ...estado, ...comStatuses(['PLANNED', 'NOT_STARTED'], ['CANCELLED', 'DONE']) }
    tela.rerender(arvore('/projects/p-1/settings#fluxo'))
    await user.click(linkDoGrupo('Fluxo de trabalho'))
    await within(regiaoColunas()).findByRole('listitem', { name: 'Feito' })
    // Próxima ação do usuário em outra coluna: não pode desfazer a mudança da outra pessoa.
    await user.click(within(coluna('A Fazer')).getByRole('button', { name: 'Tornar Não iniciada o status padrão' }))
    expect({ tela: cartoes('Feito'), gravadoEmFeito: ultimoPut()!.mapping.find(e => e.columnId === 'c2')!.statuses })
      .toEqual({ tela: ['CANCELLED', 'DONE'], gravadoEmFeito: ['CANCELLED', 'DONE'] })
  })
})

describe('D2b — editor que monta junto com a troca de modo concilia a fila com o servidor', () => {
  // Carregamento de verdade: o hook devolve 'LEGACY' até a consulta do projeto chegar
  // (useProjectSettingsData: `statusMappingMode ?? 'LEGACY'`); com o editor já
  // carregado na sessão (lazy resolvido), ele monta no mesmo commit em que `mapped`
  // vira true e o reset do pai (efeito do pai roda depois do do filho) zera a base.
  async function sequencia(comCarregamento: boolean) {
    const user = userEvent.setup()
    // Aquecimento: o usuário já abriu um projeto mapeado nesta sessão (chunk do editor carregado).
    const aquecer = renderTela(MAPEADO2, '/projects/p-9/settings#fluxo')
    await within(regiaoColunas()).findByRole('listitem', { name: 'A Fazer' })
    aquecer.unmount()
    const tela = renderTela(comCarregamento ? { ...MAPEADO2, statusMappingMode: 'LEGACY' } : MAPEADO2, '/projects/p-1/settings#fluxo')
    if (comCarregamento) {
      estado = { ...estado, statusMappingMode: 'MAPPED' }
      tela.rerender(arvore('/projects/p-1/settings#fluxo'))
    }
    await within(regiaoColunas()).findByRole('listitem', { name: 'A Fazer' })
    // Re-render do editor (digitar no nome da coluna nova) só para contornar o D2a abaixo.
    const nome = within(regiaoColunas()).getByRole('textbox', { name: 'Nome da coluna' })
    await user.type(nome, 'x'); await user.clear(nome)
    const chave = 'PUT /projects/p-1/columns/status-mapping'
    segurar.add(chave)
    await user.click(within(coluna('A Fazer')).getByRole('button', { name: 'Tornar Planejada o status padrão' }))
    segurar.add(chave)
    await user.click(within(coluna('Feito')).getByRole('button', { name: 'Tornar Cancelada o status padrão' }))
    // 1ª gravação conclui; a 2ª (com "Cancelada" padrão em Feito) fica em andamento.
    await act(async () => { seguras.get(chave)!.resolve({ relocatedCount: 0 }) })
    await waitFor(() => expect(mutacoes().filter(m => m.metodo === 'PUT').length).toBe(2))
    // Refetch depois da 1ª gravação: o servidor devolve só a 1ª mudança.
    estado = { ...estado, ...comStatuses(['PLANNED', 'NOT_STARTED'], ['DONE', 'CANCELLED']) }
    tela.rerender(arvore('/projects/p-1/settings#fluxo'))
    const telaFeito = cartoes('Feito')
    // Usuário segue trabalhando: 3ª gravação, em outra coluna.
    await user.click(within(coluna('A Fazer')).getByRole('button', { name: 'Tornar Não iniciada o status padrão' }))
    await act(async () => { seguras.get(chave)!.resolve({ relocatedCount: 0 }) })
    await waitFor(() => expect(mutacoes().filter(m => m.metodo === 'PUT').length).toBe(3))
    return { telaFeito, terceiraGravacaoFeito: ultimoPut()!.mapping.find(e => e.columnId === 'c2')!.statuses }
  }
  test('controle: projeto já mapeado no primeiro render mantém a 2ª gravação', async () => {
    expect(await sequencia(false)).toEqual({ telaFeito: ['CANCELLED', 'DONE'], terceiraGravacaoFeito: ['CANCELLED', 'DONE'] })
  })
  test('carregamento (LEGACY → MAPPED): a 2ª gravação não some da tela nem é desfeita pela 3ª', async () => {
    expect(await sequencia(true)).toEqual({ telaFeito: ['CANCELLED', 'DONE'], terceiraGravacaoFeito: ['CANCELLED', 'DONE'] })
  })
})

describe('D2a — depois do carregamento (LEGACY → MAPPED), "Tornar padrão" grava', () => {
  async function sequencia(comCarregamento: boolean) {
    const user = userEvent.setup()
    const aquecer = renderTela(MAPEADO2, '/projects/p-9/settings#fluxo')
    await within(regiaoColunas()).findByRole('listitem', { name: 'A Fazer' })
    aquecer.unmount()
    const tela = renderTela(comCarregamento ? { ...MAPEADO2, statusMappingMode: 'LEGACY' } : MAPEADO2, '/projects/p-1/settings#fluxo')
    if (comCarregamento) {
      estado = { ...estado, statusMappingMode: 'MAPPED' }
      tela.rerender(arvore('/projects/p-1/settings#fluxo'))
    }
    await within(regiaoColunas()).findByRole('listitem', { name: 'A Fazer' })
    let erro: string | null = null
    const capturar = (evento: ErrorEvent) => { erro = String(evento.error?.message ?? evento.message); evento.preventDefault() }
    window.addEventListener('error', capturar)
    try {
      await user.click(within(coluna('A Fazer')).getByRole('button', { name: 'Tornar Planejada o status padrão' }))
    } catch (e) { erro = String((e as Error).message) } finally { window.removeEventListener('error', capturar) }
    return { erro, puts: mutacoes().filter(m => m.metodo === 'PUT').length, aFazer: cartoes('A Fazer') }
  }
  test('controle: projeto já mapeado no primeiro render', async () => {
    expect(await sequencia(false)).toEqual({ erro: null, puts: 1, aFazer: ['PLANNED', 'NOT_STARTED'] })
  })
  test('carregamento LEGACY → MAPPED com o editor já carregado na sessão', async () => {
    expect(await sequencia(true)).toEqual({ erro: null, puts: 1, aFazer: ['PLANNED', 'NOT_STARTED'] })
  })
})

describe('D3 — confirmação de "board simples" do projeto 1 não aparece nem grava no projeto 2', () => {
  test('voltar no navegador para outro projeto com a confirmação aberta', async () => {
    const user = userEvent.setup()
    renderTela({}, '/projects/p-1/settings#geral')
    await user.click(screen.getByRole('radio', { name: /Simples/ }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    // Outro projeto (ex.: voltar no navegador para as configurações do projeto 2).
    await act(async () => { navegarSemFoco('/projects/p-2/settings#geral') })
    const dialogo = screen.queryByRole('dialog')
    if (dialogo) {
      const botoes = within(dialogo).getAllByRole('button')
      await user.click(botoes[botoes.length - 1]!)
    }
    expect({ dialogo: dialogo !== null, mutacoes: mutacoes() }).toEqual({ dialogo: false, mutacoes: [] })
  })
})
