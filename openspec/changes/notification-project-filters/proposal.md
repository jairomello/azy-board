# Proposal

## Why

Hoje o usuário escolhe quais tipos de evento recebe, mas não consegue limitar de quais projetos quer ser notificado. Em tenants com muitos projetos, isso gera ruído e faz o usuário desligar itens úteis apenas para reduzir volume. Um filtro global de projetos, simples de operar e com padrão “todos os projetos em que participo”, resolve o ruído sem criar uma matriz projeto × evento.

## What Changes

- Adicionar um filtro global de projetos às notificações do usuário: a mesma seleção vale para todos os itens da régua e para todos os projetos, sem configuração por evento.
- Padrão: todos os projetos em que o usuário participa (membership ou gestão) ficam habilitados; novas participações entram habilitadas automaticamente.
- O filtro vale para **sino e e-mail**. Projeto desligado não gera novas notificações nem entregas; notificações já recebidas continuam visíveis até o expurgo.
- Itens obrigatórios e eventos do projeto seguem o filtro. Alertas operacionais do tenant (sem projeto) e eventos de conta/segurança não são filtrados.
- Nova área em **Conta → Notificações**: lista paginada/infinita apenas dos projetos em que o usuário participa, com toggle por projeto e resumo do estado.
- API autenticada para listar projetos elegíveis com o estado do filtro e ligar/desligar um projeto, com validação de participação e isolamento por tenant.
- Persistência por exclusão: guarda apenas os projetos desligados, mantendo o padrão ligado e evitando linhas para todos os projetos.
- O filtro nasce desligado junto com o módulo: com o flag de notificações desabilitado, a área, as rotas e o comportamento não existem.

## Capabilities

### New Capabilities

- `notification-project-filters`: seleção global de projetos para receber notificações, lista paginada de projetos elegíveis, toggles por projeto e aplicação do filtro na expansão de eventos (sino e e-mail).

### Modified Capabilities

<!-- Nenhuma capability principal é modificada nesta change; o módulo de notificações ainda está no change notifications-module e a interação é descrita em notification-project-filters. -->

## Impact

- **Banco**: nova tabela tenant-scoped de exclusões de projeto por usuário, com FK composta para usuário e projeto, unicidade por `(tenant_id, user_id, project_id)` e índice de leitura; migrations SQLite (drizzle) e PostgreSQL manual com paridade.
- **API**: endpoints de listagem paginada e toggle em `/api/notifications/project-filters`; validação de participação (membership ou gestor), anti-IDOR e gate pelo flag de notificações.
- **Expansão**: o fan-out por evento passa a consultar as exclusões do tenant e descarta destinatários com o projeto desligado antes de criar notificações e entregas.
- **Web**: nova seção/subseção em `/account`, com carregamento incremental, toggle acessível, estado vazio, erro e resumo; i18n pt-BR/en/es.
- **Testes**: unidade de exclusão/filtro, integração de expansão com projeto ligado/desligado, API (paginação, participação, cross-tenant), UI (toggle, carregamento, flag off) e regressão do módulo de notificações.
- **Fora de escopo**: filtro por evento dentro de um projeto, exceções por projeto para um item específico, filtros diferentes por canal, configuração pelo Azy Agent/MCP e ocultação retroativa do histórico.
