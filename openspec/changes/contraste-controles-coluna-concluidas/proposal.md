# Proposal

## Why

Os seletores **Ordem** ("Mais recentes") e **Período** ("Todo o período") do
cabeçalho da coluna de concluídas ficam ilegíveis no tema escuro: ao abrir o
dropdown, as opções aparecem com texto claro sobre fundo branco.

Causa: o `<select>` usa `bg-transparent` e `text-muted-foreground`. O popup
nativo do navegador usa o fundo do próprio controle; transparente faz cair no
branco padrão. Como o texto segue o token escuro (claro), o contraste despenca.

Medição em navegador real (Chromium) nos 10 presets de shell × 2 modos:
antes, **10 de 20** combinações abaixo de WCAG AA (escuro entre **2,01:1 e
2,39:1**; AA exige 4,5:1); claro estava em 5,49:1. Depois da correção, **20 de
20** passam (claro 5,49:1, escuro 7,04:1–7,75:1).

## What Changes

- Os dois `<select>` do toolbar da coluna de concluídas passam de `bg-transparent`
  para `bg-surface` — a mesma cor do cabeçalho, então o controle fechado continua
  sem fundo visível, mas o popup nativo recebe o fundo do tema.
- `globals.css` declara `color-scheme: light` em `:root` e `color-scheme: dark`
  em `:root.dark`, para que os controles nativos (popup de `<select>`, calendário
  de `<input type="date">`, checkboxes, barras de rolagem) acompanhem o esquema
  do tema ativo em qualquer um dos presets.
- Testes de regressão: contrato de CSS para as duas declarações de `color-scheme`
  e teste de componente garantindo que os seletores não voltem a `bg-transparent`.

Fora do escopo: trocar `<select>` nativo por um componente próprio, e revisar o
contraste de outros componentes fora do toolbar de concluídas.

## Capabilities

### Modified Capabilities

- `done-column-recency`: os controles do cabeçalho da coluna de concluídas passam
  a exigir legibilidade nos dois temas, incluindo o dropdown aberto.
- `theming`: controles nativos do navegador seguem o esquema do tema ativo.

## Impact

- Web: `DoneColumnToolbar.tsx` (classes do seletor) e `styles/globals.css`
  (`color-scheme` na raiz e na raiz escura).
- Testes: `shell-theme-parity.test.ts` e `done-column-view.test.tsx`.
- Sem mudança de API, banco, migrations ou contratos de evento.
