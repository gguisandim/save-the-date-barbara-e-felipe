import type { AdminInvitation } from "./invitations-repository.ts";
import { compareAddresses, pairKey, addressBaseKey, type HouseholdDecision } from "./household-matching.ts";

export type InvitationGroup = { ids: string[]; conflict: boolean };
export type AddressBucket = { key: string; rows: AdminInvitation[]; groups: InvitationGroup[]; decisions: HouseholdDecision[]; conflicts: boolean; variants: boolean };

// A street/building can contain many households; a common address does not
// imply a common invitation. Only saved positive decisions group invitations.
export function explicitGroups(ids: string[], decisions: HouseholdDecision[]): InvitationGroup[] {
  const sorted = [...ids].sort();
  const allowed = new Set(sorted);
  const valid = decisions.filter(d => allowed.has(d.a) && allowed.has(d.b) && d.a !== d.b);
  const negative = new Set(valid.filter(d => !d.together).map(d => pairKey(d.a,d.b)));
  const groups = new Map(sorted.map(id => [id, new Set([id])]));
  const owner = new Map(sorted.map(id => [id,id]));
  const conflictIds = new Set<string>();
  for (const d of valid.filter(d => d.together).sort((a,b)=>pairKey(a.a,a.b).localeCompare(pairKey(b.a,b.b)))) {
    const leftKey = owner.get(d.a)!, rightKey = owner.get(d.b)!;
    if (leftKey === rightKey) continue;
    const left = groups.get(leftKey)!, right = groups.get(rightKey)!;
    if ([...left].some(a => [...right].some(b => negative.has(pairKey(a,b))))) {
      conflictIds.add(d.a); conflictIds.add(d.b); continue;
    }
    for (const id of right) { left.add(id); owner.set(id,leftKey); }
    groups.delete(rightKey);
  }
  return [...groups.values()].map(g=>({ids:[...g].sort(),conflict:[...g].some(id=>conflictIds.has(id))}));
}

export function buildMailingOverview(rows: AdminInvitation[], decisions: HouseholdDecision[]) {
  const bucketsByKey = new Map<string,AdminInvitation[]>();
  const keysById = new Map<string,string>();
  for (const row of rows) {
    const key=addressBaseKey(row);
    keysById.set(row.id,key);
    const bucket=bucketsByKey.get(key) ?? [];
    bucket.push(row); bucketsByKey.set(key,bucket);
  }
  const byId=new Map(rows.map(r=>[r.id,r]));
  const local = new Map<string,HouseholdDecision[]>();
  const cross: HouseholdDecision[]=[];
  for (const d of decisions) {
    const a=keysById.get(d.a),b=keysById.get(d.b);
    if (!a || !b) continue;
    if (a!==b) { cross.push(d); continue; }
    const list=local.get(a) ?? []; list.push(d); local.set(a,list);
  }
  const buckets:AddressBucket[] = [...bucketsByKey].map(([key, members])=>{
    const saved=local.get(key) ?? [];
    const groups=explicitGroups(members.map(r=>r.id),saved);
    return {key,rows:members,groups,decisions:saved,conflicts:groups.some(g=>g.conflict),variants:members.some(r=>compareAddresses(members[0],r).kind!=="exact") && members.length>1};
  });
  buckets.sort((a,b)=>Number(b.conflicts)-Number(a.conflicts)||b.rows.length-a.rows.length||a.rows[0].street.localeCompare(b.rows[0].street,"pt-BR"));
  // Keep fuzzy matches as suggestions, not as verified distinct-address merges.
  const similar: {a:AdminInvitation;b:AdminInvitation;reason:string}[]=[];
  for(let i=0;i<buckets.length;i++) for(let j=i+1;j<buckets.length;j++) {
    let found=false;
    for(const a of buckets[i].rows) {
      for(const b of buckets[j].rows) {
        const match=compareAddresses(a,b);
        if(match.kind==='possible') { similar.push({a,b,reason:match.reason}); found=true; break; }
      }
      if(found) break;
    }
  }
  return {buckets,cross:cross.filter(d=>d.together).map(d=>({decision:d,a:byId.get(d.a)!,b:byId.get(d.b)!})),similar,guestCount:rows.length,addressCount:buckets.length,invitationCount:buckets.reduce((sum,b)=>sum+b.groups.length,0)};
}

export type Assignment = { id:string; group:string };
// Validate a complete partition. Group labels are temporary IDs, never stored.
export function validPartition(assignments:Assignment[], expectedIds:string[]) {
  if(!assignments.length || assignments.length!==expectedIds.length || assignments.length>100) return false;
  const expected=new Set(expectedIds), seen=new Set<string>();
  for(const a of assignments) {
    if(!expected.has(a.id)||seen.has(a.id)||!expected.has(a.group)) return false;
    seen.add(a.id);
  }
  // Each group representative must belong to its own group.
  const map=new Map(assignments.map(a=>[a.id,a.group]));
  return assignments.every(a=>map.get(a.group)===a.group);
}

export function normalizeMailingGroups(groups:string[][]) {
  return groups.filter(g=>g.length).map(g=>[...g].sort()).sort((a,b)=>a[0].localeCompare(b[0]));
}
export function regroupSelected(groups:string[][], selected:string[], together:boolean) {
  const allowed=new Set(groups.flat());
  const chosen=new Set(selected.filter(id=>allowed.has(id)));
  const members=[...chosen];
  return normalizeMailingGroups([...groups.map(g=>g.filter(id=>!chosen.has(id))),...(together?[members]:members.map(id=>[id]))]);
}
