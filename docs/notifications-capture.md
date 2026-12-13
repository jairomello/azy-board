# Captura de notificações

Este documento descreve como o módulo de notificações captura fatos de domínio
sem acoplar a mutação ao envio externo. O comportamento normativo está em
`openspec/changes/notifications-module/`; aqui ficam os pontos de integração.

## Regra central

1. A mutação grava `notification_events` na **mesma transação** do domínio.
2. A expansão roda depois do commit, resolve destinatários e preferências e cria
   `notifications` + `notification_deliveries` de forma idempotente.
3. O dispatcher consome a fila, com lease, retry e backoff. Falha de e-mail não
   desfaz a notificação in-app.

## Pontos de captura

| Origem | Chave capturada | Onde |
|---|---|---|
| Criação/atribuição de card | `card.assigned` | `apps/api/src/db/sqlite/itemUnitOfWork.ts` |
| Remoção de responsável | `card.unassigned` | `itemUnitOfWork.ts` (`releaseItem`) |
| Movimento/atualização/arquivamento | `card.followed.activity`, `card.archived` | `itemUnitOfWork.ts` |
| Menção `@email` em descrição | `mention.created` | `itemUnitOfWork.ts` |
| Comentário/registro manual | `card.followed.comment` + `mention.created` | `apps/api/src/db/sqlite/adapter.ts` (`createItemLog`) |
| Checklist | `card.followed.activity` | `adapter.ts` (`emitChecklistUpdated`) |
| Anexo, link, dependência | `card.followed.activity` | `adapter.ts` (`emitItemUpdatedSync`) |
| Sprint iniciada/concluída | `sprint.started`, `sprint.finished` | `adapter.ts` (`transitionSprint`) |
| Membros e projeto | `project.member_*`, `project.archived` | `adapter.ts` |
| Prazos | `card.due_soon`, `card.overdue` | `apps/api/src/services/notifications/dueScanner.ts` |

O PostgreSQL segue o mesmo contrato nos pontos equivalentes do adapter e nas
migrations `0037_notifications.sql`.

## Idempotência

Cada evento possui `idempotency_key` único por tenant. O índice
`notification_events_tenant_idempotency_unique` garante que reprocessar a mesma
mutação não cria outro evento.

Formatos usados:

- Mutação de item: `<eventKey>:<itemId>:<correlationId|idempotencyKey>:<suffix>`
- Item dependente: `<eventKey>:<itemId>:<correlationId>:<section>`
- Projeto: `<eventKey>:<projectId>:<correlationId>:<suffix>`
- Prazo: `due:<itemId>:<dueDate>:<due_soon|overdue>`

`correlationId` vem do comando (`context.mutation.correlationId`) ou da chave de
idempotência (`context.idempotency.key`). Sem ambos, a captura gera um id novo
para aquela mutação.

## Menções

V1 usa `@email` no texto (ex.: `@maria@empresa.com`). O parser está em
`packages/domain/src/notifications.ts` (`extractMentionEmails`). A expansão
resolve o e-mail para um membro atual do projeto; e-mails fora do projeto são
descartados. Não há editor estruturado de menções nesta versão.

## Verificação

Os testes de captura ficam em:

- `apps/api/src/notification-events.test.ts`
- `apps/api/src/notification-item-capture.test.ts`
- `apps/api/src/notification-expansion.test.ts`
- `apps/api/src/notification-due.test.ts`
- `apps/api/src/item-watch.test.ts`
