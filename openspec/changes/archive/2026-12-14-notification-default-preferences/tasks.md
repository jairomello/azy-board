# Tasks

## 1. Catálogo e versão

- [x] 1.1 Atualizar no catálogo compartilhado os defaults de `card.due_soon` e `card.overdue` para e-mail desligado, mantendo sino/imediato; verificar com teste de contrato dos defaults.
- [x] 1.2 Atualizar `sprint.started`, `sprint.finished` e `sprint.scope_changed` para sino e e-mail desligados, preservando os momentos definidos; verificar com teste de contrato.
- [x] 1.3 Atualizar `project.member_added` e `project.member_removed` para e-mail desligado, preservando sino e momento; verificar com teste de contrato.
- [x] 1.4 Incrementar `NOTIFICATION_CATALOG_VERSION` para `2` e confirmar que os demais itens permanecem inalterados; verificar com teste que congela a tabela completa de defaults.

## 2. Resolução, API e entrega

- [x] 2.1 Cobrir a matriz de resolução sem preferência, com preferência do usuário, com override do tenant e com item obrigatório; verificar com testes de `resolveNotificationPreference`/API de preferências.
- [x] 2.2 Garantir que a API `GET /api/notifications/preferences` devolva os novos estados e a contagem coerente para usuário sem preferências; verificar com teste HTTP.
- [x] 2.3 Garantir que nenhuma entrega de e-mail seja criada por `due_soon`/`overdue`, sprints ou entrada/saída de membro para usuário sem preferência; verificar com teste de expansão/entregas.
- [x] 2.4 Garantir que preferência explícita continue vencendo o novo default; verificar com teste de usuário que ativou e-mail de prazo e recebeu entrega.
- [x] 2.5 Garantir que override administrativo existente continue vencendo e que salvar um novo override capture os novos defaults; verificar com teste de catálogo administrativo.

## 3. Interface da conta

- [x] 3.1 Validar que a seção de notificações em `/account` exibe os novos estados e o resumo “no sino / por e-mail” para usuário sem preferências; verificar com teste de componente.
- [x] 3.2 Validar “Restaurar padrões” retornando exatamente aos novos defaults; verificar com teste de componente.
- [x] 3.3 Confirmar que nenhum texto novo é necessário e que pt-BR/en/es continuam alinhados; verificar com `bun run check:i18n`.

## 4. Documentação e verificação

- [x] 4.1 Registrar a tabela de defaults e a regra de precedência em `docs/notifications-default-preferences.md` e linkar no índice de docs; verificar com `bun run check:docs`.
- [x] 4.2 Executar a suíte de notificações e da conta para regressão; verificar com `bun test --isolate` dos arquivos afetados.
- [x] 4.3 Rodar `bun run check`, `bun run check:docs` e `bun run openspec:validate`; verificar saída verde.
- [x] 4.4 Validar localmente a tela de preferências e uma notificação de prazo sem e-mail; registrar evidência.

## Workflow follow-up

- Arquivar a change com `bunx openspec archive notification-default-preferences --yes` após aprovação, aplicando os deltas em `openspec/specs/`.
