# Tasks

Board ref: 503c507e-4aaa-4f1c-9167-b82b0bd9612d (T91 — pedido do Lincoln em 2026-12-09: resolver pendências da revisão das PRs #39/#40).

## 1. Delta da spec

- [x] 1.1 Proposal com Why/What/Capabilities/Impact (change retroativa, sem runtime novo).
- [x] 1.2 Delta `MODIFIED` de `board-management` copiando os 4 cenários existentes sem mudança + cenário de exceção da coluna DONE ordenada por data.
- [x] 1.3 tasks.md com Board ref do card T91.

## 2. Validação

- [x] 2.1 `bun run openspec:validate` verde (156 passed, 0 failed; `board-management` sem warning de tamanho).
- [x] 2.2 `bun run check:docs` verde.
- [x] 2.3 Arquivado com `bun x openspec archive board-management-done-reorder-exception --yes` (delta aplicado: ~1 modified em `openspec/specs/board-management/spec.md`).

## 3. Fechamento

- [x] 3.1 `complete_task` no T91 e confirmação de `DONE` no board real (coluna Concluídas, atribuído; tokens deixados por aviso não bloqueante, a pedido do Lincoln).

## Notas

- A exceção foi restrita à **reordenação dentro da própria coluna** (o `move`
  entre colunas segue enviando o `reorder` da coluna destino — verificado em
  `useBoardInteraction.ts` e `done-column-interaction.test.ts`), para não
  contradizer o requirement "Drag-and-drop de cards entre colunas".
- Texto do requirement ajustado para 491 caracteres (limite de warning: 500);
  o detalhamento vive nos cenários.
