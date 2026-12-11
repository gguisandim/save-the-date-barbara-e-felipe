# Administração: endereços compartilhados e exclusão

Aplicar `sql/003_admin_households.sql` inicialmente na branch `qa-security` e, após homologação, na `main`. A migração é aditiva e não lê os endereços cifrados. Nenhuma variável nova é necessária. Não há dependências novas.

Os agrupamentos são calculados no servidor no carregamento autenticado de `/admin`, usando os endereços já descriptografados para a listagem. O banco guarda somente pares de UUIDs e decisões booleanas; não há geocodificação ou API externa. Igualdade normalizada de rua, número, complemento, cidade, estado, bairro (BR) e código postal sugere um mesmo endereço, não prova de coabitação. Diferenças de complemento, código postal, bairro ou pequenas divergências na rua (mesmo número, mesma cidade/estado/país, mesmo código postal para divergência de grafia) geram sugestões. Números diferentes ou desconhecidos não são agrupados automaticamente. Use a comparação manual para casos não detectados. Decisões de separação prevalecem inclusive em agrupamentos transitivos; decisões contraditórias aparecem para revisão. Os arquivos CSV/XLSX continuam com uma linha por convidado e não incluem decisões de agrupamento.

Exclusão: clicar em Excluir e Confirmar exclusão. A operação é definitiva, usa UUID, exige sessão válida e origem permitida, e elimina as decisões referentes ao registro por FK ON DELETE CASCADE. O envio de novo cadastro após a exclusão continua possível. Não exclua registros reais durante QA.

## Testes locais

```powershell
node --experimental-strip-types --test scripts/household-matching.test.mjs
npm test
npm run lint
npm run build
```

## Homologação no QA isolado (antes do deploy)

1. Confirme o endpoint da branch de QA e carregue explicitamente `.env.qa` com o harness existente. Aplique a migração 003 nessa branch. Não use `.env` de produção.
2. Insira cadastros fictícios BR, CA e US (pelo formulário): dois iguais, dois com complemento divergente, dois de números diferentes. Confira agrupamento, sugestões e separação.
3. Confirme/recuse uma sugestão, atualize o navegador e reinicie a aplicação. A decisão deve persistir. Teste desfazer decisão. Teste duas decisões de união e uma de separação conflitante; a separação deve prevalecer.
4. Teste exclusão de um registro de um grupo. Só o UUID escolhido deve sumir, e as relações devem ser removidas. Os restantes devem permanecer. Confirme nas exportações autenticadas.
5. Teste as novas Server Actions sem cookie, com sessão revogada/expirada e com Origin não permitido: nenhuma escrita. Teste UUID inválido, par igual, registro ausente e requisições repetidas. Confirme ausência de vazamento de dados e cache público.
6. Após a aprovação, faça backup/ponto de recuperação de produção, aplique a migração 003 em main e publique somente os arquivos do patch. Smoke test administrativo com cadastros fictícios autorizados.

Rollback do código: retornar ao deploy anterior. A tabela adicional não impede o funcionamento anterior; não a remova automaticamente. Exclusões confirmadas são definitivas no banco ativo; recuperação depende do mecanismo de backup/restore.

## Homologação da branch `qa-security` — 11/12/2026

**Decisão: GO para aplicar a migração 003 em produção**, antes do código administrativo correspondente e com ponto de recuperação disponível. Nenhum acesso ou alteração foi feito em produção durante a homologação.

Evidências focadas:

- `.env.qa` foi o único arquivo de ambiente carregado; endpoint e branch fingerprints coincidiram com a `qa-security` previamente confirmada.
- Probe PostgreSQL em transação `READ ONLY`: migrações 002 e 003 compatíveis, PK composta, `CHECK` de ordenação, índice secundário e dois FKs `ON DELETE CASCADE`; contagens iniciais `0/0/0/0`.
- Matching: endereço BR idêntico com acento/abreviação, rua semelhante, apartamentos distintos, CA, US, número diferente e grupo automático de três convidados.
- Decisões: juntos, separados, desfazer, conflito manual/automático com separação prioritária e persistência após reinício do servidor.
- Exclusão: confirmação em duas etapas, UUID específico, bloqueio sem sessão e por origem inválida, preservação dos outros 11 registros, cascade das decisões do excluído e manutenção das decisões não relacionadas.
- Integração: indicador atualizado para 11 e CSV atualizado sem o excluído, preservando os demais.
- Segurança: Server Actions autenticadas, CSRF, validação de UUID/par, consultas parametrizadas e integridade referencial aprovadas.
- Limpeza final introspectada em modo somente leitura: `0` convites, `0` sessões, `0` tentativas e `0` decisões.
- Regressão: `npm test` 23/23, `npm run lint` aprovado, `npm run build` aprovado e `npm audit` com 0 vulnerabilidades.

Problema encontrado e corrigido no escopo: no fluxo React Server Action, `confirm=yes` estava somente no botão submitter e podia não integrar o `FormData`; a confirmação passou a usar um campo hidden explícito, mantendo o passo visual “Excluir” → “Confirmar exclusão”. O harness também foi estabilizado para CSS Modules e limpeza transacional por UUID; essas alterações não afetam o layout público.

Condições do GO:

1. Criar backup/ponto de recuperação de produção.
2. Confirmar que a migração 002 permanece aplicada.
3. Aplicar `sql/003_admin_households.sql` antes de publicar o código novo.
4. Não remover automaticamente a tabela em rollback; exclusões reais dependem do backup para recuperação.
