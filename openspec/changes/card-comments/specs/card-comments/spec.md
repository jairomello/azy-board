# Spec Delta

## Purpose

Permitir uma discussão estilo rede social na descrição de um card, com comentários em texto simples, menções a membros do projeto, respostas em thread, curtidas e notificações, preservando isolamento por tenant/projeto e permissões.

## ADDED Requirements

### Requirement: Publicação de comentários em texto simples

O sistema SHALL permitir que usuários com papel MEMBER ou ADMIN em um card acessível publiquem comentários em texto simples, com quebras de linha preservadas e sem imagens, anexos, links formatados ou editor rico. Comentários SHALL ser salvos imediatamente, de forma independente do botão Salvar alterações do card.

#### Scenario: Membro publica comentário
- **WHEN** um membro com acesso de escrita envia um comentário não vazio em um card existente e não arquivado
- **THEN** o comentário é persistido com tenant, projeto, item, autor e instante de criação e aparece na seção de comentários sem fechar a modal

#### Scenario: Rascunho da descrição não interfere no comentário
- **WHEN** o usuário está com uma descrição editada e não salva e publica um comentário
- **THEN** o comentário é salvo imediatamente e o rascunho da descrição permanece intacto, sem exigir o botão Salvar do card

#### Scenario: Comentário vazio ou excessivo é rejeitado
- **WHEN** o usuário tenta enviar comentário vazio, apenas com espaços ou acima do limite de 2000 caracteres
- **THEN** a operação é rejeitada com erro acionável e nada é persistido

#### Scenario: Texto não é interpretado como HTML
- **WHEN** o usuário publica texto contendo marcação HTML ou script
- **THEN** o conteúdo é exibido e armazenado como texto literal, sem executar ou renderizar a marcação

#### Scenario: Card arquivado é somente leitura
- **WHEN** o usuário tenta publicar, editar, excluir ou curtir em card arquivado
- **THEN** a API rejeita a escrita e a interface oferece apenas leitura dos comentários existentes

#### Scenario: Card ainda não salvo
- **WHEN** a `ItemModal` está em modo de criação de um card novo
- **THEN** a seção de comentários não é exibida até o card ser salvo

### Requirement: Menções a membros do projeto

O sistema SHALL permitir mencionar membros do projeto no corpo do comentário por meio de tokens de menção com identidade estável de usuário. A API SHALL validar que toda menção referencia um membro vigente do projeto; menções exibem o nome do membro e o alvo recebe notificação de menção.

#### Scenario: Seletor de menções filtra membros
- **WHEN** o usuário digita `@` no compositor
- **THEN** a interface lista membros do projeto elegíveis filtráveis por nome, excluindo o próprio autor, com seleção por teclado ou clique

#### Scenario: Menção válida é persistida e notifica
- **WHEN** um membro publica um comentário mencionando outro membro do projeto
- **THEN** a menção é armazenada com o id do usuário, renderizada destacada no comentário e gera o evento de notificação de menção para o citado

#### Scenario: Menção a usuário sem acesso é rejeitada
- **WHEN** um comentário referencia um usuário que não é membro do projeto no tenant
- **THEN** a API rejeita a operação com erro de validação e não persiste o comentário

#### Scenario: Menção repetida não duplica notificação
- **WHEN** o mesmo membro é mencionado mais de uma vez no mesmo comentário
- **THEN** ele recebe no máximo uma notificação de menção para aquele comentário

#### Scenario: Edição adiciona nova menção
- **WHEN** o autor edita um comentário e adiciona a menção de um membro que não estava citado antes
- **THEN** apenas o membro recém-mencionado recebe nova notificação de menção; menções já existentes não são notificadas novamente

### Requirement: Respostas em thread

O sistema SHALL permitir responder a qualquer comentário, mantendo somente uma camada de respostas: toda resposta pertence a um comentário raiz e as respostas de uma resposta são agrupadas no mesmo thread do raiz. A listagem SHALL ordenar comentários raiz do mais recente para o mais antigo e respostas dentro de cada thread do mais antigo para o mais recente. Respostas SHALL começar fechadas e ser carregadas sob demanda ao expandir o thread.

#### Scenario: Responder a um comentário raiz
- **WHEN** um membro responde a um comentário raiz
- **THEN** a resposta é exibida indentada sob o raiz, sem criar um novo comentário raiz

#### Scenario: Responder a uma resposta
- **WHEN** um membro responde a uma resposta existente
- **THEN** a nova resposta é associada ao comentário raiz daquele thread e exibida entre as respostas do mesmo raiz

#### Scenario: Respostas fechadas por padrão
- **WHEN** a lista de comentários raiz é renderizada
- **THEN** as respostas de cada raiz aparecem recolhidas atrás de um controle com a quantidade de respostas, sem carregar o conteúdo delas

#### Scenario: Expandir thread carrega respostas
- **WHEN** o usuário aciona o controle de respostas de um comentário raiz
- **THEN** a interface carrega as respostas daquele raiz sob demanda e as exibe indentadas, com estado de carregamento e erro com nova tentativa

#### Scenario: Enviar resposta atualiza o thread
- **WHEN** o autor envia uma nova resposta a um comentário raiz
- **THEN** o thread é aberto, a nova resposta aparece na lista e a contagem de respostas e o resumo são atualizados

#### Scenario: Pai inexistente ou de outro card
- **WHEN** a API recebe `parentId` de um comentário inexistente, excluído ou pertencente a outro item, projeto ou tenant
- **THEN** a operação é rejeitada sem revelar dados e nada é persistido

### Requirement: Curtidas em comentários

O sistema SHALL permitir que usuários com papel MEMBER ou ADMIN curtam e descurtam qualquer comentário do card, incluindo respostas, no máximo uma vez por usuário e comentário. A API SHALL retornar a contagem total de curtidas e se o usuário atual curtiu aquele comentário, sem gerar notificação de curtida.

#### Scenario: Curtir e descurtir
- **WHEN** um membro curte um comentário e depois aciona descurtir
- **THEN** a contagem aumenta em um e depois diminui em um, e o estado curtiu do usuário acompanha cada operação

#### Scenario: Curtida repetida é idempotente
- **WHEN** o mesmo usuário tenta curtir novamente um comentário já curtido ou descurtir um comentário não curtido
- **THEN** o estado final permanece inalterado e não há erro nem duplicação de registro

#### Scenario: Curtida de um usuário não afeta o estado de outro
- **WHEN** outro usuário membro abre o mesmo card
- **THEN** ele vê a contagem total atualizada, mas seu próprio estado curtiu reflete apenas a ação dele

#### Scenario: Leitor não curte
- **WHEN** um usuário com papel VIEWER consulta os comentários
- **THEN** ele vê a contagem de curtidas, mas não recebe controle para curtir e a API rejeita a tentativa

### Requirement: Edição e exclusão de comentários com permissão

O sistema SHALL permitir que o autor edite o texto do próprio comentário e o exclua, e que um ADMIN exclua qualquer comentário. Editar SHALL revalidar as menções e atualizar o instante de edição; excluir um comentário raiz SHALL excluir suas respostas e as curtidas associadas. Demais usuários SHALL receber 403 Forbidden.

#### Scenario: Autor edita seu comentário
- **WHEN** o autor altera o texto do próprio comentário e salva
- **THEN** o texto atualizado e o instante de edição são persistidos, a autoria original é preservada e a UI reflete a mudança sem recarregar

#### Scenario: Outro usuário tenta editar
- **WHEN** um membro que não é autor tenta editar um comentário
- **THEN** a API rejeita a operação com 403 Forbidden e o comentário permanece inalterado

#### Scenario: Autor exclui próprio comentário
- **WHEN** o autor exclui seu comentário
- **THEN** o comentário deixa de aparecer para todos os usuários

#### Scenario: ADMIN exclui comentário de terceiro
- **WHEN** um ADMIN exclui um comentário de outro usuário
- **THEN** a exclusão é aceita e o comentário deixa de aparecer

#### Scenario: Exclusão de raiz remove respostas
- **WHEN** um comentário raiz com respostas e curtidas é excluído
- **THEN** suas respostas e todas as curtidas do thread são removidas junto, sem deixar respostas órfãs

### Requirement: Notificações de comentário e acompanhamento

Ao criar um comentário, o sistema SHALL capturar na mesma transação os eventos notificáveis de menção e de novo comentário em card seguido, respeitando preferências, acesso atual ao projeto e a exclusão do próprio autor. Um membro mencionado que também segue o card SHALL receber apenas a notificação de menção para aquele comentário.

#### Scenario: Seguidor é notificado com autor e resumo
- **WHEN** um comentário é publicado em card seguido por um usuário que não é o autor nem foi mencionado
- **THEN** a notificação de acompanhamento inclui o autor e um resumo do comentário, conforme a preferência do usuário para esse evento

#### Scenario: Seguidor mencionado recebe uma única notificação
- **WHEN** um seguidor do card é mencionado no mesmo comentário
- **THEN** ele recebe apenas a notificação de menção, sem notificação duplicada de acompanhamento

#### Scenario: Seguidor sem preferência ativa
- **WHEN** o seguidor desativou a preferência de comentário em card seguido
- **THEN** ele não recebe notificação de acompanhamento daquele comentário

#### Scenario: Autor não é notificado da própria ação
- **WHEN** o autor do comentário segue o card ou tenta mencionar a si mesmo
- **THEN** ele não recebe notificação decorrente dessa ação

#### Scenario: Falha na captura bloqueia o comentário
- **WHEN** a gravação do evento notificável falha durante a criação do comentário
- **THEN** o comentário não é confirmado e nenhum evento fantasma é persistido

### Requirement: Leitura paginada e isolamento de comentários

O sistema SHALL expor a listagem de comentários raiz de um card a usuários com papel VIEWER ou superior, paginada e acompanhada do resumo quantitativo total do item. As respostas SHALL ser lidas em endpoint próprio, sob demanda, e cada raiz SHALL informar a quantidade de respostas. Toda operação SHALL filtrar por tenant, projeto, item e membership.

#### Scenario: Listar comentários de um card
- **WHEN** um usuário com acesso consulta os comentários de um card
- **THEN** a API retorna as threads raiz da mais recente para a mais antiga, com autor, contagem de respostas, contagem de curtidas, estado curtiu do solicitante e o resumo total do item

#### Scenario: Listar respostas de um thread
- **WHEN** o usuário expande um comentário raiz
- **THEN** a API retorna as respostas daquele raiz em ordem cronológica ascendente, paginadas, com autor, curtidas e estado curtiu do solicitante

#### Scenario: Carregar mais comentários
- **WHEN** existem mais threads raiz do que as carregadas na tela
- **THEN** a interface oferece carregar mais e acrescenta as próximas threads sob demanda, sem duplicar as já exibidas

#### Scenario: Resumo independe da página carregada
- **WHEN** a API retorna apenas a primeira página de comentários raiz
- **THEN** o resumo reflete todos os comentários, respostas e curtidas do item, não apenas os carregados

#### Scenario: Isolamento entre tenants e projetos
- **WHEN** um usuário tenta listar, criar, editar, excluir ou curtir comentários de item de outro tenant ou projeto sem acesso
- **THEN** a API rejeita sem revelar a existência do item ou dos comentários

#### Scenario: Comentários de card excluído
- **WHEN** um card é excluído
- **THEN** seus comentários e curtidas são removidos junto com o item, sem registros órfãos

### Requirement: Resumo quantitativo abaixo da descrição

O sistema SHALL exibir imediatamente abaixo da descrição do card, para todo card salvo, um resumo quantitativo com total de comentários (incluindo respostas), total de respostas quando houver e total de curtidas, independentemente de quantos itens foram carregados na lista. O resumo SHALL ser atualizado após criar, responder, excluir ou curtir/descurtir um comentário.

#### Scenario: Resumo em card com discussão
- **WHEN** um usuário abre um card salvo que possui comentários, respostas e curtidas
- **THEN** o resumo logo abaixo da descrição exibe as contagens totais do item, incluindo respostas e curtidas de todos os comentários

#### Scenario: Resumo em card sem comentários
- **WHEN** um usuário abre um card salvo sem comentários
- **THEN** o resumo exibe contagem zero de comentários e curtidas sem ocultar a seção

#### Scenario: Resumo reflete apenas carregamento parcial
- **WHEN** a lista exibe somente os 3 primeiros comentários raiz de um card com mais comentários
- **THEN** o resumo continua exibindo os totais completos do item

#### Scenario: Resumo atualizado após interação
- **WHEN** o usuário publica, responde, exclui ou curte/descurte um comentário
- **THEN** as contagens do resumo são atualizadas na interface sem recarregar a modal

### Requirement: Visualização compacta e expansão progressiva

A seção SHALL ocupar espaço limitado na área Detalhes por padrão: a lista carrega no máximo 3 comentários raiz, o conteúdo tem altura compacta com **Ver mais** para ampliar no local e **Ver menos** para recolher, e comentários longos exibem apenas o trecho inicial com **Ver mais**/**Ver menos**. Essas ações SHALL aparecer somente quando o conteúdo exceder o limite correspondente.

#### Scenario: Carga inicial limitada a três raízes
- **WHEN** o usuário abre um card com mais de três comentários raiz
- **THEN** a seção carrega e exibe no máximo os 3 primeiros comentários raiz e oferece a ação Ver mais comentários

#### Scenario: Carregar mais comentários sob demanda
- **WHEN** o usuário aciona Ver mais comentários
- **THEN** a interface solicita a próxima página e acrescenta os próximos comentários raiz sem duplicar os já exibidos, mantendo a ação enquanto houver mais

#### Scenario: Área compacta ampliada no local
- **WHEN** o conteúdo carregado excede a altura compacta da seção
- **THEN** a interface limita a área visível e exibe Ver mais; ao acionar, a seção se amplia no próprio local e passa a exibir Ver menos

#### Scenario: Conteúdo que cabe não mostra ampliar
- **WHEN** os comentários carregados cabem na altura compacta
- **THEN** a ação de ampliar a seção não é exibida

#### Scenario: Comentário longo truncado
- **WHEN** o texto de um comentário raiz ou resposta excede o trecho inicial exibido
- **THEN** a interface mostra apenas a parte inicial com Ver mais; ao acionar, exibe o texto completo com Ver menos, e comentários que cabem não exibem essa ação

#### Scenario: Truncamento reavaliado após edição
- **WHEN** o autor edita um comentário alterando o tamanho do texto
- **THEN** a interface reavalia se o texto excede o trecho inicial e ajusta a presença das ações Ver mais/Ver menos

#### Scenario: Modal mantém altura fixa
- **WHEN** a área de comentários é ampliada, recolhida ou um comentário longo é expandido
- **THEN** a altura da ItemModal permanece inalterada e apenas o miolo da modal rola verticalmente

### Requirement: Apresentação e interação de comentários na modal

A interface SHALL exibir a seção Comentários na área Detalhes da `ItemModal`, imediatamente abaixo da descrição, com estados de carregamento, vazio e erro, avatar, nome, tempo relativo e ações de curtir, responder, editar e excluir conforme permissão. A seção SHALL ser internacionalizada em PT-BR, EN e ES e acessível por teclado e leitores de tela.

#### Scenario: Seção aparece abaixo da descrição
- **WHEN** o usuário abre um card existente na área Detalhes
- **THEN** o resumo quantitativo e a seção Comentários aparecem logo após o bloco da descrição, mantendo a altura fixa e a rolagem interna da modal

#### Scenario: Estado vazio e carregando
- **WHEN** o card não tem comentários ou a listagem ainda está carregando
- **THEN** a interface exibe estado vazio acionável para quem pode comentar ou indicador de carregamento, sem quebrar o layout

#### Scenario: Controles respeitam permissão
- **WHEN** o usuário é VIEWER ou não é autor de um comentário
- **THEN** a interface oculta o compositor e as ações que ele não pode executar, mantendo leitura de comentários e curtidas

#### Scenario: Curtida otimista com reversão
- **WHEN** o usuário curte ou descurte e a chamada à API falha
- **THEN** a contagem volta ao estado anterior e o erro é informado sem perder o comentário exibido

#### Scenario: Interface em outro idioma
- **WHEN** o idioma ativo é alterado entre PT-BR, EN e ES
- **THEN** todos os textos de produto da seção de comentários são exibidos no idioma selecionado, preservando o conteúdo escrito pelo usuário

### Requirement: Comentários separados da auditoria e do diário

O sistema SHALL manter comentários em domínio próprio, sem criar ou alterar registros da auditoria automática ou do diário de trabalho. Publicar, editar, excluir ou curtir um comentário NÃO SHALL incrementar a contagem de eventos desses painéis.

#### Scenario: Comentário não gera log automático
- **WHEN** um usuário publica um comentário em um card
- **THEN** nenhum registro é criado em `item_logs` e o painel Auditoria de alterações permanece inalterado

#### Scenario: Diário de trabalho permanece independente
- **WHEN** um usuário abre a área Histórico de um card com comentários
- **THEN** os painéis de auditoria e de diário de trabalho exibem apenas seus dados próprios, sem comentários misturados
