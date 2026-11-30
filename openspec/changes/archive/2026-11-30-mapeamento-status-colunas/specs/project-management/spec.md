## MODIFIED Requirements

### Requirement: Criar projeto
O sistema SHALL permitir que um usuário autenticado crie um novo projeto informando nome, descrição opcional, modo de board opcional (`HIERARCHICAL` ou `SIMPLE`), os sinalizadores opcionais de visibilidade `isRestricted` e `isHidden`, os campos opcionais de planejamento `startDate`, `plannedEndDate`, `plannedPoints`, `plannedHours` e `scope`, e os campos opcionais de aparência `icon` (nome no catálogo de ícones) e `color` (hex da paleta). Quando o modo não for informado, SHALL usar `HIERARCHICAL`. Quando os sinalizadores de visibilidade não forem informados, SHALL usar `false` para ambos, produzindo um projeto visível para todos os membros do tenant conforme as regras de escopo por grupo. Quando os campos de planejamento não forem informados, SHALL persisti-los como `null`. Quando `icon` e/ou `color` não forem informados, SHALL persisti-los como `null` (a interface aplica o ícone e a cor default). Quando `managerUserId` não for informado, o sistema SHALL atribuir automaticamente o usuário autenticado (`ctx.userId`) como gerente do projeto. Projetos novos SHALL nascer no modo de mapeamento de status `MAPPED` (cada status em uma única coluna, ver `board-status-mapping`); o campo opcional `statusMappingMode = LEGACY` SHALL manter as colunas clássicas (um status por coluna).

#### Scenario: Criação bem-sucedida com colunas padrão
- **WHEN** usuário envia nome do projeto
- **THEN** sistema cria o projeto no modo `MAPPED`, associa o criador como administrador, cria o módulo padrão "Geral" e provisiona automaticamente 5 colunas em ordem de fluxo, cada status em uma única coluna: Backlog (NOT_STARTED), A Fazer (PLANNED), Fazendo (IN_PROGRESS e BLOCKED), Em homologação (IN_HOMOLOGATION), Concluídas (DONE e CANCELLED)

#### Scenario: Criação no modo clássico explícito
- **WHEN** usuário cria o projeto informando `statusMappingMode = LEGACY`
- **THEN** sistema provisiona as 6 colunas clássicas em ordem de fluxo: Backlog (NOT_STARTED), A Fazer (NOT_STARTED), Fazendo (IN_PROGRESS), A Testar (IN_PROGRESS), Testando (IN_PROGRESS), Concluídas (DONE)

#### Scenario: Criação de projeto simples
- **WHEN** usuário envia nome do projeto com `boardMode = SIMPLE`
- **THEN** sistema cria o projeto com uma STORY fixa, sem criar módulo ou EPIC para a apresentação do board, associa o criador como administrador e provisiona as colunas padrão do modo do projeto

#### Scenario: Board simples pronto para uso imediato
- **WHEN** usuário acessa um projeto simples recém-criado
- **THEN** a STORY fixa e as colunas padrão do modo do projeto estão presentes e o board aceita criação e movimentação de TASKs/BUGs

#### Scenario: Board pronto para uso imediato
- **WHEN** usuário acessa o board de um projeto recém-criado
- **THEN** as colunas padrão do modo do projeto já estão presentes e o board aceita criação de cards sem configuração adicional

#### Scenario: Nome duplicado no mesmo workspace
- **WHEN** usuário tenta criar projeto com nome já existente no workspace
- **THEN** sistema retorna erro 409 com mensagem indicando duplicidade

#### Scenario: Projeto criado sem sinalizadores de visibilidade
- **WHEN** usuário cria projeto sem informar `isRestricted` nem `isHidden`
- **THEN** sistema persiste ambos como `false` e os devolve na resposta

#### Scenario: Projeto criado restrito
- **WHEN** usuário cria projeto informando `isRestricted = true`
- **THEN** sistema persiste o projeto como restrito e o criador, por ser membro, continua visualizando-o na listagem

---

#### Scenario: Projeto criado com gerente explícito diferente do criador
- **WHEN** usuário cria projeto informando `managerUserId` com um valor específico
- **THEN** sistema persiste o `managerUserId` informado sem sobrescrever com `ctx.userId`

#### Scenario: Projeto criado sem gerente informado tem criador como gerente
- **WHEN** usuário cria projeto sem informar `managerUserId`
- **THEN** sistema atribui `ctx.userId` (o criador autenticado) como `managerUserId` e o retorna na resposta

#### Scenario: Projeto criado com campos de planejamento
- **WHEN** usuário cria projeto informando `startDate`, `plannedEndDate`, `plannedPoints`, `plannedHours` e/ou `scope`
- **THEN** sistema persiste os campos de planejamento informados e os retorna na resposta

#### Scenario: Projeto criado com ícone e cor
- **WHEN** usuário cria projeto informando `icon` e/ou `color` válidos
- **THEN** sistema persiste os valores de aparência informados e os retorna na resposta

#### Scenario: Projeto criado sem informação de aparência
- **WHEN** usuário cria projeto sem informar `icon` nem `color`
- **THEN** sistema persiste ambos como `null` e a interface aplica os defaults de ícone e cor
