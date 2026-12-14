import type { AdminInvitation } from "./invitations-repository.ts";

export type HouseholdDecision = { a: string; b: string; together: boolean };
export type HouseholdPair = { a: AdminInvitation; b: AdminInvitation; reason: string };
export type HouseholdGroup = { rows: AdminInvitation[]; manual: boolean };

// Keep numbers and unit identifiers distinct. Only normalize common formatting.
function normalized(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/\s+/g, " ");
}
function words(value: string) {
  return normalized(value).replace(/[.,]/g, " ").replace(/\s+/g, " ").trim();
}
function streetName(value: string, country: string) {
  const s = words(value);
  if (country === "BR") return s.replace(/^(?:r|rua) /, "rua ").replace(/^(?:av|avenida) /, "avenida ").replace(/^(?:tv|trav|travessa) /, "travessa ");
  return s.replace(/\b(?:street|st)$/, "st").replace(/\b(?:avenue|ave)$/, "ave").replace(/\b(?:road|rd)$/, "rd").replace(/\b(?:drive|dr)$/, "dr").replace(/\b(?:boulevard|blvd)$/, "blvd");
}
function unit(value: string) {
  // Old ViaCEP responses describe a postal range, not an apartment.
  if (/^de\s+\d+[a-z]?\s*\/\s*\d+[a-z]?\s+a\s+\d+[a-z]?\s*\/\s*\d+[a-z]?$/i.test(value.trim())) return "";
  return words(value).replace(/^(?:apartamento|apto|apt|apartment|unit|unidade)\s+/, "unit ");
}
function parts(row: AdminInvitation) {
  const street = streetName(row.street, row.country);
  const international = row.country !== "BR";
  const parsed = international ? street.match(/^(\d+[a-z]?(?:-\d+[a-z]?)?)\s+(.+)$/) : null;
  return {
    country: row.country, state: normalized(row.state), city: words(row.city),
    postal: row.cep.toUpperCase().replace(/[\s-]/g, ""),
    street: parsed ? parsed[2] : street,
    number: international ? parsed?.[1] || "" : normalized(row.number).replace(/\s+/g, ""),
    unit: unit(row.complement), neighborhood: row.country === "BR" ? words(row.neighborhood) : "",
  };
}
// Normalized base address, deliberately excluding unit and postal range.
// Missing/ambiguous house numbers are kept as separate records.
export function addressBaseKey(row: AdminInvitation) {
  const p=parts(row);
  if (p.country === "IE" && p.postal && p.street && p.city) return JSON.stringify([p.country,p.city,p.street,p.number,p.postal]);
  if (!p.street || !p.number || !/\d/.test(p.number)) return JSON.stringify(["unresolved",row.id]);
  return JSON.stringify([p.country,p.state,p.city,p.street,p.number]);
}
function editDistance(a: string, b: string) {
  let prev = Array.from({length:b.length+1}, (_, i) => i);
  for (let i=1;i<=a.length;i++) {
    const cur = [i];
    for (let j=1;j<=b.length;j++) cur[j] = Math.min(cur[j-1]+1,prev[j]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));
    prev=cur;
  }
  return prev[b.length];
}
export function compareAddresses(a: AdminInvitation, b: AdminInvitation): {kind:"exact"|"possible"|"none"; reason:string} {
  const x=parts(a), y=parts(b);
  if (x.country === "IE" && y.country === "IE" && x.city === y.city && x.postal && x.postal === y.postal && x.street === y.street && x.number === y.number) {
    return x.unit === y.unit && x.state === y.state ? {kind:"exact",reason:"Mesmo endereço e Eircode"} : {kind:"possible",reason:"Mesmo endereço e Eircode; confira complemento e condado."};
  }
  if (x.country!==y.country || x.state!==y.state || x.city!==y.city) return {kind:"none",reason:""};
  if (!x.street || !y.street || !x.number || !y.number || !/\d/.test(x.number) || x.number!==y.number) return {kind:"none",reason:""};
  const sameStreet=x.street===y.street;
  const samePostal=x.postal===y.postal;
  const sameUnit=x.unit===y.unit;
  const sameNeighborhood=x.neighborhood===y.neighborhood;
  if (sameStreet && samePostal && sameUnit && sameNeighborhood && (x.country!=="IE" || Boolean(x.postal))) return {kind:"exact",reason:"Mesmo endereço cadastrado"};
  const similarStreet=sameStreet || (samePostal && Math.min(x.street.length,y.street.length)>=8 && editDistance(x.street,y.street)<=1);
  if (!similarStreet) return {kind:"none",reason:""};
  const differences=[!sameStreet&&"grafia da rua",!samePostal&&"código postal",!sameUnit&&"complemento/unidade",!sameNeighborhood&&"bairro"].filter(Boolean);
  return {kind:"possible",reason:`Mesmo número e rua semelhante; diferença em ${differences.join(", ")}.`};
}
export function pairKey(a:string,b:string) { return a<b?`${a}:${b}`:`${b}:${a}`; }

// Explicit "separados" always wins, including across transitive matches.
// Contradictory manual decisions are shown for review, never silently merged.
export function buildHouseholds(rows: AdminInvitation[], decisions: HouseholdDecision[]) {
  const byId=new Map(rows.map(row=>[row.id,row]));
  const valid=decisions.filter(d=>d.a!==d.b && byId.has(d.a)&&byId.has(d.b));
  const decided=new Map(valid.map(d=>[pairKey(d.a,d.b),d.together]));
  const groups=new Map(rows.map(row=>[row.id,new Set([row.id])]));
  const owner=new Map(rows.map(row=>[row.id,row.id]));
  const manualIds=new Set<string>();
  function merge(a:string,b:string,manual:boolean) {
    const ra=owner.get(a)!,rb=owner.get(b)!;
    const left=groups.get(ra)!,right=groups.get(rb)!;
    if(ra!==rb){
      for(const i of left) for(const j of right) if(decided.get(pairKey(i,j))===false) return false;
      for(const id of right){left.add(id);owner.set(id,ra);}
      groups.delete(rb);
    }
    if(manual){manualIds.add(a);manualIds.add(b);}
    return true;
  }
  const conflicts: HouseholdPair[]=[];
  for(const d of valid.filter(d=>d.together).sort((a,b)=>pairKey(a.a,a.b).localeCompare(pairKey(b.a,b.b)))) {
    if(!merge(d.a,d.b,true)) conflicts.push({a:byId.get(d.a)!,b:byId.get(d.b)!,reason:"Há uma decisão de separação incompatível neste agrupamento."});
  }
  const candidates: HouseholdPair[]=[];
  for(let i=0;i<rows.length;i++) for(let j=i+1;j<rows.length;j++) {
    const a=rows[i],b=rows[j];
    if(decided.has(pairKey(a.id,b.id))) continue;
    const match=compareAddresses(a,b);
    if(match.kind==="exact") {
      if(!merge(a.id,b.id,false)) candidates.push({a,b,reason:"Endereços iguais, mas existe uma separação manual no grupo."});
    } else if(match.kind==="possible") candidates.push({a,b,reason:match.reason});
  }
  const result:HouseholdGroup[]=Array.from(groups.values()).map(ids=>({rows:rows.filter(r=>ids.has(r.id)),manual:Array.from(ids).some(id=>manualIds.has(id))}));
  return {groups:result, suggestions:candidates.filter(p=>owner.get(p.a.id)!==owner.get(p.b.id)), conflicts, decisions:valid};
}
