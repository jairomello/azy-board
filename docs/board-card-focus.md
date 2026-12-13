# Foco de cards no board

O board aceita destacar um ou mais cards de forma transitória. O foco não altera
dados, não abre modal e não é persistido entre sessões.

## URL

```
/projects/<projectId>/board?focus=<cardId>[,<cardId>...]
```

- Até **20 IDs** únicos; vazios e repetidos são descartados.
- IDs inexistentes, arquivados ou de outro projeto são ignorados sem revelar
  conteúdo.
- O parâmetro legado `?itemId=` continua abrindo o modal do card.

## Evento de UI

Integrações em execução podem usar o mesmo contrato:

```ts
window.dispatchEvent(new CustomEvent('azyboard:focus-cards', {
  detail: { itemIds: ['card-1', 'card-2'] },
}))
```

O Azy Agent ainda não expõe tool para isso; a integração futura deve reutilizar
o evento ou navegar para a URL com `focus`.

## Comportamento

- Rola até o primeiro card e aplica contorno de destaque em todos os alvos.
- Suspende temporariamente busca, filtros, recorte fixado, módulo ativo, período
  da coluna de concluídas e visão que escondam o card; **restaura tudo** ao
  dispensar.
- Visão Árvore/Unificada alterna temporariamente para Kanban.
- Barra de foco mostra posição (“1 de N”), anterior/próximo e fechar.
- `Esc` ou clique fora dos cards/barra dispensa; clique no card mantém o foco e
  pode abrir o modal. Com modal aberto, `Esc` pertence ao modal.
- Com `prefers-reduced-motion`, não há pulso; o contorno e a rolagem instantânea
  permanecem.
- Notificações com card usam `?focus=<itemId>`.
