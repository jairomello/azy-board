# Proposal

## Why

No Azy Board cada coluna aponta para um único status base (`baseStatus`), e o status do
card pode divergir da coluna: status sem coluna própria, edição de status que não acha
coluna compatível, exclusão de coluna. O resultado são situações como **card no Backlog
com status "Em homologação"**, que não fazem sentido e confundem quem lê o board.

O Jira resolve isso com status agrupados em três categorias (To Do, In Progress, Done) e
colunas que agrupam status, cada status em uma única coluna. A configuração fica no board
e o mapeamento é livre, mas a convenção é A fazer à esquerda, Em andamento no meio e
Concluído à direita.

## What Changes

- Os 7 status do produto ganham categoria fixa: A fazer (`NOT_STARTED`, `PLANNED`),
  Em andamento (`IN_PROGRESS`, `IN_HOMOLOGATION`, `BLOCKED`) e Concluído (`DONE`, `CANCELLED`).
- Novo modo por projeto, `statusMappingMode`: `LEGACY` (todos os projetos existentes, sem
  nenhuma mudança) e `MAPPED` (projetos novos). No modo mapeado, cada coluna agrupa N
  status, cada status fica em uma única coluna e o primeiro status é o padrão (`baseStatus`).
- Projetos novos nascem com 5 colunas: Backlog (Não iniciado), A Fazer (Planejado),
  Fazendo (Em andamento e Bloqueado), Em homologação e Concluídas (Concluído e Cancelado).
- No modo mapeado, a seção "Colunas" vira um único editor "Colunas e status" no estilo do
  Jira: status não mapeados à esquerda, colunas na ordem do board e status arrastados entre
  elas, com criação, renomeação, exclusão e peso de coluna no mesmo lugar (sem duas telas
  editando o mesmo dado). Alertas ao vivo que não bloqueiam (categoria misturada, ordem das
  categorias, status sem coluna, coluna sem status). Como no Jira, cada soltura grava na
  hora, com "Desfazer"; gravar realoca os cards na mesma transação.
- No modo mapeado, status e coluna se reconciliam pelo mapeamento em todos os caminhos:
  modal, árvore, REST, lote, MCP, claim, release, `complete_task` e board.md.
- Arrasto com zonas por status (como no Jira), nas lanes e no unificado; alerta no card
  quando o status não pertence à coluna ou não tem coluna.
- MCP: `move_task` aceita `status` opcional; `list_columns` devolve `statuses`.

## Capabilities

### New Capabilities

- `board-status-mapping`: categorias, modos, mapeamento, diagnóstico, configurações,
  zonas de arrasto e regras do modo mapeado.

### Modified Capabilities

- `project-management`: projetos novos nascem em `MAPPED` com 5 colunas; `LEGACY`
  explícito mantém as 6 colunas clássicas.
- `card-management`: criação, arrasto e coerência status/coluna no modo mapeado.
- `board-management`: arrasto com zonas por status e status padrão da coluna mapeada.

## Impact

- Banco: migração aditiva `0058_status_mapping` (SQLite) e `0033_status_mapping` (PG):
  `projects.status_mapping_mode` (default `LEGACY`) e `columns.statuses` (JSON, nulo).
- API: `POST/PUT /projects/:id/columns/status-mapping`, `status` opcional no `/move`,
  `statusMappingMode` na criação e na leitura do projeto.
- Web: seção de configurações, zonas no arrasto, alerta no card.
- Projetos existentes: nenhuma mudança. A conversão de `LEGACY` para `MAPPED` fica para
  uma change futura (precisa resolver colunas que repetem status, como A Testar/Testando).
