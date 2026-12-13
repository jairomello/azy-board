# Design

## Context

O módulo já possui expansão central (`expandEvent`), scanner de prazos (`scanDueNotifications`), boletim (`runNotificationDigestRound`) e dispatcher (`runNotificationDispatchRound`). Hoje nenhum deles consulta o estado do projeto: o scanner só olha o status do item, a expansão não checa `projects.is_archived` e a fila pode enviar entregas de projeto arquivado. Ver `proposal.md` para a motivação e a spec `notification-project-eligibility` para o contrato.

## Goals / Non-Goals

**Goals:**

- Uma única classificação de projeto elegível/inelegível, extensível a estados futuros.
- Nenhuma notificação nova nem entrega para projeto inelegível, exceto o aviso final de arquivamento.
- Rotinas sem custo desnecessário com projetos abandonados.
- Preservar histórico e permitir retomada após desarquivamento.

**Non-Goals:**

- Adicionar agora um campo de status/situação ao projeto.
- Alterar o fluxo de arquivamento/desarquivamento existente.
- Reenviar entregas suprimidas ou expurgar notificações do projeto arquivado.
- Criar nova UI ou tool de agente/MCP.

## Decisions

### 1. Predicado único no domínio, fail-closed

Adicionar em `packages/domain` uma função pura `isProjectEligibleForNotifications` e um conjunto explícito de estados elegíveis. O input aceita `isArchived` e um futuro `notificationStatus`. Regras:

- `isArchived: true` → inelegível.
- `notificationStatus` ausente → elegível quando não arquivado (estado atual).
- `notificationStatus` presente → elegível apenas se estiver no conjunto de estados ativos/vigentes.
- Qualquer estado desconhecido → inelegível.

Assim, quando o projeto ganhar status, basta mapear os estados ativos no conjunto e passar o status aos chamadores; nenhuma rotina precisa de nova condição. Alternativa descartada: repetir `if (project.isArchived)` em cada serviço, que divergiria na primeira mudança de ciclo de vida.

### 2. Expansão curto-circuita antes de destinatários

Em `expandEvent`, depois de resolver o `projectId` e antes de `resolveRecipients`:

- Se não há projeto, segue o fluxo atual.
- Se o evento é `project.archived`, segue mesmo com o projeto já arquivado (último aviso).
- Caso contrário, consulta o estado do projeto e retorna sem criar nada quando inelegível.

Para evitar consulta por evento, `expandPendingNotificationEvents` mantém um cache por rodada `Map<tenantId:projectId, boolean>`. O cache vale só para a rodada; eventos seguintes releem o estado. Adicionar ao port de expansão `getProjectNotificationState(tenantId, projectId)` retornando `{ isArchived }` (e, no futuro, o status), mantendo o domínio responsável pela decisão.

### 3. Scanner filtra no SQL; boletim filtra na composição

- `listDueItems` passa a fazer join com `projects` e exigir projeto não arquivado. Além de correto, evita carregar itens que seriam descartados. No futuro, a consulta pode expor o status e usar o mesmo predicado.
- `listDigestNotifications` passa a retornar `projectArchived` (e futuramente o status) e o serviço filtra com `isProjectEligibleForNotifications`. Notificações de projeto arquivado permanecem na lista, mas não entram em novos boletins.

### 4. Dispatcher revalida antes de cada envio

Antes de chamar o provedor, o dispatcher consulta o estado do projeto da entrega e, se inelegível, chama `markSuppressed(..., 'PROJECT_INELIGIBLE')`. A consulta é por entrega (não por rodada) para respeitar arquivamento no meio da rodada; o volume é limitado pelo lote. Entregas sem projeto seguem normalmente.

### 5. Supressão em lote no arquivamento

A rota de arquivamento, após atualizar `isArchived`, chama um serviço `suppressPendingDeliveriesForProject` que marca como `SUPPRESSED` apenas entregas `PENDING` do projeto, com `last_error_code = 'PROJECT_ARCHIVED'`. A operação é idempotente e retorna a quantidade. `SENDING` em andamento não é interrompida, mas o dispatcher revalida antes de enviar; `SENT`/histórico não muda. Falha na limpeza é logada e o dispatcher continua como barreira.

Alternativa descartada: apagar entregas pendentes. Perderia rastreabilidade e dificultaria auditoria.

### 6. Alinhamento com o filtro por projeto

A consulta da futura lista de filtros por projeto (`notification-project-filters`) deve excluir projetos inelegíveis usando o mesmo predicado. Como aquela change ainda não foi implementada, esta change entrega a função e o teste de contrato; a implementação do filtro deve consumi-la em vez de repetir `isArchived`.

### 7. Histórico e desarquivamento

Nenhuma consulta do centro ou contador é alterada. Desarquivar apenas volta a tornar o projeto elegível; entregas suprimidas continuam suprimidas. Não há backfill nem reprocessamento de eventos antigos.

## Risks / Trade-offs

- **Cache de expansão com arquivamento no meio da rodada** → o lote é curto e o dispatcher revalida antes do envio; o pior caso é criar uma notificação que não será enviada por e-mail e ficará visível no sino.
- **Consulta extra por entrega no dispatcher** → índice por projeto e lote padrão de 50; o custo é menor que enviar e-mail indevido.
- **Aviso de arquivamento ainda passa** → intencional e explicitamente limitado ao evento `project.archived`.
- **Estado futuro não mapeado fica inelegível** → comportamento fail-closed; o projeto precisa ser classificado para voltar a notificar.
- **Histórico de projeto arquivado permanece visível** → decisão de produto; a UI existente já informa retenção.

## Migration Plan

1. Publicar o predicado e os adapters/consultas; não há mudança de schema.
2. Publicar expansão, scanner, boletim, dispatcher e supressão no arquivamento.
3. Validar com testes e smoke em SIMPLE/ADVANCED; projetos já arquivados passam a ser ignorados imediatamente.
4. Rollback: reverter o código; dados e histórico permanecem intactos.

## Open Questions

Nenhuma pendente.
