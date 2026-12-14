# Design

## Context

Ver `proposal.md` para motivação. Hoje a `ItemModal` concentra descrição (rich text), propriedades, subtarefas, checklists, links, dependências, anexos e a área Histórico com Auditoria automática e Diário de trabalho. Não há entidade de comentário nem rota correspondente.

O módulo de notificações já possui o catálogo e o pipeline de expansão para `mention.created` e `card.followed.comment` (`packages/domain/src/notifications.ts`, `apps/api/src/services/notifications/expansion.ts`). Hoje `mention.created` é capturado apenas a partir de `@email` em descrição/diário, e o diário manual reutiliza `card.followed.comment` como evento de atividade. A change aproveita esse pipeline sem criar novos itens de catálogo, mas precisa distinguir comentários reais e garantir a deduplicação entre menção e acompanhamento.

A persistência é abstraída por portas em `apps/api/src/persistence/ports.ts`, com implementações separadas para SQLite (`apps/api/src/db/sqlite/adapter.ts` + migrations em `apps/api/src/db/migrations/` e schema em `apps/api/src/db/schema.ts`) e PostgreSQL (`apps/api/src/db/postgres/adapter.ts` + migrations em `apps/api/src/db/postgres/migrations/` e schema em `apps/api/src/db/postgres/schema.ts`). Toda tabela de negócio carrega `tenant_id`.

## Goals / Non-Goals

**Goals:**
- Persistir comentários, respostas e curtidas com isolamento por tenant/projeto/item e integridade em cascata.
- Oferecer API REST paginada por threads e UI na área Detalhes da `ItemModal`, abaixo da descrição, com resumo quantitativo e visualização compacta com expansão progressiva.
- Validar menções contra membros do projeto e acionar `mention.created` de forma transacional.
- Reaproveitar `card.followed.comment` para seguidores, sem duplicar notificação a quem foi mencionado.
- Funcionar igualmente em SIMPLE (SQLite) e ADVANCED (PostgreSQL), com i18n PT-BR/EN/ES.

**Non-Goals:**
- Realtime via WebSocket, feeds globais, notificações de curtida, respostas com anexos/imagens/links, reações além de curtir, edição de histórico de comentários ou moderação/denúncia.
- Ferramentas MCP para comentários.
- Comentários em `StoryModal`/`EpicModal` nesta versão; a API aceita qualquer item existente, mas a UI entrega a seção na `ItemModal`.
- Alterar o painel de Auditoria automática, o Diário de trabalho ou o formato de `item_logs`.

## Decisions

### Modelo de dados: duas tabelas novas, sem reutilizar `item_logs`

`item_comments` guarda um comentário por linha:
- `id`, `tenant_id`, `project_id`, `item_id`, `parent_id` (nulo para raiz; id do comentário raiz para respostas), `author_id`, `body` (texto canônico com tokens de menção), `created_at`, `updated_at`, `edited_at` (nulo quando nunca editado).

`item_comment_likes` guarda uma curtida por linha:
- `id`, `tenant_id`, `comment_id`, `user_id`, `created_at`, com índice único `(tenant_id, comment_id, user_id)`.

Índices:
- `item_comments`: `(tenant_id, item_id, parent_id, created_at)` para listar threads e respostas; `(tenant_id, item_id)` para contagem.
- `item_comment_likes`: `(tenant_id, comment_id)` para contagem e estado por usuário.

Fks compostas por `(tenant_id, ...)` seguem o padrão de `item_watchers`/`item_logs`, com cascata ao excluir item, projeto, comentário (respostas e curtidas) e usuário. `project_id` é desnormalizado para permitir consulta e anti-IDOR diretos por projeto sem join adicional.

Alternativa descartada: armazenar curtidas como JSON em `item_comments`. Perderia unicidade por usuário, contagem eficiente e integridade referencial.

### Thread de profundidade 2 normalizada no raiz

A API aceita `parentId` de qualquer comentário existente do mesmo item. Se o pai for uma resposta, o servidor resolve o raiz (`parent.parentId ?? parent.id`) e grava esse raiz em `parent_id`. Assim o banco sempre tem profundidade máxima 2, a listagem ordena raízes por `created_at DESC` e respostas por `created_at ASC`, e a UI não precisa de recursão.

Alternativa descartada: profundidade arbitrária. Aumentaria complexidade de renderização, paginação e exclusão sem ganho para a discussão pedida.

### Menções com identidade estável, não e-mail no texto

O corpo é texto simples com tokens no formato `@[Nome](mention:<userId>)`. Um parser/formatador único (compartilhado entre web e API, em `packages/domain` ou módulo próprio) extrai/valida tokens e ids. O texto literal fora dos tokens é sempre escapado na renderização React; nunca é interpretado como HTML.

Ao criar/editar, a API valida que todo `userId` dos tokens é membro do projeto no tenant atual. Usuários inválidos geram 422 e nada é persistido. O token guarda o nome de exibição como fallback; se o membro ainda existir, a UI resolve o nome/avatar atuais. O limite de 2000 caracteres é aplicado ao texto visível (sem contar a sintaxe do token).

O compositor usa um campo `contenteditable` controlado, restrito a texto puro e chips de menção não editáveis, com picker ancorado no caret disparado por `@` ou por botão de menção. Ao salvar, o componente serializa segmentos para o formato canônico; ao editar, desserializa para segmentos. Colar conteúdo traz apenas texto puro. Não se usa Tiptap: o requisito exclui formatação rica e o editor rico adicionaria peso e caminhos de HTML não desejados.

Alternativa descartada: manter `@email` como na V1 de descrição. É impraticável para o usuário e ambíguo após troca de e-mail. O parser existente de `@email` não é usado para comentários.

### Curtidas idempotentes via endpoints PUT/DELETE

- `PUT /comments/:commentId/like` garante a curtida do usuário atual (`ON CONFLICT DO NOTHING`).
- `DELETE /comments/:commentId/like` remove a curtida se existir.
- Ambos retornam 200 com `{ commentId, likesCount, likedByMe }`.

A UI aplica atualização otimista e reverte em erro. A resposta sempre reflete o estado real do banco, evitando deriva em cliques rápidos.

Alternativa descartada: `POST .../toggle`. Não seria idempotente em retry de rede e dificultaria reconciliação.

### API REST

Rotas montadas em `apps/api/src/index.ts` sob `/projects/:projectId/items/:itemId/comments`, com `authMiddleware` e `requireRole`:

- `GET /` (`VIEWER`): `page` (padrão 1), `limit` (padrão 20, máximo 100; a UI pede `limit=3`). Retorna `{ data: CommentThread[], total, page, limit, summary }`, onde `total` conta threads raiz e `summary` traz `{ commentsCount, repliesCount, likesCount }` totais do item (raízes + respostas e curtidas de todos os comentários), independentes da página. Cada thread traz o comentário raiz com `author: { id, name, avatarUrl } | null`, `replyCount`, `likesCount`, `likedByMe`, `mentions: [{ userId, name }]`, `authorId`, `editedAt`, mas sem o conteúdo das respostas.
- `GET /:commentId/replies` (`VIEWER`): `page` (padrão 1), `limit` (padrão 20, máximo 100), aceito apenas para comentário raiz do item (senão 404). Retorna `{ data: CommentReply[], total, page, limit }` em ordem cronológica ascendente, com autor, curtidas, `likedByMe`, `mentions` e `editedAt`.
- `POST /` (`MEMBER`): `{ body, parentId? }` → 201 com o comentário criado.
- `PATCH /:commentId` (`MEMBER`, autor apenas): `{ body }` → 200 com comentário atualizado.
- `DELETE /:commentId` (`MEMBER`, autor ou ADMIN): 204.
- `PUT /:commentId/like` e `DELETE /:commentId/like` (`MEMBER`): 200 com contagens.

Toda operação busca o item pelo contexto de persistência do tenant/projeto (`persistence.items.getItem(projectContext, projectId, itemId)`) antes de tocar comentários; item inexistente/fora do tenant/projeto retorna 404/403 sem revelar dados. Escritas em item `ARCHIVED` retornam 409/422 com código acionável. `VIEWER` recebe 403 em qualquer escrita.

Os schemas de validação ficam em `apps/api/src/validation.ts` (zod), seguindo o padrão das rotas existentes.

### Persistência e captura transacional de notificações

Nova porta `comments` em `PersistencePorts`:
- `listCommentThreads(context, projectId, itemId, { page, limit, viewerId })` (raízes + `replyCount` + `summary` total via contagens agregadas)
- `listCommentReplies(context, projectId, itemId, commentId, { page, limit, viewerId })`
- `getComment(context, projectId, itemId, commentId)`
- `createComment(context, projectId, itemId, input, notificationContext)`
- `updateComment(context, projectId, itemId, commentId, input, notificationContext)`
- `deleteComment(context, projectId, itemId, commentId)`
- `setCommentLike(context, projectId, itemId, commentId, userId, liked)`

A criação/edição roda dentro da transação/UoW do adapter (SQLite `runSqliteAtomic`/`itemUnitOfWork`; PostgreSQL transação do adapter), gravando o comentário e os eventos notificáveis no mesmo commit, como já fazem `captureItemNotification`/`captureMentionNotifications` em `apps/api/src/db/sqlite/itemUnitOfWork.ts` e o equivalente PostgreSQL. A exclusão remove comentário/curtidas na mesma transação.

Listagem evita N+1: uma query paginada de raízes, uma query agregada de `replyCount` por raiz, uma query agregada de curtidas dos comentários visíveis, uma query das curtidas do solicitante e uma query de resumo (contagem de raízes, respostas e curtidas do item). O conteúdo das respostas só é lido no endpoint de respostas, quando o usuário expande o thread.

### Notificações: reutilizar eventos existentes e fechar a deduplicação

Na criação do comentário:
- Para cada `userId` mencionado (exceto o autor), captura `mention.created` com `payload` contendo `mentionedUserId`, `mentionedEmail` (resolvido pelo membro), `commentId`, `source: 'comment'` e `authorName`. A expansão passa a preferir `mentionedUserId` e usa `mentionedEmail` como fallback, mantendo compatibilidade com os eventos legados de descrição/diário.
- Captura `card.followed.comment` com `payload` contendo `commentId`, `commentAuthorName`, `commentExcerpt` (primeiros ~140 caracteres do texto visível), `mentionedUserIds` e `source: 'comment'`. A cópia de notificação (`notificationCopy`) passa a usar autor e resumo quando presentes, mantendo o texto genérico para eventos legados sem esses campos.
- A expansão de `card.followed.comment` exclui os `mentionedUserIds` do payload da lista de seguidores. Assim o seguidor mencionado recebe apenas `mention.created`, sem precisar de deduplicação global entre eventos diferentes.
- O autor é excluído em todas as regras (seguidores e menções a si mesmo).

Na edição: calcula-se a diferença entre menções antigas e novas; apenas os usuários recém-adicionados recebem `mention.created`, com chave de idempotência por comentário e usuário. Não há novo evento de acompanhamento em edição.

A chave de idempotência dos eventos de comentário usa o id do comentário (`comment:<id>:mention:<userId>`, `card.followed.comment:...:comment:<id>`), garantindo retry/replay sem duplicar. A captura usa os helpers existentes, estendidos para aceitar a lista estruturada de menções sem reutilizar o regex de `@email`.

### Expansão progressiva, truncamento e resumo

- **Carga inicial de 3 raízes:** a UI chama `GET /comments?page=1&limit=3`; a ação **Ver mais comentários** solicita a próxima página com `limit=3` e acrescenta sem duplicar. O retorno traz `total` para saber se ainda há páginas.
- **Respostas fechadas e sob demanda:** cada raiz exibe `Ver N respostas` (pluralizado por i18n). Ao abrir, a UI chama `GET /:commentId/replies?page=1&limit=20`, guarda o resultado em cache local do componente e permite recolher. Se houver mais respostas, oferece paginação incremental. Enviar resposta abre o thread e insere a resposta retornada; excluir uma resposta ou raiz atualiza/recolhe o thread.
- **Área compacta:** a lista fica dentro de um wrapper com altura máxima compacta (`max-h-[320px]`, `overflow-hidden` e gradiente inferior), sem rolagem interna própria — a rolagem continua sendo apenas a do miolo da `ItemModal`. Um observer (`ResizeObserver`/medição de `scrollHeight > clientHeight`) só exibe **Ver mais** quando há conteúdo cortado; expandir remove o limite no próprio local e mostra **Ver menos**. Resumo, compositor e ações ficam fora do wrapper recortado.
- **Comentários longos:** componente reutilizável para raiz e resposta aplica clamp visual de 4 linhas (`line-clamp-4`) e mede overflow para exibir **Ver mais** apenas quando o texto não cabe; expandir mostra o texto completo com **Ver menos**. A medição é reavaliada ao editar o texto, redimensionar a modal ou carregar fontes/conteúdo assíncrono.
- **Resumo:** o `summary` do GET de raízes alimenta a linha de resumo logo abaixo da descrição (`N comentários · N respostas · N curtidas`, omitindo respostas quando zero). Ações locais ajustam as contagens imediatamente e a próxima resposta do servidor reconcilia os totais; o resumo sempre representa o item inteiro, não só a página visível.

Alternativas descartadas: rolagem interna na seção (criaria rolagem dupla na modal); truncar por quantidade fixa de caracteres (não respeita largura/responsividade e corta palavras curtas cedo demais); trazer todas as respostas junto da raiz (payload desnecessário para quem não abre a thread).

### UI na `ItemModal`

Novo componente `apps/web/src/components/ItemCommentsSection.tsx` (e um hook/estado local ou `useQuery` conforme padrão vigente), renderizado dentro de `activeArea === 'details'`, imediatamente após o bloco da descrição:

- Props: `projectId`, `itemId`, `archived`, `members`, `currentUserId`, `currentUserRole`.
- `canWrite = currentUserRole !== 'VIEWER' && !archived`; `canAdmin = currentUserRole === 'ADMIN'`.
- Linha de resumo quantitativo abaixo da descrição, seguida da seção Comentários com avatar, nome, tempo relativo (helper existente/de `formatters`), corpo tokenizado em texto + chips de menção, botão de curtir com coração e contagem (`aria-pressed`), botão Responder, ações Editar/Excluir conforme autoria/ADMIN, indicador "editado".
- Raízes paginadas de 3 em 3 com **Ver mais comentários**; respostas fechadas por padrão com **Ver N respostas**, indentadas sob o raiz com linha vertical e ordem cronológica ascendente quando abertas; ações **Ocultar respostas** e **Ver mais respostas** quando aplicável.
- Área da lista compacta expansível (**Ver mais**/**Ver menos**) e truncamento de texto longo (**Ver mais**/**Ver menos**) conforme decisão acima.
- Compositor no topo ou rodapé da seção com avatar do usuário, campo de texto puro, picker de menções, botão Enviar e contador/limite; `Ctrl/Cmd+Enter` envia; botão explícito sempre disponível. Edição inline do comentário reutiliza o mesmo compositor.
- Leitura para VIEWER sem compositor nem ações de escrita.
- Estados: carregando (skeleton/texto), vazio convidativo para quem pode comentar, erro com retry, erro de ação sem perder texto digitado, loading/erro por thread ao abrir respostas.
- Toggle de curtida otimista com rollback em erro; resumo e contagem do comentário ajustados na resposta da API.
- Textos em `apps/web/src/i18n/locales/{pt-BR,en,es}/board.json` (namespace `comments.*`), sem strings fixas, incluindo pluralização de respostas e rótulos de acessibilidade de expandir/recolher.
- A seção não controla o botão Salvar do card; criar/editar/excluir/curtir chama a API diretamente. O rascunho de descrição (`useItemDescriptionDraft`) não é tocado.

`ItemModal` já mantém altura fixa com rolagem no miolo (`item-modal-layout`), então a seção cresce dentro do scroll existente sem alterar o layout da modal.

## Risks / Trade-offs

- **Payload e carregamento sob demanda:** raízes carregam em lotes de 3 e respostas só ao abrir o thread, com paginação de 20. Mitigação: índices por item/raiz, cache local por thread e medição de overflow só após renderização.
- **Overflow visual depende de layout/fontes:** o botão Ver mais de comentários longos e da área compacta depende de medição DOM. Mitigação: medir com `ResizeObserver`/comparação de `scrollHeight` e reavaliar em resize, edição e carregamento de fonte; fallback por limite de linhas CSS.
- **Consistência do resumo durante ações otimistas:** curtidas e exclusões alteram totais locais antes da resposta. Mitigação: aplicar deltas na resposta confirmada do servidor e reconciliar com o próximo `GET`/erro (rollback em falha).
- **Duplicação de notificações entre eventos:** mitigada excluindo `mentionedUserIds` dos destinatários de acompanhamento e usando chave de idempotência por comentário/usuário; testes cobrem seguidor mencionado e retry de expansão.
- **Eventos legados de `card.followed.comment` (diário manual):** payload antigo não tem autor/resumo/mentionedUserIds. A cópia e a expansão tratam campos ausentes com fallback, sem regressão.
- **Menções forjadas em API:** tokens com userId fora do projeto são rejeitados (422); renderização nunca interpreta HTML; autor não é notificado de menção a si mesmo.
- **Concorrência em curtidas/exclusões:** índice único e operações idempotentes; exclusão de comentário já removido retorna 404 idempotente para a UI reconciliar.
- **Card arquivado/excluído durante a edição:** API revalida o item na transação; exclusão do item cascateia comentários e curtidas.
- **Mudança de nome do membro:** tokens guardam nome snapshot para fallback; UI prefere o nome atual quando o membro é resolvido. Nomes duplicados não causam ambiguidade porque o id é a identidade.
- **Migração em dois perfis:** adicionar tabelas e índices apenas; sem backfill. Em rollback, as tabelas podem ficar órfãs sem afetar o restante, ou ser removidas por script manual com perda de comentários.

## Migration Plan

1. Adicionar migration SQLite sequencial (próxima após `0063`) e migration PostgreSQL `0039_item_comments.sql`, com `item_comments` e `item_comment_likes`, índices e FKs em cascata. Atualizar `schema.ts` e `postgres/schema.ts` e os snapshots/journal do Drizzle conforme o fluxo do projeto.
2. Implantar API e expansão de notificações compatíveis com eventos legados; UI pode ser liberada na mesma versão.
3. Rollback de código: a UI/rotas somem e as tabelas novas permanecem sem uso; não há alteração destrutiva em tabelas existentes. Limpeza opcional das tabelas novas mediante backup.
