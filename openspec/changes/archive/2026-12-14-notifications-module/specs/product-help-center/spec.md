# Spec Delta

## ADDED Requirements

### Requirement: Módulo de notificações na central de ajuda

A central de ajuda SHALL incluir um módulo **Notificações** com páginas sobre sino, lista/detalhe, preferências na conta, boletim, convites, administração e solução de problemas, servidas a partir da documentação versionada. O módulo SHALL aparecer no índice e nas rotas apenas quando o flag de notificações estiver habilitado no tenant; com o flag desabilitado, o módulo e suas páginas SHALL NOT ser expostos.

#### Scenario: Módulo visível com flag habilitado
- **WHEN** o usuário abre a central de ajuda em um tenant com notificações habilitadas
- **THEN** o índice exibe o módulo Notificações e suas páginas na ordem da documentação

#### Scenario: Módulo ausente com flag desabilitado
- **WHEN** o usuário abre a central de ajuda em um tenant com notificações desabilitadas
- **THEN** o módulo Notificações não aparece no índice

#### Scenario: Acesso direto com flag desabilitado
- **WHEN** o usuário acessa diretamente a rota de uma página de notificações com o flag desabilitado
- **THEN** a ajuda responde como página não encontrada, sem revelar o conteúdo

#### Scenario: Conteúdo versionado
- **WHEN** uma página do módulo é alterada na documentação
- **THEN** a central passa a servir o conteúdo atualizado e o hash/versão correspondente

#### Scenario: Acesso autenticado
- **WHEN** uma sessão não autenticada tenta abrir o módulo de notificações
- **THEN** o acesso é negado sem servir o conteúdo como recurso público
