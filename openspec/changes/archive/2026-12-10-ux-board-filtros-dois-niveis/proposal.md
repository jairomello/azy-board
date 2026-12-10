# Proposal

## Why

O painel `Filtros` do board é uma grade de selects, caixas e botões: o usuário
precisa varrer doze controles para achar um campo, não vê quantos cards cada
valor traria e não consegue chegar a um valor digitando. A linha de filtros
ativos mostra uma tag por **valor** (três status marcados viram três tags), não
leva de volta ao campo para ajustar e remove sem chance de arrependimento. É o
passo P6 do redesenho de UX do board (protótipo aprovado em 2026-11-24).

## What Changes

- O botão `Filtros` abre um popover em **dois níveis**, desenhado num portal no
  `<body>` com posição fixa (mesmo padrão do menu Exibir), sempre dentro da tela:
  - nível 1: busca "Filtrar por campo ou valor…" com foco ao abrir e as seções
    **Em uso** (campos com valor e o resumo), **Rápidos** (Atribuídos a mim,
    Atualizados no último dia, Bloqueados) e **Campos**; digitar lista campos e
    valores, e a linha "Campo › Valor" alterna o valor sem trocar de nível;
  - nível 2: cabeçalho com Voltar, nome do campo, "vários valores"/"um valor" e
    Limpar do campo; busca interna quando há mais de 6 opções; caixa (vários
    valores) ou rádio (um valor) e a **contagem de cards** que cada valor traria
    com os demais filtros aplicados (valor com 0 fica esmaecido, mas clicável);
  - teclado: ↑/↓, Enter, Backspace com busca vazia volta ao nível 1, Esc fecha e
    devolve o foco ao botão; rodapé com a dica de teclado e "Limpar tudo".
- Campos, ordem e semântica são exatamente os do painel anterior, inclusive os
  sentinelas de vazio, status múltiplo em lista separada por vírgula, tipos,
  tags, squad e janela de alteração: o mesmo clique produz o mesmo estado de
  filtros (há teste de paridade contra uma cópia congelada do painel anterior).
- A contagem usa a mesma população do board (recorte fixado, busca do
  cabeçalho, visibilidade e preferências de exibição), memoizada por abertura de
  nível.
- A linha de filtros ativos passa a ter **um chip por campo** ("Status: Em
  andamento, Bloqueada"; com muitos valores, "N selecionados"). Clicar no chip
  abre o popover no nível 2 daquele campo; o × remove o campo inteiro e o toast
  oferece "Desfazer", que devolve só aquele campo. Ao fim da linha ficam
  "+ Filtro" e "Limpar tudo" (também com "Desfazer"). O resumo do modo compacto
  lista os mesmos chips.
- Sem mudança de dados salvos: o estado continua em `board-filters:{projectId}`.
  A Árvore continua usando o mesmo estado, com os filtros de cabeçalho dela.
- Código morto removido: o componente `BoardFilters` (seções "filters" e
  "options"), as chaves de exibição dos chips (`ActiveFilterKey`,
  `removeActiveBoardFilter`) e rótulos de i18n sem uso.

## Capabilities

### Modified Capabilities

- `board-filters`: o painel Filtros vira um popover em dois níveis, com busca,
  rápidos, contagem de cards por valor e teclado; o estado neutro de um campo
  passa a ser o campo sem valor (desmarcar ou "Limpar"), distinto do sentinela.
- `active-board-filter-chips`: um chip por campo, que abre o campo no popover;
  o × remove o campo inteiro com "Desfazer"; "+ Filtro" e "Limpar tudo" na linha.
- `toolbar-icon-buttons`: a ação **Filtros** apresenta os filtros em dois níveis
  (campos e valores).
- `done-column-recency`: o recorte por período continua sem mexer em filtros,
  progresso e contadores existentes, com uma exceção: a contagem por valor do
  popover Filtros segue a tela e desconta as concluídas fora do período
  (decisão Q-7, 2026-12-10, depois que a coluna de concluídas entrou na main).

## Impact

- `apps/web/src/components/BoardFilterPopover.tsx` (novo),
  `apps/web/src/components/boardFilterFields.ts` (novo, regras puras dos campos),
  `apps/web/src/components/useBoardFilterLabels.ts` (novo, rótulos),
  `apps/web/src/components/BoardCommandBar.tsx`,
  `apps/web/src/components/ActiveFilterChips.tsx`,
  `apps/web/src/components/CompactFilterSummary.tsx`,
  `apps/web/src/components/BoardFilters.tsx` (fica só o tipo e as regras de
  contagem/limpeza) e `apps/web/src/features/board/BoardScreen.tsx`.
- i18n `board` nos três idiomas (chaves `filter*`).
- Testes de caracterização do P0 e de contrato textual que dependiam do painel
  antigo foram levados ao novo caminho sem perder asserções de efeito.
