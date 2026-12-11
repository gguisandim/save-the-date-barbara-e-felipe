# Bárbara & Felipe — Save the Date

Experiência editorial mobile-first em Next.js 15, React 19 e TypeScript. O convite percorre três seções consecutivas em rolagem vertical natural: abertura oceânica, composição fotográfica e formulário de convite. O áudio permanece montado e contínuo durante toda a navegação.

O conteúdo possui traduções editoriais próprias para português brasileiro e inglês, centralizadas em `lib/i18n.ts`. O seletor `PT / EN` troca o idioma sem recarregar a página, atualiza o atributo `lang` do documento e guarda a preferência em `localStorage`, sem reiniciar áudio, animações ou posição da rolagem.

## Executar localmente

Requer Node.js 22 ou superior e usa o driver HTTP oficial do Neon para PostgreSQL.

```bash
npm install
npm run dev
```

Produção:

```bash
npm run build
npm run start
```

## Configuração

Copie `.env.example` para `.env.local` em desenvolvimento ou configure as mesmas variáveis no ambiente de hospedagem:

```env
DATABASE_URL=postgresql://usuario:senha@host/banco?sslmode=require
INVITATION_DATA_KEY=chave-base64-de-32-bytes
NEXT_PUBLIC_SITE_URL=https://seu-dominio.com.br
ADMIN_PASSWORD=senha-aleatoria-com-16-ou-mais-caracteres
```

Gere a chave de criptografia com:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

- `INVITATION_DATA_KEY` é obrigatória para gravar ou exportar registros, inclusive localmente. Nunca a versione; mantenha a chave original.
- `DATABASE_URL` é obrigatória para a persistência e é configurada automaticamente pela integração Neon/Vercel. Use um banco de teste separado para desenvolvimento.
- `NEXT_PUBLIC_SITE_URL` define a URL absoluta usada nos metadados sociais.
- `ADMIN_PASSWORD` deve ter no mínimo 16 caracteres; a troca invalida imediatamente a assinatura de todas as sessões.
- Não configure credenciais de produção no navegador, nem prefixe segredos com `NEXT_PUBLIC_`.

## Persistência e privacidade

Os endereços são gravados no PostgreSQL do Neon. Cada payload é criptografado com AES-256-GCM e IV aleatório; o banco guarda apenas o conteúdo cifrado, metadados técnicos e um hash irreversível do endereço de rede usado para limitar abuso. A API expõe somente `POST /api/invitations`: não existe rota pública de listagem ou leitura.

O formulário valida os campos no navegador e o endpoint repete a validação no servidor. A API limita o corpo real da requisição, verifica a origem, usa campo-isca contra robôs e aplica limite de cinco envios por hora por hash. Cada tentativa recebe uma chave de idempotência; reenvios idênticos confirmam o registro existente e payloads diferentes com a mesma chave são rejeitados. A verificação do limite, da idempotência e a gravação acontecem na mesma transação PostgreSQL com travas consultivas ordenadas (Read Committed). Não há rota pública de consulta.

## Fotografias

As fotos selecionadas do ZIP foram convertidas para WebP em `public/photos`, com até 2400 px e qualidade 86–90. O componente `next/image` entrega dimensões responsivas e lazy loading para todas as imagens abaixo da dobra. Para regenerar os ativos:

```bash
node scripts/prepare_photos.mjs <pasta-com-jpgs> public/photos
```

## Mídia da abertura e som

A abertura utiliza somente os dois vídeos principais da Pexels, centralizados em `OCEAN_MEDIA` dentro de `lib/event.ts`:

- vídeo horizontal `30970653 / 13239312_1920_1080_30fps.mp4` para telas largas;
- vídeo vertical `32599724 / 13901186_1080_1920_25fps.mp4` para telas de até 767 px.

A tela de carregamento usa o veleiro original animado. O conteúdo fica bloqueado até o vídeo estar reproduzindo e seu relógio avançar pelo menos 120 ms. Se o autoplay for bloqueado, aparece um botão para iniciar a experiência; após 15 segundos de espera, aparece a opção de tentar novamente. Não há liberação automática com o vídeo parado. Para `prefers-reduced-motion`, a abertura estática permanece disponível por acessibilidade.

A trilha usa `public/media/oceano-instrumental.m4a`, áudio instrumental enviado pelo usuário (AAC, aproximadamente 4min42s). O player pré-carrega a música e tenta iniciar assim que o vídeo estiver em reprodução, antes de liberar a abertura. Se o navegador bloquear áudio automático, o carregador oferece “Entrar com música”; o clique chama `play()` diretamente, sem perder a autorização do gesto. A trilha permanece em loop durante a rolagem, sem misturar o antigo som de praia. O vídeo fica mudo e o controle permite desligar ou religar a música. O áudio inicia sem fade a partir de volume zero; em iOS prevalece o volume do dispositivo.

## Data e local do evento

Edite `lib/event.ts`. A data oficial é 07 de agosto de 2027 e o local é Casa Cachoeiri, Av. Farol Velho s/n, Ilha do Ataláia, Salinópolis/PA, Farol Velho. Como o horário da cerimônia não foi informado, a contagem regressiva usa provisoriamente 00h00 em `America/Belem`; esse identificador IANA representa o fuso horário regional, não o local do casamento.

## Validação visual

`npm run test:opening` verifica a lógica do relógio de reprodução. Com o site rodando, `npm run qa:opening` verifica a seleção dos vídeos e a liberação da abertura no navegador usando um vídeo de teste local, sem depender da CDN.

`scripts/visual_qa.mjs` usa Chrome DevTools Protocol contra uma instância Chromium já iniciada com porta de depuração. Ele percorre as três seções em 1440, 820 e 390 px, registra capturas e verifica rolagem natural, revelação das fotografias, persistência e fallback do áudio, continuidade sonora durante a troca de idioma, preferência PT/EN, validações traduzidas, `prefers-reduced-motion` e rolagem interna do formulário.

O site respeita `prefers-reduced-motion` e mantém a trilha musical ativa durante toda a rolagem até que a pessoa o desligue.

Com a aplicação de QA em execução, a auditoria de respostas da API e do conteúdo cifrado pode ser repetida com:

```bash
QA_URL=http://localhost:3100 QA_DATABASE_URL=<url-do-banco-de-teste> npm run qa:security
```

## Publicação na Vercel com Neon

1. Confirme `DATABASE_URL`, `INVITATION_DATA_KEY` e `NEXT_PUBLIC_SITE_URL` em Production.
2. Execute `sql/001_invitation_addresses.sql` e depois `sql/002_security_hardening.sql` no SQL Editor do Neon, na mesma branch/banco da conexão de produção. Ambos são não destrutivos e idempotentes; a segunda migração deve ser aplicada antes do código novo.
3. Execute `npm install`, `npm run lint` e `npm run build`; faça commit do código e do lockfile, sem arquivos de ambiente, e publique.
4. Envie um formulário fictício e verifique `SELECT COUNT(*) FROM invitation_addresses;` no Neon. Uma resposta HTTP 201 deve acrescentar um registro cifrado. Exclua registros de teste identificados pelo ID.

A migração troca o armazenamento, mas não importa registros SQLite antigos automaticamente. O QA de segurança exige um banco de teste com pelo menos um envio fictício já registrado. Não compartilhe a branch de produção com os previews que receberão testes.

## Exportação privada dos convidados

No computador autorizado, configure `DATABASE_URL` (banco a exportar) e a chave ORIGINAL `INVITATION_DATA_KEY` em `.env.local`, que é ignorado pelo Git. Obtenha a URL no Neon e a chave em seu gerenciador de senhas. Execute:

```bash
npm run export:invitations
```

O script descriptografa os dados localmente e escreve `.data/convidados-<data>.csv` (pasta ignorada pelo Git), com separador `;` e BOM UTF-8. Não há endpoint administrativo público. Proteja o CSV, que contém dados pessoais em texto claro. Não publique o arquivo.

## Área privada dos noivos

1. No SQL Editor do Neon, execute `sql/002_security_hardening.sql` no banco das solicitações. A migração preserva os registros existentes e cria a tabela de sessões revogáveis e o rate limiting compartilhado. `sql/admin.sql` permanece compatível para instalações anteriores.
2. Na Vercel, crie a variável secreta `ADMIN_PASSWORD` em Production. Use uma senha aleatória forte (mínimo 16 caracteres; exemplo de geração: `node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"`). Preserve `INVITATION_DATA_KEY` original e `DATABASE_URL`.
3. Publique o código e abra `/admin`. O painel exibe endereços cadastrados e totais por cidade e estado. As exportações privadas baixam CSV UTF-8 ou Excel (.xlsx). A coluna antiga `received_at`, se existir, não é utilizada nem removida. Não é um RSVP e não consulta transportadoras.
4. Sessão de oito horas com cookie HttpOnly, SameSite Strict e Secure em produção; login limitado a cinco tentativas por IP e quarenta no total em 15 minutos, persistido no Neon. Trocar a senha invalida as sessões. Não compartilhe planilhas publicamente.

### Endereços internacionais

O formulário começa com a escolha do país (Brasil, Canadá ou Estados Unidos). O ViaCEP continua exclusivo do Brasil. Canadá solicita o endereço de rua completo (incluindo o número, quando aplicável), cidade, província/território e código postal alfanumérico; EUA solicitam o endereço de rua completo (incluindo o número, quando aplicável), cidade, estado e ZIP (5 dígitos ou ZIP+4). Unidade/apartamento é opcional. Nome completo é solicitado em todos os países. A validação de formato ocorre também no servidor; não verifica a existência física do endereço internacional.

O país (`BR`, `CA`, `US`) integra o JSON criptografado em `encrypted_payload`. Não é necessária migração SQL ou alteração de variáveis de ambiente. Registros anteriores e clientes antigos sem campo país são interpretados como brasileiros. O painel e as exportações CSV/XLSX incluem o país e usam as colunas comuns de endereço.

### Uso rápido do painel

No domínio oficial do site, abra `/admin` e entre com a senha administrativa compartilhada em privado. Consulte os endereços e o resumo por cidade/país; use **Baixar CSV** ou **Baixar Excel (.xlsx)** para preparar os envios. Mantenha os arquivos privados e clique em **Sair** ao terminar. O cadastro de endereço não confirma presença.
