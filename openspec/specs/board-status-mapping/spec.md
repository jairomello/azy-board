# board-status-mapping Specification

## Purpose

Definir as categorias de status e a relação entre status e colunas do Board nos modos clássico e mapeado, incluindo configuração, conversão de projetos existentes e o comportamento dos cards e integrações que operam sobre esse fluxo.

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
Cada projeto SHALL ter `statusMappingMode` `LEGACY` ou `MAPPED`. A migração SHALL ser aditiva: projetos existentes SHALL ficar em `LEGACY`, com colunas sem lista de status, e nada SHALL mudar na apresentação, na posição ou no status dos cards deles enquanto o admin não converter o projeto. Projetos criados sem indicação SHALL nascer em `MAPPED`. A troca de modo de um projeto existente SHALL acontecer só pela conversão explícita do admin (e pela volta ao clássico), descritas em "Conversão de projeto clássico para colunas e status".

#### Scenario: Projeto existente após a migração
- **WHEN** a migração é aplicada numa base com projetos
- **THEN** todos ficam em `LEGACY`, as colunas mantêm só o status base e o board de cada um aparece igual a antes

#### Scenario: Gravar mapeamento em projeto clássico
- **WHEN** admin tenta gravar um mapeamento em projeto `LEGACY`
- **THEN** o sistema recusa com `STATUS_MAPPING_LEGACY` e não altera colunas nem cards

### Requirement: Mapeamento de status para colunas
No modo `MAPPED`, cada coluna SHALL agrupar uma lista de status (`statuses`), cujo primeiro elemento é o status padrão e espelha `baseStatus`. Cada status SHALL ficar em no máximo uma coluna. Uma coluna PODE ficar sem status; nesse caso ela NÃO SHALL receber cards. O admin SHALL gravar o mapeamento inteiro de uma vez por `PUT /projects/:id/columns/status-mapping`, e a gravação SHALL, na mesma transação, atualizar as colunas e realocar para a coluna mapeada os cards cujo status passou a ter outra coluna. Cards cujo status ficou sem coluna SHALL permanecer onde estão. Cada card realocado SHALL ganhar no histórico a entrada "Movido de '<coluna anterior>' para '<coluna nova>' pelo mapeamento de status", com o autor da gravação. `GET /projects/:id/columns` SHALL devolver `statuses` (nulo nas colunas clássicas).

#### Scenario: Status em duas colunas
- **WHEN** o mapeamento enviado coloca o mesmo status em duas colunas
- **THEN** o sistema recusa com `INVALID_STATUS_MAPPING` e o erro `DUPLICATED_STATUS`, sem gravar nada

#### Scenario: Realocação ao gravar
- **WHEN** admin move `IN_HOMOLOGATION` de "Em homologação" para "Fazendo" e grava
- **THEN** os cards em homologação passam para "Fazendo" na mesma transação e a resposta informa quantos foram realocados

#### Scenario: Realocação no histórico do card
- **WHEN** a gravação do mapeamento move um card de "Em homologação" para "Fazendo"
- **THEN** o histórico do card mostra "Movido de 'Em homologação' para 'Fazendo' pelo mapeamento de status"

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
No modo `MAPPED`, as configurações do projeto SHALL ter um único editor "Colunas e status", no lugar da lista de colunas, para que colunas e status não sejam editados em duas telas. O editor SHALL mostrar, como no Jira, o painel "Status não mapeados" à esquerda e as colunas na ordem do board, com os status em cartões coloridos pela categoria. O admin SHALL arrastar um status (ponteiro ou teclado) entre colunas e o painel de não mapeados; um status levado a uma coluna sai de onde estava, e o primeiro status de cada coluna é o padrão (pode ser reordenado pelo arrasto ou pela ação "tornar padrão"). No mesmo editor, o admin SHALL criar coluna (só com o nome; ela nasce sem status), renomear, excluir e ajustar o peso; essas ações gravam na hora. Como no Jira, cada soltura de status (e cada "tornar padrão") SHALL gravar o mapeamento na hora, sem botão de salvar, e o editor SHALL oferecer "Desfazer", que grava o mapeamento anterior; se a gravação falhar, o editor SHALL voltar ao mapeamento do servidor e mostrar o erro. Uma mudança de colunas que chega enquanto a gravação está em andamento SHALL ser conciliada sem desfazer o que foi movido. Os alertas SHALL ser calculados ao vivo com a mesma função do servidor e não bloqueiam a gravação. Depois de mudar colunas ou o mapeamento nas configurações, o board SHALL mostrar as colunas e zonas novas ao ser aberto, sem esperar a validade do cache. No modo `LEGACY`, a seção "Colunas" SHALL continuar como antes, sem editor de mapeamento, e informar que o projeto usa o modo clássico; para o admin, o aviso SHALL oferecer "Converter para colunas e status". No modo `MAPPED`, o editor SHALL oferecer ao admin "Voltar ao modo clássico", com confirmação.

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
- **THEN** a seção mostra a lista de colunas de sempre com o aviso de modo clássico e o botão "Converter para colunas e status", sem o editor de mapeamento

#### Scenario: Projeto clássico para quem não é admin
- **WHEN** um membro sem papel de admin abre a seção "Colunas" num projeto `LEGACY`
- **THEN** a seção mostra o aviso de modo clássico sem o botão de conversão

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

### Requirement: Conversão de projeto clássico para colunas e status
O admin SHALL poder converter um projeto `LEGACY` para `MAPPED`. Antes de gravar, o sistema SHALL mostrar uma prévia (`GET /projects/:id/columns/status-mapping/conversion`) com o status que cada coluna recebe, os status repetidos, os alertas do mapeamento resultante e quantos cards ficarão com o alerta de status fora da coluna. A proposta SHALL dar a cada coluna, na ordem do board, o próprio `baseStatus`; um status repetido SHALL ficar na primeira coluna que o tem, e as seguintes SHALL ficar sem status. A conversão (`POST .../convert`, com o mapeamento da prévia) SHALL gravar, na mesma transação, o modo `MAPPED` e a lista de status de cada coluna, sem mudar `baseStatus`, e NÃO SHALL mover cards nem alterar o status deles. Se as colunas mudaram desde a prévia, o sistema SHALL recusar com `STATUS_MAPPING_CONVERSION_STALE`; se o projeto já está em `MAPPED`, com `STATUS_MAPPING_ALREADY_MAPPED`. O admin SHALL poder voltar ao modo clássico (`POST .../revert`): as colunas voltam a aceitar só o `baseStatus`, sem mover cards; num projeto já `LEGACY`, o sistema SHALL recusar com `STATUS_MAPPING_ALREADY_LEGACY`. Quando a prévia tiver cards com alerta, ela SHALL avisar que a primeira alteração do mapeamento leva esses cards para a coluna do seu status, se ele tiver uma (a regra de realocação da gravação). Prévia, conversão e volta SHALL exigir o papel de admin do projeto.

#### Scenario: Colunas com o mesmo status
- **WHEN** admin converte um projeto clássico com "A Testar" e "Testando" no mesmo status
- **THEN** "A Testar" fica com o status, "Testando" fica sem status e com o alerta de coluna sem status, e os cards de "Testando" continuam nela com o alerta de status fora da coluna

#### Scenario: Nenhum card muda de lugar
- **WHEN** admin converte um projeto com um card "Em homologação" no Backlog
- **THEN** o card continua no Backlog com o mesmo status, o board mostra o alerta e a prévia o contou entre os cards com alerta

#### Scenario: Primeira alteração depois da conversão
- **WHEN** admin converte um projeto com cards em "Testando" (sem status) e depois arrasta qualquer status no editor
- **THEN** a gravação leva os cards de "Testando" para a coluna do status deles, a mensagem informa quantos foram realocados e cada um ganha a entrada no histórico; a prévia da conversão já avisava disso

#### Scenario: Depois da conversão
- **WHEN** admin abre as configurações de um projeto convertido
- **THEN** a seção vira o editor "Colunas e status" e o projeto segue as regras do modo mapeado, inclusive a coluna sem status recusando cards

#### Scenario: Prévia desatualizada
- **WHEN** uma coluna é criada entre a prévia e a confirmação da conversão
- **THEN** o sistema recusa com `STATUS_MAPPING_CONVERSION_STALE`, o projeto continua `LEGACY` e o diálogo recalcula a prévia

#### Scenario: Voltar ao modo clássico
- **WHEN** admin seleciona "Voltar ao modo clássico" no editor e confirma
- **THEN** o projeto volta a `LEGACY`, cada coluna aceita só o status padrão e nenhum card muda de lugar
