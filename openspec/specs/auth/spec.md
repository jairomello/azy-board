## Purpose

Definir o login de humanos, a proteção de rotas, o RBAC server-side e a autenticação por API Key de agentes.

## Requirements

### Requirement: Autenticação de humanos via login fixo (MVP)
Quando o provedor de autenticação configurado na instalação for local, o sistema SHALL autenticar usuários humanos via e-mail e senha. A identidade do usuário SHALL ser global e determinada pelo e-mail canônico (lower + trim); o `tenant_id` SHALL ser derivado da identidade resolvida, e não SHALL ser usado para desambiguar o login. No seed de desenvolvimento, a senha SHALL ser fornecida por `SEED_ADMIN_PASSWORD` e nunca SHALL ser publicada na documentação ou no código. A senha SHALL ser armazenada como hash bcrypt, nunca em texto plano.

#### Scenario: Login bem-sucedido
- **WHEN** usuário envia e-mail e senha corretos
- **THEN** sistema emite JWT assinado (HS256) com expiração configurável — no mínimo 24 horas na sessão padrão e duração estendida quando "lembrar-me" estiver ativo — armazenado em cookie HttpOnly; Secure (em produção); SameSite=Strict

#### Scenario: Login determinístico por identidade global
- **WHEN** usuário envia e-mail canônico que identifica exatamente um usuário no sistema
- **THEN** o sistema resolve essa identidade de forma determinística e deriva o `tenant_id` do JWT do usuário encontrado

#### Scenario: E-mail repetido entre tenants não é mais possível
- **WHEN** o sistema contém dados legados com o mesmo e-mail em tenants diferentes
- **THEN** o saneamento da migration mantém a identidade canônica mais antiga e renomeia as demais, de modo que o login por e-mail nunca seleciona uma conta imprevisível

#### Scenario: Credenciais inválidas
- **WHEN** usuário envia e-mail ou senha incorretos
- **THEN** sistema retorna 401 com mensagem genérica (não revela qual campo está errado)

#### Scenario: Acesso sem autenticação
- **WHEN** requisição chega sem token JWT válido
- **THEN** API retorna 401; frontend redireciona para página de login

#### Scenario: Token expirado ou além do limite absoluto
- **WHEN** usuário faz requisição com JWT expirado ou com sessão além do limite absoluto de persistência
- **THEN** sistema retorna 401 e frontend redireciona para login

#### Scenario: Login local desativado com provedor integrado
- **WHEN** o provedor configurado não é local e uma requisição tenta autenticar com e-mail e senha
- **THEN** o sistema recusa a autenticação por senha e direciona a autenticação ao provedor integrado

---

### Requirement: Proteção de todas as rotas
O sistema SHALL exigir autenticação válida em todas as rotas, exceto `POST /auth/login`. Nenhuma página ou endpoint SHALL ser acessível sem token válido.

#### Scenario: Rota protegida sem token
- **WHEN** browser tenta acessar qualquer rota da aplicação sem cookie de sessão
- **THEN** frontend redireciona para `/login` antes de renderizar qualquer conteúdo

#### Scenario: Token expirado
- **WHEN** usuário faz requisição com JWT expirado
- **THEN** sistema retorna 401 e frontend redireciona para login

---

### Requirement: RBAC server-side
O sistema SHALL verificar, em cada operação, o grupo global do usuário (`TEAM_MEMBER`, `MANAGER`, `ADMIN`, `ROOT`) e, quando aplicável, o perfil do usuário no projeto (`ADMIN`, `MEMBER`, `VIEWER`), sem confiar em dados enviados pelo cliente. O grupo global SHALL definir o escopo de projetos e o perfil local SHALL complementar as permissões dentro de um projeto acessível.

#### Scenario: Usuário sem escopo tenta acessar projeto
- **WHEN** usuário autenticado tenta acessar projeto sem membership ativa e sem grupo global que permita o escopo
- **THEN** sistema retorna 404 ou 403 sem executar a operação

#### Scenario: VIEWER tentando criar card
- **WHEN** usuário com perfil VIEWER envia POST para criar card
- **THEN** sistema retorna 403 sem executar a operação

#### Scenario: Admin global opera projeto
- **WHEN** usuário com grupo ADMIN envia uma operação autorizada para um projeto do tenant
- **THEN** sistema permite a operação sem exigir membership local

#### Scenario: Perfil recebido do cliente é ignorado
- **WHEN** usuário envia um perfil ou grupo diferente do persistido no payload
- **THEN** sistema usa os valores persistidos no servidor e não concede a permissão solicitada

#### Scenario: MEMBER gerenciando colunas
- **WHEN** usuário com perfil MEMBER tenta criar ou excluir colunas (operação de ADMIN)
- **THEN** sistema retorna 403

---

### Requirement: Proteção anti-IDOR
O sistema SHALL incluir o `userId` autenticado e o `tenant_id` ativo como filtros obrigatórios nas queries de recursos com escopo de usuário ou tenant. Para Admin e Root, a ausência de membership local não SHALL remover o filtro de tenant.

#### Scenario: Acesso forçado por ID na URL
- **WHEN** usuário autenticado manipula ID na URL para tentar acessar projeto sem membership
- **THEN** query retorna vazio e API responde 404 (não revela existência do recurso)

#### Scenario: Admin acessa projeto do próprio tenant por ID
- **WHEN** Admin manipula um ID de projeto pertencente ao tenant ativo
- **THEN** a query retorna o projeto e a autorização permite a operação conforme o grupo

#### Scenario: Admin acessa projeto de outro tenant por ID
- **WHEN** Admin manipula um ID de projeto de outro tenant
- **THEN** a query não retorna o projeto e a API responde 404

#### Scenario: Manipulação de ID via console do browser
- **WHEN** usuário tenta chamar endpoint de API pelo console do browser com ID de recurso alheio
- **THEN** verificação server-side bloqueia a operação com 403 ou 404

---

### Requirement: API Key para agentes de IA
O sistema SHALL permitir geração de API Keys vinculadas a um Owner humano. A API Key SHALL ser usada no header `Authorization: Bearer {key}` e terá as mesmas permissões do Owner no projeto. Para conexão de code agents ao MCP, o uso de API Key SHALL ser tratado como depreciado em favor da conexão OAuth, sem mudança de comportamento da chave.

#### Scenario: Geração de API Key
- **WHEN** usuário ADMIN ou MEMBER solicita criação de API Key
- **THEN** sistema gera chave única, armazena o hash e exibe o valor completo uma única vez

#### Scenario: Requisição autenticada com API Key
- **WHEN** agente envia requisição com API Key válida
- **THEN** sistema autentica como o agente vinculado ao Owner e aplica permissões do Owner

#### Scenario: Identificação do agente no board
- **WHEN** agente faz claim de task
- **THEN** card exibe avatar do Owner humano com badge de IA (ícone de robô + nome do modelo informado na API Key)

#### Scenario: Agente conectado por OAuth no board
- **WHEN** um agente conectado ao MCP por OAuth faz claim de task
- **THEN** o card exibe avatar do usuário que autorizou a conexão com badge de IA e o nome do app registrado
### Requirement: Foto de perfil e avatar do usuário
O sistema SHALL permitir que cada usuário faça upload, altere e remova sua foto de perfil a partir da página de conta. A imagem SHALL ser validada e normalizada no servidor para 256×256 px, sem metadados, antes de ser armazenada em repositório dedicado e isolado por tenant, separado dos anexos de cards. Enquanto não houver foto, o sistema SHALL gerar automaticamente um avatar com as iniciais do nome do usuário. A foto SHALL ser servida por rota autenticada restrita a membros do mesmo tenant e SHALL estar refletida em todos os cards e comentários do usuário.

#### Scenario: Abertura do editor de recorte
- **WHEN** usuário escolhe um arquivo de imagem na seção de foto do perfil
- **THEN** o sistema abre um editor que permite ajustar zoom e enquadramento quadrado antes do envio

#### Scenario: Upload de foto de perfil
- **WHEN** usuário confirma o recorte e envia a imagem na página de perfil
- **THEN** a imagem é validada, normalizada para 256×256 px sem metadados, armazenada de forma isolada por tenant e exibida como avatar do usuário

#### Scenario: Recusa de arquivo inválido ou acima do limite
- **WHEN** usuário envia arquivo que não é imagem de formato permitido ou que excede o tamanho máximo aceito
- **THEN** o sistema rejeita o upload com mensagem de erro e não altera a foto atual

#### Scenario: Remoção da foto de perfil
- **WHEN** usuário remove sua foto de perfil
- **THEN** o sistema descarta a imagem armazenada e volta a exibir o avatar por iniciais

#### Scenario: Avatar por iniciais quando sem foto
- **WHEN** usuário não possui foto de perfil cadastrada
- **THEN** sistema exibe círculo colorido com as iniciais do nome (ex: "JS" para Jairo Silva) como avatar em todos os cards

#### Scenario: Avatar exibido nos cards
- **WHEN** task é atribuída a um usuário
- **THEN** avatar do responsável (foto ou iniciais) é exibido no card do Kanban e na Tree View

#### Scenario: Acesso autorizado à foto
- **WHEN** usuário autenticado requisita a foto de um usuário do mesmo tenant
- **THEN** o sistema serve a imagem com tipo de conteúdo correto e cabeçalhos de segurança e cache

#### Scenario: Isolamento entre tenants
- **WHEN** usuário autenticado tenta acessar a foto de um usuário de outro tenant
- **THEN** o sistema responde 404 sem servir a imagem

#### Scenario: Sincronização entre dispositivos
- **WHEN** usuário autentica em outro dispositivo
- **THEN** a foto de perfil atualizada é refletida no avatar da sessão

---

### Requirement: Troca de senha pelo próprio usuário no login local
Quando o provedor de autenticação da instalação for local, o sistema SHALL permitir que o usuário autenticado altere a própria senha informando a senha atual, uma nova senha e a confirmação. O sistema SHALL verificar a senha atual no servidor antes de gravar, SHALL definir o alvo da alteração exclusivamente a partir da sessão e SHALL armazenar a nova senha como hash bcrypt, nunca em texto plano.

#### Scenario: Troca de senha bem-sucedida
- **WHEN** um usuário autenticado no login local envia a senha atual correta, uma nova senha válida e a confirmação idêntica
- **THEN** o sistema atualiza o hash da senha, responde com sucesso e o usuário passa a autenticar com a nova senha

#### Scenario: Senha atual incorreta
- **WHEN** o usuário envia a senha atual incorreta
- **THEN** o sistema responde 401 com mensagem genérica e não altera a senha

#### Scenario: Confirmação divergente
- **WHEN** a nova senha e a confirmação não coincidem
- **THEN** o sistema responde 400 e não altera a senha

#### Scenario: Nova senha igual à atual
- **WHEN** a nova senha informada é idêntica à senha atual
- **THEN** o sistema rejeita a troca com erro de validação e não altera a senha

#### Scenario: Alvo derivado da sessão
- **WHEN** a requisição manipula identificadores para tentar alterar a senha de outro usuário
- **THEN** o sistema ignora o identificador externo e aplica a alteração somente ao usuário autenticado

#### Scenario: Provedor da instalação é integrado
- **WHEN** o provedor configurado é Microsoft ou Google e uma requisição tenta trocar a senha
- **THEN** o sistema recusa a operação informando que a autenticação por senha não se aplica a esta instalação

---

### Requirement: Política de senha para a nova senha
O sistema SHALL validar a nova senha no servidor e SHALL exigir no mínimo 8 caracteres, com pelo menos uma letra maiúscula, um dígito numérico e um caractere símbolo. A validação SHALL ocorrer antes da gravação do hash.

#### Scenario: Nova senha dentro da política
- **WHEN** a nova senha tem no mínimo 8 caracteres e contém maiúscula, número e símbolo
- **THEN** o sistema aceita a senha e prossegue com a troca

#### Scenario: Nova senha fora da política
- **WHEN** a nova senha não atende a um ou mais critérios de comprimento ou composição
- **THEN** o sistema responde com erro de validação, indica os critérios não atendidos e não altera a senha

### Requirement: Foto de perfil alterada pelo administrador
O sistema SHALL aceitar inclusão, substituição e remoção da foto de perfil de um usuário alvo por um executor `ADMIN` ou `ROOT` do mesmo tenant. A gravação SHALL aplicar a mesma validação, normalização para 256×256 px sem metadados e armazenamento isolado por tenant do upload do próprio usuário, atualizando o ponteiro de foto do usuário alvo.

#### Scenario: Gravação normalizada para o usuário alvo
- **WHEN** um Admin envia uma imagem válida para outro usuário do tenant
- **THEN** o sistema normaliza a imagem para 256×256 px sem metadados, armazena-a isolada por tenant e associa a foto ao usuário alvo

#### Scenario: Substituição invalida cache da foto anterior
- **WHEN** a foto de um usuário é substituída pela Administração
- **THEN** a URL versionada da nova foto muda e requisições seguintes recebem a nova imagem, sem reaproveitar a versão anterior em cache

#### Scenario: Recusa de arquivo inválido ou acima do limite
- **WHEN** o Admin envia arquivo que não é imagem de formato permitido ou que excede o tamanho máximo aceito
- **THEN** o sistema rejeita a operação com o mesmo código de erro do upload do próprio perfil e não altera a foto armazenada

#### Scenario: Remoção pelo administrador
- **WHEN** um Admin remove a foto de um usuário do tenant
- **THEN** o sistema descarta a imagem armazenada, limpa o ponteiro de foto do usuário alvo e as exibições voltam ao avatar por iniciais

#### Scenario: Serviço da foto continua autenticado
- **WHEN** qualquer cliente requisita a foto de um usuário do tenant após a alteração administrativa
- **THEN** o sistema serve a imagem pela rota autenticada com tipo de conteúdo, ETag e cabeçalhos de cache, mantendo o isolamento entre tenants

#### Scenario: Alvo fora do tenant
- **WHEN** um Admin tenta alterar a foto de um usuário que não pertence ao tenant ativo
- **THEN** o sistema responde 404 e não grava nem remove imagem

#### Scenario: Upload do próprio perfil permanece inalterado
- **WHEN** um usuário comum altera ou remove a própria foto pela página de conta
- **THEN** o sistema continua aceitando a operação apenas para o próprio usuário autenticado
