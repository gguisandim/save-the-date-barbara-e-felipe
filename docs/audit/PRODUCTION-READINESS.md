# Prontidão para produção

## Decisão

**GO para commit, push e deploy controlado.** A pessoa responsável confirmou que `DATABASE_URL` local e Vercel Production apontam para a mesma branch Neon `main`, que a migração 002 está aplicada e que as variáveis de runtime críticas estão válidas. A introspecção somente leitura confirmou o schema compatível. O commit/push/deploy e o smoke test estão autorizados. O smoke test ainda está pendente; nenhum registro foi alterado até aqui.

## Verificação de produção — 11/12/2026

- A pessoa responsável confirmou manualmente que `DATABASE_URL` local e a integração Vercel Production apontam para a mesma branch Neon `main`. O endpoint local usa Neon com TLS e é distinto de `.env.qa`.
- A pessoa responsável confirmou no escopo Production a chave original de criptografia, a senha administrativa válida e a origem HTTPS pública, sem compartilhar os valores.
- Uma transação PostgreSQL confirmou `transaction_read_only=on`. Foram verificados, sem consultar conteúdo de registros, as três tabelas (`invitation_addresses`, `admin_sessions`, `admin_login_attempts`), 14 colunas e tipos/nullability usados pelo código, nove índices e oito constraints.
- Os seis checks da tabela de convites estão presentes como `NOT VALID`, conforme definido na migração. Eles protegem novas escritas sem validar retroativamente registros existentes.
- Defaults e coluna identity usados no login/sessões conferem com os `INSERT`s atuais. Nenhuma escrita, contagem ou leitura de payload foi feita.
- `npm test`, `npm run lint` (typecheck), `npm run build` e `npm audit` passaram nesta rodada final; auditoria informou zero vulnerabilidades.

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
| Prontidão para produção | 90/100 | nota da homologação; faltam validar ambiente Vercel e smoke test HTTPS após release autorizado |

## Estado do release

- [x] Correspondência entre `DATABASE_URL` local e Vercel Production confirmada para Neon `main`.
- [x] Migração 002 e schema compatível confirmados em modo somente leitura.
- [x] `INVITATION_DATA_KEY`, `ADMIN_PASSWORD` e `NEXT_PUBLIC_SITE_URL` confirmadas em Production, sem exibir valores.
- [x] Autorização explícita para commit, push e deploy na `main`.
- [ ] Deploy Vercel e smoke test HTTPS não destrutivo.
- [ ] Teste de escrita fictícia e remoção exclusiva do registro criado pelo smoke test.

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
- [x] Login/logout/exportação autenticados contra banco real.
- [x] Correspondência entre `DATABASE_URL` local e Vercel Production confirmada manualmente para Neon `main`.
- [x] `INVITATION_DATA_KEY`, `ADMIN_PASSWORD` e `NEXT_PUBLIC_SITE_URL` confirmadas no escopo Production da Vercel.
- [x] Autorização explícita para commit, push e deploy na `main`.
- [ ] Teste manual final no domínio HTTPS da Vercel.

## Rollback

Se o novo deploy apresentar falha, promova/reimplante na Vercel o deployment de produção anterior conhecido como estável. Mantenha a migração 002 no banco: é aditiva e compatível com o código anterior; não execute SQL reverso, não remova tabelas/colunas e não apague registros. Preserve `INVITATION_DATA_KEY` original — trocá-la impede descriptografar os endereços existentes.

## Riscos residuais

- Restauração real a partir de backup não foi exercitada.
- As constraints `NOT VALID` não certificam os registros históricos; nenhuma validação de dados existentes foi executada, conforme o escopo somente leitura.
- CSP ainda contém `unsafe-inline`, conforme a avaliação QA já documentada.

## Instruções rápidas para os noivos

1. No domínio oficial do site, abra `/admin` e entre com a senha administrativa compartilhada em canal privado.
2. Consulte os endereços e o resumo por cidade/país; use **Baixar CSV** ou **Baixar Excel (.xlsx)** quando precisar enviar os convites.
3. Os arquivos contêm dados pessoais: guarde-os em local privado e não os encaminhe em grupos ou links públicos.
4. Ao terminar, clique em **Sair**. O formulário registra endereço para envio do convite; não confirma presença no casamento.
