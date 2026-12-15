## ADDED Requirements

### Requirement: Hierarquia de projeto na sidebar

A sidebar SHALL apresentar `Board` como pai visual de `Configurações` e `Dashboard`, com os dois filhos recuados em relação ao Board quando houver projeto atual. `Configurações` SHALL aparecer apenas para quem pode acessar as configurações do projeto; `Dashboard` SHALL permanecer disponível para quem pode ler o projeto. Sem projeto atual, nenhum dos dois filhos SHALL ser exibido.

#### Scenario: Projeto aberto mostra os filhos do Board
- **WHEN** um usuário com acesso ao projeto abre uma tela protegida com projeto atual
- **THEN** a sidebar mostra `Board`, `Configurações` e `Dashboard`, com Configurações e Dashboard recuados em relação a Board

#### Scenario: Board permanece o destino do projeto
- **WHEN** o usuário aciona o item `Board`
- **THEN** o sistema abre o Board do projeto atual

#### Scenario: Filhos indicam a página ativa
- **WHEN** o usuário está no Board, nas Configurações ou no Dashboard do projeto
- **THEN** o item correspondente fica ativo e, nas Configurações ou no Dashboard, o recuo em relação a Board continua visível

#### Scenario: Sem permissão para configurações
- **WHEN** o usuário pode ler o projeto mas não pode acessar as configurações dele
- **THEN** `Dashboard` continua visível sob Board e `Configurações` não aparece

#### Scenario: Sem projeto atual
- **WHEN** nenhum projeto atual está disponível
- **THEN** `Configurações` e `Dashboard` não aparecem na sidebar

#### Scenario: Sidebar compacta mantém os filhos acessíveis
- **WHEN** a sidebar está na largura compacta do desktop
- **THEN** `Configurações` e `Dashboard` continuam acionáveis com rótulo acessível por tooltip

### Requirement: Submenu de Configurações na sidebar

O item `Configurações` SHALL ter um submenu expansível no mesmo padrão visual e de interação do submenu de `Admin`, listando, nesta ordem, `Geral`, `Pessoas`, `Fluxo de trabalho`, `Planejamento e entrega` e `Integrações`. Cada opção SHALL abrir a página de Configurações do projeto no grupo correspondente; o submenu SHALL abrir automaticamente quando a página de Configurações estiver ativa e SHALL poder ser recolhido sem sair da página.

#### Scenario: Abrir e recolher o submenu
- **WHEN** o usuário aciona o controle de expansão de `Configurações`
- **THEN** os cinco grupos aparecem ou somem sob o item, sem mudar a página atual

#### Scenario: Submenu abre na página de Configurações
- **WHEN** o usuário entra na página de Configurações por qualquer caminho
- **THEN** o submenu de Configurações fica aberto e o grupo do hash atual aparece como opção ativa

#### Scenario: Escolher um grupo pelo submenu
- **WHEN** o usuário seleciona um grupo no submenu
- **THEN** o sistema abre `/projects/:projectId/settings` com o hash daquele grupo e exibe o conteúdo correspondente

#### Scenario: Configurações sem permissão
- **WHEN** o usuário não pode acessar as configurações do projeto
- **THEN** o item Configurações e o seu submenu não são renderizados

#### Scenario: Submenu no drawer mobile
- **WHEN** o usuário abre a navegação no drawer mobile e expande Configurações
- **THEN** os cinco grupos ficam visíveis e acionáveis dentro do drawer

### Requirement: Itens globais na parte inferior da sidebar

A sidebar SHALL separar os itens globais dos itens de trabalho e exibi-los na parte inferior, acima do rodapé de projeto, versão e expansão, na ordem `Ajuda`, `Admin`, `Conta`. `Admin` SHALL manter o submenu e a restrição aos grupos `ADMIN` e `ROOT`; `Conta` SHALL permanecer visível para todo usuário autenticado.

#### Scenario: Usuário sem privilégio administrativo
- **WHEN** um usuário `TEAM_MEMBER` ou `MANAGER` acessa uma tela protegida
- **THEN** a parte inferior da sidebar mostra `Ajuda` e `Conta`, sem `Admin`

#### Scenario: Admin e Root na parte inferior
- **WHEN** um usuário `ADMIN` ou `ROOT` acessa uma tela protegida
- **THEN** a parte inferior da sidebar mostra `Ajuda`, `Admin` e `Conta`, nessa ordem, acima do rodapé

#### Scenario: Submenu de Admin permanece na base
- **WHEN** um usuário autorizado expande `Admin`
- **THEN** os sub-itens continuam sob `Admin`, no grupo inferior, e `Conta` permanece visível abaixo dele

#### Scenario: Rodapé continua abaixo dos itens globais
- **WHEN** a sidebar estendida está visível
- **THEN** projeto, trabalho conectado, versão e controle de expansão ficam abaixo de `Conta`

## REMOVED Requirements

### Requirement: Ordem dos itens globais de navegação da sidebar

**Reason**: A ordem e a posição dos itens globais mudam: eles passam para a parte inferior, na ordem Ajuda, Admin, Conta, com Admin antes de Conta.

**Migration**: Usar o requisito `Itens globais na parte inferior da sidebar`, que substitui a ordem anterior.

### Requirement: Item Ajuda na navegação da sidebar

**Reason**: O item Ajuda deixa de ficar entre Conta e Admin e passa a integrar o grupo inferior de itens globais.

**Migration**: Usar o requisito `Itens globais na parte inferior da sidebar`; o destino `/help` e o rótulo traduzido permanecem.
