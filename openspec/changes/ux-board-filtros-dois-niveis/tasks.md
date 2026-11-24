# Tasks

## 1. Popover Filtros em dois níveis

- [x] 1.1 `boardFilterFields`: campos, ordem e semântica do painel anterior (um valor, vários valores, sentinela de vazio, status em lista separada por vírgula), remoção/restauração de um campo e estado usado na contagem.
- [x] 1.2 `BoardFilterPopover`: nível 1 (busca, Em uso, Rápidos, Campos, "Campo › Valor") e nível 2 (Voltar, "vários valores"/"um valor", Limpar do campo, busca interna com mais de 6 opções, caixa/rádio, contagem), rodapé com dica e "Limpar tudo".
- [x] 1.3 Teclado: ↑/↓, Enter, Backspace com busca vazia volta, Esc fecha e devolve o foco ao botão Filtros.
- [x] 1.4 Portal no `<body>` com posição fixa (mesmo cálculo do Exibir), clique dentro não fecha, clique fora fecha, chips não contam como "fora", exclusivo com o Exibir também quando aberto por fora.
- [x] 1.5 Contagem por valor no `BoardScreen` com a mesma população do board (`selectBoardCards`, recorte fixado e busca do cabeçalho), memoizada por abertura de nível.

## 2. Chips por campo

- [x] 2.1 Um chip por campo ("N selecionados" com muitos valores), clique abre o nível 2 do campo, × remove o campo com "Desfazer" no toast.
- [x] 2.2 "+ Filtro" e "Limpar tudo" (com "Desfazer") ao fim da linha; resumo compacto com os mesmos chips.

## 3. Limpeza

- [x] 3.1 Remover o componente `BoardFilters` (seções "filters"/"options"), `ActiveFilterKey`/`removeActiveBoardFilter`, o contexto visual ignorado dos chips e rótulos de i18n sem uso.
- [x] 3.2 Rótulos novos em pt-BR, en e es (`bun run check:i18n`).

## 4. Verificação

- [x] 4.1 Testes novos antes da implementação (reprovando no código anterior): modelo, popover, paridade, chips e ligações no `BoardScreen`.
- [x] 4.2 Teste de paridade contra a cópia congelada do painel anterior (`test/fixtures/BoardFiltersLegado.tsx`): todo campo e valor, partindo do neutro, de outro valor e do próprio valor, sequências nos campos múltiplos, "Limpar" do campo e rápidos.
- [x] 4.3 Testes de caracterização do P0 e contratos textuais levados ao novo caminho sem perder asserções (comentários "P6:").
- [x] 4.4 Prova de mutação no código novo, todas reprovadas.
- [x] 4.5 `bun run check`, `bun run openspec:validate`, `bun run check:docs`, `bun run check:i18n`, `bun run check:frontend-tests` verdes.
