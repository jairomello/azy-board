# Tasks

Board ref: a definir (pedido do Lincoln em 2026-12-09: concluídas mais recentes no topo e recorte por período).

## 1. Banco e persistência

- [x] 1.1 Coluna `items.completed_at`, backfill e triggers na migration SQLite 0060.
- [x] 1.2 Equivalente PostgreSQL 0035 (idempotente), validado em banco descartável.
- [x] 1.3 `completedAt` no schema Drizzle (SQLite e PG), em `ItemRecord` e no mapeamento dos dois adapters.
- [x] 1.4 `completedAt` em `PROJECTION_FIELDS`.
- [x] 1.5 Testes: ciclo de vida pela API, edição sem efeito, arquivar/restaurar, projeção, backfill e presença dos triggers (`item-completed-at.test.ts`).

## 2. Web

- [x] 2.1 Modelo `doneColumnView` (ordem, período, regra espelhada do trigger) com testes.
- [x] 2.2 Preferência por projeto (`useDoneColumnView`) e contexto no BoardScreen.
- [x] 2.3 `DoneColumnToolbar`, contador visíveis/total e "Mostrar todas" na coluna base DONE.
- [x] 2.4 Reordenação ignorada na coluna ordenada por data; data otimista no arraste e nos patches de tempo real.
- [x] 2.5 Textos em pt-BR, en e es; testes de componente e de interação.

## 3. Preferência no perfil do usuário

- [x] 3.1 Tabela `user_project_preferences` (SQLite 0061, PG 0036) e porta `getProjectPreferences`/`mergeProjectPreferences` nos dois adapters.
- [x] 3.2 Rota `GET`/`PUT /projects/:projectId/board-preferences` com validação e testes (por usuário, por projeto, outro tenant).
- [x] 3.3 `useDoneColumnView` lê do servidor, usa o navegador só como cache e sobe escolhas antigas; testes do hook.

## 4. Documentação e validação

- [x] 4.1 Ajuda "Criar, Mover e Ordenar Cards".
- [ ] 4.2 Validação local do Lincoln.
