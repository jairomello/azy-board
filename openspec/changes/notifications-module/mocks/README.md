# Mocks — Módulo de Notificações

Mocks estáticos (SVG) das telas e dos e-mails planejados na change `notifications-module`.

## Como visualizar

Abra a galeria:

```bash
xdg-open openspec/changes/notifications-module/mocks/index.html
```

Ou abra qualquer SVG diretamente no navegador.

## Telas

| Arquivo | Tela | O que valida |
|---|---|---|
| `01-bell-popover.svg` | Sino e popover | Contador, abas, itens não lidos e atalho para a lista |
| `02-notifications-list.svg` | Lista e detalhe | Filtros, paginação, retenção, snapshot e ações |
| `03-notification-preferences.svg` | Preferências na conta | Seção em Configurações da conta, sem item de menu global |
| `04-assistant-help.svg` | Azy Agent | Explicação, proposta de diff e aprovação |
| `05-admin-notifications.svg` | Administração | Fila, incidente, dead-letters, catálogo e alerta |
| `06-admin-invite-user.svg` | Convite de usuário | Cadastro com opção de convite e prévia do e-mail |
| `07-invite-accept.svg` | Aceite do convite | Senha local, política e alternativa OAuth |
| `11-help-center-notifications.svg` | Ajuda: Notificações | Módulo na central de ajuda e preferências na conta |
| `12-admin-features-flag.svg` | Flag do módulo | Controle neutro em Admin > Recursos |

## E-mails

| Arquivo | E-mail | O que valida |
|---|---|---|
| `08-email-immediate.svg` | Notificação imediata | Assunto, ator, comentário, CTA e por que recebeu |
| `09-email-digest.svg` | Boletim diário | Agrupamento por projeto/card, resumo e horário |
| `10-email-invite.svg` | Convite | Onboarding, validade, passos e OAuth |

## Arquitetura

O diagrama interativo fica em `../diagrams/notifications-architecture.html` e pode ser aberto pela galeria. A fonte editável é `../diagrams/notifications-architecture.json`. Ele cobre captura, expansão, central, preferências, fila, boletim, convites, incidentes, agente/MCP, feature flag e ajuda, e foi validado com a skill de diagramas (9/9 checks e visual-check aprovado).

## Decisões visuais

- Tema claro, paleta petróleo/teal, tipografia do sistema e cards com borda sutil.
- Densidade média: informação suficiente sem esconder ações principais.
- O intervalo padrão da fila é **5 minutos**, não 15.
- Preferências ficam em **Configurações da conta > Notificações**; não há item de menu global para preferências.
- O sino é o único ponto de entrada global da central; a página de lista não é um item de menu.
- Textos em pt-BR; a implementação deve ter en, es e pt-BR.
- Acessibilidade: contraste, foco visível, rótulos e navegação por teclado devem ser validados na implementação.
- Os mocks não são contrato pixel-perfect; servem para validar hierarquia, redação e viabilidade.

## Limitações

- Não mostram estados de erro, carregamento, vazio e permissões em todos os casos.
- O e-mail foi desenhado para largura desktop; a implementação deve ser responsiva.
- Tokens, senhas e dados pessoais são fictícios.
