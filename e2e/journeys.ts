import type { Page } from 'playwright'
import {
  admin,
  apiUrl,
  assert,
  createModule,
  createProject,
  deleteColumn,
  login,
  logout,
  member,
  openBoardOf,
  openSettingsGroup,
  waitFor,
  webUrl,
  type Journey,
} from './harness'

interface ApiItem {
  id: string
  title: string
  columnId: string
  position: number
  type: string
  status: string
}

interface ApiColumn {
  id: string
  name: string
  statuses?: string[] | null
}

function projectIdFromUrl(page: Page): string {
  const match = page.url().match(/projects\/([0-9a-f-]{36})\//)
  assert(match, `não foi possível extrair o projectId de ${page.url()}`)
  return match![1]!
}

async function fetchItems(page: Page, projectId: string): Promise<ApiItem[]> {
  const response = await page.request.get(`${apiUrl}/api/projects/${projectId}/items?limit=100`)
  assert(response.ok(), `GET items respondeu ${response.status()}`)
  // GET /items pagina: aceita o envelope { data } e a lista pura (mesma regra do web).
  const body = (await response.json()) as ApiItem[] | { data: ApiItem[] }
  return Array.isArray(body) ? body : body.data
}

async function fetchColumns(page: Page, projectId: string): Promise<ApiColumn[]> {
  const response = await page.request.get(`${apiUrl}/api/projects/${projectId}/columns`)
  assert(response.ok(), `GET columns respondeu ${response.status()}`)
  return (await response.json()) as ApiColumn[]
}

async function addCardToFirstColumn(page: Page, title: string) {
  // Idempotente: se o card já existe (retry da jornada), não cria de novo.
  if ((await page.getByText(title, { exact: true }).count()) > 0) return

  // Fecha qualquer formulário de criação que tenha ficado aberto de um passo anterior.
  const placeholder = page.getByPlaceholder('Título do card...')
  if ((await placeholder.count()) > 0) {
    await page.keyboard.press('Escape')
    await placeholder.first().waitFor({ state: 'detached', timeout: 5_000 }).catch(() => undefined)
  }
  await page.getByRole('button', { name: 'Adicionar card' }).first().click()
  await placeholder.first().fill(title)
  await page.getByRole('button', { name: 'Adicionar', exact: true }).first().click()
  await page.getByText(title, { exact: true }).waitFor({ timeout: 15_000 })
}

function cardDragHandle(page: Page, cardTitle: string) {
  const cardText = page.getByText(cardTitle, { exact: true }).first()
  return cardText.locator('xpath=ancestor::div[.//*[@title="Arrastar card"]][1]').locator('[title="Arrastar card"] svg')
}

async function dragCard(page: Page, cardTitle: string, target: { x: number; y: number }) {
  // O grip ocupa toda a altura do card. Se a parte inferior estiver cortada
  // pelo scroll da coluna, o centro do grip fica fora da área clicável. O SVG
  // pequeno é o alvo visível do handle. Centralizá-lo evita começar no limite
  // inferior do scrollport, onde o pointer pode ser cancelado durante o drag.
  const dragHandle = cardDragHandle(page, cardTitle)
  await dragHandle.evaluate(element => element.scrollIntoView({ block: 'center', inline: 'nearest' }))
  const source = await dragHandle.boundingBox()
  assert(source, `não localizou a alça visível do card ${cardTitle}`)

  const start = { x: source!.x + source!.width / 2, y: source!.y + source!.height / 2 }
  await page.mouse.move(start.x, start.y)
  await page.waitForTimeout(120)
  await page.mouse.down()
  await page.waitForTimeout(120)
  await page.mouse.move(start.x + 14, start.y + 14, { steps: 6 })
  await page.waitForTimeout(80)
  await page.mouse.move(target.x, target.y, { steps: 30 })
  await page.waitForTimeout(120)
  await page.mouse.move(target.x, target.y + 2, { steps: 4 })
  await page.waitForTimeout(80)
  await page.mouse.up()
  await page.waitForTimeout(200)
}

/**
 * Arrasta o card até a zona de um status (coluna com vários status, modo mapeado):
 * as zonas só aparecem durante o arrasto, então o alvo é medido depois de começar.
 */
async function dragCardToStatusZone(page: Page, cardTitle: string, columnId: string, status: string) {
  const dragHandle = cardDragHandle(page, cardTitle)
  await dragHandle.evaluate(element => element.scrollIntoView({ block: 'center', inline: 'nearest' }))
  const source = await dragHandle.boundingBox()
  assert(source, `não localizou a alça visível do card ${cardTitle}`)
  const start = { x: source!.x + source!.width / 2, y: source!.y + source!.height / 2 }
  await page.mouse.move(start.x, start.y)
  await page.waitForTimeout(120)
  await page.mouse.down()
  await page.waitForTimeout(120)
  await page.mouse.move(start.x + 14, start.y + 14, { steps: 6 })
  const zone = page.locator(`[data-status-zone-column="${columnId}"][data-status-zone-status="${status}"]`).first()
  await zone.waitFor({ timeout: 10_000 })
  const box = await zone.boundingBox()
  assert(box, `zona ${status} não apareceu durante o arrasto`)
  const target = { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 }
  await page.mouse.move(target.x, target.y, { steps: 30 })
  await page.waitForTimeout(120)
  await page.mouse.move(target.x, target.y + 2, { steps: 4 })
  await page.waitForTimeout(80)
  await page.mouse.up()
  await page.waitForTimeout(200)
}

function columnContainer(page: Page, columnName: string) {
  return page.getByText(columnName, { exact: true }).first()
    .locator('xpath=ancestor::div[.//button[normalize-space()="Adicionar card"]][1]')
}

async function dragCardToColumn(page: Page, cardTitle: string, columnName: string) {
  await cardDragHandle(page, cardTitle).evaluate(element => element.scrollIntoView({ block: 'center', inline: 'nearest' }))
  const box = await columnContainer(page, columnName).boundingBox()
  assert(box, `não localizou a coluna ${columnName}`)
  await dragCard(page, cardTitle, { x: box!.x + box!.width / 2, y: box!.y + box!.height - 28 })
}

async function dragCardAboveCard(page: Page, cardTitle: string, targetTitle: string) {
  await cardDragHandle(page, cardTitle).evaluate(element => element.scrollIntoView({ block: 'center', inline: 'nearest' }))
  const target = page.getByText(targetTitle, { exact: true }).first()
  const box = await target.boundingBox()
  assert(box, `não localizou o card ${targetTitle}`)
  // Mira o centro para manter o alvo dentro da área de colisão durante o drag.
  await dragCard(page, cardTitle, { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 })
}

/**
 * Arrasta um status no editor "Colunas e status" (modo mapeado) até o contêiner de
 * destino: uma coluna (pelo id) ou o painel de não mapeados.
 */
async function dragStatusTo(page: Page, status: string, containerId: string) {
  const source = page.locator(`[data-status-card="${status}"]`)
  await source.evaluate(element => element.scrollIntoView({ block: 'center', inline: 'center' }))
  const from = await source.boundingBox()
  assert(from, `não localizou o status ${status} no editor`)
  const start = { x: from!.x + from!.width / 2, y: from!.y + from!.height / 2 }
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x + 10, start.y + 10, { steps: 5 })
  const target = page.locator(`[data-status-container="${containerId}"]`)
  const to = await target.boundingBox()
  assert(to, `não localizou o contêiner ${containerId}`)
  // Solta no fim do contêiner: o status entra depois dos que já estão lá (sem virar o padrão).
  await page.mouse.move(to!.x + to!.width / 2, to!.y + to!.height - 10, { steps: 25 })
  await page.waitForTimeout(150)
  await page.mouse.up()
  await page.waitForTimeout(150)
}

async function openSettings(page: Page) {
  await page.getByRole('link', { name: 'Configurações' }).click()
  await page.waitForURL('**/settings', { timeout: 15_000 })
}

async function createAndDeleteSquad(page: Page, squadName: string) {
  await openSettingsGroup(page, 'Pessoas')
  await page.getByPlaceholder('Nome do squad').fill(squadName)
  await page.getByRole('button', { name: 'Criar squad' }).click()
  await page.getByText(squadName, { exact: false }).first().waitFor({ timeout: 15_000 })

  const row = page.getByText(squadName, { exact: false }).first().locator('xpath=ancestor::div[contains(@class,"justify-between")][1]')
  await row.getByRole('button').last().click()
  await page.getByRole('heading', { name: `Excluir squad "${squadName}"` }).waitFor({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Confirmar' }).click()
  await waitFor(async () => (await page.getByText(squadName, { exact: false }).count()) === 0, `squad ${squadName} removido`)
}

async function deleteModule(page: Page, moduleName: string) {
  await openSettingsGroup(page, 'Planejamento e entrega')
  const row = page.getByText(moduleName, { exact: true }).first().locator('xpath=ancestor::div[contains(@class,"justify-between")][1]')
  await row.getByRole('button').last().click()

  // Módulo sem épicos é excluído direto; com épicos abre a confirmação.
  const heading = page.getByRole('heading', { name: `Excluir módulo "${moduleName}"` })
  const confirmou = await heading.waitFor({ state: 'visible', timeout: 3_000 }).then(() => true).catch(() => false)
  if (confirmou) await page.getByRole('button', { name: 'Excluir tudo' }).click()

  await waitFor(async () => (await page.getByText(moduleName, { exact: true }).count()) === 0, `módulo ${moduleName} removido`)
}

export const journeys: Journey[] = [
  {
    name: 'login autentica e chega em /projects',
    run: async page => {
      await login(page)
    },
  },
  {
    name: 'cria projeto simples pela UI',
    run: async page => {
      await createProject(page, 'Projeto E2E', 'SIMPLE')
    },
  },
  {
    name: 'abre o board do projeto',
    run: async page => {
      await openBoardOf(page, 'Projeto E2E')
    },
  },
  {
    name: 'cria cards, move entre colunas e reordena por arrastar',
    run: async page => {
      const projectId = projectIdFromUrl(page)
      await addCardToFirstColumn(page, 'Card A')
      await addCardToFirstColumn(page, 'Card B')

      const columns = await fetchColumns(page, projectId)
      const doing = columns.find(column => column.name === 'Fazendo')
      assert(doing, 'coluna Fazendo não encontrada')

      // Reordena dentro da mesma coluna: Card B passa para antes do Card A.
      await dragCardAboveCard(page, 'Card B', 'Card A')
      await waitFor(async () => {
        const items = await fetchItems(page, projectId)
        const a = items.find(item => item.title === 'Card A')
        const b = items.find(item => item.title === 'Card B')
        return Boolean(a && b && b.columnId === a.columnId && b.position < a.position)
      }, 'Card B reordenado antes do Card A no Backlog')

      // Arquivar mantém o columnId no banco; a UI envia apenas cards visíveis.
      await addCardToFirstColumn(page, 'Card arquivado')
      const archived = (await fetchItems(page, projectId)).find(item => item.title === 'Card arquivado')
      assert(archived, 'card para arquivamento não encontrado')
      const archive = await page.request.post(`${apiUrl}/api/projects/${projectId}/items/${archived.id}/archive`)
      assert(archive.ok(), `arquivamento respondeu ${archive.status()}`)
      await page.reload()
      await page.getByText('Card A', { exact: true }).waitFor()
      await waitFor(async () => {
        const items = await fetchItems(page, projectId)
        const a = items.find(item => item.title === 'Card A')
        const b = items.find(item => item.title === 'Card B')
        return Boolean(a && b && b.position < a.position)
      }, 'ordem persistida mesmo com card arquivado na coluna')

      // Move entre colunas: Card B vai para Fazendo.
      await dragCardToColumn(page, 'Card B', 'Fazendo')
      await waitFor(async () => {
        const items = await fetchItems(page, projectId)
        return items.find(item => item.title === 'Card B')?.columnId === doing!.id
      }, 'Card B persistido na coluna Fazendo')
    },
  },
  {
    // Change mapeamento-status-colunas — projeto novo nasce no modo mapeado; a coluna
    // Fazendo (Em andamento e Bloqueada) vira uma zona por status durante o arrasto.
    name: 'arrasta para a zona de status de coluna com vários status',
    run: async page => {
      const projectId = projectIdFromUrl(page)
      const doing = (await fetchColumns(page, projectId)).find(column => column.name === 'Fazendo')
      assert(doing, 'coluna Fazendo não encontrada')

      await dragCardToStatusZone(page, 'Card A', doing!.id, 'IN_PROGRESS')
      await waitFor(async () => {
        const card = (await fetchItems(page, projectId)).find(item => item.title === 'Card A')
        return card?.columnId === doing!.id && card.status === 'IN_PROGRESS'
      }, 'Card A em Fazendo com status Em andamento')

      // Mesma coluna, outra zona: troca o status sem trocar a coluna.
      await dragCardToStatusZone(page, 'Card A', doing!.id, 'BLOCKED')
      await waitFor(async () => {
        const card = (await fetchItems(page, projectId)).find(item => item.title === 'Card A')
        return card?.columnId === doing!.id && card.status === 'BLOCKED'
      }, 'Card A em Fazendo com status Bloqueada')
    },
  },
  {
    name: 'exclui coluna em Configurações sem erro',
    run: async page => {
      await deleteColumn(page, 'A Fazer')
    },
  },
  {
    name: 'mapeia status arrastando no editor Colunas e status',
    run: async page => {
      await page.goto(`${webUrl}/projects`)
      await createProject(page, 'Projeto Mapeamento E2E', 'SIMPLE')
      await openBoardOf(page, 'Projeto Mapeamento E2E')
      const projectId = projectIdFromUrl(page)
      await addCardToFirstColumn(page, 'Card Mapeamento E2E')
      const backlog = (await fetchColumns(page, projectId)).find(column => column.name === 'Backlog')
      assert(backlog, 'coluna Backlog não encontrada')
      await openSettings(page)
      await openSettingsGroup(page, 'Fluxo de trabalho')
      await page.locator('[data-column-status-board]').waitFor({ timeout: 15_000 })
      const statusesOf = async (columnId: string) => (await fetchColumns(page, projectId)).find(column => column.id === columnId)?.statuses?.join(',')

      // Coluna nova pelo editor: nasce sem status.
      let review = (await fetchColumns(page, projectId)).find(column => column.name === 'Revisão E2E')
      if (!review) {
        await page.getByRole('textbox', { name: 'Nome da coluna' }).fill('Revisão E2E')
        await page.getByRole('button', { name: 'Nova coluna' }).click()
        await waitFor(async () => Boolean(review = (await fetchColumns(page, projectId)).find(column => column.name === 'Revisão E2E')), 'coluna Revisão E2E criada')
      }
      await page.locator(`[data-status-container="${review!.id}"]`).waitFor({ timeout: 10_000 })

      // Como no Jira, soltar grava na hora: Em homologação no Backlog alerta (categorias
      // misturadas), mas não bloqueia.
      await dragStatusTo(page, 'IN_HOMOLOGATION', backlog!.id)
      await page.locator('[data-mapping-warning="MIXED_CATEGORY"]').first().waitFor({ timeout: 10_000 })
      await waitFor(async () => await statusesOf(backlog!.id) === 'NOT_STARTED,IN_HOMOLOGATION', 'Backlog gravado com Não iniciada e Em homologação')

      // Levar ao painel de não mapeados também grava; "Desfazer" devolve o status à coluna.
      await dragStatusTo(page, 'CANCELLED', '__unmapped__')
      await page.locator('[data-mapping-warning="UNMAPPED_STATUS"]').first().waitFor({ timeout: 10_000 })
      await waitFor(async () => !(await fetchColumns(page, projectId)).some(column => column.statuses?.includes('CANCELLED')), 'Cancelada sem coluna')
      await page.getByRole('button', { name: 'Desfazer' }).click()
      await waitFor(async () => (await fetchColumns(page, projectId)).some(column => column.statuses?.includes('CANCELLED')), 'Cancelada de volta à coluna')

      // Status levado à coluna nova: o board (aberto logo em seguida, sem recarregar a
      // página) já aceita o card nela, com o status mapeado.
      await dragStatusTo(page, 'PLANNED', review!.id)
      await waitFor(async () => await statusesOf(review!.id) === 'PLANNED', 'Revisão E2E gravada com Planejada')
      // Navegação dentro do app (sem recarregar), para usar o cache do board.
      await page.evaluate(path => { history.pushState({}, '', path); dispatchEvent(new PopStateEvent('popstate')) }, `/projects/${projectId}/board`)
      await page.waitForURL('**/board', { timeout: 15_000 })
      await page.getByText('Revisão E2E', { exact: true }).first().waitFor({ timeout: 15_000 })
      // Com a 6ª coluna, o board passa da largura padrão (1280 px): a janela fica larga o
      // bastante para origem e destino caberem juntos, sem depender da rolagem no arrasto.
      const viewport = page.viewportSize()
      await page.setViewportSize({ width: 2400, height: viewport?.height ?? 720 })
      try {
        const card = (await fetchItems(page, projectId)).find(item => item.title === 'Card Mapeamento E2E')
        assert(card, 'card Card Mapeamento E2E não encontrado')
        if (card!.columnId !== review!.id) await dragCardToColumn(page, 'Card Mapeamento E2E', 'Revisão E2E')
        await waitFor(async () => {
          const saved = (await fetchItems(page, projectId)).find(item => item.id === card!.id)
          return saved?.columnId === review!.id && saved?.status === 'PLANNED'
        }, 'card na coluna Revisão E2E com status Planejada')
      } finally {
        if (viewport) await page.setViewportSize(viewport)
      }
    },
  },
  {
    name: 'converte projeto clássico para colunas e status e volta ao clássico',
    run: async page => {
      const name = 'Projeto Clássico E2E'
      const listed = await page.request.get(`${apiUrl}/api/projects`)
      assert(listed.ok(), `GET projects respondeu ${listed.status()}`)
      let projectId = ((await listed.json()) as Array<{ id: string; name: string }>).find(project => project.name === name)?.id
      if (!projectId) {
        // Projetos novos nascem mapeados: o clássico (como os anteriores ao mapeamento) é pedido explicitamente.
        const created = await page.request.post(`${apiUrl}/api/projects`, { data: { name, boardMode: 'SIMPLE', statusMappingMode: 'LEGACY' } })
        assert(created.ok(), `POST projects respondeu ${created.status()}`)
        projectId = ((await created.json()) as { id: string }).id
      }
      const mode = async () => ((await (await page.request.get(`${apiUrl}/api/projects/${projectId}`)).json()) as { statusMappingMode: string }).statusMappingMode
      // Retry da jornada: a tentativa anterior pode ter deixado o projeto convertido.
      if (await mode() === 'MAPPED') assert((await page.request.post(`${apiUrl}/api/projects/${projectId}/columns/status-mapping/revert`)).ok(), 'volta ao clássico antes do retry')
      const testando = (await fetchColumns(page, projectId!)).find(column => column.name === 'Testando')
      assert(testando, 'coluna Testando não encontrada')
      let card = (await fetchItems(page, projectId!)).find(item => item.title === 'Card Testando E2E')
      if (!card) {
        const created = await page.request.post(`${apiUrl}/api/projects/${projectId}/items`, { data: { type: 'TASK', title: 'Card Testando E2E', columnId: testando!.id } })
        assert(created.ok(), `POST items respondeu ${created.status()}`)
        card = (await fetchItems(page, projectId!)).find(item => item.title === 'Card Testando E2E')
      }
      assert(card?.columnId === testando!.id, 'card criado em Testando')

      await page.goto(`${webUrl}/projects/${projectId}/settings#fluxo`)
      await page.getByRole('main').getByRole('heading', { level: 2, name: 'Fluxo de trabalho', exact: true }).waitFor({ timeout: 15_000 })
      await page.getByRole('button', { name: 'Converter para colunas e status' }).click()
      // Prévia: "A Testar" e "Testando" têm o mesmo status; ele fica na primeira e "Testando" fica sem status.
      const dialog = page.getByRole('dialog', { name: 'Converter para colunas e status' })
      const testandoRow = dialog.locator('[data-conversion-column="Testando"]')
      await testandoRow.waitFor({ timeout: 15_000 })
      assert((await testandoRow.textContent())?.includes('sem status'), 'Testando sem status na prévia')
      await dialog.getByRole('button', { name: 'Converter', exact: true }).click()
      await page.locator('[data-column-status-board]').waitFor({ timeout: 15_000 })
      await waitFor(async () => await mode() === 'MAPPED', 'projeto convertido para MAPPED')
      // Nenhum card muda de lugar com a conversão.
      const converted = (await fetchItems(page, projectId!)).find(item => item.id === card!.id)
      assert(converted?.columnId === testando!.id, 'card continua em Testando depois da conversão')
      assert((await fetchColumns(page, projectId!)).find(column => column.id === testando!.id)?.statuses?.length === 0, 'Testando gravada sem status')

      await page.getByRole('button', { name: 'Voltar ao modo clássico' }).click()
      await page.getByRole('button', { name: 'Confirmar' }).click()
      await page.locator('[data-legacy-mapping-notice]').waitFor({ timeout: 15_000 })
      await waitFor(async () => await mode() === 'LEGACY', 'projeto de volta ao modo clássico')
      const reverted = (await fetchItems(page, projectId!)).find(item => item.id === card!.id)
      assert(reverted?.columnId === testando!.id, 'card continua em Testando depois da volta ao clássico')
    },
  },
  {
    name: 'cria e exclui módulo e squad em Configurações',
    run: async page => {
      await page.goto(`${webUrl}/projects`)
      await createProject(page, 'Projeto Hierárquico E2E')
      await openBoardOf(page, 'Projeto Hierárquico E2E')
      await createModule(page, 'Módulo E2E')
      await openSettings(page)
      await deleteModule(page, 'Módulo E2E')
      await createAndDeleteSquad(page, 'Squad E2E')
    },
  },
  {
    name: 'busca, arquiva e restaura projeto pela listagem',
    run: async page => {
      // Retry da jornada: um projeto pode ter ficado arquivado numa tentativa anterior.
      const archivedResponse = await page.request.get(`${apiUrl}/api/projects?includeArchived=true`)
      if (archivedResponse.ok()) {
        const archived = (await archivedResponse.json()) as Array<{ id: string; name: string; isArchived: boolean }>
        for (const project of archived.filter(entry => entry.isArchived && entry.name === 'Projeto Arquivável E2E')) {
          await page.request.post(`${apiUrl}/api/projects/${project.id}/unarchive`)
        }
      }

      await page.goto(`${webUrl}/projects`)
      await createProject(page, 'Projeto Arquivável E2E', 'SIMPLE')

      const archivedHeading = page.getByRole('heading', { name: 'Projeto Arquivável E2E', level: 3, exact: true })
      const activeHeading = page.getByRole('heading', { name: 'Projeto E2E', level: 3, exact: true })

      // Busca local filtra os cards pelo nome, sem recarregar a página.
      const busca = page.getByLabel('Buscar projetos')
      await busca.fill('Arquivável')
      await archivedHeading.waitFor({ timeout: 15_000 })
      assert((await activeHeading.count()) === 0, 'busca não removeu os projetos sem correspondência')
      await busca.fill('')
      await activeHeading.waitFor({ timeout: 15_000 })

      // Arquivar pela listagem remove o card e o mantém em "Ver arquivados".
      // O card do projeto também é `role="button"`; `exact` isola o botão interno.
      await page.getByRole('button', { name: 'Arquivar projeto Projeto Arquivável E2E', exact: true }).click()
      await page.getByRole('button', { name: 'Arquivar', exact: true }).click()
      await archivedHeading.waitFor({ state: 'detached', timeout: 15_000 })

      await page.getByRole('button', { name: 'Ver arquivados', exact: true }).click()
      await archivedHeading.waitFor({ timeout: 15_000 })
      assert((await activeHeading.count()) === 0, 'visualização de arquivados misturou projetos ativos')

      // Restaurar devolve o projeto à listagem padrão.
      await page.getByRole('button', { name: 'Restaurar projeto Projeto Arquivável E2E', exact: true }).click()
      await page.getByRole('button', { name: 'Ver ativos', exact: true }).click()
      await archivedHeading.waitFor({ timeout: 15_000 })
    },
  },
  {
    name: 'membro sem permissão é bloqueado pela API de administração',
    run: async page => {
      await logout(page)
      await login(page, member)
      const response = await page.request.get(`${apiUrl}/api/users`)
      assert(response.status() === 403, `esperava 403 para membro, recebeu ${response.status()}`)
    },
  },
  {
    name: 'Azy Agent responde de forma determinística',
    run: async page => {
      await logout(page)
      await login(page, admin)
      // Card T16 — abre o board para publicar a fotografia do contexto da tela.
      await openBoardOf(page, 'Projeto E2E')
      await page.getByRole('button', { name: 'Abrir Azy Agent' }).click()
      // Sem filtro nenhum, o escopo interpretado declara que a ação vale para todos.
      await page.getByText(/todos os cards \(sem filtro\)/).first().waitFor({ timeout: 15_000 })
      await page.getByRole('textbox', { name: 'Mensagem para o Azy Agent' }).fill('Olá, agente de teste')
      await page.getByRole('button', { name: 'Enviar mensagem' }).click()
      await page.getByText('Resposta determinística do agente de teste.').waitFor({ timeout: 30_000 })
    },
  },
  // Garante os fluxos da grade da árvore que só existiam em teste de componente:
  // filtro pelo cabeçalho persistido, arquivamento em cascata que realmente
  // persiste e desfazer que restaura depois de recarregar.
  {
    name: 'árvore: filtro por cabeçalho, cascata de arquivamento e desfazer',
    run: async page => {
      await page.goto(`${webUrl}/projects`)
      await createProject(page, 'Projeto Grade E2E', 'HIERARCHICAL')
      await openBoardOf(page, 'Projeto Grade E2E')
      const projectId = projectIdFromUrl(page)

      const moduleResponse = await page.request.post(`${apiUrl}/api/projects/${projectId}/modules`, { data: { name: 'Módulo Grade E2E' } })
      assert(moduleResponse.ok(), `módulo respondeu ${moduleResponse.status()}`)
      const module = (await moduleResponse.json()) as { id: string }
      const epicResponse = await page.request.post(`${apiUrl}/api/projects/${projectId}/items`, { data: { type: 'EPIC', title: 'Épico Grade E2E', moduleId: module.id } })
      assert(epicResponse.ok(), `épico respondeu ${epicResponse.status()}`)
      const epic = (await epicResponse.json()) as { id: string }
      const storyResponse = await page.request.post(`${apiUrl}/api/projects/${projectId}/items`, { data: { type: 'STORY', title: 'História Grade E2E', parentId: epic.id } })
      assert(storyResponse.ok(), `história respondeu ${storyResponse.status()}`)
      const story = (await storyResponse.json()) as { id: string }
      const doneResponse = await page.request.post(`${apiUrl}/api/projects/${projectId}/items`, { data: { type: 'TASK', title: 'Task concluída E2E', parentId: story.id } })
      const openResponse = await page.request.post(`${apiUrl}/api/projects/${projectId}/items`, { data: { type: 'TASK', title: 'Task aberta E2E', parentId: story.id } })
      assert(doneResponse.ok() && openResponse.ok(), 'criação das tasks falhou')
      const done = (await doneResponse.json()) as { id: string }
      const donePatch = await page.request.patch(`${apiUrl}/api/projects/${projectId}/items/${done.id}`, { data: { status: 'DONE' } })
      assert(donePatch.ok(), `PATCH de status respondeu ${donePatch.status()}`)

      await page.reload()
      await page.getByRole('button', { name: 'Árvore' }).click()
      await page.getByRole('button', { name: 'Expandir tudo' }).click()
      await page.getByText('História Grade E2E', { exact: true }).waitFor({ timeout: 15_000 })
      await page.getByText('Task aberta E2E', { exact: true }).waitFor({ timeout: 15_000 })

      // Filtro do cabeçalho: só a concluída fica; limpar devolve a outra.
      await page.getByRole('button', { name: 'Filtrar Status' }).click()
      await page.getByRole('checkbox', { name: 'Concluída' }).click()
      await page.getByText('Task aberta E2E', { exact: true }).waitFor({ state: 'detached', timeout: 15_000 })
      await page.getByText('Task concluída E2E', { exact: true }).waitFor({ timeout: 15_000 })
      await page.getByRole('button', { name: 'Limpar filtros' }).click()
      await page.getByText('Task aberta E2E', { exact: true }).waitFor({ timeout: 15_000 })

      // Persistência do filtro: recarrega, volta à árvore e o recorte continua.
      await page.getByRole('button', { name: 'Filtrar Status' }).click()
      await page.getByRole('checkbox', { name: 'Concluída' }).click()
      await page.reload()
      await page.getByRole('button', { name: 'Árvore' }).click()
      await page.getByRole('button', { name: 'Limpar filtros' }).waitFor({ timeout: 15_000 })
      await page.getByRole('button', { name: 'Expandir tudo' }).click()
      await page.getByText('Task concluída E2E', { exact: true }).waitFor({ timeout: 15_000 })
      assert((await page.getByText('Task aberta E2E', { exact: true }).count()) === 0, 'filtro de status não persistiu após recarregar')
      await page.getByRole('button', { name: 'Limpar filtros' }).click()
      await page.getByText('Task aberta E2E', { exact: true }).waitFor({ timeout: 15_000 })

      // Cascata: arquiva a história (com as duas tasks) e desfaz pelo toast.
      await page.getByRole('button', { name: 'Arquivar História Grade E2E', exact: true }).click()
      await page.getByRole('button', { name: 'Arquivar item', exact: true }).click()
      await page.getByText('História Grade E2E', { exact: true }).waitFor({ state: 'detached', timeout: 15_000 })
      assert((await page.getByText('Task concluída E2E', { exact: true }).count()) === 0, 'descendentes não sumiram da grade')

      await page.getByRole('button', { name: 'Desfazer' }).click()
      await page.getByText('História Grade E2E', { exact: true }).waitFor({ timeout: 15_000 })

      // A restauração precisa sobreviver ao reload (persistida no servidor).
      await page.reload()
      await page.getByRole('button', { name: 'Árvore' }).click()
      await page.getByRole('button', { name: 'Expandir tudo' }).click()
      await page.getByText('História Grade E2E', { exact: true }).waitFor({ timeout: 15_000 })
      await page.getByText('Task concluída E2E', { exact: true }).waitFor({ timeout: 15_000 })
    },
  },
]
