## ADDED Requirements

### Requirement: Data de conclusão do item
O sistema SHALL manter `completedAt` (UTC ISO com milissegundos) em cada item: gravar o instante atual quando o status passa a `DONE`, limpar quando o status sai de `DONE` para qualquer status diferente de `ARCHIVED`, preservar no arquivamento e devolver a data preservada quando o item volta de `ARCHIVED` para `DONE`. A regra SHALL valer para qualquer caminho de escrita de status (UI, REST, MCP, batch, conversão e importação) e para itens criados já em `DONE`. Alterar outros campos de um item concluído SHALL NOT mudar `completedAt`.

#### Scenario: Card concluído
- **WHEN** um card passa para `DONE` por arraste, edição de status ou agente
- **THEN** `completedAt` recebe o instante da mudança e a API o devolve no item

#### Scenario: Card reaberto
- **WHEN** um card concluído volta para outro status que não `ARCHIVED`
- **THEN** `completedAt` fica nulo e uma nova conclusão grava uma data nova

#### Scenario: Arquivamento e restauração
- **WHEN** um card concluído é arquivado e depois restaurado
- **THEN** a data de conclusão original é preservada

#### Scenario: Edição de card concluído
- **WHEN** título, tags ou outros campos de um card em `DONE` são alterados
- **THEN** `completedAt` não muda

#### Scenario: Backfill de itens já concluídos
- **WHEN** a migration é aplicada a uma base com itens em `DONE` (ou arquivados a partir de `DONE`)
- **THEN** `completedAt` recebe o último `STATUS_CHANGED` para `DONE`; sem evento, a data realizada; sem data realizada, `updatedAt`

#### Scenario: Projeção da listagem
- **WHEN** a listagem de itens (REST ou `list_tasks`) pede `fields` com `completedAt`
- **THEN** o campo é aceito e devolvido

### Requirement: Coluna de concluídas ordenada pela conclusão
O Board e o Unificado SHALL exibir a coluna de status base `DONE` com o card concluído mais recentemente no topo por padrão, com controle no cabeçalho da coluna para alternar entre **Mais recentes** e **Ordem manual**. Cards com a mesma data SHALL manter a ordem manual entre si. As demais colunas SHALL seguir a ordem manual.

#### Scenario: Ordem padrão
- **WHEN** o usuário abre o Board sem preferência salva
- **THEN** a coluna de concluídas mostra primeiro o card concluído mais recentemente

#### Scenario: Ordem manual
- **WHEN** o usuário escolhe **Ordem manual**
- **THEN** a coluna volta à sequência salva por arraste

#### Scenario: Reordenar com ordem por data
- **WHEN** a ordem é **Mais recentes** e o usuário arrasta um card para outra posição da mesma coluna de concluídas
- **THEN** nenhuma posição é gravada e a ordem continua pela data

#### Scenario: Card recém-concluído
- **WHEN** o usuário solta um card na coluna de concluídas
- **THEN** o card aparece no topo imediatamente, antes da confirmação do servidor

### Requirement: Recorte da coluna de concluídas por período
O sistema SHALL permitir recortar a coluna de concluídas por **Todo o período** (padrão), **Últimos 7 dias**, **Últimas 2 semanas** ou **Últimos 30 dias**, contados em dias-calendário no fuso do projeto a partir da meia-noite. Com recorte ativo, o contador da coluna SHALL mostrar visíveis/total e a coluna SHALL informar quantas concluídas ficaram fora do período, com atalho para mostrar todas. O recorte SHALL NOT alterar o progresso geral, os filtros do Board nem os demais contadores.

#### Scenario: Últimas 2 semanas
- **WHEN** o usuário escolhe **Últimas 2 semanas**
- **THEN** a coluna mostra só os cards concluídos desde a meia-noite de 14 dias atrás e o contador exibe visíveis/total

#### Scenario: Mostrar todas
- **WHEN** há concluídas fora do período e o usuário aciona **Mostrar todas**
- **THEN** o período volta para **Todo o período**

#### Scenario: Progresso inalterado
- **WHEN** um período está ativo
- **THEN** o Progresso Geral continua contando todos os cards concluídos

### Requirement: Preferência da coluna de concluídas por projeto
O sistema SHALL guardar ordem e período da coluna de concluídas no `localStorage`, separados por `projectId`, e restaurá-los ao reabrir o projeto. Valor salvo inválido SHALL voltar ao padrão campo a campo, e storage indisponível SHALL NOT impedir o uso do Board.

#### Scenario: Projetos independentes
- **WHEN** o usuário escolhe **Últimas 2 semanas** em um projeto e abre outro
- **THEN** o outro projeto usa a própria preferência ou o padrão

#### Scenario: Valor salvo inválido
- **WHEN** a preferência salva tem ordem válida e período desconhecido
- **THEN** a ordem salva é mantida e o período volta para **Todo o período**
