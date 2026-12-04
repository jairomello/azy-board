# Design

## Context

A configuração oficial do MCP é mantida em `skills/azyboard/references/mcp-setup.md`, consumida pelos agentes e pela central de ajuda. O runtime já oferece o endpoint Streamable HTTP em `/mcp`; esta change é editorial e não altera API, autenticação nem transporte.

## Goals / Non-Goals

**Goals:**
- Tornar o modo remoto HTTP fácil de identificar para instalações hospedadas.
- Manter instruções de `stdio` separadas, com seus próprios requisitos locais.
- Explicar seleção de projeto e verificação da conexão sem duplicar detalhes de implementação do runtime.

**Non-Goals:**
- Alterar o endpoint MCP, o protocolo, as credenciais ou a configuração do proxy.
- Remover ou mudar o suporte existente ao modo `stdio`.

## Decisions

- Atualizar o guia oficial existente em vez de criar uma página paralela; isso mantém um único roteiro para os agentes e a ajuda.
- Apresentar a URL `/mcp` e o cabeçalho Bearer no fluxo remoto, deixando explícito que esse transporte não inicia um processo local nem depende das variáveis do `stdio`.
- Preservar `stdio` como alternativa local e descrever o projeto por URL, cabeçalho ou argumento da ferramenta conforme o transporte.
- Incluir uma verificação operacional simples com uma ferramenta MCP e o resultado esperado, além de sintomas comuns de conexão.

## Risks / Trade-offs

- [Exemplos de configuração podem divergir entre clientes] → manter exemplos por cliente no guia único e revisar os caminhos de configuração documentados.
- [Autenticação remota pode evoluir independentemente do transporte] → descrever a autenticação como requisito do fluxo, sem alterar o contrato do endpoint nesta change.

## Migration Plan

Não há migração de runtime. Atualizar a documentação versionada e validar links e conteúdo servido pela ajuda. Para reverter, restaurar a versão anterior do guia.
