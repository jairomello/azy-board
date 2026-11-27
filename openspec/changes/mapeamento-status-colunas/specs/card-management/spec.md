## MODIFIED Requirements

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

### Requirement: Movimentação de cards por drag-and-drop (apenas tasks folha)
O sistema SHALL permitir arrastar apenas cards de tasks folha entre colunas. O status SHALL ser atualizado automaticamente conforme o mapeamento da coluna destino: em projeto `LEGACY`, o status base da coluna; em projeto `MAPPED`, o status da zona escolhida, o status atual quando a coluna o aceita ou o status padrão da coluna.

#### Scenario: Mover card folha para outra coluna
- **WHEN** usuário arrasta card de task folha para nova coluna
- **THEN** card muda de coluna, status é atualizado para o status base da coluna destino, e todos os participantes veem a mudança em tempo real

#### Scenario: Task pai bloqueada para drag-and-drop
- **WHEN** usuário tenta arrastar card de task pai (com filhos)
- **THEN** sistema bloqueia o drag e exibe tooltip "Esta task possui subtasks — mova as subtasks individualmente"

#### Scenario: Mover para coluna com vários status
- **WHEN** num projeto `MAPPED` usuário arrasta um card para a zona "Bloqueada" da coluna "Fazendo"
- **THEN** o card muda de coluna com status `BLOCKED`, e todos os participantes veem a mudança em tempo real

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
