## ADDED Requirements

### Requirement: Configurações visíveis para Membros de Equipe na sidebar

A sidebar SHALL exibir o item `Configurações` e o submenu com os cinco grupos para Membros de Equipe quando houver projeto em contexto, permitindo abrir a página em modo somente leitura. O item `Admin` SHALL permanecer ausente para esse grupo.

#### Scenario: Membro de Equipe vê Configurações
- **WHEN** um usuário com grupo global `TEAM_MEMBER` acessa uma tela protegida com projeto em contexto
- **THEN** a sidebar exibe `Configurações` e seus grupos sob `Board`, ao lado de `Dashboard`, e continua sem exibir `Admin`

#### Scenario: Abrir Configurações como Membro de Equipe
- **WHEN** o Membro de Equipe aciona `Configurações` ou um grupo do submenu
- **THEN** o sistema abre a página de Configurações do projeto no grupo escolhido, em modo somente leitura
