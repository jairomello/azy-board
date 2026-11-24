# Spec Delta

## MODIFIED Requirements

### Requirement: Seção de checklists nas configurações do projeto

O sistema SHALL exibir, na tela de configurações do projeto, uma seção acessível por ADMIN com o controle "Checklists detalhados", desligado por padrão, acompanhado de texto de apoio que descreva data, responsável e descrição. A seção SHALL ficar no grupo Fluxo de trabalho, após Colunas, sempre aberta. O controle SHALL ser acessível por teclado e SHALL ter os textos traduzidos em pt-BR, en e es.

#### Scenario: Seção visível para administrador
- **WHEN** um ADMIN abre as configurações do projeto no grupo Fluxo de trabalho
- **THEN** a seção de checklists aparece aberta, após Colunas, com o controle desligado quando o projeto está no modo simples

#### Scenario: Estado reflete o projeto
- **WHEN** o projeto já possui `advancedChecklists = true`
- **THEN** o controle aparece ligado ao abrir as configurações

#### Scenario: Mensagem de erro ao salvar
- **WHEN** o salvamento da opção falha
- **THEN** o sistema mantém o valor anterior e exibe mensagem de erro traduzida, sem alterar a apresentação do board
