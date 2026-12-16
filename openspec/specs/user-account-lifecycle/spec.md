# user-account-lifecycle Specification

## Purpose
Definir o ciclo de vida da conta humana no tenant: estado ativo ou inativo, efeitos imediatos da desativação sobre acesso e credenciais, alternância administrativa e registro do último login.

## Requirements

### Requirement: Estado ativo ou inativo do usuário
O sistema SHALL persistir em cada usuário do tenant um estado ativo/inativo, com padrão ativo para usuários existentes e novos. Desativar SHALL preservar o registro, memberships, atribuições, comentários e histórico; reativar SHALL devolver o acesso sem recriar a conta nem perder vínculos.

#### Scenario: Usuário novo nasce ativo
- **WHEN** um usuário é criado no tenant
- **THEN** seu estado é ativo e ele pode acessar a aplicação normalmente

#### Scenario: Desativação preserva os dados
- **WHEN** um administrador desativa um usuário que possui memberships, tarefas atribuídas e histórico
- **THEN** a conta permanece com o mesmo identificador e todos os vínculos e registros são preservados, mudando apenas o estado para inativo

#### Scenario: Reativação devolve o acesso
- **WHEN** um usuário inativo é reativado
- **THEN** ele volta a autenticar e encontra seus projetos, memberships e atribuições como antes

### Requirement: Alternância administrativa de status
Admin e Root SHALL poder ativar ou desativar usuários do tenant ativo pela listagem de Admin → Usuários, com controle acessível por linha e feedback de sucesso ou erro. A operação SHALL ser autorizada no servidor, restrita ao tenant ativo, registrada em log de auditoria sem dados sensíveis e recusada para a própria conta e para contas acima do grupo do executor.

#### Scenario: Admin desativa usuário do tenant
- **WHEN** um Admin aciona o controle de status de um usuário não-Root do tenant ativo
- **THEN** o sistema grava o estado inativo, atualiza a linha para indicar "Desativado" e confirma a operação

#### Scenario: Admin reativa usuário do tenant
- **WHEN** um Admin aciona o controle de um usuário inativo do tenant ativo
- **THEN** o sistema grava o estado ativo, atualiza a linha para indicar "Ativo" e confirma a operação

#### Scenario: Autoalteração bloqueada
- **WHEN** um Admin ou Root tenta desativar a própria conta
- **THEN** o servidor responde 403 e mantém o estado original

#### Scenario: Admin não altera Root
- **WHEN** um Admin tenta ativar ou desativar um usuário do grupo Root
- **THEN** o servidor responde 403 e não altera a conta

#### Scenario: Alvo de outro tenant ou inexistente
- **WHEN** um Admin envia o identificador de um usuário de outro tenant ou inexistente
- **THEN** o servidor responde 404 sem alterar dados nem revelar a existência do usuário

#### Scenario: Não-admin não altera status
- **WHEN** um usuário TEAM_MEMBER ou MANAGER chama a rota de status diretamente
- **THEN** o servidor responde 403 e não altera a conta

#### Scenario: Falha na gravação mantém o estado anterior
- **WHEN** a chamada de ativação ou desativação falha
- **THEN** a interface preserva o estado anterior, exibe o erro e permite nova tentativa sem recarregar a lista

#### Scenario: Auditoria da alternância
- **WHEN** um administrador altera o status de um usuário
- **THEN** o sistema registra em log o executor, o usuário alvo e o novo estado, sem dados sensíveis

### Requirement: Bloqueio de acesso de usuário inativo
Usuário inativo SHALL NOT autenticar por login local ou integrado. Suas sessões humanas SHALL ser encerradas sem voltar a valer após a reativação, e suas API Keys e conexões MCP OAuth SHALL deixar de autenticar enquanto a conta estiver inativa, com revalidação no servidor em cada requisição.

#### Scenario: Login local de usuário inativo
- **WHEN** um usuário inativo informa e-mail e senha corretos no login local
- **THEN** o sistema recusa a autenticação sem emitir sessão e informa que a conta está desativada

#### Scenario: Login integrado de usuário inativo
- **WHEN** o provedor integrado confirma o e-mail de um usuário inativo
- **THEN** o sistema recusa a autenticação sem emitir sessão

#### Scenario: Sessão humana existente é encerrada
- **WHEN** um usuário desativado faz uma requisição com o cookie de sessão anteriormente válido
- **THEN** o servidor responde 401 e o frontend redireciona para o login

#### Scenario: Sessão antiga não revive ao reativar
- **WHEN** a conta é reativada depois da desativação
- **THEN** o cookie de sessão emitido antes da desativação continua inválido e exige novo login

#### Scenario: API Key de usuário inativo
- **WHEN** uma API Key de um usuário inativo é usada contra a API REST ou o endpoint MCP
- **THEN** o servidor rejeita a requisição com 401 sem executar a operação

#### Scenario: Conexão MCP OAuth de usuário inativo
- **WHEN** um access token ou refresh token de conexão MCP OAuth pertencente a um usuário inativo é usado
- **THEN** o servidor rejeita a autenticação ou renovação sem emitir novos tokens

#### Scenario: Reativação restaura o acesso por login
- **WHEN** um usuário inativo é reativado e faz novo login
- **THEN** o sistema emite nova sessão e permite o uso normal da aplicação

### Requirement: Registro e exibição do último login
O sistema SHALL registrar em cada usuário o instante do último login humano bem-sucedido, atualizado apenas ao criar uma nova sessão humana (login local, login integrado ou aceite de convite local). A administração SHALL exibir essa data formatada no locale do usuário, com indicação explícita quando nunca houver login.

#### Scenario: Login local atualiza o último login
- **WHEN** um usuário ativo conclui o login local
- **THEN** o instante do login é gravado no usuário e aparece na listagem administrativa

#### Scenario: Login integrado atualiza o último login
- **WHEN** um usuário ativo conclui o login por Microsoft ou Google
- **THEN** o instante do login também é gravado no usuário

#### Scenario: Aceite de convite local conta como login
- **WHEN** um convidado ativo conclui o aceite local do convite e recebe sessão
- **THEN** o instante do aceite é gravado como último login

#### Scenario: Usuário que nunca acessou
- **WHEN** um usuário ainda não possui nenhum login humano registrado
- **THEN** a coluna "Último login" mostra a indicação de nunca acessou, sem exibir data inválida

#### Scenario: Último login exibido no locale
- **WHEN** a listagem administrativa é exibida em PT-BR, EN ou ES
- **THEN** a data e a hora do último login são formatadas no locale ativo e preservadas durante busca, filtro e paginação

#### Scenario: Requisições e renovação de sessão não alteram o último login
- **WHEN** um usuário autenticado navega na aplicação ou sua sessão é renovada automaticamente
- **THEN** o valor do último login permanece o da criação da sessão, sem ser atualizado por requisição comum

#### Scenario: Operação administrativa não atualiza o último login
- **WHEN** um administrador cria, altera grupo, reativa ou redefine a senha de outro usuário
- **THEN** o último login desse usuário permanece inalterado
