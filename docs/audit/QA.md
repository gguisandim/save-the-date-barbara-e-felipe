# Relatório de QA

## Resultado automatizado

| Área | Resultado | Evidência |
|---|---:|---|
| TypeScript/lint | Aprovado | `npm run lint` |
| Build Next.js 15.5.29 | Aprovado | `.env.qa` explícito, sem carga do `.env`; 7 rotas; bundle inicial da home 124 kB |
| Testes unitários de segurança | 7/7 | validação, AES-GCM, sessões, exportações, proxy/origin |
| Testes da abertura | 3/3 | mobile 390, desktop 1440 e reduced motion |
| Cross-browser | Aprovado | Chromium 159, Firefox 159, WebKit 27.2 |
| Responsividade editorial | Aprovado | 320, 390, 430, 768, 1024, 1440, 1920 px |
| Integração Neon real | Aprovado | persistência, concorrência, AES-GCM, autenticação, CSV/XLSX e limpeza 0/0/0 |
| `npm audit` | 0 vulnerabilidades | após PostCSS 8.5.34 |

## Jornadas efetivamente testadas

- Tela de carregamento com veleiro, gate até avanço real do vídeo e fallback determinístico de autoplay.
- Vídeo vertical mobile e horizontal desktop; `muted`, `playsInline`, `preload=auto` e retomada.
- Áudio ligar/desligar e permanência dos controles.
- PT/EN, persistência de idioma e datas numéricas `07.08.2027`/`08.07.2027`.
- Contagem regressiva montada.
- Cinco fotografias iguais no mobile (390 px: 246 × 369 em todos os motores).
- 19 ilustrações náuticas e ausência de `.engraving-fish`.
- Lightbox e fechamento por Escape; a suíte responsiva também validou botão e backdrop.
- Formulário BR/CA/US com payload e `Idempotency-Key`; falha de ViaCEP mantém preenchimento manual.
- API: 422 payload inválido, 403 origem cruzada/ausente, 415 Content-Type, 413 corpo excessivo, 405 método GET.
- `/admin/export` sem autenticação: 401; tela `/admin` não autenticada disponível.
- CSP/HSTS/X-Frame-Options/Referrer-Policy/Permissions-Policy presentes.
- `prefers-reduced-motion`: cinco fotos visíveis e transição 0 s.

## Homologação visual

As capturas estão em `.qa-audit-responsive/` e `.qa-security/` (diretórios ignorados pelo Git). A inspeção visual confirmou:

- ausência de overflow horizontal em todas as sete larguras;
- alinhamento e legibilidade do editorial em 320/390/768/1024/1440/1920;
- imagens sem distorção ou rosto cortado;
- seção larga limitada a 1680 px em 1920;
- abertura e encerramento mantidos;
- controles flutuantes visíveis, ainda que cubram uma pequena área da fotografia enquanto o usuário rola — comportamento existente e funcional.

Durante a homologação, uma captura de 320 px apareceu inicialmente coberta pelo loader porque o script não estabilizava o estado de mídia. A suíte foi corrigida para usar `prefers-reduced-motion` e mídia determinística; a recaptura passou e o lightbox abriu em todas as larguras.

## Testado por simulação

- Respostas de sucesso do formulário nos três países foram interceptadas no navegador para impedir escrita no banco atual.
- Estado de mídia no cross-browser foi simulado para tornar a jornada determinística; a abertura real com fixture MP4 e áudio local foi testada separadamente em Chromium.
- Corrupção de tag, chave incorreta e IVs únicos foram testados em memória.

## Não testado

- Firefox/WebKit em dispositivos físicos; foram usados motores headless oficiais em viewport móvel.
- Acessibilidade com leitor de tela físico. Sem erros de página/console nos três motores e os controles principais têm nomes acessíveis.
- Falha de rede induzida no serviço Neon e restauração a partir de backup; o fail-closed foi validado em código e a recuperação operacional continua sendo responsabilidade de infraestrutura.

## Integração real em 11/12/2026

O `.env.qa` foi carregado explicitamente e contém somente `DATABASE_URL`, `INVITATION_DATA_KEY`, `ADMIN_PASSWORD` e `NEXT_PUBLIC_SITE_URL`. As validações de formato passaram sem registrar valores: Neon com TLS obrigatório, chave Base64 canônica de 32 bytes, senha administrativa com o mínimo exigido e origem pública válida. O probe foi executado em transação confirmada pelo PostgreSQL como `transaction_read_only=on` antes de qualquer escrita.

Os endpoints Neon de QA e produção foram comparados somente por fingerprints e são distintos. O `neon.endpoint_id` retornado pelo servidor coincidiu com o endpoint de `.env.qa`; a branch `qa-security` foi confirmada no console. A introspecção encontrou schema vazio, migração 002 completa e contagens `0/0/0` antes da escrita.

O teste real confirmou: 8 registros cifrados; 12 requisições simultâneas com uma inserção e 11 replays; conflito 409; corrida de rate limit com cinco inserções e três respostas 429; IVs únicos; rejeição de metadados criptográficos inválidos; registro brasileiro legado; persistência após reinício do servidor; adulteração GCM isolada com exportação bloqueada; login, cookie `HttpOnly`/`SameSite=Strict`/`Secure`, sessão armazenada por hash, logout revogável e limite administrativo 5/1; CSV e XLSX autenticados com nove colunas e nove linhas fictícias.

A primeira carga revelou um timeout no rastreamento do próprio harness e a segunda revelou uma tentativa de login não removida por causa da normalização de IP do Next. O tooling foi corrigido e a regressão final passou, encerrando com convites, sessões e tentativas novamente em `0/0/0`. A evidência sanitizada está em `.qa-security/integration-report.json`.

