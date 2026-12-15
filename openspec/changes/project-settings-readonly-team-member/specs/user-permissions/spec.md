## MODIFIED Requirements

### Requirement: Permissões dentro do projeto
O sistema SHALL permitir que Membros de Equipe executem as operações de conteúdo autorizadas pelo projeto e consultem as configurações do projeto em modo somente leitura, incluindo a URL do MCP do projeto, mas SHALL negar o módulo Administração e qualquer mutação de configuração do projeto. Gerentes SHALL poder criar projetos e administrar suas configurações, mas SHALL não acessar o módulo Administração. Admins e Root SHALL poder operar projetos permitidos pelo tenant, mas projetos restritos SHALL exigir membership ativa ou indicação como Gerente Geral, sem bypass por grupo global. Agentes MCP SHALL obedecer exatamente às mesmas regras do Owner.

#### Scenario: Membro acessa conteúdo do projeto
- **WHEN** um Membro de Equipe usa a API ou seu agente MCP para operar conteúdo em projeto onde é membro
- **THEN** o sistema permite a operação conforme as permissões de conteúdo existentes

#### Scenario: Membro tenta abrir configurações
- **WHEN** um Membro de Equipe membro do projeto acessa a página ou rota de leitura das configurações do projeto
- **THEN** o sistema exibe os dados em modo somente leitura, com a seção Integrações e a URL do MCP do projeto disponíveis para copiar, sem controles de edição

#### Scenario: Membro tenta alterar configurações
- **WHEN** um Membro de Equipe ou seu agente MCP invoca uma rota ou ferramenta de mutação de configuração do projeto
- **THEN** o sistema retorna 403 e não altera os dados do projeto

#### Scenario: Gerente cria projeto
- **WHEN** um Gerente ou seu agente MCP cria novo projeto
- **THEN** o sistema cria o projeto e associa o Gerente conforme as regras existentes

#### Scenario: Gerente tenta acessar Administração
- **WHEN** um Gerente ou seu agente MCP tenta acessar o módulo Administração
- **THEN** o sistema retorna 403

#### Scenario: Admin sem associação não acessa projeto restrito
- **WHEN** Admin ou Root tenta operar projeto restrito sem membership e sem ser Gerente Geral
- **THEN** o sistema retorna 404 e não expõe nem altera dados do projeto
