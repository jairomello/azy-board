## Purpose

Definir os requisitos da capacidade card management.

## Requirements

### Requirement: CRUD completo de cards (tasks folha)

O sistema SHALL permitir criar, visualizar, editar e excluir cards. Apenas tasks folha (sem filhos) são exibidas como cards móveis no Kanban. Campos: título, descrição (markdown), labels, prioridade (LOW | MEDIUM | HIGH | CRITICAL), responsável, **responsável externo (`assigneeLabel`)**, story pai, tags, pontos (inteiro, opcional), status, sprint, versão, centro de custo, datas de início/fim, **datas realizadas (`actualStartDate`/`actualDueDate`)**, **referência externa informativa (`externalSource`/`externalRef`)** e os campos opcionais de aparência `icon` (nome no catálogo de ícones) e `color` (hex da paleta). A visualização e edição de TASK/BUG SHALL usar um modal amplo e responsivo com cabeçalho contextual, navegação entre Detalhes, Subtasks, Checklists e Histórico, conteúdo principal e painel de propriedades.

A criação SHALL ignorar o status enviado e NÃO SHALL aceitar `blockedReason`; status e bloqueio são aplicados por atualização posterior. Em projeto `LEGACY` a criação SHALL continuar gravando `NOT_STARTED`; em projeto `MAPPED` a criação SHALL gravar o status padrão da coluna de destino (sem coluna informada, a coluna mapeada para `NOT_STARTED`), e coluna sem status SHALL recusar a criação com `COLUMN_WITHOUT_STATUS`.

#### Scenario: Abrir edição de card
- **WHEN** membro clica em um card de TASK ou BUG
- **THEN** sistema abre o modal amplo sobre o board, mostra o contexto do item no cabeçalho, mantém propriedades acessíveis no painel e inicia em Detalhes

#### Scenario: Visualizar descrição e propriedades
- **WHEN** usuário abre Detalhes
- **THEN** descrição rica e campos de relacionamento ficam na área principal, enquanto status, responsável, prioridade, planejamento, datas realizadas e informações ficam no painel de propriedades sem alterar seus valores

#### Scenario: Alternar áreas sem perder edição
- **WHEN** usuário edita um campo, alterna para Subtasks, Checklists ou Histórico e retorna a Detalhes
- **THEN** valor não salvo permanece no estado local da modal e pode ser salvo posteriormente

#### Scenario: Editar card
- **WHEN** membro edita campos do card e confirma em Salvar alterações
- **THEN** alterações são enviadas pelo contrato de atualização existente, o modal fecha após sucesso e mudanças são propagadas em tempo real para todos os usuários no board

#### Scenario: Cancelar edição
- **WHEN** usuário clica em Cancelar, no X, no backdrop ou pressiona Escape
- **THEN** modal fecha sem persistir alterações locais, respeitando o fechamento do nível superior quando houver modal filha

#### Scenario: Responsividade do modal
- **WHEN** usuário abre o modal em viewport desktop ou mobile
- **THEN** desktop mostra conteúdo e propriedades em duas áreas; mobile empilha ou colapsa essas áreas, mantém ações acessíveis e não exige rolagem horizontal

#### Scenario: Preservar recursos relacionados
- **WHEN** usuário abre Subtasks, Checklists ou Histórico
- **THEN** sistema mantém as listas, contagens, estados vazios, ações de criação/edição e APIs existentes, sem bloquear o salvamento dos campos principais quando uma consulta auxiliar falha

#### Scenario: Exclusão de card
- **WHEN** membro com perfil MEMBER ou superior exclui card
- **THEN** card é removido do board e do banco; se a task excluída era o último filho de uma task pai, a task pai volta a ser folha e reaparece no Kanban

#### Scenario: Editar aparência do card
- **WHEN** membro altera ícone ou cor do card
- **THEN** a alteração é persistida e refletida no board, na árvore e nas listagens

#### Scenario: Criação em coluna de projeto mapeado
- **WHEN** membro cria um card na coluna "Fazendo" de um projeto `MAPPED`
- **THEN** o card nasce com o status padrão da coluna (`IN_PROGRESS`), coerente com a coluna

### Requirement: Breadcrumb dinâmico exibido no card
O sistema SHALL exibir em cada card o caminho hierárquico completo acima do título, entre a linha de topo e o título: `Projeto > Módulo > Épico > Story > Task Pai > ... > Task Atual`.

#### Scenario: Breadcrumb truncado por espaço
- **WHEN** breadcrumb completo ultrapassa o espaço disponível no card
- **THEN** caminho é exibido truncado com reticências no meio (ex: `Projeto > Módulo > ... > Task Atual`)

#### Scenario: Hover expande breadcrumb completo
- **WHEN** usuário passa o mouse sobre o breadcrumb truncado
- **THEN** tooltip ou popover exibe o caminho completo com links clicáveis para cada nível

---

### Requirement: Tags no card
O sistema SHALL exibir as tags associadas ao card como chips coloridos e permitir adicionar ou remover tags diretamente no card ou no modal de edição.

#### Scenario: Chips de tags no card
- **WHEN** card possui tags associadas
- **THEN** chips com nome e cor das tags são exibidos no card (área de rodapé ou abaixo do breadcrumb)

#### Scenario: Adicionar tag ao card via modal
- **WHEN** membro abre modal de edição e seleciona tags do catálogo do projeto
- **THEN** tags são adicionadas ao card e chips aparecem imediatamente

---

### Requirement: Movimentação de cards por drag-and-drop (apenas tasks folha)
O sistema SHALL permitir arrastar apenas cards de tasks folha entre colunas. O status SHALL ser atualizado automaticamente conforme o mapeamento da coluna destino: em projeto `LEGACY`, o status base da coluna; em projeto `MAPPED`, o status da zona escolhida, o status atual quando a coluna o aceita ou o status padrão da coluna.

#### Scenario: Mover card folha para outra coluna
- **WHEN** usuário arrasta um card de task folha para nova coluna num projeto `LEGACY`
- **THEN** card muda de coluna, status é atualizado para o status base da coluna destino, e todos os participantes veem a mudança em tempo real

#### Scenario: Task pai bloqueada para drag-and-drop
- **WHEN** usuário tenta arrastar card de task pai (com filhos)
- **THEN** sistema bloqueia o drag e exibe tooltip "Esta task possui subtasks — mova as subtasks individualmente"

#### Scenario: Mover para coluna com vários status
- **WHEN** num projeto `MAPPED` usuário arrasta um card para a zona "Bloqueada" da coluna "Fazendo"
- **THEN** o card muda de coluna com status `BLOCKED`, e todos os participantes veem a mudança em tempo real

### Requirement: Sistema de claim de tasks
O sistema SHALL permitir que um usuário (humano ou agente de IA) reivindique uma task folha para si. O claim SHALL definir o status `IN_PROGRESS`; em `LEGACY`, a coluna SHALL ser a primeira com `baseStatus` `IN_PROGRESS`, e em `MAPPED`, a coluna SHALL ser a única que aceita `IN_PROGRESS`. Ao liberar o claim, `LEGACY` SHALL aplicar o `baseStatus` da coluna atual (ou `NOT_STARTED` se não houver coluna); `MAPPED` SHALL manter o status atual quando aceito pela coluna atual, ou aplicar o status padrão dessa coluna.

#### Scenario: Claim de task disponível
- **WHEN** usuário ou agente faz claim de task com status `NOT_STARTED` num projeto `MAPPED`
- **THEN** task é atribuída ao claimante, muda para `IN_PROGRESS` e para a coluna mapeada para esse status, e o card mostra o responsável

#### Scenario: Claim de task no modo clássico
- **WHEN** usuário ou agente faz claim de task com status `NOT_STARTED` num projeto `LEGACY`
- **THEN** task é atribuída ao claimante, muda para `IN_PROGRESS` e para a primeira coluna cujo status base é `IN_PROGRESS`

#### Scenario: Tentativa de claim em task já atribuída
- **WHEN** segundo usuário tenta fazer claim de task já atribuída
- **THEN** sistema retorna erro 409 com informação de quem está com a task

#### Scenario: Release de claim
- **WHEN** responsável libera o claim da task num projeto `LEGACY`
- **THEN** responsável é removido e o status passa a ser o status base da coluna atual, ou `NOT_STARTED` se não houver coluna

#### Scenario: Release mantém status aceito no modo mapeado
- **WHEN** responsável libera uma task `BLOCKED` na coluna "Fazendo", que aceita `IN_PROGRESS` e `BLOCKED`
- **THEN** responsável é removido e a task permanece `BLOCKED` na mesma coluna

---

### Requirement: Toggle de visibilidade de subtasks no Kanban
O sistema SHALL oferecer um toggle no board para exibir ou ocultar subtasks com comportamento correto da Leaf Rule.

#### Scenario: Toggle desativado (padrão) — sem subtasks
- **WHEN** toggle "Mostrar subtasks" está desativado (estado padrão)
- **THEN** board exibe apenas tasks do primeiro nível — tasks que NÃO possuem `parentId` — independente de terem filhos ou não; subtasks ficam ocultas

#### Scenario: Toggle ativado — apenas tasks folha (Leaf Rule)
- **WHEN** usuário ativa o toggle "Mostrar subtasks"
- **THEN** board aplica a Leaf Rule e exibe apenas tasks folha (tasks que não são `parentId` de nenhuma outra task carregada); tasks pai com subtasks ficam ocultas e apenas suas folhas aparecem

#### Scenario: Frase de aviso removida dos cards
- **WHEN** qualquer card é exibido no board
- **THEN** a frase "Esta task possui subtasks — mova as subtasks individualmente" NÃO aparece visível ao usuário; o bloqueio de drag em tasks pai é silencioso (cursor not-allowed sem texto)

---

### Requirement: Status base das tasks
O sistema SHALL manter os status `NOT_STARTED`, `PLANNED`, `IN_PROGRESS`, `IN_HOMOLOGATION`, `BLOCKED`, `DONE` e `CANCELLED`. Em `LEGACY`, o status do card SHALL acompanhar o `baseStatus` da coluna em que está, inclusive em movimentação e liberação de atribuição. Em `MAPPED`, operações que criam, movem ou atualizam um card SHALL respeitar os status aceitos pela coluna; `baseStatus` SHALL ser o status padrão, e movimentação ou liberação SHALL preservar outro status aceito quando aplicável. Cards preexistentes que não correspondam ao mapeamento, inclusive após conversão, PODEM permanecer na coluna atual com alerta até serem reconciliados por uma alteração de status ou mapeamento.

#### Scenario: Task bloqueada
- **WHEN** membro marca task como BLOCKED
- **THEN** card exibe indicador visual de bloqueio e pode receber descrição do bloqueio

#### Scenario: Task cancelada
- **WHEN** admin cancela task
- **THEN** card fica visível no board com indicador de cancelado e não pode receber novas atribuições

#### Scenario: Task planejada
- **WHEN** task está numa coluna `LEGACY` com status base `PLANNED` ou numa coluna `MAPPED` que aceita `PLANNED`
- **THEN** a task expõe `status = PLANNED`, editável apenas por movimentação de coluna ou por atualização explícita, e aparece nos filtros de status como "Planejada"

#### Scenario: Liberar task preserva o status da coluna
- **WHEN** task em projeto `LEGACY`, numa coluna com status base `PLANNED` ou `IN_PROGRESS`, tem a atribuição liberada
- **THEN** o status permanece o da coluna atual e apenas responsável e vínculo de API key são removidos

#### Scenario: Status não padrão aceito numa coluna mapeada
- **WHEN** task com status `BLOCKED` está numa coluna `MAPPED` que aceita `IN_PROGRESS` e `BLOCKED`
- **THEN** a coluna tem `IN_PROGRESS` como status padrão, mas a task permanece `BLOCKED` ao ser movida para essa mesma coluna ou ao liberar a atribuição

#### Scenario: Task em homologação
- **WHEN** task está em coluna com status base `IN_HOMOLOGATION`
- **THEN** a task expõe `status = IN_HOMOLOGATION`, aparece como "Em homologação" no card, na grade e nos filtros, e não é contada como concluída

#### Scenario: Homologação não é conclusão
- **WHEN** o avanço do projeto é calculado com cards em coluna `IN_HOMOLOGATION`
- **THEN** esses cards valem o peso da coluna (no máximo 90) e não 100, e a proporção de conclusão não os inclui

### Requirement: Pontuação no card
O sistema SHALL exibir o campo de pontos no card e no modal de edição. Pontos são opcionais (nullable). Para tasks folha, o valor é editável diretamente. Para tasks pai, o valor exibido é a soma calculada (somente leitura).

#### Scenario: Editar pontos de task folha
- **WHEN** membro edita o campo de pontos no modal do card
- **THEN** valor é salvo e a soma de pontos dos ancestrais é atualizada em tempo real

#### Scenario: Pontos de task pai são somente leitura
- **WHEN** usuário tenta editar o campo de pontos de uma task pai
- **THEN** campo está desabilitado com tooltip indicando que o valor é calculado a partir das subtasks

#### Scenario: Pontos exibidos no card
- **WHEN** card com pontos atribuídos é exibido no Kanban
- **THEN** badge com o valor de pontos é exibido no card (ex: "5 pts")

---

### Requirement: Proteção anti-IDOR em cards
O sistema SHALL verificar server-side se o usuário tem membership no projeto do card antes de retornar ou modificar qualquer dado.

#### Scenario: Acesso a card de projeto não autorizado
- **WHEN** usuário tenta acessar card via API com ID manipulado sem ter membership no projeto
- **THEN** sistema retorna 404 sem revelar existência do recurso

---

### Requirement: Persistência do autor na criação de tasks
O sistema SHALL capturar e persistir o `author_id` no momento da criação de qualquer task, utilizando o identificador do usuário ou agente autenticado extraído do middleware.

#### Scenario: author_id preenchido automaticamente na criação
- **WHEN** `POST /projects/:id/tasks` é chamado com payload válido
- **THEN** backend preenche `author_id` com o `userId` do JWT (ou `agentId` da API Key) antes de inserir no banco, sem exigir o campo no body da requisição

#### Scenario: author_id não pode ser alterado via PATCH
- **WHEN** `PATCH /projects/:projectId/tasks/:taskId` inclui `author_id` no body
- **THEN** campo `author_id` é silenciosamente ignorado na atualização (não retorna erro, mas não altera o valor)

---

### Requirement: Geração de log automático ao atualizar task
O sistema SHALL gerar um log automático sempre que campos relevantes de uma task forem alterados via API.

#### Scenario: Log automático gerado em PATCH de task
- **WHEN** `PATCH /projects/:projectId/tasks/:taskId` altera título, descrição, prioridade, responsável, tags, pontos ou datas
- **THEN** registro em `task_logs` é criado com `type = 'auto'`, `author_id` do solicitante, `activity` descrevendo mudanças (campos alterados com valor anterior → novo)

#### Scenario: PATCH sem alteração real não gera log
- **WHEN** `PATCH` é chamado com payload idêntico ao estado atual da task
- **THEN** nenhum log é gerado

---

### Requirement: Geração de log automático ao mover task de coluna
O sistema SHALL gerar um log automático quando uma task é movida para outra coluna, seja via drag-and-drop ou API direta.

#### Scenario: Log de movimentação gerado
- **WHEN** status/coluna de uma task é alterado (via `PATCH` ou endpoint de movimentação)
- **THEN** log automático é criado com `activity = "Movido de '[Nome Coluna Origem]' para '[Nome Coluna Destino]'"`

### Requirement: Exibição do sequenceCode no card do Kanban
O sistema SHALL exibir o `sequenceCode` do item no card do Kanban, na linha de topo ao lado do ícone do item. Quando o item não possuir `sequenceCode`, o sistema SHALL NOT exibir conteúdo substituto (como UUID truncado), mantendo o alinhamento da linha de topo.

#### Scenario: Card com sequenceCode exibe o código
- **WHEN** card possui `sequenceCode` não nulo (ex: "T3")
- **THEN** o código é exibido na linha de topo, ao lado do ícone do item, sem exibir UUID truncado

#### Scenario: Card sem sequenceCode não exibe conteúdo substituto
- **WHEN** card possui `sequenceCode` nulo
- **THEN** o card não exibe UUID truncado nem marcador no lugar do código, e o alinhamento do topo é preservado

#### Scenario: Código atualizado em tempo real
- **WHEN** um item tem seu `sequenceCode` alterado via API
- **THEN** o card no Kanban atualiza o código exibido via WebSocket broadcast

### Requirement: Responsável externo e datas realizadas

O sistema SHALL permitir registrar um responsável externo em texto livre (`assigneeLabel`) sem criar conta de usuário, e SHALL permitir registrar datas realizadas separadas das datas previstas. O `assigneeLabel` NÃO SHALL substituir `assigneeId`: quando houver usuário, o usuário é o responsável; o label é informação complementar.

#### Scenario: Responsável externo
- **WHEN** um membro informa `assigneeLabel: "Infra Vivo"` em um item sem usuário responsável
- **THEN** o card mostra o label como responsável e o item continua sem `assigneeId`

#### Scenario: Datas realizadas
- **WHEN** um membro informa `actualStartDate` e `actualDueDate`
- **THEN** os dois valores são persistidos e exibidos separadamente das datas previstas

#### Scenario: Datas realizadas incoerentes
- **WHEN** um membro informa uma data final realizada anterior à inicial realizada
- **THEN** o sistema recusa com erro de validação e não persiste o par incoerente

### Requirement: Status e coluna coerentes na edição do card
Em projeto `LEGACY`, ao atualizar o `status` de um item móvel (`TASK`, `BUG`, `STORY` ou `EXTERNAL`) sem
informar `columnId`, o sistema SHALL posicionar o card na primeira coluna, na ordem do
fluxo, cujo `baseStatus` corresponde ao novo status. Ao atualizar `columnId`, o `status`
SHALL assumir o `baseStatus` da coluna. Quando os dois campos vierem juntos, a coluna SHALL
prevalecer sobre o status. Status sem coluna correspondente (`PLANNED`, `BLOCKED`,
`CANCELLED`) SHALL NOT reposicionar o card. Itens não móveis (`EPIC`) SHALL NOT ter a coluna
alterada por edição de status. A edição pela modal do card, pela grade da árvore, por REST
e por MCP SHALL produzir o mesmo resultado.

Em projeto `MAPPED`, o status SHALL levar o card à coluna única mapeada para ele; se a coluna
atual já aceita o status, o card SHALL ficar onde está; status sem coluna SHALL manter o card
na coluna atual, com alerta no card. Coluna informada SHALL aplicar o status pedido quando a
coluna o aceita (senão recusar com `STATUS_NOT_IN_COLUMN`), o status atual quando aceito ou o
status padrão da coluna; coluna sem status SHALL recusar com `COLUMN_WITHOUT_STATUS`. A
edição em lote (`update_items`/`batch_move`) SHALL seguir a mesma regra.

#### Scenario: Status em andamento pela grade
- **WHEN** um card no Backlog tem o status alterado para `IN_PROGRESS`
- **THEN** o card passa para a primeira coluna com status base `IN_PROGRESS` e aparece nela no Kanban

#### Scenario: Status não iniciado
- **WHEN** um card com status `IN_PROGRESS` tem o status alterado para `NOT_STARTED`
- **THEN** o card passa para a primeira coluna com status base `NOT_STARTED`

#### Scenario: Coluna alterada sem status
- **WHEN** a atualização informa apenas uma coluna de status base `DONE`
- **THEN** o card passa para essa coluna e seu status assume `DONE`

#### Scenario: Status e coluna juntos
- **WHEN** a atualização informa uma coluna `DONE` e um status diferente
- **THEN** o card fica na coluna informada e o status assume `DONE`

#### Scenario: Status sem coluna correspondente
- **WHEN** o status é alterado para `BLOCKED`, `PLANNED` ou `CANCELLED`, que não possuem coluna
- **THEN** o card permanece na coluna atual e não desaparece do quadro

#### Scenario: Item não móvel
- **WHEN** o status de um `EPIC` é atualizado
- **THEN** a coluna do épico não é alterada

#### Scenario: Já coerente
- **WHEN** o status informado já corresponde ao status base da coluna atual
- **THEN** a coluna e a posição do card não mudam

#### Scenario: Mesmo resultado em qualquer caminho
- **WHEN** a edição parte da modal, da grade, do REST ou do MCP
- **THEN** status e coluna permanecem coerentes da mesma forma

#### Scenario: Homologação leva à coluna mapeada
- **WHEN** num projeto `MAPPED` um card no Backlog tem o status alterado para `IN_HOMOLOGATION`
- **THEN** o card passa para a coluna que tem `IN_HOMOLOGATION` no mapeamento, e não fica no Backlog

#### Scenario: Status aceito pela coluna atual
- **WHEN** num projeto `MAPPED` um card em "Fazendo" (`IN_PROGRESS` e `BLOCKED`) passa a `BLOCKED`
- **THEN** o card permanece em "Fazendo" com status `BLOCKED`

#### Scenario: Status sem coluna no modo mapeado
- **WHEN** num projeto `MAPPED` o status do card não está mapeado em nenhuma coluna
- **THEN** o card permanece na coluna atual, continua visível e exibe o alerta de status sem coluna

### Requirement: Catálogo completo de status na edição do card

A modal de edição de card SHALL oferecer todos os status base editáveis —
`NOT_STARTED`, `PLANNED`, `IN_PROGRESS`, `IN_HOMOLOGATION`, `BLOCKED`, `DONE` e
`CANCELLED` — na ordem do fluxo, com o status atual selecionado. `ARCHIVED` SHALL
NOT ser oferecido: arquivamento é ciclo de vida, não etapa escolhível. O rótulo
de cada status SHALL vir do catálogo comum de traduções (`common:status.*`), e o
mesmo rótulo SHALL ser usado no chip do cabeçalho da modal e no painel de
subtasks.

#### Scenario: Seletor lista os sete status
- **WHEN** o usuário abre as propriedades de uma Task ou Bug
- **THEN** o campo Status lista Não iniciada, Planejada, Em andamento, Em homologação, Bloqueada, Concluída e Cancelada, com o valor atual selecionado
- **AND** Arquivada não aparece entre as opções

#### Scenario: Status de homologação selecionável
- **WHEN** o projeto possui coluna com status base `IN_HOMOLOGATION` e o usuário abre a modal de um card
- **THEN** o campo Status oferece Em homologação e o salvamento persiste `IN_HOMOLOGATION`

#### Scenario: Cabeçalho não rotula Planejada nem Homologação como Cancelada
- **WHEN** o card está em `PLANNED` ou `IN_HOMOLOGATION`
- **THEN** o chip do cabeçalho exibe Planejada ou Em homologação, nunca Cancelada

#### Scenario: Subtask usa o mesmo rótulo
- **WHEN** o painel de subtasks exibe um filho em `IN_HOMOLOGATION` ou `PLANNED`
- **THEN** o badge do filho mostra o rótulo traduzido, não o código do status

#### Scenario: Rótulo traduzido nos três idiomas
- **WHEN** o idioma da interface é pt-BR, en ou es
- **THEN** cada um dos sete status tem rótulo próprio no idioma ativo
