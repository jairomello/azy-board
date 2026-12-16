# Design

## Context

A página `AdminUsersPage` já usa `overflow-x-auto` no cartão da tabela, mas a soma das colunas (foto, nome, e-mail, grupo, status, último login, convite e ações) ultrapassa a largura `max-w-5xl` usada pelo conteúdo. O resultado visto em produção é o corte visual do botão de ação à direita. O formulário também divide o espaço em quatro colunas iguais, comprimindo o seletor de grupo ao lado do botão.

## Goals / Non-Goals

**Goals:**
- Fazer a tabela caber sem corte em desktop comum, preservando todas as informações e controles.
- Manter rolagem horizontal funcional em larguras menores.
- Reduzir ruído visual sem perder legibilidade nem acessibilidade.

**Non-Goals:**
- Não alterar endpoints, dados, permissões ou textos de tradução.
- Não remover colunas de negócio (status, último login, convite ou ações).

## Decisions

- **Unificar nome e e-mail na célula de usuário:** elimina uma coluna inteira e mantém o vínculo visual entre identidade e endereço. O avatar continua na primeira coluna, conforme o requisito existente. Nomes e e-mails usam `min-w-0` e quebra controlada para não esticar a coluna.
- **Compactar padding e controles:** células passam a `px-3 py-2.5`, cabeçalhos com texto pequeno; o seletor de grupo usa fonte/padding menores; badge e switch de status ficam mais justos; botões de convite e redefinição usam padding compacto e `whitespace-nowrap`.
- **Aumentar a largura da página:** trocar `max-w-5xl` por `max-w-7xl` dá folga em desktop grande sem prejudicar o layout em telas menores.
- **Ajustar a grade do formulário:** a quarta coluna recebe mais espaço (`minmax(0,1.35fr)`) para comportar seletor e botão de cadastro, mantendo o seletor legível.
- **Largura mínima e rolagem:** a tabela recebe uma largura mínima confortável e o contêiner mantém `overflow-x-auto`, garantindo que em celulares/tablets o conteúdo seja alcançado por rolagem em vez de cortado.

## Risks / Trade-offs

- **E-mails longos podem quebrar em duas linhas** → usar quebra apenas quando necessário e manter `title` com o valor completo.
- **Em telas estreitas a rolagem horizontal exige gesto/scroll** → comportamento esperado e preferível ao corte; a tabela mantém cabeçalhos e controles acessíveis.
- **Mudança na estrutura da tabela pode afetar testes existentes** → atualizar os testes para consultar por papéis/labels e validar que nome e e-mail permanecem juntos.
