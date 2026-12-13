# Elegibilidade de projetos nas notificações

Apenas projetos **ativos/vigentes** participam das notificações e das rotinas do
módulo. A regra é única e vive em `isProjectEligibleForNotifications`
(`packages/domain`); expansão, scanner de prazos, boletim, dispatcher e a lista
de filtros por projeto devem consumi-la em vez de repetir `isArchived`.

## O que a regra decide

- `isArchived: true` → inelegível.
- Sem estado explícito → elegível quando não arquivado (estado atual do produto).
- Estado explícito → elegível apenas se estiver em
  `NOTIFICATION_ELIGIBLE_PROJECT_STATUSES` (hoje apenas `ACTIVE`).
- Estado desconhecido → inelegível (fail-closed).

Quando o projeto ganhar status/situação, basta classificar os estados
ativos/vigentes nesse conjunto e passar o status aos chamadores. Concluídos,
paralisados, cancelados, arquivados e equivalentes não entram nas rotinas.

## Arquivamento

- O evento `project.archived` é a **última notificação permitida** do projeto.
- Depois dele, nenhum outro evento do projeto gera notificação ou entrega.
- Entregas `PENDING` do projeto são marcadas como `SUPPRESSED` com
  `PROJECT_ARCHIVED`; `SENT`/histórico não mudam e `SENDING` não é interrompida.
- O dispatcher revalida o projeto antes de cada envio e suprime com
  `PROJECT_INELIGIBLE` se necessário (defesa em profundidade).
- Falha na limpeza em lote não desfaz o arquivamento; o dispatcher continua
  impedindo o envio.

## Rotinas

- **Expansão**: descarta o evento antes de resolver destinatários/preferências,
  exceto `project.archived`; cache por rodada evita consulta repetida.
- **Scanner de prazos**: a consulta já filtra projetos arquivados.
- **Boletim**: notificações de projeto inelegível não entram em novos boletins.
- **Dispatcher**: revalida por entrega antes de chamar o provedor.

Eventos sem projeto (alertas operacionais e escopo de conta) não são afetados.

## Histórico, desarquivamento e filtros

- Notificações existentes de projeto arquivado continuam visíveis, contadas e
  consultáveis até o expurgo; não há alteração retroativa.
- Desarquivar volta a permitir novos eventos; entregas suprimidas não são
  reenviadas automaticamente.
- A lista de projetos para configurar notificações (`notification-project-filters`)
  mostra apenas projetos elegíveis; alternar um projeto inelegível responde
  como recurso inexistente.
