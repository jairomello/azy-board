# Spec Delta

## ADDED Requirements

### Requirement: Permissões das ferramentas de notificação no MCP

As ferramentas de notificação SHALL usar o Owner humano da API Key ou o usuário do grant OAuth como identidade, aplicar o tenant persistido e permitir apenas acesso às notificações e preferências desse usuário. A listagem SHALL respeitar o `projectScope` da chave e o acesso atual aos projetos. Nenhuma tool SHALL aceitar `userId`, `tenantId` ou grupo enviado pelo cliente. A escrita SHALL exigir prévia e token de confirmação; sem ele, a alteração é negada.

#### Scenario: Leitura pelo Owner
- **WHEN** a API Key de um Membro de Equipe chama a listagem de notificações
- **THEN** a operação usa o Owner e o tenant da chave e retorna apenas o que ele pode acessar

#### Scenario: Escopo de projeto da chave
- **WHEN** a chave tem `projectScope` restrito
- **THEN** notificações de projetos fora do escopo não são retornadas nem reveladas

#### Scenario: Argumento de outro usuário
- **WHEN** a chamada tenta informar outro usuário ou tenant
- **THEN** o servidor ignora o valor, usa a identidade persistida e não acessa dados de terceiros

#### Scenario: Escrita sem confirmação
- **WHEN** a tool de aplicação é chamada sem o token de prévia
- **THEN** a operação é negada e nenhuma preferência é alterada

#### Scenario: Token de confirmação inválido
- **WHEN** o token está expirado, já foi usado ou pertence a outro usuário/hash
- **THEN** a aplicação é recusada sem efeito e sem revelar detalhes internos

#### Scenario: Módulo desabilitado
- **WHEN** o tenant está com notificações desabilitadas
- **THEN** as ferramentas são tratadas como desconhecidas antes de qualquer leitura ou mutação
