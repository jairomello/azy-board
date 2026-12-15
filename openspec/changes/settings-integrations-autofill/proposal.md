# Proposal

## Why

Ao clicar no grupo **Integrações** nas Configurações do projeto com credenciais
salvas no navegador, o campo de token do Teams (`type="password"`) faz o
gerenciador de senhas preencher automaticamente o campo "Buscar configuração"
com o e-mail salvo. A busca passa a ter conteúdo sem o usuário digitar, a tela
troca para "Resultados" e a seção de Integrações some logo depois de aparecer.

## What Changes

- O campo de token do Teams passa a se declarar um novo segredo
  (`autocomplete="new-password"`) e a ignorar gerenciadores de senha, para não
  ser pareado com o login salvo do Azy Board.
- O campo "Buscar configuração" também fica isolado do preenchimento automático
  de credenciais (`autocomplete="off"` e atributos de exclusão dos gerenciadores
  de senha), sem mudar a busca manual.
- Testes de regressão cobrem os atributos dos dois campos e a permanência do
  grupo Integrações ao abri-lo.

## Impact

- `apps/web/src/features/project-settings/components/SettingsNavigationLayout.tsx`
- `apps/web/src/features/project-settings/components/IntegrationSettingsSections.tsx`
- Testes de caracterização/navegação de Configurações
- Spec `settings-accordions`
