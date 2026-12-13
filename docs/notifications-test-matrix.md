# Matriz de rastreabilidade — notificações

Cada requisito do change `notifications-module` tem cenário automatizado. Os
testes de e-mail usam `FakeEmailProvider`; com `AZYBOARD_FAKE_EMAIL_ONLY=1`
SMTP/Graph reais são bloqueados.

| Capacidade | Cobertura principal |
| --- | --- |
| `notification-availability` | `notification-workers.test.ts`, `middleware/notificationsGate.test.ts`, `notifications-absence.test.tsx`, `help-notifications.test.ts` |
| `notification-center` | `notifications-center.test.ts`, `notifications-page.test.tsx`, `notification-bell.test.tsx` |
| `notification-preferences` | `notifications-center.test.ts`, `notification-admin.test.ts`, `notification-preferences-section.test.tsx`, `packages/domain/src/notifications.test.ts` |
| `card-watching` | `item-watch.test.ts`, `watch-card-button.test.tsx`, `notification-expansion.test.ts` |
| `notification-delivery` | `notification-events.test.ts`, `notification-deliveries.test.ts`, `notification-dispatcher.test.ts`, `notification-digest.test.ts`, `notification-email-config.test.ts`, `notification-email-guard.test.ts`, `templates.test.ts`, `providers.test.ts` |
| `notification-administration` | `notification-admin.test.ts`, `notification-incidents.test.ts`, `notification-purge.test.ts`, `admin-notifications-page.test.tsx` |
| `user-invitations` | `user-invitations.test.ts`, `accept-invite-page.test.tsx`, `admin-users-invitations.test.tsx` |
| `notification-assistant` | `notification-assistant.test.ts`, `notification-bell.test.tsx` |
| `product-help-center` | `help-notifications.test.ts`, `helpContent.test.ts`, `assistantDocs.test.ts` |
| `continuous-integration` | job `contracts` (suíte do módulo) e `advanced` (PostgreSQL + Valkey) |

## Cenários de segurança

- IDOR/cross-user: `notifications-center.test.ts` e `notification-assistant.test.ts`.
- Token de convite: enumeração, uso único, expiração e rate limit em `user-invitations.test.ts`.
- Token de confirmação: usuário divergente, expiração, replay e estado alterado em `notification-assistant.test.ts`.
- Segredos: `notification-email-config.test.ts` e `notification-admin.test.ts` (resposta mascarada).
- Flag desligado: rotas 404, workers parados, tools ocultas, ajuda e UI ausentes.
