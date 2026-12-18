## ADDED Requirements

### Requirement: Paginação da lista administrativa de usuários com busca

Em Admin → Usuários, a lista SHALL ser paginada no servidor, e a busca por nome ou e-mail SHALL voltar para a primeira página somente quando o termo buscado mudar. Abrir a tela ou aguardar o debounce da busca sem alterar o termo MUST NOT trocar a página escolhida.

#### Scenario: Avançar logo depois de abrir a tela

- **WHEN** o administrador abre Admin → Usuários com mais de uma página e clica em Próximo antes de o debounce da busca vencer
- **THEN** a lista mostra a página 2 e continua nela depois que o debounce vence

#### Scenario: Termo novo volta para a primeira página

- **GIVEN** a lista está na página 2
- **WHEN** o administrador digita um termo de busca diferente do atual
- **THEN** depois do debounce a lista volta para a página 1 e a consulta envia o termo em `q`
