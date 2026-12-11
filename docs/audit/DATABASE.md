# Auditoria do banco de dados

## Estado validado

O código usa exclusivamente templates parametrizados do driver `@neondatabase/serverless`; não há concatenação de entrada do usuário em SQL. O cliente HTTP é apropriado para funções serverless e aplica timeout de 10 segundos com `AbortSignal` (`lib/invitations-repository.ts:16`). A URL local detectada usa TLS e endpoint pooled, mas nenhum host, usuário, senha ou nome de banco foi registrado.

Em 11/12/2026, a conexão de `.env.qa` foi validada sem expor valores e introspectada em uma transação confirmada pelo servidor como somente leitura. Metadados Neon de branch, endpoint, projeto e timeline foram guardados apenas como fingerprints. Não houve conexão com o banco configurado em `.env`.

A conexão final foi confirmada como a branch isolada `qa-security`. O endpoint é distinto do endpoint de produção e coincide com o `neon.endpoint_id` reportado pelo próprio servidor. A migração 002 foi introspectada integralmente e as três tabelas estavam vazias antes da primeira escrita.

## Compatibilidade schema/código

O código novo requer, além das colunas existentes:

- `invitation_addresses.submission_key_hash` e `payload_hash`;
- índice único parcial de idempotência;
- índice único de IV;
- `admin_sessions` para revogação;
- `admin_login_attempts` para rate limit compartilhado.

`sql/002_security_hardening.sql` adiciona esses itens sem apagar ou recriptografar registros. Constraints `NOT VALID` protegem novas escritas sem falhar por varredura automática de legado; a unicidade de IV faz um preflight e aborta a migração se encontrar duplicidade.

## Integridade e concorrência

- UUID de registro e IV de 96 bits são gerados com CSPRNG.
- AES-256-GCM autentica o payload; IV e tag são validados em tamanho e Base64 canônico antes da descriptografia (`lib/invitation-crypto.ts:10-48`).
- A transação de envio adquire travas consultivas para IP e chave idempotente em ordem determinística (`lib/invitations-repository.ts:49`), evitando corrida e deadlock entre as duas dimensões.
- A contagem de rate limit e o `INSERT ... RETURNING` acontecem no mesmo commit. A API só informa sucesso quando recebe `inserted` ou encontra replay idêntico já persistido.
- Replays com a mesma chave e payload diferente falham com 409.
- Consultas administrativas são ordenadas por `created_at DESC, id`, oferecendo resultado determinístico.

## Falhas e indisponibilidade

- Todas as operações têm timeout de 10 segundos.
- Erros do Neon retornam resposta genérica 500/503 sem stack trace ou PII.
- O painel falha fechado se a verificação de sessão não alcançar o banco.
- Registros com GCM inválido são isolados no painel e bloqueiam exportações completas.
- O driver HTTP não mantém pool TCP dentro da função; o endpoint Neon pooled continua adequado para Vercel.

## O que não foi possível validar

- Indisponibilidade induzida no serviço Neon e restauração real de backup.
- Concorrência entre regiões/instâncias Vercel; a concorrência real local usou múltiplas requisições contra o mesmo build e a mesma branch Neon.
- Aplicação da migração no banco de produção, que permanece uma etapa de release e não foi autorizada nesta auditoria.

## Resultado da integração

`scripts/security_integration_qa.mjs` executou escrita apenas depois da barreira read-only. Foram confirmados commit/leitura/reinício, idempotência concorrente, rate limit serializado, constraints, AES-GCM, compatibilidade legada, autenticação revogável e exportações reais. A limpeza final foi novamente introspectada em modo somente leitura e confirmou `0` convites, `0` sessões e `0` tentativas administrativas.

O procedimento pendente é aplicar a migração 002 em produção antes do código correspondente, validar as quatro variáveis de produção sem exibir valores e manter backup/guarda da chave fora do repositório.

