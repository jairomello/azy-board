# Changelog

All notable changes to Azy Board are documented in this file.

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
Versioning: Semantic Versioning before the BSL change date (2032-04-26).

---

## [Unreleased]

### Fixed

- **Admin → Usuários deixa de voltar para a primeira página logo depois de
  avançar.** O debounce da busca rodava também na montagem da tela e, ao vencer,
  voltava para a página 1 mesmo sem a busca ter mudado; um clique em Próximo
  dentro dessa janela era desfeito. Agora só um termo novo volta para a primeira
  página. Era a causa da falha intermitente de `admin-users-list.test.tsx` no CI
  da main.
- **Modal do card lista os sete status e deixa de rotular Planejada e Em
  homologação como Cancelada.** O seletor de Status era um array fixo com cinco
  valores, embora o domínio e as colunas trabalhem com sete; o chip do cabeçalho
  caía no último ramo do ternário e exibia "Cancelada" para `PLANNED` e
  `IN_HOMOLOGATION`, e o painel de subtasks mostrava o código cru. Agora um
  catálogo único (`lib/taskStatus.ts`) fornece as sete opções na ordem do fluxo e
  o rótulo traduzido (`common:status.*`), usado na modal, no cabeçalho e nos
  filhos; `ARCHIVED` continua fora do seletor.

- **Arraste no Kanban unificado acerta a coluna depois da rolagem horizontal.**
  A prévia media colunas e cards só na largada; quando o auto-scroll do dnd-kit
  rolava a faixa até a última etapa, a vaga era calculada com a geometria velha,
  aparecia fora da tela e a soltura podia persistir a coluna errada — no fluxo de
  sete colunas, mover para Concluídas parecia "não arrastar". O arraste agora
  guarda a rolagem inicial dos containers (canvas e faixa de cada lane), reprojeta
  o ponteiro pela rolagem acumulada e recalcula a prévia no evento `scroll`,
  inclusive quando o usuário solta sem mover o ponteiro de novo.

- **Aba aberta em build substituído deixa de quebrar com "Erro de
  renderização".** Depois de um deploy, o bundle em memória pedia chunks com hash
  antigo; o nginx respondia o `index.html` com `text/html` e o navegador recusava
  o módulo por verificação estrita de MIME. Agora o nginx devolve 404 real para
  asset ausente, mantém cache longo nos assets com hash e exige revalidação do
  `index.html`. No web, falha de chunk dispara uma recarga única (com trava
  contra loop), o boundary explica que a versão mudou e oferece recarga de
  verdade, e um aviso não bloqueante aparece quando a API publica uma versão
  nova — inclusive ao voltar o foco para a aba depois de muito tempo.

- **Etiquetas do card em uma única linha, com truncamento e resumo `+N`.**
  Tags com nome composto (`Entrega 02/12`, `Jornada 1`) quebravam dentro da
  pílula e desalinhavam status e tipo. As tags agora ocupam uma faixa própria,
  com altura fixa, no máximo duas visíveis e o restante em `+N`; status e tipo
  ficam em outra faixa, sem competir por largura. As pílulas usam fundo tênue e
  ponto colorido para manter a cor da tag sem dominar o card.
- **Card pode mostrar até três barras de progresso, e o checklist deixa de
  alterar o progresso principal.** A barra principal volta a refletir apenas
  status, coluna e peso manual da coluna. Card com checklist ganha uma barra
  própria (agregando todos os checklists, ao lado de `12/20`), e card com
  subtasks ganha uma terceira barra com a média de avanço dos filhos diretos.
  Cada barra tem cor, estilo e nome acessível próprios.
- **Opções de Status do painel Filtros alinhadas ao quebrar linha.** O rótulo
  `STATUS` dividia o contêiner com os checkboxes, então `Concluída`/`Cancelada`
  caíam na segunda linha com recuo diferente do início da primeira. As opções
  passam a quebrar dentro de um contêiner próprio, alinhado sob a primeira opção;
  Tipo e Tags recebem o mesmo tratamento.
- **Percentual de avanço passa a respeitar o status e a ignorar cancelados (B19).**
  O avanço de cada card vinha só da coluna: card concluído parado no Backlog
  valia 0% e o T189, em homologação na coluna Backlog, também. Cancelados
  entravam como 0% na árvore, nas lanes e no card, mas o dashboard os excluía.
  Agora o status define a faixa e a coluna refina (`DONE` = 100 em qualquer
  coluna; `IN_PROGRESS`/`IN_HOMOLOGATION` fora da coluna compatível usam a
  primeira coluna do status), `CANCELLED`/`ARCHIVED` ficam fora do avanço e da
  conclusão, e Stories/Epics sem filhos contam como folhas (`EXTERNAL` segue à
  parte). Árvore, board, sprint, dashboard e listagem de projetos usam a mesma
  função de domínio; o agrupador é a média das folhas, ponderada pelo número de
  itens. No projeto NT-VIVO-IAjuda Campo o avanço passa de 47% para 69%.
- **Status do card visível no Board e no Kanban unificado (B19).** O card só
  indicava o status pela cor da faixa lateral. Agora mostra o status em texto ao
  lado do tipo e, quando ele não combina com a coluna (ex.: "Concluída" parada no
  Backlog), a etiqueta fica em âmbar com a dica "Status diferente da coluna".
- **Card em andamento deixa de aparecer no Backlog.** Editar o status pela modal
  do card, pela grade da árvore ou por MCP gravava `status` sem tocar em
  `columnId`; o Kanban, que posiciona pela coluna, continuava mostrando o card na
  etapa antiga (caso do T230 no projeto NT-VIVO-IAjuda Campo). O servidor passou
  a reconciliar os dois campos: `status` sem coluna move o card para a primeira
  coluna compatível, `columnId` faz o status assumir o `baseStatus` da coluna e,
  quando os dois vêm juntos, a coluna prevalece. Status sem coluna correspondente
  (`PLANNED`, `BLOCKED`, `CANCELLED`) mantém o card onde está.
- **Listagem e ordenação de pessoas volta a funcionar no SQLite do macOS.** A
  dobra de acentos usava `replace()` aninhado em mais de 60 níveis; builds do
  SQLite com limite de profundidade menor estouravam o parser ("parser stack
  overflow"). A conexão SQLite agora registra `azy_fold_name` — a mesma dobra em
  JS usada no termo de busca — e o adapter ordena/filtra pela função. O
  PostgreSQL mantém a expressão SQL compartilhada.
- **Arquivar uma atividade da grade agora a remove da Tree View na hora e pode
  ser desfeito.** O arquivamento atualizava só o cache do Kanban (`allItems`),
  mas a grade lê `/items/tree` com chave por filtro. A linha continuava visível
  até um refetch manual. O fluxo passou a invalidar a árvore junto com o board, e
  falha de releitura não transforma um arquivamento bem-sucedido em erro. O
  toast de sucesso agora traz **Desfazer**, que restaura o item e refaz board e
  árvore, com uma janela de 7 segundos. O envio de arquivamento passou a incluir
  `confirm: true` depois da confirmação da tela — antes, itens com filhos
  recebiam só o aviso de cascata do servidor e **não eram arquivados de fato**,
  embora o toast dissesse o contrário.

- **Controles de coluna da árvore não vazam sobre os popovers do shell.** O
  `+` e o menu de inserção de coluna usavam `z-20`/`z-30` e, por estarem depois
  no DOM, pintavam acima do painel de Filtros (`z-20` da command bar). Os
  controles da grade passaram para `z-10`, mantendo a ordem conteúdo < command
  bar < header < sidebar < modais.
- **Rótulo de status unificado em pt-BR.** O filtro exibia "Em andamento"
  (`board:statusInProgress`) enquanto a coluna Status da árvore e o dashboard
  exibiam "Em progresso" (`common:status.IN_PROGRESS`). Eram o mesmo valor
  `IN_PROGRESS`; o texto agora é "Em andamento" em todos os pontos, com teste de
  paridade entre os namespaces e os três idiomas.
- **Filtros da Tree View deixam de divergir do Kanban.** A grade da árvore só
  enviava módulo, responsável, sprint e tags para `GET /items/tree`; status,
  prioridade, versão, autor, centro de custo, tipo, squad e última alteração
  ficavam restritos ao kanban, então filtrar por "Em andamento" ainda listava
  cards concluídos e não iniciados. A árvore agora aplica a mesma fonte única de
  motivos de população do board (`populationFilterReasons`) às folhas e omite
  ramos sem nenhum card no recorte, mantendo apenas os grupos que levam a itens
  correspondentes.
- **Atualização dos metadados do tracker passa a persistir no ADVANCED.** O
  update do adapter PostgreSQL usava um mapa de campos próprio que não incluía
  `externalSource`, `externalRef`, `assigneeLabel`, `actualStartDate` e
  `actualDueDate`; o `PATCH` respondia 200, mas descartava esses campos. O update
  agora usa o mesmo mapa do INSERT e a paridade SQLite/PostgreSQL cobre a
  atualização e a releitura dos cinco campos.
- **Reordenar cards na mesma coluna não falha mais no perfil ADVANCED.** O
  `PATCH /projects/:id/items/reorder` chamava `items.reorderItems`, que no
  adapter PostgreSQL ainda era um stub `NOT_IMPLEMENTED` e respondia 500 — a tela
  desfazia o arraste e exibia "Movimento recusado: a ordem e a coluna anteriores
  foram mantidas". A operação agora grava as posições na mesma transação nos dois
  dialectos, com paridade coberta por teste.
- **Agregados de mutação deixam de responder 500 no perfil ADVANCED.** O adapter
  PostgreSQL ainda tinha stubs `NOT_IMPLEMENTED` para arquivar/desarquivar card,
  excluir projeto, excluir módulo e converter o modo do board. As cinco operações
  foram implementadas com a mesma semântica do SQLite (eventos de analytics,
  limpeza de anexos em outbox, `LEAF_CHANGED` de pais externos e paridade de
  hierarquia), cobertas por testes de paridade.

### Added

- **Controles de exibição com paridade entre as visualizações.** O painel
  **Opções** passou a estar disponível também na árvore e no Kanban unificado,
  mostrando só o que tem efeito na visão atual. No **Unificado**, ficaram
  disponíveis **Mostrar subtasks** e **Histórias como cards**; na **Árvore**,
  **Ocultar épicos vazios** e **Ocultar histórias vazias** — este último passou a
  ser aplicado de fato na grade, podando histórias sem filhos visíveis antes dos
  épicos. **Recalcular datas** e **Exportar dados** ficaram acessíveis nas três
  visões; o caminho crítico continua exclusivo do Kanban, onde há destaque.
- **Kanban unificado: uma terceira visualização para todo o recorte.** O seletor
  do board passou a oferecer **Board**, **Unificado** e **Árvore**. O `Board`
  continua exatamente como antes, com lanes de módulo, épico e história; o
  `Unificado` mostra todos os cards que passam pelos filtros em uma única faixa
  de colunas, com a contagem somando o recorte e o contexto de origem no
  breadcrumb do card. No `Unificado`, os controles de abas, expandir/recolher e
  ocultar lanes vazias somem, **Adicionar card** abre a criação contextual com a
  coluna escolhida e o arraste, a ordenação e o caminho crítico seguem iguais. A
  ordenação por posição ganhou desempate por código e título para cards de
  histórias diferentes que compartilham a mesma coluna.
- **Barras de progresso renovadas no Board e nos projetos.** Os cards do Kanban
  trocaram o traço fino por uma barra com trilho arredondado, marcas de 25/50/75%
  e preenchimento em gradiente derivado dos tokens do tema, com estado de
  concluído e respeito a `prefers-reduced-motion`. A tela de Projetos passou a
  exibir o progresso geral de cada projeto — percentual de avanço no fluxo e
  contagem `x/y entregas` — calculado no servidor em uma agregação em massa e
  igual ao indicador do Dashboard/Board. Projeto sem folhas mostra `0/0`; falha
  de agregação mostra “Progresso indisponível” sem inventar percentual.
- **Exportação de cards em CSV e XLSX com mapeamento de campos.** A command bar
  do board ganhou "Exportar dados", com modo bruto (todas as colunas técnicas) e
  modo dinâmico, em que a pessoa escolhe origem, nome e tipo de cada coluna do
  arquivo. A exportação respeita os filtros ativos e exclui arquivados por
  padrão. Mapeamentos podem ser salvos por projeto e reutilizados; nomes são
  únicos no projeto e a gestão exige papel MEMBER ou superior.
- **Status base Planejado (`PLANNED`).** Colunas com esse status exibem
  "Planejada" no card, na grade e nos filtros, distinguindo o trabalho já
  priorizado do backlog não priorizado. O status entra no filtro, na distribuição
  do dashboard, na consulta de lacunas e no carry-over de sprint, vale peso de
  avanço 0 e é elegível na seleção de próximo card pelo agente.
- **Status base Em homologação (`IN_HOMOLOGATION`).** A entrega pronta para
  aceite pode ter coluna própria entre o fluxo e as concluídas. O status aparece
  no card, na grade e nos filtros, participa de WIP e aging, compõe a faixa de
  avanço (no máximo 90) e não é contado como concluído.
- **Mover itens entre pais e editar pelo ícone de tipo na Tree View.** Arrastar
  uma linha sobre outra muda o pai respeitando a hierarquia (épico → módulo,
  história → épico, task/bug/external → história/task/bug); o módulo acompanha o
  destino e a API revalida ciclos. O ícone de tipo da linha passou a abrir a
  modal de edição, sem expandir o nó.
- **Limpar filtros fica visível assim que há filtro aplicado.** Além do botão
  dentro do popover de filtros, a command bar passa a exibir um "Limpar" com o
  contador ao lado do botão de filtros. A contagem e o "Limpar" usam a mesma
  função (`countActiveBoardFilters`/`clearBoardFilters`), então `updatedWithin`
  também é limpo e as preferências de exibição (subtarefas, formato de histórias
  e abas de módulo) são preservadas.
- **Filtro direto no cabeçalho da coluna da grade (Tree View).** Status (com
  múltipla seleção em OR, igual ao board), responsável, prioridade, sprint,
  versão e centro de custo ganharam um ícone de filtro no cabeçalho, com popover
  ancorado na coluna, estado ativo destacado e opção "Todos" para limpar. Os
  valores viajam no mesmo `BoardFilterState`, então valem para Kanban, Tree View,
  chips e exportação.
- **Criar atividade abaixo da linha na Tree View.** Ao encostar o mouse na base
  de uma linha, aparece uma guia horizontal discreta com um único "+" no nível
  hierárquico do próximo item — módulo → épico, épico → história, história →
  task/bug — e, em task/bug, um segundo alvo pequeno para Bug (o "+" cria um
  irmão sob o mesmo pai). Sem pílula nem rótulos em repouso; o tipo é explicado
  pelo tooltip acessível, o contêiner é expandido antes de abrir a modal e o
  clique reaproveita a criação existente com `parentId`/`moduleId` corretos. A
  criação de épico também revalida board e árvore (antes ela persistia no
  módulo, mas a grade não era atualizada).
- **Status múltiplo no filtro do board.** O filtro de status deixou de ser uma
  seleção única e passou a usar checkboxes, combinando os valores marcados com
  OR (`status=IN_PROGRESS,DONE`). A regra vale para Kanban, Tree View, chips de
  filtros ativos, exportação e snapshot do agente.
- **Metadados de rastreio do tracker.** O item passa a ter chave externa
  informativa (`externalSource`/`externalRef`), responsável externo
  (`assigneeLabel`) e datas realizadas (`actualStartDate`, `actualDueDate`).
  A chave externa não é única e não há upsert nem filtro por ela nesta versão.
  A criação continua forçando `NOT_STARTED` e não aceita `blockedReason`; a
  carga faz uma segunda passada de `PATCH` para aplicar status, bloqueio e
  demais metadados. Os campos são expostos em REST, MCP (`update_item`,
  `update_items`, `list_tasks`) e na modal/card.
- **Colunas de acompanhamento na grade da árvore.** A tree view passa a
  oferecer as colunas "Início realizado", "Fim realizado", "Responsável
  externo" e "Chave externa" no seletor de colunas. As datas realizadas são
  editáveis inline; o responsável externo e a chave são exibidos em modo
  leitura.
- **Listagem de usuários com busca, filtro e paginação.** A administração de
  usuários ordena por nome (com dobra de acentos), busca por nome/e-mail e filtra
  por grupo no servidor, com páginas de 25/50/100. `GET /users` passa a devolver
  o envelope `{ data, page, limit, total, hasMore }` em vez da lista inteira.
- **Redefinição de senha pelo ROOT na administração de usuários.** A tela de
  usuários ganhou a ação "Redefinir senha" (visível apenas para ROOT), que gera
  uma senha temporária no servidor e a exibe uma única vez para entrega ao
  usuário. A rota `POST /users/:userId/reset-password` é restrita a ROOT,
  escopada ao tenant e indisponível quando o login é delegado ao provedor
  integrado.
- Novo tipo de item **dependência externa** (`EXTERNAL`), card folha com código
  de sequência `X` e rótulos PT-BR "Dep. Externa" / EN "Ext. Dependence",
  usado para registrar trabalho de terceiros que destrava o projeto.
- **Dependências cross-project (T50):** o alvo de uma dependência pode estar em
  outro projeto acessível do mesmo tenant, com anti-IDOR (projetos restritos e
  ocultos respeitados) e ciclos validados sobre as arestas dos projetos
  envolvidos. Payloads de item expõem `projectId`/`projectName` do alvo.
- **Replanejamento explícito de datas (T48):** ação `POST /schedule/recalculate`
  propaga início/fim dos itens não concluídos conforme FS/SS/SF/FF e retardo,
  no estilo MS Project (item com duas datas = duração fixa; com uma = marco;
  concluídos ficam pinados; cross-project fica fora do recálculo local).
- **Caminho crítico (T49):** `GET /schedule/critical-path` calcula a cadeia de
  maior duração; toggle no menu de opções do board destaca os cards críticos.
- **Tools MCP para dependências (T52):** `list_item_dependencies`,
  `create_item_dependency`, `update_item_dependency` e `delete_item_dependency`
  no catálogo compartilhado (leitura `VIEWER`, escrita `MEMBER`).
- **Login integrado opcional (T45):** provedor escolhido na instalação
  (`AZYBOARD_AUTH_PROVIDER` = `LOCAL`/`MICROSOFT`/`GOOGLE`), tela de login
  adaptada, OAuth/OIDC com PKCE e verificação RS256 da JWKS, vínculo por
  e-mail canônico sem auto-provisionamento e desativação do login por senha
  fora do modo local.

### Changed

- `list_tasks` agora retorna payload leve paginado por padrão (`limit=50`, sem descrições completas) e aceita projeção declarativa com `fields`.
- Respostas de atualização separam identidade, mudanças aplicadas e resumo agregado.

### Fixed

- **Azy Agent: `get_screen_overview` com `scope=SCREEN` não falha mais o run
  inteiro.** Em board sem filtro de população (`scope.mode = ALL`) o snapshot não
  carrega IDs, e a ferramenta lançava `SCREEN_CONTEXT_REQUIRED`, tratado como erro
  terminal pelo harness. Agora `scope=SCREEN` sem snapshot reflete o estado atual
  do banco (conforme a spec `agent-screen-overview`) e o harness devolve o erro ao
  modelo como recuperável, para ele repetir com `scope=PROJECT`.

### Added

- Dashboard gerencial por projeto com dez blocos, filtros independentes, histórico parcial de burnup/aging, ciclos de sprint e horas registradas.
- Suporte a projetos nos modos `HIERARCHICAL` e `SIMPLE`, incluindo conversão
  transacional, história fixa no modo simples e preservação dos cards.
- Autorização MCP herdada do Owner da API Key, com grupos globais, escopo por
  tenant/projeto, políticas por ferramenta e proteção contra escalada.
- Barras de progresso e percentuais na Tree View para items folha e agrupadores,
  com agregação bottom-up e exclusão de itens arquivados.
- Ações de criação contextual para módulos, épicos, histórias, tasks e bugs na
  Tree View, além de edição completa dos itens diretamente por linha.

### Changed

- Documentação de permissões, modos de Board, testes e configuração MCP
  atualizada para refletir o comportamento atual.
- Respostas de erro HTTP, MCP e Azy Agent normalizadas no envelope
  `{ error: { code, message, retryable, details } }`.
- Clientes web e MCP atualizados para consumir o contrato de erro aninhado.
- Schemas MCP de objetos aninhados agora exigem apenas campos realmente obrigatórios;
  `update_checklist` e `update_item_log` também expõem seus formatos próprios de
  `changes`.

---

## [0.5.0] - 2026-04-27 — Card Actions & Visual Redesign

### Added

- **Cascade delete**: `DELETE /items/:id` now removes all descendants
  (subtasks, checklists, checklist items, attachments, tags) in a single
  atomic transaction via BFS traversal. Previously blocked on items with
  children.
- **Delete button on cards**: `Trash2` icon appears on card hover; requires
  `window.confirm` before execution. Only rendered for ADMIN and MEMBER roles.
- **`childrenCount` field**: API listing endpoint returns direct child count
  per item without an extra query (computed from already-loaded parent ID set).
- **Children indicator in card footer**: `GitBranch` icon + count shown on
  cards that have subtasks, with native tooltip showing "N subtasks".
- **Blocked card info box**: `ItemModal` displays a blue info box when the
  opened item has subtasks, explaining the Leaf Rule and why the card cannot
  be dragged manually.
- **Lucide React icons on action buttons**: `Trash2`, `GitBranch`, `Info`,
  `Plus`, `Check`, `X`, `Layers`, `BookOpen`, `CheckSquare`, `Bug`, `Pencil`
  — all imported individually (tree-shaken). No new dependency required;
  `lucide-react` was already installed.
- **Filled button styles across the application**: toolbar creation buttons
  (Novo Épico, Nova História, Nova Task, Novo Bug) converted from outline to
  solid fill with distinct colour semantics (amber, violet, blue, red).
  `ItemModal` and `AddCardForm` buttons updated to match.
- **OpenSpec capabilities registered**: `card-delete-action`,
  `blocked-card-info-box`, `card-footer-children-indicator`,
  `button-visual-redesign`.

### Changed

- `CardData` interface gains optional `childrenCount?: number`.
- `Card` interface in `@azy-board/types` gains `childrenCount: number`; `toCard`
  maps it with a `?? 0` default.
- `DELETE /items/:id` response changes from `{ ok: true }` to
  `{ deleted: number }`.

### Security

- Cascade delete applies `tenantId` filter at every BFS level; cross-tenant
  item IDs cannot be injected through the `parentId` chain.

---

## [0.4.0] - 2026-04-27 — Card Checklists

### Added

- Checklist support inside items: named checklists with ordered checklist
  items, checked state, and position management.
- `GET /items/:id/checklists` returns checklists with their items.
- `POST /items/:id/checklists`, `PATCH /checklists/:id`,
  `DELETE /checklists/:id` for checklist lifecycle.
- Checklist item endpoints: `POST`, `PATCH`, `DELETE` under
  `/checklists/:checklistId/items/:itemId`.
- `ChecklistSection` component in `ItemModal` with inline editing, reordering,
  and check/uncheck interactions.
- Checklist progress indicator on Kanban cards: fraction `checked/total` and
  a thin progress bar; turns green when complete.
- WebSocket event `CHECKLIST_UPDATED` broadcasts progress changes in real time.
- MCP tool `update_checklist_item` for agent-driven checklist management.
- Drizzle migration `0001_card-checklists.sql` for `checklists` and
  `checklist_items` tables with cascade foreign keys.

---

## [0.3.0] - 2026-04-26 — Board v2: Filters, Members, and Rich Story Editor

### Added

- **Board filters**: filter panel with module, sprint, assignee, item type,
  and tag selectors; filters apply client-side without additional API calls.
- **Project members panel**: list project members with roles; ADMIN can change
  roles inline.
- **Sprint management**: create, activate, and complete sprints; assign items
  to sprints; filter board by sprint.
- **Story rich editor**: Tiptap-based rich text editor for STORY description,
  persona, goal, benefit, acceptance criteria, and notes fields (`StoryModal`).
- **Tag management UI**: create, rename, and recolour tags via the tag selector
  popover; tags are per-project with tenant isolation.
- **Card type badges**: distinct colour-coded badges (EPIC amber, STORY violet,
  TASK blue, BUG red) in card footer.
- **Story virtual cards**: toggle to render STORY items as non-draggable cards
  in the first board column for cross-team visibility.
- **Column drag-and-drop reordering**: columns within a board can be reordered
  via drag handle.
- **i18n**: full internationalisation support (pt-BR, en, es) via i18next with
  language selector in the header.
- **Dark mode**: Tailwind `darkMode: 'class'`, theme toggle component, CSS
  variables for all colours, persisted per-user preference.

### Changed

- `GET /items` accepts `moduleId`, `sprintId`, `assigneeId`, and `type`
  query parameters.
- Board swimlane layout groups cards by EPIC ancestry path.

---

## [0.2.0] - 2026-04-26 — Board UX Foundations

### Added

- **Epic and Story modals**: create and edit EPICs (with module assignment)
  and STORYs (with EPIC parent) via dedicated modals.
- **Inline card title editing**: double-click on a card title to edit in place.
- **Card detail modal** (`ItemModal`): edit type, status, priority, assignee,
  points, dates, parent story, tags, and description; add subtasks inline.
- **Ancestry breadcrumb on cards**: compact `›`-separated breadcrumb rendered
  inside each card with full path on hover via a portal tooltip.
- **Orphan swimlane**: cards without an EPIC ancestor rendered in a dedicated
  "Sem épico" swimlane.
- **Collapsible swimlanes**: per-EPIC swimlanes collapse to save vertical space;
  state preserved in component memory.
- **Tree view**: hierarchical tree page alongside the Kanban view, toggled from
  the header, showing EPICs → STORYs → TASKs/BUGs.
- **WebSocket realtime sync**: `CARD_MOVED`, `ITEM_CREATED`, `ITEM_UPDATED`,
  `ITEM_DELETED`, `SUBTASK_CREATED`, `TASK_CLAIMED` events propagate to all
  connected clients via Bun native WebSocket.
- **Add card inline form**: per-column quick-add form at the bottom of each
  column with title input and type selector.
- **Vertical card reordering**: drag-and-drop within a column with
  optimistic updates and server-side persistence.
- **User avatar** component with AI badge for agent assignees.

### Changed

- `isLeaf` is now computed server-side from the full item set per request
  rather than client-only.
- `ancestryPath` stored as denormalised JSON for O(1) breadcrumb rendering.

---

## [0.1.0] - 2026-04-25 — Project Ignition

### Added

- Monorepo workspace structure: `apps/api`, `apps/web`, `apps/mcp`,
  `packages/types`.
- **Unified item model**: single `items` table with `type` discriminant
  (`EPIC`, `STORY`, `TASK`, `BUG`) and self-referential `parentId` hierarchy.
- **Multi-tenant architecture**: `tenant_id` on all business entities;
  middleware resolves `tenantId` from JWT (users) or API key (agents); CLI
  provisioning only.
- **JWT authentication**: `HS256` cookie-based sessions (`HttpOnly`, `Secure`,
  `SameSite=Strict`).
- **RBAC**: `ADMIN`, `MEMBER`, `VIEWER` roles enforced server-side on every
  route.
- **Kanban board**: `DndContext` with `@dnd-kit/sortable`; drag-and-drop card
  movement between columns calling `PATCH /items/:id/move`.
- **Columns**: create, rename, delete, reorder with position persistence.
- **Modules**: project sub-groups for organising EPICs.
- **MCP server**: initial `@modelcontextprotocol/sdk` integration; `get_board`
  and `list_items` tools.
- **Shadow Markdown endpoint**: `GET /projects/:id/board.md` returns a
  deterministic Markdown projection of the board state for AI consumption.
- **Drizzle ORM + SQLite**: schema-first migrations; production path targets
  PostgreSQL via adapter swap at `apps/api/src/db/index.ts`.
- **File attachments**: upload and serve project-scoped files with tenant
  membership validation.
- **OpenSpec workflow**: spec-driven change management with `proposal.md`,
  `design.md`, `specs/`, and `tasks.md` per change; archive on completion.
- Core documentation: `LICENSE` (BSL 1.1), `README.md`, `CONTRIBUTING.md`,
  `CHANGELOG.md`, `SECURITY_CHECKLIST.md`.

[Unreleased]: https://github.com/jairo-mello/azy-board/compare/v0.5.0...HEAD
[0.5.0]: https://github.com/jairo-mello/azy-board/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/jairo-mello/azy-board/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/jairo-mello/azy-board/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/jairo-mello/azy-board/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/jairo-mello/azy-board/releases/tag/v0.1.0
