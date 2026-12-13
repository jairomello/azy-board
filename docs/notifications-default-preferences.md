# Defaults das preferências de notificação

Os padrões de fábrica vivem no catálogo compartilhado
(`packages/domain/src/notifications.ts`) e são resolvidos na ordem:
preferência do usuário → override do tenant → default do catálogo.

| Item | Sino | E-mail | Momento |
| --- | --- | --- | --- |
| `card.assigned` | ligado | ligado | imediato |
| `card.unassigned` | ligado | ligado | imediato |
| `card.due_soon` | ligado | **desligado** | imediato |
| `card.overdue` | ligado | **desligado** | imediato |
| `card.followed.activity` | ligado | ligado | boletim |
| `card.followed.comment` | ligado | ligado | imediato |
| `card.archived` | ligado | desligado | imediato |
| `mention.created` | ligado | ligado | imediato |
| `sprint.started` | **desligado** | **desligado** | boletim |
| `sprint.finished` | **desligado** | **desligado** | imediato |
| `sprint.scope_changed` | **desligado** | **desligado** | boletim |
| `project.member_added` | ligado | **desligado** | boletim |
| `project.member_removed` | ligado | **desligado** | imediato |
| `project.member_role_changed` | ligado | ligado | imediato |
| `project.archived` | ligado | ligado | imediato |

Resumo para quem nunca personalizou: **12 de 15 no sino · 7 por e-mail**.
Fuso padrão: `America/Sao_Paulo`.

## Regras

- Usuários e tenants sem escolha explícita passam a usar estes defaults após a
  atualização, sem backfill e sem criar linhas de preferência.
- Preferência individual salva continua vencendo o default.
- Override administrativo do tenant continua vencendo; ao salvar um novo
  override, o snapshot de defaults captura os valores atuais.
- “Restaurar padrões” apaga as preferências do usuário e volta ao
  catálogo/override vigente.
- Notificações já persistidas não são alteradas.
