## ADDED Requirements

### Requirement: Controles da coluna de concluídas legíveis nos dois temas
Os seletores de **Ordem** e **Período** do cabeçalho da coluna de concluídas SHALL manter o texto legível também com o dropdown aberto, nos temas claro e escuro e em todos os presets de shell. O controle SHALL usar como fundo do popup nativo a cor de superfície do tema ativo, e não um fundo transparente.

#### Scenario: Dropdown aberto no tema escuro
- **WHEN** o usuário abre o seletor de **Ordem** ou **Período** com o tema escuro ativo
- **THEN** as opções aparecem com texto claro sobre fundo escuro, com contraste de pelo menos 4,5:1

#### Scenario: Dropdown aberto no tema claro
- **WHEN** o usuário abre o seletor com o tema claro ativo
- **THEN** as opções aparecem com texto escuro sobre fundo claro, com contraste de pelo menos 4,5:1

#### Scenario: Controle fechado não muda de aparência
- **WHEN** o seletor está fechado
- **THEN** ele continua se confundindo com o fundo do cabeçalho da coluna, sem caixa visível
