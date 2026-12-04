# Proposal

## Why

A funcionalidade de status mapeado e a conversão de projetos clássicos estão explicadas no guia dedicado, mas páginas gerais ainda descrevem regras do modo clássico como universais. Isso pode levar pessoas usuárias e agentes a entender incorretamente como status e colunas funcionam em projetos novos ou convertidos.

## What Changes

- Revisar páginas da wiki expostas na Ajuda para distinguir claramente os modos `LEGACY` e `MAPPED`, com links para o guia completo de mapeamento.
- Manter explícito no guia de conversão o que muda, o que é preservado e quando cards podem ser realocados após a conversão.
- Corrigir enunciados gerais das specs de status/card que hoje podem ser lidos como se o `baseStatus` definisse sempre o status do card.
- Substituir o propósito `TBD` da spec `board-status-mapping` por uma descrição durável da capability.
- Registrar como requisito documental que a Ajuda diferencie os comportamentos observáveis dos dois modos, sem alterar o runtime.

## Capabilities

### New Capabilities

Nenhuma.

### Modified Capabilities

- `documentation-integrity`: exigir que a documentação funcional explique de forma coerente as diferenças entre os modos clássico e mapeado e a conversão entre eles.

## Impact

- Wiki servida pela central de Ajuda: páginas de criação/estrutura do projeto, configuração do projeto, status e prioridades e mapeamento de status nas colunas.
- Specs OpenSpec `documentation-integrity`, `board-status-mapping` e `card-management`.
- Nenhuma alteração de API, interface ou comportamento de runtime.
