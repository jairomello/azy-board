# Spec Delta

## MODIFIED Requirements

### Requirement: Seção "Planejamento" na tela de Settings do projeto
O sistema SHALL exibir uma seção "Planejamento" na página de configurações do projeto (`SettingsPage`), posicionada como a primeira seção do grupo "Planejamento e entrega" da navegação por grupos, sempre aberta. A seção SHALL conter os campos: Data de Início, Data de Fim Previsto, Total de Pontos Previsto, Total de Horas Previsto e Escopo. Nenhum dos campos é obrigatório.

#### Scenario: Admin acessa a seção Planejamento
- **WHEN** administrador navega para Settings do projeto
- **THEN** seção "Planejamento" é exibida com os 5 campos vazios (nenhum preenchido por padrão)

#### Scenario: Admin preenche datas previstas
- **WHEN** administrador informa `startDate` e/ou `plannedEndDate` e salva
- **THEN** sistema persiste as datas em formato ISO 8601 (YYYY-MM-DD) e exibe os valores preenchidos

#### Scenario: Admin preenche estimativas numéricas
- **WHEN** administrador informa `plannedPoints` (inteiro ≥ 0) e/ou `plannedHours` (real ≥ 0, step 0.5)
- **THEN** sistema persiste os valores e os exibe formatados na seção

#### Scenario: Admin preenche escopo com texto rico
- **WHEN** administrador digita texto formatado no campo Escopo usando a toolbar do editor rico
- **THEN** sistema persiste o conteúdo como HTML e o reexibe com formatação preservada

#### Scenario: Admin expande o campo Escopo
- **WHEN** administrador clica no botão de maximizar do campo Escopo
- **THEN** sistema abre visualização ampliada do editor rico em modal fullscreen, permitindo edição confortável de textos longos

#### Scenario: Campos vazios são persistidos como null
- **WHEN** administrador salva a seção sem preencher nenhum campo
- **THEN** sistema persiste todos os campos como `null` e a seção permanece vazia

#### Scenario: VIEWER vê planejamento em modo leitura
- **WHEN** usuário com papel VIEWER acessa Settings do projeto
- **THEN** seção "Planejamento" exibe os valores preenchidos em modo somente leitura, sem controles de edição

#### Scenario: MEMBER vê planejamento em modo leitura
- **WHEN** usuário com papel MEMBER acessa Settings do projeto
- **THEN** seção "Planejamento" exibe os valores preenchidos em modo somente leitura, sem controles de edição
