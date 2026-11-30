# board-status-mapping Specification

## Purpose
TBD - created by archiving change mapeamento-status-colunas. Update Purpose after archive.

## Requirements

### Requirement: Categorias fixas dos status
Cada um dos 7 status do produto SHALL pertencer a uma categoria fixa, como as categorias To Do / In Progress / Done do Jira: `TODO` (A fazer: `NOT_STARTED`, `PLANNED`), `IN_PROGRESS` (Em andamento: `IN_PROGRESS`, `IN_HOMOLOGATION`, `BLOCKED`) e `DONE` (Concluído: `DONE`, `CANCELLED`). A regra SHALL ficar em um único módulo de domínio (`packages/domain/src/statusMapping.ts`) usado por API, web e MCP. A interface SHALL usar cinza, azul e verde para as três categorias.

#### Scenario: Homologação é Em andamento
- **WHEN** o sistema consulta a categoria de `IN_HOMOLOGATION`
- **THEN** a categoria é `IN_PROGRESS`, e não `TODO` nem `DONE`

#### Scenario: Cancelado é Concluído
- **WHEN** o sistema consulta a categoria de `CANCELLED`
- **THEN** a categoria é `DONE`

### Requirement: Modo de mapeamento por projeto sem afetar projetos existentes
Cada projeto SHALL ter `statusMappingMode` `LEGACY` ou `MAPPED`. A migração SHALL ser aditiva: projetos existentes SHALL ficar em `LEGACY`, com colunas sem lista de status, e nada SHALL mudar na apresentação, na posição ou no status dos cards deles. Projetos criados sem indicação SHALL nascer em `MAPPED`. A conversão de um projeto existente para `MAPPED` NÃO faz parte desta capacidade.

#### Scenario: Projeto existente após a migração
- **WHEN** a migração é aplicada numa base com projetos
- **THEN** todos ficam em `LEGACY`, as colunas mantêm só o status base e o board de cada um aparece igual a antes

#### Scenario: Gravar mapeamento em projeto clássico
- **WHEN** admin tenta gravar um mapeamento em projeto `LEGACY`
- **THEN** o sistema recusa com `STATUS_MAPPING_LEGACY` e não altera colunas nem cards

### Requirement: Mapeamento de status para colunas
No modo `MAPPED`, cada coluna SHALL agrupar uma lista de status (`statuses`), cujo primeiro elemento é o status padrão e espelha `baseStatus`. Cada status SHALL ficar em no máximo uma coluna. Uma coluna PODE ficar sem status; nesse caso ela NÃO SHALL receber cards. O admin SHALL gravar o mapeamento inteiro de uma vez por `PUT /projects/:id/columns/status-mapping`, e a gravação SHALL, na mesma transação, atualizar as colunas e realocar para a coluna mapeada os cards cujo status passou a ter outra coluna. Cards cujo status ficou sem coluna SHALL permanecer onde estão. `GET /projects/:id/columns` SHALL devolver `statuses` (nulo nas colunas clássicas).

#### Scenario: Status em duas colunas
- **WHEN** o mapeamento enviado coloca o mesmo status em duas colunas
- **THEN** o sistema recusa com `INVALID_STATUS_MAPPING` e o erro `DUPLICATED_STATUS`, sem gravar nada

#### Scenario: Realocação ao gravar
- **WHEN** admin move `IN_HOMOLOGATION` de "Em homologação" para "Fazendo" e grava
- **THEN** os cards em homologação passam para "Fazendo" na mesma transação e a resposta informa quantos foram realocados

#### Scenario: Coluna sem status recusa cards
- **WHEN** um card é movido ou criado numa coluna sem status
- **THEN** o sistema recusa com `COLUMN_WITHOUT_STATUS`

### Requirement: Diagnóstico com alertas que não bloqueiam
O sistema SHALL diagnosticar o mapeamento com alertas que não bloqueiam a gravação: `MIXED_CATEGORY` (coluna com status de categorias diferentes), `CATEGORY_ORDER` (coluna cuja categoria, a do status padrão, está à direita de uma coluna de categoria mais avançada; a ordem esperada é A fazer, Em andamento e Concluído, da esquerda para a direita, como o Jira presume), `UNMAPPED_STATUS` (status sem coluna, com a contagem de cards) e `EMPTY_COLUMN` (coluna sem status). `POST /projects/:id/columns/status-mapping/preview` SHALL devolver erros, alertas e cards a realocar sem gravar. Status fora do catálogo e status em duas colunas SHALL ser erros que bloqueiam.

#### Scenario: Em homologação no Backlog
- **WHEN** admin coloca `IN_HOMOLOGATION` na coluna Backlog junto de `NOT_STARTED`
- **THEN** a prévia e a tela mostram o alerta `MIXED_CATEGORY` para o Backlog, e o mapeamento é gravado mesmo assim

#### Scenario: Mapeamento padrão coerente
- **WHEN** o diagnóstico roda nas 5 colunas padrão de um projeto novo
- **THEN** não há alertas e os 7 status estão mapeados

### Requirement: Editor "Colunas e status" nas configurações do projeto
No modo `MAPPED`, as configurações do projeto SHALL ter um único editor "Colunas e status", no lugar da lista de colunas, para que colunas e status não sejam editados em duas telas. O editor SHALL mostrar, como no Jira, o painel "Status não mapeados" à esquerda e as colunas na ordem do board, com os status em cartões coloridos pela categoria. O admin SHALL arrastar um status (ponteiro ou teclado) entre colunas e o painel de não mapeados; um status levado a uma coluna sai de onde estava, e o primeiro status de cada coluna é o padrão (pode ser reordenado pelo arrasto ou pela ação "tornar padrão"). No mesmo editor, o admin SHALL criar coluna (só com o nome; ela nasce sem status), renomear, excluir e ajustar o peso; essas ações gravam na hora. Como no Jira, cada soltura de status (e cada "tornar padrão") SHALL gravar o mapeamento na hora, sem botão de salvar, e o editor SHALL oferecer "Desfazer", que grava o mapeamento anterior; se a gravação falhar, o editor SHALL voltar ao mapeamento do servidor e mostrar o erro. Uma mudança de colunas que chega enquanto a gravação está em andamento SHALL ser conciliada sem desfazer o que foi movido. Os alertas SHALL ser calculados ao vivo com a mesma função do servidor e não bloqueiam a gravação. Depois de mudar colunas ou o mapeamento nas configurações, o board SHALL mostrar as colunas e zonas novas ao ser aberto, sem esperar a validade do cache. No modo `LEGACY`, a seção "Colunas" SHALL continuar como antes e apenas informar que o projeto usa o modo clássico, sem editor de mapeamento.

#### Scenario: Arrastar status para outra coluna
- **WHEN** admin arrasta "Em homologação" para a coluna Backlog
- **THEN** o status sai da coluna anterior, entra no Backlog, o mapeamento é gravado e o editor mostra o alerta de categorias misturadas

#### Scenario: Status levado ao painel de não mapeados
- **WHEN** admin arrasta um status para "Status não mapeados"
- **THEN** o status sai de todas as colunas e o editor mostra o alerta de status sem coluna

#### Scenario: Desfazer a última mudança
- **WHEN** admin solta um status e seleciona "Desfazer"
- **THEN** o mapeamento anterior é gravado de novo e os cards realocados voltam à coluna do status

#### Scenario: Coluna nova recebe status e o board a usa
- **WHEN** admin cria uma coluna, arrasta um status para ela e abre o board
- **THEN** o board mostra a coluna, e o card arrastado para ela recebe o status mapeado

#### Scenario: Mudança de coluna durante a gravação
- **WHEN** a lista de colunas muda (peso, nome, coluna criada ou excluída) enquanto o mapeamento é gravado
- **THEN** o editor mantém o que foi movido; os status da coluna excluída vão para "Status não mapeados"

#### Scenario: Projeto clássico nas configurações
- **WHEN** admin abre a seção "Colunas" num projeto `LEGACY`
- **THEN** a seção mostra a lista de colunas de sempre com o aviso de modo clássico e não oferece o editor de mapeamento

### Requirement: Board respeita o mapeamento nas lanes e no unificado
No modo `MAPPED`, o board SHALL aplicar o mapeamento tanto nas lanes quanto no kanban unificado. Durante o arrasto de card, cada coluna com mais de um status SHALL se dividir em uma zona por status e soltar numa zona SHALL definir o status; sem zona, o card SHALL manter o status aceito pela coluna ou receber o padrão. O card cujo status não pertence à coluna SHALL exibir alerta: "status diferente da coluna" quando o status tem outra coluna e "status sem coluna" quando não tem.

#### Scenario: Card fora da coluna mapeada
- **WHEN** um card com status `DONE` está no Backlog de um projeto `MAPPED`
- **THEN** o chip de status do card fica em destaque com o alerta de status diferente da coluna

#### Scenario: Card com status sem coluna
- **WHEN** o status de um card não está mapeado em nenhuma coluna
- **THEN** o card continua visível na coluna atual com o alerta de status sem coluna

### Requirement: Claim, release, conclusão e MCP no modo mapeado
No modo `MAPPED`: o claim SHALL levar o card à coluna mapeada para `IN_PROGRESS` e gravar `IN_PROGRESS` nos dois bancos; o release SHALL manter o status quando a coluna atual o aceita (senão aplica o padrão); `complete_task` SHALL usar a coluna que aceita `DONE`. A ferramenta MCP `move_task` SHALL aceitar `status` opcional para escolher o status em coluna com vários status, e `list_columns` SHALL devolver `statuses`.

#### Scenario: Liberar card bloqueado
- **WHEN** o responsável libera um card `BLOCKED` em "Fazendo" (`IN_PROGRESS` e `BLOCKED`)
- **THEN** o card continua `BLOCKED`

#### Scenario: Agente move com status
- **WHEN** um agente chama `move_task` com `columnName = Fazendo` e `status = BLOCKED`
- **THEN** o card vai para "Fazendo" com status `BLOCKED`
