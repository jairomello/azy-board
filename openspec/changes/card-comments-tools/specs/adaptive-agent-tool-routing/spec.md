# Spec Delta

## ADDED Requirements

### Requirement: Roteamento e dependências de ferramentas de comentários

O roteamento adaptativo SHALL classificar as tools de comentário no domínio `collaboration`, escopo `item`, com `discovery` para leitura e `mutation` para escrita. Intenções de leitura SHALL disponibilizar as listagens; mutações SHALL disponibilizar a tool correspondente com dependências para resolver comentário e membros. O contexto atual preenche alvo ausente sem conceder permissão nem bloquear alvo explícito.

#### Scenario: Pedido de leitura de comentários carrega descoberta
- **WHEN** o usuário pergunta quais são os comentários de um card
- **THEN** o roteador inclui `list_item_comments` e `list_comment_replies` entre as tools de leitura disponíveis

#### Scenario: Pedido para comentar ou responder carrega a tool de criação
- **WHEN** o usuário pede ao agente para comentar em um card ou responder uma discussão
- **THEN** a tool `create_item_comment` é disponibilizada com dependência de `list_item_comments` quando o alvo do comentário precisar ser descoberto

#### Scenario: Pedido de menção carrega membros do projeto
- **WHEN** o pedido de comentário menciona pessoas do projeto
- **THEN** `list_members` é disponibilizada como dependência para resolver os membros antes de montar as menções

#### Scenario: Pedido de editar, excluir ou curtir resolve o comentário
- **WHEN** o usuário pede para editar, excluir, curtir ou descurtir um comentário sem informar o id
- **THEN** `list_item_comments` ou `list_comment_replies` é carregada para resolver o `commentId` antes da mutação

#### Scenario: Contexto do card preenche alvo ausente
- **WHEN** o usuário está no detalhe de um card e pede para comentar sem informar projeto ou item
- **THEN** o alvo atual validado é injetado nos argumentos e mostrado no preview de aprovação

#### Scenario: VIEWER não carrega tools de escrita de comentário
- **WHEN** um usuário `VIEWER` pede para comentar, editar, excluir ou curtir
- **THEN** as tools de mutação não são carregadas e a resposta explica a restrição sem criar preview
