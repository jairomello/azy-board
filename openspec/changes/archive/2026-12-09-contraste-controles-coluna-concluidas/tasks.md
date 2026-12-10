# Tasks

Board ref: 4844c231-af05-44f0-89ff-973327c0cdb2 (B18 — pedido do Lincoln em 2026-12-09: dropdown da coluna de concluídas ilegível no tema escuro).

## 1. Correção

- [x] 1.1 `DoneColumnToolbar`: trocar `bg-transparent` por `bg-surface` nos dois seletores (fundo do popup nativo).
- [x] 1.2 `globals.css`: `color-scheme: light` em `:root` e `color-scheme: dark` em `:root.dark`.
- [x] 1.3 Confirmar que o controle fechado mantém a aparência (sem caixa visível) nos dois temas.

## 2. Verificação de contraste

- [x] 2.1 Medir os 20 combos (10 presets × claro/escuro) em Chromium real com stack descartável.
- [x] 2.2 Antes: 10/20 abaixo de AA (escuro 2,01–2,39:1). Depois: 20/20 acima de 4,5:1 (claro 5,49:1; escuro 7,04–7,75:1).

## 3. Testes

- [x] 3.1 Contrato de CSS em `shell-theme-parity.test.ts` para as duas declarações de `color-scheme`.
- [x] 3.2 Regressão em `done-column-view.test.tsx`: seletores usam `bg-surface` e nunca `bg-transparent`.

## 4. Validação

- [x] 4.1 `bun run check` (typecheck + lint + testes + build) — 2806 pass, 0 fail.
- [x] 4.2 `bun run test:smoke` — 8/8 OK.
- [x] 4.3 `bun run openspec:validate` (157 items, 0 failed) e `bun run check:docs` verdes.
