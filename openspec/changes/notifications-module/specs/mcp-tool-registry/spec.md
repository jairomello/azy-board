# Spec Delta

## ADDED Requirements

### Requirement: Ferramentas de notificação no catálogo MCP

O catálogo compartilhado SHALL declarar as ferramentas de notificação com nome estável, descrição, schema, política, risco e vínculo com o feature flag: listagem, detalhe, consulta de preferências, prévia de alteração e aplicação de alteração. As ferramentas SHALL derivar exposição, validação e routing do mesmo descritor, sem listas paralelas, e SHALL ser omitidas do catálogo quando o módulo estiver desabilitado no tenant.

#### Scenario: Catálogo com módulo habilitado
- **WHEN** o módulo está habilitado
- **THEN** as ferramentas de notificação aparecem no catálogo com schema e política derivados do descritor

#### Scenario: Catálogo com módulo desabilitado
- **WHEN** o módulo está desabilitado
- **THEN** o catálogo não lista as ferramentas de notificação

#### Scenario: Descritor incompleto
- **WHEN** uma ferramenta de notificação existe sem descritor completo ou com schema divergente
- **THEN** a verificação de contrato do catálogo falha no CI

#### Scenario: Prévia e aplicação declaradas separadamente
- **WHEN** o catálogo expõe a alteração de preferências
- **THEN** a prévia é uma operação de leitura e a aplicação exige o token produzido por ela

#### Scenario: Routing derivado
- **WHEN** uma ferramenta de notificação é chamada
- **THEN** o routing e a validação usam o mesmo descritor do catálogo, sem tabela auxiliar
