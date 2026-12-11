import { cookies } from "next/headers";
import { ADMIN_COOKIE, adminSessionTokenHash, verifyAdminSession } from "@/lib/admin-session";
import { adminSessionIsActive, listAdminMailingSnapshot } from "@/lib/invitations-repository";
import { mailingExportTables, mailingWorkbook, mailingCsv } from "@/lib/mailing-export";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const privateHeaders = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow", "X-Content-Type-Options": "nosniff" };
const denied = () => new Response("Acesso não autorizado", { status: 401, headers: privateHeaders });
export async function GET(request: Request) {
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!token || !verifyAdminSession(token)) return denied();
  const tokenHash = adminSessionTokenHash(token);
  try {
    const snapshot = await listAdminMailingSnapshot(tokenHash);
    if (!snapshot) return denied();
    const params = new URL(request.url).searchParams;
    const tables = mailingExportTables(snapshot.rows, snapshot.decisions);
    const date = new Date().toISOString().slice(0,10);
    const xlsx = params.get("format") === "xlsx";
    const grouped = params.get("scope") === "groups";
    const body = xlsx ? new Uint8Array(mailingWorkbook(tables)) : mailingCsv(tables, grouped ? "groups" : "guests");
    // Check again outside the snapshot so a session revoked during generation cannot download.
    if (!verifyAdminSession(token) || !await adminSessionIsActive(tokenHash)) return denied();
    return new Response(body, { headers: { ...privateHeaders,
      "Content-Type": xlsx ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${xlsx ? "convidados-e-convites" : grouped ? "convites" : "convidados"}-${date}.${xlsx ? "xlsx" : "csv"}"`,
    }});
  } catch { return new Response("Não foi possível exportar os convidados e convites.", { status: 503, headers: privateHeaders }); }
}
