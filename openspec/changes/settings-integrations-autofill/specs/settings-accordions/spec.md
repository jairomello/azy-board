## ADDED Requirements

### Requirement: Configurações isoladas do preenchimento automático de credenciais

A página de Configurações SHALL impedir que o preenchimento automático de credenciais do navegador altere o campo "Buscar configuração" quando o campo de token do Teams aparecer: o token SHALL ser declarado como segredo novo (`autocomplete="new-password"`) e a busca SHALL ficar isolada do autofill de login, mantendo o termo apenas digitado pelo usuário.

#### Scenario: Abrir Integrações com credenciais salvas no navegador
- **WHEN** o usuário com login salvo no navegador abre as Configurações e escolhe o grupo Integrações
- **THEN** o campo de token do Teams não recebe o e-mail/senha salvos, o campo de busca permanece vazio e o grupo Integrações continua exibido em vez de trocar para os resultados da busca

#### Scenario: Busca manual continua funcionando
- **WHEN** o usuário digita um termo no campo de busca
- **THEN** a busca filtra as seções normalmente
