# Design

## Context

Ver `proposal.md` para motivação. O estado atual relevante:

- `users` (SQLite/PostgreSQL) não tem status ativo/inativo nem data de último login. O login local e o OAuth emitem JWT sem estado de sessão no servidor; `authMiddleware` reconsulta o usuário a cada requisição, o que permite revalidar o status sem tabela de sessões.
- `login_attempts` é global, sem `user_id` e sem tenant, então não serve como fonte do último login por usuário.
- A administração de usuários (`AdminUsersPage`, `GET /users`, `PATCH /users/:userId/group`) já tem listagem paginada/filtrada no servidor, cache por identidade e padrão de mutação por invalidação de cache.
- O `AppShell` recebe `projectId` nas telas de projeto (Board, Dashboard e Configurações) e possui um cabeçalho compartilhado; já existe o slot `headerMeta`, mas ele é usado pelo estado de sincronização do board.
- O WebSocket por projeto existe para sincronização de dados, porém exige conexão persistente e coordenação de salas; a presença pedida deve ser mais barata e tolerante a múltiplas instâncias da API (ADVANCED), sem novo serviço.

## Goals / Non-Goals

**Goals:**

- Adicionar status ativo/inativo e último login ao usuário nos dois dialetos, com contrato aditivo na listagem administrativa.
- Garantir que a desativação tenha efeito imediato e consistente em sessão humana, API Key, MCP OAuth e login local/integrado.
- Implementar presença por projeto com uma tabela, dois endpoints pequenos, polling de 15 s e TTL de 60 s, funcionando em SIMPLE e ADVANCED.
- Manter a UI acessível, internacionalizada e testável sem timers reais.

**Non-Goals:**

- Não criar sessão persistida no servidor nem lista de revogação de JWT; usamos o estado do usuário e um corte de sessão no próprio registro de usuário.
- Não usar WebSocket, Redis/Valkey, memória do processo ou worker de fundo para presença.
- Não alterar dados históricos, memberships, atribuições ou comentários ao desativar.
- Não adicionar exclusão definitiva de usuário, aprovação de reativação, histórico de logins ou lista detalhada de dispositivos.
- Não cambiar o layout do cabeçalho nem o comportamento de sincronização em tempo real do board.

## Decisions

### 1. Modelo de dados do ciclo de vida

Em `users`, adicionar:

- `is_active` booleano/inteiro, `NOT NULL DEFAULT true` (SQLite `integer(mode: 'boolean')`, PostgreSQL `boolean`). Usuários existentes migram como ativos.
- `last_login_at` texto ISO UTC nullable, gravado somente na criação de sessão humana bem-sucedida.
- `sessions_invalidated_at` texto ISO UTC nullable, atualizado para o instante da desativação e preservado na reativação para que um JWT antigo não volte a valer.

Alternativas consideradas:

- Derivar último login de `login_attempts`: descartado porque a tabela é global, não tem `user_id`, não cobre a mesma identidade de forma direta e não registra o vínculo OAuth.
- Invalidar sessões apagando tokens: descartado porque o JWT é stateless e não há tabela de sessões; o custo de criar uma seria desproporcional ao pedido.
- Apenas checar `is_active` no middleware: rejeitado porque um cookie antigo voltaria a funcionar ao reativar a conta. Comparar o `authTime` do JWT com `sessions_invalidated_at` resolve isso sem estado adicional.

`PublicUserRecord` e a serialização administrativa passam a incluir `isActive` e `lastLoginAt`; `sessionsInvalidatedAt` permanece interno (não sai na API pública). As portas de identidade ganham operações explícitas para alternar status (gravando também o corte de sessão) e registrar o último login. SQLite e PostgreSQL recebem implementações equivalentes, cobertas por testes de paridade.

### 2. Efeito da desativação no acesso

- `authMiddleware`/`resolveSessionContext`: após reconsultar o usuário, rejeitar quando `isActive` for falso. Para sessão humana, rejeitar também quando `authTime` for anterior a `sessionsInvalidatedAt` (em segundos). O middleware já é executado em toda requisição, então a mudança vale sem esperar expiração do cookie.
- Login local: verificar credenciais primeiro; somente com senha correta revelar `403 ACCOUNT_DISABLED` ("Conta desativada"), sem emitir cookie. Senha incorreta continua retornando o `401` genérico, preservando a proteção contra enumeração.
- Login integrado (Microsoft/Google): após validar a identidade, se o usuário estiver inativo responder `403` sem emitir sessão; não vincular identidade nem aceitar convite de conta inativa.
- API Keys: `authMiddleware` já busca o Owner; se o Owner estiver inativo, não preencher `ctx` e responder `401`.
- MCP OAuth: `activeUser` e a resolução de access token em `routes/mcp.ts` passam a exigir `isActive`; autorização, troca de código e refresh de conta inativa falham sem emitir tokens.
- Aceite de convite local: verificar se o usuário está ativo antes de concluir o aceite/emitir sessão; conta desativada com convite pendente só volta a aceitar após reativação.
- Reativação: limpa `isActive` para verdadeiro, sem apagar `sessions_invalidated_at`, memberships ou dados. Um novo login cria sessão com `authTime` posterior ao corte.

### 3. API e UI de administração de usuários

- Nova rota `PATCH /api/users/:userId/status` com corpo estrito `{ active: boolean }`, protegida por `requireGlobalGroup('ADMIN')`.
- Validações no servidor: alvo existe no tenant ativo (senão `404`), alvo não é o próprio executor (`403`), Admin não altera `ROOT` (`403`; Root pode alterar outro Root, mas não a si mesmo) e a atualização é filtrada por `tenant_id` e `id`. Registrar log de auditoria com executor, alvo e novo estado, sem dados sensíveis.
- `GET /users` adiciona `isActive` e `lastLoginAt` a cada item, mantendo busca, filtro por grupo e paginação existentes. A rota não muda o formato dos demais campos.
- `AdminUsersPage` ganha:
  - coluna **Último login** com `formatDateTime(lastLoginAt)` ou texto traduzido "Nunca acessou" quando nulo;
  - indicador de estado e controle acessível (`role="switch"` ou botão com `aria-checked` e rótulo com o nome do usuário) na linha; próprio usuário e contas `ROOT` para Admin ficam desabilitados;
  - estado de salvamento por linha, sem atualização otimista: só altera a linha após sucesso invalidando `queryKeys.adminUsers`; em erro, mantém o estado anterior e mostra mensagem.
- Textos novos nos namespaces `common` (admin) e `board` (presença), com paridade PT-BR/EN/ES.

### 4. Registro de último login

- `recordUserLogin(context, userId, nowIso)` atualiza `last_login_at` apenas nos pontos que criam sessão humana nova: `POST /auth/login` após senha válida e status ativo; callback OAuth após identidade válida e status ativo; aceite de convite local após validação e status ativo.
- Renovação deslizante de sessão, `GET /auth/me`, requisições comuns, uso de API Key e operações administrativas não atualizam o campo.
- O relógio é o do servidor e o valor é persistido em ISO UTC; a formatação fica no web pelo locale do usuário.

### 5. Modelo e endpoints de presença

Nova tabela `project_presence`:

- `tenant_id`, `project_id`, `user_id`, `last_seen_at` (ISO UTC), todos `NOT NULL`.
- Chave primária composta `(tenant_id, project_id, user_id)` — uma linha por usuário/projeto, independentemente de abas/dispositivos.
- FKs compostas `(tenant_id, project_id)` → `projects(tenant_id, id)` e `(tenant_id, user_id)` → `users(tenant_id, id)`, com `ON DELETE CASCADE`.
- Índice `(tenant_id, project_id, last_seen_at)` para a consulta de ativos e limpeza.

Nova rota `routes/presence.ts`, montada em `/api/projects/:projectId/presence`, com `authMiddleware` e `requireRole('VIEWER')`:

- `POST /` — lê o `tenant_id` e `userId` exclusivamente do contexto autenticado, faz upsert de `last_seen_at = now` no par projeto/usuário e responde `204`. Não aceita corpo com identidade. Pode remover, de forma best-effort, linhas do mesmo projeto com `last_seen_at` mais antigo que 24 h para manter a tabela limitada.
- `GET /` — `now - 60s` como corte, consulta linhas do tenant/projeto com `last_seen_at >= corte`, faz join com `users` filtrando `is_active = true`, e retorna `{ users: [{ id, name, avatarUrl }] }` ordenado por nome e id para ordem estável. Não grava nada.
- Constantes: TTL de 60 s no servidor (`PRESENCE_TTL_MS = 60_000`) e batida/polling de 15 s no web (`PRESENCE_POLL_MS = 15_000`). O relógio de referência é sempre o do servidor; o web não envia timestamp.

Alternativas consideradas:

- Presença no WebSocket: reduziria polling, mas exigiria distinguir presença de conexão de sync, coordenar salas entre réplicas e lidar com reconexão; descartado por custo/escopo.
- Redis/Valkey com TTL: mais simples que banco para expirar, mas quebraria o perfil SIMPLE e adicionaria dependência operacional; a tabela com filtro por timestamp funciona nos dois perfis.
- Uma linha por sessão/aba: exigiria identificador de aba e endpoint de saída; uma linha por usuário/projeto deduplica e o TTL cobre fechamento.

### 6. UI de presença no cabeçalho

- Hook `useProjectPresence(projectId)` (com helpers puros para constantes/ordenação/limite de avatares fora do React) é usado pelo `AppShell` quando `projectId` está presente, cobrindo Board, Dashboard e Configurações sem duplicação por página. Páginas globais (Admin, Conta, Projetos) não têm `projectId` de projeto e não geram presença.
- No mount e a cada 15 s, envia `POST` de batida e busca `GET` da lista; em `window focus` e `visibilitychange` para visível dispara atualização imediata. Requisições sobrepostas são evitadas com flag em memória e canceladas no unmount/troca de projeto com `AbortController`. Falhas de rede/HTTP são silenciosas e o próximo ciclo tenta novamente; 401 segue o fluxo normal de sessão do cliente HTTP.
- `ProjectPresenceBadge` renderiza no cabeçalho até 5 `UserAvatar` (reutilizando o componente existente) e, se houver mais, um indicador `+N`; cada avatar tem nome acessível/dica, e o conjunto expõe a lista de nomes (inclusive para leitor de tela/tooltip). O próprio usuário aparece na lista, pois a presença é do projeto.
- Sem endpoint de saída: ao desmontar o `AppShell` os timers param e o servidor deixa de listar o usuário após o TTL.

## Risks / Trade-offs

- **[Dois requests pequenos a cada 15 s por aba em tela de projeto]** → payloads mínimos, índices por tenant/projeto/período e sem escrita no `GET`; custo aceito pelo requisito e fácil de ajustar pelas constantes.
- **[Abas em segundo plano podem ter timers atrasados e sair da lista]** → TTL de 60 s com batida de 15 s tolera perdas; foco/visibilidade disparam atualização imediata; presença significa projeto aberto/ativo, não histórico.
- **[Usuário fechado permanece visível por até 60 s]** → trade-off explícito para não precisar de endpoint de saída; expiração automática resolve quedas de rede e fechamento.
- **[Cookie antigo voltar a valer após reativar]** → corte por `sessions_invalidated_at` comparado ao `authTime` do JWT; novo login é obrigatório.
- **[Desativar quebra API Keys/automações do usuário]** → bloqueio intencional enquanto inativo, com 401; reativar devolve o uso das credenciais não revogadas; o administrador continua podendo revogar chaves/conexões definitivamente.
- **[Novas colunas na tabela `users` e novo campo na listagem]** → mudanças aditivas com default e campos nulos; clientes antigos ignoram os campos; testes de paridade garantem SQLite = PostgreSQL.
- **[Testes com timers de 15 s/60 s]** → testes de lógica pura e de hook/componente com fake timers; o smoke/E2E não deve depender de espera real de 60 s.

## Migration Plan

1. Gerar/aplicar migrations nos dois dialetos:
   - SQLite: `0065_user_lifecycle_and_presence.sql` adiciona `is_active` (default 1), `last_login_at` e `sessions_invalidated_at` em `users` e cria `project_presence` com PK, FKs compostas e índice; atualizar snapshot/journal do Drizzle.
   - PostgreSQL: `0040_user_lifecycle_and_presence.sql` adiciona `is_active` (default true), `last_login_at`, `sessions_invalidated_at` e cria `project_presence` equivalente.
   - Atualizar `db/schema.ts` e `db/postgres/schema.ts`.
2. Dados existentes: todos os usuários ficam ativos; último login e corte ficam nulos; presença nasce vazia. Rodar `bun run db:migrate` no fluxo de deploy antes de subir a API.
3. Rollback de aplicação: a versão anterior ignora as novas colunas e a tabela; `is_active` tem default, então inserts antigos continuam válidos. A tabela de presença pode ficar órfã sem impacto funcional. Rollback de schema destrutivo não é necessário.
4. Validação: `bun run check`, `bun run test:smoke`, testes de paridade/migration, `check:docs`, `check:i18n`, `openspec:validate` e atualização da wiki (Administração de usuários, Configurações/Board e perfis).
