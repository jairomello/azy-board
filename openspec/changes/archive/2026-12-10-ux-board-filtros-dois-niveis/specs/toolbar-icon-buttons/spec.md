# Spec Delta

## MODIFIED Requirements

### Requirement: Organização dos controles na command bar
O sistema SHALL manter na command bar os comandos principais, agrupar filtros num popover em dois níveis (campos e valores) acessível pela ação **Filtros** e os controles de visualização no menu **Exibir**.

#### Scenario: Abrir filtros e visualização
- **WHEN** o usuário aciona **Filtros**
- **THEN** o popover apresenta os campos (e, ao escolher um campo, os valores, tipos ou tags dele) e a ação Limpar, sem controles de visualização, que ficam no menu **Exibir**

#### Scenario: Alternar o modo de histórias
- **WHEN** `storyDisplay = lanes`
- **THEN** o menu Exibir mostra a opção **Raias** marcada e oferece **Cards**

#### Scenario: Retornar ao modo de lanes
- **WHEN** `storyDisplay = cards`
- **THEN** o menu Exibir mostra a opção **Cards** marcada e oferece **Raias**
