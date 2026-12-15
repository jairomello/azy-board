# card-comments-tools Specification

## Purpose

Disponibilizar comentários de cards como tools compartilhadas para MCP e Azy Agent, cobrindo consulta, publicação com menções, respostas, edição, exclusão e curtidas com permissões, isolamento e aprovação equivalentes à API.

## Requirements

### Requirement: Catálogo compartilhado de ferramentas de comentários

O sistema SHALL expor no catálogo compartilhado de tools, acessível por MCP e Azy Agent, as ferramentas `list_item_comments`, `list_comment_replies`, `create_item_comment`, `update_item_comment`, `delete_item_comment`, `like_item_comment` e `unlike_item_comment`, com schema, descrição, policy, routing e dispatcher derivados do mesmo descritor.

#### Scenario: MCP lista as ferramentas de comentários
- **WHEN** um cliente MCP consulta a lista de ferramentas
- **THEN** as sete ferramentas de comentários aparecem com schemas de entrada válidos e sem campos de identidade

#### Scenario: Azy Agent carrega as ferramentas de comentários
- **WHEN** o catálogo compartilhado é consultado pelo Azy Agent
- **THEN** as mesmas sete ferramentas aparecem com routing, policy e descrição coerentes com o MCP

#### Scenario: Leitura e escrita têm policies distintas
- **WHEN** as policies das ferramentas de comentários são inspecionadas
- **THEN** `list_item_comments` e `list_comment_replies` exigem `VIEWER` no projeto e as demais exigem `MEMBER`

#### Scenario: Tool sem descritor ou policy falha no contrato
- **WHEN** um executor de comentário existe sem descritor correspondente, ou um descritor não possui policy
- **THEN** os testes de contrato do catálogo falham apontando a ferramenta divergente

### Requirement: Consulta paginada de comentários e respostas

As ferramentas `list_item_comments` e `list_comment_replies` SHALL consultar os comentários de um card acessível, retornando raízes com quantidade de respostas e resumo total do item, ou respostas de um raiz em ordem cronológica. `page` e `limit` SHALL respeitar o intervalo de 1 a 100; recurso inexistente ou fora do escopo SHALL falhar sem revelar dados.

#### Scenario: Listar comentários raiz com resumo
- **WHEN** o agente invoca `list_item_comments` para um card acessível
- **THEN** a resposta contém as raízes paginadas, autor, curtidas, `replyCount` e o resumo total de comentários, respostas e curtidas do item

#### Scenario: Listar respostas sob demanda
- **WHEN** o agente invoca `list_comment_replies` com `commentId` de um comentário raiz do card
- **THEN** a resposta contém as respostas daquele raiz em ordem cronológica ascendente e o total de respostas

#### Scenario: Paginação inválida ou limitada
- **WHEN** o agente envia `page` ou `limit` fora do intervalo aceito
- **THEN** a validação rejeita a chamada antes da API ou aplica o limite máximo documentado sem retornar volume acima de 100

#### Scenario: Comentário ou item fora do escopo
- **WHEN** o agente tenta listar comentários de item inacessível ou respostas de comentário inexistente/outro card
- **THEN** a operação retorna erro seguro de não encontrado/não autorizado sem revelar dados

#### Scenario: Leitor consulta comentários
- **WHEN** um usuário com papel local `VIEWER` no projeto invoca as ferramentas de leitura
- **THEN** a consulta é permitida conforme o acesso ao card

### Requirement: Publicação de comentários e respostas com menções

`create_item_comment` SHALL criar comentário raiz ou resposta em texto simples, com até 2000 caracteres visíveis. `parentId` opcional SHALL associar a resposta ao raiz (resposta a resposta normalizada para o raiz). `mentions` opcional SHALL aceitar membros do projeto por ID, e-mail ou nome exato, exigir correspondência `@Nome` no corpo e converter para tokens canônicos; menções inválidas, ambíguas ou ausentes SHALL ser rejeitadas. Notificações SHALL seguir a API.

#### Scenario: Criar comentário raiz
- **WHEN** o agente invoca `create_item_comment` com `projectId`, `itemId` e corpo válido em card não arquivado
- **THEN** o comentário é persistido com o autor autenticado e retornado com id, corpo, autor e contagens

#### Scenario: Criar resposta
- **WHEN** o agente informa `parentId` de um comentário raiz ou de uma resposta existente
- **THEN** o comentário é criado como resposta do raiz correspondente, com `parentId` normalizado para o raiz

#### Scenario: Mencionar membros do projeto
- **WHEN** o corpo contém `@Nome` e `mentions` lista o membro correspondente
- **THEN** a menção é persistida com o id do usuário e gera notificação de menção conforme a API

#### Scenario: Menção inválida ou ausente do corpo
- **WHEN** `mentions` referencia usuário fora do projeto, nome ambíguo ou membro sem `@Nome` correspondente no corpo
- **THEN** a operação é rejeitada com erro acionável e nenhum comentário é persistido

#### Scenario: Corpo inválido
- **WHEN** o corpo está vazio, excede 2000 caracteres visíveis ou contém sintaxe de menção inválida
- **THEN** a operação é rejeitada antes de persistir qualquer dado

#### Scenario: Texto não vira HTML
- **WHEN** o corpo contém marcação HTML ou script como texto literal
- **THEN** o conteúdo é armazenado e devolvido como texto, sem execução ou interpretação de marcação

#### Scenario: Card arquivado ou inacessível
- **WHEN** o agente tenta comentar em card arquivado ou de projeto/tenant fora do seu acesso
- **THEN** a operação é rejeitada sem persistir comentário nem revelar o card

### Requirement: Edição e exclusão de comentários

`update_item_comment` SHALL editar apenas comentário do próprio autor, substituindo corpo e menções e notificando apenas menções recém-adicionadas. `delete_item_comment` SHALL excluir comentário do autor ou qualquer comentário quando o usuário for `ADMIN`, removendo respostas e curtidas em cascata. Usuário sem permissão SHALL receber erro sem alteração.

#### Scenario: Autor edita o comentário
- **WHEN** o autor invoca `update_item_comment` com novo corpo e menções válidas
- **THEN** o comentário é atualizado, preserva a autoria e somente menções novas geram notificação

#### Scenario: Outro membro tenta editar
- **WHEN** um membro que não é autor invoca `update_item_comment`
- **THEN** a operação é rejeitada sem alterar o comentário

#### Scenario: Autor exclui o próprio comentário
- **WHEN** o autor invoca `delete_item_comment`
- **THEN** o comentário é excluído e a resposta confirma `commentId`, `itemId` e `projectId`

#### Scenario: ADMIN exclui comentário de terceiro
- **WHEN** um `ADMIN` invoca `delete_item_comment` para comentário de outro membro
- **THEN** a exclusão é permitida

#### Scenario: Exclusão de raiz remove respostas
- **WHEN** o comentário excluído é raiz com respostas e curtidas
- **THEN** respostas e curtidas do thread são removidas em cascata

#### Scenario: Card arquivado é somente leitura
- **WHEN** o agente tenta editar ou excluir comentário de card arquivado
- **THEN** a operação é rejeitada sem alteração

### Requirement: Curtidas idempotentes em comentários

`like_item_comment` e `unlike_item_comment` SHALL curtir e descurtir qualquer comentário existente do card em nome do usuário autenticado, de forma idempotente, retornando `commentId`, `likesCount` e `likedByMe`. Escrita SHALL exigir `MEMBER`; `VIEWER` e card arquivado SHALL ser rejeitados; curtidas não SHALL gerar notificação.

#### Scenario: Curtir comentário
- **WHEN** um membro invoca `like_item_comment` para comentário do card
- **THEN** a curtida é registrada e a resposta reflete contagem e `likedByMe: true`

#### Scenario: Curtida repetida é idempotente
- **WHEN** o mesmo usuário invoca `like_item_comment` novamente para o mesmo comentário
- **THEN** a contagem permanece inalterada e sem erro

#### Scenario: Descurtir comentário
- **WHEN** o membro invoca `unlike_item_comment`
- **THEN** a curtida é removida e a resposta reflete a nova contagem e `likedByMe: false`

#### Scenario: Leitor não curte
- **WHEN** um `VIEWER` tenta curtir ou descurtir
- **THEN** a operação é rejeitada sem alterar curtidas

#### Scenario: Comentário arquivado ou fora do escopo
- **WHEN** o agente curte comentário de card arquivado ou de item fora do seu acesso
- **THEN** a operação é rejeitada sem alterar dados nem revelar o recurso

### Requirement: Permissões, identidade e isolamento equivalentes à API

As ferramentas SHALL recusar argumentos de identidade, tenant, grupo ou escopo, executar como o Owner da API Key ou usuário humano autenticado e revalidar membership e papel no servidor. Leitura SHALL exigir `VIEWER`, escrita `MEMBER`/`ADMIN` conforme a API; projeto, tenant ou card fora do escopo não SHALL vazar existência.

#### Scenario: Argumento de identidade forjado
- **WHEN** a chamada inclui `tenantId`, `userId`, `globalGroup`, `actorUserId` ou escopo de projeto
- **THEN** a ferramenta rejeita o argumento sem executar a operação

#### Scenario: Escopo da API Key ou OAuth respeitado
- **WHEN** a credencial tem `projectScope` ou escopo OAuth restrito e tenta operar outro projeto
- **THEN** a operação é negada sem revelar dados

#### Scenario: Acesso entre tenants ou projetos
- **WHEN** o chamador referencia card de outro tenant ou projeto sem membership
- **THEN** a operação é negada sem revelar a existência do card ou dos comentários

#### Scenario: Papel alterado durante a execução
- **WHEN** o usuário perde permissão de escrita antes de uma mutação aprovada ou reenviada
- **THEN** a revalidação server-side bloqueia a execução sem efeito

#### Scenario: VIEWER não executa mutações
- **WHEN** um `VIEWER` tenta criar, editar, excluir, curtir ou descurtir
- **THEN** a ferramenta é negada antes de qualquer escrita

### Requirement: Aprovação e prévia de mutações no Azy Agent

No Azy Agent, as tools de leitura de comentários SHALL executar sem aprovação. `create_item_comment`, `update_item_comment`, `delete_item_comment`, `like_item_comment` e `unlike_item_comment` SHALL exigir aprovação humana via harness, com prévia mostrando ação, projeto/card, comentário ou trecho do corpo e menções. `delete_item_comment` SHALL ser classificado como `DESTRUCTIVE`. Operação aprovada SHALL executar uma única vez e respeitar hash/expiração; rejeição não SHALL mutar.

#### Scenario: Prévia de novo comentário ou resposta
- **WHEN** o agente propõe `create_item_comment`
- **THEN** a prévia de aprovação mostra a ação, o projeto/card, o trecho do corpo e as menções antes de qualquer escrita

#### Scenario: Prévia de edição
- **WHEN** o agente propõe `update_item_comment`
- **THEN** a prévia identifica o comentário e o novo trecho antes da aprovação

#### Scenario: Exclusão é destrutiva
- **WHEN** o agente propõe `delete_item_comment`
- **THEN** o risco é `DESTRUCTIVE` e a prévia exige aprovação humana antes de excluir

#### Scenario: Curtida exige aprovação
- **WHEN** o agente propõe `like_item_comment` ou `unlike_item_comment`
- **THEN** a prévia mostra a ação e o comentário antes de executar

#### Scenario: Rejeição não altera dados
- **WHEN** o usuário rejeita a prévia de uma mutação de comentário
- **THEN** nenhuma escrita é executada e o run conclui como rejeitado

#### Scenario: Leitura não pede aprovação
- **WHEN** o agente chama `list_item_comments` ou `list_comment_replies`
- **THEN** a execução ocorre sem aprovação e sem alterar o board

### Requirement: Documentação e contratos sincronizados

O catálogo documentado (`apps/mcp/README.md`), a documentação de tools do agente e a skill oficial SHALL listar as ferramentas de comentários, seus campos e policies. `bun run generate:docs`, `bun run check:docs`, `bun run test:mcp-catalog` e `bun run test:agent-skill` SHALL passar sem divergência.

#### Scenario: Catálogo MCP documentado
- **WHEN** `bun run generate:docs` é executado e o README é verificado
- **THEN** as sete ferramentas de comentários aparecem com descrição e campos documentados

#### Scenario: Skill oficial atualizada
- **WHEN** `bun run test:agent-skill` é executado
- **THEN** a skill lista as tools de comentários e permanece idêntica ao espelho do OpenCode

#### Scenario: Ferramenta sem documentação reprova
- **WHEN** uma tool de comentário registrada não aparece no README do MCP
- **THEN** `bun run test:mcp-catalog` falha apontando a ferramenta ausente
