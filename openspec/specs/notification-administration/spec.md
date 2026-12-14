# notification-administration Specification

## Purpose
Permitir que administradores do tenant configurem o catálogo de eventos, itens obrigatórios, conta de e-mail, parâmetros da fila, retenção/expurgo e acompanhem a operação do módulo com segurança e auditoria.

## Requirements

### Requirement: Catálogo administrativo de eventos

O sistema SHALL manter um catálogo versionado de eventos notificáveis definidos pela aplicação, agrupados por categoria, com chave estável, descrição, canais suportados, momento padrão e classificação de obrigatoriedade. O administrador SHALL poder habilitar ou desabilitar itens e marcar itens como obrigatórios, mas SHALL NOT criar tipos arbitrários nem remover itens exigidos pela aplicação. Alterações SHALL valer para novas ocorrências.

#### Scenario: Catálogo exibido por grupo
- **WHEN** o administrador abre a administração de notificações
- **THEN** vê todos os itens da régua agrupados por categoria, com estado, canais e obrigatoriedade

#### Scenario: Desabilitar item no tenant
- **WHEN** o administrador desabilita um item opcional
- **THEN** o item deixa de gerar notificações no tenant e não aparece como configurável nas preferências

#### Scenario: Marcar item como obrigatório
- **WHEN** o administrador marca um item como obrigatório
- **THEN** o item passa a forçar a notificação in-app para todos os usuários, mantendo o e-mail optativo

#### Scenario: Tentativa de criar item arbitrário
- **WHEN** uma requisição tenta inserir um tipo de evento fora do catálogo da aplicação
- **THEN** a operação é rejeitada e o catálogo permanece inalterado

#### Scenario: Item exigido pela aplicação
- **WHEN** o administrador tenta remover ou desabilitar um item marcado como exigido
- **THEN** a operação é recusada com explicação, sem afetar as notificações existentes

#### Scenario: Alteração vale apenas para novos eventos
- **WHEN** o administrador altera um item do catálogo
- **THEN** notificações já persistidas e entregas já enfileiradas permanecem como estavam

### Requirement: Configuração da conta de e-mail

O administrador SHALL configurar a conta de envio do tenant escolhendo SMTP ou Microsoft Graph, informando remetente, nome de exibição, resposta e credenciais. Segredos SHALL ser armazenados cifrados, nunca retornados em claro e mascarados nas consultas. A ativação SHALL exigir teste de conexão bem-sucedido e apenas um provedor SHALL ficar ativo por tenant.

#### Scenario: Salvar configuração SMTP
- **WHEN** o administrador informa dados válidos de SMTP e testa com sucesso
- **THEN** a configuração é persistida com segredo cifrado e fica disponível para ativação

#### Scenario: Salvar configuração Microsoft Graph
- **WHEN** o administrador informa tenant, client id, segredo e caixa remetente e testa com sucesso
- **THEN** a configuração é persistida com segredo cifrado e fica disponível para ativação

#### Scenario: Consultar configuração
- **WHEN** o administrador consulta a configuração
- **THEN** a resposta mostra provedor, remetente, estado e segredo mascarado, sem credencial recuperável

#### Scenario: Teste antes de ativar
- **WHEN** o administrador tenta ativar uma configuração sem teste válido
- **THEN** a ativação é recusada e o estado anterior é preservado

#### Scenario: Enviar e-mail de teste
- **WHEN** o administrador solicita um e-mail de teste
- **THEN** o sistema envia para o endereço informado usando a configuração e exibe o resultado sem revelar o segredo

#### Scenario: Troca de provedor ativo
- **WHEN** o administrador ativa outro provedor válido
- **THEN** ele passa a ser o único ativo e novas entregas o utilizam

### Requirement: Parâmetros operacionais do tenant

O administrador SHALL configurar intervalo da fila, tentativas máximas, tamanho do lote, janela de horário comercial, horário do boletim, retenção de notificações, frequência de expurgo e fuso padrão do tenant. Valores SHALL ser validados dentro de faixas seguras e SHALL ter defaults documentados quando não configurados. O intervalo padrão da fila SHALL ser de 5 minutos.

#### Scenario: Intervalo padrão de 5 minutos
- **WHEN** o tenant nunca configurou o intervalo da fila
- **THEN** as rodadas de envio imediato usam 5 minutos por padrão

#### Scenario: Intervalo da fila
- **WHEN** o administrador define um intervalo válido em minutos
- **THEN** as rodadas de envio imediato passam a usar o novo intervalo

#### Scenario: Tentativas máximas
- **WHEN** o administrador define o limite de tentativas
- **THEN** novas entregas passam a ir para dead-letter ao atingir esse limite

#### Scenario: Janela comercial
- **WHEN** o administrador define dias e horários da janela
- **THEN** o envio imediato respeita a janela no fuso de cada usuário

#### Scenario: Horário do boletim
- **WHEN** o administrador define o horário do boletim
- **THEN** o boletim é gerado nesse horário local de cada usuário

#### Scenario: Retenção de notificações
- **WHEN** o administrador define a retenção em dias
- **THEN** o expurgo passa a remover notificações além desse prazo e as telas do usuário refletem o novo prazo

#### Scenario: Valor fora da faixa
- **WHEN** o administrador informa valor inválido ou fora da faixa permitida
- **THEN** a alteração é rejeitada com mensagem de validação e o valor anterior é mantido

#### Scenario: Defaults sem configuração
- **WHEN** o tenant nunca configurou parâmetros
- **THEN** o sistema opera com os defaults documentados sem erro

### Requirement: Expurgo periódico de notificações e entregas

O sistema SHALL executar expurgo periódico, no intervalo configurado, removendo em lotes as notificações além da retenção e os registros de entrega concluídos ou mortos além do prazo de retenção operacional. Entregas pendentes ou em processamento SHALL NOT ser expurgadas. O expurgo SHALL ser idempotente, tolerante a reinício e registrado para observabilidade.

#### Scenario: Expurgo remove notificações antigas
- **WHEN** o ciclo de expurgo executa e existem notificações além da retenção
- **THEN** elas são removidas em lotes, lidas ou não, sem afetar as dentro do prazo

#### Scenario: Entregas pendentes preservadas
- **WHEN** o expurgo executa com entregas pendentes ou em processamento
- **THEN** essas entregas permanecem na fila e não são removidas

#### Scenario: Expurgo em lotes
- **WHEN** existe grande volume de registros expirados
- **THEN** a remoção ocorre em lotes com limite por ciclo, sem bloquear a aplicação

#### Scenario: Reinício durante o expurgo
- **WHEN** o processo reinicia no meio do expurgo
- **THEN** o próximo ciclo retoma a remoção de forma idempotente, sem erro por registros já removidos

#### Scenario: Resultado do expurgo
- **WHEN** o ciclo termina
- **THEN** data, quantidade removida e eventuais falhas ficam disponíveis ao administrador

### Requirement: Autorização e auditoria administrativa

Todas as operações administrativas de notificação SHALL exigir perfil ADMIN ou ROOT no tenant, validar o tenant em toda leitura e escrita e registrar alterações relevantes em auditoria. Segredos SHALL NOT aparecer em respostas, logs, telemetria ou histórico de auditoria.

#### Scenario: ADMIN configura o módulo
- **WHEN** um usuário ADMIN do tenant altera catálogo, e-mail ou parâmetros
- **THEN** a operação é autorizada, aplicada ao tenant correto e registrada em auditoria

#### Scenario: MEMBER tenta configurar
- **WHEN** um usuário sem perfil administrativo tenta ler ou alterar configurações
- **THEN** a API responde com acesso negado e não revela configuração ou segredo

#### Scenario: Tentativa cross-tenant
- **WHEN** uma requisição tenta alterar configurações de outro tenant
- **THEN** a operação é negada sem efeito e sem vazamento de dados

#### Scenario: Auditoria sem segredo
- **WHEN** uma alteração de credencial é auditada
- **THEN** o registro identifica quem alterou e quando, sem armazenar o segredo ou seu ciphertext

### Requirement: Interface administrativa de notificações

O sistema SHALL disponibilizar uma área administrativa com seções de catálogo, conta de e-mail, parâmetros operacionais e status da fila, acessível apenas a perfis autorizados e com textos em pt-BR, en e es. A interface SHALL indicar estados de configuração incompleta, pausa por falha e ações disponíveis, com acessibilidade por teclado.

#### Scenario: Acesso pela área administrativa
- **WHEN** um administrador autorizado acessa a área administrativa
- **THEN** vê as seções de catálogo, e-mail, operação e status com os valores atuais

#### Scenario: Configuração incompleta
- **WHEN** o e-mail do tenant ainda não foi configurado ou validado
- **THEN** a interface indica que o envio externo está inativo e orienta a configuração

#### Scenario: Pausa por falha de provedor
- **WHEN** a fila está pausada por credencial inválida
- **THEN** a interface exibe o estado, o motivo sanitizado e a ação de corrigir a configuração

#### Scenario: Acessibilidade e idioma
- **WHEN** o administrador navega por teclado em qualquer idioma suportado
- **THEN** todas as seções e ações são alcançáveis, rotuladas e traduzidas

### Requirement: Alerta operacional ao administrador do tenant

Quando a rotina de notificações declarar erro persistente, o sistema SHALL notificar todos os usuários ADMIN e ROOT do tenant por notificação in-app obrigatória e por e-mail. O alerta SHALL ignorar preferências pessoais de notificação, SHALL ser único por incidente com cooldown mínimo de 60 minutos e SHALL incluir estado, horário, causa sanitizada e ação recomendada. O alerta SHALL ser emitido mesmo que a fila de e-mail esteja pausada.

#### Scenario: Alerta chega ao ADMIN e ROOT
- **WHEN** um incidente persistente é aberto
- **THEN** todos os ADMIN e ROOT do tenant recebem notificação in-app obrigatória e tentativa de e-mail

#### Scenario: Preferência pessoal não suprime alerta
- **WHEN** o administrador desativou notificações ou e-mail para itens comuns
- **THEN** o alerta operacional continua sendo entregue no sino e tentado por e-mail

#### Scenario: Fila de e-mail pausada
- **WHEN** o incidente é uma pausa da própria fila de e-mail
- **THEN** o alerta in-app é criado imediatamente e o e-mail é tentado sem depender da fila pausada

#### Scenario: Cooldown do incidente
- **WHEN** o mesmo incidente continua aberto após o primeiro alerta
- **THEN** nenhum novo alerta é emitido antes de 60 minutos e o estado permanece visível na administração

#### Scenario: Aviso de recuperação
- **WHEN** o incidente é resolvido
- **THEN** ADMIN e ROOT recebem um aviso de recuperação com o horário da normalização

#### Scenario: Administrador sem acesso ao módulo
- **WHEN** um usuário não é ADMIN nem ROOT
- **THEN** não recebe o alerta operacional nem consegue consultar o incidente

### Requirement: Visibilidade do incidente na administração

A área administrativa SHALL exibir incidentes abertos e resolvidos, com contador de falhas consecutivas, causa sanitizada, horário de abertura, último alerta e ações de correção e reprocessamento. O histórico SHALL ser tenant-scoped e acessível apenas a ADMIN/ROOT.

#### Scenario: Incidente aberto em destaque
- **WHEN** existe incidente aberto no tenant
- **THEN** a administração exibe destaque com estado, causa, horário e ação recomendada

#### Scenario: Histórico de incidentes
- **WHEN** o administrador consulta o histórico
- **THEN** vê incidentes abertos e resolvidos do tenant com datas e resultados

#### Scenario: Correção e reprocessamento
- **WHEN** o administrador corrige a credencial e solicita reprocessamento
- **THEN** a fila é retomada, o incidente pode ser resolvido e as entregas pendentes voltam a ser processadas

#### Scenario: Isolamento entre tenants
- **WHEN** um administrador tenta consultar incidente de outro tenant
- **THEN** a operação é negada sem revelar estado, causa ou horários
