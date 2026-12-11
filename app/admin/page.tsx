import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, adminConfigured, adminSessionTokenHash, verifyAdminSession } from "@/lib/admin-session";
import { adminSessionIsActive, listAdminInvitationsWithDiagnostics, type AdminInvitation } from "@/lib/invitations-repository";
import { COUNTRY_NAMES } from "@/lib/invitation";
import { login, logout } from "./actions";
import styles from "./admin.module.css";

export const metadata: Metadata = { title: "Gerenciamento de convites | Bárbara & Felipe", robots: { index: false, follow: false, nocache: true } };
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
  const errors: Record<string, string> = { senha: "Senha incorreta.", config: "A senha administrativa ainda não está configurada ou não possui 16 caracteres.", limite: "Muitas tentativas. Aguarde até 15 minutos.", banco: "Não foi possível acessar o banco. Confira a configuração e a migração SQL.", origem: "A origem da solicitação administrativa não pôde ser validada." };
const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Belem" });

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ erro?: string | string[] }> }) {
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
  try {
    const result = await listAdminInvitationsWithDiagnostics();
    rows = result.rows;
    corruptedIds = result.corruptedIds;
  } catch { failed = true; }
  const cities = new Map<string, number>();
  for (const row of rows) {
    const name = `${row.city}/${row.state} · ${COUNTRY_NAMES[row.country]}`;
    cities.set(name, (cities.get(name) || 0) + 1);
  }
  return <main className={styles.shell}><div className={styles.container}>
    <header className={styles.header}><div><p className={styles.eyebrow}>Bárbara &amp; Felipe · Área privada</p><h1>Endereços dos convidados</h1><p>Consulte os endereços cadastrados para o envio dos convites.</p></div><form action={logout}><button className={styles.secondary} type="submit">Sair</button></form></header>
    {message && <p role="alert" className={styles.error}>{message}</p>}
    {failed ? <p role="alert" className={styles.error}>Não foi possível carregar os registros. Confira o banco, a migração SQL e a chave de criptografia original.</p> : <>
      {corruptedIds.length > 0 && <p role="alert" className={styles.error}>{corruptedIds.length} registro(s) cifrado(s) não puderam ser autenticados e foram isolados da listagem. As exportações permanecem bloqueadas até a correção.</p>}
      <section aria-label="Visão geral" className={styles.stats}>
        <div><span>Endereços cadastrados</span><strong>{rows.length}</strong></div><div><span>Cidades e municípios</span><strong>{cities.size}</strong></div><div><span>Países</span><strong>{new Set(rows.map(row => row.country)).size}</strong></div>
      </section>
      <section className={styles.panel}><h2>Visão geral por cidade</h2>{!cities.size ? <p>Nenhum endereço cadastrado.</p> : <div className={styles.cities}>{Array.from(cities).sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0],"pt-BR")).map(([name, entry]) => <div key={name} className={styles.city}><span>{name}</span><progress max={rows.length} value={entry} aria-label={`${name}: ${entry} cadastros de ${rows.length}`}/><small>{entry} {entry === 1 ? "cadastro" : "cadastros"}</small></div>)}</div>}</section>
      <section className={styles.panel}><div className={styles.listHeader}><div><h2>Convidados</h2><p>Lista de endereços enviados pelo formulário.</p></div><div className={styles.downloads}><a className={styles.download} href="/admin/export?format=xlsx">Baixar Excel (.xlsx)</a><a className={styles.download} href="/admin/export">Baixar CSV</a></div></div>
      {!rows.length ? <p>Nenhum formulário recebido até o momento.</p> : <div className={styles.list}>{rows.map(row => <article className={styles.guest} key={row.id}>
        <div><h3>{row.fullName}</h3><small>Cadastrado em {fmt.format(new Date(row.createdAt))}</small></div>
        <address>{row.street}{row.country === "BR" ? `, ${row.number}` : ""}{row.complement ? ` — ${row.complement}` : ""}<br/>{row.country === "BR" && `${row.neighborhood} · `}{row.city}/{row.state}<br/>{row.country === "BR" ? `CEP ${row.cep.replace(/^(\d{5})(\d{3})$/, "$1-$2")}` : `${row.country === "CA" ? "Postal Code" : "ZIP Code"} ${row.cep}`}<br/>{COUNTRY_NAMES[row.country]}</address>
      </article>)}</div>}</section>
      <p className={styles.footnote}>Solicitação de convite não equivale à confirmação de presença. A planilha contém dados pessoais; mantenha-a privada.</p>
    </>}
  </div></main>;
}
