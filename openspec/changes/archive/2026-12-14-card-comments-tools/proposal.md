# Proposal

## Why

A funcionalidade de comentários de cards já está disponível na web e na API REST, mas code agents via MCP e usuários do Azy Agent ainda não conseguem consultar, comentar, responder, editar, excluir, curtir ou descurtir comentários. Sem tools compartilhadas, a discussão do card continua fora do fluxo AI-native e os agentes precisam montar chamadas REST manualmente.

Adicionar as ferramentas ao catálogo compartilhado de tools faz com que MCP e Azy Agent usem a mesma fonte de schemas, policies, validação, roteamento e execução, preservando permissões, isolamento e notificações já definidos para comentários.

## What Changes

- Novas tools compartilhadas no catálogo MCP/Azy Agent:
  - `list_item_comments` — lista comentários raiz paginados com resumo total (comentários, respostas e curtidas).
  - `list_comment_replies` — lista respostas de um comentário raiz sob demanda.
  - `create_item_comment` — cria comentário raiz ou resposta, com menções opcionais a membros do projeto.
  - `update_item_comment` — edita o próprio comentário e notifica apenas menções novas.
  - `delete_item_comment` — exclui comentário do autor ou qualquer comentário por ADMIN, com cascata de respostas e curtidas.
  - `like_item_comment` / `unlike_item_comment` — curte e descurte de forma idempotente.
- Menções amigáveis para agentes: `body` em texto simples com `@Nome` e lista opcional `mentions` de membros do projeto (ID, e-mail ou nome exato); o servidor valida e converte para o formato canônico de menção, rejeitando menção inválida/ambígua ou ausente do corpo.
- Policies de leitura (`VIEWER`) e escrita (`MEMBER`), revalidação server-side via API REST existente, isolamento por tenant/projeto/item, bloqueio de escrita em card arquivado e proibição de argumentos de identidade.
- Integração completa no Azy Agent: descoberta/roteamento por intenção, dependências para resolver `itemId`, `commentId` e membros, prompt de sistema, prévias de aprovação para mutações, classificação destrutiva para exclusão e aprovação humana antes de escrita.
- Atualização do catálogo documentado (`apps/mcp/README.md`), documentação de tools do agente, skill oficial e testes de contrato/catálogo/MCP/harness.
- Fora do escopo: novas capacidades de comentários (reações, imagens, anexos, links ricos, realtime, notificações de curtida), alteração de regras de comentário na web/API ou migrações de banco.

## Capabilities

### New Capabilities

- `card-comments-tools`: catálogo compartilhado e comportamento das ferramentas de comentários de cards para MCP e Azy Agent — leitura paginada, criação/resposta com menções, edição, exclusão, curtidas, permissões, isolamento, aprovação no agente e documentação sincronizada.

### Modified Capabilities

- `adaptive-agent-tool-routing`: incluir as ferramentas de comentários na classificação, descoberta progressiva, resolução de dependências e roteamento por intenção/contexto do Azy Agent.

## Impact

- **Tool registry (`packages/tool-registry`):** novos descritores em `fields.ts`, schemas/descrições/classificação em `registry.ts`, policies em `policies.ts` e validações em `validation.ts`; helper compartilhado de serialização de menções em `packages/domain` ou equivalente.
- **Tool execution (`packages/tool-execution`):** funções HTTP em `http-adapter.ts` chamando as rotas REST de comentários já existentes e despacho em `registry.ts`, incluindo resolução de membros para menções.
- **Azy Agent (`apps/api`):** roteamento/filtragem por policy já derivados do registry, prompt de sistema e `approvalPreview` para mutações de comentário; `delete_item_comment` classificado como destrutivo.
- **MCP (`apps/mcp`, `packages/mcp-protocol`):** catálogo e listagem expostos automaticamente pelo registry compartilhado; nenhuma alteração de protocolo ou rota MCP dedicada.
- **Documentação e skill:** `apps/mcp/README.md` regenerado, `docs/TOOLS-AZY-AGENT.md`, `skills/azyboard/SKILL.md` e espelho `.opencode/skills/azyboard/SKILL.md` atualizados.
- **API/banco:** sem novas rotas, tabelas ou migrations; as tools consomem a API de comentários existente e respeitam seu RBAC, validação e notificações.
