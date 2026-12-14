# Tasks

## 1. Contrato e resolução do foco

- [x] 1.1 Implementar `parseFocusIds`/`normalizeFocusIds` com limite de 20, trim, dedupe e descarte de vazios; verificar com testes de lista única, múltipla, repetida, vazia e acima do limite.
- [x] 1.2 Implementar `resolveFocusTargets(ids, items)` separando válidos e ausentes (inexistente, arquivado ou outro projeto), sem expor conteúdo; verificar com testes de todos válidos, mistos e nenhum válido.
- [x] 1.3 Adicionar o listener do evento `azyboard:focus-cards` no BoardScreen com o mesmo parsing/limite da URL; verificar com teste de evento válido, inválido e múltiplo.

## 2. Foco, ajuste de visão e dispensa no board

- [x] 2.1 Criar o estado de foco com snapshot de busca, filtros, recorte fixado, visão, módulo ativo e período da coluna concluída, sem gravar em `localStorage`; verificar com teste de ativação e restauração exata.
- [x] 2.2 Aplicar overrides efetivos para localizar os cards: suspender busca, filtros conflitantes, recorte fixado, módulo oculto e trocar para Kanban quando necessário; verificar com testes de card oculto por busca, filtro, recorte, módulo e visão alternativa.
- [x] 2.3 Abrir coluna concluída recolhida/período restrito quando o alvo estiver nela e restaurar o estado anterior ao dispensar; verificar com teste de coluna fechada e de período.
- [x] 2.4 Rolar até o primeiro alvo e implementar navegação anterior/próximo para foco múltiplo com contador e rolagem; verificar com teste de múltiplos cards e ordem dos alvos.
- [x] 2.5 Implementar a barra de foco, mensagens de ajuste e aviso de alvos ignorados; verificar com teste de foco único, múltiplo e parcialmente inválido.
- [x] 2.6 Implementar dispensa por `Esc`, clique fora dos cards/barra e botão fechar, limpando `focus` da URL sem recarregar e preservando outros parâmetros; verificar com testes de cada gatilho e de modal aberto.
- [x] 2.7 Garantir acessibilidade: `aria-current`, região `aria-live`, rótulos da barra, foco de teclado e `prefers-reduced-motion` sem pulso; verificar com testes de teclado/rótulos e simulação de movimento reduzido.

## 3. Destaque visual e link de notificação

- [x] 3.1 Adicionar a `KanbanCard` as props de foco e `data-card-id`, com destaque de alto contraste e badge de posição, repassadas por `BoardColumns`; verificar com teste de card focado/não focado e classes/labels.
- [x] 3.2 Alterar o `linkUrl` de notificações com card para `/projects/<id>/board?focus=<itemId>` e manter notificações sem card inalteradas; verificar com teste de expansão e de templates/link.
- [x] 3.3 Preservar o comportamento legado de `?itemId` abrindo o modal; verificar com teste de regressão do BoardScreen.

## 4. Documentação e integração

- [x] 4.1 Documentar o contrato `focus`, o evento `azyboard:focus-cards`, limite, descarte de inválidos e comportamento de dispensa em `docs/board-card-focus.md`; verificar com `bun run check:docs`.
- [x] 4.2 Executar a suíte do board e das notificações para regressão; verificar com `bun test --isolate` dos arquivos afetados.
- [x] 4.3 Rodar `bun run check`, `bun run check:docs` e `bun run openspec:validate`; verificar saída verde.
- [x] 4.4 Validar manualmente no ambiente local: abrir notificação, localizar card com filtros ativos, navegar em foco múltiplo e dispensar com `Esc`/clique fora; registrar evidência.

## Workflow follow-up

- Arquivar a change com `bunx openspec archive board-card-focus --yes` após aprovação, aplicando os deltas em `openspec/specs/`.
