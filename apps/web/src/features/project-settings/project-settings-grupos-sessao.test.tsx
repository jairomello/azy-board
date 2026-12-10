import { screen } from '../../test/setup'
import { beforeEach, describe, expect, test } from 'bun:test'
import { act, configure, render, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate, type NavigateFunction } from 'react-router-dom'
import * as bunTest from 'bun:test'
import i18n from '../../i18n'

// A tela inteira montada é pesada: sob carga (suíte inteira em paralelo) um teste longo
// passa dos 5 s padrão e, ao estourar, continua rodando por baixo do teste seguinte.
// Mesmos tempos dos outros testes de tela inteira da suíte.
configure({ asyncUtilTimeout: 5000 })
const { setDefaultTimeout } = bunTest as unknown as { setDefaultTimeout: (ms: number) => void }
setDefaultTimeout(20000)

// P9 — o que a troca de grupo (e de projeto, e de modo) faz com o trabalho em andamento
// nas configurações: gravação do editor mapeado em fila, falha mostrada ao voltar,
// diálogo que só abre depois da API, rascunhos por projeto e por modo, foco.
// Nasceu da segunda rodada de refutação do P9 (R1–R5).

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
async function navegar(destino: number | string) {
  await act(async () => { typeof destino === 'number' ? navegarSemFoco(destino) : navegarSemFoco({ hash: destino }) })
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
      <Routes><Route path="/projects/:projectId/settings" element={<><ProjectSettingsScreen /><Local /><Voltar /><Navegador /></>} /></Routes>
    </MemoryRouter>,
  )
}

const navegacao = () => screen.getByRole('navigation', { name: 'Seções de configuração' })
const conteudo = () => document.querySelector<HTMLElement>('[data-settings-content]')!
const linkDoGrupo = (nome: string) => within(navegacao()).getByRole('link', { name: nome })
const busca = () => screen.getByRole('searchbox', { name: 'Buscar configuração' })

// Títulos das seções visíveis no conteúdo, na ordem do DOM.
function secoesVisiveis() {
  return within(conteudo()).queryAllByRole('region')
    .filter(regiao => regiao.hasAttribute('data-settings-section'))
    .map(regiao => {
      // O título visível (h3) e o nome acessível da região têm de coincidir.
      const titulo = regiao.querySelector('h3')?.textContent ?? ''
      expect(regiao.getAttribute('aria-label')).toBe(titulo)
      return titulo
    })
}

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
  mutacoesEnviadas = []
  falhas.clear()
  segurar.clear()
  seguras.clear()
})


const MAPEADO = { statusMappingMode: 'MAPPED', columns: [
  { id: 'c1', name: 'A Fazer', baseStatus: 'NOT_STARTED', position: 0, progressWeight: 0, progressWeightOverride: null, statuses: ['NOT_STARTED'] },
  { id: 'c2', name: 'Feito', baseStatus: 'DONE', position: 1, progressWeight: 100, progressWeightOverride: null, statuses: ['DONE'] },
] }
const MAPEADO2 = { statusMappingMode: 'MAPPED', columns: [
  { id: 'c1', name: 'A Fazer', baseStatus: 'NOT_STARTED', position: 0, progressWeight: 0, progressWeightOverride: null, statuses: ['NOT_STARTED', 'PLANNED'] },
  { id: 'c2', name: 'Feito', baseStatus: 'DONE', position: 1, progressWeight: 100, progressWeightOverride: null, statuses: ['DONE', 'CANCELLED'] },
] }
const regiaoColunas = () => screen.getByRole('region', { name: 'Colunas e status' })
const campoRenomear = () => within(regiaoColunas()).queryByRole('textbox', { name: 'Renomear a coluna A Fazer' })

async function abrirRenomear(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await within(regiaoColunas()).findByRole('button', { name: 'Renomear a coluna A Fazer' }))
  await user.clear(campoRenomear()!)
  await user.type(campoRenomear()!, 'Backlog')
}

describe('R1 — coluna em edição no editor mapeado não rouba o foco ao voltar', () => {
  test('voltar pelo link: foco fica no link', async () => {
    const user = userEvent.setup()
    renderTela(MAPEADO, '/projects/p-1/settings#fluxo')
    await abrirRenomear(user)
    await user.click(linkDoGrupo('Geral'))
    await user.click(linkDoGrupo('Fluxo de trabalho'))
    await waitFor(() => expect(campoRenomear()).not.toBeNull())
    expect(document.activeElement).toBe(linkDoGrupo('Fluxo de trabalho'))
  })
  test('voltar/avançar: foco não vai para o campo', async () => {
    const user = userEvent.setup()
    renderTela(MAPEADO, '/projects/p-1/settings#pessoas')
    await user.click(linkDoGrupo('Fluxo de trabalho'))
    await abrirRenomear(user)
    await navegar(-1)
    await navegar(1)
    await waitFor(() => expect(campoRenomear()).not.toBeNull())
    expect(document.activeElement).not.toBe(campoRenomear())
  })
  test('pela busca: foco fica na busca', async () => {
    const user = userEvent.setup()
    renderTela(MAPEADO, '/projects/p-1/settings#fluxo')
    await abrirRenomear(user)
    await user.click(linkDoGrupo('Geral'))
    await user.type(busca(), 'status')
    await waitFor(() => expect(campoRenomear()).not.toBeNull())
    expect(document.activeElement).toBe(busca())
  })
})

describe('R2 — gravação do mapeamento em andamento sobrevive à troca de grupo', () => {
  test('segunda gravação feita depois de voltar ao grupo não desfaz a primeira (ainda pendente)', async () => {
    const user = userEvent.setup()
    renderTela(MAPEADO2, '/projects/p-1/settings#fluxo')
    const col = (nome: string) => within(regiaoColunas()).getByRole('listitem', { name: nome })
    await within(regiaoColunas()).findByRole('listitem', { name: 'A Fazer' })
    segurar.add('PUT /projects/p-1/columns/status-mapping')
    await user.click(within(col('A Fazer')).getByRole('button', { name: 'Tornar Planejada o status padrão' }))
    expect(mutacoes().length).toBe(1)
    await user.click(linkDoGrupo('Geral'))
    await user.click(linkDoGrupo('Fluxo de trabalho'))
    await within(regiaoColunas()).findByRole('listitem', { name: 'A Fazer' })
    // Visível: a mudança em andamento continua na tela?
    const primeiro = col('A Fazer').querySelector('[data-status-card]')?.getAttribute('data-status-card')
    await user.click(within(col('Feito')).getByRole('button', { name: 'Tornar Cancelada o status padrão' }))
    const puts = mutacoes().filter(m => m.metodo === 'PUT')
    // Esperado (fila): a 2ª gravação espera a 1ª e leva a mudança de "A Fazer".
    const ultima = puts[puts.length - 1]!.corpo as { mapping: Array<{ columnId: string; statuses: string[] }> }
    expect({ primeiro, puts: puts.length, c1: ultima.mapping.find(e => e.columnId === 'c1')!.statuses })
      .toEqual({ primeiro: 'PLANNED', puts: 1, c1: ['PLANNED', 'NOT_STARTED'] })
  })

  test('falha da gravação enquanto o usuário está em outro grupo aparece ao voltar', async () => {
    const user = userEvent.setup()
    renderTela(MAPEADO2, '/projects/p-1/settings#fluxo')
    await within(regiaoColunas()).findByRole('listitem', { name: 'A Fazer' })
    segurar.add('PUT /projects/p-1/columns/status-mapping')
    await user.click(within(within(regiaoColunas()).getByRole('listitem', { name: 'A Fazer' })).getByRole('button', { name: 'Tornar Planejada o status padrão' }))
    await user.click(linkDoGrupo('Geral'))
    await act(async () => { seguras.get('PUT /projects/p-1/columns/status-mapping')!.reject(new ErroDaApi('Falhou ao gravar')) })
    await user.click(linkDoGrupo('Fluxo de trabalho'))
    await within(regiaoColunas()).findByRole('listitem', { name: 'A Fazer' })
    expect(within(regiaoColunas()).queryByRole('alert')?.textContent ?? null).toBe('Falhou ao gravar')
  })
})

describe('R3 — diálogo que abre depois da API não abre sobre outro grupo', () => {
  test('excluir módulo com épicos: a resposta 409 chega depois de sair do grupo e nada abre nem é excluído', async () => {
    const user = userEvent.setup()
    renderTela({ modules: [{ id: 'm1', name: 'Mod A', position: 0 }] }, '/projects/p-1/settings#entrega')
    const regiao = screen.getByRole('region', { name: 'Módulos' })
    const botoes = within(regiao).getAllByRole('button')
    segurar.add('DELETE /projects/p-1/modules/m1')
    await user.click(botoes[1]!) // lixeira (o 1º é o lápis)
    expect(mutacoes()).toEqual([{ metodo: 'DELETE', caminho: '/projects/p-1/modules/m1' }])
    await navegar('#geral')
    await act(async () => { seguras.get('DELETE /projects/p-1/modules/m1')!.reject(new ErroDaApi('tem épicos', 409)) })
    expect(secoesVisiveis()).toEqual(['Formato do board', 'Aparência', 'Visibilidade do projeto'])
    const excluirTudo = screen.queryAllByRole('button', { name: 'Excluir tudo' })
    if (excluirTudo[0]) await user.click(excluirTudo[0])
    expect({ dialogo: excluirTudo.length, mutacoes: mutacoes() }).toEqual({ dialogo: 0, mutacoes: [{ metodo: 'DELETE', caminho: '/projects/p-1/modules/m1' }] })
  })
})

describe('R4 — rascunhos não passam de um projeto para outro', () => {
  test('nome de coluna nova digitado no projeto 1 não aparece no projeto 2', async () => {
    const user = userEvent.setup()
    renderTela(MAPEADO, '/projects/p-1/settings#fluxo')
    await user.type(await within(regiaoColunas()).findByRole('textbox', { name: 'Nome da coluna' }), 'Revisão')
    await act(async () => { navegarSemFoco('/projects/p-2/settings') })
    await user.click(linkDoGrupo('Fluxo de trabalho'))
    expect(await within(regiaoColunas()).findByRole('textbox', { name: 'Nome da coluna' })).toHaveValue('')
  })
})

// Re-renderiza a tela com o `estado` atual (dados novos do hook, como após invalidar).
function arvore(entrada: string) {
  return <MemoryRouter initialEntries={[entrada]}>
    <Routes><Route path="/projects/:projectId/settings" element={<><ProjectSettingsScreen /><Local /><Voltar /><Navegador /></>} /></Routes>
  </MemoryRouter>
}

describe('R5 — converter → reverter → converter zera os rascunhos de coluna', () => {
  test('coluna em edição antes do revert não reaparece aberta depois de converter de novo', async () => {
    const user = userEvent.setup()
    const tela = renderTela(MAPEADO, '/projects/p-1/settings#fluxo')
    await abrirRenomear(user)
    await user.click(within(regiaoColunas()).getByRole('button', { name: 'Voltar ao modo clássico' }))
    await user.click(screen.getAllByRole('button', { name: 'Confirmar' }).at(-1)!)
    expect(mutacoes()).toEqual([{ metodo: 'POST', caminho: '/projects/p-1/columns/status-mapping/revert', corpo: {} }])
    estado = { ...estado, statusMappingMode: 'LEGACY', columns: MAPEADO.columns.map(({ statuses: _s, ...c }) => c) }
    tela.rerender(arvore('/projects/p-1/settings#fluxo'))
    expect(screen.getByRole('region', { name: 'Colunas' })).toBeInTheDocument()
    const botao = screen.getByRole('button', { name: 'Converter para colunas e status' })
    botao.focus()
    estado = { ...estado, statusMappingMode: 'MAPPED', columns: MAPEADO.columns }
    tela.rerender(arvore('/projects/p-1/settings#fluxo'))
    await within(regiaoColunas()).findByText('Feito')
    expect({ aberto: campoRenomear() !== null, valor: (campoRenomear() as HTMLInputElement | null)?.value ?? null, focoNoCampo: document.activeElement === campoRenomear() })
      .toEqual({ aberto: false, valor: null, focoNoCampo: false })
  })
})

describe('R5b — reverter → converter → reverter zera a coluna clássica em edição', () => {
  test('coluna clássica em edição antes de converter não reaparece aberta (nem com foco) ao voltar ao clássico', async () => {
    const user = userEvent.setup()
    const CLASSICO = { statusMappingMode: 'LEGACY', columns: MAPEADO.columns.map(({ statuses: _s, ...c }) => c) }
    const tela = renderTela(CLASSICO, '/projects/p-1/settings#fluxo')
    const regiao = screen.getByRole('region', { name: 'Colunas' })
    const lapis = regiao.querySelector('.lucide-pencil')!.closest('button')!
    await user.click(lapis)
    const campoClassico = () => {
      let achado: HTMLInputElement | undefined
      document.querySelectorAll<HTMLInputElement>('[data-settings-content] input').forEach(campo => { if (campo.value.startsWith('A Fazer')) achado = campo })
      return achado
    }
    await user.type(campoClassico()!, ' revisada')
    estado = { ...estado, ...MAPEADO }
    tela.rerender(arvore('/projects/p-1/settings#fluxo'))
    await within(regiaoColunas()).findByText('Feito')
    estado = { ...estado, ...CLASSICO }
    tela.rerender(arvore('/projects/p-1/settings#fluxo'))
    expect(screen.getByRole('region', { name: 'Colunas' })).toBeInTheDocument()
    const campo = campoClassico()
    expect({ aberto: campo !== undefined, focoNoCampo: campo !== undefined && document.activeElement === campo }).toEqual({ aberto: false, focoNoCampo: false })
  })
})

describe('R5c — gravação antiga que chega depois de voltar ao clássico é descartada', () => {
  test('falha de uma gravação anterior ao revert não aparece no editor depois de converter de novo', async () => {
    const user = userEvent.setup()
    const tela = renderTela(MAPEADO2, '/projects/p-1/settings#fluxo')
    await within(regiaoColunas()).findByRole('listitem', { name: 'A Fazer' })
    segurar.add('PUT /projects/p-1/columns/status-mapping')
    await user.click(within(within(regiaoColunas()).getByRole('listitem', { name: 'A Fazer' })).getByRole('button', { name: 'Tornar Planejada o status padrão' }))
    estado = { ...estado, statusMappingMode: 'LEGACY', columns: MAPEADO2.columns.map(({ statuses: _s, ...c }) => c) }
    tela.rerender(arvore('/projects/p-1/settings#fluxo'))
    estado = { ...estado, ...MAPEADO2 }
    tela.rerender(arvore('/projects/p-1/settings#fluxo'))
    await within(regiaoColunas()).findByRole('listitem', { name: 'A Fazer' })
    await act(async () => { seguras.get('PUT /projects/p-1/columns/status-mapping')!.reject(new ErroDaApi('Falhou ao gravar')) })
    expect({
      alerta: within(regiaoColunas()).queryByRole('alert')?.textContent ?? null,
      gravando: regiaoColunas().querySelector('[data-mapping-saving]') !== null,
    }).toEqual({ alerta: null, gravando: false })
  })
})
