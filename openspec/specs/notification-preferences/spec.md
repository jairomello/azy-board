# notification-preferences Specification

## Purpose
Permitir que cada usuário ajuste, item a item da régua, quais eventos o notificam, por quais canais e em que momento, respeitando itens obrigatórios definidos pelo administrador e o fuso horário do usuário.

## Requirements

### Requirement: Régua pessoal por item do catálogo

O sistema SHALL exibir, nas preferências do usuário, todos os itens habilitados da régua, agrupados por categoria, com configuração independente por item. Cada item SHALL ter interruptor mestre de notificação in-app, ativação de e-mail e momento do e-mail. Desligar o mestre de um item opcional SHALL suprimir todas as notificações daquele item, inclusive o e-mail.

#### Scenario: Item habilitado no sino e no e-mail
- **WHEN** o usuário habilita um item e ativa o e-mail
- **THEN** novas ocorrências geram registro no sino e entrega por e-mail conforme o momento escolhido

#### Scenario: Item habilitado apenas no sino
- **WHEN** o usuário habilita um item e desativa o e-mail
- **THEN** novas ocorrências geram apenas registro no sino, sem fila de e-mail

#### Scenario: Item desligado por completo
- **WHEN** o usuário desabilita um item opcional no interruptor mestre
- **THEN** novas ocorrências não geram nem registro no sino nem e-mail

#### Scenario: Item não pertence ao catálogo
- **WHEN** uma requisição tenta configurar uma chave de evento inexistente ou desabilitada no tenant
- **THEN** a alteração é rejeitada sem criar preferência órfã

#### Scenario: Preferências são por usuário
- **WHEN** o usuário altera suas preferências
- **THEN** somente as preferências dele são alteradas, sem afetar outros usuários do tenant

### Requirement: Itens obrigatórios definidos pelo administrador

Itens classificados pelo administrador como obrigatórios SHALL permanecer com a notificação in-app ativa para todos os usuários, sem permitir desligamento. O envio por e-mail de um item obrigatório SHALL continuar optativo e configurável pelo usuário. A interface SHALL indicar claramente quais itens são obrigatórios e por que não podem ser desligados.

#### Scenario: Item obrigatório não pode ser desligado no sino
- **WHEN** o usuário tenta desativar o interruptor mestre de um item obrigatório
- **THEN** o controle permanece ativo e a interface explica que o item é obrigatório

#### Scenario: E-mail de item obrigatório é opcional
- **WHEN** o usuário desativa o e-mail de um item obrigatório
- **THEN** o item continua gerando registro no sino, sem envio de e-mail

#### Scenario: Item deixa de ser obrigatório
- **WHEN** o administrador remove a obrigatoriedade de um item
- **THEN** o usuário passa a poder desligá-lo nas próximas edições de preferência

#### Scenario: Usuário novo recebe padrão obrigatório
- **WHEN** um usuário ainda não possui preferências salvas
- **THEN** os itens obrigatórios são aplicados como ativos no sino

### Requirement: Momento do e-mail por item

Para cada item com e-mail ativo, o usuário SHALL escolher entre entrega imediata, boletim diário ou ambos. A escolha de momento SHALL aplicar-se somente ao canal externo; o registro no sino SHALL permanecer imediato. A opção de boletim SHALL depender do e-mail estar ativo para o item.

#### Scenario: Entrega imediata
- **WHEN** o usuário escolhe imediato para um item com e-mail ativo
- **THEN** ocorrências elegíveis entram na fila de envio imediato e não são incluídas no boletim

#### Scenario: Somente boletim
- **WHEN** o usuário escolhe boletim para um item com e-mail ativo
- **THEN** ocorrências elegíveis não geram e-mail imediato e são consideradas na composição do boletim diário

#### Scenario: Ambos os momentos
- **WHEN** o usuário escolhe ambos para um item com e-mail ativo
- **THEN** a ocorrência gera e-mail imediato e também pode aparecer no boletim, sem duplicação dentro do mesmo modo

#### Scenario: Boletim sem e-mail ativo
- **WHEN** o usuário desativa o e-mail de um item configurado para boletim
- **THEN** o item deixa de ser incluído no boletim e a preferência de momento fica inativa

#### Scenario: Sino permanece imediato
- **WHEN** o usuário escolhe somente boletim para um item
- **THEN** o registro no sino é criado no momento do evento, independentemente do boletim

### Requirement: Vigência das preferências

Novos eventos SHALL aplicar as preferências vigentes no instante da ocorrência. Alterações de preferência SHALL NOT retirar entregas imediatas já enfileiradas nem apagar notificações já persistidas. A composição do boletim SHALL aplicar as preferências vigentes no instante de sua geração, de modo que um item desativado antes do boletim não seja incluído.

#### Scenario: Preferência desativada após enfileiramento
- **WHEN** o usuário desativa um item depois que uma entrega imediata já entrou na fila
- **THEN** a entrega já enfileirada não é cancelada retroativamente

#### Scenario: Item desativado antes do boletim
- **WHEN** o usuário desativa um item antes da geração do boletim
- **THEN** as ocorrências daquele item não são incluídas no boletim seguinte

#### Scenario: Preferência alterada durante o dia
- **WHEN** o usuário alterna um item de imediato para boletim no meio do dia
- **THEN** eventos posteriores seguem a nova escolha e eventos anteriores mantêm o que já foi processado

### Requirement: Fuso horário do usuário

O sistema SHALL manter o fuso horário do usuário, com padrão herdado do tenant, e SHALL utilizá-lo para avaliar a janela de horário comercial do envio imediato e o horário local do boletim diário. Fusos inválidos SHALL ser rejeitados. A alteração de fuso SHALL valer a partir do próximo ciclo de avaliação, sem reenviar entregas já concluídas.

#### Scenario: Fuso padrão do tenant
- **WHEN** o usuário nunca definiu fuso
- **THEN** o sistema usa o fuso padrão do tenant para janela comercial e boletim

#### Scenario: Usuário em fuso diferente
- **WHEN** o usuário define um fuso válido diferente do tenant
- **THEN** a janela de envio imediato e o horário do boletim são avaliados no fuso do usuário

#### Scenario: Fuso inválido
- **WHEN** o usuário envia um identificador de fuso inexistente ou malformado
- **THEN** a alteração é rejeitada e o fuso anterior é preservado

#### Scenario: Mudança de fuso no mesmo dia
- **WHEN** o usuário altera o fuso depois que o boletim do dia já foi enviado
- **THEN** nenhum boletim adicional é enviado naquele dia local

### Requirement: Seção de preferências dentro da conta

As preferências SHALL fazer parte de `/account`, em seção ou submenu de conta, e SHALL NOT ser item do menu global. A seção SHALL apresentar a régua agrupada, obrigatoriedade, canais, momento, fuso e retenção, com ações em massa, restaurar padrões e salvar com feedback. Controles SHALL ser acessíveis por teclado e textos em pt-BR, en e es.

#### Scenario: Abrir a seção pela conta
- **WHEN** o usuário acessa a seção de notificações em `/account`
- **THEN** a régua agrupada e os valores atuais são exibidos dentro da própria página de conta

#### Scenario: Sem item de menu global
- **WHEN** o usuário percorre o menu global do produto
- **THEN** não existe item de menu para as preferências de notificação; o acesso é pela conta ou pelo sino

#### Scenario: Módulo desabilitado
- **WHEN** o módulo está desabilitado no tenant
- **THEN** a seção de preferências não é exibida e as demais configurações da conta continuam funcionando

#### Scenario: Ações em massa respeitam obrigatórios
- **WHEN** o usuário usa "ativar todos" ou "desativar todos"
- **THEN** itens obrigatórios permanecem ativos e apenas os opcionais são alterados

#### Scenario: Restaurar padrões
- **WHEN** o usuário aciona restaurar padrões
- **THEN** as preferências voltam aos defaults do tenant, mantendo itens obrigatórios ativos

#### Scenario: Salvar com sucesso
- **WHEN** o usuário salva uma alteração válida
- **THEN** o sistema confirma o sucesso e reflete os novos valores nas próximas ocorrências

#### Scenario: Falha ao salvar
- **WHEN** a persistência falha
- **THEN** o sistema mantém a página utilizável, preserva os valores anteriores e permite nova tentativa

#### Scenario: Acessibilidade e idioma
- **WHEN** o usuário navega por teclado em qualquer idioma suportado
- **THEN** todos os controles são alcançáveis, têm rótulos e textos traduzidos, e o estado é anunciado

### Requirement: Defaults de preferência para novos usuários

O sistema SHALL aplicar defaults por tenant a usuários sem preferências salvas, incluindo o estado inicial de cada item e o momento padrão do e-mail. Os defaults SHALL ser definidos pelo administrador no catálogo e SHALL NOT sobrescrever preferências já salvas quando alterados.

#### Scenario: Primeiro acesso às preferências
- **WHEN** um usuário sem preferências abre a página
- **THEN** os controles refletem os defaults vigentes do tenant para cada item

#### Scenario: Alteração de default pelo administrador
- **WHEN** o administrador muda o default de um item
- **THEN** usuários sem preferência explícita passam a usar o novo default e usuários com escolha salva permanecem inalterados

#### Scenario: Usuário sem e-mail cadastrado
- **WHEN** o usuário não possui e-mail válido
- **THEN** as preferências de e-mail permanecem visíveis, mas o sistema indica que a entrega externa não ocorrerá até haver e-mail válido
