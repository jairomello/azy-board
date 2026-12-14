# continuous-integration Specification

## Purpose
Manter o CI obrigatório em branches e pull requests com gate de check completo, matriz de perfis, lint reprovativo, smoke do fluxo web/API e gates de contrato, bundle, frontend, documentação e imagens de deploy, além da versão de build propagada.

## Requirements

### Requirement: CI obrigatorio em branches e pull requests

O sistema SHALL executar um workflow de integracao continua em `.github/workflows` para todo push de branch e todo pull request, sem depender de acao manual. O workflow SHALL usar a versao de Bun fixada pelo projeto e SHALL instalar dependencias de forma deterministica a partir do lockfile.

#### Scenario: Push em branch dispara CI
- **WHEN** um commit e enviado para qualquer branch que nao seja um artefato de release
- **THEN** o workflow de CI e iniciado automaticamente com os jobs de validacao

#### Scenario: Pull request dispara CI
- **WHEN** um pull request e aberto ou atualizado
- **THEN** o workflow de CI e iniciado e reporta o status no pull request

#### Scenario: Versao de Bun fixada
- **WHEN** o workflow prepara o ambiente
- **THEN** ele instala a versao de Bun declarada pelo projeto, garantindo reproducibilidade entre execucoes e maquinas

### Requirement: Matriz de perfis de instalação no CI

O CI SHALL validar o perfil SIMPLE sem PostgreSQL/Redis e executar gate separado com PostgreSQL e serviço Redis-compatível temporários para o perfil ADVANCED. O gate avançado SHALL verificar migrations de schema idempotentes, setups novos independentes, isolamento por tenant, jornadas críticas HTTP/MCP, coordenação e rejeição da troca de perfil em instalações já marcadas; falhas SHALL impedir considerar o perfil ADVANCED pronto. A suíte local padrão `bun run check` SHALL continuar funcional sem serviços externos.

#### Scenario: Check local simples sem serviços
- **WHEN** o desenvolvedor executa `bun run check` sem PostgreSQL nem Redis
- **THEN** typecheck, lint, testes SIMPLE e build são executados sem exigir esses serviços

#### Scenario: Gate avançado com serviços efêmeros
- **WHEN** CI testa ADVANCED com PostgreSQL e Valkey inicializados
- **THEN** migrations, setup, integridade, autorização e jornadas HTTP/MCP passam sobre o banco avançado

#### Scenario: Perfis misturados ou configuração inconsistente
- **WHEN** um ajuste quebra paridade, isolamento ou rejeição de tentativa de trocar o perfil registrado de uma instalação
- **THEN** o gate avançado falha antes de permitir publicação desse perfil

### Requirement: Gate de check completo

O workflow SHALL executar `bun run check` como gate principal, cobrindo typecheck, lint, testes e build. A falha de qualquer etapa SHALL reprovar o job e o pull request nao SHALL ser considerado valido.

#### Scenario: Check passa
- **WHEN** typecheck, lint, testes e build concluem com sucesso
- **THEN** o job de check e marcado como bem-sucedido

#### Scenario: Falha de typecheck
- **WHEN** existe erro de tipagem em qualquer pacote (types, api, web ou mcp)
- **THEN** o job falha e o pull request fica bloqueado

#### Scenario: Falha de build
- **WHEN** o build de api, web ou mcp falha
- **THEN** o job falha e o pull request fica bloqueado

### Requirement: Lint real e reprovativo

O comando `lint` do projeto SHALL executar uma ferramenta de lint real, com regras configuradas, em vez de repetir o typecheck. O CI SHALL reprovar quando o lint encontrar violacoes. A ferramenta adotada SHALL ter licenca MIT, Apache 2.0, BSD, ISC ou dominio publico.

#### Scenario: Violacao de lint reprova o CI
- **WHEN** o lint encontra uma violacao de regra
- **THEN** o comando `lint` retorna codigo de saida diferente de zero e o job falha

#### Scenario: Codigo conforme passa no lint
- **WHEN** o codigo respeita todas as regras configuradas
- **THEN** o comando `lint` retorna sucesso e o job prossegue

### Requirement: Gates de contrato sincronizados

O workflow SHALL executar gates que detectam divergencia de contratos antes do merge: verificacao de i18n, testes de migration, validacao do catalogo MCP, verificacao da skill de agente e verificacao do orcamento de bundle do web. Qualquer divergencia SHALL reprovar o job correspondente.

#### Scenario: Texto fora do i18n
- **WHEN** a verificacao de i18n encontra texto localizado fora dos arquivos de idioma
- **THEN** o gate de i18n falha e o pull request fica bloqueado

#### Scenario: Migration inconsistente
- **WHEN** o teste de migrations detecta schema, journal ou snapshot divergente
- **THEN** o gate de migrations falha e o pull request fica bloqueado

#### Scenario: Catalogo MCP divergente
- **WHEN** o catalogo MCP difere do registry de ferramentas
- **THEN** o gate de catalogo MCP falha e o pull request fica bloqueado

#### Scenario: Skill de agente divergente
- **WHEN** a skill oficial do agente diverge do comportamento verificado
- **THEN** o gate da skill de agente falha e o pull request fica bloqueado

#### Scenario: Orcamento de bundle ultrapassado
- **WHEN** a verificacao de orcamento detecta um chunk do web acima do limite versionado
- **THEN** o gate de bundle falha e o pull request fica bloqueado

### Requirement: Smoke test do fluxo web e API

O workflow SHALL subir API e frontend em instalações descartáveis SIMPLE e ADVANCED e executar smoke essencial autenticado reutilizável por comando. SHALL verificar raiz 200, live/readiness, auth/me 401 sem sessão, login/cookie, criação/edição/movimento/leitura de item e persistência após nova leitura, negativa de mutação VIEWER e isolamento de outro tenant. A jornada básica do agente SHALL usar provider determinístico somente de teste e worker conforme o perfil. A falha de qualquer etapa SHALL reprovar o job, com teardown garantido e diagnóstico sem segredos.

#### Scenario: Servicos respondem
- **WHEN** API e frontend de cada perfil estão no ar com setup descartável
- **THEN** smoke valida raiz/live/readiness, 401 sem sessão e fluxo autenticado completo, incluindo negativa de permissões

#### Scenario: Servico indisponivel
- **WHEN** API, frontend ou worker necessário não sobem ou respondem inesperadamente
- **THEN** smoke falha, publica diagnóstico e não substitui boot real por teste de adapter

#### Scenario: Item não persiste
- **WHEN** criação, edição ou movimentação aparenta sucesso mas nova leitura não confirma estado persistido
- **THEN** smoke reprova o perfil mesmo que os três endpoints de disponibilidade respondam corretamente

#### Scenario: Isolamento negado
- **WHEN** usuário VIEWER tenta mutação ou usuário de outro tenant tenta ler o projeto criado
- **THEN** operação é negada e nenhum estado proibido é persistido ou revelado

### Requirement: Reprodutibilidade e diagnostico do CI

O workflow SHALL permitir reproduzir localmente cada gate documentado e SHALL publicar logs e artefatos uteis quando houver falha, sem expor segredos. A documentacao SHALL descrever como executar os gates localmente antes de abrir o pull request.

#### Scenario: Falha com diagnostico
- **WHEN** um job de CI falha
- **THEN** o log da etapa que falhou fica visivel e, quando aplicavel, os artefatos de diagnostico sao publicados

#### Scenario: Reproducao local
- **WHEN** um desenvolvedor segue a documentacao de CI
- **THEN** ele consegue executar localmente os mesmos gates do workflow antes de enviar o pull request

### Requirement: Gate de testes de frontend no CI
O workflow de integração contínua SHALL executar as suítes de frontend como gate obrigatório: os testes de comportamento e de componente do web SHALL rodar junto do gate de check já existente, e o E2E de navegador SHALL rodar em job dedicado com navegador do sistema. A falha de qualquer uma dessas suítes SHALL reprovar o job correspondente e bloquear o pull request. O job de E2E SHALL publicar artefatos de diagnóstico (screenshots, traces e logs) quando falhar, sem expor segredos.

#### Scenario: Suíte de frontend reprova o CI
- **WHEN** um teste de comportamento ou de componente do web falha
- **THEN** o gate de check falha e o pull request fica bloqueado

#### Scenario: E2E de navegador reprova o CI
- **WHEN** uma jornada crítica do E2E de navegador falha
- **THEN** o job de E2E falha e o pull request fica bloqueado

#### Scenario: Falha de E2E com diagnóstico
- **WHEN** o job de E2E falha
- **THEN** screenshots, traces e logs da execução são publicados como artefatos para diagnóstico

#### Scenario: E2E aprovado libera o gate
- **WHEN** todas as jornadas críticas e a regressão visual passam
- **THEN** o job de E2E é marcado como bem-sucedido e o pull request segue as demais regras da branch

### Requirement: Gate de integridade de documentação no CI
O workflow de integração contínua SHALL executar a verificação de integridade da documentação como gate obrigatório, detectando artefatos gerados desatualizados, links internos quebrados e afirmações proibidas. A falha da verificação SHALL reprovar o job correspondente e bloquear o pull request. O gate SHALL permitir reprodução local pelo mesmo comando.

#### Scenario: Documentação divergente reprova o CI
- **WHEN** um artefato gerado está desatualizado, um link interno está quebrado ou uma afirmação proibida foi reintroduzida
- **THEN** o gate de documentação falha e o pull request fica bloqueado

#### Scenario: Documentação íntegra libera o gate
- **WHEN** os artefatos gerados estão em dia, os links internos resolvem e não há afirmações proibidas
- **THEN** o gate de documentação é marcado como bem-sucedido e o pull request segue as demais regras da branch

#### Scenario: Reprodução local do gate
- **WHEN** o desenvolvedor segue a documentação de CI
- **THEN** ele executa localmente o mesmo comando do gate de documentação antes de enviar o pull request

### Requirement: Build das imagens de deploy no CI

O workflow de CI SHALL buildar as imagens Docker de API e Web a partir dos arquivos versionados e SHALL validar a configuração dos compose files dos perfis SIMPLE e ADVANCED em todo push de branch e pull request. O job SHALL executar o teste automatizado de restore e SHALL falhar quando o build das imagens, a validação dos compose ou o teste de restore falhar.

#### Scenario: Imagem construída a partir do clone

- **WHEN** um push ou pull request altera código, dependências, migrations ou arquivos de infraestrutura de containers
- **THEN** o CI constrói as imagens de API e Web usando apenas arquivos do repositório

#### Scenario: Compose inválido reprova o merge

- **WHEN** um compose file referencia arquivo inexistente ou contém configuração inválida
- **THEN** o job de imagens falha e o pull request não pode ser considerado válido

#### Scenario: Teste de restore executado no CI

- **WHEN** o job de imagens conclui o build das imagens
- **THEN** o teste automatizado de backup e restore é executado e sua falha reprova o job

### Requirement: Inventário de checks sem promessa de bloqueio externo

O repositório SHALL manter manifesto dos jobs/contextos de CI e validar localmente sua correspondência com `.github/workflows/ci.yml`. Esta change SHALL NOT configurar branch protection/rulesets, exigir confirmação externa de required checks nem afirmar que o merge está bloqueado. Estado externo desconhecido SHALL ser rotulado `NOT_PROVEN`; alteração de nomes dos jobs SHALL atualizar o manifesto.

#### Scenario: Workflow diverge do manifesto
- **WHEN** job essencial é removido ou seu contexto muda sem atualização do manifesto
- **THEN** a auditoria local detecta a divergência e informa o contexto esperado/observado

#### Scenario: Proteção externa não comprovada
- **WHEN** a API de proteção GitHub não pode ser consultada com credencial apropriada
- **THEN** o manifesto registra `NOT_PROVEN` e a documentação não promete bloqueio de merge

---

### Requirement: Geração e propagação da versão do build no pipeline

O pipeline de build/CI SHALL gerar a versão `YYYY.MM.DD.N` e propagá-la para os
artefatos publicados (bundle web, API e imagens), de forma que a versão exibida
e a versão publicada coincidam. A falha na geração SHALL reprovar o build.

#### Scenario: Pipeline associa a versão aos artefatos

- **WHEN** o pipeline executa o build de um commit
- **THEN** a versão `YYYY.MM.DD.N` gerada é incorporada ao bundle web e à imagem/API publicados

#### Scenario: Versão exibida coincide com a publicada

- **WHEN** um build publicado é aberto no login ou na sidebar
- **THEN** a versão exibida corresponde ao build gerado por aquele pipeline

#### Scenario: Falha na geração reprova o build

- **WHEN** a etapa de geração da versão falha
- **THEN** o build é reprovado e nenhum artefato é publicado

### Requirement: Matriz de notificações no CI

O CI SHALL validar o módulo de notificações com o flag desabilitado e habilitado, nos perfis SIMPLE e ADVANCED, sem enviar e-mails reais. A suíte SHALL usar provedor fake/in-memory, cobrir captura, preferências, fila, retry, boletim, expurgo, convites, incidentes, tools MCP, ajuda e ausência limpa, além de regressão dos fluxos afetados. Falha em qualquer cenário SHALL reprovar o job.

#### Scenario: Flag desabilitado em SIMPLE
- **WHEN** o CI executa a suíte SIMPLE com o flag desabilitado
- **THEN** valida ausência de rotas, UI, workers, tools, ajuda e convites sem exigir serviços externos

#### Scenario: Flag habilitado em SIMPLE
- **WHEN** o CI executa a suíte SIMPLE com o flag habilitado
- **THEN** valida captura, preferências, fila, boletim e convites usando provedor de e-mail fake

#### Scenario: Matriz ADVANCED
- **WHEN** o CI executa o gate ADVANCED
- **THEN** repete os cenários de flag ligado/desligado sobre PostgreSQL e coordenação, sem SMTP ou Graph reais

#### Scenario: Nenhum e-mail real
- **WHEN** qualquer teste de notificação é executado
- **THEN** o provedor fake é injetado e tentativas de rede para SMTP/Graph falham de forma explícita

#### Scenario: Regressão dos fluxos afetados
- **WHEN** a suíte de regressão é executada
- **THEN** cobre login, cadastro/convite, shell, conta, admin, permissões, MCP e realtime, comparando o comportamento com o flag ligado e desligado

#### Scenario: Contratos e ajuda
- **WHEN** o CI valida contratos
- **THEN** verifica OpenAPI, catálogo MCP, i18n, módulo de ajuda condicionado ao flag e migrations SQLite/PostgreSQL
