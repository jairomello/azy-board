## MODIFIED Requirements

### Requirement: Seções preservadas na navegação por grupos
A navegação por grupos SHALL mudar só a apresentação da página: cada seção SHALL manter o mesmo conteúdo, as mesmas ações, endpoints, confirmações, invalidação por seção e atualização em tempo real, e o mesmo gating de administração, incluindo o aviso "Somente administradores podem alterar esta configuração." nas seções que já o exibiam. Membros de Equipe SHALL acessar as configurações do projeto em modo somente leitura, com as seções visíveis e sem controles de edição; a seção Integrações SHALL disponibilizar a URL do MCP do projeto para copiar.

#### Scenario: Usuário sem administração em cada grupo
- **WHEN** um usuário com acesso, mas sem papel de administração, percorre os cinco grupos
- **THEN** cada seção exibe os mesmos avisos e esconde ou desabilita os mesmos controles de edição de antes

#### Scenario: Membro de Equipe
- **WHEN** um Membro de Equipe abre as configurações do projeto
- **THEN** a página mostra as seções em modo somente leitura, sem controles de edição e sem mensagem de acesso negado

#### Scenario: Membro de Equipe em Integrações
- **WHEN** um Membro de Equipe abre o grupo Integrações
- **THEN** vê e copia a URL do MCP do projeto e não vê os controles administrativos do Teams

## ADDED Requirements

### Requirement: Modo somente leitura para Membros de Equipe nas Configurações

Usuários do grupo global `TEAM_MEMBER` SHALL poder abrir a página de Configurações do projeto em modo somente leitura, percorrer os cinco grupos e consultar suas seções. Os campos e ações de edição SHALL ficar ocultos ou desabilitados, e nenhuma mutação de configuração SHALL ser enviada pela interface. O servidor SHALL continuar negando mutações administrativas a esse grupo.

#### Scenario: Acesso pela sidebar
- **WHEN** um Membro de Equipe com projeto em contexto acessa uma tela protegida
- **THEN** a sidebar exibe Configurações e o submenu com Geral, Pessoas, Fluxo de trabalho, Planejamento e Integrações

#### Scenario: Seções somente leitura
- **WHEN** um Membro de Equipe percorre os cinco grupos de Configurações
- **THEN** os dados de cada seção são exibidos sem os botões, formulários e seletores de edição administrativa

#### Scenario: URL do MCP do projeto
- **WHEN** um Membro de Equipe abre Integrações
- **THEN** a URL do MCP do projeto é exibida com o controle de copiar, e a configuração administrativa do Teams não é consultada nem exibida para edição

#### Scenario: Membro de Equipe tenta alterar configuração
- **WHEN** um Membro de Equipe chama diretamente uma rota de mutação de configuração do projeto
- **THEN** o servidor responde 403 e não altera os dados do projeto
