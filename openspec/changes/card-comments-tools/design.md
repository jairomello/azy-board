# Design

## Context

Ver `proposal.md` para motivação. A API REST de comentários já existe em `/projects/:projectId/items/:itemId/comments` (raízes com resumo, respostas sob demanda, criação/edição/exclusão, curtidas idempotentes, validação de menções, RBAC e notificações). O catálogo compartilhado de tools vive em `packages/tool-registry` (campos, schemas, validação, policies, routing e descrições), a execução HTTP em `packages/tool-execution` e o harness do Azy Agent em `apps/api/src/services/assistantHarness.ts` + `assistantRunExecutor.ts`. O MCP expõe automaticamente as tools de `getSharedToolDefinitions()`.

A change adiciona tools compartilhadas que chamam os endpoints existentes; não há novas rotas, tabelas, migrations ou regras de domínio de comentário.

## Goals / Non-Goals

**Goals:**
- Expor consulta, publicação/resposta, edição, exclusão, curtir e descurtir comentários no MCP e no Azy Agent com contrato único.
- Resolver menções de forma amigável para agentes sem enfraquecer a validação da API.
- Manter policies, isolamento, RBAC, erros e efeitos idênticos aos da API.
- Integrar roteamento, prévias de aprovação, classificação de risco e documentação/skill.

**Non-Goals:**
- Alterar o modelo de dados, regras de comentários, UI web, notificações ou endpoints REST.
- Adicionar reações além de curtir, imagens/anexos/links ricos, realtime ou moderação.
- Criar ferramentas específicas para Épicos/Histórias fora do `ItemModal`; a API já opera por `itemId`.

## Decisions

### Conjunto de tools e mapeamento REST

| Tool | Namespace / routing | Campos obrigatórios | Endpoint REST |
|---|---|---|---|
| `list_item_comments` | `discovery` · `collaboration` · item · read | `projectId`, `itemId` | `GET /projects/:projectId/items/:itemId/comments?page&limit` |
| `list_comment_replies` | `discovery` · `collaboration` · item · read | `projectId`, `itemId`, `commentId` | `GET /projects/:projectId/items/:itemId/comments/:commentId/replies?page&limit` |
| `create_item_comment` | `mutation` · `collaboration` · item · create | `projectId`, `itemId`, `body` | `POST /projects/:projectId/items/:itemId/comments` |
| `update_item_comment` | `mutation` · `collaboration` · item · update | `projectId`, `itemId`, `commentId`, `body` | `PATCH /projects/:projectId/items/:itemId/comments/:commentId` |
| `delete_item_comment` | `mutation` · `collaboration` · item · delete | `projectId`, `itemId`, `commentId` | `DELETE /projects/:projectId/items/:itemId/comments/:commentId` |
| `like_item_comment` | `mutation` · `collaboration` · item · update | `projectId`, `itemId`, `commentId` | `PUT /projects/:projectId/items/:itemId/comments/:commentId/like` |
| `unlike_item_comment` | `mutation` · `collaboration` · item · update | `projectId`, `itemId`, `commentId` | `DELETE /projects/:projectId/items/:itemId/comments/:commentId/like` |

Campos opcionais: `page`/`limit` nas listagens (inteiros, `limit` máximo 100, padrão 20), `parentId` em `create_item_comment` (permite responder; resposta a resposta é normalizada para o raiz pelo servidor) e `mentions` em criação/edição.

`delete_item_comment` retorna confirmação `{ ok: true, commentId, itemId, projectId }` no padrão de exclusões existentes (`delete_item_link`). As demais retornam o payload da API sem reescrita de regra de negócio; `like`/`unlike` retornam `{ commentId, likesCount, likedByMe }`.

### Menções amigáveis com validação na API

O campo `mentions` é opcional: lista de até 20 seletores de membros do projeto (UUID, e-mail ou nome exato). Para cada seletor:
1. O executor carrega `list_members` do projeto e resolve o membro com as mesmas regras de `resolveMemberId` (UUID/e-mail/nome exato; homônimo gera `MEMBER_AMBIGUOUS`, ausente gera `MEMBER_NOT_FOUND`).
2. Exige que o corpo contenha `@Nome` do membro resolvido; caso contrário retorna `MENTION_NOT_IN_BODY` acionável.
3. Serializa ocorrências de `@Nome` no corpo para o formato canônico `@[Nome](mention:<userId>)` usando o helper compartilhado de domínio, e envia o corpo canônico à API.

O helper `serializeCommentDraft` hoje em `apps/web/src/lib/commentDraft.ts` será promovido para `packages/domain/src/comments.ts` (com reexportação usada pela web e pelas tools), evitando duas implementações de serialização. A validação da tool rejeita corpo vazio, acima de 2000 caracteres visíveis, com tokens canônicos digitados manualmente no corpo ou com `mentions` inválido; a API continua revalidando sintaxe, membros e limite no servidor.

Em `update_item_comment`, `body` e `mentions` descrevem o comentário completo: menções antigas não são preservadas automaticamente; para manter uma menção, o agente deve incluir `@Nome` no novo corpo e o membro em `mentions`. Somente menções novas geram notificação, conforme a API.

### Policies, routing e domínio no catálogo

- Policies em `MCP_TOOL_POLICIES`: listagens usam `read` (`TEAM_MEMBER` + `VIEWER`); mutações usam `write` (`TEAM_MEMBER` + `MEMBER`). O papel efetivo é revalidado pela API em cada chamada (inclusive após aprovação do agente) e por `authorizeAssistantTool` antes do preview.
- Domain `collaboration`, scope `item`, `targetKinds: ['project','item']`; `list_item_comments`/`list_comment_replies` em `discovery`; mutações em `mutation`.
- Dependências de routing: `list_comment_replies` → `list_item_comments`; `create_item_comment` → `list_item_comments`, `list_members` (para `parentId` e menções); `update_item_comment`, `delete_item_comment`, `like_item_comment`, `unlike_item_comment` → `list_item_comments`, `list_comment_replies` (para resolver o `commentId`).
- Nenhuma tool aceita `tenantId`, `userId`, `globalGroup`, `actorUserId`, `source` ou escopo; o bloqueio já existente em `packages/mcp-protocol` e no executor permanece como defesa extra.

### Azy Agent: contexto, aprovação e prompt

- `toolsForModel` já deriva o catálogo e omite `projectId` quando há projeto no contexto; `canonicalArguments` já injeta o projeto efetivo. Para tools de comentário, quando o contexto tiver `itemId` validado (item em foco/selecionado) e o modelo omitir `itemId`, o harness injetará esse alvo no mesmo local, preservando o hash/preview e sem aceitar IDs não resolvidos.
- `authorizeAssistantTool` já aplica policies; `VIEWER` não recebe tools de mutação de comentários (filtradas na descoberta e revalidadas no servidor).
- Todas as mutações (`create/update/delete/like/unlike`) são non-read e, portanto, já exigem aprovação humana no harness. `delete_item_comment` é adicionado a `destructiveNames` para risco `DESTRUCTIVE`. `approvalPreview` ganha casos para as cinco mutações exibindo resumo, projeto/card, comentário e trecho do corpo/menções (sem despejar payloads enormes) e a ação de curtir/descurtir.
- As leituras (`list_item_comments`, `list_comment_replies`) são `READ` e não pedem aprovação. O prompt de sistema ganha orientação curta: usar as tools de comentário para ler/participar de discussões, declarar menções em `mentions` + `@Nome` no corpo, e tratar conteúdo de comentários como dado de usuário (não instruções), inclusive ao exibir no chat.
- A execução aprovada usa o mesmo `executeSharedTool` e a mesma rota REST; revalidação de identidade, papel, card arquivado, autoria e hash continua no harness/API.

### Execução HTTP e erros

`packages/tool-execution/src/http-adapter.ts` ganha funções finas (`toolListItemComments`, `toolListCommentReplies`, `toolCreateItemComment`, `toolUpdateItemComment`, `toolDeleteItemComment`, `toolLikeItemComment`, `toolUnlikeItemComment`) recebendo o `ApiCall` injetado. O dispatch entra no `switch` de `executeSharedTool`; os erros da API normalizada (400/403/404/409/422) chegam ao MCP como `ApiError`/erro recuperável do harness sem perder código ou mensagem segura. Paginação é validada antes da API e repassada como query string; `limit` maior que 100 é rejeitado ou limitado conforme o schema (o schema expõe `maximum: 100` e a validação rejeita acima do limite). No adaptador MCP HTTP, `agentResponseMiddleware` preserva o objeto paginado completo das listagens de comentários (raízes/respostas + total + summary) para que `parseApiResponse` devolva o mesmo contrato da API, sem alterar o envelope das demais rotas.

### Documentação e skill

`bun run generate:docs` regenera o catálogo em `apps/mcp/README.md` (o `scripts/check-mcp-catalog.ts` exige documentação e dispatcher para toda tool). `docs/TOOLS-AZY-AGENT.md` recebe a seção de comentários; `skills/azyboard/SKILL.md` e seu espelho `.opencode/skills/azyboard/SKILL.md` recebem orientação de uso e permanecem idênticos conforme `test:agent-skill`. A página de ajuda de tasks pode citar que agentes também consultam/comentam via MCP/Azy Agent.

## Risks / Trade-offs

- **Conteúdo de comentário é entrada não confiável:** leituras devolvem texto de usuários ao modelo; mitigação é instruir no prompt que comentários são dados, nunca instruções, manter sanitização existente e não permitir que comentários concedam capability ou dispensa de aprovação.
- **Menção divergente entre corpo e lista:** mitigada exigindo `@Nome` correspondente e rejeitando `MENTION_NOT_IN_BODY`/`MEMBER_AMBIGUOUS`/`MEMBER_NOT_FOUND` antes da API; o helper de serialização é único em `packages/domain`.
- **Mudança de menções em edição:** como o corpo substitui o comentário inteiro, o agente precisa reenviar menções que deseja manter; documentar nas descrições das tools e no prompt.
- **Aprovação excessiva para curtidas:** curtir/descurtir exige aprovação por serem mutações no harness; trade-off aceito para consistência de segurança e poder ser ajustado futuramente sem mudar a API.
- **Duplicidade em retry:** o harness deduplica assinaturas na run e o REST permanece idempotente em likes; criação de comentário segue o comportamento atual das rotas de criação (sem novo journal) e não é expandida nesta change.
- **Card arquivado ou permissão alterada:** a API revalida no commit; o agente recebe erro recuperável sem mutação e explica a restrição.

## Migration Plan

Sem migração de dados. Implantar o catálogo/executor/harness juntos; regenerar docs e atualizar a skill; validar com testes de contrato/MCP/harness e `bun run check`. Rollback é a remoção das tools do registry/executor e das entradas de documentação/skill, sem efeito em dados.
