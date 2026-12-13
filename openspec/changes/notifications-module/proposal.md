# Proposal

## Why

Hoje o Azy Board não possui canal algum de notificação persistida: o usuário só descobre mudanças abrindo o board, e não há como avisar sobre menções, prazos, movimentações de cards seguidos ou mudanças de projeto. Isso custa tempo, gera retrabalho e torna a colaboração entre humanos e agentes reativa. Ao mesmo tempo, adicionar e-mail de forma ingênua (envio inline no request, sem fila, sem preferências e sem expurgo) criaria spam, acoplamento e dívida operacional.

Este módulo estabelece uma fundação durável e extensível: notificações persistidas que espelham todo envio externo, preferências granulares por evento, fila com retry, boletim diário, expurgo configurável e uma abstração de provedor de e-mail pronta para novos canais (WhatsApp, Slack, Teams) sem reescrever o domínio.

Além do núcleo, o módulo precisa ser operável e adotável desde o primeiro dia: convidar usuários por e-mail com definição segura de senha, alertar o administrador quando a rotina de entrega entra em falha persistente e permitir que o Azy Agent ajude o usuário a entender e ajustar suas próprias notificações. Mocks em SVG das telas e dos e-mails reduzem o risco de retrabalho visual antes da implementação.

O módulo também não pode pesar em quem só quer rodar uma instância local de testes. Por isso ele nasce atrás de um feature flag por tenant, desabilitado por padrão e escolhido no setup: com o flag desligado, não existe sino, rota, worker, tela, tool MCP, seção de ajuda, convite ou qualquer ícone relacionado. Um ADMIN/ROOT pode habilitar depois sem reinstalar. Além disso, as mesmas ferramentas do Azy Agent ficam disponíveis por MCP, a ajuda do usuário ganha uma seção específica e toda a implementação é conduzida em branch separada, com testes e regressão desde a primeira fase.

## What Changes

- **Central de notificações in-app**: persistência por destinatário, sino global no topo da aplicação com contador de não lidas, lista completa (lidas e não lidas), detalhe com snapshot do evento, marcação de leitura individual/em massa e aviso do prazo máximo de consulta (expurgo).
- **Régua de eventos**: catálogo versionado de eventos notificáveis organizado em grupos (cards, menções, sprints/planejamento, projeto e membros), com defaults por tenant e classificação de item obrigatório definida pelo administrador.
- **Preferências do usuário por item da régua**: liga/desliga da notificação in-app (mestre), e-mail independente e escolha de entrega imediata, boletim diário ou ambos. Itens obrigatórios forçam apenas o in-app; o e-mail permanece optativo.
- **Seguir cards**: o usuário marca manualmente um card para acompanhar e recebe notificação de toda atividade nele; criador e responsável não são inscritos automaticamente.
- **Entrega por e-mail com fila**: captura transacional do evento, expansão idempotente por destinatário, fila persistida com tentativas, backoff e dead-letter, disparo em rodadas a cada 5 minutos por padrão (configurável) dentro da janela de horário comercial do tenant, avaliada no fuso do usuário.
- **Boletim diário**: consolidação por projeto/card dos itens marcados como boletim, enviada uma vez por dia no horário definido pelo administrador, respeitando o fuso do usuário; sem e-mail quando não há itens.
- **Provedores de e-mail plugáveis**: SMTP e Microsoft Graph (OAuth app-only) na V1, com credencial cifrada, teste de conexão, identidade de remetente e contrato extensível para novos provedores.
- **Administração por tenant**: catálogo e itens obrigatórios, conta de e-mail, intervalo da fila, tentativas máximas, janela de horário comercial, horário do boletim, retenção/expurgo e observabilidade — restrito a ADMIN/ROOT.
- **Expurgo periódico**: remoção em lotes de notificações e registros de entrega além da retenção configurada, com prazo visível ao usuário nas telas de listagem.
- **Convite de novos usuários por e-mail**: ao cadastrar um usuário, o administrador escolhe se envia o convite. Em instalações locais, o link permite definir a senha com token seguro, de uso único e com validade; em instalações OAuth, o convite orienta o login corporativo sem criar senha local.
- **Alerta operacional ao administrador**: após 3 rodadas consecutivas com falha ou pausa por credencial inválida, ADMIN/ROOT recebem notificação obrigatória no sino e por e-mail, com controle de incidência, cooldown e aviso de recuperação, sem gerar laço de alertas.
- **Assistente de notificações e MCP**: o Azy Agent consulta apenas as notificações e preferências do usuário autenticado, explica por que ele recebeu cada notificação e pode propor ajustes de preferência, aplicados somente após aprovação explícita. As mesmas tools ficam disponíveis por MCP, com leitura e alteração em duas etapas (prévia + confirmação).
- **Feature flag por tenant**: o módulo nasce desabilitado por padrão, com escolha no setup e possibilidade de habilitar depois por ADMIN/ROOT. Desabilitado, não existe sino, rota, worker, tela, ícone, tool MCP, seção de ajuda, convite ou configuração de e-mail; apenas o controle neutro de ativação permanece.
- **Documentação e ajuda**: nova seção “Notificações” na central de ajuda, com páginas sobre sino, preferências (dentro da conta), boletim, convites, administração e solução de problemas, servida apenas quando o flag está ativo.
- **Testes e regressão desde a primeira fase**: provedor de e-mail fake/in-memory para todos os testes, matriz SIMPLE/ADVANCED com flag ligado/desligado, contract tests de MCP/OpenAPI/ajuda e regressão dos fluxos afetados (login, usuários, shell, conta, admin, permissões e realtime).
- **Branch separada e entrega por fases**: implementação em branch local dedicada, com gates de fase e rebase periódico da `main`, sem publicar PR antes de aprovação e teste local.
- **Mocks SVG**: telas principais (sino, listagem/detalhe, preferências dentro da conta, assistente, administração, convite, aceite, ajuda e ativação do módulo) e e-mails (notificação imediata, boletim diário e convite) entregues como artefatos de planejamento para validação visual.
- **Sem novos canais nesta change**: WhatsApp, Slack e Teams ficam explicitamente fora de escopo; o contrato de canal é desenhado para recebê-los depois.

## Capabilities

### New Capabilities

- `notification-center`: persistência, sino, listagem, detalhe, leitura e expurgo visível das notificações in-app.
- `notification-preferences`: régua pessoal por evento, canais, modo imediato/boletim, itens obrigatórios e fuso horário do usuário.
- `card-watching`: seguir e deixar de seguir cards manualmente e derivar destinatários de atividade do card.
- `notification-delivery`: captura de eventos, fila persistida, retry/dead-letter, boletim, provedores de e-mail, templates i18n e observabilidade da entrega.
- `notification-administration`: catálogo administrativo, itens obrigatórios, configuração de e-mail, parâmetros operacionais e alerta de erro persistente por tenant.
- `user-invitations`: convite de novos usuários por e-mail, token seguro, aceite com definição de senha em autenticação local e orientação de login em OAuth.
- `notification-assistant`: ferramentas do Azy Agent e do MCP para consultar as próprias notificações/preferências, explicar ocorrências e propor ajustes com prévia e confirmação.
- `notification-availability`: feature flag por tenant, default da instalação, ausência limpa quando desabilitado, ativação/desativação posterior e ciclo de vida dos workers.

### Modified Capabilities

- `account-settings`: a página `/account` passa a exibir a seção de notificações dentro da própria conta (com submenu/seção, sem item de menu global), oculta quando o módulo está desabilitado.
- `user-permissions`: o cadastro de usuário passa a aceitar a opção de enviar convite por e-mail, com senha definida pelo convidado em vez de senha informada pelo administrador.
- `installation-profiles`: o setup passa a registrar a escolha de notificações por tenant, mantendo SIMPLE sem PostgreSQL/Redis e permitindo instalação completa sem o módulo.
- `product-help-center`: a central de ajuda ganha o módulo de notificações, exposto apenas quando o flag do tenant está ativo.
- `mcp-tool-registry`: o catálogo passa a declarar as ferramentas de notificação e a filtrá-las pelo feature flag.
- `mcp-permissions`: as ferramentas de notificação passam a usar o Owner/tenant do MCP, escopo do usuário e confirmação em duas etapas para escrita.
- `continuous-integration`: a matriz de CI passa a cobrir notificações com flag ligado/desligado, SIMPLE/ADVANCED e provedor de e-mail fake.

## Impact

- **Banco**: novas tabelas tenant-scoped para notificações, eventos notificáveis, preferências, seguidores de card, fila de entregas, boletins e configurações; migrations SQLite (drizzle-kit) e PostgreSQL (hand-written) com testes de paridade e integridade.
- **API**: rotas REST de notificações (listar, contador, detalhe, leitura), preferências, seguir/deixar de seguir card e administração; hooks de captura nos serviços de mutação de item, comentário, anexo, menção, sprint e membros.
- **Web**: sino e popover no shell, tela/painel de notificações, ação de seguir no card, seção em `/account`, telas administrativas, modal de cadastro com convite e página pública de aceite; i18n pt-BR/en/es e acessibilidade por teclado.
- **Processos**: dispatcher de fila com lease/claim, agendador de boletim, expurgo, envio de convites e detector de erro persistente; operação segura em SIMPLE (in-process) e ADVANCED (múltiplas APIs sem duplicidade), sem exigir Redis.
- **Azy Agent e MCP**: ferramentas de escopo do usuário para leitura de notificações/preferências e mutação de preferências com prévia/confirmação, reutilizando o harness, o registry e a trilha de auditoria existentes.
- **Feature flag**: resolução por tenant no contexto autenticado, gate de rotas/UI/workers/MCP/ajuda, página neutra de ativação em Admin e default definido no setup.
- **Documentação**: novo módulo `11 - Notificacoes` na wiki, páginas de ajuda, atualização do `HELP_MODULE_IDS` e documentação de instalação/flag.
- **Testes**: provedor fake/in-memory, suíte de unit/integration/contract/e2e/regression/security/accessibility, matriz SIMPLE/ADVANCED e flag on/off no CI.
- **Dependências**: `nodemailer` (MIT) para SMTP; Microsoft Graph via HTTP com token OAuth; nenhuma licença incompatível.
- **Configuração**: novas variáveis de ambiente para URL pública, chave de cifra de segredos, modo do worker e default do flag de notificações; documentação de deploy, `.env.example` e configuração de DNS/DKIM.
- **Observabilidade**: métricas e logs sanitizados de profundidade/idade da fila, tentativas, dead-letters, incidentes, último boletim, último expurgo e estado do flag.
- **Artefatos de design**: mocks SVG em `openspec/changes/notifications-module/mocks/`, galeria HTML, diagrama de arquitetura gerado com a skill de diagramas e documentação do fluxo de ativação.
- **Git e entrega**: branch local dedicada, com commits por fase, rebase da `main` e gates de teste; nenhum push/PR sem aprovação e teste local.
- **Fora de escopo**: canais WhatsApp/Slack/Teams, push mobile, notificações de conta/segurança e de agente/IA na régua inicial, autosserviço de bounce/DKIM, edição de templates pelo administrador, convite público sem autenticação administrativa e tradução integral da wiki para en/es.
