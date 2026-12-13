# E-mail e entrega de notificações

## Provedores suportados

- **SMTP**: host, porta, TLS (`smtp_secure`), usuário e segredo.
- **Microsoft Graph**: OAuth app-only com tenant Azure AD, client id, segredo e caixa remetente.
- Apenas um provedor fica ativo por tenant.

## Configuração administrativa

As rotas ficam em `/api/tenant/notifications/email` e exigem ADMIN/ROOT e o módulo habilitado:

- `GET` — configuração com segredo mascarado (`hasSecret`, sem ciphertext).
- `PUT` — salva a configuração e exige novo teste.
- `POST /test` — testa a conexão e marca `VALID`/`INVALID`.
- `POST /activate` — ativa somente após teste válido.
- `POST /test-send` — envia uma mensagem de teste.

O segredo é cifrado com AES-GCM (`ASSISTANT_ENCRYPTION_KEY` como chave de instalação) e nunca retorna ao cliente.

## Fila e pausa

- Entregas são criadas na expansão e ficam em `notification_deliveries`.
- O dispatcher roda em rodadas; o intervalo padrão é **5 minutos**.
- Falhas transitórias usam backoff; ao esgotar tentativas viram dead-letter.
- Erro permanente vai direto para dead-letter.
- Falha de autenticação pausa a entrega (`PAUSED`) e deve ser corrigida pelo administrador.
- Antes de enviar, o dispatcher revalida acesso ao projeto e e-mail do destinatário.

## DNS e entregabilidade

Para produção, configure no domínio remetente:

- **SPF** autorizando o provedor SMTP/Graph.
- **DKIM** com a chave fornecida pelo provedor.
- **DMARC** com política compatível com o volume transacional.
- Caixa de teste real e monitoração de dead-letter antes de liberar o tenant.

O Azy Board não gerencia registros DNS nem processa bounce/reclamação nesta V1.

## Boletim diário

- Um resumo por usuário/dia local, com itens configurados como `DIGEST` ou `BOTH`.
- Sem itens elegíveis, nenhum e-mail é enviado.
- O claim usa `notification_digest_runs` e impede duplicidade no mesmo dia local.
