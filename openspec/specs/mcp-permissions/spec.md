## Purpose

Definir a herança e aplicação rigorosa das permissões globais e locais do Owner da API Key no MCP e do usuário humano no harness interno do Azy Agent.

## Requirements

### Requirement: Contexto efetivo do Owner
O MCP SHALL resolver o Owner humano da API Key no servidor, validando hash da chave, `owner_id`, `tenant_id`, grupo global persistido e estado de revogação/expiração antes de executar qualquer ferramenta. O agente SHALL herdar o grupo do Owner e nunca poderá informar outro grupo no payload. O harness interno do Azy Agent SHALL aplicar, em vez desse Owner de API Key, o contexto do usuário humano autenticado na sessão e suas permissões efetivas.

#### Scenario: Agente herda grupo de Membro de Equipe
- **WHEN** API Key válida pertence a um usuário `TEAM_MEMBER`
- **THEN** toda ferramenta MCP aplica as permissões de Membro de Equipe desse usuário

#### Scenario: Grupo enviado pelo agente é ignorado
- **WHEN** uma chamada MCP inclui grupo global ou papel local diferente do persistido
- **THEN** o servidor ignora o valor enviado e usa somente a identidade persistida do Owner

#### Scenario: Owner inexistente ou chave inválida
- **WHEN** a API Key não possui Owner válido no tenant indicado, está expirada ou revogada
- **THEN** o servidor rejeita a chamada antes de consultar ou alterar qualquer recurso

#### Scenario: Azy Agent usa identidade humana
- **WHEN** usuário autenticado solicita uma tool pelo chat
- **THEN** o harness usa userId, tenantId, grupo e membership da sessão atual, sem conceder privilégios Root derivados da configuração do provider

### Requirement: Escopo de projeto herdado
O MCP SHALL permitir a Membros de Equipe e Gerentes somente projetos com membership ativa do Owner, SHALL permitir a Admins e Root projetos do tenant ativo conforme a política global, e SHALL aplicar adicionalmente o `projectScope` da API Key como restrição.

#### Scenario: Agente de gerente acessa projeto associado
- **WHEN** API Key de um Gerente é usada em projeto com membership ativa e dentro do escopo da chave
- **THEN** a ferramenta pode operar conforme as permissões de Gerente

#### Scenario: Agente de membro acessa projeto sem membership
- **WHEN** API Key de Membro de Equipe tenta acessar projeto sem sua membership ativa
- **THEN** o MCP retorna erro seguro de não encontrado/não autorizado sem revelar o projeto

#### Scenario: Admin do tenant acessa projeto sem membership
- **WHEN** API Key de Admin acessa projeto do tenant ativo sem membership local
- **THEN** o MCP permite a operação conforme o grupo e o escopo da chave

#### Scenario: Chave restringe projeto permitido
- **WHEN** o Owner poderia acessar um projeto, mas ele não está no `projectScope` da API Key
- **THEN** o MCP rejeita a operação sem revelar dados do projeto

### Requirement: Nível mínimo por ferramenta
Cada ferramenta SHALL declarar e verificar seu nível mínimo de grupo global e, quando aplicável, o nível mínimo de papel local, via `MCP_TOOL_POLICIES` em `packages/tool-registry` (`@azy-board/tool-registry`). Ferramentas de conteúdo SHALL respeitar o papel local; criação de projetos SHALL exigir `MANAGER`; configurações e administração SHALL exigir o nível correspondente da política REST.

#### Scenario: Membro usa operação de conteúdo permitida
- **WHEN** Membro de Equipe usa ferramenta de leitura ou mutação de conteúdo em projeto membro
- **THEN** o MCP permite somente a operação equivalente autorizada pela API REST

#### Scenario: Membro tenta configurar projeto
- **WHEN** API Key de Membro de Equipe invoca ferramenta de configuração, membros, squads ou administração do projeto
- **THEN** o MCP retorna 403 antes da mutação

#### Scenario: Gerente cria projeto
- **WHEN** API Key de Gerente invoca ferramenta de criação de projeto
- **THEN** o MCP permite a criação dentro do tenant do Owner

#### Scenario: Gerente tenta administração global
- **WHEN** API Key de Gerente invoca ferramenta de usuários ou outra ferramenta do módulo Admin
- **THEN** o MCP retorna 403 sem executar a operação

#### Scenario: Policy consultada do package
- **WHEN** o MCP ou o harness do Azy Agent verifica permissões de uma ferramenta
- **THEN** a policy é lida de `MCP_TOOL_POLICIES` em `packages/tool-registry`, não de arquivo interno do app

### Requirement: Defesa contra escalada e bypass
O MCP SHALL rejeitar parâmetros que tentem alterar o Owner, tenant, grupo, membership efetiva ou escopo da chave, e SHALL executar autorização antes de qualquer leitura, resolução de nome, contagem, escrita ou chamada downstream.

#### Scenario: Tenant forjado
- **WHEN** agente envia `tenantId` diferente do contexto da API Key
- **THEN** o servidor ignora ou rejeita o valor e não acessa dados do tenant informado

#### Scenario: Papel local forjado
- **WHEN** agente envia `role=ADMIN` para uma ferramenta usando membership inferior
- **THEN** o servidor usa o papel persistido e rejeita a operação se ela não for permitida

#### Scenario: Ferramenta desconhecida ou sem política
- **WHEN** o agente invoca ferramenta inexistente ou sem política de autorização registrada
- **THEN** o MCP rejeita a chamada sem executar fallback privilegiado

### Requirement: Revalidação em toda chamada
O MCP SHALL revalidar o estado da API Key, o Owner, seu grupo global, o tenant, o escopo da chave e a autorização do recurso em toda chamada de ferramenta, para que revogações e alterações de grupo tenham efeito imediato.

#### Scenario: Chave revogada durante sessão
- **WHEN** a API Key é revogada após o agente iniciar uma sessão MCP e antes da próxima chamada
- **THEN** a próxima chamada retorna 401 e não executa a ferramenta

#### Scenario: Grupo do Owner reduzido
- **WHEN** o grupo do Owner é alterado de Admin para Membro de Equipe
- **THEN** a próxima chamada perde o acesso administrativo sem reiniciar o MCP

### Requirement: Erros MCP sem vazamento
O MCP SHALL retornar erros estruturados com código estável e mensagem segura para negações, sem incluir dados, nomes, IDs ou contagens de recursos fora do escopo. Falhas de autorização SHALL ser não-retryable.

#### Scenario: Recurso fora do escopo
- **WHEN** Owner ou API Key não têm autorização para um projeto ou recurso
- **THEN** a resposta não revela se o recurso existe e indica que a operação não é autorizada

#### Scenario: Falha transitória distinta
- **WHEN** a operação falha por indisponibilidade transitória do serviço downstream
- **THEN** o MCP retorna erro próprio com indicação de retry sem transformar a falha em autorização concedida

### Requirement: Descoberta filtrada por policy
O Azy Agent SHALL pesquisar e carregar somente tools autorizadas pela identidade e alvo efetivos. A tela atual MUST NOT conceder nem revogar permissão.

#### Scenario: Tool fora do conjunto inicial mas permitida
- **WHEN** intenção explícita exige tool autorizada de outro domínio
- **THEN** a tool pode ser descoberta e carregada

#### Scenario: Tool encontrada sem permissão
- **WHEN** busca encontra capability cuja policy não é atendida
- **THEN** ela não é carregada e a resposta explica a restrição sem criar preview

#### Scenario: Viewer no board
- **WHEN** VIEWER pede mutação explícita
- **THEN** a busca não carrega a tool de escrita e não tenta contornar via outra operação

### Requirement: Revalidação server-side preservada
Toda execução SHALL revalidar tenant, grupo, membership, manager, papel local e escopo da API key na rota REST, mesmo que a capability tenha sido filtrada previamente.

#### Scenario: Papel muda durante a run
- **WHEN** usuário perde permissão depois da descoberta ou preview
- **THEN** a autorização atual bloqueia a execução

#### Scenario: Alvo de outro tenant
- **WHEN** mensagem ou argumento referencia recurso de outro tenant
- **THEN** o recurso não é revelado, carregado como alvo ou alterado

#### Scenario: Metadata permissiva por erro
- **WHEN** metadata do registry permitir indevidamente uma tool
- **THEN** a rota REST rejeita a operação e o teste de paridade sinaliza a divergência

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
