## Purpose

Define orientações confiáveis para conectar clientes ao MCP remoto ou local do Azy Board e verificar que o acesso ao projeto funciona.

## ADDED Requirements

### Requirement: Guia de configuração do MCP remoto

A documentação de configuração do MCP SHALL recomendar Streamable HTTP em `/mcp`
para instalações hospedadas, orientar OAuth como autenticação padrão e manter
API Key Bearer como alternativa depreciada. SHALL distinguir esses modos do
transporte local `stdio` e seus requisitos.

#### Scenario: Usuário configura uma instalação hospedada

- **WHEN** o usuário consulta o guia para conectar um cliente a uma instalação hospedada
- **THEN** o guia orienta a usar a URL da instalação terminada em `/mcp` com OAuth por padrão e informa que não é necessário copiar segredo
- **AND** apresenta API Key Bearer como alternativa depreciada e informa que Bun, repositório local e variáveis de ambiente do processo não são necessários

#### Scenario: Usuário escolhe o transporte local

- **WHEN** o usuário consulta o guia para desenvolvimento local com `stdio`
- **THEN** o guia identifica esse modo como alternativa local e informa os requisitos próprios, incluindo Bun, processo local e variáveis de ambiente aplicáveis

#### Scenario: Usuário define o projeto no modo remoto

- **WHEN** o usuário precisa selecionar o projeto de contexto no MCP remoto
- **THEN** o guia orienta a informar `projectId` nos argumentos ou usar o cabeçalho opcional `X-Azyboard-Project-Id`
- **AND** deixa claro que `AZYBOARD_PROJECT_ID` é aplicável somente ao modo `stdio`

#### Scenario: Usuário verifica a conexão

- **WHEN** o usuário conclui a configuração de um cliente MCP
- **THEN** o guia descreve uma chamada de ferramenta para confirmar conexão, autenticação e acesso ao projeto, com orientações para erros comuns
