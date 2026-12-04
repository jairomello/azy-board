# mcp-setup-documentation Specification

## Purpose
Define orientações confiáveis para conectar clientes ao MCP remoto ou local do Azy Board e verificar que o acesso ao projeto funciona.

## Requirements

### Requirement: Guia de configuração do MCP remoto

A documentação de configuração do MCP SHALL recomendar Streamable HTTP em `/mcp` para instalações hospedadas, orientar OAuth como autenticação padrão e manter API Key Bearer como alternativa depreciada. SHALL distinguir esses modos do transporte local `stdio`, também depreciado, e seus requisitos.

#### Scenario: Usuário configura uma instalação hospedada

- **WHEN** o usuário consulta o guia para conectar um cliente a uma instalação hospedada
- **THEN** o guia orienta a usar a URL da instalação terminada em `/mcp` com OAuth por padrão e informa que não é necessário copiar segredo
- **AND** apresenta API Key Bearer como alternativa depreciada e informa que Bun, repositório local e variáveis de ambiente do processo não são necessários

#### Scenario: Usuário escolhe o transporte local

- **WHEN** o usuário consulta o guia para desenvolvimento local com `stdio`
- **THEN** o guia identifica esse modo como alternativa local depreciada, informa os requisitos próprios — incluindo Bun, processo local e variáveis de ambiente — e recomenda OAuth remoto

#### Scenario: Usuário define o projeto no modo remoto

- **WHEN** o usuário precisa selecionar o projeto de contexto no MCP remoto
- **THEN** o guia orienta usar a URL `/mcp/projects/{projectId}` ou informar `projectId` nas ferramentas e explica que API Key também aceita o cabeçalho opcional `X-Azyboard-Project-Id`
- **AND** deixa claro que `AZYBOARD_PROJECT_ID` é aplicável somente ao modo `stdio`

#### Scenario: Usuário verifica a conexão

- **WHEN** o usuário conclui a configuração de um cliente MCP
- **THEN** o guia descreve uma chamada de ferramenta para confirmar conexão, autenticação e acesso ao projeto, com orientações para erros comuns

#### Scenario: Usuário conclui autorização OAuth

- **WHEN** o cliente solicita autorização para conectar ao MCP remoto
- **THEN** o guia orienta concluir o consentimento no navegador com uma sessão do Azy Board e esclarece que o cliente guarda os tokens sem copiar segredo para a configuração

#### Scenario: Usuário revoga conexão OAuth

- **WHEN** o usuário deseja desconectar um cliente autorizado por OAuth
- **THEN** o guia orienta revogar a conexão em Minha conta, na seção Conexões MCP
