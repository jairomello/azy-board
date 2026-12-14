# notification-delivery Specification

## Purpose
Capturar eventos notificáveis de forma durável, expandir destinatários com deduplicação, entregar e-mails por fila com retry e boletim diário, e abstrair provedores de e-mail com segurança e observabilidade.

## Requirements

### Requirement: Captura transacional de eventos notificáveis

Toda mutação que origina notificação SHALL gravar, na mesma transação da mutação, um registro durável de evento notificável com tenant, projeto, tipo do catálogo, ator, referência do item, resumo e chave de idempotência. Se a gravação falhar, a mutação SHALL falhar, sem evento fantasma. A expansão para destinatários SHALL ocorrer após o commit, de forma assíncrona e idempotente.

#### Scenario: Mutação confirmada gera evento notificável
- **WHEN** uma movimentação de card ou comentário é confirmada
- **THEN** o evento notificável existe com o mesmo commit da mutação e referencia o tenant, projeto e item corretos

#### Scenario: Rollback não deixa evento órfão
- **WHEN** a mutação é revertida após preparar a notificação
- **THEN** nenhum evento notificável é persistido e nenhum destinatário é notificado

#### Scenario: Reprocessamento do mesmo evento
- **WHEN** a expansão do evento é executada mais de uma vez
- **THEN** a chave de idempotência impede destinatários, registros e entregas duplicados

#### Scenario: Falha de captura bloqueia mutação
- **WHEN** a gravação do evento notificável falha durante a transação
- **THEN** a mutação não é confirmada e o erro é reportado, preservando a consistência

### Requirement: Expansão de destinatários com preferências

Após o commit, o sistema SHALL resolver os destinatários aplicando acesso atual ao projeto, preferências vigentes, itens obrigatórios e regras de acompanhamento, e SHALL criar o registro in-app e as entregas externas elegíveis por destinatário. Usuário sem acesso ao projeto, ator da própria ação e destinatário sem e-mail válido SHALL ser tratados sem interromper os demais.

#### Scenario: Destinatários elegíveis
- **WHEN** um evento é expandido
- **THEN** cada usuário elegível recebe no máximo um registro in-app e as entregas externas compatíveis com sua preferência

#### Scenario: Ator não é notificado da própria ação
- **WHEN** o usuário que executou a ação também seria destinatário
- **THEN** ele é excluído daquela ocorrência, salvo menção explícita a ele mesmo

#### Scenario: Destinatário sem e-mail válido
- **WHEN** o destinatário não possui e-mail válido
- **THEN** o registro in-app é criado e a entrega externa é omitida com motivo registrado, sem falhar o evento

#### Scenario: Ausência de destinatários
- **WHEN** nenhum usuário atende às regras do evento
- **THEN** o evento é encerrado sem criar entregas e sem erro

### Requirement: Fila persistida de entregas externas

As entregas por e-mail SHALL ser persistidas em fila com status, tentativas, próxima tentativa, lease e chave única por destinatário, evento e modo. A fila SHALL sobreviver a reinícios, SHALL ser reivindicável por no máximo um processo por vez e SHALL NOT exigir Redis no perfil SIMPLE.

#### Scenario: Entrega sobrevive a reinício
- **WHEN** o processo reinicia com entregas pendentes
- **THEN** as entregas permanecem na fila e são retomadas após o reinício

#### Scenario: Duas APIs disputam a mesma entrega
- **WHEN** duas instâncias tentam processar a mesma entrega
- **THEN** apenas uma obtém o lease e envia, sem duplicar o e-mail

#### Scenario: Entrega já confirmada não reenvia
- **WHEN** a entrega foi marcada como enviada e o processo cai antes de registrar outro estado
- **THEN** uma nova tentativa não reenvia a mensagem já confirmada

#### Scenario: Operação sem serviço externo
- **WHEN** a instalação opera no perfil SIMPLE
- **THEN** a fila e o lease funcionam apenas com o banco local, sem dependência de Redis ou Valkey

### Requirement: Rodadas de disparo em horário comercial

O dispatcher SHALL processar a fila em rodadas no intervalo configurado pelo administrador, dentro da janela de horário comercial do tenant avaliada no fuso do usuário. Entregas geradas fora da janela SHALL aguardar a próxima janela. A rodada SHALL limitar o lote, processar entregas vencidas e registrar o resultado de cada envio.

#### Scenario: Entrega dentro da janela
- **WHEN** chega o intervalo da rodada e o usuário está dentro da janela comercial
- **THEN** as entregas vencidas elegíveis são processadas na rodada

#### Scenario: Entrega fora da janela
- **WHEN** uma entrega vence fora da janela comercial do usuário
- **THEN** ela permanece pendente e é processada na próxima janela, sem envio fora do horário

#### Scenario: Lote limitado
- **WHEN** a fila tem mais entregas do que o tamanho do lote configurado
- **THEN** a rodada processa até o limite e as demais permanecem para as rodadas seguintes

#### Scenario: Fila vazia
- **WHEN** a rodada ocorre sem entregas vencidas
- **THEN** nenhum envio é realizado e a rodada é registrada como concluída

### Requirement: Retry com backoff e dead-letter

Falhas transitórias SHALL ser repetidas com backoff exponencial até o limite de tentativas configurado, quando a entrega SHALL ir para dead-letter sem reenvio automático. Erros permanentes, como endereço inválido, SHALL falhar sem consumir tentativas transitórias. Falha de autenticação ou configuração do provedor SHALL pausar a fila sem consumir tentativas por item até a correção administrativa.

#### Scenario: Falha transitória é repetida
- **WHEN** o provedor retorna erro temporário ou throttling
- **THEN** a entrega é reagendada com backoff e nova tentativa dentro do limite

#### Scenario: Limite de tentativas atingido
- **WHEN** a entrega atinge o número máximo de tentativas
- **THEN** ela é marcada como dead-letter, deixa de ser reprocessada automaticamente e fica visível ao administrador

#### Scenario: Erro permanente
- **WHEN** o endereço é inválido ou a mensagem é rejeitada de forma definitiva
- **THEN** a entrega falha sem repetições inúteis e o motivo é registrado

#### Scenario: Credencial do provedor inválida
- **WHEN** a autenticação do provedor falha de forma global
- **THEN** a fila é pausada, as entregas permanecem pendentes sem consumir tentativas e o administrador é informado

#### Scenario: Reprocessamento manual de dead-letter
- **WHEN** o administrador solicita reprocessar uma entrega em dead-letter
- **THEN** ela volta à fila com nova contagem de tentativas e registro da ação

### Requirement: Boletim diário consolidado

O sistema SHALL gerar um boletim diário por usuário elegível no horário definido pelo administrador, avaliado no fuso do usuário, contendo apenas ocorrências cujos itens estejam configurados para boletim. O boletim SHALL agrupar as ocorrências por projeto e card, limitar a quantidade de itens com atalho para o painel e SHALL NOT ser enviado quando não houver conteúdo elegível.

#### Scenario: Boletim com ocorrências
- **WHEN** chega o horário do boletim e o usuário possui ocorrências elegíveis no dia local
- **THEN** um único e-mail consolidado é enviado, agrupado por projeto e card

#### Scenario: Sem ocorrências elegíveis
- **WHEN** o usuário não possui ocorrências elegíveis para boletim
- **THEN** nenhum e-mail é enviado e o ciclo é registrado como vazio

#### Scenario: Item configurado apenas para imediato
- **WHEN** um item está configurado apenas para entrega imediata
- **THEN** suas ocorrências não aparecem no boletim

#### Scenario: Boletim não duplica no mesmo dia
- **WHEN** o agendador executa mais de uma vez no mesmo dia local do usuário
- **THEN** no máximo um boletim é enviado por usuário naquele dia

#### Scenario: Atraso por indisponibilidade
- **WHEN** o processo está indisponível no horário do boletim e retorna ainda no mesmo dia local
- **THEN** o boletim pendente é enviado na retomada; se o dia local já passou, não é enviado retroativamente

### Requirement: Provedores de e-mail plugáveis

O sistema SHALL suportar SMTP e Microsoft Graph com OAuth app-only na mesma abstração de provedor, permitindo um provedor ativo por tenant. A configuração SHALL incluir identidade de remetente, credencial cifrada, teste de conexão antes da ativação e mascaramento de segredo. Novos provedores SHALL poder ser adicionados sem alterar o contrato de notificação.

#### Scenario: Configurar SMTP
- **WHEN** o administrador informa servidor, porta, segurança e credenciais válidas e testa a conexão
- **THEN** a configuração pode ser ativada e passa a enviar as entregas do tenant

#### Scenario: Configurar Microsoft Graph
- **WHEN** o administrador informa tenant, client id, segredo e caixa remetente válidos e testa a conexão
- **THEN** o provedor obtém token e pode enviar em nome da caixa configurada

#### Scenario: Teste falha
- **WHEN** o teste de conexão falha por credencial, rede ou permissão
- **THEN** a configuração não é ativada e o erro é apresentado sem expor o segredo

#### Scenario: Troca de provedor
- **WHEN** o administrador ativa outro provedor
- **THEN** novas entregas usam o provedor ativo e as já enfileiradas seguem o comportamento definido, sem perda de itens

#### Scenario: Provedor indisponível
- **WHEN** o provedor ativo está indisponível
- **THEN** as entregas permanecem na fila e o sistema não troca de provedor silenciosamente

### Requirement: Templates internacionalizados e seguros

Os e-mails SHALL ser renderizados no idioma do destinatário, com fallback pt-BR, contendo versão texto e HTML, link absoluto para o painel, identificação do remetente e mecanismo de gerenciamento de preferências. Conteúdo originado de usuários SHALL ser escapado, dados sensíveis SHALL NOT ser incluídos e o tamanho da mensagem SHALL ter limite com resumo e atalho para o painel.

#### Scenario: Idioma do destinatário
- **WHEN** o destinatário usa en ou es
- **THEN** assunto e corpo são renderizados no idioma dele, com fallback pt-BR se faltar tradução

#### Scenario: Conteúdo do usuário é escapado
- **WHEN** título ou comentário contém HTML ou script
- **THEN** o e-mail exibe texto seguro, sem executar ou renderizar marcação não confiável

#### Scenario: Link para o painel
- **WHEN** o e-mail é aberto
- **THEN** os links apontam para a URL pública configurada e levam o usuário autenticado ao card ou à lista correta

#### Scenario: Gerenciar preferências pelo e-mail
- **WHEN** o usuário aciona o link de preferências no rodapé
- **THEN** ele chega à página de preferências de notificação com autenticação exigida

#### Scenario: Mensagem acima do limite
- **WHEN** o conteúdo excede o limite de tamanho do provedor
- **THEN** o e-mail é truncado de forma segura com resumo e atalho para o painel, sem falhar o envio

### Requirement: Operação segura em SIMPLE e ADVANCED

O dispatcher de notificações SHALL operar in-process no perfil SIMPLE e SHALL ser seguro com múltiplas instâncias no perfil ADVANCED, usando claim e lease no banco. Nenhuma instância SHALL enviar a mesma entrega duas vezes e o desligamento SHALL liberar ou expirar o lease sem perder itens.

#### Scenario: SIMPLE in-process
- **WHEN** a instalação SIMPLE inicia
- **THEN** o dispatcher roda no próprio processo e processa a fila sem serviços externos

#### Scenario: ADVANCED com várias APIs
- **WHEN** duas ou mais APIs executam o dispatcher
- **THEN** o claim no banco garante que cada entrega seja processada por uma única instância

#### Scenario: Desligamento durante o envio
- **WHEN** a instância é encerrada com lease ativo
- **THEN** o lease expira e a entrega é retomada, sem perda ou envio duplicado confirmado

#### Scenario: Reinício com lease vencido
- **WHEN** uma entrega tem lease vencido após queda do processo
- **THEN** outro processo pode reivindicá-la e concluir o envio

### Requirement: Observabilidade da entrega

O sistema SHALL expor, para administradores autorizados, profundidade e idade da fila, tentativas, dead-letters, pausa por falha de provedor, último boletim e último expurgo. Métricas e logs SHALL ser sanitizados, sem segredo, corpo de e-mail ou conteúdo sensível do card.

#### Scenario: Painel de status da fila
- **WHEN** o administrador abre a administração de notificações
- **THEN** vê pendências, idade da mais antiga, tentativas, dead-letters e estado do provedor

#### Scenario: Dead-letter visível
- **WHEN** uma entrega esgota as tentativas
- **THEN** ela aparece na lista de dead-letters com motivo sanitizado e ação de reprocessar

#### Scenario: Pausa por credencial inválida
- **WHEN** a fila é pausada por falha de autenticação do provedor
- **THEN** o estado é exibido com orientação de correção e sem expor a credencial

#### Scenario: Logs sem dados sensíveis
- **WHEN** uma falha de envio é registrada
- **THEN** o log contém identificadores e motivo técnico, sem segredo, corpo completo ou conteúdo confidencial

#### Scenario: Últimos ciclos
- **WHEN** o administrador consulta o status
- **THEN** vê data e resultado do último boletim e do último expurgo por tenant

### Requirement: Detecção de erro persistente da rotina

O sistema SHALL manter o estado operacional da rotina de notificações e SHALL declarar erro persistente quando ocorrerem três rodadas consecutivas com falha de envio ou quando a fila for pausada por falha de autenticação/configuração do provedor. Falhas transitórias isoladas SHALL NOT declarar erro persistente. O estado SHALL ser idempotente por tenant e tipo de incidente, com abertura, recuperação e cooldown.

#### Scenario: Três rodadas consecutivas falham
- **WHEN** a terceira rodada consecutiva termina com falha de envio
- **THEN** o sistema declara incidente aberto para o tenant e emite o alerta operacional uma única vez

#### Scenario: Pausa por credencial inválida
- **WHEN** a fila é pausada por falha de autenticação ou configuração do provedor
- **THEN** o incidente é declarado imediatamente, sem esperar três rodadas

#### Scenario: Falha isolada não alerta
- **WHEN** uma rodada falha e a seguinte conclui com sucesso
- **THEN** nenhum incidente é aberto e o contador de falhas consecutivas é zerado

#### Scenario: Recuperação do incidente
- **WHEN** uma rodada volta a concluir com sucesso ou a configuração é corrigida
- **THEN** o incidente é marcado como resolvido e um aviso de recuperação é emitido

#### Scenario: Alerta não entra em laço
- **WHEN** o envio do e-mail de alerta também falha
- **THEN** o sistema não cria novos incidentes ou alertas por causa dessa falha, mantendo o incidente atual e registrando a tentativa

#### Scenario: Reinício do processo
- **WHEN** a API reinicia durante um incidente aberto
- **THEN** o estado do incidente é preservado e não há novo alerta antes do cooldown
