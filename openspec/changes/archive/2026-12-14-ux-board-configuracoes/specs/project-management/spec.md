# Spec Delta

## MODIFIED Requirements

### Requirement: Seção "Módulos" na tela de Settings do projeto
O sistema SHALL exibir uma seção dedicada "Módulos" na tela de configurações do projeto (`SettingsPage`), no grupo "Planejamento e entrega" da navegação por grupos, logo após a seção "Planejamento" e antes de "Sprints", apenas quando o projeto está em modo `HIERARCHICAL`.

#### Scenario: Acesso à seção Módulos
- **WHEN** admin navega para Settings do projeto
- **THEN** seção "Módulos" é exibida com a lista de módulos existentes e formulário de criação

#### Scenario: VIEWER vê módulos mas não pode editar
- **WHEN** usuário com papel VIEWER acessa Settings
- **THEN** seção "Módulos" exibe a lista somente para leitura, sem botões de criar/editar/excluir
