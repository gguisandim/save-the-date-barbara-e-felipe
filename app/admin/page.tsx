import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, adminConfigured, verifyAdminSession } from "@/lib/admin-session";
import { listAdminInvitations, type AdminInvitation } from "@/lib/invitations-repository";
import { login, logout, updateReceived } from "./actions";
import styles from "./admin.module.css";

export const metadata: Metadata = { title: "Gerenciamento de convites | Bárbara & Felipe", robots: { index: false, follow: false, nocache: true } };
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const errors: Record<string, string> = { senha: "Senha incorreta.", config: "A senha administrativa ainda não está configurada.", limite: "Muitas tentativas. Aguarde até 15 minutos.", banco: "Não foi possível acessar o banco. Confira a configuração e a migração SQL.", registro: "Registro inválido." };
const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Belem" });

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ erro?: string | string[] }> }) {
  const query = await searchParams;
  const message = typeof query.erro === "string" && Object.hasOwn(errors, query.erro) ? errors[query.erro] : undefined;
  const authorized = verifyAdminSession((await cookies()).get(ADMIN_COOKIE)?.value);
  if (!authorized) return <main className={styles.shell}><section className={styles.login}>
    <p className={styles.eyebrow}>Bárbara &amp; Felipe</p><h1>Área dos noivos</h1><p>Consulte e acompanhe os convites.</p>
    {message && <p role="alert" className={styles.error}>{message}</p>}
    {!adminConfigured() ? <p role="alert" className={styles.error}>Configure ADMIN_PASSWORD na Vercel para liberar o acesso.</p> : <form action={login} className={styles.loginForm}><label htmlFor="password">Senha</label><input id="password" name="password" type="password" required maxLength={512} autoComplete="current-password"/><button type="submit">Entrar</button></form>}
    <a href="/" className={styles.back}>Voltar ao site</a>
  </section></main>;
  let rows: AdminInvitation[] = [];
  let failed = false;
  try { rows = await listAdminInvitations(); } catch { failed = true; }
  const received = rows.filter(r => r.receivedAt).length;
  const cities = new Map<string, {total: number; received: number}>();
  for (const row of rows) {
    const name = `${row.city}/${row.state}`;
    const entry = cities.get(name) || {total: 0, received: 0};
    entry.total++; if (row.receivedAt) entry.received++;
    cities.set(name, entry);
  }
  return <main className={styles.shell}><div className={styles.container}>
    <header className={styles.header}><div><p className={styles.eyebrow}>Bárbara &amp; Felipe · Área privada</p><h1>Convites</h1><p>Acompanhe os endereços e marque os convites recebidos.</p></div><form action={logout}><button className={styles.secondary} type="submit">Sair</button></form></header>
    {message && <p role="alert" className={styles.error}>{message}</p>}
    {failed ? <p role="alert" className={styles.error}>Não foi possível carregar os registros. Confira o banco, a migração SQL e a chave de criptografia original.</p> : <>
      <section aria-label="Visão geral" className={styles.stats}>
        <div><span>Solicitações</span><strong>{rows.length}</strong></div><div><span>Recebidos</span><strong>{received}</strong></div><div><span>Pendentes</span><strong>{rows.length - received}</strong></div>
      </section>
      <section className={styles.panel}><h2>Visão geral por cidade</h2>{!cities.size ? <p>Nenhum endereço cadastrado.</p> : <div className={styles.cities}>{Array.from(cities).sort((a,b) => b[1].total-a[1].total || a[0].localeCompare(b[0],"pt-BR")).map(([name, entry]) => <div key={name} className={styles.city}><span>{name}</span><progress max={entry.total} value={entry.received} aria-label={`${name}: ${entry.received} de ${entry.total} recebidos`}/><small>{entry.received}/{entry.total} recebidos</small></div>)}</div>}</section>
      <section className={styles.panel}><div className={styles.listHeader}><div><h2>Convidados</h2><p>O recebimento é registrado manualmente pelos noivos.</p></div><a className={styles.download} href="/admin/export">Baixar planilha CSV</a></div>
      {!rows.length ? <p>Nenhum formulário recebido até o momento.</p> : <div className={styles.list}>{rows.map(row => <article className={styles.guest} key={row.id}>
        <div><h3>{row.fullName}</h3><small>Solicitado em {fmt.format(new Date(row.createdAt))}</small></div>
        <address>{row.street}, {row.number}{row.complement ? ` — ${row.complement}` : ""}<br/>{row.neighborhood} · {row.city}/{row.state}<br/>CEP {row.cep.replace(/^(\d{5})(\d{3})$/, "$1-$2")}</address>
        <div><span className={row.receivedAt ? styles.received : styles.pending}>{row.receivedAt ? "Recebido" : "Pendente"}</span>{row.receivedAt && <small className={styles.receivedDate}>{fmt.format(new Date(row.receivedAt))}</small>}</div>
        <form action={updateReceived}><input type="hidden" name="id" value={row.id}/><input type="hidden" name="received" value={row.receivedAt ? "false" : "true"}/><button type="submit" className={row.receivedAt ? styles.secondary : undefined}>{row.receivedAt ? "Desmarcar" : "Marcar recebido"}</button></form>
      </article>)}</div>}</section>
      <p className={styles.footnote}>Solicitação de convite não equivale à confirmação de presença. A planilha contém dados pessoais; mantenha-a privada.</p>
    </>}
  </div></main>;
}
