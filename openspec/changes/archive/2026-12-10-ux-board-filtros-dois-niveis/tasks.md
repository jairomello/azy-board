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

## 5. Correções da refutação

Refutação do P6 (testes de componente e navegador real). Cada item tem teste que reprovava antes da correção e mutação de prova (todas reprovadas).

- [x] 5.1 D1 — Esc, ↑/↓ e Enter depois de "Limpar" (nível 2) e "Limpar tudo" (rodapé): quando o botão focado some, o foco volta à busca ou à lista (`useLayoutEffect` no `BoardFilterPopover`); o popover tem `tabIndex=-1`, então clique numa área sem foco não leva o foco ao `<body>`.
- [x] 5.2 D2 — "Desfazer" do × e do "Limpar tudo" vale só no projeto de origem: a ação confere o projeto atual e a troca de projeto descarta o toast (`toast` devolve o id; `dismiss(id)` novo no `ToastProvider`).
- [x] 5.3 D3 — campo com valor fora da lista de Campos (Módulo com módulos ocultos e `moduleId` do Azy Agent): aparece em "Em uso" e o chip abre o nível 2 do campo (`describeField` na barra); sem valor, continua fora.
- [x] 5.4 Centro de Custo sem cadastro mostra "Nenhum centro de custo cadastrado" (não selecionável), equivalente à opção desabilitada do select antigo; o teste de `boardFilterFields` passou a verificar o que o nome dele promete.
- [x] 5.5 Contagem = o que a tela mostra (`selectVisibleBoardCards`): histórias exibidas como card, aba de módulo ativa com Módulos em abas, Unificado; sem contagem na Árvore.
- [x] 5.6 Contagem por faceta nos campos de vários valores mantida e explicada: rótulo acessível e título "N cards com este valor, considerando os outros filtros".
- [x] 5.7 Resumo compacto em portal no `<body>` com posição fixa (`popoverBelow`, agora em `popoverPosition.ts`), dentro da tela em 768 e 1024 px.
- [x] 5.8 Lacunas de teste fechadas: paridade de rótulo + valor de todo campo contra o painel congelado (M02), contagem com recorte fixado (M04), Desfazer do "Limpar tudo" só com campos de conteúdo (M05), × do campo aberto fecha o popover (M10), resumo compacto fecha ao editar (M11) e conta campos (M12), Esc não vaza para modal atrás (M06).
- [x] 5.9 Verificação: `bun run check` (2741 testes), `openspec:validate`, `check:i18n`, `check:frontend-tests`, `check:docs` verdes; arquivos tocados com `--randomize --seed=111` e `--seed=112`. O teste de paridade ganhou limite de 20 s (como as ligações do BoardScreen): sob carga alta da máquina, os laços exaustivos passavam dos 5 s padrão.

## 6. Reencaixe sobre a main com Exibir (#41) e coluna de concluídas (#39)

Refutação da rodada 3, sobre a main f984bff. Cada item tem teste que reprova sem a correção (mutação de prova).

- [x] 6.1 Teste do P5 "dois status" passa a exigir um chip por campo: chip, resumo compacto e contador = 1.
- [x] 6.2 Botão Filtros no celular: rótulo `sr-only` (leitor de tela lê "Filtros" e o contador) e tooltip; antes ficava sem nome acessível abaixo de `sm`.
- [x] 6.3 D1 — contagem por valor desconta as concluídas que o período da coluna de concluídas esconde (`withoutCardsOutsideDonePeriod`, mesma regra de `applyDoneColumnView`). Decisão Q-7: a contagem segue a tela; delta MODIFIED em `done-column-recency` registra a exceção.
- [x] 6.4 D2 — sair do board (desmontar a tela) descarta os toasts de "Desfazer" e um clique atrasado não grava nada.

