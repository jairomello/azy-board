# Design

## Context

Ver `proposal.md` para motivação. O estado atual que condiciona a solução:

- Não existe tabela, rota, template ou dependência de e-mail; também não existe "seguir card", sino ou notificação persistida.
- A única infraestrutura durável de eventos é `domain_event_outbox`, **escopada por projeto** e acoplada ao WebSocket: tipos sem mapeamento WS são reagendados indefinidamente. Ela não serve como fila cross-project por usuário.
- A fila de agente (`assistant_runs`) e a limpeza de storage (`storage_cleanup_jobs`) já estabelecem o padrão de claim/lease/retry no banco; o scheduler é `setInterval` in-process, sem cron nem Redis.
- Configurações são tabelas dedicadas por escopo. O padrão administrativo mais próximo é `ai-provider-configuration` (credencial cifrada, teste antes de ativar, ROOT) e `tenant_attachment_settings` (segredo mascarado, ADMIN/MANAGER).
- Segredos usam AES-GCM via `assistantEncryption`, com chave de instalação em `ASSISTANT_ENCRYPTION_KEY`.
- O único canal realtime é por projeto (`tenantId:projectId`), com replay de 24 h; não há tópico por usuário.
- Multi-tenant com `tenant_id` em toda tabela, RBAC ADMIN/ROOT, SQLite (drizzle-kit) e PostgreSQL (migrations manuais), i18n pt-BR/en/es e idioma por usuário em `users.language`.
- O cadastro de usuário hoje (`POST /users`) exige senha definida pelo administrador; não existe convite, token de ativação, página pública de aceite nem status de convite.
- O Azy Agent já executa no harness com tools validadas, escopo do usuário, aprovação para mutações e auditoria; não existem tools de notificação.
- Não há detector de incidente operacional nem alerta a administradores; a falha da rotina hoje só apareceria em métricas/logs.
- Não há mocks visuais do módulo nem dos e-mails; as decisões de layout e redação ainda não foram validadas.
- O setup cria o tenant e o admin via CLI, sem tela de instalação; o perfil SIMPLE/ADVANCED é permanente, mas funcionalidades opcionais podem ser configuradas por tenant.
- A central de ajuda é derivada da wiki versionada (`docs/azyboard-wiki`), com módulos `00`–`09` expostos e um módulo de referência `10` oculto.
- O catálogo MCP é derivado de `packages/tool-registry`; não há tools de escopo de usuário hoje, e o filtro por funcionalidade não existe.
- Não há estratégia de branch de longa duração documentada; o fluxo atual assume `main` como linha de produção.

## Goals / Non-Goals

**Goals:**

- Garantir que nenhum e-mail exista sem registro in-app correspondente, e que a falha de e-mail nunca remova a notificação do sino.
- Consistência transacional entre mutação de origem e evento notificável, com expansão idempotente e entrega at-least-once.
- Operação correta em SIMPLE (um processo, sem Redis) e ADVANCED (várias APIs sem envio duplicado).
- Preferências granulares por evento com defaults administrativos e itens obrigatórios.
- Fila com retry, dead-letter, pausa por falha de credencial e observabilidade sanitizada.
- Contrato de provedor/canal que permita adicionar Slack/Teams/WhatsApp sem alterar o domínio de notificação.
- Onboarding seguro de novos usuários por convite, com ativação local ou orientação OAuth.
- Operação observável: incidente persistente detectado, alertado e recuperável sem laço de alertas.
- Autosserviço assistido: o usuário entende e ajusta suas notificações conversando com o Azy Agent ou por MCP.
- Isolamento operacional: flag por tenant, desabilitado por padrão, sem qualquer resíduo visual ou funcional quando desligado.
- Adoção sem atrito: SIMPLE continua SQLite-only e uma instalação completa pode existir sem notificações.
- Documentação e ajuda específicas, com o módulo oculto quando o flag está desligado.
- Entrega em branch separada, por fases, com testes e regressão desde a fundação.
- Validar telas, e-mails e arquitetura por mocks e diagrama antes de implementar.

**Non-Goals:**

- Canais externos além de e-mail nesta change; push mobile; notificações de conta/segurança e de agente/IA na régua inicial.
- Entrega em tempo real por WebSocket por usuário; o sino usa polling curto e atualização sob demanda.
- Parsing de bounce/reclamação, DKIM/SPF gerenciados pela aplicação, e unsubscribe público sem autenticação.
- Edição de templates de e-mail pelo administrador; templates são versionados no código.
- Convite público/autosserviço de cadastro; somente ADMIN/ROOT convidam.
- O agente enviar e-mails, alterar notificações de terceiros ou executar mutações sem aprovação/confirmação.
- Unificar todas as políticas de envio em uma fila genérica nesta change; convites, alertas e notificações têm políticas distintas.
- Criar uma tela de instalação web; a escolha inicial continua no setup CLI/env e pode ser alterada na área administrativa.
- Traduzir integralmente a wiki de ajuda para en/es nesta change; a UI é i18n, o manual permanece em pt-BR.
- Fazer deploy ou abrir PR durante o desenvolvimento; a branch é local e só sobe com aprovação.

## Decisions

### 1. Três estágios: captura → expansão → entrega

**Decisão:** separar `notification_events` (fato ocorrido), `notifications` (registro in-app por destinatário) e `notification_deliveries` (fila externa).

- **Captura** grava uma linha fina em `notification_events` na **mesma transação** da mutação de origem, com `idempotency_key` única por tenant. Se a captura falhar, a mutação falha. Isso evita notificação fantasma e perda silenciosa.
- **Expansão** roda após o commit, resolve destinatários e preferências, cria `notifications` e enfileira `notification_deliveries` imediatas. É idempotente pela chave do evento.
- **Entrega** consome a fila, revalida acesso e envia.

**Alternativas descartadas:** reutilizar `domain_event_outbox` (escopo por projeto, acoplamento ao WS, tipos desconhecidos reagendados para sempre); enviar e-mail inline no request (sem retry, latência e falha acopladas); publicar só no barramento realtime (sem durabilidade).

### 2. In-app é a fonte de verdade; interruptor mestre suprime o item

**Decisão:** toda entrega externa nasce de uma notificação in-app. Desligar o interruptor mestre de um item opcional suprime o item por completo, inclusive e-mail. Itens obrigatórios forçam o in-app, mas o e-mail continua optativo.

Isso resolve a tensão entre "toda notificação por e-mail deve existir no sino" e "posso não ser notificado nem no sino": não existe e-mail órfão, e o usuário que não quer saber do item não recebe nada. A alternativa de canais totalmente independentes violaria a invariante e criaria e-mails sem contrapartida consultável.

### 3. Fila própria com claim/lease no banco

**Decisão:** `notification_deliveries` segue o padrão de `storage_cleanup_jobs`/`assistant_runs`: `status`, `attempts`, `next_attempt_at`, `lease_owner`, `lease_expires_at`, `last_error_code` e índice único por `(notification_id, channel)`. O claim é condicional e usa **tempo do banco**; o envio ocorre fora da transação e o `SENT` é confirmado condicionalmente ao lease.

- **SIMPLE:** dispatcher in-process com `setInterval`, iniciado junto da API se o e-mail do tenant estiver configurado.
- **ADVANCED:** cada API pode rodar o dispatcher; o claim no banco garante exclusividade. Sem Redis, sem cron externo.
- **Rodadas:** intervalo configurável (default 5 min), lote configurável (default 50), somente entregas vencidas. A janela comercial é avaliada por entrega no fuso do usuário; fora dela, `next_attempt_at` é movido para o início da próxima janela sem incrementar tentativas.

**Alternativas descartadas:** BullMQ/Bull (exige Redis também no SIMPLE, dependência extra); cron do sistema (quebra o modelo de instalação portátil); envio imediato por `setTimeout` (não sobrevive a restart).

### 4. Retry classificado, dead-letter e pausa global

- Erros transitórios (timeout, 5xx, 429) → backoff exponencial `1 min, 5 min, 15 min, 1 h, 4 h` (cap), respeitando `Retry-After`; `attempts++` apenas na falha.
- Limite padrão de 5 tentativas; ao esgotar → `DEAD_LETTER`, visível e reprocessável pelo admin.
- Erros permanentes (endereço inválido/rejeição definitiva) → `FAILED` sem consumir tentativas transitórias.
- Falha de autenticação/configuração do provedor → tenant marcado `PAUSED`; entregas voltam a `PENDING` **sem** `attempts++`; admin precisa corrigir. Evita queimar toda a fila por uma credencial errada.
- Antes de enviar, revalida se o destinatário ainda tem acesso ao projeto; se perdeu, marca `SUPPRESSED` e não envia conteúdo.

### 5. Boletim composto no momento do envio

**Decisão:** o boletim não é uma entrega por notificação. Um job por tenant avalia, para cada usuário, se já passou do horário configurado no fuso dele e se ainda não há boletim do dia local.

- Claim por `INSERT` único em `notification_digest_runs (tenant_id, user_id, local_date)`, o que também protege contra múltiplas APIs.
- Composição consulta notificações desde o último boletim bem-sucedido (ou início do dia local) e aplica as **preferências vigentes agora**, incluindo itens obrigatórios, `emailEnabled` e momento `DIGEST`/`BOTH`.
- Agrupa por projeto e card, ordena por ocorrência, limita a 50 itens com atalho para o painel.
- Sem itens elegíveis → run `EMPTY`, sem e-mail.
- Falha → retry no mesmo dia local; ao mudar o dia, a run anterior não é enviada retroativamente.
- Além da unicidade por data, verifica `last_digest_at` com janela mínima de 20 h para evitar segundo boletim após mudança de fuso.

### 6. Provedores plugáveis e segredo cifrado

**Decisão:** interface de provedor com duas implementações na V1:

- **SMTP:** `nodemailer` (MIT), TLS obrigatório, suporte a `secure` e STARTTLS, `from`, `replyTo`.
- **Microsoft Graph:** OAuth app-only (client credentials) com `Mail.Send`, via `fetch`; caixa remetente explícita.

Configuração em `tenant_email_settings` (uma linha por tenant): provedor, remetente, nome, reply-to, campos específicos, `secret_ciphertext`/`secret_version`, `validation_status`, `last_tested_at`, `paused_at`, `pause_reason`. Apenas um provedor ativo. Teste de conexão obrigatório antes de ativar. Segredo nunca retorna; a resposta expõe apenas prefixo/máscara e `hasSecret`.

O AES-GCM existente é extraído para um `secretBox` neutro, mantendo `ASSISTANT_ENCRYPTION_KEY` como chave de instalação (compatibilidade) e versionamento do ciphertext. Uma futura change pode renomear a variável sem migrar dados.

**Alternativa descartada:** começar só com SMTP; o cenário Microsoft Graph foi pedido e o contrato já nasce extensível.

### 7. Catálogo versionado no código, configuração no tenant

**Decisão:** os tipos de evento são definidos em um módulo compartilhado (`packages/domain` ou `apps/api/src/notifications/catalog.ts`) com chave estável, grupo, canais, resumo e defaults. O banco guarda apenas **overrides** do tenant (`notification_catalog_settings`) e preferências do usuário (`user_notification_preferences`).

- O admin pode habilitar/desabilitar itens e marcar obrigatoriedade; não pode inventar chaves.
- Defaults do tenant alimentam usuários sem preferência explícita.
- Remover/desabilitar um item não apaga notificações antigas nem entregas enfileiradas.
- Alterar obrigatoriedade vale para novas ocorrências; itens obrigatórios já persistidos permanecem visíveis.

**Régua inicial sugerida** (todos os itens com in-app ativo por padrão; e-mail e momento são defaults sugeridos):

| Grupo | Chave | Descrição | E-mail padrão | Momento padrão | Obrigatório sugerido |
|---|---|---|---|---|---|
| Cards | `card.assigned` | Card atribuído a mim | Sim | Imediato | Não |
| Cards | `card.unassigned` | Removido de um card | Sim | Imediato | Não |
| Cards | `card.due_soon` | Prazo do meu card se aproxima (24 h) | Sim | Imediato | Não |
| Cards | `card.overdue` | Prazo do meu card venceu | Sim | Imediato | Não |
| Cards | `card.followed.activity` | Atividade em card que eu sigo (movimentação, campos, comentário, anexo, checklist, dependência) | Sim | Boletim | Não |
| Cards | `card.followed.comment` | Comentário em card que eu sigo | Sim | Imediato | Não |
| Cards | `card.archived` | Card que eu sigo foi arquivado | Não | — | Não |
| Menções | `mention.created` | Fui mencionado em comentário ou descrição | Sim | Imediato | Recomendado |
| Sprints | `sprint.started` | Sprint iniciada | Sim | Boletim | Não |
| Sprints | `sprint.finished` | Sprint concluída | Sim | Imediato | Não |
| Sprints | `sprint.scope_changed` | Card entrou/saiu da sprint | Não | Boletim | Não |
| Projeto e membros | `project.member_added` | Novo membro no projeto | Sim | Boletim | Não |
| Projeto e membros | `project.member_removed` | Membro removido do projeto | Sim | Imediato | Recomendado |
| Projeto e membros | `project.member_role_changed` | Meu papel no projeto mudou | Sim | Imediato | Não |
| Projeto e membros | `project.archived` | Projeto arquivado | Sim | Imediato | Não |

`card.followed.comment` existe para permitir volume diferente de comentários (mais ruidoso) em relação à atividade geral. A deduplicação garante uma única notificação por ocorrência: comentário em card seguido usa `card.followed.comment`, não soma com `card.followed.activity`.

### 8. Seguir card é regra de destinatário, não evento próprio

**Decisão:** `item_watchers (tenant_id, project_id, item_id, user_id)` é consultada na expansão para adicionar seguidores aos eventos de card. Criador e responsável **não** são inscritos automaticamente (decisão do produto). O estado é exposto apenas para o próprio usuário; não há endpoint público de lista de seguidores.

- Ao excluir o card, watchers são removidos em cascata.
- Card arquivado não gera eventos de acompanhamento.
- Perda de membership impede expansão para aquele usuário; retorno dentro da vida do card restaura a inscrição.
- A ação do próprio usuário nunca o notifica por acompanhamento.

### 9. Prazos (`due_soon` e `overdue`) com scanner idempotente

**Decisão:** um job horário varre cards folha não concluídos com `due_date` e emite eventos com chave determinística `due:<itemId>:<dueAt>:<kind>`, garantindo no máximo uma notificação por card/prazo/tipo. `due_soon` dispara no primeiro ciclo em que faltam ≤24 h; `overdue` no primeiro ciclo após o vencimento. Mudar o prazo cria nova chave e permite novo aviso. Destinatário: responsável (`assignee_id`); sem responsável, não há notificação. O job usa fuso do tenant para decidir "vence hoje/amanhã" e não depende de cron externo.

### 10. Bell por polling curto, sem novo tópico WS

**Decisão:** o sino consulta `GET /api/notifications/unread-count` a cada 60 s quando a aba está visível, ao ganhar foco e após ações locais. A lista é carregada ao abrir o sino e ao entrar em `/notifications`. O contador é índice parcial por `(tenant_id, user_id)` não lidas.

**Alternativa descartada:** novo tópico WS por usuário. Exigiria autorização, replay e coordenação adicionais em SIMPLE/ADVANCED; o ganho é pequeno frente ao envio imediato em rodadas de minutos. Pode ser adicionado depois sem mudar o contrato REST.

### 11. Leitura revalida acesso; snapshot é imutável

- `notifications` guarda `title`, `body`, `payload_json` e referências (`project_id`, `item_id`, `event_id`) no instante do evento.
- Listagem e detalhe fazem join com membership/gestão do projeto; sem acesso, a notificação é ocultada e o detalhe negado.
- O link do card é montado a partir de `AZYBOARD_PUBLIC_URL`/`FRONTEND_URL`; se o item não existir, o detalhe informa a indisponibilidade.
- Texto de origem é escapado na renderização web e nos templates de e-mail.
- Expurgo remove por `expires_at`/`created_at` em lotes; listas e contadores filtram `created_at >= now - retention`.

### 12. Expurgo e retenção operacional

- Notificações: retenção configurável (default **90 dias**, faixa 1–3650), lidas e não lidas.
- Eventos brutos: mantidos por 7 dias após a expansão (auditoria/diagnóstico), independentemente da retenção do usuário.
- Entregas `SENT`/`FAILED`/`DEAD_LETTER`/`SUPPRESSED`: mantidas por 90 dias para diagnóstico; `PENDING`/`SENDING` nunca são expurgadas.
- Expurgo em lotes de 500, a cada 24 h por padrão, com `last_purge_at` e contadores em `tenant_notification_settings`.

### 13. Defaults operacionais

| Parâmetro | Default | Faixa |
|---|---|---|
| Intervalo da fila | 5 min | 1–1440 |
| Tentativas máximas | 5 | 1–20 |
| Tamanho do lote | 50 | 1–500 |
| Janela comercial | seg–sex, 08:00–18:00 | dias/horas válidos |
| Horário do boletim | 18:00 | 00:00–23:59 |
| Retenção | 90 dias | 1–3650 |
| Expurgo | 24 h | 1–168 h |
| Fuso padrão do tenant | `America/Sao_Paulo` | IANA válido |
| Limite de itens no boletim | 50 | 10–200 |

### 14. Superfície de API e UI

**Usuário**

- `GET /api/notifications?unread=&projectId=&cursor=&limit=`
- `GET /api/notifications/unread-count`
- `GET /api/notifications/:id`
- `POST /api/notifications/:id/read`
- `POST /api/notifications/read-all`
- `GET /api/notifications/preferences`
- `PUT /api/notifications/preferences`
- `POST /api/items/:itemId/watch` / `DELETE /api/items/:itemId/watch`
- `GET /api/items/:itemId/watch`

**Administração (ADMIN/ROOT)**

- `GET/PATCH /api/tenant/notifications/catalog`
- `GET/PATCH /api/tenant/notifications/settings`
- `GET/PUT /api/tenant/notifications/email`
- `POST /api/tenant/notifications/email/test`
- `POST /api/tenant/notifications/email/activate`
- `GET /api/tenant/notifications/status`
- `POST /api/tenant/notifications/deliveries/:id/retry`
- `GET /api/tenant/notifications/incidents`
- `POST /api/tenant/notifications/incidents/:id/retry`
- `GET /api/tenant/features` e `PATCH /api/tenant/features/notifications` — controle neutro do flag
- `POST /users` com `sendInvite`; `POST /users/:id/invitations/resend`; `DELETE /users/:id/invitations`

**MCP interno (quando o flag está ativo)**

- `list_my_notifications`, `get_my_notification`, `get_my_notification_preferences` — leitura
- `preview_my_notification_preferences` — prévia com diff e token
- `update_my_notification_preferences` — aplicação com token de confirmação

**Público (aceite de convite)**

- `GET /auth/invitations/:token`
- `POST /auth/invitations/:token/accept`

**Web**

- Sino e popover no `AppShell`/header autenticado, com selo para alerta operacional. O sino é o único ponto de entrada global; não há item “Notificações” no menu lateral.
- `/notifications`: lista, filtros, paginação e aviso de retenção, aberta pelo sino e não por item de menu.
- `/account`: seção **Notificações** dentro das configurações da conta, com submenu/accordion, régua completa, fuso, ações em massa e restaurar padrões. Não existe `/account/notifications` como item independente de menu.
- `/admin/notifications`: catálogo, e-mail, operação, status, incidentes e dead-letters, exibido apenas com o flag ativo.
- `/admin/features`: controle neutro do flag, sempre visível a ADMIN/ROOT; com o módulo desligado, é a única superfície relacionada.
- `/admin/users`: modal de cadastro com convite, status, reenvio e revogação.
- `/accept-invite`: página pública de aceite, definição de senha e orientação OAuth.
- `/help`: módulo Notificações no índice, apenas com o flag ativo.
- Card: controle de seguir/deixar de seguir no cabeçalho do item.
- Azy Agent: atalhos a partir do sino, detalhe e seção da conta; painel com proposta/aprovação.

Namespace i18n novo `notifications` (pt-BR/en/es), além de textos em `settings` para a seção de conta. Templates de e-mail usam dicionários server-side próprios, resolvidos por `users.language` com fallback pt-BR. O manual da ajuda permanece em pt-BR nesta change.

### 15. Ganchos de captura

A captura é adicionada aos pontos de mutação já transacionais:

- UoW de item: criação, edição de campos, movimentação/reordenação, arquivamento, exclusão, responsável, datas.
- Comentários, anexos, checklists, dependências e links.
- Sprints: início, fim, entrada/saída de card.
- Membros: inclusão, remoção, mudança de papel; arquivamento de projeto.
- Scanner de prazos (job próprio).

Cada gancho recebe o ator real (`REST`, `MCP`, agente, `SYSTEM`) e não notifica o próprio ator.

### 16. Observabilidade e auditoria

- OTel: `notifications.events.pending`, `notifications.deliveries.pending`, `notifications.deliveries.oldest_age_seconds`, `notifications.deliveries.attempts`, `notifications.deliveries.dead_letters`, `notifications.provider.paused`, `notifications.incidents.open`, `notifications.digest.sent`, `notifications.purge.removed`, `invitations.sent`, `invitations.accepted`, `invitations.failed`, `assistant.notification_tool_calls`.
- Logs com `tenantId`, `eventId`, `notificationId`, `deliveryId`, `incidentId`, `invitationId`, `status` e `errorCode`; nunca token de convite, senha, segredo, corpo completo ou conteúdo sensível.
- Auditoria administrativa em `item_logs`/mecanismo existente: quem alterou catálogo, e-mail, parâmetros, convites, reprocessamentos e aprovações do agente.

### 17. Convites de usuário com token de ativação

**Decisão:** novo fluxo de convite sobre o cadastro existente:

- `POST /users` ganha `sendInvite?: boolean`. Com convite e auth local, `password` deixa de ser obrigatória e o usuário é criado com um hash aleatório inutilizável; sem convite, o comportamento atual é preservado.
- `user_invitations` guarda `tenant_id`, `user_id`, `email`, `token_hash`, `status` (`PENDING`, `SENT`, `FAILED`, `ACCEPTED`, `EXPIRED`, `REVOKED`), `expires_at`, `sent_at`, `accepted_at`, `created_by`, tentativas de envio e lease. Índice parcial garante um convite pendente por usuário.
- Token de 32 bytes em base64url, exibido apenas no link do e-mail; o banco guarda SHA-256. Validade padrão de 7 dias. Reenvio revoga o anterior; revogação explícita invalida imediatamente.
- `GET /auth/invitations/:token` valida e devolve apenas nome, e-mail, organização, provedor e validade. `POST /auth/invitations/:token/accept` define a senha (local), consome o convite e cria a sessão; em OAuth apenas direciona ao provedor e marca o aceite após login com o mesmo e-mail.
- Convite é e-mail **transacional**: usa o mesmo provedor, mas ignora preferências e janela comercial. Tem fila/retry próprio e de baixo volume, em vez de reutilizar `notification_deliveries`, cuja política é de notificação.
- Falha de envio não desfaz o usuário: o convite fica `FAILED`, visível na administração, e o admin reenvia. Isso evita perder o cadastro por indisponibilidade temporária de e-mail.
- A página pública limita tentativas por IP/token, não revela se o e-mail existe e usa `Referrer-Policy: no-referrer`. Token e senha nunca entram em log ou auditoria.

**Alternativas descartadas:** senha temporária devolvida ao admin (já existe reset, mas não é onboarding seguro); convite via fila de notificações (respeitaria horário comercial e preferências, atrasando onboarding); token em texto no banco (aumenta impacto de vazamento).

### 18. Incidente operacional e alerta ao administrador

**Decisão:** modelar incidente persistente, não apenas um e-mail de erro.

- `notification_incidents` (`tenant_id`, `kind`, `status OPEN|RESOLVED`, `consecutive_failures`, `opened_at`, `resolved_at`, `last_alert_at`, `alert_count`, `cause_code`) com índice parcial de um incidente aberto por tenant/kind.
- Gatilho: 3 rodadas consecutivas com falha de envio **ou** pausa por credencial/configuração inválida. Sucesso zera o contador; falha isolada não abre incidente.
- Ao abrir, `emitOperationalAlert` grava notificações in-app **diretamente** para todos os ADMIN/ROOT, sem passar pela expansão de preferências, e tenta o e-mail por caminho próprio. Se a fila de e-mail está pausada, o in-app ainda é gravado; o e-mail é tentado pelo provedor, sem depender da fila pausada.
- Alerta é único por incidente, com cooldown de 60 min. Falha do e-mail de alerta **não** cria novo incidente (evita laço); incrementa a tentativa e mantém o estado.
- Ao recuperar, incidente vira `RESOLVED` e um aviso de recuperação é emitido uma vez. O histórico fica visível em `/admin/notifications`.
- Alertas operacionais são um tipo reservado, fora da régua pessoal e não desativável; aparecem no sino com selo de criticidade.

**Alternativas descartadas:** depender só de Sentry/OTel (não acionável pelo admin do tenant); alertar a cada rodada (spam e laço); usar a fila normal (não funciona quando a própria fila está pausada).

### 19. Assistente e tools disponíveis também no MCP

**Decisão:** as mesmas tools de notificação atendem ao Azy Agent interno e ao MCP, com escopo do usuário:

- `list_my_notifications` (READ): filtros de não lidas, projeto, período e cursor; retorna no máximo 20 resumos.
- `get_my_notification` (READ): detalhe por ID do próprio usuário.
- `get_my_notification_preferences` (READ): preferências efetivas, itens obrigatórios, defaults e fuso.
- `preview_my_notification_preferences` (READ): diff, efeito e token de confirmação de curta duração.
- `update_my_notification_preferences` (MEDIUM): aplica exatamente a prévia com token válido, de uso único, vinculado a usuário/tenant/hash; rejeita item obrigatório.

No Azy Agent, o harness mantém a aprovação humana e usa o mesmo token de confirmação. No MCP, o token é a barreira equivalente, já que não há UI de aprovação. As tools usam o `userId`/`tenantId` da sessão ou do Owner da API Key e **não** aceitam identificador de usuário como argumento. A listagem respeita o `projectScope` da chave MCP. O catálogo MCP filtra as tools pelo feature flag; chamadas diretas com o módulo desligado são tratadas como ferramenta desconhecida.

**Alternativas descartadas:** permitir mutação direta sem prévia/confirmação; aceitar `userId` no payload; manter duas implementações divergentes para agente e MCP; dar ao agente acesso ao conteúdo bruto de e-mails.

### 20. Mocks SVG e diagrama de arquitetura

**Decisão:** entregar mocks estáticos em `openspec/changes/notifications-module/mocks/`, com uma galeria `index.html` e `README.md`, e um diagrama de arquitetura gerado com a skill de diagramas:

| Arquivo | Conteúdo |
|---|---|
| `01-bell-popover.svg` | Board com sino aberto, abas de não lidas/todas e itens; sem item “Notificações” no menu lateral |
| `02-notifications-list.svg` | Lista completa com filtros, retenção e painel de detalhe, aberta pelo sino |
| `03-notification-preferences.svg` | Preferências dentro de `/account`, com submenu de conta; sem item de menu global |
| `04-assistant-help.svg` | Azy Agent explicando uma notificação e propondo mudança |
| `05-admin-notifications.svg` | Status da fila, incidente aberto, catálogo e parâmetros |
| `06-admin-invite-user.svg` | Modal de novo usuário com opção de convite |
| `07-invite-accept.svg` | Página pública de aceite e criação de senha |
| `08-email-immediate.svg` | E-mail de notificação imediata |
| `09-email-digest.svg` | E-mail de boletim diário |
| `10-email-invite.svg` | E-mail de convite |
| `11-help-center-notifications.svg` | Módulo Notificações na central de ajuda |
| `12-admin-features-flag.svg` | Controle neutro de ativação do módulo em Admin > Recursos |
| `diagrams/notifications-architecture.html` | Diagrama interativo da arquitetura, com export SVG/PNG |
| `diagrams/notifications-architecture.json` | Fonte editável do diagrama |

O diagrama foi gerado com a skill **archify** (a via de diagramas disponível nesta instalação), validado em `--quality showcase` com 9/9 checks, entregue com SHA-256 e aprovado no `visual-check` em 1440×900 e 2048×1320. A UI fixa do viewer está em inglês; o conteúdo do diagrama está em pt-BR.

Os mocks usam tema claro, tipografia do sistema, paleta petróleo/teal, textos em pt-BR e não são a implementação final. Servem para validar hierarquia, densidade, redação e viabilidade antes do código.

### 21. Feature flag por tenant e ausência limpa

**Decisão:** o módulo é opcional por tenant:

- `tenant_notification_settings.enabled` boolean, default `false`. O setup lê `AZYBOARD_NOTIFICATIONS_ENABLED`/`--notifications` e grava o valor inicial do primeiro tenant; instalações existentes recebem `false` na migration.
- O flag é resolvido no contexto autenticado (`GET /auth` e API Key) e cacheado por tenant com invalidação no toggle. Em erro de leitura, o módulo é tratado como desabilitado.
- Com o flag desligado: sem sino, `/notifications`, seção na conta, watch de card, admin de notificações, workers, boletim, expurgo, convites, tools MCP, módulo de ajuda ou configuração de e-mail. Rotas e tools respondem como inexistentes, não 403.
- Exceção única: `/admin/features` (ou equivalente) mostra o controle neutro “Notificações: desabilitado” para ADMIN/ROOT ativar/desativar. O controle explica o efeito e orienta a configurar e-mail depois.
- Habilitar inicia os jobs do tenant e expõe as superfícies; desabilitar para os jobs, oculta as superfícies e preserva dados/filas. A mudança é auditada.
- Migrations criam as tabelas sempre (aditivas, determinísticas), mas nenhum código, worker ou UI as usa quando o flag está desligado. Migração condicional por flag seria frágil e específica de dialect; o custo de tabelas inertes é menor.
- SIMPLE continua SQLite-only; o flag desligado não exige SMTP, Graph, Redis ou PostgreSQL.

### 22. MCP, catálogo e confirmação em duas etapas

- As tools são declaradas em `packages/tool-registry` com `feature: 'notifications'` e `scope: 'user'`.
- O servidor MCP filtra o catálogo por tenant/flag antes de `tools/list`; chamadas a tools filtradas retornam “ferramenta desconhecida”.
- O Owner vem da API Key/OAuth; `projectScope` limita notificações de projetos fora do escopo.
- A prévia calcula diff/hash, persiste um token assinado com TTL curto (ex.: 10 min) e uso único. A aplicação exige o token e revalida estado, hash e acesso.
- O Azy Agent usa o mesmo contrato, com aprovação do harness por cima.
- Auditoria registra leitura, prévia e aplicação; nenhum token ou conteúdo integral aparece em log.

### 23. Documentação e central de ajuda

- Novo módulo `docs/azyboard-wiki/11 - Notificacoes/` com páginas: visão geral/sino, preferências na conta, boletim, seguir cards, convites/ativação, administração/flag e solução de problemas.
- `HELP_MODULE_IDS` passa a incluir `'11'`; o módulo `10 - Referencia` continua oculto.
- A API de ajuda recebe o estado do flag e filtra o módulo; acesso direto com flag desligado retorna “não encontrado”.
- A documentação de instalação explica o default desabilitado, o setup e a habilitação posterior.
- O manual permanece em pt-BR; a UI e os e-mails seguem i18n pt-BR/en/es.

### 24. Branch separada e entrega por fases

- Implementação em branch local `feature/notifications-module`, criada a partir da `main`; a `main` continua recebendo correções de produção.
- Rebase/merge da `main` pelo menos semanalmente para reduzir drift. Como o flag nasce desligado, incrementos verdes podem entrar na `main` atrás do flag após cada gate, se o processo permitir; caso contrário, a branch permanece isolada.
- Nenhum push/PR sem aprovação e teste local, conforme a política do repositório.
- Fases: (A) fundação + in-app + preferências + flag; (B) e-mail + convites + fila; (C) boletim + admin + incidentes + agente/MCP + ajuda; (D) hardening, regressão, ADVANCED e release.
- Cada fase exige `bun run check`, suíte específica verde e demonstração local antes da próxima.

### 25. Estratégia de testes e e-mail fake

- `EmailProvider` é um port; `FakeEmailProvider`/in-memory é injetado em testes e captura mensagens sem rede.
- Testes que tentam SMTP/Graph real falham explicitamente; o ambiente de teste não tem credenciais reais.
- Unit: flag/ausência limpa, preferências, catálogo, fuso, templates, tokens, dedupe, retenção.
- Integration: captura/rollback, expansão, fila/claim concorrente, retry/dead-letter, boletim, expurgo, convites, incidentes, MCP.
- Contract: OpenAPI, catálogo MCP, i18n, ajuda, migrations SQLite/PostgreSQL.
- E2E: SIMPLE/ADVANCED com flag off/on; sino, conta, convite, boletim, incidente, agente/MCP.
- Regressão: login, cadastro/convite, shell, conta, admin, permissões, realtime, anexos e setup.
- Segurança: IDOR, enumeração de token, cross-user/cross-tenant, token de confirmação, logs sanitizados.
- Acessibilidade: teclado, rótulos, foco e contraste nas telas novas.

## Risks / Trade-offs

- **Fan-out grande (muitos seguidores/menções)** → expansão em lote, índices por `(tenant_id, event_id)`, limite por evento e observabilidade de volume. Sem coalescência nesta V1.
- **Ruído de notificações** → defaults de e-mail conservadores e boletim para itens de alto volume; usuário pode desligar item.
- **Latência do sino (até 60 s)** → polling curto, refresh ao focar e atualização otimista após ações; envio imediato já é em rodadas de minutos.
- **Sobrecarga de escrita na transação de domínio** → captura é uma linha fina e indexada; nenhuma renderização ou resolução de destinatários dentro da transação.
- **Entregabilidade (SPF/DKIM/bounce)** → documentar configuração de DNS e usar dead-letter; parsing de bounce fica para change futura.
- **Rate limit do provedor** → `Retry-After`, backoff e lote configurável; pausa em falha de credencial.
- **Diferentes fusos e horário de verão** → usar IANA/`Intl`, testar transições; jobs usam tempo do banco e fuso do usuário.
- **Expurgo de não lidas** → comportamento explícito e aviso de retenção na UI; administrador pode aumentar o prazo.
- **Duplicidade em múltiplas APIs** → claim/lease no banco, unicidade por evento/destinatário e confirmação condicional ao lease.
- **Mudança de preferência após enfileiramento** → imediatas já enfileiradas não são canceladas (documentado); boletim usa preferências atuais.
- **Segredo compartilhado com o assistente** → `secretBox` reutiliza a chave de instalação; rotação futura exige re-cifra versionada.
- **Sem auto-follow** → usuários podem perder atividade de cards em que atuam; mitigar com controle visível e dica no card.
- **Migrations SQLite/PostgreSQL** → migrations separadas, testes de paridade e de integridade; índices parciais suportados nos dois.
- **Convite vazando token** → hash no banco, link só no e-mail, `no-referrer`, limite de tentativas, expiração curta e auditoria sem token; teste de segurança dedicado.
- **Convite para e-mail errado** → validação de identidade global, reenvio/revogação e mensagem genérica; admin confirma o endereço antes de enviar.
- **Conta criada sem senha por falha de e-mail** → convite fica `FAILED`, visível e reenviável; usuário não consegue autenticar até o aceite.
- **Alerta operacional em laço** → incidente único por tenant/kind, cooldown de 60 min, e-mail de alerta com caminho independente da fila e falha de alerta não gera novo incidente.
- **Agente expõe dados de outro usuário** → tools com escopo do usuário na sessão, sem `userId` como argumento, testes de isolamento e auditoria.
- **Agente altera preferência sem intenção** → aprovação obrigatória com diff/hash, item obrigatório bloqueado e idempotência.
- **Três políticas de e-mail (fila, convite, alerta)** → extrair helper comum de retry/lease/provider e testar cada política; a separação evita exceções perigosas na fila principal.
- **Mocks divergirem da implementação** → tratar mocks como referência de UX, não contrato pixel-perfect; validar com stakeholders antes do código.
- **Flag inconsistente entre API, UI, worker, MCP e ajuda** → um único resolvedor server-side, cache invalidado no toggle, feature exposta na sessão e testes de ausência limpa em cada superfície.
- **Funcionalidade vazar com o flag desligado** → rotas 404, tools filtradas, workers não iniciados, ajuda filtrada e suíte dedicada de “nada existe”.
- **MCP com escrita indevida** → prévia obrigatória, token assinado de curta duração, uso único, vínculo a usuário/tenant/hash e testes de replay.
- **Branch longa divergir da main** → rebase semanal, commits pequenos por fase, gates verdes e opção de merge atrás do flag desligado após cada fase.
- **Testes enviarem e-mail real** → provedor fake/in-memory, ausência de credenciais no ambiente de teste e falha explícita em tentativa de rede.
- **Preferências virarem item de menu** → testes de navegação garantindo que a régua só aparece em `/account` e que o menu global não a expõe.
- **Documentação divergir do comportamento** → páginas da wiki versionadas, testes de índice/hash e revisão no gate de fase.

## Avaliação de complexidade e riscos

**Parecer:** este não é um módulo simples. O núcleo in-app é de complexidade média; o conjunto completo (e-mail, fila, boletim, convites, incidentes, agente, administração e migrações duplas) é de **complexidade alta**, comparável a um épico de plataforma. A boa notícia é que a arquitetura é decomponível e vários riscos são mitigáveis com fases e testes determinísticos.

**Dimensões:**

| Dimensão | Complexidade | Por quê |
|---|---|---|
| Dados e migrações | Alta | 10+ tabelas, índices parciais, SQLite + PostgreSQL, retenção e paridade |
| Backend de entrega | Alta | Fila com lease, retry, dead-letter, pausa, boletim e concorrência multi-API |
| Frontend | Média-alta | Sino, lista/detalhe, régua, admin, convite/aceite, assistente, i18n e acessibilidade |
| Integrações | Média-alta | SMTP, Microsoft Graph OAuth, templates e três políticas de envio |
| Segurança | Alta | Token de convite, isolamento multi-tenant, privacidade do agente, MCP, segredos |
| Feature flag e ausência limpa | Alta | Várias superfícies (UI, API, workers, MCP, ajuda, convites) precisam sumir de forma consistente |
| Documentação e ajuda | Média | Wiki versionada, filtro por flag, testes de índice e conteúdo |
| Operação | Alta | Entregabilidade, observabilidade, incidentes, expurgo e suporte |

**Esforço indicativo:** cerca de 107 tarefas verificáveis no total, incluindo o núcleo, convites, agente/MCP, flag, ajuda, testes e regressão. Para uma equipe de 2 pessoas full-stack familiarizadas com o código, a estimativa é de **10 a 12 semanas**; com 3 pessoas, **7 a 9 semanas**, sempre com pelo menos 1 semana de hardening e validação de entregabilidade. A estimativa assume que o ambiente de e-mail e o app OAuth do Graph estejam disponíveis desde o início.

**Fases recomendadas (não big bang):**

1. **Fundação utilizável:** persistência, captura, sino, lista/detalhe, preferências na conta, seguir card, feature flag, e-mail imediato com SMTP, convite local e mocks validados.
2. **Operação e alcance:** boletim, Microsoft Graph, expurgo, administração completa, incidentes/alerta, retry/dead-letter e documentação inicial.
3. **Assistência e integração:** tools do Azy Agent/MCP, prévia/confirmação, ajuda completa e testes de contrato.
4. **Hardening e release:** regressão, ADVANCED, segurança, acessibilidade, carga e validação de entregabilidade.

**Riscos principais e mitigação:** entregabilidade/spam (SPF/DKIM, caixa de teste, warm-up e monitoração); vazamento de token (hash, expiração, rate limit, no-referrer); duplicidade/perda de e-mail (lease, idempotência, dead-letter); excesso de notificações (defaults conservadores, boletim, ações em massa); alerta em laço (incidente único e cooldown); privacidade do agente/MCP (escopo estrito, prévia, auditoria); flag inconsistente (resolvedor único e testes de ausência); escopo (fases e non-goals explícitos); migrações (paridade e integridade no CI); branch longa (rebase e gates).

**Recomendação:** prosseguir, mas com gate de saída por fase. Não liberar e-mail em produção sem caixa de teste real, DNS/DKIM validado, painel de fila e incidentes e um plano de reenvio de convites. Validar os mocks com usuários e suporte antes de congelar a UI.

## Migration Plan

1. Criar a branch local `feature/notifications-module` a partir da `main` e registrar o baseline de `bun run check`. Nenhum push/PR sem aprovação.
2. Adicionar tabelas e índices de notificações, preferências, seguidores, fila, boletim, configurações, incidentes e convites, com `enabled = false` por padrão (SQLite via drizzle-kit; PostgreSQL manual), com testes de paridade e integridade. Nenhum backfill: não há dados anteriores.
3. Estender o setup com a escolha de notificações (`--notifications`/`AZYBOARD_NOTIFICATIONS_ENABLED`, default desabilitado) e validar que SIMPLE continua SQLite-only.
4. Subir a API com o flag desligado e validar ausência limpa em UI, rotas, workers, MCP e ajuda. Só então habilitar em tenant de teste.
5. Configurar e-mail e parâmetros no tenant, testar conexão e ativar o provedor; habilitar dispatcher, boletim e expurgo.
6. Habilitar convites; validar criação com e sem convite, aceite local, reenvio, revogação e expiração.
7. Publicar o módulo de ajuda e validar índice/hash com o flag ligado e desligado.
8. Expor as tools MCP e validar catálogo, leitura, prévia, confirmação, replay e isolamento.
9. Validar com envio de teste, menção, acompanhamento de card, boletim forçado, expurgo e incidente simulado (3 falhas/pausa) em tenant de teste.
10. **Rollback:** desligar o flag para ocultar o módulo sem reverter dados; desativar o provedor e parar os jobs; reverter o código. As tabelas são aditivas e podem permanecer sem uso; expurgar dados é decisão explícita do administrador. Convites pendentes podem ser revogados em massa antes do rollback.
