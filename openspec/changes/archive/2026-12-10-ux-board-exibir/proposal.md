# Proposal

## Why

O menu `Opções` do board mistura ícones sem rótulo, controles que não valem
para a visão atual e um botão de densidade solto na barra. Além disso,
"Ocultar épicos vazios" e "Ocultar histórias vazias" ficam em Opções mas contam
como filtro e são desligados pelo "Limpar", o que confunde: o número do botão
Filtros sobe por algo que não é filtro. É o passo P5 do redesenho de UX do
board (protótipo aprovado em 2026-11-24).

## What Changes

- `Opções` vira `Exibir`, com seções rotuladas: Layout (módulos em hierarquia
  ou abas, histórias em raias ou cards, densidade), Mostrar (subtasks, ocultar
  vazios, expandir/recolher) e Cronograma e dados (recalcular datas, exportar,
  caminho crítico). Cada visão mostra só o que tem efeito nela, com as mesmas
  regras de antes.
- A densidade sai da barra e entra no Exibir.
- "Restaurar padrão" aparece quando alguma preferência de exibição difere do
  padrão e volta só essas preferências, sem mexer nos filtros.
- Ocultar épicos/histórias vazios deixa de contar como filtro e deixa de ser
  desligado pelo "Limpar filtros".

Sem mudança de dados salvos: as preferências continuam em
`board-filters:{projectId}` e a densidade em `board-density`.

## Capabilities

### Modified Capabilities

- `board-filters`: o painel de controles de exibição passa a se chamar Exibir e
  ganha "Restaurar padrão"; ocultar vazios sai da contagem e da limpeza de
  filtros.
- `board-compact-density`: o controle de densidade passa a ficar no menu Exibir.
- `active-board-filter-chips`: as tags mostram só filtros de conteúdo (decisão Q-5);
  preferências de exibição deixam de gerar tag, e tags, resumo compacto e contador
  do botão Filtros passam a contar a mesma coisa.
- `toolbar-icon-buttons`: os controles de visualização do Exibir usam rótulo de
  texto, opções segmentadas e interruptores acessíveis.

## Impact

- `apps/web/src/components/BoardDisplayMenu.tsx` (novo) e
  `apps/web/src/components/BoardCommandBar.tsx`.
- `apps/web/src/components/BoardFilters.tsx`: `countActiveBoardFilters` e
  `clearBoardFilters`.
- i18n `board` nos três idiomas (chaves `display*`).
- Testes de caracterização do P0 que abriam "Opções" ou usavam o botão de
  densidade foram atualizados para o novo caminho, sem perder asserções de
  comportamento.
