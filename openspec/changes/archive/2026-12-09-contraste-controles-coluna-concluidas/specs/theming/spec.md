## ADDED Requirements

### Requirement: Controles nativos seguem o esquema do tema
A aplicação SHALL declarar `color-scheme: light` no tema claro e `color-scheme: dark` no tema escuro, para que os controles nativos do navegador — popup de `<select>`, calendário de `<input type="date">`, checkboxes e barras de rolagem — sejam pintados no esquema correspondente em qualquer preset de shell. A troca de tema SHALL refletir nos controles sem recarregar a página.

#### Scenario: Controle nativo no tema escuro
- **WHEN** o tema escuro está ativo, em qualquer preset
- **THEN** o popup de um `<select>` e o calendário de uma data são renderizados com fundo escuro e texto claro

#### Scenario: Controle nativo no tema claro
- **WHEN** o tema claro está ativo
- **THEN** os mesmos controles nativos são renderizados com fundo claro e texto escuro

#### Scenario: Troca de tema com controle aberto
- **WHEN** o usuário alterna entre claro e escuro
- **THEN** o esquema dos controles nativos acompanha a troca imediatamente, sem recarregar
