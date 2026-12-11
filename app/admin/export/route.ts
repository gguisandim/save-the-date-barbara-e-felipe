import { cookies } from "next/headers";
import { ADMIN_COOKIE, adminSessionTokenHash, verifyAdminSession } from "@/lib/admin-session";
import { adminSessionIsActive, listAdminInvitations } from "@/lib/invitations-repository";
import { invitationCsv } from "@/lib/admin-csv";
import { invitationXlsx } from "@/lib/admin-xlsx";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const privateHeaders = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };
export async function GET(request: Request) {
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  let authorized = false;
  if (verifyAdminSession(token)) {
    try { authorized = await adminSessionIsActive(adminSessionTokenHash(token!)); } catch { authorized = false; }
  }
  if (!authorized) return new Response("Acesso não autorizado", { status: 401, headers: privateHeaders });
  try {
    const rows = await listAdminInvitations();
    if (new URL(request.url).searchParams.get("format") === "xlsx") {
      return new Response(new Uint8Array(invitationXlsx(rows)), { headers: { ...privateHeaders, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="convidados-${new Date().toISOString().slice(0, 10)}.xlsx"` } });
    }
    return new Response(invitationCsv(rows), { headers: { ...privateHeaders, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="convidados-${new Date().toISOString().slice(0, 10)}.csv"` } });
  } catch { return new Response("Não foi possível exportar os convidados.", { status: 503, headers: privateHeaders }); }
}
