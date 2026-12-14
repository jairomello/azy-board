# notification-assistant Specification

## Purpose
Permitir que o Azy Agent ajude o usuário autenticado a entender as notificações que recebeu e a ajustar suas próprias preferências, com escopo estrito ao usuário, leitura segura e aprovação explícita antes de qualquer alteração.

## Requirements

### Requirement: Escopo estrito ao usuário autenticado

As ferramentas de notificação do Azy Agent SHALL operar apenas sobre o usuário e o tenant autenticados, revalidando identidade, tenant e acesso em cada chamada. O agente SHALL NOT listar, abrir ou alterar notificações, preferências ou dados de outro usuário, nem acessar segredos de e-mail.

#### Scenario: Consulta das próprias notificações
- **WHEN** o usuário pergunta sobre as notificações que recebeu
- **THEN** o agente consulta apenas registros do usuário autenticado no tenant ativo

#### Scenario: Tentativa de acessar outro usuário
- **WHEN** o modelo tenta informar ou inferir o identificador de outro usuário
- **THEN** a ferramenta ignora o alvo, responde com acesso negado e não revela dados

#### Scenario: Acesso cross-tenant
- **WHEN** uma chamada referencia tenant diferente do autenticado
- **THEN** a execução é negada sem qualquer leitura ou efeito

#### Scenario: Segredo de e-mail
- **WHEN** o agente responde sobre configuração de e-mail
- **THEN** não expõe credencial, ciphertext, token OAuth ou detalhe interno do provedor

### Requirement: Consulta e explicação de notificações recebidas

O agente SHALL poder listar, filtrar e abrir notificações do próprio usuário, respeitando paginação, retenção e acesso ao projeto, e SHALL explicar o motivo da notificação e o contexto do evento a partir do snapshot. Quando o usuário não tiver mais acesso ao item, o agente SHALL explicar a indisponibilidade sem revelar conteúdo do card.

#### Scenario: Explicar por que recebeu
- **WHEN** o usuário pergunta por que recebeu uma notificação
- **THEN** o agente informa o motivo (menção, acompanhamento, atribuição, prazo ou outro item da régua), o ator e o contexto do evento

#### Scenario: Listar não lidas
- **WHEN** o usuário pede para ver o que não leu
- **THEN** o agente lista as notificações não lidas dentro da retenção, com resumo e data

#### Scenario: Filtrar por projeto ou período
- **WHEN** o usuário pergunta sobre notificações de um projeto ou intervalo
- **THEN** o agente filtra apenas os registros acessíveis e informa o recorte aplicado

#### Scenario: Detalhe de uma notificação
- **WHEN** o usuário pede detalhes de uma notificação específica
- **THEN** o agente retorna o snapshot seguro e o link para o card quando disponível

#### Scenario: Item excluído ou sem acesso
- **WHEN** a notificação referencia card excluído ou projeto sem acesso atual
- **THEN** o agente informa a indisponibilidade sem expor título, comentário ou metadados do card

#### Scenario: Notificação expurgada
- **WHEN** o usuário pergunta sobre notificação além da retenção
- **THEN** o agente informa que o registro não está mais disponível e explica o prazo configurado

### Requirement: Consulta de preferências e da régua

O agente SHALL poder consultar as preferências efetivas do usuário e o catálogo disponível no tenant, incluindo agrupamento, canais, momento do e-mail, itens obrigatórios e fuso horário. As respostas SHALL refletir os defaults e as escolhas salvas, sem alterar nada.

#### Scenario: Resumo das preferências
- **WHEN** o usuário pergunta como está configurado
- **THEN** o agente resume itens ativos no sino, itens com e-mail, momentos e fuso horário

#### Scenario: Item obrigatório
- **WHEN** o usuário pergunta por que um item não pode ser desligado
- **THEN** o agente explica que o administrador o definiu como obrigatório e que o e-mail continua optativo

#### Scenario: Catálogo do tenant
- **WHEN** o usuário pergunta quais tipos de notificação existem
- **THEN** o agente lista apenas itens habilitados no tenant, agrupados por categoria

#### Scenario: Preferência ainda não salva
- **WHEN** o usuário nunca ajustou um item
- **THEN** o agente informa o valor padrão vigente e distingue de uma escolha explícita

### Requirement: Proposta de alteração com aprovação explícita

O agente SHALL poder propor alterações nas preferências do próprio usuário, apresentando um diff claro com item, valor atual, novo valor e efeito esperado. A alteração SHALL ser aplicada somente após aprovação explícita no fluxo de aprovação do harness, SHALL ser idempotente e SHALL NOT desativar item obrigatório.

#### Scenario: Propor mudança de imediato para boletim
- **WHEN** o usuário pede para reduzir e-mails de atividade de card seguido
- **THEN** o agente apresenta a proposta de mudar o momento para boletim e aguarda aprovação

#### Scenario: Aprovação aplica a mudança
- **WHEN** o usuário aprova a proposta com o mesmo hash e contexto
- **THEN** a preferência é atualizada apenas para o usuário autenticado e o agente confirma o novo valor

#### Scenario: Proposta expirada ou divergente
- **WHEN** o estado muda ou a aprovação expira
- **THEN** a aplicação é recusada e o agente exige nova proposta

#### Scenario: Tentativa de desligar item obrigatório
- **WHEN** o usuário pede para desativar um item obrigatório
- **THEN** o agente explica a restrição, não propõe a desativação e oferece desativar apenas o e-mail

#### Scenario: Alteração de outro usuário
- **WHEN** o modelo tenta propor alteração para outro usuário
- **THEN** a ferramenta rejeita a operação sem revelar preferências de terceiros

#### Scenario: Alteração repetida
- **WHEN** a mesma proposta é aprovada ou reenviada mais de uma vez
- **THEN** o resultado permanece único, sem duplicar preferências ou auditoria

### Requirement: Ajuda contextual a partir das telas de notificação

A interface SHALL oferecer pontos de entrada para o agente no sino, na lista/detalhe de notificação e na página de preferências, levando o contexto da notificação ou do item selecionado. O agente SHALL deixar claro quando está lendo dados e quando está apenas sugerindo uma alteração.

#### Scenario: Ajuda a partir do detalhe
- **WHEN** o usuário abre o agente a partir de uma notificação
- **THEN** o agente inicia com o contexto daquela notificação e pode explicar o motivo

#### Scenario: Ajuda a partir das preferências
- **WHEN** o usuário abre o agente na página de preferências
- **THEN** o agente inicia com o contexto da régua e pode propor ajustes

#### Scenario: Transparência da proposta
- **WHEN** o agente sugere uma alteração
- **THEN** a interface mostra o que será alterado e que nada é aplicado antes da aprovação

#### Scenario: Ajuda sem permissão de escrita
- **WHEN** o usuário pede apenas orientação
- **THEN** o agente responde e oferece o atalho para a página, sem executar mutação

### Requirement: Limites, falhas seguras e auditoria

As ferramentas SHALL respeitar os limites do harness (passos, chamadas, tempo, payload e concorrência), falhar de forma segura e registrar em auditoria a run, o usuário, as ferramentas usadas e as aprovações, sem prompt completo, senha, segredo ou conteúdo sensível desnecessário.

#### Scenario: Limite de chamadas atingido
- **WHEN** o agente excede o limite de consultas em uma run
- **THEN** a run é interrompida com estado explícito e nenhuma alteração é aplicada fora de aprovação

#### Scenario: Ferramenta indisponível
- **WHEN** uma ferramenta de notificação falha
- **THEN** o agente informa que não conseguiu consultar e oferece nova tentativa ou o caminho manual, sem inventar dados

#### Scenario: Auditoria da consulta
- **WHEN** o agente consulta notificações
- **THEN** a auditoria registra a ferramenta e o escopo do usuário, sem copiar o conteúdo integral

#### Scenario: Auditoria da alteração
- **WHEN** uma preferência é alterada com aprovação
- **THEN** a auditoria registra autor, item, valores anterior e novo e o identificador da aprovação

### Requirement: Exposição das mesmas tools via MCP

As ferramentas de notificação SHALL estar disponíveis também pelo MCP quando o módulo estiver habilitado, usando o Owner da API Key ou do grant OAuth sem aceitar identificador de usuário. Leitura SHALL respeitar o `projectScope`. Alteração SHALL exigir prévia com diff/token e aplicação com token válido, de uso único e vinculado a usuário, tenant e hash.

#### Scenario: MCP lista as tools
- **WHEN** um agente MCP autorizado consulta o catálogo com o módulo habilitado
- **THEN** as tools de leitura e de alteração de preferências aparecem com seus schemas

#### Scenario: MCP lê notificações do Owner
- **WHEN** o agente chama a listagem pelo MCP
- **THEN** recebe apenas notificações do Owner, no tenant ativo e dentro do `projectScope` da chave

#### Scenario: Prévia de alteração
- **WHEN** o agente solicita alterar uma preferência
- **THEN** recebe o diff, o efeito esperado e um token de confirmação com validade curta, sem alterar nada

#### Scenario: Aplicação com confirmação
- **WHEN** o agente aplica a alteração com o token válido
- **THEN** a preferência é atualizada uma única vez para o Owner e o token deixa de funcionar

#### Scenario: Token expirado ou divergente
- **WHEN** o token expira, já foi usado ou o estado/hash mudou
- **THEN** a aplicação é recusada e uma nova prévia é exigida

#### Scenario: Módulo desabilitado no MCP
- **WHEN** o módulo está desabilitado no tenant
- **THEN** as tools não aparecem no catálogo e a chamada direta é tratada como ferramenta desconhecida

#### Scenario: Tentativa de outro usuário ou tenant
- **WHEN** o agente tenta acessar notificações ou preferências de outro usuário ou tenant
- **THEN** a operação é negada sem revelar dados
