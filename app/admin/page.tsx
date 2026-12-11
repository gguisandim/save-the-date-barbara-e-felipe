import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, adminConfigured, adminSessionTokenHash, verifyAdminSession } from "@/lib/admin-session";
import { adminSessionIsActive, listAdminInvitationsWithDiagnostics, type AdminInvitation } from "@/lib/invitations-repository";
import { COUNTRY_NAMES } from "@/lib/invitation";
import { login, logout } from "./actions";
import { removeAddress, decideHousehold } from "./household-actions";
import { listHouseholdDecisions } from "@/lib/admin-households-repository";
import { buildHouseholds, pairKey, type HouseholdDecision } from "@/lib/household-matching";
import styles from "./admin.module.css";

export const metadata: Metadata = { title: "Gerenciamento de convites | Bárbara & Felipe", robots: { index: false, follow: false, nocache: true } };
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
  const errors: Record<string, string> = { autorizacao: "Sessão inválida ou expirada. Entre novamente.", operacao: "Não foi possível concluir a operação. Atualize a página e confira os registros.", senha: "Senha incorreta.", config: "A senha administrativa ainda não está configurada ou não possui 16 caracteres.", limite: "Muitas tentativas. Aguarde até 15 minutos.", banco: "Não foi possível acessar o banco. Confira a configuração e a migração SQL.", origem: "A origem da solicitação administrativa não pôde ser validada." };
const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Belem" });

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ erro?: string | string[]; ok?: string | string[] }> }) {
  const query = await searchParams;
  const message = typeof query.erro === "string" && Object.hasOwn(errors, query.erro) ? errors[query.erro] : undefined;
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  let authorized = false;
  if (verifyAdminSession(token)) {
    try { authorized = await adminSessionIsActive(adminSessionTokenHash(token!)); } catch { authorized = false; }
  }
  if (!authorized) return <main className={styles.shell}><section className={styles.login}>
    <p className={styles.eyebrow}>Bárbara &amp; Felipe</p><h1>Área dos noivos</h1><p>Consulte os endereços para envio dos convites.</p>
    {message && <p role="alert" className={styles.error}>{message}</p>}
    {!adminConfigured() ? <p role="alert" className={styles.error}>Configure ADMIN_PASSWORD na Vercel para liberar o acesso.</p> : <form action={login} className={styles.loginForm}><label htmlFor="password">Senha</label><input id="password" name="password" type="password" required maxLength={512} autoComplete="current-password"/><button type="submit">Entrar</button></form>}
    <a href="/" className={styles.back}>Voltar ao site</a>
  </section></main>;
  let rows: AdminInvitation[] = [];
  let failed = false;
  let corruptedIds: string[] = [];
  let decisions: HouseholdDecision[] = [];
  let householdFailed = false;
  try {
    const result = await listAdminInvitationsWithDiagnostics();
    rows = result.rows;
    corruptedIds = result.corruptedIds;
  } catch { failed = true; }
  if (!failed) {
    try { decisions = await listHouseholdDecisions(adminSessionTokenHash(token!)); }
    catch { householdFailed = true; }
  }
  const households = buildHouseholds(rows, decisions);
  const byId = new Map(rows.map(row => [row.id, row]));
  const cities = new Map<string, number>();
  for (const row of rows) {
    const name = `${row.city}/${row.state} · ${COUNTRY_NAMES[row.country]}`;
    cities.set(name, (cities.get(name) || 0) + 1);
  }
  return <main className={styles.shell}><div className={styles.container}>
    <header className={styles.header}><div><p className={styles.eyebrow}>Bárbara &amp; Felipe · Área privada</p><h1>Endereços dos convidados</h1><p>Consulte os endereços cadastrados para o envio dos convites.</p></div><form action={logout}><button className={styles.secondary} type="submit">Sair</button></form></header>
    {message && <p role="alert" className={styles.error}>{message}</p>}
    {query.ok === "excluido" && <p role="status" className={styles.success}>Endereço excluído do banco.</p>}
    {query.ok === "agrupamento" && <p role="status" className={styles.success}>Decisão de agrupamento salva.</p>}
    {failed ? <p role="alert" className={styles.error}>Não foi possível carregar os registros. Confira o banco, a migração SQL e a chave de criptografia original.</p> : <>
      {corruptedIds.length > 0 && <p role="alert" className={styles.error}>{corruptedIds.length} registro(s) cifrado(s) não puderam ser autenticados e foram isolados da listagem. As exportações permanecem bloqueadas até a correção.</p>}
      <section aria-label="Visão geral" className={styles.stats}>
        <div><span>Endereços cadastrados</span><strong>{rows.length}</strong></div><div><span>Cidades e municípios</span><strong>{cities.size}</strong></div><div><span>Países</span><strong>{new Set(rows.map(row => row.country)).size}</strong></div>
      </section>
      <section className={styles.panel}><h2>Visão geral por cidade</h2>{!cities.size ? <p>Nenhum endereço cadastrado.</p> : <div className={styles.cities}>{Array.from(cities).sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0],"pt-BR")).map(([name, entry]) => <div key={name} className={styles.city}><span>{name}</span><progress max={rows.length} value={entry} aria-label={`${name}: ${entry} cadastros de ${rows.length}`}/><small>{entry} {entry === 1 ? "cadastro" : "cadastros"}</small></div>)}</div>}</section>
      {householdFailed && <p role="alert" className={styles.error}>Não foi possível carregar as decisões de endereço. Confira a migração 003. Os agrupamentos estão desativados até a regularização.</p>}
      {!householdFailed && <section className={styles.panel}>
        <h2>Endereços compartilhados</h2>
        <p>{households.groups.length} grupos de envio · {households.groups.filter(g => g.rows.length > 1).length} grupos com mais de um convidado. A igualdade do endereço não comprova residência em comum.</p>
        {households.conflicts.length > 0 && <p role="alert" className={styles.error}>Existem decisões manuais incompatíveis. A separação tem prioridade; revise as decisões abaixo.</p>}
        {households.suggestions.length > 0 || households.conflicts.length > 0 ? <div className={styles.reviewList}>
          {[...households.conflicts,...households.suggestions].map(pair => <article className={styles.review} key={pairKey(pair.a.id,pair.b.id)}>
            <h3>{pair.a.fullName} / {pair.b.fullName}</h3><p>{pair.reason}</p>
            <div className={styles.compare}><Address row={pair.a}/><Address row={pair.b}/></div>
            <PairForm a={pair.a.id} b={pair.b.id}/>
          </article>)}
        </div> : <p>Nenhum endereço semelhante aguardando revisão.</p>}
        {rows.length > 1 && <details className={styles.manual}><summary>Comparar dois convidados manualmente</summary>
          <form action={decideHousehold} className={styles.manualForm}>
            <label>Primeiro convidado<select name="a" required defaultValue=""><option value="" disabled>Selecione</option>{rows.map(row=><option key={row.id} value={row.id}>{row.fullName} · {row.street}{row.number ? `, ${row.number}` : ""} · {row.city}</option>)}</select></label>
            <label>Segundo convidado<select name="b" required defaultValue=""><option value="" disabled>Selecione</option>{rows.map(row=><option key={row.id} value={row.id}>{row.fullName} · {row.street}{row.number ? `, ${row.number}` : ""} · {row.city}</option>)}</select></label>
            <div className={styles.controls}><button name="decision" value="together">Moram juntos</button><button className={styles.secondary} name="decision" value="separate">Moram separados</button></div>
          </form>
        </details>}
        {households.decisions.length > 0 && <details className={styles.manual}><summary>Decisões manuais ({households.decisions.length})</summary>{households.decisions.map(d=><article className={styles.review} key={pairKey(d.a,d.b)}><h3>{byId.get(d.a)?.fullName} / {byId.get(d.b)?.fullName}</h3><p>{d.together ? "Moram juntos" : "Moram separados"}</p><PairForm a={d.a} b={d.b} clear/></article>)}</details>}
      </section>}
      <section className={styles.panel}><div className={styles.listHeader}><div><h2>Convidados</h2><p>Lista de endereços enviados pelo formulário.</p></div><div className={styles.downloads}><a className={styles.download} href="/admin/export?format=xlsx">Baixar Excel (.xlsx)</a><a className={styles.download} href="/admin/export">Baixar CSV</a></div></div>
      {!rows.length ? <p>Nenhum formulário recebido até o momento.</p> : <div className={styles.list}>{(householdFailed ? rows.map(row=>({rows:[row],manual:false})) : households.groups).map(group => <div className={group.rows.length>1?styles.household:styles.single} key={group.rows.map(row=>row.id).sort().join(":")}>
        {group.rows.length>1 && <div className={styles.groupLabel}>{group.manual ? "Agrupamento com decisão manual" : "Mesmo endereço cadastrado"} · {group.rows.length} convidados</div>}
        {group.rows.map(row => <article className={styles.guest} key={row.id}>
          <div><h3>{row.fullName}</h3><small>Cadastrado em {fmt.format(new Date(row.createdAt))}</small></div>
          <Address row={row}/>
          <details className={styles.delete}><summary>Excluir</summary><p>Excluir definitivamente o cadastro de {row.fullName}?</p><form action={removeAddress}><input type="hidden" name="id" value={row.id}/><input type="hidden" name="confirm" value="yes"/><button className={styles.danger}>Confirmar exclusão</button></form></details>
        </article>)}
        {!householdFailed && group.rows.length>1 && <details className={styles.manual}><summary>Revisar quem mora junto</summary>{group.rows.flatMap((a,i)=>group.rows.slice(i+1).map(b=><div className={styles.review} key={pairKey(a.id,b.id)}><p>{a.fullName} / {b.fullName}</p><PairForm a={a.id} b={b.id}/></div>))}</details>}
      </div>)}</div>}</section>
      <p className={styles.footnote}>Solicitação de convite não equivale à confirmação de presença. A planilha contém dados pessoais; mantenha-a privada.</p>
    </>}
  </div></main>;
}

function Address({row}:{row:AdminInvitation}) {
  return <address>{row.street}{row.country === "BR" ? `, ${row.number}` : ""}{row.complement ? ` — ${row.complement}` : ""}<br/>{row.country === "BR" && `${row.neighborhood} · `}{row.city}/{row.state}<br/>{row.country === "BR" ? `CEP ${row.cep.replace(/^(\d{5})(\d{3})$/, "$1-$2")}` : `${row.country === "CA" ? "Postal Code" : "ZIP Code"} ${row.cep}`}<br/>{COUNTRY_NAMES[row.country]}</address>;
}
function PairForm({a,b,clear=false}:{a:string;b:string;clear?:boolean}) {
  return <form action={decideHousehold} className={styles.controls}><input type="hidden" name="a" value={a}/><input type="hidden" name="b" value={b}/><button name="decision" value="together">Moram juntos</button><button className={styles.secondary} name="decision" value="separate">Moram separados</button>{clear&&<button className={styles.secondary} name="decision" value="clear">Remover decisão</button>}</form>;
}
