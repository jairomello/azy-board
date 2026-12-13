# Design

## Context

O módulo de notificações já resolve preferências por evento no momento da expansão (`expandEvent`), cria a notificação in-app e, quando aplicável, a entrega de e-mail. A lista de projetos acessíveis hoje é montada em `GET /projects` com membership/gestão, mas não há paginação dedicada nem estado de filtro por projeto. Ver `proposal.md` para a motivação; a spec `notification-project-filters` define o contrato.

## Goals / Non-Goals

**Goals:**

- Filtrar a geração de notificações por projeto com uma única escolha global do usuário.
- Manter o padrão “todos os projetos” sem criar linhas para cada projeto.
- Oferecer lista paginada apenas com projetos elegíveis e toggle idempotente.
- Preservar histórico, isolamento por tenant/usuário e o comportamento de alertas operacionais.

**Non-Goals:**

- Filtro por evento dentro de um projeto ou por canal.
- Expor o filtro ao Azy Agent/MCP ou ao administrador.
- Ocultar retroativamente notificações já persistidas.
- Alterar a régua de preferências por evento ou a lógica do boletim.

## Decisions

### 1. Persistir exclusões, não habilitações

Criar `user_notification_project_exclusions` com `(tenant_id, user_id, project_id)` como chave primária, `created_at` e FKs compostas para usuário e projeto. O padrão é “sem linha = habilitado”. Alternativa descartada: gravar uma linha por projeto/usuário, que exigiria backfill, cresceria com o número de projetos e ficaria desatualizada quando o usuário entrasse em um projeto novo.

- Desligar = inserir exclusão idempotente (`ON CONFLICT DO NOTHING`).
- Religar = remover a exclusão.
- Exclusão de projeto ou usuário remove as linhas por cascata.
- A escolha sobrevive à perda e recuperação de membership, pois a linha pertence ao usuário/projeto, não à membership.

### 2. Aplicar o filtro na expansão, antes das preferências

Em `expandEvent`, quando houver `projectId`, consultar as exclusões do destinatário e pular o usuário antes de resolver a régua. Isso garante que o projeto desligado não crie notificação nem entrega e que itens obrigatórios também sejam filtrados. Eventos sem projeto (alertas operacionais) não passam pelo filtro.

Para evitar uma consulta por evento, `expandPendingNotificationEvents` mantém um cache em memória por rodada: `Map<tenantId, Map<userId, Set<projectId>>>`, carregado sob demanda por tenant. O cache vale apenas para a rodada; mudanças feitas durante o processamento passam a valer na rodada seguinte, consistente com a semântica de “novas notificações”.

Alternativa descartada: filtrar na listagem/contador. Isso esconderia histórico e contrariaria a decisão de manter notificações existentes visíveis.

### 3. API dedicada no router de notificações

Adicionar ao router já protegido por `authMiddleware` + `requireNotificationsEnabled`:

- `GET /api/notifications/project-filters?page=&limit=` — lista paginada por página (ordem determinística por nome dobrado e id) apenas com projetos ativos em que o usuário é membro ou gestor, retornando `{ data, page, limit, total, hasMore }` e `enabled` por projeto.
- `PUT /api/notifications/project-filters/:projectId` — body `{ enabled: boolean }`, idempotente; valida que o projeto existe no tenant e que o usuário participa (membership ou `manager_user_id`), senão responde `404` genérico.

A consulta usa `projects` + `memberships` (ou gestor) com `tenant_id` e `user_id` explícitos e deve excluir projetos inelegíveis com `isProjectEligibleForNotifications` (change `notification-project-eligibility`), sem repetir `isArchived`. Não usar `GET /projects`, que carrega todos os projetos e campos que a tela não precisa.

### 4. Lista na conta com carregamento incremental

Novo bloco dentro de `NotificationPreferencesSection` em `/account` (“Projetos”): carrega a primeira página (20), mostra resumo “X de Y habilitados” e botão “Carregar mais” enquanto `hasMore`. Cada linha tem nome, indicador de desabilitado e um toggle acessível (`role="switch"` ou checkbox com rótulo). A alternância é otimista apenas no controle; em erro, reverte e mostra mensagem. Projeto que deixou de ser elegível (404) é removido da lista.

Alternativa descartada: uma segunda página/rota de preferências; o produto exige que notificações fiquem dentro de `/account`.

### 5. Sem mudanças no centro, boletim, agente ou MCP

Centro e contador continuam exibindo o que já existe. O boletim só considera notificações persistidas, portanto respeita o filtro automaticamente. O agente/MCP não recebem tools desta change — o filtro é uma preferência de UI/REST nesta versão.

## Risks / Trade-offs

- **Fan-out com uma consulta extra por evento** → cache por rodada e índice por `(tenant_id, user_id)`; a consulta é leve e o volume de eventos é limitado.
- **Usuário desliga todos os projetos e perde avisos que considerava importantes** → resumo visível, estado por projeto e possibilidade de religar; itens obrigatórios continuam sujeitos à escolha, como decidido.
- **Projeto desligado continua no histórico** → comportamento intencional; a UI explica que o filtro vale para novas notificações.
- **Mudança de membership durante a rodada** → a checagem de acesso já existente (`listProjectRecipients`) continua valendo e prevalece sobre o cache.
- **Página muda enquanto o usuário navega** → ordenação estável por nome/id e `total` recalculado; o botão “Carregar mais” pode repetir um item se a ordem mudar, então a UI deduplica por id.
- **Exclusão órfã após perda de membership** → mantida de propósito para restaurar a escolha; não afeta acesso nem a lista enquanto o usuário não participa.

## Migration Plan

1. Criar a tabela e índices em SQLite (drizzle) e PostgreSQL (manual), com paridade testada; nenhum backfill (padrão é habilitado).
2. Publicar API + expansão atrás do flag existente; com o flag desligado nada muda.
3. Publicar a UI na conta; sem a tabela preenchida todos os projetos aparecem ligados.
4. Rollback: desligar o flag ou reverter o código; a tabela é aditiva e inerte sem uso.

## Open Questions

Nenhuma pendente.
