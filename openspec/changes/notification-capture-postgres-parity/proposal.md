# Proposal

## Why

No perfil ADVANCED (PostgreSQL), o adapter só gravava eventos de notificação para comentários e prazos. Mutações de item, projeto, membros, sprint, checklist, anexo, link, dependência e log não capturavam `notification_events`, então atribuições, menções em descrição/log, arquivamentos, mudanças de membro e transições de sprint não chegavam ao sino nem ao e-mail. O teste de paridade cobria apenas comentários e não expunha a diferença entre SIMPLE (SQLite) e ADVANCED (PostgreSQL).

Além disso, `sprint.scope_changed` existia no catálogo e nas preferências, mas nenhum fluxo o emitia nem resolvia destinatários, tornando o item inoperante.

## What Changes

- Portar para o adapter PostgreSQL a captura transacional de eventos de notificação já existente no SQLite, mantendo chaves de idempotência, payloads e títulos equivalentes:
  - itens: criação com menção/atribuição, edição com menção/atribuição/atividade, assunção, liberação, movimento, arquivamento e restauração;
  - registros relacionados: checklist, anexo, link, dependência e apontamento de trabalho (incluindo menção em log);
  - projeto e membros: arquivamento, adição em lote, alteração de papel e remoção;
  - sprints: início, conclusão e mudança de escopo.
- Emitir `sprint.scope_changed` nos dois adapters quando um card entra ou sai de uma sprint, inclusive por atualização de relações, lote, vínculo direto e substituição de sprints; expandir o evento para membros do projeto com o item habilitado nas preferências, com resumo indicando entrada/saída e o nome da sprint.
- Estender a suíte de paridade SQLite ↔ PostgreSQL para comparar os eventos capturados nas mutações acima e cobrir a expansão de `sprint.scope_changed`.

## Capabilities

### New Capabilities

- Nenhuma capability nova.

### Modified Capabilities

- `notification-delivery`: captura transacional de eventos com paridade entre SQLite e PostgreSQL, cobertura das mutações de item/projeto/membros/sprint/relacionados e emissão/expansão de `sprint.scope_changed`.

## Impact

- `apps/api/src/db/postgres/adapter.ts`: helpers de captura transacional e chamadas nos fluxos de item, projeto, membros, sprint, checklist, logs, anexos, links e dependências.
- `apps/api/src/db/sqlite/itemUnitOfWork.ts` e `apps/api/src/db/sqlite/adapter.ts`: emissão de `sprint.scope_changed`, captura de vínculos diretos de sprint e adição em lote de membros.
- `apps/api/src/services/notifications/expansion.ts`: resumo e destinatários de `sprint.scope_changed`.
- Testes: `apps/api/src/db/postgres/parity.test.ts`, `apps/api/src/notification-item-capture.test.ts` e `apps/api/src/notification-expansion.test.ts`.
