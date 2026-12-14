# Proposal

## Why

Hoje a descrição de um card é um texto editável, mas não existe um espaço para a equipe discutir o trabalho dentro do próprio card. Dúvidas, decisões e validações acabam fora do Azy Board (chat, e-mail ou reunião), sem histórico junto ao item e sem forma direta de chamar a atenção de alguém.

Adicionar comentários estilo rede social abaixo da descrição transforma o card em um ponto de conversa rastreável, com menções que notificam a pessoa citada e respostas encadeadas em uma única discussão. Para não competir com os campos do card, a discussão aparece de forma compacta — resumo de contagem, poucos comentários carregados, textos longos recolhidos e respostas fechadas — e se expande sob demanda.

## What Changes

- Nova seção **Comentários** na área **Detalhes** da `ItemModal`, logo abaixo da descrição, visível para todos os que têm acesso ao card.
- Resumo quantitativo imediatamente abaixo da descrição com total de comentários (incluindo respostas), respostas quando houver e curtidas do item.
- Visualização compacta por padrão: a lista ocupa espaço limitado com ação **Ver mais** para ampliar no próprio local; comentários longos mostram só o trecho inicial com **Ver mais**/**Ver menos**; no máximo 3 comentários raiz são carregados inicialmente; **Ver mais comentários** carrega as próximas páginas sob demanda; respostas começam fechadas com a contagem e são carregadas/abertas quando o usuário expande a thread.
- Membro ou ADMIN pode publicar comentário em texto simples (sem imagens, links formatados nem editor rico) e mencionar membros do projeto com `@Nome`.
- Menções usam um seletor de membros do projeto; a pessoa mencionada é notificada pelo evento de menção já existente no módulo de notificações.
- Comentários podem ser respondidos em uma única camada de respostas (thread de profundidade 2, com respostas agrupadas sob o comentário raiz), curtidos/descurtidos por qualquer membro com escrita e editados/excluídos pelo autor (ADMIN pode excluir qualquer comentário).
- Seguidores do card recebem notificação de novo comentário pelo evento já existente de acompanhamento, sem duplicar notificação quando também foram mencionados.
- Nova persistência, API REST e UI internacionalizada (PT-BR, EN, ES) no perfil SIMPLE (SQLite) e ADVANCED (PostgreSQL).
- Comentários ficam separados da Auditoria automática e do Diário de trabalho; não viram eventos de `item_logs`.
- Fora do escopo: reações além de curtir, emojis, anexos/imagens/links em comentários, menções fora de comentários, notificações de curtida, realtime via WebSocket, ferramentas MCP e moderação avançada.

## Capabilities

### New Capabilities

- `card-comments`: discussão em comentários na descrição do card — publicação em texto simples com menções a membros do projeto, respostas em thread carregadas sob demanda, curtidas, edição/exclusão com permissão, resumo quantitativo, visualização compacta com expansão progressiva, leitura paginada e notificações de menção e de card seguido.

### Modified Capabilities

- Nenhuma. Os eventos `mention.created` e `card.followed.comment` e as regras de acompanhamento já existem em `notification-delivery` e `card-watching`; esta change os utiliza e garante a deduplicação já exigida por esses specs, sem alterar requisitos deles.

## Impact

- **Banco de dados:** novas tabelas `item_comments` e `item_comment_likes` (SQLite e PostgreSQL), com `tenant_id`, `project_id`, `item_id`, autor, corpo, `parent_id`, timestamps e índices por tenant/item; migrações para os dois perfis e cascata na exclusão do item.
- **API (`apps/api`):** nova rota de comentários em `/projects/:projectId/items/:itemId/comments` (listar threads raiz com resumo quantitativo, listar respostas sob demanda, criar, editar, excluir, curtir e descurtir), validação, RBAC (`VIEWER` lê; `MEMBER`/`ADMIN` escrevem), anti-IDOR e carregamento de autor/avatar e contagem de curtidas.
- **Notificações (`apps/api`, `packages/domain`):** captura transacional de `mention.created` e `card.followed.comment` na criação do comentário, incluindo autor e resumo no texto da notificação de acompanhamento; exclusão de destinatários já mencionados da notificação de acompanhamento; menções novas em edição também notificam.
- **Web (`apps/web`):** componente de comentários na área Detalhes da `ItemModal` com resumo de contagens, área compacta expansível, truncamento de comentários longos, carga inicial de até 3 raízes e carregamento incremental, respostas inicialmente fechadas e carregadas sob demanda, compositor com autocomplete de menções, curtidas otimistas, edição/exclusão inline, estados vazio/carregando/erro e textos em PT-BR, EN e ES.
- **Contratos e testes:** tipos de resposta em `packages/api-contracts` (ou tipos locais seguindo o padrão vigente), testes de API/notificação, testes de componente/contrato e smoke do fluxo.
- **Sem novas dependências** e sem alteração em `item_logs`, auditoria automática, diário de trabalho ou contratos WebSocket.
