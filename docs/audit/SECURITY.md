# Auditoria de segurança

Data da auditoria: 11 de dezembro de 2026. Escopo: código local, build de produção e aplicação local. Nenhum valor de segredo foi registrado neste documento.

## Resumo executivo

Foram corrigidos sete achados de severidade Alta/Média e dois de severidade Baixa. Não foram encontrados segredos versionados, identificadores de segredo nos bundles estáticos ou rotas públicas de leitura de convidados. O `npm audit` final retornou zero vulnerabilidades após o override compatível do PostCSS.

O sistema passou na integração real da branch Neon `qa-security`, incluindo persistência, concorrência, criptografia, autenticação e exportação. A promoção continua condicionada a aplicar `sql/002_security_hardening.sql` e validar os quatro valores de produção antes de qualquer deploy autorizado.

## Achados e correções

### Alta — reenvios podiam criar registros duplicados

- Arquivo/linha original: `app/api/invitations/route.ts` e `lib/invitations-repository.ts` (fluxo anterior não possuía chave idempotente).
- Causa raiz: duplo clique era mitigado apenas por estado React e uma resposta perdida podia ser reenviada como nova gravação.
- Evidência sanitizada: duas requisições válidas equivalentes recebiam UUIDs e IVs diferentes; não existia chave estável para reconciliá-las.
- Impacto: registros duplicados e possibilidade de a interface não distinguir persistência concluída de falha de rede.
- Correção: `Idempotency-Key` obrigatória em `app/api/invitations/route.ts:32`, hashes HMAC separados por finalidade e transação com travas consultivas ordenadas em `lib/invitations-repository.ts:36`. Replay idêntico retorna sucesso; mesma chave com conteúdo diferente retorna 409.
- Teste de regressão: uma corrida real de 12 requisições produziu exatamente um 201 e 11 replays 200; payload divergente retornou 409. O rate limit concorrente inseriu cinco registros e bloqueou três.
- Risco residual: a corrida real usou o build local contra Neon QA, não múltiplas regiões Vercel.

### Alta — logout não revogava uma cópia roubada da sessão

- Arquivo/linha original: `lib/admin-session.ts` e `app/admin/actions.ts` (token puramente stateless).
- Causa raiz: logout removia somente o cookie do navegador.
- Evidência sanitizada: uma cópia anterior do token continuaria válida por até oito horas.
- Impacto: sessão capturada poderia sobreviver ao logout.
- Correção: armazenamento apenas do SHA-256 do token em `admin_sessions`, consulta fail-closed em `app/admin/page.tsx:21` e `app/admin/export/route.ts:13`, revogação em `app/admin/actions.ts:39`. A assinatura continua vinculada à senha, portanto troca de senha também invalida tokens.
- Teste de regressão: login real criou somente o hash da sessão; o cookie foi `HttpOnly`, `SameSite=Strict` e `Secure`; logout removeu a sessão e a exportação voltou a 401.
- Risco residual: depende da migração `sql/002_security_hardening.sql:51` aplicada em produção antes do deploy.

### Alta — dependência transitiva PostCSS vulnerável

- Arquivo/linha: `package.json` (`overrides`) e `package-lock.json`.
- Causa raiz: Next 15.5.29 resolvia PostCSS 8.4.31, afetado por divulgações de leitura de arquivos/source maps e stringify inseguro.
- Evidência sanitizada: `npm audit` inicial indicou GHSA-6g55-p6wh-862q, GHSA-fxqj-rqcc-2cmp, GHSA-r28c-9q8g-f849 e GHSA-qx2v-qp2m-jg93.
- Impacto: exposição de arquivo em pipelines que processassem CSS controlado por atacante; o projeto não recebe CSS do usuário, reduzindo a explorabilidade em runtime.
- Correção: override para PostCSS 8.5.34, sem atualização major do Next.
- Teste de regressão: `npm audit` final: 0 vulnerabilidades; build de produção aprovado.
- Risco residual: acompanhar advisories do Next/PostCSS e remover o override quando a árvore oficial incorporar a versão corrigida.

### Média — confiança implícita em cabeçalhos de IP

- Arquivo/linha original: `app/api/invitations/route.ts` e `app/admin/actions.ts`.
- Causa raiz: leitura direta de `x-forwarded-for` em qualquer hospedagem.
- Evidência sanitizada: em um servidor sem proxy que sobrescreva o cabeçalho, um cliente poderia rotacionar o valor e contornar o rate limit.
- Impacto: spam e força bruta distribuída por cabeçalho forjado.
- Correção: `lib/request-security.ts:10` confia automaticamente em cabeçalhos sobrescritos pela Vercel e, fora dela, somente quando `TRUST_PROXY_HEADERS=true` é explicitamente configurado.
- Teste de regressão: três cenários de confiança em `scripts/security-unit.test.mjs`.
- Risco residual: rate limiting por IP não substitui WAF/CAPTCHA sob abuso distribuído; avaliar Vercel Firewall se houver tráfego hostil.

### Média — validação truncava entradas longas silenciosamente

- Arquivo/linha original: `lib/invitation.ts` (`slice` em `cleanText`).
- Causa raiz: o backend aceitava dados excessivos e os reduzia sem informar o convidado.
- Impacto: endereço persistido diferente do informado e potencial perda de entrega.
- Correção: limites explícitos e erro por campo em `lib/invitation.ts`; chaves inesperadas são rejeitadas na API (`app/api/invitations/route.ts:52`). Nomes Unicode e monônimos continuam aceitos.
- Teste de regressão: BR/CA/US, estados incompatíveis, Unicode, campo longo e mass assignment em `scripts/security-unit.test.mjs`.
- Risco residual: validação confirma formato, não a existência física do endereço.

### Média — headers defensivos incompletos

- Arquivo/linha original: `next.config.ts`.
- Causa raiz: ausência de CSP e HSTS.
- Impacto: menor contenção de XSS, framing e downgrade.
- Correção: CSP, HSTS, `frame-ancestors 'none'`, `object-src 'none'`, COOP, Permissions-Policy e no-store de API/admin em `next.config.ts:27-43`.
- Teste de regressão: headers presentes no build servido e validados por `scripts/full_qa.mjs`.
- Risco residual: `script-src 'unsafe-inline'` permanece para compatibilidade com a hidratação do Next 15. Uma CSP com nonce exigiria middleware dinâmico e deve ser uma melhoria futura.

### Média — um registro cifrado corrompido derrubava toda a listagem

- Arquivo/linha original: `lib/invitations-repository.ts`.
- Causa raiz: descriptografia era feita em um único `map`; uma tag inválida interrompia tudo.
- Impacto: indisponibilidade do painel e das exportações.
- Correção: isolamento por registro em `lib/invitations-repository.ts:86`; o painel alerta a quantidade, enquanto exportações falham de forma segura para não produzir arquivo parcial.
- Teste de regressão: além dos unitários, uma tag real foi adulterada em QA; o painel isolou exatamente um registro, a exportação retornou 503 e a tag foi restaurada.
- Risco residual: recuperação do conteúdo cifrado é impossível sem a chave correta; backups e gestão de chaves continuam obrigatórios.

### Baixa — exportação incluía dado não necessário

- Arquivo/linha original: `lib/admin-csv.ts`.
- Causa raiz: a data de cadastro era exportada apesar de não ser necessária para postagem.
- Impacto: violação mínima do princípio de minimização da LGPD.
- Correção: exportações contêm apenas nove colunas postais em `lib/admin-csv.ts:4`.
- Teste de regressão: a suíte confirma ausência da coluna e preservação do zero inicial.
- Risco residual: nome e endereço continuam sendo dados pessoais; os arquivos devem permanecer privados e ter retenção limitada.

### Informativa — segredos e bundles

- `git ls-files` encontrou somente `.env.example`; `.env` não é versionado.
- Busca sanitizada em todo o histórico encontrou apenas o exemplo de URL do README.
- Busca em `.next/static/**/*.js` não encontrou `DATABASE_URL`, `INVITATION_DATA_KEY`, `ADMIN_PASSWORD` nem URL PostgreSQL.
- Logs e respostas de persistência não incluem payload, consulta ou credencial.

## Referências técnicas

- Vercel Request Headers: https://vercel.com/docs/headers/request-headers
- Neon serverless driver configuration: https://github.com/neondatabase/serverless/blob/main/CONFIG.md
- OWASP Session Management Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
- OWASP CSV Injection: https://owasp.org/www-community/attacks/CSV_Injection

