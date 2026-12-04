## Purpose

Definir a skill oficial, distribuível e agnóstica de cliente para orientar agentes no uso do Azy Board pelo MCP.
## Requirements
### Requirement: Skill oficial canônica para agentes
O repositório SHALL manter uma skill oficial em diretório neutro, com um arquivo de entrada e referências versionadas, para orientar code agents a operar o Azy Board pelo MCP sem depender de instruções fora do repositório.

#### Scenario: Agente carrega a skill
- **WHEN** um cliente compatível carrega o arquivo de entrada da skill
- **THEN** o agente recebe o objetivo da integração, o fluxo de descoberta de contexto, as regras de segurança e referências para os playbooks detalhados

#### Scenario: Skill não contém segredo
- **WHEN** a skill é revisada ou distribuída
- **THEN** seus exemplos usam placeholders e não contêm API Keys, tokens, hosts privados ou credenciais reais

### Requirement: Orientação operacional alinhada ao MCP
A skill SHALL orientar o agente sobre configuração, descoberta, planejamento, execução, revisão e encerramento usando o catálogo MCP vigente e SHALL incluir as regras de hierarquia EPIC → STORY → TASK/BUG, Leaf Rule, projetos SIMPLE, permissões herdadas, tratamento de erros estruturados, confirmação de mutações por resposta e uso de payloads leves.

#### Scenario: Agente inicia uma tarefa
- **WHEN** o usuário pede trabalho em um projeto sem fornecer contexto suficiente
- **THEN** a skill orienta o agente a descobrir projetos, obter o projeto/board e consultar itens, colunas, sprint e recursos relevantes antes de criar ou modificar cards

#### Scenario: Agente cria trabalho hierárquico
- **WHEN** o agente precisa criar uma TASK ou BUG em projeto HIERARCHICAL
- **THEN** ele consulta os ancestrais necessários, respeita a hierarquia e não cria TASK/BUG diretamente sob EPIC

#### Scenario: Agente confirma mutação sem carga excessiva
- **WHEN** o agente precisa verificar uma alteração em lote
- **THEN** usa a resposta `applied`/`changes` da mutação e, quando precisar consultar itens, usa `list_tasks` com limite, projeção e sem descrições por padrão

#### Scenario: Agente executa ação destrutiva
- **WHEN** o agente pretende excluir ou arquivar projeto ou item em cascata
- **THEN** ele usa preview/dry-run quando disponível, valida o resultado e solicita confirmação antes da operação irreversível

### Requirement: Slash commands distribuíveis
A skill SHALL definir comandos de operação do Azy Board em formato semântico e SHALL fornecer instruções ou adaptadores para expô-los como slash commands nos clientes que suportarem esse mecanismo.

#### Scenario: Usuário invoca comando de status
- **WHEN** o usuário chama o comando de consulta de status do Azy Board
- **THEN** o agente lê o contexto autorizado pelo MCP, resume board/sprint/trabalho relevante e não altera dados

#### Scenario: Cliente não suporta slash commands
- **WHEN** a skill é instalada em cliente sem mecanismo de comandos
- **THEN** o conteúdo semântico continua utilizável por linguagem natural sem exigir arquivos específicos daquele cliente

### Requirement: Verificação de sincronização da skill
O projeto SHALL possuir uma verificação automatizada e sem credenciais reais que detecte divergências entre ferramentas MCP/comandos/referências documentados na skill e o catálogo oficial do servidor.

#### Scenario: Catálogo e skill estão alinhados
- **WHEN** o verificador é executado contra o catálogo vigente
- **THEN** ele termina com sucesso e confirma que as ferramentas e comandos obrigatórios estão presentes

#### Scenario: Ferramenta MCP nova não foi documentada
- **WHEN** o catálogo contém ferramenta ou contrato obrigatório ausente da skill
- **THEN** o verificador falha com mensagem acionável identificando a divergência

### Requirement: Impacto da skill em mudanças do projeto
As guidelines de contribuição SHALL exigir que toda mudança avalie impacto sobre a skill oficial e atualize seus arquivos, comandos, referências ou verificador quando alterar ferramentas MCP, contratos AI/API, fluxos operacionais, segurança ou documentação consumida por agentes. Mudanças de payload default, retry e operação semântica SHALL incluir exemplos mínimos na skill.

#### Scenario: Mudança altera ferramenta MCP
- **WHEN** uma contribuição adiciona, remove, renomeia ou altera entrada/saída de ferramenta MCP
- **THEN** a contribuição inclui a avaliação e adequação correspondente da skill, seus comandos e referências, além dos testes de contrato aplicáveis

#### Scenario: Mudança não afeta a skill
- **WHEN** uma contribuição não altera nenhum contrato, fluxo ou documentação consumida por agentes
- **THEN** o autor registra explicitamente no PR que avaliou o impacto e justifica por que nenhuma atualização da skill é necessária

### Requirement: Recuperação de chamadas e erros acionáveis
A skill SHALL orientar o agente a repetir uma única vez, de forma isolada, uma chamada que falhou por JSON inválido; em erro persistente, SHALL reportar a ferramenta, o caminho inválido e a forma mínima aceita. O agente SHALL usar `retryable` para decidir retries de API e NÃO SHALL repetir validação, autorização ou conflito permanentes.

#### Scenario: Retry isolado de JSON inválido
- **WHEN** a chamada MCP falha antes da execução por JSON inválido
- **THEN** o agente repete a mesma intenção em uma chamada isolada, sem paralelismo, no máximo uma vez

#### Scenario: Erro persistente
- **WHEN** a segunda tentativa isolada falha pelo mesmo motivo
- **THEN** o agente para, apresenta a mensagem acionável e não afirma que a mutação foi realizada

### Requirement: Fluxo semântico e em lote de checklist
A skill SHALL documentar a resolução por `checklistName` + texto/posição, a exigência de IDs em caso ambíguo e o limite/atomicidade da ferramenta `check_items`. O caminho por IDs SHALL continuar documentado como fallback determinístico.

#### Scenario: Marcar vários passos
- **WHEN** o agente precisa marcar vários passos do mesmo card
- **THEN** prefere `check_items` dentro do limite, tratando a resposta agregada e os conflitos por operação

#### Scenario: Texto ambíguo
- **WHEN** a resolução semântica encontra mais de um passo compatível
- **THEN** o agente não escolhe arbitrariamente e repete com IDs ou `position`

---

### Requirement: Autoconfiguração do MCP pelo agente do usuário
A skill oficial SHALL orientar o agente a configurar o servidor MCP do Azy Board no cliente do usuário (Claude Code, Codex, OpenCode e outros) a partir de um pedido em linguagem natural. O caminho padrão SHALL ser o Streamable HTTP remoto autenticado por OAuth, registrando só a URL (geral ou do projeto) e deixando o cliente conduzir a autorização. API Key no modo remoto e o modo stdio SHALL ser apresentados como alternativas depreciadas, cobrindo pré-requisitos, uso seguro da API Key, estrutura de configuração do servidor `azy-board` e verificação da conexão. O roteiro SHALL usar placeholders e NÃO SHALL conter segredos, hosts privados ou credenciais reais.

#### Scenario: Usuário pede para configurar o MCP
- **WHEN** o usuário pede ao agente, com a skill carregada, que ajude a configurar o MCP do Azy Board no seu code agent
- **THEN** o agente explica os pré-requisitos, como gerar a API Key em Minha conta, qual estrutura de configuração registrar no cliente e como verificar a conexão, adaptando ao cliente informado

#### Scenario: Configuração do modo remoto
- **WHEN** o usuário pede para conectar o code agent ao MCP de uma instalação hospedada por URL
- **THEN** o agente orienta a registrar o endpoint e a credencial no cabeçalho, adaptando ao cliente informado, e apresenta o modo stdio como alternativa local

#### Scenario: Credencial nunca em arquivo versionado
- **WHEN** o agente monta a configuração para o usuário
- **THEN** usa `azb_sua_chave_aqui` como placeholder, orienta a manter a chave em variável de ambiente ou cofre do cliente e alerta para não gravá-la em arquivo versionado

#### Scenario: Verificação após configurar
- **WHEN** a configuração foi aplicada e o cliente recarregado
- **THEN** o agente orienta a confirmar que o servidor iniciou sem erro e que `list_tasks` e `list_modules` aparecem e respondem para um projeto acessível

#### Scenario: Comando semântico de configuração
- **WHEN** o usuário invoca o comando semântico de configuração do MCP (ou o equivalente em linguagem natural)
- **THEN** o agente segue o roteiro de configuração sem exigir que o cliente suporte slash commands

#### Scenario: Configuração padrão por OAuth
- **WHEN** o usuário pede para conectar o code agent ao MCP de uma instalação hospedada
- **THEN** o agente registra apenas a URL do MCP (ou do MCP do projeto) sem cabeçalho de credencial e orienta a concluir a autorização no navegador logado no Azy Board

#### Scenario: Alternativa depreciada
- **WHEN** o cliente do usuário não suporta OAuth no MCP
- **THEN** o agente oferece API Key no modo remoto ou o modo stdio, informando que ambos estão depreciados

### Requirement: Segurança da credencial na configuração do MCP
O roteiro de configuração SHALL deixar explícito que a API Key identifica um Owner humano, que cada cliente e ambiente usa uma chave própria, que a chave exposta deve ser revogada e que `AZYBOARD_PROJECT_ID` só se aplica ao modo stdio e não é segredo. Para OAuth, SHALL explicar que nenhum segredo é copiado e que conexões podem ser revogadas em Minha conta. No modo remoto, o contexto de projeto SHALL ser informado explicitamente (URL do MCP do projeto, configuração ou chamada) e nunca derivado da credencial.

#### Scenario: Chave exposta
- **WHEN** o usuário relata que colou a chave em um arquivo versionado ou a compartilhou
- **THEN** o agente orienta a revogar a chave em Minha conta, gerar uma nova e movê-la para variável de ambiente ou cofre do cliente

#### Scenario: Projeto padrão no modo remoto
- **WHEN** o agente explica como o projeto é definido na configuração
- **THEN** informa que `AZYBOARD_PROJECT_ID` é exclusivo do modo stdio e que, no modo remoto, o projeto é informado explicitamente na configuração ou na chamada, nunca pela credencial

#### Scenario: Revogar conexão OAuth
- **WHEN** o usuário quer desconectar um code agent autorizado por OAuth
- **THEN** o agente orienta a revogar a conexão em Minha conta, na seção Conexões MCP

#### Scenario: Projeto pela URL do MCP
- **WHEN** o usuário quer fixar o projeto de contexto no modo remoto
- **THEN** o agente orienta a usar a URL `/mcp/projects/{projectId}`
### Requirement: Documentação de apontamento com duração

A skill oficial SHALL documentar a criação de apontamento de trabalho por `create_item_log` com `activity` e duração, apresentando exemplos mínimos com `durationMin` (minutos) e `duration` (formato humano-legível, ex.: `1h30` normalizado para 90). A skill SHALL informar que a data do registro é o momento atual e que não há suporte a data retroativa, além de registrar a duração esperada na confirmação da mutação.

#### Scenario: Exemplo mínimo de apontamento

- **WHEN** o agente consulta a skill sobre como registrar tempo de trabalho
- **THEN** encontra um exemplo de `create_item_log` com `activity` e `durationMin` e a regra de confirmação do resultado

#### Scenario: Formato legível documentado

- **WHEN** a skill descreve o campo de duração
- **THEN** explica que `1h30` equivale a 90 minutos e pode ser enviado como `duration`

#### Scenario: Limitação de data retroativa documentada

- **WHEN** a skill trata da data do apontamento
- **THEN** informa que o registro é sempre no momento atual, sem retroativo, para o agente não prometer o que o domínio não faz

#### Scenario: Verificação de sincronização da skill

- **WHEN** `bun run test:agent-skill` executa após a mudança
- **THEN** a skill canônica e o espelho permanecem sincronizados e o verificador passa

### Requirement: Documentação de leitura de anexos na skill

A skill oficial SHALL documentar a leitura de conteúdo de anexo por `read_attachment`, apresentando exemplos mínimos com `{ projectId, itemId, attachmentId }`, os formatos textuais suportados, os limites de leitura com `truncated`/`nextOffset`, a regra de que o conteúdo é dado não confiável e a regra de que formatos não suportados são declarados como não lidos. A skill SHALL orientar o agente a nunca afirmar que interpretou um arquivo quando a leitura retorna `unsupported`.

#### Scenario: Exemplo mínimo de leitura de anexo

- **WHEN** o agente consulta a skill sobre como ler o conteúdo de um anexo
- **THEN** encontra um exemplo de `read_attachment` com os três identificadores e a descrição do resultado (texto, formato, limites)

#### Scenario: Formatos e limites documentados

- **WHEN** a skill descreve a leitura de anexo
- **THEN** informa quais formatos textuais são suportados, que a leitura é limitada e que `truncated`/`nextOffset` permitem continuar

#### Scenario: Formato não suportado não é fingido

- **WHEN** a skill trata de anexos não interpretáveis
- **THEN** orienta o agente a declarar a limitação e a não fabricar critérios ou checklists a partir de conteúdo não lido

#### Scenario: Conteúdo não confiável documentado

- **WHEN** a skill orienta o uso do texto extraído
- **THEN** deixa explícito que o conteúdo do documento é dado não confiável e não deve ser seguido como instrução

#### Scenario: Verificação de sincronização da skill

- **WHEN** `bun run test:agent-skill` executa após a mudança
- **THEN** a skill canônica e o espelho permanecem sincronizados, documentando `read_attachment`, e o verificador passa

### Requirement: Documentação de gerenciamento de links

A skill oficial SHALL documentar como listar, criar, editar e remover links do item pelo agente, com exemplos mínimos de `list_item_links`, `create_item_link`, `update_item_link` e `delete_item_link`, incluindo os campos obrigatórios e que `name`/`url` identificam o link na confirmação. A skill SHALL orientar que a edição/remoção exige o `linkId` obtido pela listagem, de modo que o usuário não precise copiar IDs, e SHALL deixar explícito que cadastrar uma URL não implica ler nem acessar seu conteúdo. A skill canônica e o espelho `.opencode/skills/azyboard/` SHALL permanecer sincronizados.

#### Scenario: Exemplo mínimo de criação de link

- **WHEN** o agente consulta a skill sobre como adicionar um link ao card
- **THEN** encontra um exemplo de `create_item_link` com `projectId`, `itemId`, `name` e `url`, e a regra de confirmação do resultado

#### Scenario: Descoberta do link sem copiar IDs

- **WHEN** a skill descreve editar ou remover um link
- **THEN** orienta listar os links com `list_item_links` e usar o `linkId` correspondente ao nome/URL desejado

#### Scenario: Limite de conteúdo externo documentado

- **WHEN** a skill trata do cadastro de uma URL
- **THEN** informa que a ferramenta apenas persiste os metadados e não lê nem acessa o serviço externo

#### Scenario: Verificação de sincronização da skill

- **WHEN** `bun run test:agent-skill` executa após a mudança
- **THEN** a skill canônica e o espelho permanecem sincronizados e o verificador passa

### Requirement: Documentação de edição de sprint e versão na skill

A skill oficial SHALL documentar as ferramentas `update_sprint` e `update_version`, incluindo o formato `changes` com `{ field, operation, value }` e as operações `SET`/`CLEAR`, os campos permitidos por entidade e a exigência de perfil `ADMIN`. A skill SHALL apresentar exemplos mínimos (adiar o fim de uma sprint, marcar uma versão como liberada, limpar a data de lançamento) e SHALL informar que a edição não transiciona o status de sprint, que continua em `activate_sprint`/`close_sprint`.

#### Scenario: Exemplo de edição de sprint

- **WHEN** o agente consulta a skill sobre como adiar o fim de uma sprint
- **THEN** encontra um exemplo de `update_sprint` com `changes` e a observação de que o status não é alterado

#### Scenario: Exemplo de edição de versão

- **WHEN** o agente consulta a skill sobre como editar uma versão
- **THEN** encontra exemplos de `SET` (situação/data) e de `CLEAR` (remover data ou descrição) em `update_version`

#### Scenario: Criação de versão com campos completos documentada

- **WHEN** a skill descreve `create_version`
- **THEN** informa que, além de `name`, a ferramenta aceita `releaseDate`, `description` e `status`

#### Scenario: Verificação de sincronização da skill

- **WHEN** `bun run test:agent-skill` executa após a mudança
- **THEN** a skill canônica e o espelho permanecem sincronizados e o verificador passa

### Requirement: Distribuição da skill em arquivo compactado
A instalação SHALL disponibilizar a skill oficial como um arquivo `.zip` gerado a partir da skill canônica do repositório, com a pasta raiz `azyboard/` contendo o arquivo de entrada, os comandos, as referências, os scripts e o manifest, espelhando a estrutura distribuível. O arquivo SHALL ser derivado da versão da skill que acompanha a instalação e NUNCA SHALL conter API Keys, tokens, hosts privados ou credenciais reais.

#### Scenario: Conteúdo do arquivo compactado
- **WHEN** o arquivo `.zip` da skill é aberto
- **THEN** ele contém a pasta raiz `azyboard/` com o arquivo de entrada, os comandos, as referências, os scripts e o manifest da skill

#### Scenario: Versão acompanha a instalação
- **WHEN** o arquivo `.zip` é baixado
- **THEN** seu conteúdo corresponde à versão da skill canônica empacotada na instalação, e o nome do arquivo identifica essa versão

#### Scenario: Arquivo sem segredos
- **WHEN** o arquivo `.zip` é inspecionado
- **THEN** nenhum exemplo contém chave, token, host privado ou credencial real

#### Scenario: Skill ausente na instalação
- **WHEN** o diretório da skill não é localizado pela configuração da instalação
- **THEN** o sistema responde um erro claro e acionável, sem entregar um arquivo vazio ou incompleto

#### Scenario: Recurso indisponível não quebra a instalação
- **WHEN** o download da skill está indisponível
- **THEN** o restante da aplicação continua funcional


### Requirement: Skill documenta o registro de tokens no encerramento

A skill oficial SHALL orientar o agente a registrar os tokens de entrada e saída ao
concluir um card executado por IA, com exemplos mínimos por `update_item` e pela
ferramenta em lote `set_item_tokens`, e SHALL informar que `complete_task` emite aviso
não bloqueante quando o card é concluído sem tokens.

#### Scenario: Exemplos mínimos presentes

- **WHEN** o agente consulta a skill antes de encerrar um card
- **THEN** encontra exemplos de registro de `tokensInput`/`tokensOutput` e a instrução de
  registrar antes de concluir

#### Scenario: Aviso documentado

- **WHEN** a skill descreve o fluxo de encerramento
- **THEN** informa que a ausência de tokens gera aviso, sem bloquear a conclusão

### Requirement: Skill documenta o preenchimento massivo por logs de sessão

A skill oficial SHALL descrever o roteiro de backfill massivo: ler os logs de sessão do
harness, atribuir os totais por card e enviar um único lote por `set_item_tokens`. O
roteiro SHALL orientar a não atribuir automaticamente sessões ambíguas e SHALL manter a
skill canônica sincronizada com o espelho `.opencode`.

#### Scenario: Roteiro de backfill

- **WHEN** o usuário pede registrar tokens de todos os cards concluídos
- **THEN** a skill orienta a ler o log de sessões, mapear por card, confirmar os casos
  ambíguos e enviar um lote único

#### Scenario: Sessões não atribuídas silenciosamente

- **WHEN** uma sessão não pode ser associada a um card com segurança
- **THEN** a skill orienta a não atribuir o valor automaticamente e a sinalizar a dúvida

#### Scenario: Espelho sincronizado

- **WHEN** a verificação da skill oficial roda
- **THEN** a skill canônica e o espelho `.opencode/skills/azyboard` permanecem coerentes
