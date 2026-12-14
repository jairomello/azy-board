# Tasks

## 1. Domínio e serialização de menções compartilhada

- [x] 1.1 Promover para `packages/domain/src/comments.ts` a serialização de corpo com menções (`serializeCommentTextWithMentions`/`serializeCommentDraft`), mantendo parser/serializador canônicos e limite de 2000; adaptar `apps/web/src/lib/commentDraft.ts` para usar o helper e atualizar testes de domínio e web. Verificar com `bun test packages/domain/src/comments.test.ts apps/web/src/lib/commentDraft.test.ts` verdes.
- [x] 1.2 Adicionar validação de corpo de comentário em `packages/tool-registry/src/validation.ts` (texto simples, não vazio, visível ≤ 2000, sem sintaxe de token canônico digitada manualmente, `mentions` lista de até 20 seletores, `page`/`limit` e `commentId`/`parentId` válidos) com testes unitários cobrindo entradas válidas e inválidas. Verificar com `bun test packages/tool-registry` verde.

## 2. Catálogo compartilhado de tools

- [x] 2.1 Declarar as sete tools em `packages/tool-registry/src/fields.ts` (`list_item_comments`, `list_comment_replies`, `create_item_comment`, `update_item_comment`, `delete_item_comment`, `like_item_comment`, `unlike_item_comment`) com campos e obrigatórios exatos do design; adicionar policies de leitura/escrita em `policies.ts`. Verificar com teste de contrato que schema, obrigatórios e policies coincidem.
- [x] 2.2 Registrar classificação/routing (`collaboration`, item, `discovery`/`mutation`, operações, dependências e risco), `friendlyNames`, descrições e schemas especiais em `packages/tool-registry/src/registry.ts`; incluir as ferramentas na descoberta de leitura quando aplicável. Verificar com `bun test packages/tool-registry` e `bun run test:mcp-catalog` após documentação.
- [x] 2.3 Adicionar testes de contrato em `packages/tool-registry/src/registry-contract.test.ts` para as sete tools: schema × validação, policies `VIEWER`/`MEMBER`, routing/dependências, rejeição de campos de identidade e descrições que orientam `list_item_comments`/`list_comment_replies` para resolver `commentId`.

## 3. Adaptador HTTP e execução compartilhada

- [x] 3.1 Implementar em `packages/tool-execution/src/http-adapter.ts` as funções `toolListItemComments`, `toolListCommentReplies`, `toolCreateItemComment`, `toolUpdateItemComment`, `toolDeleteItemComment`, `toolLikeItemComment` e `toolUnlikeItemComment`, montando query strings de paginação e retornando os payloads/confirmações definidos; adicionar testes no estilo de `apps/mcp/src/tools.test.ts` com `ApiCall` fake verificando método, path e body.
- [x] 3.2 Integrar as sete funções no import e `switch` de `executeSharedTool` em `packages/tool-execution/src/registry.ts`; implementar resolução de `mentions` (via `list_members`, UUID/e-mail/nome exato, detecção de homônimo/ausente, `@Nome` obrigatório no corpo e serialização canônica) antes da chamada HTTP. Verificar com testes de `executeSharedTool` cobrindo criação raiz, resposta com `parentId`, menções válidas/inválidas/ambíguas/ausentes do corpo, edição, exclusão, curtidas, paginação e propagação de erros da API.
- [x] 3.3 Adicionar testes de compatibilidade no MCP (`apps/mcp`/`packages/mcp-protocol`) verificando que as tools aparecem na listagem, respeitam `defaultProjectId`/`projectLock` quando cabível, rejeitam argumentos de identidade e devolvem erro estruturado sem vazar corpo/IDs fora do escopo.

## 4. Azy Agent: contexto, aprovação e roteamento

- [x] 4.1 Atualizar `apps/api/src/services/assistantHarness.ts`: incluir `delete_item_comment` em `destructiveNames`, injetar `itemId` do contexto validado quando a tool de comentário omitir o alvo, adicionar instrução de comentários ao prompt de sistema (menções via `@Nome` + `mentions`, leitura sem aprovação, mutações com aprovação, conteúdo de comentário como dado não confiável) e adicionar `approvalPreview` para `create_item_comment`, `update_item_comment`, `delete_item_comment`, `like_item_comment` e `unlike_item_comment`. Verificar com testes de `assistantHarness.test.ts` cobrindo prévias, risco destrutivo, injeção de alvo e ausência de aprovação em leitura.
- [x] 4.2 Verificar e ajustar a descoberta/roteamento do agente para as intenções de comentário em `packages/tool-execution`/`apps/api`: tools de leitura no conjunto de intenção `read`, tools de escrita disponíveis quando solicitadas e filtradas por policy (`VIEWER` não recebe mutações), dependências `list_item_comments`/`list_comment_replies`/`list_members` carregadas quando necessário. Adicionar testes de roteamento/policy em `apps/api/src/services/assistantHarness.test.ts` e/ou `apps/mcp/src/registry.test.ts`.
- [x] 4.3 Adicionar testes de execução do harness para um fluxo de comentário com aprovação (`create_item_comment`) e para leitura de comentários (`list_item_comments`) garantindo que a operação aprovada executa uma vez, rejeição não muta e erros recuperáveis retornam ao modelo sem encerrar a run.

## 5. Documentação, skill e verificação

- [x] 5.1 Atualizar a documentação gerada (`bun run generate:docs` → `apps/mcp/README.md`), a seção de tools em `docs/TOOLS-AZY-AGENT.md` e a página de ajuda de tasks/agentes mencionando comentários via MCP/Azy Agent; atualizar `skills/azyboard/SKILL.md` e o espelho `.opencode/skills/azyboard/SKILL.md` com o uso das tools de comentários e menções. Verificar com `bun run test:mcp-catalog`, `bun run test:agent-skill` e `bun run check:docs`.
- [x] 5.2 Executar `bun run openspec:validate`, `bun run check` (typecheck, lint, persistência, fronteira API, testes e build) e `bun run check:bundle`, corrigindo eventuais falhas.
- [x] 5.3 Executar `bun run test:smoke` em ambiente isolado e validar manualmente via MCP/Azy Agent a consulta, criação/resposta com menção, curtida/descurtida e edição/exclusão de comentário, confirmando notificações e bloqueio de `VIEWER`/card arquivado.
