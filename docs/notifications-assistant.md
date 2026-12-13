# Assistente e MCP — notificações

O Azy Agent e o MCP expõem as mesmas ferramentas, sempre no escopo do usuário
autenticado. Nenhuma delas aceita `userId`, `tenantId` ou escopo como argumento:
a identidade vem da sessão/credencial.

## Ferramentas

| Tool | Tipo | Efeito |
| --- | --- | --- |
| `list_my_notifications` | leitura | Lista notificações do próprio usuário, com `unread`, `projectId`, período, `limit` e `cursor`. |
| `get_my_notification` | leitura | Detalhe seguro pelo `notificationId`, com motivo e link do card. |
| `get_my_notification_preferences` | leitura | Régua efetiva, obrigatórios, canais, momento e fuso. |
| `preview_my_notification_preferences` | leitura | Diff e token de confirmação (10 min). Não altera. |
| `update_my_notification_preferences` | escrita | Aplica a prévia com o token; uso único e vínculo a usuário/tenant/hash. |

## Fluxo de prévia e confirmação

1. A tool de prévia recebe `items`/`timezone` e devolve `diffs`, `hash`,
   `expiresAt` e `token`.
2. A aplicação exige `token` **e** os mesmos `items`/`timezone`. Estado
   divergente retorna `CONFIRMATION_STATE_CHANGED`; token expirado retorna
   `CONFIRMATION_EXPIRED`; repetição retorna `CONFIRMATION_REPLAYED`.
3. Item obrigatório não pode ser desligado (`MANDATORY_CANNOT_DISABLE`).
4. O Azy Agent mantém a aprovação do harness por cima do mesmo token; o MCP usa
   o token como barreira equivalente.

## Escopo e privacidade

- Leitura respeita retenção, acesso ao projeto e `projectScope` da API
  Key/OAuth.
- Nenhuma tool retorna segredo, ciphertext, token OAuth ou configuração de
  e-mail.
- Auditoria registra ferramenta, usuário, tenant e aplicação, sem conteúdo
  integral.

## Feature flag

Com o módulo desligado, as tools não aparecem no `tools/list` e uma chamada
direta é tratada como ferramenta desconhecida (`MCP_TOOL_UNKNOWN`). O MCP remoto
resolve o flag pelo tenant; o stdio consulta `/auth/me` na abertura e, em falha,
mantém as tools ocultas.

## Entradas no produto

O sino, a lista/detalhe e a seção de preferências oferecem “Perguntar ao Azy”,
que abre o agente com o contexto daquela notificação ou da régua. A interface
deixa claro que nada muda antes da aprovação.
