---
title: Configurações do Projeto
type: module
order: 7
---

# Configurações do Projeto

As configurações determinam como o projeto é organizado, quem participa dele e quais estruturas apoiam o planejamento e a execução.

## Acessar as configurações

Na barra lateral, selecione **Configurações**. A página apresenta todas as seções do projeto em accordions e a navegação de retorno fica na própria barra lateral.

Membros de Equipe não acessam a página. Gerentes, Admins e Root veem as seções, e os controles de administração aparecem conforme o papel da pessoa no projeto.

## Seções da página

A página reúne dez seções:

- **Formato do board**: alterna entre os modos `HIERARCHICAL` e `SIMPLE`, com confirmação explícita para conversão.
- **Visibilidade do projeto**: marca o projeto como restrito ou oculto.
- **Planejamento**: datas de início e término previstas, pontos e horas planejadas e escopo em texto rico.
- **Fluxo do Board**, **Pessoas e organização** e as demais seções descritas abaixo.

## Planejamento do projeto (modal)

O planejamento do projeto também pode ser consultado fora do menu de Configurações, numa modal acessível por dois pontos:

- o **nome do projeto no cabeçalho do Board**, que agora é um controle clicável; e
- o botão **Editar** de cada projeto na tela de listagem de projetos.

A modal reúne o nome do projeto, a **Descrição do projeto**, a Data de Início, a Data de Fim Previsto, o Total de Pontos Previsto, o Total de Horas Previsto e o Escopo. Administradores editam os campos ali mesmo; Membros e Visualizadores os veem em modo somente leitura.

A **Descrição do projeto** é o texto simples exibido no card do projeto na tela de listagem de Projetos (o mesmo resumo que aparece abaixo do nome). Ela é diferente do **Escopo**, que é o conteúdo de planejamento em texto rico: mantendo a descrição em texto puro, o que você digita é exatamente o que o card mostra. Gravar a descrição vazia (ou só com espaços) remove o texto e o card volta a exibir a descrição padrão. O campo não aparece na seção **Planejamento** da página de Configurações — ele é editado apenas aqui na modal.

Na modal a gravação é explícita: o rodapé traz **Salvar** e **Cancelar**. As alterações ficam pendentes até você acionar **Salvar** (que envia de uma vez só os campos alterados) e **Cancelar**, a cruz, o ESC ou o clique fora fecham a modal descartando o que não foi salvo. A seção **Planejamento** da página de Configurações continua gravando automaticamente ao sair de cada campo.

Além dos campos de planejamento, a modal traz duas abas de consulta **somente leitura** no escopo do projeto:

- **Todos os links**: todos os links externos cadastrados nos cards do projeto, com a indicação do card de origem de cada um.
- **Todos os anexos**: todos os anexos dos cards do projeto, também com a origem; a aba fica oculta quando os anexos estão desabilitados para a instalação.

Essas abas apenas consultam e abrem/baixam o conteúdo; criar, editar ou remover links e anexos continua sendo feito na modal de cada card.

## Fluxo do Board

- [[07 - Configuracoes do Projeto/Gerenciar Colunas do Board|Gerenciar colunas do Board]]
- [[07 - Configuracoes do Projeto/Mapear Status nas Colunas|Mapear status nas colunas]]
  
  No modo **Clássico** (`LEGACY`), administre colunas com um status base cada. No modo **Mapeado** (`MAPPED`), use **Colunas e status** para agrupar status e definir o padrão de cada coluna. Projetos clássicos existentes podem ser convertidos por um admin; consulte o guia de mapeamento para a prévia e os efeitos da conversão.

## Pessoas e organização

- [[07 - Configuracoes do Projeto/Definir o Gerente Geral|Definir o gerente geral]]
- [[07 - Configuracoes do Projeto/Gerenciar Membros e Papeis|Gerenciar membros e papéis]]
- [[07 - Configuracoes do Projeto/Organizar Squads e Consultar a Estrutura|Organizar squads e consultar a estrutura]]

## Estrutura e planejamento

- [[07 - Configuracoes do Projeto/Gerenciar Centros de Custo|Gerenciar centros de custo]]
- [[07 - Configuracoes do Projeto/Gerenciar Modulos|Gerenciar módulos]]
- [[07 - Configuracoes do Projeto/Gerenciar Versoes|Gerenciar versões]]
- [[07 - Configuracoes do Projeto/Gerenciar Sprints|Gerenciar sprints]]

## Quem pode configurar

Administradores mantêm a estrutura e os participantes. Membros operam o trabalho. Visualizadores consultam as definições sem alterá-las. Consulte a matriz completa em [[10 - Referencia/Perfis e Permissoes|Perfis e permissões]].

## Funcionalidades relacionadas

- [[02 - Projetos/Projetos|Projetos]]
- [[04 - Board e Visualizacoes/Board e Visualizacoes|Board e Visualizações]]
- [[10 - Referencia/Perfis e Permissoes|Perfis e permissões]]
