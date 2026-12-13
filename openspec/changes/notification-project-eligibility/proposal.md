# Proposal

## Why

Projetos arquivados continuam sendo considerados por partes da rotina de notificações: o scanner de prazos varre itens sem checar o projeto, a expansão ainda pode criar notificações e entregas já enfileiradas podem sair. Em tenants com centenas ou milhares de projetos ao longo dos anos, isso desperdiça processamento e gera avisos de trabalho encerrado. O módulo precisa de uma regra única de elegibilidade: só projetos ativos/vigentes participam das rotinas; arquivados (e futuros estados concluídos, paralisados ou cancelados) ficam fora.

## What Changes

- Definir uma regra única de elegibilidade de projeto para notificações, hoje baseada em `isArchived`, preparada para receber novos estados operacionais sem espalhar condições pelo código.
- Projetos inelegíveis deixam de gerar novas notificações e entregas; o **aviso de que o projeto foi arquivado** é a última exceção permitida.
- Scanner de prazos, expansão de eventos, boletim e dispatcher passam a ignorar projetos inelegíveis, sem varrer itens ou gastar rodadas com eles.
- Ao arquivar, entregas de e-mail ainda pendentes do projeto são suprimidas; o dispatcher também revalida a elegibilidade antes de enviar (defesa em profundidade).
- Notificações já recebidas de projeto arquivado continuam visíveis até o expurgo; contador e lista não mudam retroativamente.
- Desarquivar restaura a participação do projeto nas rotinas para novos eventos; entregas suprimidas não são reenviadas automaticamente.
- A lista de filtros por projeto da change `notification-project-filters` considera apenas projetos elegíveis, alinhada à mesma regra.
- Registrar o contrato de extensão: quando o projeto ganhar status/situação, apenas estados ativos/vigentes serão elegíveis; concluídos, paralisados, cancelados, arquivados e equivalentes ficam inelegíveis.

## Capabilities

### New Capabilities

- `notification-project-eligibility`: regra única de projeto ativo/vigente para notificações, exclusão de projetos arquivados das rotinas, aviso final de arquivamento, supressão de entregas pendentes e contrato para futuros estados de projeto.

### Modified Capabilities

<!-- Nenhuma capability principal é modificada; o módulo de notificações e seus filtros ainda estão em changes ativos. -->

## Impact

- **Domínio**: função compartilhada de elegibilidade de projeto para notificações, com classificação explícita de estados e fallback seguro para inelegível.
- **Expansão e captura**: eventos de projeto inelegível não geram notificações nem entregas; o evento de arquivamento é a exceção e os eventos sem projeto continuam intocados.
- **Rotinas**: scanner de prazos filtra projetos arquivados; boletim ignora notificações de projetos inelegíveis; dispatcher revalida antes do envio.
- **Fila**: supressão em lote das entregas pendentes ao arquivar, com motivo sanitizado e preservação das já enviadas.
- **API/UI**: o filtro por projeto continua listando apenas projetos elegíveis; nenhum novo controle é exposto ao usuário nesta change.
- **Testes**: unidade da regra, expansão com projeto arquivado/ativo, scanner, boletim, dispatcher, arquivamento/desarquivamento e regressão das notificações.
- **Fora de escopo**: criar agora o campo de status do projeto, alterar o ciclo de vida/arquivamento existente, reenviar entregas suprimidas ou ocultar histórico.
