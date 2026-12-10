# done-column-recency Specification

## Purpose

A coluna de concluídas do Board mostra primeiro o que foi concluído por último, pela data de conclusão do item, permite recortar por período e lembra a escolha de cada usuário em cada projeto no perfil do servidor.

## Requirements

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
O sistema SHALL permitir recortar a coluna de concluídas por **Todo o período** (padrão), **Últimos 7 dias**, **Últimas 2 semanas** ou **Últimos 30 dias**, contados em dias-calendário no fuso do projeto a partir da meia-noite. Com recorte ativo, o contador da coluna SHALL mostrar visíveis/total e a coluna SHALL informar quantas concluídas ficaram fora do período, com atalho para mostrar todas. O recorte SHALL NOT alterar o progresso geral, os filtros do Board nem os demais contadores, exceto a contagem por valor do popover Filtros, que mostra o que a tela mostraria e por isso desconta as concluídas fora do período (decisão Q-7 do redesenho do board, 2026-12-10).

#### Scenario: Últimas 2 semanas
- **WHEN** o usuário escolhe **Últimas 2 semanas**
- **THEN** a coluna mostra só os cards concluídos desde a meia-noite de 14 dias atrás e o contador exibe visíveis/total

#### Scenario: Mostrar todas
- **WHEN** há concluídas fora do período e o usuário aciona **Mostrar todas**
- **THEN** o período volta para **Todo o período**

#### Scenario: Progresso inalterado
- **WHEN** um período está ativo
- **THEN** o Progresso Geral continua contando todos os cards concluídos

#### Scenario: Contagem do popover Filtros segue a tela
- **WHEN** um período está ativo e o usuário abre um campo no popover Filtros
- **THEN** a contagem de cada valor desconta as concluídas que o período esconde, enquanto os filtros aplicados e o Progresso Geral não mudam

### Requirement: Preferência da coluna de concluídas no perfil do usuário
O sistema SHALL salvar ordem e período da coluna de concluídas no servidor, por usuário e projeto (`GET`/`PUT /projects/:projectId/board-preferences`, sempre do usuário da sessão), e restaurá-los em qualquer navegador. O navegador SHALL guardar só um cache para a primeira pintura; a leitura do servidor prevalece. Valor salvo inválido SHALL voltar ao padrão campo a campo, e falha de rede ou storage indisponível SHALL NOT impedir o uso do Board.

#### Scenario: Recarregar ou trocar de navegador
- **WHEN** o usuário escolhe **Últimos 30 dias**, recarrega a página ou abre o projeto em outro navegador
- **THEN** a coluna abre com **Últimos 30 dias**

#### Scenario: Projetos e usuários independentes
- **WHEN** o usuário escolhe **Últimas 2 semanas** em um projeto
- **THEN** outros projetos e outros usuários do mesmo projeto mantêm a própria preferência ou o padrão

#### Scenario: Escolha anterior só no navegador
- **WHEN** o servidor ainda não tem preferência e o navegador tem uma escolha salva
- **THEN** a escolha do navegador é aplicada e gravada no servidor

#### Scenario: Acesso negado
- **WHEN** alguém sem acesso ao projeto lê ou grava a preferência
- **THEN** a API recusa sem expor a preferência de outro usuário

#### Scenario: Valor inválido
- **WHEN** a gravação traz período desconhecido ou campo fora do contrato
- **THEN** a API responde 400 e nada é gravado

### Requirement: Controles da coluna de concluídas legíveis nos dois temas
Os seletores de **Ordem** e **Período** do cabeçalho da coluna de concluídas SHALL manter o texto legível também com o dropdown aberto, nos temas claro e escuro e em todos os presets de shell. O controle SHALL usar como fundo do popup nativo a cor de superfície do tema ativo, e não um fundo transparente.

#### Scenario: Dropdown aberto no tema escuro
- **WHEN** o usuário abre o seletor de **Ordem** ou **Período** com o tema escuro ativo
- **THEN** as opções aparecem com texto claro sobre fundo escuro, com contraste de pelo menos 4,5:1

#### Scenario: Dropdown aberto no tema claro
- **WHEN** o usuário abre o seletor com o tema claro ativo
- **THEN** as opções aparecem com texto escuro sobre fundo claro, com contraste de pelo menos 4,5:1

#### Scenario: Controle fechado não muda de aparência
- **WHEN** o seletor está fechado
- **THEN** ele continua se confundindo com o fundo do cabeçalho da coluna, sem caixa visível
