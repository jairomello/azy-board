---
title: Configurações do Projeto
type: module
order: 7
---

# Configurações do Projeto

As configurações determinam como o projeto é organizado, quem participa dele e quais estruturas apoiam o planejamento e a execução.

## Acessar as configurações

Na barra lateral, **Board** é o pai de **Configurações** e **Dashboard**. Abra **Configurações** e use o submenu, no mesmo estilo do submenu de Admin, para escolher um dos cinco grupos: Geral, Pessoas, Fluxo de trabalho, Planejamento ou Integrações. O grupo escolhido mostra as suas seções abertas, cada uma com título e uma descrição curta.

A página não tem menu interno, atalhos de seção nem busca: a navegação entre grupos fica no submenu da sidebar. O submenu abre automaticamente quando você entra nas Configurações e pode ser recolhido sem sair da página.

O grupo fica no endereço da página (`#geral`, `#pessoas`, `#fluxo`, `#entrega` e `#integracoes`): dá para enviar o link de um grupo, e o botão voltar do navegador devolve o grupo anterior. Endereço sem grupo, ou com um grupo desconhecido, abre **Geral**. Trocar de grupo — pelo submenu, pelo endereço ou por voltar/avançar — grava o campo que estava em edição (como ao sair dele) e fecha como cancelada qualquer confirmação aberta.

No celular, abra o menu lateral e use o mesmo submenu de Configurações no drawer; a escolha do grupo fecha o menu.

**Ajuda**, **Admin** e **Conta** ficam na parte inferior da sidebar, acima do rodapé de projeto e versão, nessa ordem. O grupo Admin mantém o submenu e aparece apenas para Admin e Root.

Membros de Equipe acessam a página em **modo somente leitura**: podem consultar todas as seções e usar a URL do MCP do projeto em **Integrações** para configurar o code agent, mas não veem controles de edição nem os ajustes administrativos do Teams. Gerentes, Admins e Root veem as seções e os controles de administração conforme o papel da pessoa no projeto.

## Grupos e seções

- **Geral**: **Formato do board** (alterna entre `HIERARCHICAL` e `SIMPLE`, com confirmação explícita para conversão), **Aparência** (ícone e cor do projeto) e **Visibilidade do projeto** (restrito ou oculto).
- **Pessoas**: **Gerente Geral do Projeto** e **Membros & Squads**.
- **Fluxo de trabalho**: **Colunas** e **Checklists detalhados**.
- **Planejamento**: **Planejamento** (datas de início e término previstas, pontos e horas planejadas e escopo em texto rico), **Módulos** (só em projetos hierárquicos), **Sprints**, **Versões** e **Centros de Custo**.
- **Integrações**: URL do MCP do projeto (disponível para copiar por membros do projeto, inclusive em modo somente leitura) e integração com o Microsoft Teams (configuração administrativa).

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
