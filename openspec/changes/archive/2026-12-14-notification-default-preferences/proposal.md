# Proposal

## Why

Os padrões atuais da régua ligam e-mail para prazos e para toda a movimentação de sprint, o que gera ruído em usuários que nunca ajustaram nada. A configuração validada na tela de preferências deve ser o padrão de fábrica: voz no sino para o que importa, e-mail mais contido e sprints silenciosas por padrão.

## What Changes

- Atualizar os defaults do catálogo de notificações para refletir a configuração aprovada:
  - `card.due_soon` e `card.overdue`: e-mail desligado (sino ligado, imediato).
  - `sprint.started`, `sprint.finished` e `sprint.scope_changed`: sino e e-mail desligados.
  - `project.member_added` e `project.member_removed`: e-mail desligado.
  - Demais itens mantêm o comportamento atual (incluindo menção, card atribuído, comentário, papel alterado e projeto arquivado com e-mail ligado).
- Aplicar os novos defaults a usuários e tenants que nunca fizeram escolha explícita, sem sobrescrever preferência individual nem override administrativo já salvo.
- Manter o fuso padrão `America/Sao_Paulo` e a contagem da tela coerente com os novos padrões.
- Não alterar a régua, o catálogo administrativo, as notificações já persistidas nem o filtro de projetos (change separada `notification-project-filters`).

## Capabilities

### New Capabilities

- `notification-default-preferences`: valores padrão da régua de notificações por item, aplicação a quem não personalizou, preservação de escolhas explícitas e reflexo na tela de preferências.

### Modified Capabilities

<!-- Nenhuma capability principal é modificada; o módulo de notificações ainda está em change ativo. -->

## Impact

- **Domínio**: alteração dos defaults no catálogo compartilhado (`packages/domain`), fonte única para API, web, agente e MCP.
- **Resolução de preferências**: usuários sem linha própria e tenants sem override passam a resolver os novos valores; escolhas explícitas continuam prevalecendo.
- **UI**: a seção de notificações em `/account` exibe os novos estados e a contagem “no sino / por e-mail” reflete os defaults.
- **Dados**: nenhuma migração ou backfill; não há alteração de tabelas.
- **Testes**: unidade do catálogo, matriz de resolução usuário → tenant → catálogo, tela de preferências e regressão do módulo.
- **Fora de escopo**: filtro por projeto (já proposto em `notification-project-filters`), mudança de itens obrigatórios, novos eventos ou canais.
