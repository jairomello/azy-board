# Design

## Context

O board já recebe `?itemId=` e abre o modal, mas o link das notificações usa `?item=` e nenhum dos dois destaca o card. O estado de busca, filtros, recorte fixado e visão é mantido no `BoardScreen`; cards são renderizados por `BoardColumns` via `KanbanCard`. O card pode estar em coluna recolhida, fora da busca, excluído por filtro ou em visão diferente do Kanban. Ver a spec `board-card-focus` para o contrato.

## Goals / Non-Goals

**Goals:**

- Foco transitório confiável para um ou vários cards, sem alterar dados.
- Localizar o card mesmo com busca/filtros/recorte/coluna/visão conflitantes.
- Reutilizar o mesmo contrato por URL e evento de UI.
- Destaque acessível, com dispensa previsível e restauração da visão.

**Non-Goals:**

- Tool ou comando do Azy Agent/MCP nesta change.
- Persistir foco ou criar preferência de destaque.
- Alterar a lógica de filtros, busca ou agrupamento do board.
- Destacar cards em modal, notificação ou outras telas.

## Decisions

### 1. Contrato `focus` por URL, limitado e validado

O parâmetro `?focus=<id1>,<id2>` aceita até 20 IDs únicos. O BoardScreen normaliza a lista (trim, dedupe, limite) e valida contra os itens do projeto carregados (`scopedAllItems`/`allItems`). **Não** usa o `itemId` legado: `itemId` continua abrindo o modal para compatibilidade. O link de notificação passa a gerar `/projects/<projectId>/board?focus=<itemId>` em `expansion.ts`.

Alternativa descartada: reaproveitar `item` sem alterar a URL. O parâmetro atual não tem contrato claro e não suporta múltiplos cards.

### 2. Overrides temporários em vez de mutar filtros salvos

Criar um estado `focusState` no BoardScreen com:

```ts
{ ids: string[], validIds: string[], missing: number, restore: { searchQuery, filters, pinnedResult, view, activeModuleId, doneColumnPeriod } }
```

Enquanto o foco está ativo, o board calcula valores efetivos:

- `searchQuery` efetiva = `''` (o texto digitado é preservado em `focusState.restore`);
- `filters` efetivos = filtros neutros (`clearBoardFilters`) sem gravar no `localStorage`;
- `pinnedResult` efetivo = `null`;
- `view` efetiva = `kanban` se a visão atual não for Kanban;
- `activeModuleId` efetivo = `null` se o módulo esconder o alvo;
- visão de coluna concluída efetiva = período aberto quando o alvo estiver nela.

Ao dispensar, o estado anterior volta exatamente, pois nunca foi sobrescrito. O toast/aviso informa “visão ajustada para localizar o card”.

Alternativa descartada: chamar `setFilters(clear...)`, que persistiria a mudança e faria o usuário perder a configuração.

### 3. Resolução dos alvos e estados indisponíveis

`resolveFocusTargets(ids, items)` separa:

- válidos: itens do projeto exibíveis no board (não arquivados);
- ausentes: IDs inexistentes, de outro projeto ou arquivados.

IDs inválidos não geram erro nem revelam dados. Se nenhum alvo for válido, não há override de visão nem destaque; mostra-se mensagem genérica. Se alguns forem válidos, destaca os válidos, informa a quantidade ignorada e mantém a navegação apenas entre os válidos.

### 4. Destaque visual e rolagem

Adicionar ao `KanbanCard` as props `focusIndex?: number` e `focusCount?: number` e um `data-card-id` estável. O destaque usa contorno/anel de alto contraste, badge “1/3” e `aria-current="true"`. `BoardColumns` repassa as props.

Após o render dos alvos, o BoardScreen consulta `[data-card-id="<id>"]` do primeiro alvo e chama `scrollIntoView({ block: 'center', behavior: prefersReducedMotion ? 'auto' : 'smooth' })`. Uma região `aria-live="polite"` anuncia “Card X de Y em foco: <título>”. Com `prefers-reduced-motion`, não há pulso; o contorno permanece.

Barra de foco no topo do board: contador, botões anterior/próximo (quando >1) e “Fechar” (Esc). Navegação move o destaque atual e rola até ele.

### 5. Dispensa sem sequestrar eventos

O board registra `keydown` para `Escape` somente quando não há modal aberto (`itemModalId`, story/epic/modals). O clique fora é detectado em `pointerdown` no container do board, ignorando `closest('[data-card-id]')` e a barra de foco. Dispensar:

1. Remove o parâmetro `focus` com `history.replaceState`/navegação replace, preservando os demais parâmetros.
2. Limpa `focusState`, restaurando os valores efetivos.
3. Devolve o foco do teclado ao board ou ao elemento que abriu o foco.

Interações dentro do card focado não disparam dispensa; o modal pode abrir normalmente.

### 6. Evento de UI para integrações futuras

Contrato documentado em `docs/board-card-focus.md`:

```ts
window.dispatchEvent(new CustomEvent('azyboard:focus-cards', {
  detail: { itemIds: ['id-1', 'id-2'] },
}))
```

O BoardScreen escuta o evento e aplica o mesmo `focusState` da URL. O Azy Agent não recebe tool nesta change; quando receber, poderá emitir o evento ou navegar para a URL com `focus`.

### 7. Notificação

Alterar `linkUrl` em `expansion.ts` de `?item=` para `?focus=`. Templates e testes de e-mail que citam o link continuam funcionando com o novo parâmetro. Notificações sem item mantêm o link atual para o board.

## Risks / Trade-offs

- **Filtros suspensos podem confundir** → barra de foco explica o ajuste e restaura tudo ao dispensar.
- **Card em coluna concluída com período restrito** → override abre o período; se o card não estiver carregado, é tratado como ausente e a mensagem é genérica.
- **Muitos IDs na URL** → limite de 20 e dedupe; IDs inválidos são descartados silenciosamente.
- **Clique fora em áreas interativas** → `pointerdown` verifica card e barra antes de dispensar; modais e menus têm precedência.
- **Rolagem após render assíncrono** → efeito reexecuta quando `allItems`/`focusState` mudam e usa `requestAnimationFrame` para aguardar o layout.
- **Visão alternativa** → troca temporária para Kanban e restaura a visão ao dispensar; pode haver um flash de layout, mitigado pela troca ocorrer antes da primeira pintura útil.

## Migration Plan

1. Publicar o contrato de URL/evento e o destaque no board.
2. Trocar o link de notificação para `focus`.
3. Documentar o contrato e cobrir com testes; `itemId` continua abrindo o modal.
4. Rollback: reverter o link para `item`/manter `itemId`; o parâmetro `focus` é inerte sem o código.

## Open Questions

Nenhuma pendente.
