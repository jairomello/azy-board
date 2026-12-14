# Tasks

## 1. Domínio e formato de menções

- [x] 1.1 Definir em `packages/domain` os tipos e o parser/serializador de menções de comentário (`@[Nome](mention:<userId>)`), com extração de ids únicos, contagem de texto visível (limite 2000) e fallback de nome; exportar pelo entrypoint do pacote. Verificar com testes unitários cobrindo texto puro, múltiplas menções, nome repetido, texto com HTML literal e entrada malformada.
- [x] 1.2 Adicionar testes de serialização/desserialização round-trip e de rejeição de token com userId vazio/inválido; verificar com `bun test packages/domain` (ou suíte do pacote) verde.

## 2. Banco de dados e persistência

- [x] 2.1 Adicionar `itemComments` e `itemCommentLikes` em `apps/api/src/db/schema.ts` e `apps/api/src/db/postgres/schema.ts`, com `tenant_id`, `project_id`, `item_id`, `parent_id`, autor, corpo, timestamps, `edited_at`, índices e FKs em cascata; incluir comentários `// [TENANT]` e `// [DB-SWAP]` nos pontos aplicáveis. Verificar com typecheck dos pacotes e inspeção do schema gerado.
- [x] 2.2 Criar migration SQLite sequencial após `0063` (com journal/snapshot Drizzle) e migration PostgreSQL `0039_item_comments.sql`; rodar `bun run test:migrations` e verificar aplicação limpa nos dois perfis.
- [x] 2.3 Estender `PersistencePorts`/modelos com a porta `comments` (listar raízes paginadas com `replyCount` e `summary` total de comentários/respostas/curtidas, listar respostas paginadas, obter, criar, editar, excluir, curtir/descurtir) e implementar nos adapters SQLite e PostgreSQL com todas as queries filtradas por tenant/projeto/item e agregação de curtidas/estado `likedByMe`; verificar com testes de integração de adapter nos dois backends (incluindo isolamento cross-tenant, resumo independente da página e cascata de exclusão do item/raiz).
- [x] 2.4 Garantir que a criação/edição do comentário grave comentário e eventos notificáveis na mesma transação em ambos os adapters, retornando erro sem persistir comentário quando a captura falhar; verificar com teste que simula falha de captura.

## 3. API REST de comentários

- [x] 3.1 Adicionar schemas zod de criar/editar comentário (corpo, `parentId`, limite, tokens de menção) em `apps/api/src/validation.ts` e validar no servidor se todos os usuários mencionados são membros do projeto no tenant; verificar com testes unitários de validação (vazio, longo, menção externa/inválida).
- [x] 3.2 Criar `apps/api/src/routes/comments.ts` com GET de raízes (VIEWER, paginado, `summary` total do item, `replyCount` sem conteúdo das respostas, autor/avatar, curtidas, `likedByMe`), GET `/:commentId/replies` (VIEWER, paginado em ordem ascendente, só para raiz do item), POST (MEMBER), PATCH (autor), DELETE (autor ou ADMIN) e PUT/DELETE like (MEMBER), bloqueando escrita em item arquivado e resolvendo o raiz para respostas; montar em `apps/api/src/index.ts` sob `/projects/:projectId/items/:itemId/comments`. Verificar com testes de rota cobrindo papéis, anti-IDOR, item arquivado/excluído, paginação de raízes e respostas, resumo independente da página, thread de profundidade 2, curtida idempotente e exclusão em cascata.
- [x] 3.3 Garantir comentários separados de `item_logs` (nenhum registro criado por criar/editar/excluir/curtir); verificar com teste que compara a contagem da auditoria e do diário antes/depois.

## 4. Notificações de menção e acompanhamento

- [x] 4.1 Na criação do comentário, capturar `mention.created` para cada membro mencionado (exceto autor), com `mentionedUserId`, `mentionedEmail`, `commentId`, `source: 'comment'` e `authorName`; na edição, capturar apenas menções novas usando chave de idempotência por comentário/usuário. Verificar com testes que o evento é gravado na transação e que retry/edição não duplica.
- [x] 4.2 Capturar `card.followed.comment` na criação com `commentId`, `commentAuthorName`, `commentExcerpt`, `mentionedUserIds` e `source: 'comment'`; atualizar `notificationCopy` e `resolveRecipients` em `apps/api/src/services/notifications/expansion.ts` para usar autor/resumo quando presentes, excluir mencionados dos seguidores e manter fallback para eventos legados (diário). Verificar com testes de expansão: seguidor mencionado recebe só menção, seguidor comum recebe resumo/autor, autor não recebe, preferência desativada suprime.
- [x] 4.3 Atualizar `expansion.ts` para resolver `mention.created` preferindo `mentionedUserId` e usando `mentionedEmail` como fallback; verificar com testes de expansão para payload novo e legado.

## 5. Interface na `ItemModal`

- [x] 5.1 Criar o parser/renderizador de texto de comentário com chips de menção (sem HTML cru) e o compositor de texto puro com picker de menções acessível por teclado/lista (filtro por nome, exclusão do autor, inserção de chip, colar como texto puro, limite de 2000 e envio por botão/`Ctrl/Cmd+Enter`); verificar com testes de componente e utilidades de tokenização.
- [x] 5.2 Criar `ItemCommentsSection` com resumo quantitativo abaixo da descrição (total de comentários, respostas quando houver e curtidas, atualizado após criar/responder/excluir/curtir), carga inicial de no máximo 3 raízes via `limit=3`, ação Ver mais comentários paginando sob demanda sem duplicar, estado vazio/carregando/erro, curtir/descurtir otimista com rollback, responder, editar inline, excluir com confirmação e ocultação de controles para VIEWER/card arquivado; verificar com testes de componente cobrindo cada estado, limite de 3, paginação, resumo e falha de API.
- [x] 5.3 Implementar threads de respostas inicialmente fechadas com contagem (`Ver N respostas`), carregamento sob demanda via `/:commentId/replies` ao expandir, estados de loading/erro por thread, paginação adicional de respostas, ação recolher e abertura automática do thread ao enviar resposta, atualizando contagem e resumo; verificar com testes de componente que garantem que nenhuma requisição de respostas ocorre antes de expandir.
- [x] 5.4 Implementar o comportamento de espaço limitado: wrapper compacto da lista com altura máxima e expansão/recolhimento no local (`Ver mais`/`Ver menos`) sem rolagem interna adicional, e truncamento visual de comentários longos (raiz e resposta) com `Ver mais`/`Ver menos` apenas quando houver overflow, reavaliado após edição/resize; verificar com testes de componente com simulação de overflow e sem overflow.
- [x] 5.5 Integrar o resumo e a seção na área Detalhes de `apps/web/src/components/ItemModal.tsx` imediatamente após o bloco de descrição, sem interferir no rascunho da descrição nem no botão Salvar do card, e sem exibir para item `__new__`; verificar com teste de contrato da `ItemModal` e teste de componente que publicar comentário não altera o rascunho.
- [x] 5.6 Adicionar chaves `comments.*` em `apps/web/src/i18n/locales/{pt-BR,en,es}/board.json` (incluindo acessibilidade, pluralização de respostas, tempos relativos e rótulos Ver mais/Ver menos) e usar helpers de formatação por locale; verificar com `bun run check:i18n` e teste que troca o idioma mantendo o conteúdo do usuário.

## 6. Integração e verificação final

- [x] 6.1 Atualizar documentação de ajuda/README apenas se o fluxo de comentários exigir instrução de usuário; verificar com `bun run check:docs` e `bun run openspec:validate`.
- [x] 6.2 Executar `bun run check` (typecheck, lint, persistence, api-boundary, testes e build) e corrigir eventuais falhas.
- [x] 6.3 Executar `bun run test:smoke` e validar manualmente o fluxo web/API (resumo abaixo da descrição, carga inicial de 3 raízes, Ver mais comentários sob demanda, respostas fechadas e abertas sob demanda, área compacta ampliada/recolhida, comentário longo truncado/expandido, criar comentário, mencionar membro e conferir notificação, responder, curtir/descurtir, editar/excluir, VIEWER somente leitura e card arquivado somente leitura).
