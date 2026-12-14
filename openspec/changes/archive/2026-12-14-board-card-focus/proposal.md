# Proposal

## Why

O link “abrir o card” da notificação leva ao board, mas não identifica o card no meio de dezenas ou centenas. O usuário precisa procurar manualmente e pode não encontrar o item mencionado. Falta um mecanismo genérico de foco capaz de apontar um ou mais cards na tela, reutilizável por notificações e, no futuro, pelo Azy Agent.

## What Changes

- Criar um contrato de foco do board por URL (`?focus=<id>[,<id>...]`) para um ou mais cards do projeto.
- Ao receber o foco, o board localiza os cards, ajusta a visão (busca, filtros, recorte fixado e coluna) para torná-los visíveis, rola até o primeiro e aplica destaque visual em todos.
- O destaque é transitório: não abre o modal automaticamente, não altera dados e não persiste em `localStorage`; sai com `Esc` ou clique fora dos cards em foco.
- Mostrar contagem e navegação entre múltiplos cards focados; informar quando um card não existe, está arquivado ou está fora do projeto.
- Alterar o link de “abrir o card” das notificações para usar o foco em vez do modal.
- Expor o mesmo mecanismo como evento de UI genérico para futuras integrações (ex.: Azy Agent apontar cards), sem criar tool de agente nesta change.
- Manter acessibilidade: foco visível, anúncio para leitor de tela, navegação por teclado e respeito a `prefers-reduced-motion`.

## Capabilities

### New Capabilities

- `board-card-focus`: foco transitório de um ou mais cards no board, contrato por URL/evento, ajuste automático de visão, destaque visual, navegação entre alvos, dispensa e estados de alvo indisponível.

### Modified Capabilities

<!-- Nenhuma spec principal é alterada; a integração com notificações e o uso futuro pelo agente são descritos na capability nova. -->

## Impact

- **Web**: controlador de foco no board, destaque nos cards, barra/contador de foco, atalhos de teclado e dispensa; link de notificação ajustado.
- **URL/navegação**: novo parâmetro `focus`, substituindo `item` no link de notificação; `itemId` existente continua abrindo o modal para compatibilidade.
- **Notificações**: `linkUrl` passa a apontar para o foco; nenhum dado novo é persistido.
- **Integração futura**: evento de UI documentado para o Azy Agent; sem MCP/tool nesta change.
- **Testes**: foco simples/múltiplo, ajuste de filtros, coluna recolhida, alvo ausente/arquivado, dispensa por `Esc`/clique fora, link de notificação, acessibilidade e regressão do board.
- **Fora de escopo**: tool do agente/MCP, foco persistente entre sessões, edição do card pelo destaque, animação configurável pelo administrador.
