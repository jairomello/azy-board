## ADDED Requirements

### Requirement: Listagem administrativa de usuários compacta
Em `/admin/users`, a listagem SHALL priorizar a visualização completa em telas desktop comuns: nome e e-mail SHALL ocupar uma única célula de usuário, os espaçamentos SHALL ser compactos, o contêiner SHALL dispor de largura ampliada e a tabela SHALL rolar horizontalmente em viewports estreitas sem cortar conteúdo. Status, último login, convite, ações e acessibilidade SHALL permanecer.

#### Scenario: Desktop comum sem corte à direita
- **WHEN** um Admin ou Root abre `/admin/users` em uma tela desktop de largura comum com convites habilitados
- **THEN** todas as colunas e o botão de ação ficam visíveis dentro do cartão, sem corte à direita

#### Scenario: Nome e e-mail na mesma célula
- **WHEN** a listagem é exibida
- **THEN** cada linha mostra nome e e-mail na mesma célula de usuário, mantendo o avatar como primeira coluna acionável

#### Scenario: Viewport estreita
- **WHEN** a listagem é aberta em uma largura menor que a tabela
- **THEN** a tabela possui rolagem horizontal interna, sem esconder permanentemente colunas ou ações

#### Scenario: Controles preservados
- **WHEN** o administrador usa a listagem compacta
- **THEN** busca, filtro de grupo, paginação, troca de grupo, switch de status, convite, gestão de foto e redefinição de senha continuam operáveis e acessíveis por teclado

#### Scenario: Textos traduzidos
- **WHEN** a listagem é exibida em PT-BR, EN ou ES
- **THEN** todos os rótulos e mensagens continuam vindo dos recursos de tradução existentes
