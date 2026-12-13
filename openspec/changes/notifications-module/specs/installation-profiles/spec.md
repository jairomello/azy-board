# Spec Delta

## ADDED Requirements

### Requirement: Notificações opcionais sem alterar o perfil da instalação

O setup SHALL permitir habilitar ou não o módulo de notificações para o tenant criado, com default desabilitado, sem alterar o perfil `SIMPLE` ou `ADVANCED`, os marcadores da instância ou os serviços exigidos. SIMPLE SHALL continuar operando apenas com SQLite e storage local quando o módulo está desabilitado; ADVANCED SHALL poder operar sem provedor de e-mail. Habilitar ou desabilitar depois SHALL NOT converter o perfil nem exigir reinstalação.

#### Scenario: Setup SIMPLE sem notificações
- **WHEN** o operador escolhe SIMPLE e não habilita notificações
- **THEN** o setup conclui com SQLite e sem PostgreSQL, Redis, SMTP ou Graph, registrando o perfil normalmente

#### Scenario: Setup ADVANCED sem notificações
- **WHEN** o operador escolhe ADVANCED e não habilita notificações
- **THEN** o setup conclui com PostgreSQL e coordenação, sem exigir conta de e-mail

#### Scenario: Escolha de notificações não muda o perfil
- **WHEN** o operador habilita ou desabilita notificações no setup ou depois
- **THEN** o perfil registrado e os marcadores da instalação permanecem inalterados

#### Scenario: Habilitação posterior sem reinstalação
- **WHEN** um ADMIN/ROOT habilita notificações em uma instalação já operante
- **THEN** o módulo passa a existir sem novo setup de perfil, banco ou volume

#### Scenario: Guia de instalação
- **WHEN** o operador consulta a documentação de instalação
- **THEN** encontra a escolha de notificações, o default desabilitado e o requisito de configurar e-mail apenas ao habilitar
