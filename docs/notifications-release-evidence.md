# Evidências — módulo de notificações

Data: 13 de dezembro de 2026. Ambiente local com containers descartáveis.

## Automação

- `bun run check`: 3139 testes passando, 0 falhas (typecheck, lint, persistência, boundary, unit/integration/web, build).
- `bun run check:docs`, `bun run openspec:validate`, `bun run check:i18n`, `bun run lint`: verdes.
- `advanced-notifications.test.ts` em PostgreSQL 16 + Valkey 8:
  - flag desligado: rotas 404, workers parados, ajuda sem módulo 11, convite recusado;
  - habilitação: sino, ajuda e convite ativos;
  - dois workers: uma única entrega enviada (claim concorrente).
- Smoke SIMPLE e ADVANCED com `SMOKE_NOTIFICATIONS=1`:
  - ausência limpa com flag desligado, habilitação, sino, ajuda e convite;
  - incidente determinístico (seed test-only) com alerta no sino;
  - `tools/list` do MCP com e sem as tools de notificação conforme o flag;
  - desabilitação final sem resíduo de rota nem tool.

## E-mail (SMTP real em caixa de teste)

- SMTP apontado para MailHog (`127.0.0.1:1025`), teste de conexão `VALID`, ativação e envio de teste em SIMPLE e ADVANCED.
- Convite por e-mail entregue nas duas instalações; status retornado como `SENT` com `sentAt`.
- Nenhum segredo retornado nas respostas (`hasSecret` apenas).

## Boletim, retry, expurgo, incidente, MCP e ajuda

- Cobertos por suíte automatizada: `notification-digest.test.ts`, `notification-dispatcher.test.ts`, `notification-deliveries.test.ts`, `notification-purge.test.ts`, `notification-incidents.test.ts`, `notification-assistant.test.ts` e `help-notifications.test.ts`.
- MCP: catálogo validado por `bun run test:mcp-catalog` (89 ferramentas) e filtro por flag em `notification-assistant.test.ts`.
