# Tasks

## Fases de execução

- **Fase A — Fundação e in-app:** grupos 1–4 (branch, dados, flag, captura, central, preferências). Gate: `bun run check`, smoke do sino/conta, flag off/on.
- **Fase B — E-mail e operação:** grupos 5–7 (fila, boletim, convites, administração, expurgo, incidentes). Gate: suíte de e-mail fake, convite e incidente.
- **Fase C — Assistência e documentação:** grupos 8–9 (Azy Agent, MCP, ajuda). Gate: contrato MCP, ajuda condicionada ao flag e docs.
- **Fase D — Visual, testes e release:** grupos 10–12 (mocks, diagrama, regressão, CI, validação final).

## 1. Preparação e fundação

- [x] 1.1 Criar a branch local `feature/notifications-module` a partir da `main`, sem push, e confirmar o diretório limpo; verificar com `git branch --show-current` e `git status`.
- [x] 1.2 Registrar o baseline com `bun run check` antes de qualquer alteração e guardar a saída; verificar que o baseline está verde ou documentar falhas pré-existentes.
- [x] 1.3 Criar as tabelas `notification_events`, `notifications`, `notification_deliveries`, `notification_digest_runs`, `item_watchers`, `user_notification_preferences`, `notification_catalog_settings`, `tenant_notification_settings` (com `enabled = false`), `tenant_email_settings`, `user_invitations` e `notification_incidents` no schema SQLite, com `tenant_id`, FKs compostas e índices; verificar com geração drizzle e revisão do SQL.
- [x] 1.4 Escrever a migration PostgreSQL equivalente à mão, com índices parciais, checks e default `false`; verificar com `postgres/parity.test.ts` e `postgres/migrations.test.ts`.
- [x] 1.5 Implementar os tipos do catálogo com chaves estáveis, grupos, canais, defaults e validação; verificar com testes de unicidade, grupos válidos e cobertura.
- [x] 1.6 Implementar a resolução de preferência efetiva (usuário → default do tenant → default do catálogo, com obrigatoriedade, fuso e coerência de e-mail); verificar com testes de matriz.
- [x] 1.7 Extrair o primitivo AES-GCM para `secretBox` neutro, mantendo `ASSISTANT_ENCRYPTION_KEY` e versionamento; verificar com testes de cifra/decifra, versão inválida e máscara.

## 2. Feature flag e ausência limpa

- [x] 2.1 Estender o setup com `--notifications`/`AZYBOARD_NOTIFICATIONS_ENABLED` (default desabilitado), gravando o valor inicial no tenant; verificar com testes de setup SIMPLE e ADVANCED e documentação do comando.
- [x] 2.2 Implementar o resolvedor do flag por tenant, com cache curto e invalidação no toggle, exposto no contexto autenticado e na API Key; verificar com testes de sessão, chave e múltiplas APIs.
- [x] 2.3 Aplicar o gate nas rotas REST, retornando recurso inexistente quando desabilitado, sem query de negócio; verificar com testes de 404 e ausência de efeitos.
- [x] 2.4 Ocultar sino, `/notifications`, seção de notificações em `/account`, controle de seguir card, menu admin de notificações e convites quando o flag estiver desligado; verificar com testes de shell, conta e card.
- [x] 2.5 Implementar o ciclo de vida dos workers por tenant (start/stop em habilitar/desabilitar, sem iniciar com flag off); verificar com testes de startup, toggle e processamento em andamento.
- [x] 2.6 Implementar a página neutra `/admin/features` com o controle “Notificações” e confirmação de ativação/desativação; verificar com testes de componente, autorização e i18n.
- [x] 2.7 Registrar auditoria e métricas do estado do flag e das mudanças, sem segredo; verificar com teste de histórico e log sanitizado.
- [x] 2.8 Validar ausência limpa em SIMPLE e ADVANCED com o flag desligado, sem SMTP/Graph/Redis; verificar com suíte dedicada e smoke.
- [x] 2.9 Garantir que tenant sem configuração seja tratado como desabilitado e que falha de leitura não exponha dados; verificar com testes de erro e fallback.

## 3. Captura de eventos e expansão de destinatários

- [x] 3.1 Implementar o port e o serviço de captura transacional com `idempotency_key` por tenant; verificar com teste de commit, rollback e reprocessamento sem duplicata.
- [x] 3.2 Adicionar ganchos de captura nas UoW de item (criação, edição, movimentação, arquivamento, exclusão, responsável, datas) sem notificar o próprio ator; verificar com testes por tipo de mutação.
- [x] 3.3 Adicionar ganchos em comentários, menções, anexos, checklists, dependências e links; verificar com testes de integração e extração de menção válida.
- [x] 3.4 Adicionar ganchos em sprints e membros/projeto (início/fim/escopo, inclusão/remoção/papel, arquivamento); verificar com testes por evento.
- [x] 3.5 Implementar a expansão pós-commit com destinatários, acesso ao projeto, preferências, obrigatoriedade, deduplicação e exclusão de usuário sem e-mail; verificar com testes de fan-out, dedupe e acesso revogado.
- [x] 3.6 Implementar a tabela e endpoints de seguir/deixar de seguir card, com tenant/projeto/acesso e cascata na exclusão; verificar com testes de API e ciclo de vida.
- [x] 3.7 Implementar o scanner de prazos `due_soon`/`overdue` com chave determinística e destinatário responsável; verificar com idempotência por prazo e alteração de data.
- [x] 3.8 Documentar os pontos de captura e o contrato de `idempotency_key`; verificar com `bun run check:docs`.

## 4. Central in-app e preferências na conta

- [x] 4.1 Implementar ports e serviços de notificação: listagem paginada, contador, detalhe, leitura individual e em massa, com membership e retenção; verificar com testes de isolamento, acesso revogado e expiração.
- [x] 4.2 Implementar snapshot seguro e sanitização de texto na leitura; verificar com testes de HTML/script e item excluído.
- [x] 4.3 Implementar rotas REST de notificações e preferências com autenticação e anti-IDOR; verificar com testes de contrato e acesso cross-user/cross-tenant.
- [x] 4.4 Implementar o sino no shell com contador, popover, polling de 60 s, refresh ao focar e atualização otimista; verificar com testes de componente.
- [x] 4.5 Implementar `/notifications` com filtros, paginação, estado vazio, detalhe e aviso de retenção, aberta pelo sino e sem item de menu global; verificar com testes de componente, navegação e i18n.
- [x] 4.6 Implementar a seção de preferências dentro de `/account`, em submenu/accordion, com régua, fuso, ações em massa, restaurar padrões, obrigatórios e feedback de erro; verificar com testes de componente e teclado.
- [x] 4.7 Adicionar resumo da seção Notificações em `/account` e garantir que não existe item global nem página independente de preferências; verificar com teste de navegação e textos em pt-BR/en/es.
- [x] 4.8 Adicionar o controle de seguir card no cabeçalho do item e refletir o estado sem recarregar; verificar com teste de componente e API.
- [x] 4.9 Validar acessibilidade do sino, lista e seção da conta; verificar com navegação por teclado, foco e rótulos.
- [x] 4.10 **Gate Fase A:** executar `bun run check`, smoke do sino/conta e revisão com flag off/on; verificar saída verde e evidência registrada.

## 5. Fila de e-mail, retry e boletim

- [x] 5.1 Implementar o repositório da fila com claim/lease por tempo do banco, unicidade por notificação/canal e recuperação de lease; verificar com concorrência entre dois workers.
- [x] 5.2 Implementar o dispatcher em rodadas com intervalo default **5 min**, lote configurável, janela comercial no fuso do usuário e reagendamento; verificar com testes de dentro/fora da janela, lote e fila vazia.
- [x] 5.3 Validar que o default de 5 minutos é aplicado quando o tenant não configurou intervalo e que a configuração aceita 1–1440; verificar com teste de defaults e validação.
- [x] 5.4 Implementar classificação de erros, backoff, limite de tentativas, dead-letter, reprocessamento e pausa por credencial; verificar com testes por classe de erro.
- [x] 5.5 Implementar revalidação de acesso e e-mail válido antes do envio, com supressão segura; verificar com membership revogada e endereço inválido.
- [x] 5.6 Implementar o provedor SMTP com `nodemailer`, TLS e identidade de remetente; verificar com servidor fake e teste de conexão.
- [x] 5.7 Implementar o provedor Microsoft Graph app-only via `fetch`, com cache de token e caixa remetente; verificar com token, envio e erro de autenticação.
- [x] 5.8 Implementar configuração de e-mail, teste antes de ativação, máscara de segredo e provedor ativo único; verificar com testes de API e persistência cifrada.
- [x] 5.9 Implementar templates pt-BR/en/es com texto e HTML, escape, link público, limite e link de preferências; verificar com renderização, escape e truncamento.
- [x] 5.10 Implementar o boletim com claim por data local, janela desde o último envio, agrupamento, limite, retry no mesmo dia e não envio vazio; verificar com testes de uma vez por dia, vazio e falha.
- [x] 5.11 Documentar SMTP, Graph, DNS/SPF/DKIM e comportamento de pausa; verificar com `bun run check:docs`.

## 6. Convites de usuário e ativação

- [x] 6.1 Criar a tabela `user_invitations` com token hash, status, validade, tentativas e índice de convite pendente; verificar com migrations e paridade.
- [x] 6.2 Alterar `POST /users` para aceitar `sendInvite`, criar usuário local com hash inutilizável e manter o fluxo sem convite; verificar com testes de API.
- [x] 6.3 Implementar geração, hash, expiração, reenvio e revogação de token, invalidando o anterior; verificar com uso único, expiração e reenvio.
- [x] 6.4 Implementar o e-mail transacional de convite em pt-BR/en/es, com link absoluto, prazo e fila/retry fora da janela comercial; verificar com renderização, falha e reenvio.
- [x] 6.5 Implementar rotas públicas de consulta e aceite local com validação, política de senha, consumo e sessão; verificar com sucesso, senha inválida e token usado.
- [x] 6.6 Implementar aceite em OAuth, sem senha local, direcionando ao provedor e marcando o convite pelo e-mail; verificar com e-mail divergente e convite pendente.
- [x] 6.7 Implementar o modal de cadastro com convite, status, reenvio e revogação; verificar com testes de componente e API.
- [x] 6.8 Implementar `/accept-invite` com carregamento, token inválido/expirado, formulário local e orientação OAuth; verificar com testes de componente e acessibilidade.
- [x] 6.9 Aplicar limite de tentativas, mensagens sem enumeração, `no-referrer` e auditoria sem token/senha; verificar com testes de abuso e log sanitizado.
- [x] 6.10 Documentar convites, reenvio, expiração e OAuth; verificar com `bun run check:docs`.

## 7. Administração, expurgo, incidentes e observabilidade

- [x] 7.1 Implementar rotas administrativas de catálogo com overrides por tenant, validação e bloqueio de itens exigidos; verificar com autorização e alteração sem efeito retroativo.
- [x] 7.2 Implementar parâmetros operacionais com defaults (incluindo intervalo de 5 min), faixas e atualização por ADMIN/ROOT; verificar com valor inválido, default e isolamento.
- [x] 7.3 Implementar expurgo periódico em lotes de notificações, eventos e entregas, preservando pendentes; verificar com lote, reinício e idempotência.
- [x] 7.4 Implementar métricas OTel e logs sanitizados de fila, tentativas, dead-letters, pausa, boletim, expurgo e incidentes; verificar com teste de log e status.
- [x] 7.5 Implementar `/admin/notifications` com catálogo, e-mail, operação, status, dead-letters e reprocessamento; verificar com componente, autorização e i18n.
- [x] 7.6 Criar `notification_incidents` com estado, falhas consecutivas, abertura, resolução, cooldown e índice por tenant/kind; verificar com migrations e idempotência.
- [x] 7.7 Implementar detecção de 3 rodadas falhas e pausa por credencial/configuração; verificar com falha isolada, sequência e pausa.
- [x] 7.8 Implementar alerta direto a ADMIN/ROOT no sino, ignorando preferências, e e-mail independente da fila pausada; verificar com destinatários e fila pausada.
- [x] 7.9 Implementar cooldown de 60 min, aviso de recuperação e prevenção de laço; verificar com múltiplas rodadas e falha do alerta.
- [x] 7.10 Exibir incidentes abertos/resolvidos na administração com causa, horário, último alerta e reprocessar; verificar com componente e autorização.
- [x] 7.11 Registrar auditoria das alterações administrativas sem segredo; verificar com histórico e resposta mascarada.
- [x] 7.12 **Gate Fase B:** executar suíte de e-mail fake, convites, boletim, expurgo e incidente; verificar saída verde e evidência.

## 8. Assistente Azy Agent e MCP

- [x] 8.1 Estender o registry com escopo de usuário saudável e as tools de notificação (`list`, `get`, `get_preferences`, `preview`, `update`), com schema e policy derivados; verificar com contrato do catálogo e risco.
- [x] 8.2 Implementar as tools de leitura sem aceitar `userId` como argumento; verificar com isolamento entre usuários e tenants.
- [x] 8.3 Implementar `preview_my_notification_preferences` com diff, hash e token de confirmação curto; verificar com validade, vínculo e ausência de mutação.
- [x] 8.4 Implementar `update_my_notification_preferences` com token, uso único, idempotência, bloqueio de item obrigatório e aprovação do harness; verificar com aprovação, expiração e replay.
- [x] 8.5 Implementar os pontos de entrada do agente no sino, detalhe e seção da conta, com contexto e clareza de que nada muda sem aprovação; verificar com componente.
- [x] 8.6 Garantir que agente/MCP não acessem e-mail, segredos, notificações de terceiros nem outro usuário; verificar com privacidade e respostas seguras.
- [x] 8.7 Registrar auditoria de consultas, prévias e aplicações sem conteúdo integral; verificar com trilha e limites do harness.
- [x] 8.8 Declarar as tools no catálogo MCP com `feature: notifications`, schema, policy e risco; verificar com contrato e ausência de listas paralelas.
- [x] 8.9 Implementar leitura via MCP com Owner/tenant e `projectScope`; verificar com API Key, OAuth e projetos fora do escopo.
- [x] 8.10 Filtrar tools MCP quando o flag estiver desligado e tratar chamada direta como desconhecida; verificar com catálogo e chamadas.
- [x] 8.11 Implementar confirmação em duas etapas no MCP com token assinado, TTL, uso único e vínculo a hash; verificar com token expirado, reutilizado e de outro usuário.
- [x] 8.12 Documentar as tools do agente/MCP, limites e fluxo de prévia/confirmação; verificar com `bun run check:docs`.

## 9. Documentação e central de ajuda

- [x] 9.1 Criar o módulo `docs/azyboard-wiki/11 - Notificacoes/` com páginas de visão geral/sino, preferências na conta, boletim, seguir cards, convites, administração/flag e solução de problemas; verificar com índice e links.
- [x] 9.2 Atualizar `HELP_MODULE_IDS` para incluir `11` e filtrar o módulo pelo flag do tenant; verificar com testes de índice, página e ausência.
- [x] 9.3 Garantir que `/help` não exponha o módulo com flag desligado e que o acesso direto retorne não encontrado; verificar com testes de rota e autenticação.
- [x] 9.4 Atualizar a documentação de instalação com o default desabilitado, o setup e a habilitação posterior; verificar com `bun run check:docs`.
- [x] 9.5 Adicionar links cruzados entre a ajuda de notificações e as páginas de conta, admin, agente/MCP e instalação; verificar com navegação e busca.
- [x] 9.6 Validar conteúdo, hash e versão das páginas; verificar com testes de ajuda e revisão editorial.
- [x] 9.7 **Gate Fase C:** validar contrato MCP, ajuda on/off, docs e navegação; verificar saída verde e evidência.

## 10. Mocks, diagrama e validação visual

- [x] 10.1 Atualizar os mocks existentes para refletir o intervalo de 5 min, o sino sem item global e as preferências dentro de `/account`; verificar abrindo cada SVG.
- [x] 10.2 Criar os mocks `11-help-center-notifications.svg` e `12-admin-features-flag.svg`; verificar galeria e README.
- [x] 10.3 Gerar o diagrama de arquitetura do módulo com a skill de diagramas (archify), validar e entregar HTML com export; verificar `validate`, `deliver` e `visual-check`.
- [x] 10.4 Revisar mocks e diagrama com o usuário/stakeholders e registrar ajustes; verificar lista de mudanças aprovada.

## 11. Testes, regressão e CI

- [x] 11.1 Implementar `FakeEmailProvider`/in-memory e um guard que falhe ao tentar SMTP/Graph real; verificar com teste que captura mensagens e bloqueia rede.
- [x] 11.2 Escrever testes unitários de flag, ausência limpa, preferências, catálogo, fuso, templates, tokens, dedupe e retenção; verificar cobertura dos cenários das specs.
- [x] 11.3 Escrever testes de integração de captura/rollback, expansão, fila/claim concorrente, retry, dead-letter, boletim, expurgo, convites, incidentes e MCP; verificar em SQLite.
- [x] 11.4 Executar a mesma matriz no PostgreSQL/ADVANCED, incluindo flag on/off e concorrência multi-API; verificar paridade e ausência de duplicidade.
- [x] 11.5 Escrever E2E de SIMPLE/ADVANCED com flag off/on: sino, conta, convite, boletim, incidente, agente e MCP; verificar com provedor fake.
- [x] 11.6 Escrever regressão de login, cadastro/convite, shell, conta, admin, permissões, realtime, anexos e setup; verificar comparação flag on/off.
- [x] 11.7 Escrever testes de segurança: IDOR, enumeração de token, cross-user/cross-tenant, token de confirmação, replay e logs sanitizados; verificar todos negados.
- [x] 11.8 Escrever testes de acessibilidade por teclado, foco, rótulos e contraste das telas novas; verificar com ferramenta e revisão manual.
- [x] 11.9 Escrever testes de carga/concorrência (fan-out, 1.000 notificações, dois workers, boletim) e verificar limites observáveis.
- [x] 11.10 Atualizar a matriz de CI para SIMPLE/ADVANCED com flag on/off, provedor fake, contratos, ajuda e regressão; verificar workflow e `bun run check`.
- [x] 11.11 Produzir matriz de rastreabilidade spec → teste e revisar lacunas; verificar que cada requisito tem cenário coberto.
- [x] 11.12 **Gate Fase D:** rodar regressão completa, segurança, acessibilidade, ADVANCED e carga; verificar saída verde e evidências.

## 12. Verificação integrada e release

- [x] 12.1 Executar `bun run check` e corrigir typecheck, lint, testes e build; verificar saída verde.
- [x] 12.2 Executar `bun run test:smoke` cobrindo flag off/on, sino, conta, convite, incidente, agente/MCP e ajuda; verificar saída verde.
- [x] 12.3 Executar `bun run openspec:validate` e `bun run check:docs`; verificar saída verde.
- [x] 12.4 Testar manualmente em SIMPLE e ADVANCED um envio real para caixa de teste, boletim, retry, expurgo, convite, incidente, MCP e ajuda; registrar evidência.
- [x] 12.5 Confirmar que o flag desligado não deixa nenhum resíduo visual/funcional e que a habilitação posterior funciona; verificar com checklist de ausência limpa.

## Workflow follow-up

- Manter a branch `feature/notifications-module` local e fazer rebase/merge da `main` semanalmente; resolver conflitos por fase.
- Não fazer push, abrir PR ou publicar branch sem aprovação explícita após teste local.
- Opcionalmente, após cada gate verde, integrar incrementos na `main` atrás do flag desabilitado, reduzindo o drift da branch.
- Arquivar a change com `bunx openspec archive notifications-module --yes` após o merge e a validação em produção.
- Confirmar que o card vinculado no Azy Board foi encerrado em coluna `DONE` quando houver card associado.
