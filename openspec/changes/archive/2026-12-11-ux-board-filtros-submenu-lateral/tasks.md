# Tasks

## 1. Submenu lateral

- [x] 1.1 `BoardCommandBar`: nível 1 sempre montado e o nível 2 num segundo painel em portal; clique dentro de qualquer um não fecha; campo oculto sem valor não abre submenu (D3).
- [x] 1.2 `popoverBeside`: à direita alinhado à linha do campo, à esquerda quando não cabe, sobre o nível 1 abaixo de 640 px.
- [x] 1.3 `BoardFilterPopover`: linha do campo aberto destacada, hover com atraso de 150 ms, clique no campo aberto o mantém, busca do nível 1 preservada, foco do submenu sem disputa com o nível 1.
- [x] 1.4 Teclado: → abre o campo ativo; ← ou Backspace com busca vazia fecham o submenu e devolvem o foco à busca do nível 1.

## 2. Contagem

- [x] 2.1 Cache de contagens por abertura do popover, compartilhado entre os níveis; zera ao fechar e quando muda a função de contagem.

## 3. Verificação

- [x] 3.1 Testes: submenu com o nível 1 visível, troca de campo, hover (com cancelamento), resumo e Rápidos atualizados ao lado, busca preservada, → / ←, clique dentro não fecha, cache entre campos e recontagem ao reabrir e ao mudar a população.
- [x] 3.2 Benchmark da contagem com dados sintéticos (300 a 8.000 cards) para dimensionar o custo do hover.
- [x] 3.3 `bun run typecheck`, `bun run openspec:validate`, `bun run check:docs` e suíte web sem falha nova em relação à `main`.
