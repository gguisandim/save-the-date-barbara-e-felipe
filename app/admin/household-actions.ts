"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE, adminSessionTokenHash, verifyAdminSession } from "@/lib/admin-session";
import { adminSessionIsActive, listAdminInvitations, editAdminInvitationAddress } from "@/lib/invitations-repository";
import { deleteAdminInvitation, saveHouseholdDecision, saveInvitationPartition } from "@/lib/admin-households-repository";
import { addressBaseKey } from "@/lib/household-matching";
import { validPartition } from "@/lib/mailing-overview";
import { EDITABLE_ADDRESS_FIELDS } from "@/lib/admin-address-edit";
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

export async function saveMailingGroups(form:FormData) {
  const hash=await authorize();
  const raw=form.get("partition"), snapshot=form.get("snapshot");
  if(form.get("confirm")!=="yes" || typeof raw!=="string" || typeof snapshot!=="string" || raw.length>16000 || snapshot.length>650000) redirect("/admin?erro=operacao");
  let assignments: import("@/lib/mailing-overview").Assignment[];
  let expected: import("@/lib/household-matching").HouseholdDecision[];
  try {
    const a:unknown=JSON.parse(raw),d:unknown=JSON.parse(snapshot);
    if(!Array.isArray(a)||a.length<2||a.length>100||!Array.isArray(d)||d.length>4950) throw new Error();
    assignments=a.map(x=>{const id=getId(x?.id),group=getId(x?.group);if(!id||!group)throw new Error();return {id,group};});
    expected=d.map(x=>{const a=getId(x?.a),b=getId(x?.b);if(!a||!b||a===b||typeof x?.together!=="boolean")throw new Error();return {a,b,together:x.together};});
  } catch { redirect("/admin?erro=operacao"); }
  let saved=false;
  try {
    const rows=await listAdminInvitations();
    const row=rows.find(r=>r.id===assignments[0].id);
    if(row) {
      const ids=rows.filter(r=>addressBaseKey(r)===addressBaseKey(row)).map(r=>r.id);
      if(validPartition(assignments,ids) && expected.every(d=>ids.includes(d.a)&&ids.includes(d.b))) {
        saved=await saveInvitationPartition(assignments,expected,hash);
      }
    }
  } catch { redirect("/admin?erro=banco"); }
  if(!saved) redirect("/admin?erro=desatualizado");
  redirect("/admin?ok=agrupamento");
}

export async function editAddress(form: FormData) {
  const hash=await authorize();
  const id=getId(form.get("id")),revision=form.get("revision");
  if(!id || typeof revision!=="string" || !/^[0-9a-f]{64}$/.test(revision) || form.get("confirm")!=="yes") redirect("/admin?erro=operacao");
  const input: Record<string, unknown>={};
  for(const field of EDITABLE_ADDRESS_FIELDS) {
    const values=form.getAll(field);
    if(values.length!==1 || typeof values[0]!=="string") redirect("/admin?erro=endereco");
    input[field]=values[0];
  }
  let result: "saved" | "invalid" | "stale";
  try { result=await editAdminInvitationAddress(id,revision,input,hash); } catch { redirect("/admin?erro=banco"); }
  if(result==="invalid") redirect("/admin?erro=endereco");
  if(result!=="saved") redirect("/admin?erro=desatualizado");
  redirect("/admin?ok=endereco");
}
