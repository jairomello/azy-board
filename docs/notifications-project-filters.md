# Filtro de notificações por projeto

A seleção de projetos é **global por usuário**: vale para todos os itens da
régua e para sino + e-mail. O padrão é receber de todos os projetos em que o
usuário participa (membro ou gestor). Projetos entram habilitados
automaticamente ao surgir nova participação.

## Onde fica

Em **Conta → Notificações**, bloco **Projetos**, abaixo da régua. Mostra apenas
projetos ativos em que o usuário participa, com carregamento incremental
(20 por vez), resumo “X de Y habilitados” e um toggle por projeto.

## Comportamento

- Desligar um projeto interrompe **novas** notificações e entregas daquele
  projeto para o usuário, em todos os eventos.
- Notificações já recebidas continuam visíveis até o expurgo.
- Projetos arquivados não aparecem e não podem ser alternados.
- Preferências por evento continuam valendo; o filtro de projeto é aplicado
  antes delas na expansão.
- O estado é privado do usuário; administradores e o agente/MCP não o veem.

## API

- `GET /api/notifications/project-filters?page=&limit=`
  - retorna `{ data, page, limit, total, hasMore }`, com `enabled` por projeto.
- `PUT /api/notifications/project-filters/:projectId`
  - body `{ "enabled": boolean }`, idempotente;
  - projeto sem participação, arquivado ou de outro tenant responde `404`.

As rotas exigem sessão e o flag de notificações habilitado. Com API Key de
escopo restrito, a listagem e a alternância ficam limitadas ao `projectScope`.

## Persistência

Apenas exclusões são gravadas (`user_notification_project_exclusions`), com
chave `(tenant_id, user_id, project_id)`. Não há backfill nem linha para
projetos habilitados. Projeto/usuário excluídos removem a escolha por cascata.
