## MODIFIED Requirements

### Requirement: Dashboard por projeto na navegação
O sistema SHALL disponibilizar `/projects/:projectId/dashboard` e o item "Dashboard" para usuários com leitura do projeto, mantendo o Board como destino padrão ao abrir um projeto. Na sidebar, o item SHALL aparecer como filho visual de `Board`, com recuo em relação a ele.

#### Scenario: Abrir Dashboard
- **WHEN** usuário seleciona "Dashboard" no menu do projeto
- **THEN** sistema abre a página responsiva com os dados do projeto autorizado

#### Scenario: Acesso direto sem projeto autorizado
- **WHEN** usuário tenta abrir Dashboard de projeto fora do seu escopo
- **THEN** API nega a leitura sem revelar dados de outro tenant/projeto

#### Scenario: Dashboard é filho visual de Board
- **WHEN** a sidebar exibe o projeto atual
- **THEN** o item Dashboard aparece recuado sob Board, independentemente de o usuário estar no Board, no Dashboard ou em outra página do projeto
