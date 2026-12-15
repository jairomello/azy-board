## REMOVED Requirements

### Requirement: Seção de Membros & Squads nas Settings

**Reason**: Membros de Equipe passam a acessar as Configurações do projeto em modo somente leitura; a seção continua visível para eles, sem controles de gestão.

**Migration**: Usar o requisito `Seção de Membros & Squads nas configurações do projeto`, que mantém os mesmos cenários de gestão e adiciona o acesso em leitura para Membros de Equipe.

## ADDED Requirements

### Requirement: Seção de Membros & Squads nas configurações do projeto
O sistema SHALL exibir a seção "Membros & Squads" na página de configurações do projeto para usuários com acesso ao projeto, em modo somente leitura quando o grupo global ou o perfil local não permitir configurar o projeto. Membros de Equipe SHALL visualizar a rota e a seção em modo somente leitura, sem controles de edição de membros, squads ou papéis; Gerentes, Admins e Root SHALL poder acessar e configurar conforme o escopo de projeto.

#### Scenario: Membro vê configurações em modo somente leitura
- **WHEN** Membro de Equipe membro do projeto acessa as configurações do projeto
- **THEN** a navegação exibe Configurações e a seção "Membros & Squads" mostra os dados sem controles de adição, edição ou remoção

#### Scenario: Gerente configura projeto associado
- **WHEN** Gerente membro do projeto acessa "Membros & Squads"
- **THEN** sistema exibe a seção e permite as operações de configuração autorizadas

#### Scenario: Admin configura projeto sem membership
- **WHEN** Admin acessa "Membros & Squads" de projeto do tenant
- **THEN** sistema exibe a seção e permite seu gerenciamento

#### Scenario: Listar membros do projeto com squad e papel
- **WHEN** usuário autorizado acessa a seção "Membros & Squads"
- **THEN** sistema exibe a lista de membros como recorte dos usuários do tenant, com nome, e-mail, papel (ADMIN/MEMBER/VIEWER badge) e squad associado (ou "— Sem squad —" se não houver)

#### Scenario: Botão "+ Adicionar membro" abre dialog de convite
- **WHEN** administrador do projeto clica em "+ Adicionar membro"
- **THEN** sistema abre um dialog com uma grade compacta dos usuários do tenant, com checkbox de seleção múltipla, colunas de nome, e-mail, squad e papel, filtro por nome ou e-mail no topo e carregamento sob demanda; ao confirmar, adiciona todos os usuários marcados com o papel e o squad definidos em cada linha

#### Scenario: Editar membro — alterar squad e papel
- **WHEN** administrador do projeto edita um membro existente
- **THEN** sistema abre dialog pré-preenchido e atualiza papel e squad ao salvar

#### Scenario: Remover membro do projeto
- **WHEN** administrador do projeto confirma a remoção de um membro
- **THEN** sistema remove o membro do projeto e de qualquer squad associado

#### Scenario: Criar squad na subseção "Squads"
- **WHEN** administrador do projeto digita nome do squad e clica em "+ Criar squad"
- **THEN** sistema chama `POST /projects/:id/squads` e exibe o novo squad

#### Scenario: Renomear squad existente
- **WHEN** administrador do projeto altera o nome de um squad
- **THEN** sistema chama `PATCH /projects/:id/squads/:squadId` e atualiza a lista

#### Scenario: Excluir squad sem membros
- **WHEN** administrador do projeto exclui squad sem membros
- **THEN** sistema remove o squad e retorna 204

#### Scenario: Excluir squad com membros — desassociação automática
- **WHEN** administrador do projeto confirma a exclusão de squad com membros
- **THEN** sistema remove o squad e limpa o `squad_id` dos membros associados após exibir o aviso

#### Scenario: Membros disponíveis como responsável nos cards
- **WHEN** usuário autorizado abre a `CardModal` e seleciona o campo "Responsável"
- **THEN** um select exibe os membros do projeto carregados via `GET /projects/:id/members`
