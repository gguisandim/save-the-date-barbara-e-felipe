# Irlanda e edição de endereço no admin

Atualização baseada no ZIP `save-the-date-barbara-e-felipe-main (10).zip`. Não requer migração SQL, variáveis de ambiente adicionais ou novas dependências. O ZIP de origem contém as migrações 001–003; não inclui a funcionalidade separada de nomes personalizados (004). Caso a sua cópia local tenha alterações posteriores nesses mesmos arquivos, faça merge em vez de sobrescrever.

## Comportamento

- República da Irlanda (`IE`): nome completo, linha 1, linha 2 opcional, cidade/post town, condado opcional e Eircode opcional recomendado. Aceita código de sete caracteres com ou sem espaço (inclusive D6W); valida sintaxe, não existência. Não consulta serviço externo. Irlanda do Norte usa o sistema postal britânico e não está incluída.
- O admin permite editar apenas o endereço, inclusive mudar o país. O nome, ID, data de criação, hashes de submissão originais e decisões manuais permanecem intactos. O hash de payload continua representando a solicitação original para que um replay da submissão não desfaça uma correção.
- Cada edição é validada no servidor, autorizada por sessão ativa e origem confiável, e grava novo ciphertext/IV/tag AES-GCM. O token de revisão e o compare-and-swap do IV impedem sobrescrever uma edição concorrente. Nenhum IV é enviado ao formulário de edição.
- Indicadores, agrupamentos e downloads são recalculados a partir dos dados salvos. Se o endereço corrigido mudar de agrupamento, revisar os convites e vínculos antigos apresentados no painel. O sistema não altera as decisões manuais por conta própria.
- Para a Irlanda, um Eircode preenchido diferencia endereços-base; casas sem número e sem Eircode ficam separadas. O Eircode ausente é sinalizado para revisão na planilha.

## Teste antes da publicação

Use exclusivamente uma branch Neon isolada de QA, com migrações 001–003 e dados fictícios. Confirme o endpoint e não abra conexão de produção. Execute `npm test`, `npm run lint`, `npm run build`, `npm audit`. Valide pelo navegador:

1. PT e EN, seleção IE, linhas de endereço, condado/Eircode opcionais; Eircode com e sem espaço, inválido, D6W. Envio pela API real e persistência cifrada. Regressão BR/CA/US e ViaCEP apenas para BR.
2. Login admin; abrir Editar endereço, corrigir rua/número/complemento e confirmar; editar país; cancelar e verificar que não grava. Inputs inválidos não gravam. UUID, nome, data, hashes originais, outros registros e decisões preservados. Novo IV e tag autenticável.
3. Abrir dois editores do mesmo cadastro e salvar versões diferentes; a segunda operação desatualizada deve falhar sem sobrescrever. Repetir com sessão revogada e origem incorreta; nenhuma escrita deve ocorrer. Reenviar o formulário com a chave de idempotência original e confirmar que não altera o endereço corrigido.
4. Conferir contagem e agrupamentos após edição (incluindo vínculo antigo entre endereços diferentes), CSV individual/por convite e as três abas XLSX. Conferir Eircode e condado, sem segredos ou metadados internos na planilha.
5. Remover somente os dados fictícios de QA e registrar GO/NO-GO. Não fazer testes destrutivos ou novas migrações em produção. Não fazer commit/push/deploy antes da aprovação.

## Validação neste ambiente

48 testes existentes/novos passaram por `npm test` (40 anteriores, 8 novos). Instalação offline das dependências falhou por falta de pacotes em cache; build/typecheck integral e E2E/Neon real não foram executados. Nenhuma conexão a banco real foi realizada.
