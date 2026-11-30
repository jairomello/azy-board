## MODIFIED Requirements

### Requirement: Modo de mapeamento por projeto sem afetar projetos existentes
Cada projeto SHALL ter `statusMappingMode` `LEGACY` ou `MAPPED`. A migração SHALL ser aditiva: projetos existentes SHALL ficar em `LEGACY`, com colunas sem lista de status, e nada SHALL mudar na apresentação, na posição ou no status dos cards deles enquanto o admin não converter o projeto. Projetos criados sem indicação SHALL nascer em `MAPPED`. A troca de modo de um projeto existente SHALL acontecer só pela conversão explícita do admin (e pela volta ao clássico), descritas em "Conversão de projeto clássico para colunas e status".

#### Scenario: Projeto existente após a migração
- **WHEN** a migração é aplicada numa base com projetos
- **THEN** todos ficam em `LEGACY`, as colunas mantêm só o status base e o board de cada um aparece igual a antes

#### Scenario: Gravar mapeamento em projeto clássico
- **WHEN** admin tenta gravar um mapeamento em projeto `LEGACY`
- **THEN** o sistema recusa com `STATUS_MAPPING_LEGACY` e não altera colunas nem cards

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

## ADDED Requirements

### Requirement: Conversão de projeto clássico para colunas e status
O admin SHALL poder converter um projeto `LEGACY` para `MAPPED`. Antes de gravar, o sistema SHALL mostrar uma prévia (`GET /projects/:id/columns/status-mapping/conversion`) com o status que cada coluna recebe, os status repetidos, os alertas do mapeamento resultante e quantos cards ficarão com o alerta de status fora da coluna. A proposta SHALL dar a cada coluna, na ordem do board, o próprio `baseStatus`; um status repetido SHALL ficar na primeira coluna que o tem, e as seguintes SHALL ficar sem status. A conversão (`POST .../convert`, com o mapeamento da prévia) SHALL gravar, na mesma transação, o modo `MAPPED` e a lista de status de cada coluna, sem mudar `baseStatus`, e NÃO SHALL mover cards nem alterar o status deles. Se as colunas mudaram desde a prévia, o sistema SHALL recusar com `STATUS_MAPPING_CONVERSION_STALE`; se o projeto já está em `MAPPED`, com `STATUS_MAPPING_ALREADY_MAPPED`. O admin SHALL poder voltar ao modo clássico (`POST .../revert`): as colunas voltam a aceitar só o `baseStatus`, sem mover cards; num projeto já `LEGACY`, o sistema SHALL recusar com `STATUS_MAPPING_ALREADY_LEGACY`. Prévia, conversão e volta SHALL exigir o papel de admin do projeto.

#### Scenario: Colunas com o mesmo status
- **WHEN** admin converte um projeto clássico com "A Testar" e "Testando" no mesmo status
- **THEN** "A Testar" fica com o status, "Testando" fica sem status e com o alerta de coluna sem status, e os cards de "Testando" continuam nela com o alerta de status fora da coluna

#### Scenario: Nenhum card muda de lugar
- **WHEN** admin converte um projeto com um card "Em homologação" no Backlog
- **THEN** o card continua no Backlog com o mesmo status, o board mostra o alerta e a prévia o contou entre os cards com alerta

#### Scenario: Depois da conversão
- **WHEN** admin abre as configurações de um projeto convertido
- **THEN** a seção vira o editor "Colunas e status" e o projeto segue as regras do modo mapeado, inclusive a coluna sem status recusando cards

#### Scenario: Prévia desatualizada
- **WHEN** uma coluna é criada entre a prévia e a confirmação da conversão
- **THEN** o sistema recusa com `STATUS_MAPPING_CONVERSION_STALE`, o projeto continua `LEGACY` e o diálogo recalcula a prévia

#### Scenario: Voltar ao modo clássico
- **WHEN** admin seleciona "Voltar ao modo clássico" no editor e confirma
- **THEN** o projeto volta a `LEGACY`, cada coluna aceita só o status padrão e nenhum card muda de lugar
