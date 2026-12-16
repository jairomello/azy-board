# Proposal

## Why

Em produção, a tabela de **Admin → Usuários** ficou mais larga após ganhar as colunas de status, último login e ações administrativas. Em telas desktop comuns o conteúdo é cortado à direita — o botão de redefinir senha e parte das colunas ficam fora da área visível — e o seletor de grupo no formulário também aparece truncado.

## What Changes

- Unificar nome e e-mail em uma única célula de usuário na listagem, mantendo o avatar como primeira coluna acionável e preservando os textos de ambos.
- Compactar espaçamentos, tipografia e controles da tabela (badge de status + switch, select de grupo, badge de convite e botão de ação), com rolagem horizontal segura em viewports estreitas.
- Aumentar a largura máxima da página de administração e ajustar a grade do formulário de cadastro para o seletor de grupo não truncar.
- Ajustar os testes de componente para a nova estrutura acessível da célula de usuário e validar que todos os controles continuam disponíveis.

## Capabilities

### New Capabilities

- Nenhuma capability nova.

### Modified Capabilities

- `user-permissions`: novo requisito de listagem administrativa compacta de usuários, preservando as colunas, ações e acessibilidade existentes.

## Impact

- `apps/web/src/pages/AdminUsersPage.tsx`
- Testes de componente da administração de usuários em `apps/web/src/pages/`
- Sem mudança de API, banco, i18n ou novas dependências.
