"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE, adminSessionTokenHash, verifyAdminSession } from "@/lib/admin-session";
import { adminSessionIsActive } from "@/lib/invitations-repository";
import { deleteAdminInvitation, saveHouseholdDecision } from "@/lib/admin-households-repository";
import { hasAllowedActionOrigin } from "@/lib/request-security";

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function getId(value:FormDataEntryValue|null) { return typeof value==="string" && uuid.test(value)?value.toLowerCase():null; }
async function authorize() {
  if(!hasAllowedActionOrigin(await headers())) redirect("/admin?erro=origem");
  const token=(await cookies()).get(ADMIN_COOKIE)?.value;
  if(!token || !verifyAdminSession(token)) redirect("/admin?erro=autorizacao");
  const hash=adminSessionTokenHash(token);
  let active=false;
  try { active=await adminSessionIsActive(hash); } catch { redirect("/admin?erro=banco"); }
  if(!active) redirect("/admin?erro=autorizacao");
  return hash;
}
export async function removeAddress(form:FormData) {
  const hash=await authorize();
  const id=getId(form.get("id"));
  if(!id || form.get("confirm")!=="yes") redirect("/admin?erro=operacao");
  let removed=false;
  try { removed=await deleteAdminInvitation(id,hash); } catch { redirect("/admin?erro=banco"); }
  if(!removed) redirect("/admin?erro=operacao");
  redirect("/admin?ok=excluido");
}
export async function decideHousehold(form:FormData) {
  const hash=await authorize();
  const a=getId(form.get("a")),b=getId(form.get("b")),decision=form.get("decision");
  if(!a||!b||a===b||(decision!=="together"&&decision!=="separate"&&decision!=="clear")) redirect("/admin?erro=operacao");
  let saved=false;
  try { saved=await saveHouseholdDecision(a,b,decision==="clear"?null:decision==="together",hash); } catch { redirect("/admin?erro=banco"); }
  if(!saved) redirect("/admin?erro=operacao");
  redirect("/admin?ok=agrupamento");
}
