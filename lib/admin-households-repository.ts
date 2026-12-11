import { neon } from "@neondatabase/serverless";
import type { HouseholdDecision } from "./household-matching.ts";

function database() {
  const url=process.env.DATABASE_URL?.trim();
  if(!url) throw new Error("DATABASE_URL is required.");
  return neon(url,{fetchOptions:{signal:AbortSignal.timeout(10_000),cache:"no-store"}});
}
export async function listHouseholdDecisions(tokenHash:string):Promise<HouseholdDecision[]> {
  const sql=database();
  const rows=await sql`SELECT invitation_a, invitation_b, together FROM admin_household_decisions
    WHERE EXISTS (SELECT 1 FROM admin_sessions WHERE token_hash=${tokenHash} AND expires_at>NOW())
    ORDER BY invitation_a,invitation_b`;
  return rows.map(row=>({a:String(row.invitation_a),b:String(row.invitation_b),together:row.together===true}));
}
export async function deleteAdminInvitation(id:string, tokenHash:string) {
  const sql=database();
  const rows=await sql`DELETE FROM invitation_addresses WHERE id=${id}::uuid
    AND EXISTS (SELECT 1 FROM admin_sessions WHERE token_hash=${tokenHash} AND expires_at>NOW()) RETURNING id`;
  return rows.length===1;
}
export async function saveHouseholdDecision(a:string,b:string,together:boolean|null,tokenHash:string) {
  const sql=database();
  if(together===null) {
    const rows=await sql`DELETE FROM admin_household_decisions WHERE invitation_a=LEAST(${a}::uuid,${b}::uuid)
      AND invitation_b=GREATEST(${a}::uuid,${b}::uuid)
      AND EXISTS (SELECT 1 FROM admin_sessions WHERE token_hash=${tokenHash} AND expires_at>NOW()) RETURNING invitation_a`;
    return rows.length===1;
  }
  const rows=await sql`INSERT INTO admin_household_decisions(invitation_a,invitation_b,together)
    SELECT LEAST(${a}::uuid,${b}::uuid),GREATEST(${a}::uuid,${b}::uuid),${together}::boolean
    WHERE EXISTS(SELECT 1 FROM admin_sessions WHERE token_hash=${tokenHash} AND expires_at>NOW())
    AND EXISTS(SELECT 1 FROM invitation_addresses WHERE id=${a}::uuid)
    AND EXISTS(SELECT 1 FROM invitation_addresses WHERE id=${b}::uuid)
    ON CONFLICT(invitation_a,invitation_b) DO UPDATE SET together=EXCLUDED.together,updated_at=NOW()
    RETURNING invitation_a`;
  return rows.length===1;
}
