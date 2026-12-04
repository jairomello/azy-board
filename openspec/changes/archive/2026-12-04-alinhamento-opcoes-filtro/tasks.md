# Tasks

## 1. Layout do painel de filtros

- [x] 1.1 Isolar as opções de Status em um contêiner `flex-wrap` próprio, com o rótulo fixo fora dele.
- [x] 1.2 Aplicar o mesmo alinhamento aos grupos Tipo e Tags.

## 2. Testes

- [x] 2.1 Regressão estrutural: todas as opções de Status pertencem ao contêiner de quebra, distinto do grupo com o rótulo.

## 3. Verificação e documentação

- [x] 3.1 Executar `bun run check`: typecheck, lint e checagens de fronteira passaram; os testes falharam em 9 casos de paridade/progresso PostgreSQL, com relações `items`/`item_links` ausentes, deadlocks e timeouts. O fluxo não chegou ao build; `bun run build` foi executado separadamente e passou.
- [x] 3.2 Validar `bun run openspec:validate` e `bun run check:docs`.
- [x] 3.3 Criar a change OpenSpec com proposal, tasks e delta de `board-filters`.
