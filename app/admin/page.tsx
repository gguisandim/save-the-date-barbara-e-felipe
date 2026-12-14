import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, adminConfigured, adminSessionTokenHash, verifyAdminSession } from "@/lib/admin-session";
import { adminSessionIsActive, listAdminInvitationsWithDiagnostics, type AdminInvitation } from "@/lib/invitations-repository";
import { COUNTRY_NAMES } from "@/lib/invitation";
import { login, logout } from "./actions";
import { decideHousehold } from "./household-actions";
import { listHouseholdDecisions } from "@/lib/admin-households-repository";
import { pairKey, type HouseholdDecision } from "@/lib/household-matching";
import { buildMailingOverview } from "@/lib/mailing-overview";
import MailingGroups from "./MailingGroups";
import styles from "./admin.module.css";

export const metadata: Metadata = { title: "Gerenciamento de convites | Bárbara & Felipe", robots: { index: false, follow: false, nocache: true } };
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
  const errors: Record<string, string> = { autorizacao: "Sessão inválida ou expirada. Entre novamente.", endereco: "Endereço inválido. Confira os campos e tente novamente.", operacao: "Não foi possível concluir a operação. Atualize a página e confira os registros.", senha: "Senha incorreta.", config: "A senha administrativa ainda não está configurada ou não possui 16 caracteres.", limite: "Muitas tentativas. Aguarde até 15 minutos.", banco: "Não foi possível acessar o banco. Confira a configuração e a migração SQL.", desatualizado: "A divisão ou os convidados foram alterados. Atualize o painel e revise novamente.", origem: "A origem da solicitação administrativa não pôde ser validada." };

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
  const overview = buildMailingOverview(rows, decisions);
  const cities = new Map<string, {addresses:number;guests:number}>();
  for (const bucket of overview.buckets) {
    const row=bucket.rows[0];
    const name=`${row.city}${row.state?`/${row.state}`:""} · ${COUNTRY_NAMES[row.country]}`;
    const key=name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
    const existing=cities.get(key) || {addresses:0,guests:0};
    existing.addresses++; existing.guests+=bucket.rows.length; cities.set(key,existing);
  }
  const cityNames = new Map(overview.buckets.map(({rows:[r]})=>{const name=`${r.city}${r.state?`/${r.state}`:""} · ${COUNTRY_NAMES[r.country]}`;return [name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase(),name] as const;}));
  return <main className={styles.shell}><div className={styles.container}>
    <header className={styles.header}><div><p className={styles.eyebrow}>Bárbara &amp; Felipe · Área privada</p><h1>Endereços dos convidados</h1><p>Consulte os endereços cadastrados para o envio dos convites.</p></div><form action={logout}><button className={styles.secondary} type="submit">Sair</button></form></header>
    {message && <p role="alert" className={styles.error}>{message}</p>}
    {query.ok === "endereco" && <p role="status" className={styles.success}>Endereço atualizado. Confira os grupos de convite após a correção.</p>}
    {query.ok === "excluido" && <p role="status" className={styles.success}>Endereço excluído do banco.</p>}
    {query.ok === "agrupamento" && <p role="status" className={styles.success}>Decisão de agrupamento salva.</p>}
    {failed ? <p role="alert" className={styles.error}>Não foi possível carregar os registros. Confira o banco, a migração SQL e a chave de criptografia original.</p> : <>
      {corruptedIds.length > 0 && <p role="alert" className={styles.error}>{corruptedIds.length} registro(s) cifrado(s) não puderam ser autenticados e foram isolados da listagem. As exportações permanecem bloqueadas até a correção.</p>}
      <section aria-label="Visão geral" className={styles.stats}>
        <div><span>Convidados cadastrados</span><strong>{overview.guestCount}</strong></div>
        <div><span>Endereços-base distintos</span><strong>{overview.addressCount}</strong></div>
        <div><span>Convites estimados</span><strong>{householdFailed||corruptedIds.length ? "—" : overview.invitationCount}</strong></div>
        <div><span>Cidades e municípios</span><strong>{cities.size}</strong></div>
        <div><span>Países</span><strong>{new Set(rows.map(row=>row.country)).size}</strong></div>
      </section>
      <p className={styles.addressNote}>O endereço-base considera país, região, cidade, rua e número, sem complemento. Na Irlanda, o Eircode informado também distingue o endereço-base. Um prédio ou uma casa pode ter várias famílias e convites. O total de convites é uma estimativa baseada nas divisões registradas; cadastros sem grupo contam individualmente.</p>
      <section className={styles.panel}><h2>Visão geral por cidade</h2>{!cities.size?<p>Nenhum endereço cadastrado.</p>:<div className={styles.cities}>{[...cities].sort((a,b)=>b[1].addresses-a[1].addresses).map(([key,entry])=><div key={key} className={styles.city}><span>{cityNames.get(key)}</span><progress max={overview.addressCount} value={entry.addresses} aria-label={`${entry.addresses} endereços-base`}/><small>{entry.addresses} endereço(s) · {entry.guests} convidado(s)</small></div>)}</div>}</section>
      {householdFailed&&<p role="alert" className={styles.error}>Não foi possível carregar as decisões de endereço. A edição está desativada até a regularização.</p>}
      {!householdFailed&&decisions.some(d=>d.together)&&<p className={styles.addressNote}>Grupos registrados anteriormente podem representar coabitação, não um convite único. Revise a divisão antes de enviar os convites.</p>}
      {!householdFailed&&(overview.cross.length>0||overview.similar.length>0)&&<section className={styles.panel}><h2>Endereços para revisão</h2><p>Diferenças de rua ou número não são unificadas automaticamente. Confira os dados antes do envio.</p><details className={styles.manual}><summary>Ver sugestões e vínculos entre endereços ({overview.cross.length+overview.similar.length})</summary>
        {overview.cross.map(({decision:d,a,b})=><article className={styles.review} key={pairKey(d.a,d.b)}><h3>{a.fullName} / {b.fullName}</h3><p>Vínculo antigo entre endereços-base diferentes. Não incluído na estimativa de convites compartilhados.</p><div className={styles.compare}><Address row={a}/><Address row={b}/></div><form action={decideHousehold}><input type="hidden" name="a" value={d.a}/><input type="hidden" name="b" value={d.b}/><input type="hidden" name="decision" value="clear"/><button className={styles.secondary}>Remover vínculo antigo</button></form></article>)}
        {overview.similar.map(({a,b,reason})=><article className={styles.review} key={`suggestion:${pairKey(a.id,b.id)}`}><h3>{a.fullName} / {b.fullName}</h3><p>{reason}</p><div className={styles.compare}><Address row={a}/><Address row={b}/></div></article>)}
      </details></section>}
      <section className={styles.panel}><div className={styles.listHeader}><div><h2>Convidados por endereço</h2><p>Organize famílias e convites individuais, sem repetir o endereço principal. Os downloads refletem a última divisão salva.</p></div><div className={styles.downloads}><a className={styles.download} href="/admin/export?format=xlsx">Baixar Excel (.xlsx)</a><a className={styles.download} href="/admin/export">CSV por convidado</a><a className={styles.download} href="/admin/export?scope=groups">CSV por convite</a></div></div><MailingGroups buckets={overview.buckets} disabled={householdFailed||corruptedIds.length>0}/></section>
      <p className={styles.footnote}>Solicitação de convite não equivale à confirmação de presença. A planilha contém dados pessoais; mantenha-a privada.</p>
    </>}
  </div></main>;
}

function Address({row}:{row:AdminInvitation}) {
  return <address>{row.street}{row.country === "BR" ? `, ${row.number}` : ""}{row.complement ? ` — ${row.complement}` : ""}<br/>{row.country === "BR" && `${row.neighborhood} · `}{row.city}{row.state?`/${row.state}`:""}<br/>{row.country === "BR" ? `CEP ${row.cep.replace(/^(\d{5})(\d{3})$/, "$1-$2")}` : `${row.country === "CA" ? "Postal Code" : row.country === "IE" ? "Eircode" : "ZIP Code"} ${row.cep || "não informado"}`}<br/>{COUNTRY_NAMES[row.country]}</address>;
}
