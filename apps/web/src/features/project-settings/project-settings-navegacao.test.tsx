import { screen } from '../../test/setup'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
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

// P9: mudou de propósito. Este arquivo substitui
// `project-settings-navegacao-atual-caracterizacao.test.tsx`, que prendia a navegação
// antiga (13 sanfonas, Formato do board e Visibilidade abertas por padrão, Expandir e
// Recolher tudo — A8-01/A8-02). A página agora tem navegação lateral em 5 grupos,
// busca, grupo ativo no hash da URL e seções sempre abertas (cards). O conteúdo de cada
// seção, as ações, as confirmações e o gating de admin continuam presos pelos testes de
// caracterização do P0 (`components/*-caracterizacao.test.tsx` e
// `project-settings-acoes-caracterizacao.test.tsx`).

class ErroDaApi extends Error {
  status: number
  constructor(mensagem: string, status = 500) { super(mensagem); this.status = status }
}

// Mutações enviadas à API, para provar o que a troca de grupo grava (ou não grava).
type Mutacao = { metodo: string; caminho: string; corpo?: unknown }
let mutacoesEnviadas: Mutacao[] = []
let getsFeitos: string[] = []
const falhas = new Map<string, Error>()
function registrar(metodo: string, caminho: string, corpo?: unknown) {
  mutacoesEnviadas.push(corpo === undefined ? { metodo, caminho } : { metodo, caminho, corpo })
  const falha = falhas.get(`${metodo} ${caminho}`)
  if (falha) { falhas.delete(`${metodo} ${caminho}`); return Promise.reject(falha) }
  return Promise.resolve({})
}
const mutacoes = () => mutacoesEnviadas

const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module
mockModule('../../lib/api', () => ({
  ApiError: ErroDaApi,
  isAbortError: () => false,
  api: {
    get: async (caminho: string) => { getsFeitos.push(caminho); return caminho.includes('/conversion') ? { mapping: [{ columnId: 'c1', statuses: ['NOT_STARTED'] }], duplicates: [], warnings: [], alertedCount: 0 } : caminho.includes('/items') ? { data: [] } : { enabled: true, configured: false, url: null, moduleId: null, parentItemId: null, defaultType: 'TASK', messages: [] } },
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

const GRUPOS = [
  { hash: '#geral', nome: 'Geral', descricao: 'Formato, aparência e quem encontra o projeto.', secoes: ['Formato do board', 'Aparência', 'Visibilidade do projeto'] },
  { hash: '#pessoas', nome: 'Pessoas', descricao: 'Quem gerencia o projeto e quem trabalha nele.', secoes: ['Gerente Geral do Projeto', 'Membros & Squads'] },
  { hash: '#fluxo', nome: 'Fluxo de trabalho', descricao: 'Colunas do board e regras de checklist.', secoes: ['Colunas', 'Checklists detalhados'] },
  { hash: '#entrega', nome: 'Planejamento e entrega', descricao: 'Datas, módulos, sprints, versões e custos.', secoes: ['Planejamento', 'Módulos', 'Sprints', 'Versões', 'Centros de Custo'] },
  { hash: '#integracoes', nome: 'Integrações', descricao: 'Microsoft Teams e conexões externas.', secoes: ['Integrações'] },
] as const

const DESCRICOES: Record<string, string> = {
  'Formato do board': 'Como o trabalho é organizado neste projeto.',
  'Aparência': 'Ícone e cor que identificam o projeto na lista e no menu.',
  'Visibilidade do projeto': 'Quem pode ver e listar este projeto.',
  'Gerente Geral do Projeto': 'Pessoa de referência do projeto, exibida na estrutura da equipe.',
  'Membros & Squads': 'Pessoas com acesso ao projeto e como se agrupam em squads.',
  'Colunas': 'Etapas do board, status base de cada uma e peso no progresso.',
  'Checklists detalhados': 'Itens de checklist com data, responsável e descrição.',
  'Planejamento': 'Datas, estimativas e escopo do projeto.',
  'Módulos': 'Agrupamentos de épicos no board hierárquico.',
  'Sprints': 'Ciclos de entrega usados nos filtros e no dashboard.',
  'Versões': 'Releases para agrupar e acompanhar entregas.',
  'Centros de Custo': 'Códigos para apropriar horas e custos.',
  'Integrações': 'Crie cards a partir de mensagens do Microsoft Teams.',
}

const AVISO_ADMIN = 'Somente administradores podem alterar esta configuração.'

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
const hashAtual = () => screen.getByTestId('local').textContent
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

function grupoAtivo() {
  return within(navegacao()).getAllByRole('link').filter(link => link.getAttribute('aria-current') === 'page').map(link => link.textContent?.replace(/\d+$/, ''))
}

beforeEach(async () => {
  await i18n.changeLanguage('pt-BR')
  mutacoesEnviadas = []
  getsFeitos = []
  falhas.clear()
})

describe('Configurações do projeto — navegação por grupos (P9)', () => {
  test('a navegação lista os 5 grupos na ordem, cada um com a contagem de seções', () => {
    renderTela()
    const links = within(navegacao()).getAllByRole('link')
    expect(links.map(link => link.getAttribute('href'))).toEqual(GRUPOS.map(grupo => `/projects/p-1/settings${grupo.hash}`))
    for (const grupo of GRUPOS) {
      const link = linkDoGrupo(grupo.nome)
      expect(link.querySelector('[data-settings-group-count]')?.textContent).toBe(String(grupo.secoes.length))
    }
  })

  test('sem hash abre Geral, com título, descrição e só as suas seções', () => {
    renderTela()
    expect(grupoAtivo()).toEqual(['Geral'])
    expect(within(conteudo()).getByRole('heading', { level: 2, name: 'Geral' })).toBeInTheDocument()
    expect(within(conteudo()).getByText('Formato, aparência e quem encontra o projeto.')).toBeInTheDocument()
    expect(secoesVisiveis()).toEqual(['Formato do board', 'Aparência', 'Visibilidade do projeto'])
  })

  for (const grupo of GRUPOS) {
    test(`grupo ${grupo.nome}: seções certas, na ordem, abertas e com descrição`, async () => {
      const user = userEvent.setup()
      renderTela()
      await user.click(linkDoGrupo(grupo.nome))
      expect(hashAtual()).toBe(grupo.hash)
      expect(grupoAtivo()).toEqual([grupo.nome])
      expect(within(conteudo()).getByRole('heading', { level: 2, name: grupo.nome })).toBeInTheDocument()
      expect(within(conteudo()).getByText(grupo.descricao)).toBeInTheDocument()
      expect(secoesVisiveis()).toEqual([...grupo.secoes])
      for (const titulo of grupo.secoes) {
        const regiao = within(conteudo()).getByRole('region', { name: titulo })
        expect(within(regiao).getByText(DESCRICOES[titulo]!)).toBeInTheDocument()
        // Sem sanfona: nenhum cabeçalho expansível na seção.
        expect(within(regiao).queryAllByRole('button', { expanded: false }).filter(botao => botao.textContent === titulo)).toEqual([])
        expect(within(regiao).queryByRole('button', { name: titulo, expanded: true })).toBeNull()
      }
    })
  }

  test('o conteúdo da seção aparece aberto, sem precisar clicar em nada', () => {
    renderTela({}, '/projects/p-1/settings#entrega')
    expect(within(screen.getByRole('region', { name: 'Sprints' })).getByRole('button', { name: 'Criar sprint' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Planejamento' })).getByText('Defina as estimativas e o escopo inicial do projeto.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Expandir tudo' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Recolher tudo' })).toBeNull()
  })

  test('Módulos só existe em board hierárquico; no simples Entrega conta 4 seções', async () => {
    renderTela({ boardMode: 'SIMPLE' }, '/projects/p-1/settings#entrega')
    expect(secoesVisiveis()).toEqual(['Planejamento', 'Sprints', 'Versões', 'Centros de Custo'])
    expect(linkDoGrupo('Planejamento e entrega').querySelector('[data-settings-group-count]')?.textContent).toBe('4')
    expect(within(navegacao()).queryByRole('button', { name: 'Módulos' })).toBeNull()
  })

  test('com hideModules em board hierárquico, Módulos continua na página (como hoje)', () => {
    renderTela({ hideModules: true }, '/projects/p-1/settings#entrega')
    expect(secoesVisiveis()).toEqual(['Planejamento', 'Módulos', 'Sprints', 'Versões', 'Centros de Custo'])
  })

  test('trocar de grupo preserva o rascunho de uma seção de outro grupo', async () => {
    const user = userEvent.setup()
    renderTela({}, '/projects/p-1/settings#entrega')
    await user.type(within(screen.getByRole('region', { name: 'Sprints' })).getByLabelText('Nome da sprint'), 'Sprint rascunho')
    await user.click(linkDoGrupo('Geral'))
    expect(screen.queryByRole('region', { name: 'Sprints' })).toBeNull()
    await user.click(linkDoGrupo('Planejamento e entrega'))
    expect(within(screen.getByRole('region', { name: 'Sprints' })).getByLabelText('Nome da sprint')).toHaveValue('Sprint rascunho')
  })
})

describe('Configurações do projeto — grupo no hash da URL (P9)', () => {
  test('link direto abre o grupo do hash', () => {
    renderTela({}, '/projects/p-1/settings#pessoas')
    expect(grupoAtivo()).toEqual(['Pessoas'])
    expect(secoesVisiveis()).toEqual(['Gerente Geral do Projeto', 'Membros & Squads'])
  })

  test('hash inválido cai em Geral', () => {
    renderTela({}, '/projects/p-1/settings#nao-existe')
    expect(grupoAtivo()).toEqual(['Geral'])
    expect(secoesVisiveis()).toEqual(['Formato do board', 'Aparência', 'Visibilidade do projeto'])
  })

  test('o voltar do navegador devolve o grupo anterior', async () => {
    const user = userEvent.setup()
    renderTela({}, '/projects/p-1/settings#pessoas')
    await user.click(linkDoGrupo('Fluxo de trabalho'))
    expect(hashAtual()).toBe('#fluxo')
    expect(secoesVisiveis()).toEqual(['Colunas', 'Checklists detalhados'])
    await user.click(screen.getByRole('button', { name: 'voltar-no-navegador' }))
    expect(hashAtual()).toBe('#pessoas')
    expect(grupoAtivo()).toEqual(['Pessoas'])
    expect(secoesVisiveis()).toEqual(['Gerente Geral do Projeto', 'Membros & Squads'])
  })
})

describe('Configurações do projeto — links de seção (P9)', () => {
  const scrollOriginal = Element.prototype.scrollIntoView
  let rolados: Element[] = []
  beforeEach(() => {
    rolados = []
    Element.prototype.scrollIntoView = function (this: Element) { rolados.push(this) }
  })
  afterEach(() => { Element.prototype.scrollIntoView = scrollOriginal })
  // A faixa de grupos também rola (até o grupo ativo); aqui só interessam as seções.
  const secoesRoladas = () => rolados.filter(elemento => elemento.hasAttribute('data-settings-section'))

  test('sob o grupo ativo aparecem links para cada seção, e só para as dele', () => {
    renderTela({}, '/projects/p-1/settings#entrega')
    const lista = within(navegacao()).getByRole('list', { name: 'Seções de Planejamento e entrega' })
    expect(within(lista).getAllByRole('button').map(botao => botao.textContent)).toEqual(['Planejamento', 'Módulos', 'Sprints', 'Versões', 'Centros de Custo'])
    expect(within(navegacao()).queryByRole('button', { name: 'Formato do board' })).toBeNull()
    expect(within(navegacao()).queryByRole('button', { name: 'Colunas' })).toBeNull()
  })

  test('clicar no link rola até a seção e põe o foco nela', async () => {
    const user = userEvent.setup()
    renderTela({}, '/projects/p-1/settings#entrega')
    await user.click(within(navegacao()).getByRole('button', { name: 'Versões' }))
    const versoes = screen.getByRole('region', { name: 'Versões' })
    // Compara por nome: diferença entre elementos do DOM trava o formatador do bun.
    expect(secoesRoladas().map(elemento => elemento.getAttribute('aria-label'))).toEqual(['Versões'])
    expect(secoesRoladas()[0] === versoes).toBe(true)
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Versões')
    expect(document.activeElement === versoes).toBe(true)
  })

  test('o link de seção não troca o grupo nem o hash', async () => {
    const user = userEvent.setup()
    renderTela({}, '/projects/p-1/settings#pessoas')
    await user.click(within(navegacao()).getByRole('button', { name: 'Membros & Squads' }))
    expect(hashAtual()).toBe('#pessoas')
    expect(secoesRoladas().map(elemento => elemento.getAttribute('aria-label'))).toEqual(['Membros & Squads'])
    expect(secoesRoladas()[0] === screen.getByRole('region', { name: 'Membros & Squads' })).toBe(true)
  })
})

describe('Configurações do projeto — busca (P9)', () => {
  test('acha pelo título em qualquer grupo, destaca o termo e mostra o grupo de origem', async () => {
    const user = userEvent.setup()
    renderTela()
    await user.type(busca(), 'sprint')
    expect(within(conteudo()).getByRole('heading', { level: 2, name: 'Resultados' })).toBeInTheDocument()
    expect(within(conteudo()).getByText('1 seção com “sprint”')).toBeInTheDocument()
    expect(secoesVisiveis()).toEqual(['Sprints'])
    const regiao = screen.getByRole('region', { name: 'Sprints' })
    expect([...regiao.querySelectorAll('mark')].map(marca => marca.textContent)).toEqual(['Sprint'])
    expect(within(conteudo()).getByText('Planejamento e entrega', { selector: '[data-settings-result-group]' })).toBeInTheDocument()
    // Durante a busca nenhum grupo fica ativo e o conteúdo da seção continua funcional.
    expect(grupoAtivo()).toEqual([])
    expect(within(regiao).getByRole('button', { name: 'Criar sprint' })).toBeInTheDocument()
  })

  test('acha pela descrição e destaca nela', async () => {
    const user = userEvent.setup()
    renderTela()
    await user.type(busca(), 'apropriar')
    expect(secoesVisiveis()).toEqual(['Centros de Custo'])
    expect([...screen.getByRole('region', { name: 'Centros de Custo' }).querySelectorAll('mark')].map(marca => marca.textContent)).toEqual(['apropriar'])
  })

  test('acha por palavra-chave que não aparece na tela', async () => {
    const user = userEvent.setup()
    renderTela()
    await user.type(busca(), 'webhook')
    expect(secoesVisiveis()).toEqual(['Integrações'])
  })

  test('ignora acento e caixa e devolve as seções na ordem dos grupos', async () => {
    const user = userEvent.setup()
    renderTela()
    await user.type(busca(), 'MODULOS')
    expect(secoesVisiveis()).toEqual(['Formato do board', 'Módulos'])
    expect([...screen.getByRole('region', { name: 'Módulos' }).querySelectorAll('mark')].map(marca => marca.textContent)).toEqual(['Módulos'])
    expect(within(conteudo()).getByText('2 seções com “MODULOS”')).toBeInTheDocument()
  })

  test('em board simples a busca não devolve Módulos', async () => {
    const user = userEvent.setup()
    renderTela({ boardMode: 'SIMPLE' })
    await user.type(busca(), 'modulos')
    expect(secoesVisiveis()).toEqual(['Formato do board'])
  })

  test('sem resultado mostra a mensagem e nenhuma seção', async () => {
    const user = userEvent.setup()
    renderTela()
    await user.type(busca(), 'xyzabc')
    expect(within(conteudo()).getByText('Nenhuma seção com “xyzabc”. Tente “sprint”, “teams” ou “colunas”.')).toBeInTheDocument()
    expect(secoesVisiveis()).toEqual([])
  })

  test('limpar a busca volta ao grupo ativo; escolher um grupo limpa a busca', async () => {
    const user = userEvent.setup()
    renderTela({}, '/projects/p-1/settings#pessoas')
    await user.type(busca(), 'colunas')
    expect(secoesVisiveis()).toEqual(['Colunas'])
    // Apagar o termo com o teclado (o `user.clear` do happy-dom não chega ao React).
    await user.type(busca(), '{Backspace}'.repeat('colunas'.length))
    expect(busca()).toHaveValue('')
    expect(grupoAtivo()).toEqual(['Pessoas'])
    expect(secoesVisiveis()).toEqual(['Gerente Geral do Projeto', 'Membros & Squads'])

    await user.type(busca(), 'colunas')
    await user.click(linkDoGrupo('Integrações'))
    expect(busca()).toHaveValue('')
    expect(secoesVisiveis()).toEqual(['Integrações'])
  })

  test('busca fica isolada do preenchimento automático de credenciais do navegador', async () => {
    const user = userEvent.setup()
    renderTela()
    await user.click(linkDoGrupo('Integrações'))
    const campo = busca()
    expect(campo).toHaveAttribute('autocomplete', 'off')
    expect(campo).toHaveAttribute('name', 'settings-search')
    expect(campo).toHaveAttribute('data-lpignore', 'true')
    expect(campo).toHaveAttribute('data-1p-ignore', 'true')
    expect(campo).toHaveAttribute('data-bwignore', 'true')
    expect(secoesVisiveis()).toEqual(['Integrações'])
  })

  test('busca só com espaços não filtra', async () => {
    const user = userEvent.setup()
    renderTela()
    await user.type(busca(), '   ')
    expect(busca()).toHaveValue('   ')
    expect(grupoAtivo()).toEqual(['Geral'])
    expect(within(conteudo()).queryByRole('heading', { level: 2, name: 'Resultados' })).toBeNull()
    expect(secoesVisiveis()).toEqual(['Formato do board', 'Aparência', 'Visibilidade do projeto'])
  })
})

describe('Configurações do projeto — tela estreita (P9)', () => {
  test('abaixo de md a navegação é uma faixa horizontal rolável acima do conteúdo e nada força largura', () => {
    renderTela()
    const leiaute = navegacao().parentElement!
    // Uma coluna por padrão (navegação em cima, conteúdo embaixo); duas colunas a partir de md (768 px).
    expect(leiaute.className).toContain('grid')
    expect(leiaute.className).toContain('md:grid-cols-[240px_minmax(0,1fr)]')
    expect(/(^|\s)grid-cols-/.test(leiaute.className)).toBe(false)
    expect(leiaute.firstElementChild === navegacao()).toBe(true)
    expect(navegacao().className).toContain('min-w-0')
    const grupos = within(navegacao()).getByRole('list', { name: 'Grupos de configuração' })
    expect(grupos.className).toContain('overflow-x-auto')
    expect(grupos.className).toContain('md:flex-col')
    expect(grupos.className).toContain('md:overflow-visible')
    for (const link of within(grupos).getAllByRole('link')) {
      expect(link.className).toContain('shrink-0')
      expect(link.className).toContain('whitespace-nowrap')
      // Na lateral (md+) o rótulo longo quebra linha em vez de empurrar a contagem para fora.
      expect(link.className).toContain('md:whitespace-normal')
    }
    // Os links de seção só aparecem na navegação lateral (md+).
    const secoes = within(navegacao()).getByRole('list', { name: 'Seções de Geral' })
    expect(secoes.className).toContain('hidden')
    expect(secoes.className).toContain('md:flex')
    expect(conteudo().className).toContain('min-w-0')
    // O AppShell já tem o <main> da página: a casca não cria um segundo landmark principal.
    expect(screen.queryByRole('main')).toBeNull()
    expect(busca().className).toContain('w-full')
  })
})

describe('Configurações do projeto — acesso e gating de admin por grupo (P9)', () => {
  test('TEAM_MEMBER continua vendo acesso negado, sem navegação nem busca', () => {
    renderTela({ user: { id: 'u9', name: 'Equipe', globalGroup: 'TEAM_MEMBER' }, isAdmin: false })
    expect(screen.getByRole('alert')).toHaveTextContent('Acesso negado')
    expect(screen.queryByRole('navigation', { name: 'Seções de configuração' })).toBeNull()
    expect(screen.queryByRole('searchbox')).toBeNull()
    expect(screen.queryAllByRole('region')).toEqual([])
  })

  test('sem admin, cada grupo preserva o aviso adminOnly e esconde os controles de edição', async () => {
    const user = userEvent.setup()
    renderTela({ isAdmin: false })

    expect(within(conteudo()).getAllByText(AVISO_ADMIN)).toHaveLength(3)
    for (const titulo of ['Formato do board', 'Aparência', 'Visibilidade do projeto']) {
      expect(within(screen.getByRole('region', { name: titulo })).getByText(AVISO_ADMIN)).toBeInTheDocument()
    }

    await user.click(linkDoGrupo('Pessoas'))
    expect(within(conteudo()).queryAllByText(AVISO_ADMIN)).toHaveLength(0)
    expect(within(screen.getByRole('region', { name: 'Gerente Geral do Projeto' })).queryByRole('combobox')).toBeNull()
    expect(within(screen.getByRole('region', { name: 'Membros & Squads' })).queryByRole('button', { name: 'Adicionar membro' })).toBeNull()
    expect(within(screen.getByRole('region', { name: 'Membros & Squads' })).queryByRole('button', { name: 'Criar squad' })).toBeNull()

    await user.click(linkDoGrupo('Fluxo de trabalho'))
    expect(within(screen.getByRole('region', { name: 'Checklists detalhados' })).getByText(AVISO_ADMIN)).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Checklists detalhados' })).getByRole('switch')).toBeDisabled()
    expect(within(screen.getByRole('region', { name: 'Colunas' })).queryByRole('button', { name: 'Nova coluna' })).toBeNull()
    expect(within(conteudo()).getAllByText(AVISO_ADMIN)).toHaveLength(1)

    await user.click(linkDoGrupo('Planejamento e entrega'))
    expect(within(screen.getByRole('region', { name: 'Planejamento' })).getByText(AVISO_ADMIN)).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Planejamento' })).getByLabelText('Data de Início')).toBeDisabled()
    expect(within(screen.getByRole('region', { name: 'Módulos' })).queryByRole('button', { name: 'Criar módulo' })).toBeNull()
    expect(within(screen.getByRole('region', { name: 'Sprints' })).queryByRole('button', { name: 'Criar sprint' })).toBeNull()
    expect(within(screen.getByRole('region', { name: 'Versões' })).queryByRole('button', { name: '+ Nova versão' })).toBeNull()
    expect(within(screen.getByRole('region', { name: 'Centros de Custo' })).queryByRole('button', { name: 'Adicionar' })).toBeNull()
    expect(within(conteudo()).getAllByText(AVISO_ADMIN)).toHaveLength(1)

    await user.click(linkDoGrupo('Integrações'))
    // Integrações carregam sob demanda: espera o conteúdo da seção antes de checar a ausência.
    await waitFor(() => expect(screen.getByRole('region', { name: 'Integrações' }).querySelector('[data-settings-section-body]')?.childElementCount).toBeGreaterThan(0))
    expect(within(screen.getByRole('region', { name: 'Integrações' })).queryByRole('button', { name: 'Salvar integração' })).toBeNull()
  })

  test('com admin, cada grupo mostra os controles de edição e nenhum aviso adminOnly', async () => {
    const user = userEvent.setup()
    renderTela()
    expect(within(conteudo()).queryAllByText(AVISO_ADMIN)).toHaveLength(0)
    for (const radio of within(screen.getByRole('region', { name: 'Formato do board' })).getAllByRole('radio')) expect(radio).toBeEnabled()

    await user.click(linkDoGrupo('Pessoas'))
    expect(within(screen.getByRole('region', { name: 'Gerente Geral do Projeto' })).getByRole('combobox')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Membros & Squads' })).getByRole('button', { name: 'Adicionar membro' })).toBeInTheDocument()

    await user.click(linkDoGrupo('Fluxo de trabalho'))
    expect(within(screen.getByRole('region', { name: 'Colunas' })).getByRole('button', { name: 'Nova coluna' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Checklists detalhados' })).getByRole('switch')).toBeEnabled()

    await user.click(linkDoGrupo('Planejamento e entrega'))
    expect(within(screen.getByRole('region', { name: 'Sprints' })).getByRole('button', { name: 'Criar sprint' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Centros de Custo' })).getByRole('button', { name: 'Adicionar' })).toBeInTheDocument()
    expect(within(conteudo()).queryAllByText(AVISO_ADMIN)).toHaveLength(0)

    await user.click(linkDoGrupo('Integrações'))
    expect(await within(screen.getByRole('region', { name: 'Integrações' })).findByRole('button', { name: 'Salvar integração' })).toBeInTheDocument()
  })
})

describe('Integrações sob demanda (P9, orçamento do chunk)', () => {
  test('a configuração do Teams só é buscada quando a seção aparece', async () => {
    const user = userEvent.setup()
    renderTela()
    await screen.findByRole('region', { name: 'Formato do board' })
    await act(async () => { await new Promise(r => setTimeout(r, 50)) })
    expect(getsFeitos.some(caminho => caminho.includes('/integrations/teams'))).toBe(false)
    await user.click(linkDoGrupo('Integrações'))
    await within(screen.getByRole('region', { name: 'Integrações' })).findByRole('button', { name: 'Salvar integração' })
    expect(getsFeitos.some(caminho => caminho.includes('/integrations/teams'))).toBe(true)
  })
  test('a busca também carrega a seção', async () => {
    const user = userEvent.setup()
    renderTela()
    await user.type(screen.getByRole('searchbox'), 'teams')
    expect(await within(screen.getByRole('region', { name: 'Integrações' })).findByRole('button', { name: 'Salvar integração' })).toBeInTheDocument()
  })
  test('depois de aparecer, fica montada: o token digitado continua ao trocar de grupo e voltar', async () => {
    const user = userEvent.setup()
    renderTela()
    await user.click(linkDoGrupo('Integrações'))
    const token = await screen.findByPlaceholderText('Cole o token gerado pelo Teams')
    await user.type(token, 'segredo-123')
    await user.click(linkDoGrupo('Geral'))
    await user.click(linkDoGrupo('Integrações'))
    expect(((await screen.findByPlaceholderText('Cole o token gerado pelo Teams')) as HTMLInputElement).value).toBe('segredo-123')
  })
})

describe('Configurações do projeto — contagem da busca no plural do idioma (P9, refutação)', () => {
  for (const [idioma, um, varios] of [
    ['pt-BR', '1 seção com “sprint”', (n: number) => `${n} seções com “o”`],
    ['en', '1 section matching “sprint”', (n: number) => `${n} sections matching “o”`],
    ['es', '1 sección con “sprint”', (n: number) => `${n} secciones con “o”`],
  ] as const) {
    test(`${idioma}: singular com 1 resultado e plural com mais`, async () => {
      await i18n.changeLanguage(idioma)
      const user = userEvent.setup()
      renderTela()
      // A navegação muda de nome com o idioma: a caixa é a única de busca da tela.
      const caixa = screen.getByRole('searchbox')
      await user.type(caixa, 'sprint')
      expect(within(conteudo()).getByText(um)).toBeInTheDocument()
      await user.type(caixa, '{Backspace}'.repeat('sprint'.length))
      await user.type(caixa, 'o')
      const quantas = within(conteudo()).queryAllByRole('region').filter(regiao => regiao.hasAttribute('data-settings-section')).length
      expect(quantas).toBeGreaterThan(1)
      expect(within(conteudo()).getByText(varios(quantas))).toBeInTheDocument()
      expect(/\(ões\)|\(s\)|\(es\)/.test(conteudo().textContent ?? '')).toBe(false)
    })
  }
})

// Refutação do P9: trocar de grupo por qualquer caminho tem de se comportar como o
// clique no link de grupo — o campo focado perde o foco (e salva) antes de a seção
// sair, os diálogos abertos a partir dela fecham como cancelados e o foco não é
// levado para dentro do conteúdo.
const botoesSemNome = (linha: HTMLElement) => within(linha).getAllByRole('button').filter(botao => !botao.textContent?.trim())
const linhaDe = (secao: HTMLElement, texto: string) => within(secao).getByText(texto).closest('div.flex.items-center.justify-between') as HTMLElement
const DUAS_COLUNAS = [
  { id: 'c1', name: 'A Fazer', baseStatus: 'NOT_STARTED', position: 0, progressWeight: 0, progressWeightOverride: null },
  { id: 'c2', name: 'Feito', baseStatus: 'DONE', position: 1, progressWeight: 100, progressWeightOverride: null },
]
const focoNoConteudo = () => conteudo().contains(document.activeElement)
// Ausências comparadas por contagem: ao falhar, o bun tenta formatar o elemento do DOM
// (com a fibra do React) e trava por segundos.

describe('Configurações do projeto — troca de grupo com campo focado (P9, refutação)', () => {
  test('voltar e avançar com Total de Horas focado: salva ao sair, mostra o digitado e não salva de novo', async () => {
    const user = userEvent.setup()
    renderTela({ plannedHours: '120' }, '/projects/p-1/settings#geral')
    await user.click(linkDoGrupo('Planejamento e entrega'))
    const campo = screen.getByLabelText('Total de Horas Previsto')
    await user.click(campo)
    await user.keyboard('{Backspace}{Backspace}{Backspace}789')
    expect(document.activeElement === campo).toBe(true)
    expect(mutacoes()).toEqual([])

    await navegar(-1)
    expect(hashAtual()).toBe('#geral')
    expect(secoesVisiveis()).toEqual(['Formato do board', 'Aparência', 'Visibilidade do projeto'])
    await waitFor(() => expect(mutacoes()).toEqual([{ metodo: 'PATCH', caminho: '/projects/p-1', corpo: { plannedHours: 789 } }]))
    expect(focoNoConteudo()).toBe(false)

    await navegar(1)
    expect(hashAtual()).toBe('#entrega')
    expect(screen.getByLabelText('Total de Horas Previsto')).toHaveValue(789)
    expect(mutacoes()).toHaveLength(1)
  })

  test('trocar o hash com um campo focado salva o campo antes de a seção sair', async () => {
    const user = userEvent.setup()
    renderTela({}, '/projects/p-1/settings#entrega')
    await user.click(screen.getByLabelText('Total de Pontos Previsto'))
    await user.keyboard('40')
    await navegar('#integracoes')
    expect(secoesVisiveis()).toEqual(['Integrações'])
    await waitFor(() => expect(mutacoes()).toEqual([{ metodo: 'PATCH', caminho: '/projects/p-1', corpo: { plannedPoints: 40 } }]))
  })

  test('mudar de grupo sem campo focado não grava nada', async () => {
    renderTela({}, '/projects/p-1/settings#entrega')
    await navegar('#pessoas')
    await navegar(-1)
    expect(secoesVisiveis()).toEqual(['Planejamento', 'Módulos', 'Sprints', 'Versões', 'Centros de Custo'])
    expect(mutacoes()).toEqual([])
  })
})

describe('Configurações do projeto — troca de grupo com diálogo aberto (P9, refutação)', () => {
  test('Excluir coluna aberto: voltar fecha o diálogo como cancelado e nada é excluído', async () => {
    const user = userEvent.setup()
    renderTela({ columns: DUAS_COLUNAS }, '/projects/p-1/settings#pessoas')
    await user.click(linkDoGrupo('Fluxo de trabalho'))
    const [, lixeira] = botoesSemNome(linhaDe(screen.getByRole('region', { name: 'Colunas' }), 'A Fazer'))
    await user.click(lixeira!)
    expect(screen.getByText('Excluir coluna "A Fazer"')).toBeInTheDocument()

    await navegar(-1)
    expect(hashAtual()).toBe('#pessoas')
    expect(screen.queryAllByText('Excluir coluna "A Fazer"').length).toBe(0)
    expect(screen.queryAllByRole('button', { name: 'Confirmar' }).length).toBe(0)

    // Avançar de volta não reabre o diálogo: ele foi cancelado, não escondido.
    await navegar(1)
    expect(secoesVisiveis()).toEqual(['Colunas', 'Checklists detalhados'])
    expect(screen.queryAllByText('Excluir coluna "A Fazer"').length).toBe(0)
    expect(mutacoes()).toEqual([])
  })

  test('confirmação de board simples aberta: trocar de grupo cancela e não grava', async () => {
    const user = userEvent.setup()
    renderTela({}, '/projects/p-1/settings#pessoas')
    await user.click(linkDoGrupo('Geral'))
    await user.click(within(screen.getByRole('region', { name: 'Formato do board' })).getByRole('radio', { name: /Simples/ }))
    expect(screen.getByRole('dialog', { name: 'Usar board simples?' })).toBeInTheDocument()

    await navegar(-1)
    expect(screen.queryAllByRole('dialog', { name: 'Usar board simples?' }).length).toBe(0)
    await navegar(1)
    expect(screen.queryAllByRole('dialog', { name: 'Usar board simples?' }).length).toBe(0)
    expect(mutacoes()).toEqual([])
  })

  test('confirmação de ocultar módulos aberta: trocar o hash cancela e não grava', async () => {
    const user = userEvent.setup()
    renderTela()
    await user.click(within(screen.getByRole('region', { name: 'Formato do board' })).getByLabelText('Não exibir módulos'))
    expect(screen.getByRole('dialog', { name: 'Ocultar este nível?' })).toBeInTheDocument()
    await navegar('#entrega')
    expect(screen.queryAllByRole('dialog', { name: 'Ocultar este nível?' }).length).toBe(0)
    expect(mutacoes()).toEqual([])
  })

  test('escolha ao excluir módulo com épicos aberta: voltar cancela e não exclui em cascata', async () => {
    const user = userEvent.setup()
    falhas.set('DELETE /projects/p-1/modules/m1', new ErroDaApi('Módulo com épicos', 409))
    renderTela({ modules: [{ id: 'm1', name: 'Financeiro', position: 0 }] }, '/projects/p-1/settings#geral')
    await user.click(linkDoGrupo('Planejamento e entrega'))
    const [, lixeira] = botoesSemNome(linhaDe(screen.getByRole('region', { name: 'Módulos' }), 'Financeiro'))
    await user.click(lixeira!)
    expect(await screen.findByRole('button', { name: 'Excluir tudo' })).toBeInTheDocument()

    await navegar(-1)
    expect(screen.queryAllByRole('button', { name: 'Excluir tudo' }).length).toBe(0)
    await navegar(1)
    expect(screen.queryAllByRole('button', { name: 'Excluir tudo' }).length).toBe(0)
    // Só a tentativa que descobriu os épicos; nenhuma exclusão em cascata.
    expect(mutacoes()).toEqual([{ metodo: 'DELETE', caminho: '/projects/p-1/modules/m1' }])
  })
})

describe('Configurações do projeto — a troca de grupo não leva o foco ao conteúdo (P9, refutação)', () => {
  async function editarColuna(user: ReturnType<typeof userEvent.setup>) {
    const [lapis] = botoesSemNome(linhaDe(screen.getByRole('region', { name: 'Colunas' }), 'A Fazer'))
    await user.click(lapis!)
    const campo = within(screen.getByRole('region', { name: 'Colunas' })).getByDisplayValue('A Fazer')
    // Ao abrir a edição pelo lápis o autoFocus vale: é ação do usuário dentro da seção.
    expect(document.activeElement === campo).toBe(true)
  }

  test('voltar ao grupo Fluxo pelo link com coluna em edição deixa o foco no link', async () => {
    const user = userEvent.setup()
    renderTela({}, '/projects/p-1/settings#fluxo')
    await editarColuna(user)
    await user.click(linkDoGrupo('Geral'))
    await user.click(linkDoGrupo('Fluxo de trabalho'))
    // A edição continua aberta, mas o foco fica no link de grupo.
    expect(within(screen.getByRole('region', { name: 'Colunas' })).getByDisplayValue('A Fazer')).toBeInTheDocument()
    expect(document.activeElement === linkDoGrupo('Fluxo de trabalho')).toBe(true)
  })

  test('voltar/avançar até o grupo Fluxo com coluna em edição não põe o foco no conteúdo', async () => {
    const user = userEvent.setup()
    renderTela({}, '/projects/p-1/settings#pessoas')
    await user.click(linkDoGrupo('Fluxo de trabalho'))
    await editarColuna(user)
    await navegar(-1)
    expect(hashAtual()).toBe('#pessoas')
    await navegar(1)
    expect(within(screen.getByRole('region', { name: 'Colunas' })).getByDisplayValue('A Fazer')).toBeInTheDocument()
    expect(focoNoConteudo()).toBe(false)
  })

  test('na busca, a seção com coluna em edição aparece sem tirar o foco da caixa de busca', async () => {
    const user = userEvent.setup()
    renderTela({}, '/projects/p-1/settings#fluxo')
    await editarColuna(user)
    await user.click(linkDoGrupo('Geral'))
    await user.type(busca(), 'colunas')
    expect(secoesVisiveis()).toEqual(['Colunas'])
    expect(document.activeElement === busca()).toBe(true)
    expect(busca()).toHaveValue('colunas')
  })
})

describe('Configurações do projeto — faixa de grupos mostra o grupo ativo (P9, refutação)', () => {
  const scrollOriginal = Element.prototype.scrollIntoView
  let rolagens: Array<{ elemento: Element; opcoes: unknown }> = []
  beforeEach(() => {
    rolagens = []
    Element.prototype.scrollIntoView = function (this: Element, opcoes?: unknown) { rolagens.push({ elemento: this, opcoes }) }
  })
  afterEach(() => { Element.prototype.scrollIntoView = scrollOriginal })
  const linksRolados = () => rolagens.filter(({ elemento }) => elemento.tagName === 'A').map(({ elemento, opcoes }) => [elemento.getAttribute('href'), opcoes])
  const AO_LADO = { block: 'nearest', inline: 'nearest' }

  test('ao abrir em #entrega a faixa rola até o grupo ativo', () => {
    renderTela({}, '/projects/p-1/settings#entrega')
    expect(linksRolados()).toEqual([['/projects/p-1/settings#entrega', AO_LADO]])
  })

  test('ao trocar de grupo (link, hash ou voltar) a faixa rola até o novo grupo ativo', async () => {
    const user = userEvent.setup()
    renderTela({}, '/projects/p-1/settings#geral')
    await user.click(linkDoGrupo('Integrações'))
    await navegar('#entrega')
    await navegar(-1)
    expect(linksRolados()).toEqual([
      ['/projects/p-1/settings#geral', AO_LADO],
      ['/projects/p-1/settings#integracoes', AO_LADO],
      ['/projects/p-1/settings#entrega', AO_LADO],
      ['/projects/p-1/settings#integracoes', AO_LADO],
    ])
  })
})

describe('Configurações do projeto — seção de colunas com o mapeamento de status (P9 sobre #35/#36)', () => {
  test('no modo mapeado a seção se chama "Colunas e status", com descrição do mapeamento, e traz o editor', async () => {
    renderTela({ statusMappingMode: 'MAPPED', columns: [{ id: 'c1', name: 'A Fazer', baseStatus: 'NOT_STARTED', position: 0, progressWeight: 0, progressWeightOverride: null, statuses: [] }] }, '/projects/p-1/settings#fluxo')
    expect(secoesVisiveis()).toEqual(['Colunas e status', 'Checklists detalhados'])
    const regiao = screen.getByRole('region', { name: 'Colunas e status' })
    expect(within(regiao).getByText('Etapas do board, status que cada uma recebe e peso no progresso.')).toBeInTheDocument()
    expect(await within(regiao).findByText('A Fazer')).toBeInTheDocument()
    expect(within(navegacao()).getByRole('button', { name: 'Colunas e status' })).toBeInTheDocument()
  })

  test('no modo clássico a seção continua "Colunas", com a descrição do status base', () => {
    renderTela({ statusMappingMode: 'LEGACY' }, '/projects/p-1/settings#fluxo')
    expect(secoesVisiveis()).toEqual(['Colunas', 'Checklists detalhados'])
    expect(within(screen.getByRole('region', { name: 'Colunas' })).getByText(DESCRICOES.Colunas!)).toBeInTheDocument()
  })

  test('a busca acha a seção por "mapeamento" e por "conversão" nos dois modos', async () => {
    const user = userEvent.setup()
    renderTela({ statusMappingMode: 'LEGACY' })
    await user.type(busca(), 'mapeamento')
    expect(secoesVisiveis()).toEqual(['Colunas'])
    await user.clear(busca())
    await user.type(busca(), 'conversao')
    expect(secoesVisiveis()).toEqual(['Colunas'])
  })

  test('a busca no modo mapeado devolve "Colunas e status"', async () => {
    const user = userEvent.setup()
    renderTela({ statusMappingMode: 'MAPPED', columns: [{ id: 'c1', name: 'A Fazer', baseStatus: 'NOT_STARTED', position: 0, progressWeight: 0, progressWeightOverride: null, statuses: [] }] })
    await user.type(busca(), 'mapeamento')
    expect(secoesVisiveis()).toEqual(['Colunas e status'])
  })
})

const MAPEADO = { statusMappingMode: 'MAPPED', columns: [
  { id: 'c1', name: 'A Fazer', baseStatus: 'NOT_STARTED', position: 0, progressWeight: 0, progressWeightOverride: null, statuses: ['NOT_STARTED'] },
  { id: 'c2', name: 'Feito', baseStatus: 'DONE', position: 1, progressWeight: 100, progressWeightOverride: null, statuses: ['DONE'] },
] }

describe('Configurações do projeto — diálogos do mapeamento de status e troca de grupo (P9, refutação)', () => {
  test('"Voltar ao modo clássico?" aberto: trocar o hash fecha como cancelado', async () => {
    const user = userEvent.setup()
    renderTela(MAPEADO, '/projects/p-1/settings#fluxo')
    const regiao = screen.getByRole('region', { name: 'Colunas e status' })
    await user.click(within(regiao).getByRole('button', { name: 'Voltar ao modo clássico' }))
    expect(screen.getByText('Voltar ao modo clássico?')).toBeInTheDocument()

    await navegar('#geral')
    expect(hashAtual()).toBe('#geral')
    expect(screen.queryAllByText('Voltar ao modo clássico?').length).toBe(0)
  })

  test('o diálogo de revert não sobra sobre o grupo Geral: nada é revertido', async () => {
    const user = userEvent.setup()
    renderTela(MAPEADO, '/projects/p-1/settings#fluxo')
    await user.click(within(screen.getByRole('region', { name: 'Colunas e status' })).getByRole('button', { name: 'Voltar ao modo clássico' }))
    await navegar('#geral')
    expect(secoesVisiveis()).toEqual(['Formato do board', 'Aparência', 'Visibilidade do projeto'])
    const confirmar = screen.queryAllByRole('button', { name: 'Confirmar' })
    if (confirmar[0]) await user.click(confirmar[0])
    expect(mutacoes()).toEqual([])
  })

  test('conversão para "Colunas e status" aberta: voltar fecha como cancelado', async () => {
    const user = userEvent.setup()
    renderTela({ statusMappingMode: 'LEGACY' }, '/projects/p-1/settings#pessoas')
    await user.click(linkDoGrupo('Fluxo de trabalho'))
    await user.click(within(screen.getByRole('region', { name: 'Colunas' })).getByRole('button', { name: 'Converter para colunas e status' }))
    await waitFor(() => expect(document.querySelector('[data-legacy-conversion]')).not.toBeNull())

    await navegar(-1)
    expect(hashAtual()).toBe('#pessoas')
    expect(document.querySelector('[data-legacy-conversion]')).toBeNull()
    await navegar(1)
    expect(document.querySelector('[data-legacy-conversion]')).toBeNull()
  })
})

describe('Configurações do projeto — rascunho do editor "Colunas e status" ao trocar de grupo (P9, refutação)', () => {
  test('nome de nova coluna digitado no editor mapeado sobrevive a ir a outro grupo e voltar', async () => {
    const user = userEvent.setup()
    renderTela(MAPEADO, '/projects/p-1/settings#fluxo')
    const regiao = screen.getByRole('region', { name: 'Colunas e status' })
    const campo = await within(regiao).findByRole('textbox', { name: 'Nome da coluna' })
    await user.type(campo, 'Revisão')
    await user.click(linkDoGrupo('Geral'))
    await user.click(linkDoGrupo('Fluxo de trabalho'))
    const depois = await within(screen.getByRole('region', { name: 'Colunas e status' })).findByRole('textbox', { name: 'Nome da coluna' })
    expect(depois).toHaveValue('Revisão')
  })

  test('coluna em edição no editor mapeado continua em edição ao voltar ao grupo', async () => {
    const user = userEvent.setup()
    renderTela(MAPEADO, '/projects/p-1/settings#fluxo')
    const regiao = screen.getByRole('region', { name: 'Colunas e status' })
    await user.click(await within(regiao).findByRole('button', { name: 'Renomear a coluna A Fazer' }))
    await user.clear(within(regiao).getByRole('textbox', { name: 'Renomear a coluna A Fazer' }))
    await user.type(within(regiao).getByRole('textbox', { name: 'Renomear a coluna A Fazer' }), 'Backlog')
    await user.click(linkDoGrupo('Geral'))
    await user.click(linkDoGrupo('Fluxo de trabalho'))
    const regiao2 = screen.getByRole('region', { name: 'Colunas e status' })
    await within(regiao2).findByText('Feito')
    expect(within(regiao2).queryByRole('textbox', { name: 'Renomear a coluna A Fazer' })).toHaveValue('Backlog')
  })

  test('no modo clássico o rascunho de nova coluna sobrevive', async () => {
    const user = userEvent.setup()
    renderTela({ statusMappingMode: 'LEGACY' }, '/projects/p-1/settings#fluxo')
    await user.type(within(screen.getByRole('region', { name: 'Colunas' })).getByPlaceholderText('Nome da coluna'), 'Revisão')
    await user.click(linkDoGrupo('Geral'))
    await user.click(linkDoGrupo('Fluxo de trabalho'))
    expect(within(screen.getByRole('region', { name: 'Colunas' })).getByPlaceholderText('Nome da coluna')).toHaveValue('Revisão')
  })
})
