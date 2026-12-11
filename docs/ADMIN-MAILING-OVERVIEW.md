# Painel de endereços e grupos de convite (sem migração)

## Semântica
- Convidados cadastrados: uma linha válida no cadastro por pessoa/formulário.
- Endereços-base distintos: país, estado/província, cidade, rua e número normalizados. Complemento, CEP e bairro não entram na chave-base: divergências são sinalizadas para revisão, não provam coabitação. Sem número reconhecível, o cadastro fica separado. Grafia próxima entre ruas fica como sugestão, não altera a contagem automaticamente.
- Convites estimados: um por grupo manual dentro do endereço-base; pessoas sem grupo contam individualmente, mesmo se seus endereços forem idênticos.
- A tabela existente `admin_household_decisions` guarda pares. Decisões antigas permanecem registradas, mas não há coluna que distinga uma decisão antiga de coabitação de uma nova decisão de envio. Revise os agrupamentos históricos antes de usar a estimativa. Vínculos antigos entre endereços-base diferentes são exibidos separadamente, não afetam a estimativa e podem ser removidos manualmente.
- Em cada cartão, abra “Organizar convites”, selecione membros, crie convite em grupo ou mantenha convites individuais. Repita para cada família. Confirme a divisão e salve. As alterações afetam somente os pares dentro daquele cartão; outros endereços e cadastros não são modificados. Até 100 cadastros por cartão podem ser editados coletivamente. Não há novos campos nem novas tabelas. Não execute SQL de migração adicional.
- CSV e XLSX existentes continuam com uma linha por convidado; a divisão dos convites está no painel. A exclusão individual continua com confirmação e remoção em cascata dos vínculos existentes.

## Segurança e concorrência
A Server Action verifica origem, cookie, sessão ativa, UUIDs, confirmação explícita e partição completa de um endereço-base recalculado no servidor. O banco revalida sessão e existência dos registros, compara as decisões que o usuário viu com as atuais, e persiste os pares necessários em uma única transação com lock de escrita na tabela de decisões. Se outra aba alterar os mesmos pares antes de salvar, a operação é recusada; recarregue a página. Consultas parametrizadas. Não há serviços de endereço externos nem alteração no formulário público.

## Homologação da atualização
Os 23 testes anteriores e 10 novos testes de lógica passaram no Node 22.16.0. A sintaxe dos arquivos TypeScript/TSX modificados passou na transpilação isolada. Não foram instaladas as dependências (pacotes ausentes no cache), portanto o build, typecheck integral, execução do SQL e renderização do painel real não foram homologados neste ambiente.

Antes de publicar:
1. Execute `npm test`, `npm run lint` e `npm run build`.
2. Use exclusivamente `.env.qa` com endpoint isolado e migrações 002/003 existentes. Não utilize o banco de produção para testes de escrita. A suíte anterior `qa:households` utiliza seletores da interface antiga; atualize seu roteiro E2E para esta interface antes de executá-la.
3. Cadastre dados fictícios: cinco pessoas, quatro no mesmo endereço-base (com complementos diferentes) e uma em outro. Verifique 5 convidados e 2 endereços-base. Separe as quatro pessoas em duas famílias e confirme; verifique 3 convites estimados ao total. Teste também 17 pessoas em 3 grupos e 2 individuais (5 convites), BR/CA/US, apartamentos distintos, pesquisa, mobile e persistência após recarregar.
4. Abra duas abas administrativas e altere a mesma divisão em uma delas. A gravação da outra aba deve ser rejeitada. Teste falhas de sessão/CSRF, UUID inválido, cadastro excluído durante edição, exclusão individual e exportações CSV/XLSX. Confira que nenhum outro endereço é afetado. Limpe somente os registros fictícios do QA.
5. Publique após aprovação. Não é necessária outra migração no Neon.
