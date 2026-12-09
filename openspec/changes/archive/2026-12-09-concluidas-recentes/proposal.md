# Proposal

## Why

Na coluna **Concluídas** os cards seguem a posição manual, então em projetos grandes
(ex.: 205 concluídas no NT-VIVO-IAjuda Campo) o que acabou de ser entregue se mistura com
o que foi concluído há meses. Não há como ver as concluídas mais recentes no topo nem
recortar a coluna por período (últimas 2 semanas etc.).

O item também não guarda quando foi concluído: só existe `updatedAt`, que muda em
qualquer edição (tag, título, anexo) e por isso não serve para "concluída mais recente".

## What Changes

- Novo campo `completedAt` no item: gravado ao entrar em `DONE`, limpo ao sair,
  preservado no arquivamento e devolvido na restauração. Mantido por trigger no banco
  (SQLite migration 0060, PostgreSQL migration 0035), para valer em todo caminho de escrita
  (UI, REST, MCP, batch, conversão, importação).
- Backfill dos itens já concluídos: último `STATUS_CHANGED` para `DONE` no histórico;
  sem evento, a data realizada (`actualDueDate`); por fim, `updatedAt`.
- API devolve `completedAt` nos itens e aceita o campo na projeção `fields`
  (`list_tasks`/REST).
- Board e Unificado: a coluna de status base `DONE` ganha controles de **ordem**
  (**Mais recentes**, padrão, ou **Ordem manual**) e **período** (**Todo o período**, padrão;
  7 dias; 2 semanas; 30 dias, em dias-calendário no fuso do projeto). Com recorte, o
  contador mostra visíveis/total e o fim da coluna oferece **Mostrar todas**.
- A preferência fica no perfil do usuário no servidor, por projeto (tabela
  `user_project_preferences`, migrations SQLite 0061 e PostgreSQL 0036; rotas
  `GET`/`PUT /projects/:projectId/board-preferences`). O navegador guarda só um cache
  para abrir sem piscar; escolhas antigas só no navegador sobem para o servidor.
- Com ordem por data, reordenar dentro da coluna de concluídas não grava posição.

## Capabilities

### New Capabilities

- `done-column-recency`: data de conclusão do item e visão da coluna de concluídas
  (ordem por conclusão e recorte por período).

## Impact

- Banco: coluna `items.completed_at` e triggers (SQLite 0060, PostgreSQL 0035), com backfill;
  tabela `user_project_preferences` (SQLite 0061, PostgreSQL 0036).
- API: `IdentityPort.getProjectPreferences`/`mergeProjectPreferences` (SQLite e PG) e rota
  `/projects/:projectId/board-preferences`.
- Persistência: `ItemRecord.completedAt` nos adapters SQLite e PG.
- Tool registry: `completedAt` em `PROJECTION_FIELDS`.
- Domínio: `calendarWindowStart` (generaliza `updatedWithinStart`).
- Web: `doneColumnView` (modelo), `useDoneColumnView` (preferência + contexto),
  `DoneColumnToolbar`, `BoardColumns`, `useBoardInteraction` (reordenação ignorada e
  data otimista), `useBoardData` (patches de tempo real derivam a data), i18n pt-BR/en/es.
- Ajuda: "Criar, Mover e Ordenar Cards".
- Sem mudança nos contratos de evento em tempo real nem nas ferramentas MCP além da projeção.

## Fora do escopo

- Exibir a data de conclusão no card.
- Filtro por data de conclusão no MCP (`list_tasks`) e no painel de filtros do Board.
- Período "sprint vigente" na coluna de concluídas.
