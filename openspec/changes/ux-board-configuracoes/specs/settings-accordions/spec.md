# Spec Delta

## REMOVED Requirements

### Requirement: Seções da SettingsPage em accordions
**Reason**: A página de configurações do projeto deixa de ser uma lista de sanfonas com "Expandir tudo"/"Recolher tudo": as seções passam a ser organizadas em cinco grupos navegáveis, sempre abertas no grupo escolhido.
**Migration**: Substituído pelos requisitos "Configurações do projeto navegadas por grupos", "Busca de configuração", "Grupo ativo no endereço da página", "Navegação em tela estreita" e "Seções preservadas na navegação por grupos". A regra de Módulos só em board hierárquico continua no requisito de grupos.

### Requirement: Contador de acessibilidade do accordion
**Reason**: O `AccordionToolbar` (e o seu contador `{abertas} / {total}`) sai da página de configurações, que era o único lugar onde aparecia; sem sanfonas, não há seções abertas a contar.
**Migration**: A orientação de leitor de tela passa a vir da navegação: o grupo ativo é marcado com `aria-current`, cada seção é uma região nomeada pelo seu título e o resultado da busca é anunciado.

## ADDED Requirements

### Requirement: Configurações do projeto navegadas por grupos
A página de configurações do projeto SHALL ter uma navegação com cinco grupos, nesta ordem e com estas seções, também em ordem: Geral (Formato do board, Aparência, Visibilidade do projeto), Pessoas (Gerente Geral do Projeto, Membros & Squads), Fluxo de trabalho (Colunas, Checklists detalhados), Planejamento e entrega (Planejamento, Módulos, Sprints, Versões, Centros de Custo) e Integrações. Módulos SHALL existir só em modo `HIERARCHICAL`. Cada grupo SHALL indicar quantas seções tem.

#### Scenario: Página abre no grupo Geral
- **WHEN** um usuário com acesso abre as configurações do projeto sem indicar grupo
- **THEN** o grupo Geral fica ativo e só as seções Formato do board, Aparência e Visibilidade do projeto aparecem, abertas e nessa ordem

#### Scenario: Escolher um grupo
- **WHEN** o usuário escolhe outro grupo na navegação
- **THEN** o conteúdo passa a mostrar o título, a descrição e as seções abertas desse grupo, na ordem definida

#### Scenario: Módulos em board simples
- **WHEN** o projeto está em modo `SIMPLE`
- **THEN** o grupo Planejamento e entrega mostra Planejamento, Sprints, Versões e Centros de Custo, e indica quatro seções

#### Scenario: Módulos em board hierárquico com módulos ocultos
- **WHEN** o projeto está em modo `HIERARCHICAL` com a opção de não exibir módulos ligada
- **THEN** a seção Módulos continua no grupo Planejamento e entrega, logo após Planejamento

### Requirement: Seções abertas do grupo escolhido
O grupo escolhido SHALL ser exibido com título e descrição, e cada seção dele SHALL aparecer aberta, como card com título e descrição, sem controle de expandir ou recolher. Sob o grupo ativo, a navegação SHALL oferecer um link para cada seção do grupo, que rola até a seção e põe o foco nela sem trocar de grupo.

#### Scenario: Seção aberta sem clique
- **WHEN** o usuário escolhe um grupo
- **THEN** o conteúdo de cada seção do grupo já aparece aberto, sem "Expandir tudo", "Recolher tudo" ou cabeçalho expansível

#### Scenario: Link para uma seção do grupo
- **WHEN** o usuário aciona, sob o grupo ativo, o link de uma seção
- **THEN** a página rola até a seção e o foco vai para ela, sem trocar de grupo

#### Scenario: Trocar de grupo não perde rascunho
- **WHEN** o usuário começa a preencher um formulário de uma seção, troca de grupo e volta
- **THEN** o que foi preenchido continua no formulário

### Requirement: Busca de configuração
A navegação SHALL ter um campo "Buscar configuração" que, com um termo não vazio, filtra as seções de todos os grupos pelo título, pela descrição e por palavras-chave, sem diferenciar maiúsculas de minúsculas nem acentos. Seções indisponíveis no projeto (Módulos em board simples) SHALL NOT aparecer. Enquanto houver termo, nenhum grupo SHALL ficar marcado como ativo; esvaziar o campo SHALL voltar ao grupo ativo, e escolher um grupo SHALL limpar a busca.

#### Scenario: Esvaziar a busca
- **WHEN** o usuário apaga o termo da busca, ou digita só espaços
- **THEN** o grupo ativo volta a ser exibido, marcado na navegação

#### Scenario: Escolher grupo durante a busca
- **WHEN** há um termo na busca e o usuário escolhe um grupo
- **THEN** a busca é limpa e o grupo escolhido é exibido

#### Scenario: Busca em board simples
- **WHEN** o projeto está em modo `SIMPLE` e o usuário busca "modulos"
- **THEN** a seção Módulos não aparece nos resultados

### Requirement: Resultados da busca de configuração
Os resultados da busca SHALL aparecer na ordem dos grupos, cada um com o nome do grupo de origem, com o termo destacado no título e na descrição, e com a seção funcional. Sem resultado, a página SHALL informar que nenhuma seção corresponde ao termo.

#### Scenario: Busca pelo título
- **WHEN** o usuário digita "sprint" na busca
- **THEN** a seção Sprints aparece aberta, com o nome do grupo Planejamento e entrega e o trecho "Sprint" destacado no título

#### Scenario: Busca por palavra-chave e sem acento
- **WHEN** o usuário digita "modulos" num projeto hierárquico
- **THEN** aparecem Formato do board (pela palavra-chave) e Módulos, nessa ordem, com "Módulos" destacado no título

#### Scenario: Nada encontrado
- **WHEN** o termo não corresponde a nenhuma seção
- **THEN** a página informa que nenhuma seção corresponde ao termo e não mostra seções

### Requirement: Grupo ativo no endereço da página
O grupo ativo SHALL ficar no fragmento (hash) da URL da página de configurações, com os valores `#geral`, `#pessoas`, `#fluxo`, `#entrega` e `#integracoes`. Escolher um grupo SHALL criar uma entrada no histórico do navegador. Hash ausente ou desconhecido SHALL exibir o grupo Geral.

#### Scenario: Link direto para um grupo
- **WHEN** o usuário abre a URL de configurações do projeto terminada em `#pessoas`
- **THEN** o grupo Pessoas fica ativo e suas seções são exibidas

#### Scenario: Voltar do navegador
- **WHEN** o usuário troca do grupo Pessoas para Fluxo de trabalho e aciona o voltar do navegador
- **THEN** o grupo Pessoas volta a ficar ativo

#### Scenario: Hash inválido
- **WHEN** o hash da URL não corresponde a nenhum grupo
- **THEN** o grupo Geral é exibido

### Requirement: Navegação em tela estreita
Em larguras abaixo de 768 px, a navegação de grupos SHALL ficar acima do conteúdo como uma faixa horizontal rolável, com a busca ocupando a largura disponível, e nenhum elemento da página SHALL ultrapassar a largura da tela. Os links de seção sob o grupo ativo SHALL aparecer só na navegação lateral (768 px ou mais).

#### Scenario: Celular
- **WHEN** a página é aberta numa tela de 390 px de largura
- **THEN** busca, grupos e conteúdo cabem na largura da tela, e os grupos que não cabem são alcançados rolando a faixa na horizontal

### Requirement: Seções preservadas na navegação por grupos
A navegação por grupos SHALL mudar só a apresentação da página: cada seção SHALL manter o mesmo conteúdo, as mesmas ações, endpoints, confirmações, invalidação por seção e atualização em tempo real, e o mesmo gating de administração, incluindo o aviso "Somente administradores podem alterar esta configuração." nas seções que já o exibiam. Membros de Equipe SHALL continuar vendo só o acesso negado, sem navegação nem busca.

#### Scenario: Usuário sem administração em cada grupo
- **WHEN** um usuário com acesso, mas sem papel de administração, percorre os cinco grupos
- **THEN** cada seção exibe os mesmos avisos e esconde ou desabilita os mesmos controles de edição de antes

#### Scenario: Membro de Equipe
- **WHEN** um Membro de Equipe abre as configurações do projeto
- **THEN** a página mostra o acesso negado, sem navegação, busca ou seções
