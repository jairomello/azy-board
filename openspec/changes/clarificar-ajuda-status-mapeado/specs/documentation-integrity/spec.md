# Spec Delta

## ADDED Requirements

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
