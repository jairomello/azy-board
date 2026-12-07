# Spec Delta

## MODIFIED Requirements

### Requirement: Persistir preferências visuais por projeto
O sistema SHALL armazenar modo de visualização, densidade e módulo ativo do Board em estado separado por `projectId`, sem compartilhar preferências entre projetos ou gravar dados de domínio.

#### Scenario: Alteração de visualização
- **WHEN** usuário alterna entre Kanban e Árvore, muda densidade ou seleciona módulo
- **THEN** o estado correspondente é gravado para o projeto atual no `localStorage`

#### Scenario: Projetos independentes
- **WHEN** usuário alterna entre dois projetos com preferências diferentes
- **THEN** cada projeto restaura seu próprio modo, densidade e módulo ativo

#### Scenario: Visão escolhida é lembrada
- **WHEN** o usuário escolhe Board, Unificado ou Árvore pela barra do board
- **THEN** a escolha é gravada em `localStorage["board-view:{projectId}"]` e o board do projeto volta a abrir nessa visão

#### Scenario: Troca de projeto sem recarregar
- **WHEN** o usuário navega de um projeto para outro sem recarregar a página
- **THEN** o board passa a exibir a visão gravada do novo projeto, ou Board quando não houver valor gravado

#### Scenario: Valor inválido ou storage indisponível
- **WHEN** o valor gravado não é `kanban`, `unified` nem `tree`, ou ler e gravar no `localStorage` lança erro
- **THEN** o board abre em Board, a troca de visão continua funcionando e nenhum erro é exibido

#### Scenario: Comando do Azy Agent não vira preferência
- **WHEN** um comando do Azy Agent troca a visão
- **THEN** a visão aplicada vale só para a aba e não é gravada como preferência durável

#### Scenario: Escolha do usuário com sessão do agente ativa
- **WHEN** o usuário escolhe uma visão pela barra do board enquanto há sessão do Azy Agent ativa na aba
- **THEN** a escolha é gravada como preferência, porque foi feita pelo usuário

#### Scenario: Faixa de lacunas navega só na aba
- **WHEN** o usuário usa "Ver na árvore" ou "Voltar à visão anterior" na faixa de um recorte do Azy Agent
- **THEN** a visão muda só na aba e a preferência gravada continua a mesma

#### Scenario: Troca de projeto sem visão intermediária
- **WHEN** o usuário troca de projeto sem recarregar a página
- **THEN** a primeira renderização do novo projeto já usa a visão gravada dele, sem montar a visão do projeto anterior
