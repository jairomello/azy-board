# notification-availability Specification

## Purpose
Permitir que cada tenant tenha ou não o módulo de notificações, com default definido no setup, ativação posterior por ADMIN/ROOT e ausência total de telas, rotas, workers, tools e ajuda quando desabilitado.

## Requirements

### Requirement: Feature flag por tenant com default de instalação

O sistema SHALL manter um flag de notificações por tenant, desabilitado por padrão, persistido em `tenant_notification_settings.enabled`. O setup da instalação SHALL permitir definir o valor inicial por argumento ou variável de ambiente, sem exigir serviços adicionais no perfil SIMPLE. ADMIN e ROOT do tenant SHALL poder habilitar ou desabilitar o módulo depois, sem reinstalação.

#### Scenario: Setup sem escolha explícita
- **WHEN** o operador executa o setup sem informar a opção de notificações
- **THEN** o tenant é criado com o módulo desabilitado e a aplicação inicia sem exigir e-mail, worker ou configuração adicional

#### Scenario: Setup habilita notificações
- **WHEN** o operador informa a opção de habilitar no setup
- **THEN** o tenant é criado com o flag ativo e o módulo fica disponível após a configuração de e-mail

#### Scenario: Instalação SIMPLE sem notificações
- **WHEN** uma instalação SIMPLE sobe com o flag desabilitado
- **THEN** setup, migrations, autenticação, board, MCP e anexos funcionam apenas com SQLite, sem Redis, PostgreSQL, SMTP ou Graph

#### Scenario: Instalação completa sem notificações
- **WHEN** uma instalação ADVANCED escolhe não usar notificações
- **THEN** o restante do produto opera normalmente e nenhum serviço de e-mail é exigido

#### Scenario: Módulo habilitado depois
- **WHEN** ADMIN ou ROOT habilita o flag em um tenant existente
- **THEN** o módulo passa a ser exposto e o administrador é conduzido à configuração de e-mail, sem alterar o perfil da instalação

#### Scenario: Tenant inexistente ou sem configuração
- **WHEN** um tenant não possui registro de configuração de notificações
- **THEN** o sistema trata o módulo como desabilitado, sem erro e sem criar dados implicitamente

### Requirement: Ausência limpa quando desabilitado

Com o flag desabilitado, o sistema SHALL NOT expor qualquer elemento funcional ou visual do módulo de notificações: sino, contador, página de lista, rotas REST, seção na conta, controle de seguir card, configuração de e-mail, workers, boletim, expurgo, convites, tools MCP e módulo da central de ajuda. Requisições diretas às rotas ou tools ocultas SHALL responder como inexistentes, sem 403, 500 ou link quebrado. A única exceção SHALL ser o controle neutro de ativação em área administrativa.

#### Scenario: Shell sem sino
- **WHEN** o usuário autenticado abre qualquer tela com o flag desabilitado
- **THEN** não há sino, contador, ícone, badge ou atalho de notificações no shell

#### Scenario: Conta sem seção de notificações
- **WHEN** o usuário abre `/account`
- **THEN** a seção de notificações não aparece e as demais seções continuam funcionando

#### Scenario: Rota de notificação chamada diretamente
- **WHEN** um cliente chama uma rota REST de notificações com o flag desabilitado
- **THEN** a API responde como recurso inexistente, sem executar query de negócio

#### Scenario: MCP sem tools de notificação
- **WHEN** um agente lista ou chama tools de notificação com o flag desabilitado
- **THEN** as tools não aparecem no catálogo e a chamada direta é rejeitada como desconhecida

#### Scenario: Ajuda sem módulo de notificações
- **WHEN** o usuário abre a central de ajuda com o flag desabilitado
- **THEN** o módulo de notificações não aparece no índice e o acesso direto à página responde como não encontrado

#### Scenario: Cadastro sem convite
- **WHEN** ADMIN abre o cadastro de usuário com o flag desabilitado
- **THEN** a opção de convite por e-mail não é exibida e o fluxo de senha inicial permanece disponível

#### Scenario: Sem erros ou logs de módulo desligado
- **WHEN** a aplicação inicia com o flag desabilitado
- **THEN** nenhum worker de notificação é iniciado e não há erro, aviso ou tentativa de conexão com provedor de e-mail

### Requirement: Ativação e desativação em tempo de operação

A habilitação SHALL expor o módulo e iniciar os jobs do tenant; a desabilitação SHALL interromper novos envios, boletim, expurgo e scanners, ocultar a interface e preservar os dados existentes. Entregas pendentes SHALL permanecer persistidas e ser retomadas em nova habilitação. A alteração SHALL ser auditada e restrita a ADMIN/ROOT do tenant.

#### Scenario: Desabilitar módulo ativo
- **WHEN** ADMIN desabilita o módulo com fila e notificações existentes
- **THEN** a interface e as rotas desaparecem, os jobs param e os dados permanecem preservados

#### Scenario: Reabilitar módulo
- **WHEN** ADMIN reabilita o módulo
- **THEN** a interface e as rotas voltam, os jobs são reiniciados e as entregas pendentes retomam

#### Scenario: Desabilitar durante processamento
- **WHEN** o módulo é desabilitado enquanto uma rodada de envio está em andamento
- **THEN** a rodada em curso é finalizada de forma segura e novas rodadas não iniciam

#### Scenario: Dados e retenção ao desabilitar
- **WHEN** o módulo permanece desabilitado por mais tempo que a retenção
- **THEN** os dados podem ser expurgados conforme a política vigente, sem afetar outras áreas do produto

#### Scenario: Alteração por usuário sem permissão
- **WHEN** um usuário que não é ADMIN nem ROOT tenta alterar o flag
- **THEN** a operação é negada sem revelar configuração do tenant

### Requirement: Resolução do flag no contexto autenticado

O contexto da sessão e da API Key SHALL informar se o módulo está habilitado no tenant, e o frontend SHALL usar essa informação para montar a navegação e as rotas. A mudança de flag SHALL ser refletida em tempo limitado, consistente entre instâncias, e a falha ao resolver o estado SHALL tratar o módulo como desabilitado, sem expor dados.

#### Scenario: Sessão recebe o estado do módulo
- **WHEN** o usuário autentica
- **THEN** a resposta de sessão informa o estado do módulo para o tenant ativo

#### Scenario: Mudança refletida sem reinstalação
- **WHEN** ADMIN altera o flag
- **THEN** novas requisições e a interface passam a refletir o novo estado dentro do intervalo de revalidação

#### Scenario: Múltiplas APIs
- **WHEN** a instalação ADVANCED tem mais de uma API
- **THEN** todas resolvem o mesmo estado a partir do banco e não divergem por cache local

#### Scenario: Falha ao ler o estado
- **WHEN** a leitura do flag falha
- **THEN** o módulo é tratado como desabilitado e o restante da aplicação continua funcional

### Requirement: Controle neutro de ativação

A área administrativa SHALL manter um controle neutro, visível a ADMIN/ROOT mesmo com o módulo desabilitado, para consultar o estado e habilitar ou desabilitar notificações. O controle SHALL explicar o efeito da escolha, os dados preservados e a necessidade de configurar e-mail depois, sem exibir sino, régua ou páginas do módulo desligado.

#### Scenario: Controle visível com módulo desligado
- **WHEN** ADMIN abre a área de recursos do tenant
- **THEN** vê o estado “Notificações: desabilitado” e a ação de habilitar

#### Scenario: Confirmação de habilitação
- **WHEN** ADMIN habilita o módulo pelo controle
- **THEN** o sistema confirma o novo estado e orienta a configurar o provedor de e-mail

#### Scenario: Confirmação de desabilitação
- **WHEN** ADMIN desabilita o módulo
- **THEN** o sistema avisa que a interface, os envios e as tools serão ocultados e pede confirmação

#### Scenario: Controle sem menu de notificações
- **WHEN** o módulo está desabilitado
- **THEN** o controle de ativação não exibe itens, ícones ou atalhos do módulo de notificações
