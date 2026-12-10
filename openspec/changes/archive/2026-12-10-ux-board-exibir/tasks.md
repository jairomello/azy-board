# Tasks

## 1. Menu Exibir

- [x] 1.1 `BoardDisplayMenu` com seções Layout, Mostrar e Cronograma e dados, mesmas regras de visibilidade por visão e modo de projeto do antigo Opções.
- [x] 1.2 Densidade como controle segmentado no Exibir; botão de densidade removido da barra (a % de progresso no compacto continua na barra).
- [x] 1.3 "Restaurar padrão" só fora do padrão, restaurando as cinco preferências de exibição e a densidade sem tocar nos filtros.
- [x] 1.4 Exportar pelo Exibir fecha o menu antes de abrir o diálogo, como antes.
- [x] 1.5 Rótulos novos em pt-BR, en e es (`bun run check:i18n`).

## 2. Vazios fora da contagem de filtros

- [x] 2.1 `countActiveBoardFilters` e `clearBoardFilters` deixam de contar e de limpar `hideEmptyEpics`/`hideEmptyStories`.

## 3. Verificação

- [x] 3.1 Testes de caracterização atualizados para o novo caminho (Exibir, densidade no menu) sem perder asserções; testes novos do `BoardDisplayMenu`.
- [x] 3.2 Prova de mutação no código novo: 31 mutações, todas reprovadas.
- [x] 3.3 `bun run check`, `bun run openspec:validate`, `bun run check:docs`, `bun run check:i18n` verdes.

## 4. Correções da refutação

- [x] 4.1 Menu Exibir dentro da tela em qualquer largura (fixo nas laterais abaixo de `sm`, com rolagem interna): em 390 px "Recolher tudo" não era alcançável.
- [x] 4.2 Tags e resumo compacto só com filtros de conteúdo (Q-5), coerentes com o contador do botão Filtros.
- [x] 4.3 Texto de ajuda da densidade corrigido (compacta esconde só o caminho do card); botão do menu em es = "Vista".
- [x] 4.4 Interruptores com descrição acessível; segmentado de Módulos oculto quando os módulos estão ocultos no projeto.
- [x] 4.5 Testes das correções e prova de mutação: 16 mutações, todas reprovadas.
- [x] 4.6 Segunda refutação (navegador em 390/768/1024/1440 px): o menu ficava preso no contexto de empilhamento da barra, atrás das faixas "+" da Árvore e do botão do Azy Agent, e o `fixed` virava relativo à barra. O menu passa a ser desenhado num portal no `<body>`, com posição fixa calculada a partir do botão, altura limitada à tela e camada acima do Azy Agent (6 testes, 7 mutações reprovadas).

