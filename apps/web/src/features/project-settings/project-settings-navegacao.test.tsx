import { screen } from '../../test/setup'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { render, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import * as bunTest from 'bun:test'
import i18n from '../../i18n'

// P9: mudou de propósito. Este arquivo substitui
// `project-settings-navegacao-atual-caracterizacao.test.tsx`, que prendia a navegação
// antiga (13 sanfonas, Formato do board e Visibilidade abertas por padrão, Expandir e
// Recolher tudo — A8-01/A8-02). A página agora tem navegação lateral em 5 grupos,
// busca, grupo ativo no hash da URL e seções sempre abertas (cards). O conteúdo de cada
// seção, as ações, as confirmações e o gating de admin continuam presos pelos testes de
// caracterização do P0 (`components/*-caracterizacao.test.tsx` e
// `project-settings-acoes-caracterizacao.test.tsx`).

const mockModule = (bunTest as unknown as { mock: { module: (specifier: string, factory: () => unknown) => void } }).mock.module
mockModule('../../lib/api', () => ({
  ApiError: class extends Error { status = 500 },
  isAbortError: () => false,
  api: {
    get: async (caminho: string) => caminho.includes('/items') ? { data: [] } : { enabled: true, configured: false, url: null, moduleId: null, parentItemId: null, defaultType: 'TASK', messages: [] },
    post: async () => ({}), put: async () => ({}), patch: async () => ({}), delete: async () => ({}),
  },
}))
mockModule('../../hooks/useWebSocket', () => ({ useWebSocket: () => 'live' }))
mockModule('../../components/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }))
mockModule('../../components/Toast', () => ({ useToast: () => ({ toast: () => {} }) }))
mockModule('../../components/RichTextEditor', () => ({ RichTextEditor: () => <textarea aria-label="Escopo" /> }))

let estado: Record<string, unknown> = {}
mockModule('./hooks/useProjectSettingsData', () => ({
  useProjectSettingsData: () => ({
    ...estado,
    invalidate: async () => [], invalidateAll: async () => {}, applyProject: () => {},
    setBoardMode: () => {}, setIsRestricted: () => {}, setIsHidden: () => {}, setAdvancedChecklists: () => {},
    setHideModules: () => {}, setHideEpics: () => {}, setStartDate: () => {}, setPlannedEndDate: () => {},
    setPlannedPoints: () => {}, setPlannedHours: () => {}, setScope: () => {}, setManagerUserId: () => {},
  }),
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
      <Routes><Route path="/projects/:projectId/settings" element={<><ProjectSettingsScreen /><Local /><Voltar /></>} /></Routes>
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

beforeEach(async () => { await i18n.changeLanguage('pt-BR') })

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
    expect(rolados.map(elemento => elemento.getAttribute('aria-label'))).toEqual(['Versões'])
    expect(rolados[0] === versoes).toBe(true)
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Versões')
    expect(document.activeElement === versoes).toBe(true)
  })

  test('o link de seção não troca o grupo nem o hash', async () => {
    const user = userEvent.setup()
    renderTela({}, '/projects/p-1/settings#pessoas')
    await user.click(within(navegacao()).getByRole('button', { name: 'Membros & Squads' }))
    expect(hashAtual()).toBe('#pessoas')
    expect(rolados.map(elemento => elemento.getAttribute('aria-label'))).toEqual(['Membros & Squads'])
    expect(rolados[0] === screen.getByRole('region', { name: 'Membros & Squads' })).toBe(true)
  })
})

describe('Configurações do projeto — busca (P9)', () => {
  test('acha pelo título em qualquer grupo, destaca o termo e mostra o grupo de origem', async () => {
    const user = userEvent.setup()
    renderTela()
    await user.type(busca(), 'sprint')
    expect(within(conteudo()).getByRole('heading', { level: 2, name: 'Resultados' })).toBeInTheDocument()
    expect(within(conteudo()).getByText('1 seção(ões) com “sprint”')).toBeInTheDocument()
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
    expect(within(conteudo()).getByText('2 seção(ões) com “MODULOS”')).toBeInTheDocument()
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
    expect(within(screen.getByRole('region', { name: 'Integrações' })).getByRole('button', { name: 'Salvar integração' })).toBeInTheDocument()
  })
})
