# documentation-integrity Specification

## Purpose

Definir os papéis de cada fonte de documentação, a geração de referências voláteis a partir do runtime (catálogo MCP, OpenAPI e limites), a fonte única das constantes de limites, a verificação de integridade (artefatos em dia, links internos e afirmações proibidas) e a revisão de documentação na definição de pronto.
## Requirements
### Requirement: Papéis definidos por fonte de documentação
O projeto SHALL definir, em um único índice de documentação, o papel de cada fonte e o que pertence a cada uma: código/schema/runtime como fonte dos contratos, OpenSpec para decisão e comportamento, wiki para uso do produto, README para arquitetura e início rápido, e CHANGELOG para histórico. Nenhum documento SHALL ser usado para replicar fatos que tenham fonte derivável no runtime.

#### Scenario: Índice define os papéis
- **WHEN** um autor consulta o índice de documentação
- **THEN** encontra o papel de cada fonte e a orientação de onde cada tipo de fato deve ser registrado

#### Scenario: Fato volátil não é replicado em prosa
- **WHEN** um documento descreve um contrato volátil (catálogo de ferramentas, rotas ou limites)
- **THEN** ele referencia o artefato derivado do runtime em vez de repetir os valores manualmente

### Requirement: Referências voláteis geradas a partir do runtime
O projeto SHALL gerar a partir do runtime, por comando único, o catálogo de ferramentas MCP (do registry), o documento OpenAPI (dos schemas de validação) e as tabelas de limites do Azy Agent (das constantes compartilhadas). Cada artefato gerado SHALL conter um cabeçalho informando que é gerado automaticamente e o comando para regenerá-lo, e SHALL NOT ser editado manualmente.

#### Scenario: Geração por comando único
- **WHEN** o desenvolvedor executa o comando de geração de documentação
- **THEN** o catálogo MCP, o OpenAPI e as tabelas de limites são escritos com o cabeçalho de origem

#### Scenario: Catálogo reflete o registry
- **WHEN** uma ferramenta MCP é adicionada, removida ou tem seu schema alterado
- **THEN** a regeneração atualiza o catálogo a partir do registry, sem edição manual

#### Scenario: OpenAPI reflete os schemas
- **WHEN** um schema de validação de request ou response muda
- **THEN** o documento OpenAPI gerado reflete a mudança

### Requirement: Fonte única das constantes de limites
Os limites do Azy Agent e do harness SHALL ser definidos em um único módulo compartilhado, consumido pela API, pelo frontend e pela geração de documentação. Nenhum consumidor SHALL manter uma cópia própria dos valores default ou das faixas válidas.

#### Scenario: API consome o módulo único
- **WHEN** a API resolve os limites de governança de um tenant
- **THEN** ela usa as constantes do módulo compartilhado, sem valores locais duplicados

#### Scenario: Frontend consome o módulo único
- **WHEN** o formulário de governança do Root é renderizado
- **THEN** seus valores default e faixas vêm do módulo compartilhado

#### Scenario: Extração preserva o comportamento
- **WHEN** as constantes são extraídas para o módulo compartilhado
- **THEN** os valores efetivos de runtime permanecem os mesmos e são cobertos por testes

### Requirement: Verificação de integridade da documentação
O projeto SHALL manter uma verificação que falhe quando: um artefato gerado divergir do runtime; um link interno relativo de Markdown apontar para um alvo inexistente; ou um documento contiver uma afirmação proibida da lista mantida em um ponto único. A verificação SHALL ser executável por comando único e integrar o fluxo de validação.

#### Scenario: Artefato gerado desatualizado reprova
- **WHEN** o runtime muda e o artefato gerado versionado não é regenerado
- **THEN** a verificação falha indicando o artefato divergente

#### Scenario: Link interno quebrado reprova
- **WHEN** um documento referencia um arquivo relativo inexistente
- **THEN** a verificação falha indicando o link quebrado

#### Scenario: Afirmação proibida reprova
- **WHEN** um documento volta a afirmar um fato sabidamente incorreto (por exemplo, que toda mutação exige aprovação ou que há importação de CSV ligada à interface)
- **THEN** a verificação falha indicando o trecho e o arquivo

#### Scenario: Documentação íntegra passa
- **WHEN** os artefatos gerados estão em dia, os links internos resolvem e não há afirmações proibidas
- **THEN** a verificação conclui com sucesso

### Requirement: Revisão de documentação na definição de pronto
O projeto SHALL incluir a revisão de documentação na definição de pronto, exigindo que contratos voláteis sejam regenerados e que a verificação de integridade esteja verde antes do merge.

#### Scenario: Checklist de PR inclui documentação
- **WHEN** um autor abre um pull request
- **THEN** o checklist exige a atualização dos contratos voláteis via geradores e a verificação de integridade verde

#### Scenario: Contrato volátil alterado sem regeneração é bloqueado
- **WHEN** uma mudança altera um contrato volátil sem regenerar os artefatos
- **THEN** a verificação de integridade falha e o pull request não é considerado pronto

### Requirement: Garantias operacionais vinculadas à versão e evidência
Documentação de release SHALL identificar garantias e limites por perfil como verificados, limitados ou pendentes, vinculando cada garantia verificada a teste/comando, evidência de execução, SHA e data. README/DEPLOY/TESTING SHALL referenciar fontes geradas para limites voláteis e descrever rollback/restore compatível com schema. Diagnósticos históricos SHALL estar sinalizados e ligados à revisão atual e cards de continuidade. Checker SHALL validar links/metadados da matriz e rejeitar status verificado sem prova, além dos contratos existentes de integridade.

#### Scenario: Promessa sem prova
- **WHEN** documentação marca suporte/garantia como verificado sem teste ou evidência aplicável à versão/perfil
- **THEN** gate documental falha ou exige reclassificação explícita para limitado/pendente, sem inventar execução

#### Scenario: Análise histórica consultada
- **WHEN** leitor abre análise original de setembro
- **THEN** encontra sinalização de diagnóstico histórico, ligação para revisão de 2026-10-05 e continuidade T36–T43

#### Scenario: Release com evidência e recuperação
- **WHEN** release candidata é preparada
- **THEN** definição de pronto exige gates essenciais, prova da proteção efetiva, smoke/restore por perfil e documentação de limites/rollback vinculada ao SHA antes de declará-la verificada

### Requirement: Escopo da ajuda definido e verificado

O projeto SHALL definir em um único ponto quais documentos da wiki são expostos na central de ajuda e ao Azy Agent — os módulos e páginas incluídos e as exclusões (documentos internos de controle e de padronização editorial, arquivos de configuração do cofre de markdown e seções técnicas recolhíveis) — e SHALL manter uma verificação automatizada que falhe quando o conteúdo servido divergir dessa definição.

#### Scenario: Escopo definido em um ponto único

- **WHEN** um autor precisa saber o que é exposto na ajuda
- **THEN** encontra a definição em um único lugar, junto do papel da wiki no índice de documentação

#### Scenario: Documento interno exposto reprova

- **WHEN** um documento das pastas internas passa a integrar o conteúdo servido na ajuda
- **THEN** a verificação automatizada falha indicando o documento

#### Scenario: Seção técnica exposta reprova

- **WHEN** a seção técnica recolhível de um guia passa a integrar o conteúdo servido
- **THEN** a verificação automatizada falha indicando a página

#### Scenario: Papel da wiki e escopo da ajuda no índice de documentação

- **WHEN** um autor consulta o índice de documentação do projeto
- **THEN** encontra o papel da wiki como fonte de uso do produto e a indicação de que ela alimenta a central de ajuda e o Azy Agent

### Requirement: Ajuda distingue os modos de status do board
A wiki funcional SHALL explicar as diferenças observáveis entre os modos `LEGACY` e `MAPPED` sempre que descrever a relação entre colunas e status, e SHALL apontar para o guia de mapeamento nas páginas gerais de projeto e configurações.

#### Scenario: Usuário consulta regras gerais de coluna e status
- **WHEN** uma página geral da Ajuda explica status de cards ou colunas
- **THEN** identifica se a regra vale para `LEGACY`, `MAPPED` ou ambos, e informa que no modo mapeado o primeiro status é o padrão da coluna

#### Scenario: Usuário consulta criação ou configuração do projeto
- **WHEN** uma página explica a criação de um projeto, sua estrutura inicial ou as configurações de fluxo
- **THEN** informa que projetos novos nascem com status mapeados e oferece um link para o guia “Mapear status nas colunas”

#### Scenario: Usuário consulta conversão de projeto clássico
- **WHEN** a Ajuda descreve a conversão de `LEGACY` para `MAPPED`
- **THEN** explica a prévia, a preservação de cards e status durante a conversão, os alertas e o efeito da primeira alteração posterior no mapeamento
