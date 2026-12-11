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

// A full partition is committed in one transaction. The snapshot comparison
// prevents an open tab from silently overwriting another administrator's work.
export async function saveInvitationPartition(assignments: import("./mailing-overview.ts").Assignment[], expected:HouseholdDecision[], tokenHash:string) {
  const sql=database();
  const snapshot=expected.map(d=>({a:d.a<d.b?d.a:d.b,b:d.a<d.b?d.b:d.a,together:d.together}));
  const [, result]=await sql.transaction([
    sql`LOCK TABLE admin_household_decisions IN SHARE ROW EXCLUSIVE MODE`,
    sql`WITH members AS (
      SELECT id, grp FROM jsonb_to_recordset(${JSON.stringify(assignments.map(a=>({id:a.id,grp:a.group})))}::jsonb) AS t(id uuid,grp uuid)
    ), current_pairs AS (
      SELECT invitation_a AS a, invitation_b AS b, together FROM admin_household_decisions
      WHERE invitation_a IN (SELECT id FROM members) AND invitation_b IN (SELECT id FROM members)
    ), expected_pairs AS (
      SELECT a,b,together FROM jsonb_to_recordset(${JSON.stringify(snapshot)}::jsonb) AS t(a uuid,b uuid,together boolean)
    ), allowed AS (
      SELECT 1 WHERE EXISTS(SELECT 1 FROM admin_sessions WHERE token_hash=${tokenHash} AND expires_at>NOW())
      AND (SELECT count(*) FROM invitation_addresses WHERE id IN (SELECT id FROM members))=(SELECT count(*) FROM members)
      AND NOT EXISTS ((SELECT * FROM current_pairs EXCEPT SELECT * FROM expected_pairs) UNION ALL (SELECT * FROM expected_pairs EXCEPT SELECT * FROM current_pairs))
    ), desired AS (
      SELECT a.id AS invitation_a,b.id AS invitation_b,a.grp=b.grp AS together
      FROM members a JOIN members b ON a.id<b.id
      WHERE a.grp=b.grp OR EXISTS(SELECT 1 FROM current_pairs p WHERE p.a=a.id AND p.b=b.id)
    ), written AS (
      INSERT INTO admin_household_decisions(invitation_a,invitation_b,together)
      SELECT d.invitation_a,d.invitation_b,d.together FROM desired d CROSS JOIN allowed
      ON CONFLICT(invitation_a,invitation_b) DO UPDATE SET together=EXCLUDED.together,updated_at=NOW()
      WHERE admin_household_decisions.together IS DISTINCT FROM EXCLUDED.together
      RETURNING invitation_a
    ) SELECT EXISTS(SELECT 1 FROM allowed) AS saved, (SELECT count(*) FROM written) AS changed`,
  ],{isolationLevel:"ReadCommitted"});
  return result[0]?.saved===true;
}
