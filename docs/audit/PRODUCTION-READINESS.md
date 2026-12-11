# Prontidão para produção

## Decisão

**NO-GO para entrega aos noivos.** O commit `da199e0` foi enviado à `main` e a Vercel informou deployment concluído. O site público, mídia e formulários passaram no smoke test; três cadastros exclusivamente fictícios foram removidos por ID exato. Mesmo após a pessoa responsável confirmar no dashboard que projeto, variável e deployment estão corretos e após informar novo redeploy, uma requisição HTTPS sem cache a `/admin` continua dizendo que `ADMIN_PASSWORD` não está configurada e não oferece campo de senha. Login, painel e exportações autenticados continuam indisponíveis.

## Verificação de produção — 11/12/2026

- A pessoa responsável confirmou manualmente que `DATABASE_URL` local e a integração Vercel Production apontam para a mesma branch Neon `main`. O endpoint local usa Neon com TLS e é distinto de `.env.qa`.
- A pessoa responsável confirmou no escopo Production a chave original de criptografia, a senha administrativa e a origem HTTPS pública, sem compartilhar os valores. Após a confirmação de correção/redeploy, uma resposta `/admin` com `Cache-Control: no-store` continuou sem campo de senha e exibiu a mensagem de configuração ausente. A variável confirmada não está efetiva no deployment que atende ao domínio, ou o domínio aponta para outro deployment/projeto.
- Uma transação PostgreSQL confirmou `transaction_read_only=on`. Foram verificados, sem consultar conteúdo de registros, as três tabelas (`invitation_addresses`, `admin_sessions`, `admin_login_attempts`), 14 colunas e tipos/nullability usados pelo código, nove índices e oito constraints.
- Os seis checks da tabela de convites estão presentes como `NOT VALID`, conforme definido na migração. Eles protegem novas escritas sem validar retroativamente registros existentes.
- Defaults e coluna identity usados no login/sessões conferem com os `INSERT`s atuais. A verificação de schema não leu payloads; para a limpeza do smoke test, foram consultados apenas IDs.
- `npm test`, `npm run lint` (typecheck), `npm run build` e `npm audit` passaram nesta rodada final; auditoria informou zero vulnerabilidades.
- No smoke HTTPS, a home retornou 200; vídeo e áudio avançaram no Edge instalado; BR, CA e US receberam 201. Os três IDs de teste foram removidos e confirmados ausentes. `/admin/export` sem autenticação retornou 401 e `GET /api/invitations` retornou 405.
- `/admin` retornou 200, mas mostrou “Configure ADMIN_PASSWORD na Vercel para liberar o acesso” mesmo após a confirmação de redeploy e bypass de cache. Não foi possível testar sessão autenticada, visualização de endereços nem downloads CSV/XLSX em produção.

## Pontuações pós-correção

| Dimensão | Nota | Justificativa |
|---|---:|---|
| Segurança geral | 90/100 | origem, CSP, no-store, validação estrita, dependências sem advisories e integração real; CSP ainda usa `unsafe-inline` |
| Segurança do banco | 93/100 | QA isolado aprovado; migração de produção confirmada por introspecção somente leitura |
| Integridade dos dados | 96/100 | AES-GCM real, IV único, constraints, idempotência concorrente, conflito e confirmação pós-commit aprovados |
| Autenticação | 94/100 | login real, cookie defensivo, sessão por hash, rate limit, logout e revogação aprovados |
| Privacidade | 94/100 | payload cifrado no banco, exportação mínima, no-store e nenhum segredo registrado |
| Qualidade dos testes | 94/100 | unitários, regressão, 3 motores, 7 larguras e integração Neon destrutiva com restauração verificada |
| Confiabilidade | 88/100 | reinício, timeout, fail-closed e corrupção cobertos; falha Neon induzida e restauração de backup não executadas |
| Responsividade | 96/100 | sete larguras sem overflow e inspeção visual; dispositivo físico não usado |
| Prontidão para produção | 90/100 | nota da homologação anterior; deployment ativo, mas o painel administrativo não está configurado em runtime |

## Estado do release

- [x] Correspondência entre `DATABASE_URL` local e Vercel Production confirmada para Neon `main`.
- [x] Migração 002 e schema compatível confirmados em modo somente leitura.
- [x] `INVITATION_DATA_KEY` e `NEXT_PUBLIC_SITE_URL` confirmadas pelo smoke de gravação e origem.
- [ ] `ADMIN_PASSWORD` reconhecida pelo deployment ativo — a resposta HTTPS sem cache ainda informa que não está configurada.
- [x] Autorização explícita para commit, push e deploy na `main`.
- [x] Commit/push/deploy e smoke público HTTPS concluídos.
- [x] Escritas fictícias autorizadas removidas somente pelos IDs recém-criados; nenhum conteúdo de cadastro real foi lido.
- [ ] Smoke autenticado do painel e exportações CSV/XLSX após corrigir a variável.

## Checklist de release

- [x] Build, typecheck e testes locais.
- [x] `npm audit` sem vulnerabilidades conhecidas.
- [x] Chromium, Firefox e WebKit headless.
- [x] 320/390/430/768/1024/1440/1920 sem overflow.
- [x] API pública, headers, lightbox, idioma, mídia e formulário por país.
- [x] Nenhum segredo versionado ou embutido no bundle.
- [x] Conexão confirmada como branch Neon `qa-security` isolada.
- [x] Migração 002 integralmente aplicada e introspectada em QA.
- [x] Migração 002 integralmente aplicada e introspectada em produção, somente leitura.
- [x] Confirmação de compatibilidade das colunas/defaults/índices usados pelo código.
- [x] Nenhuma escrita ou alteração de registros na verificação de produção.
- [x] Persistência/concorrência/replay contra banco real.
- [x] Login/logout/exportação autenticados contra o banco real de QA.
- [x] Correspondência entre `DATABASE_URL` local e Vercel Production confirmada manualmente para Neon `main`.
- [ ] `ADMIN_PASSWORD` funcional no deployment Production; a página ativa não a reconhece mesmo após o redeploy informado.
- [x] Autorização explícita para commit, push e deploy na `main`.
- [x] Smoke HTTPS não destrutivo: home, mídia, formulários BR/CA/US e bloqueio das rotas sem autenticação.
- [ ] Login/logout, listagem e downloads autenticados em produção.

## Rollback

Se o novo deploy apresentar falha, promova/reimplante na Vercel o deployment de produção anterior conhecido como estável. Mantenha a migração 002 no banco: é aditiva e compatível com o código anterior; não execute SQL reverso, não remova tabelas/colunas e não apague registros. Preserve `INVITATION_DATA_KEY` original — trocá-la impede descriptografar os endereços existentes.

## Riscos residuais

- O painel está indisponível até que `ADMIN_PASSWORD` esteja aplicada ao deployment Production que atende ao domínio; confirmar projeto, escopo Production, nome exato e deployment/alias ativo no dashboard. Não compartilhar o valor da senha.
- Restauração real a partir de backup não foi exercitada.
- As constraints `NOT VALID` não certificam os registros históricos; nenhuma validação de dados existentes foi executada, conforme o escopo somente leitura.
- CSP ainda contém `unsafe-inline`, conforme a avaliação QA já documentada.

## Instruções rápidas para os noivos

1. No domínio oficial do site, abra `/admin` e entre com a senha administrativa compartilhada em canal privado.
2. Consulte os endereços e o resumo por cidade/país; use **Baixar CSV** ou **Baixar Excel (.xlsx)** quando precisar enviar os convites.
3. Os arquivos contêm dados pessoais: guarde-os em local privado e não os encaminhe em grupos ou links públicos.
4. Ao terminar, clique em **Sair**. O formulário registra endereço para envio do convite; não confirma presença no casamento.
