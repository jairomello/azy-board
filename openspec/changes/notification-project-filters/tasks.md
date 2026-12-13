# Tasks

## 1. Persistência e consulta de projetos elegíveis

- [x] 1.1 Criar a tabela de exclusões de projeto por usuário no schema SQLite e no schema PostgreSQL, com chave composta `(tenant_id, user_id, project_id)`, FKs compostas, cascata e índice de leitura; verificar com geração drizzle, revisão do SQL e existência nos dois schemas.
- [x] 1.2 Escrever as migrations SQLite e PostgreSQL equivalentes, sem backfill; verificar com `bun run test:migrations` e `postgres/parity.test.ts` verdes.
- [x] 1.3 Adicionar o port de filtros de projeto com leitura das exclusões do tenant, consulta paginada de projetos elegíveis (membership ou gestor, ativos, tenant/usuário explícitos) e alternância idempotente; verificar com testes do adapter SQLite cobrindo inclusão, exclusão e estado padrão ligado.
- [x] 1.4 Implementar a mesma semântica no adapter PostgreSQL; verificar com o teste ADVANCED de notificações e paridade de comportamento com SQLite.

## 2. Expansão, API e documentação

- [x] 2.1 Aplicar o filtro em `expandEvent` antes da resolução de preferências, ignorando eventos sem projeto; verificar com teste de expansão em projeto desligado (sem notificação nem entrega) e habilitado (notificação e entrega).
- [x] 2.2 Adicionar cache por rodada das exclusões por tenant/usuário em `expandPendingNotificationEvents`, sem persistir estado entre rodadas; verificar com teste de múltiplos eventos e de mudança de filtro entre rodadas.
- [x] 2.3 Implementar `GET /api/notifications/project-filters` com paginação determinística e estado `enabled`; verificar com teste de página, `hasMore`, usuário sem projetos e isolamento por tenant.
- [x] 2.4 Implementar `PUT /api/notifications/project-filters/:projectId` idempotente, validando participação/gestão e respondendo `404` genérico para projeto inelegível; verificar com testes de ligar, desligar, repetir e cross-tenant.
- [x] 2.5 Garantir que as rotas do filtro respeitem o flag de notificações e o `projectScope` da API Key; verificar com testes de flag desligado (404) e escopo restrito.
- [x] 2.6 Documentar o filtro global, o padrão habilitado, a interação com obrigatórios/alertas e os endpoints em `docs/notifications-project-filters.md`; verificar com `bun run check:docs`.

## 3. Interface na conta e i18n

- [x] 3.1 Criar a subseção “Projetos” em `NotificationPreferencesSection` com carregamento da primeira página, resumo de habilitados e botão “Carregar mais”; verificar com teste de componente cobrindo lista, paginação e estado vazio.
- [x] 3.2 Implementar o toggle por projeto com atualização otimista, reversão em erro, remoção de projeto inelegível e feedback acessível; verificar com teste de componente de sucesso, erro e `404`.
- [x] 3.3 Garantir acessibilidade por teclado, rótulos, foco e contraste do novo bloco; verificar com teste de teclado/rótulos e revisão dos controles nativos.
- [x] 3.4 Adicionar textos em pt-BR, en e es para a subseção, toggles, resumo, estados de erro/vazio e confirmação; verificar com `bun run check:i18n`.
- [x] 3.5 Ocultar a subseção e não disparar consultas quando o flag de notificações estiver desligado; verificar com teste de conta com o flag desligado.
- [x] 3.6 Transformar o bloco Projetos em accordion recolhido por padrão, carregando a lista apenas na primeira abertura e reaproveitando ao reabrir; verificar com teste de componente que não consulta antes de expandir e consulta depois.

## 4. Integração e regressão do módulo

- [x] 4.1 Executar a suíte de notificações (expansão, centro, preferências, entrega, convites e ausência limpa) para garantir que o filtro não altera histórico, contador, boletim ou alertas operacionais; verificar com `bun test --isolate` dos arquivos do módulo.
- [x] 4.2 Rodar `bun run check`, `bun run check:docs`, `bun run openspec:validate` e o smoke com `SMOKE_NOTIFICATIONS=1` em SIMPLE; verificar saída verde e registrar evidência.
- [x] 4.3 Rodar o fluxo ADVANCED de notificações em PostgreSQL + Valkey com o filtro ativo; verificar ausência de duplicidade e isolamento entre tenants.

## Workflow follow-up

- Arquivar a change com `bunx openspec archive notification-project-filters --yes` após aprovação, aplicando os deltas em `openspec/specs/`.
