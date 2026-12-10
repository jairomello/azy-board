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

#### Scenario: Seção de colunas no modo mapeado
- **WHEN** o projeto usa o mapeamento de status por coluna (modo mapeado)
- **THEN** a seção do grupo Fluxo de trabalho se chama "Colunas e status", na navegação, no card e na busca, com a descrição do mapeamento, e traz o editor de colunas e status
- **AND** a busca por "mapeamento" ou "conversão" encontra essa seção nos dois modos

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
Os resultados da busca SHALL aparecer na ordem dos grupos, cada um com o nome do grupo de origem, com o termo destacado no título e na descrição, e com a seção funcional. A quantidade de resultados SHALL ser anunciada no singular ou no plural do idioma da interface, sem formas como "seção(ões)". Sem resultado, a página SHALL informar que nenhuma seção corresponde ao termo.

#### Scenario: Busca pelo título
- **WHEN** o usuário digita "sprint" na busca
- **THEN** a seção Sprints aparece aberta, com o nome do grupo Planejamento e entrega e o trecho "Sprint" destacado no título

#### Scenario: Busca por palavra-chave e sem acento
- **WHEN** o usuário digita "modulos" num projeto hierárquico
- **THEN** aparecem Formato do board (pela palavra-chave) e Módulos, nessa ordem, com "Módulos" destacado no título

#### Scenario: Nada encontrado
- **WHEN** o termo não corresponde a nenhuma seção
- **THEN** a página informa que nenhuma seção corresponde ao termo e não mostra seções

#### Scenario: Contagem no singular e no plural
- **WHEN** a busca encontra uma seção, e depois mais de uma
- **THEN** a página anuncia "1 seção com “termo”" e depois "N seções com “termo”" (e as formas equivalentes em inglês e espanhol)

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

### Requirement: Troca de grupo encerra a interação com a seção que sai
Trocar de grupo por qualquer caminho (link de grupo, hash da URL, voltar ou avançar do navegador) SHALL ter o mesmo efeito do clique no link de grupo: antes de as seções saírem da tela, o elemento focado no conteúdo SHALL perder o foco, e os campos que gravam ao perder o foco SHALL gravar; os diálogos abertos a partir das seções que saem SHALL fechar como cancelados, sem executar a ação. A troca de grupo SHALL NOT levar o foco para dentro do conteúdo; só os links de seção fazem isso.

#### Scenario: Voltar e avançar com campo focado
- **WHEN** o usuário, no grupo Planejamento e entrega, digita em Total de Horas Previsto e, sem sair do campo, aciona voltar e depois avançar
- **THEN** o valor digitado é gravado uma vez, ao sair do grupo, o campo mostra o valor digitado ao voltar a ele e, após recarregar a página, o valor gravado continua lá

#### Scenario: Trocar o hash com campo focado
- **WHEN** um campo que grava ao perder o foco está focado e o hash da URL muda para outro grupo
- **THEN** o campo é gravado antes de a seção sair da tela

#### Scenario: Voltar com diálogo de confirmação aberto
- **WHEN** o diálogo "Excluir coluna" (ou outra confirmação aberta a partir de uma seção) está aberto e o usuário aciona voltar para outro grupo
- **THEN** o diálogo fecha como cancelado, nada é excluído nem gravado e, ao avançar de volta, o diálogo não reaparece

#### Scenario: Voltar ao grupo com coluna em edição
- **WHEN** uma coluna está em edição no grupo Fluxo de trabalho, o usuário vai a outro grupo e volta a Fluxo de trabalho pelo link, por voltar/avançar ou pela busca
- **THEN** a edição continua aberta, mas o foco fica onde estava (no link de grupo ou na busca), sem ir para o campo da coluna

#### Scenario: Gravação do mapeamento em andamento ao trocar de grupo
- **WHEN** no modo mapeado o usuário muda o status padrão de uma coluna, vai a outro grupo antes de a gravação terminar e volta a Fluxo de trabalho
- **THEN** a mudança continua na tela, uma nova mudança espera a anterior terminar e leva as duas ao servidor, e, se a gravação falhar enquanto o usuário estava fora, o aviso de erro aparece ao voltar

#### Scenario: Diálogo que só abre depois da resposta da API
- **WHEN** o usuário pede para excluir um módulo com épicos e troca de grupo antes de a checagem responder
- **THEN** a confirmação "Excluir módulo" não abre sobre o outro grupo e nada é excluído

#### Scenario: Trocar de projeto ou de modo de colunas
- **WHEN** o usuário troca de projeto na tela de configurações, ou o projeto converte para "Colunas e status" ou volta ao modo clássico
- **THEN** rascunhos de coluna (nome da coluna nova, coluna em edição) e confirmações abertas do projeto ou do modo anterior não reaparecem nem gravam no novo, e gravações antigas que ainda chegarem não mostram aviso

#### Scenario: Gravação do projeto anterior termina depois de trocar de projeto
- **WHEN** o usuário altera o formato do board ou a visibilidade no projeto 1 e, antes de a gravação terminar, vai para as configurações do projeto 2 (por exemplo, voltar do navegador)
- **THEN** o projeto 2 continua mostrando os próprios valores, sem o resultado nem o erro da gravação do projeto 1

#### Scenario: Projeto ainda carregando
- **WHEN** as configurações de um projeto abrem e os dados do projeto ainda não chegaram (ou a consulta falhou)
- **THEN** os campos não mostram valores de outro projeto, os campos e controles do formulário do projeto (formato, aparência, visibilidade, checklists, planejamento, gerente) ficam desabilitados até os dados chegarem, nada grava a partir deles, e o admin continua editando as seções com dados próprios (colunas, membros) sem ser informado de que só administradores alteram

#### Scenario: Gravação termina depois de sair e voltar ao projeto
- **WHEN** o usuário muda o formato do board no projeto 1, vai ao projeto 2 e volta ao projeto 1 antes de a gravação terminar
- **THEN** ao terminar, o projeto 1 mostra o valor gravado no servidor, menos nos campos que o usuário já mexeu na tela nova

#### Scenario: Gravação do formulário do projeto
- **WHEN** o usuário grava um campo do formulário do projeto (formato, visibilidade, planejamento, gerente, aparência)
- **THEN** o valor gravado aparece na tela (inclusive o gerente novo no cartão e o ícone/cor no cabeçalho), os demais campos continuam como estavam (o gerente não some da tela nem do servidor, mesmo com a lista de membros indisponível), uma consulta do projeto lida antes da gravação e entregue depois não desfaz a gravação, e, se a gravação falhar, o campo volta ao valor que o servidor tem e o erro aparece (o escopo, em texto rico, mantém o texto digitado e mostra o erro)

#### Scenario: Integrações sob demanda
- **WHEN** as configurações abrem em outro grupo
- **THEN** o código e as consultas de Integrações (Teams) só carregam quando a seção aparece, pelo grupo ou pela busca; depois disso ela fica montada e o que foi digitado continua ao trocar de grupo e voltar

#### Scenario: Código de Integrações não carrega
- **WHEN** o código de Integrações não carrega (versão nova publicada, rede)
- **THEN** vale a recuperação de versão nova do app, como nas outras partes carregadas sob demanda (uma recarga da página, com trava contra repetição); se a recarga já foi tentada, só o card de Integrações mostra o erro com "Recarregar a página", e a tela e os rascunhos dos outros grupos continuam; um erro que não é de carregamento (dado inesperado ao desenhar) segue para o tratamento geral do app, que relata e mostra a referência para suporte

#### Scenario: Outra pessoa muda o projeto com a tela aberta
- **WHEN** outra pessoa altera um campo do formulário do projeto enquanto as configurações estão abertas
- **THEN** a tela não acompanha a mudança enquanto aberta (como antes do redesenho); ela aparece ao recarregar a página

#### Scenario: Servidor muda com o editor fora da tela
- **WHEN** no modo mapeado o mapeamento muda no servidor (gravação concluída ou outra pessoa) enquanto o usuário está em outro grupo
- **THEN** ao voltar a Fluxo de trabalho o editor mostra o mapeamento do servidor, e a próxima gravação parte dele, sem desfazer a mudança

### Requirement: Navegação em tela estreita
Em larguras abaixo de 768 px, a navegação de grupos SHALL ficar acima do conteúdo como uma faixa horizontal rolável, com a busca ocupando a largura disponível, e nenhum elemento da página SHALL ultrapassar a largura da tela. Ao abrir a página e ao trocar de grupo, a faixa SHALL rolar o mínimo necessário para mostrar o grupo ativo inteiro. Os links de seção sob o grupo ativo SHALL aparecer só na navegação lateral (768 px ou mais).

#### Scenario: Celular
- **WHEN** a página é aberta numa tela de 390 px de largura
- **THEN** busca, grupos e conteúdo cabem na largura da tela, e os grupos que não cabem são alcançados rolando a faixa na horizontal

#### Scenario: Grupo ativo visível na faixa
- **WHEN** a página é aberta em 390 px já em `#entrega`, ou o grupo muda por link, hash, voltar ou avançar
- **THEN** a faixa rola até o grupo ativo, que fica inteiro na parte visível

### Requirement: Seções preservadas na navegação por grupos
A navegação por grupos SHALL mudar só a apresentação da página: cada seção SHALL manter o mesmo conteúdo, as mesmas ações, endpoints, confirmações, invalidação por seção e atualização em tempo real, e o mesmo gating de administração, incluindo o aviso "Somente administradores podem alterar esta configuração." nas seções que já o exibiam. Membros de Equipe SHALL continuar vendo só o acesso negado, sem navegação nem busca.

#### Scenario: Usuário sem administração em cada grupo
- **WHEN** um usuário com acesso, mas sem papel de administração, percorre os cinco grupos
- **THEN** cada seção exibe os mesmos avisos e esconde ou desabilita os mesmos controles de edição de antes

#### Scenario: Membro de Equipe
- **WHEN** um Membro de Equipe abre as configurações do projeto
- **THEN** a página mostra o acesso negado, sem navegação, busca ou seções
