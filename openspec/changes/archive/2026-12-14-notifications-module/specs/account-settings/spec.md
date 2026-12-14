# Spec Delta

## ADDED Requirements

### Requirement: Seção de notificações na página de conta

A página `/account` SHALL apresentar uma seção **Notificações** dentro das configurações da conta, com submenu ou accordion próprio, exibindo a régua completa, o prazo de retenção e o resumo. A seção SHALL NOT ser item do menu global e SHALL NOT existir com o módulo desabilitado. A seção SHALL indicar quando o e-mail está indisponível, sem impedir o ajuste in-app.

#### Scenario: Consultar a seção de notificações
- **WHEN** o usuário autenticado abre `/account` e acessa a seção Notificações
- **THEN** a seção exibe a régua completa, o resumo das preferências e o prazo de retenção dentro da própria conta

#### Scenario: Abrir a régua completa
- **WHEN** o usuário expande a seção Notificações ou o submenu de conta
- **THEN** todos os itens da régua aparecem agrupados, sem sair da página de conta

#### Scenario: Sem item de menu global
- **WHEN** o usuário percorre o menu global do produto
- **THEN** não existe item de menu “Notificações” para as preferências; o acesso ocorre pela conta ou pelo sino

#### Scenario: Módulo desabilitado
- **WHEN** o módulo de notificações está desabilitado no tenant
- **THEN** a seção Notificações não é exibida em `/account` e as demais seções continuam funcionando

#### Scenario: E-mail indisponível no tenant
- **WHEN** o tenant não possui conta de e-mail configurada e validada
- **THEN** a seção informa que o envio externo está inativo e mantém os controles in-app utilizáveis

#### Scenario: Usuário sem e-mail válido
- **WHEN** o usuário não possui e-mail válido
- **THEN** a seção indica a indisponibilidade do canal de e-mail e preserva as demais preferências

## MODIFIED Requirements

### Requirement: Página de configurações de conta
O sistema SHALL disponibilizar a rota `/account` como uma página protegida por autenticação que centraliza as configurações pessoais do usuário. A página SHALL exibir o nome e e-mail do usuário no topo, conter a seção de foto de perfil, a seção de preferências de visibilidade de projetos, a seção de notificações e a seção de API Keys.

#### Scenario: Acesso autenticado à página de conta
- **WHEN** um usuário autenticado navega para `/account`
- **THEN** a página é exibida com nome, e-mail, a seção de foto de perfil, a preferência "Mostrar projetos ocultos", a seção de notificações e a seção de API Keys

#### Scenario: Acesso não autenticado redireciona para login
- **WHEN** um usuário não autenticado acessa `/account`
- **THEN** o sistema redireciona para a tela de login

#### Scenario: Botão de voltar na página de conta
- **WHEN** o usuário clica no botão de voltar
- **THEN** o sistema navega para `/projects`

#### Scenario: Seção de notificações preserva as demais seções
- **WHEN** a seção de notificações é adicionada à página
- **THEN** perfil, senha, aparência, visibilidade de projeto e API Keys continuam presentes e acessíveis na mesma página
