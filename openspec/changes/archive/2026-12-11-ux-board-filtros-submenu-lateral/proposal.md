# Proposal

## Why

No popover `Filtros` (P6), escolher um campo troca o nível 1 pelo nível 2: a
lista de campos some, e para ver outro campo é preciso voltar. O pedido do
produto (2026-12-11) é que os valores abram **ao lado**, como um submenu, com a
lista de campos sempre à vista, e que passar o mouse sobre o campo já o abra.

Com o hover, o mesmo campo pode ser aberto várias vezes na mesma abertura do
popover, e cada abertura recontava todos os valores. A contagem percorre o board
inteiro por valor; num board grande (milhares de cards) isso vira travada.

## What Changes

- O nível 2 abre num submenu ao lado do nível 1, que continua aberto e
  interativo, com a linha do campo aberto destacada:
  - à direita do nível 1, alinhado à linha do campo; à esquerda quando não cabe;
    em tela estreita (menos de 640 px), sobre o nível 1;
  - abre ao parar o mouse sobre o campo por cerca de 150 ms (cruzar a linha sem
    parar não abre) ou ao acionar a linha; outro campo troca o submenu; acionar o
    campo já aberto o mantém;
  - marcar valores atualiza na hora o resumo do campo e os Rápidos ao lado; a
    busca do nível 1 é preservada;
  - teclado: → abre o campo ativo; ← ou Backspace com a busca vazia fecham o
    submenu e devolvem o foco à busca do nível 1; Esc fecha tudo.
- A contagem por valor passa a ser memoizada **por abertura do popover**,
  compartilhada entre o nível 1 e os submenus (a chave já é o estado derivado de
  filtros): voltar a um campo não reconta; reabrir o popover, sim; mudar a
  população da tela também.
- Chips continuam abrindo o campo direto no nível 2, agora com o nível 1 ao lado.

## Capabilities

### Modified Capabilities

- `board-filters`: nível 2 em submenu lateral (hover e clique), teclado → / ←,
  posição do submenu e contagem memoizada por abertura do popover.

## Impact

- `apps/web/src/components/BoardFilterPopover.tsx`,
  `apps/web/src/components/BoardCommandBar.tsx`,
  `apps/web/src/components/popoverPosition.ts` (`popoverBeside`).
- Testes em `apps/web/src/components/board-filter-popover.test.tsx`.
- Sem mudança de i18n, API ou dados salvos.
- Fora do escopo: o custo de cada contagem cresce mais que linearmente com o
  número de cards (`buildEpicGroups` relê o `ancestryPath` de todos os cards
  para cada épico). Fica para uma change própria, porque mexe no seletor que o
  board inteiro usa.
