import type { AdminInvitation } from "./invitations-repository.ts";
import { COUNTRY_NAMES } from "./invitation.ts";
import { buildMailingOverview } from "./mailing-overview.ts";
import { compareAddresses, type HouseholdDecision } from "./household-matching.ts";
import { invitationExportRows, csvTable } from "./admin-csv.ts";
import { writeWorkbook, type WorkbookSheet } from "./admin-xlsx.ts";

export function mailingExportTables(rows: AdminInvitation[], decisions: HouseholdDecision[]) {
  const overview = buildMailingOverview(rows, decisions);
  const groupById = new Map<string, string>();
  const crossIds = new Set(overview.cross.flatMap(({a,b}) => [a.id,b.id]));
  const similarIds = new Set(overview.similar.flatMap(({a,b}) => [a.id,b.id]));
  const reviewBuckets = new Set(overview.buckets.filter(b => b.rows.some(r => crossIds.has(r.id) || similarIds.has(r.id))).map(b => b.key));
  const groupRows: (string | number)[][] = [["Grupo de convite", "Revisão", "Destinatário(s)", "Pessoas", "País", "CEP / Postal Code / ZIP / Eircode", "Rua / Street address", "Número (BR)", "Complemento / Unit / Apt. / Linha 2", "Bairro (BR)", "Cidade", "Estado / Província / Condado"]];
  let counter = 0, reviewCount = 0;
  for (const bucket of overview.buckets) {
    for (const group of bucket.groups) {
      const groupCode = `C${String(++counter).padStart(3, "0")}`;
      const members = bucket.rows.filter(row => group.ids.includes(row.id));
      const reference = members[0]; // Same order as the panel; repository orders newest first.
      const reasons: string[] = [];
      if (group.conflict) reasons.push("decisões conflitantes");
      if (reviewBuckets.has(bucket.key)) reasons.push("endereço semelhante ou vínculo externo pendente");
      const differentAddress = members.some(row => row.id !== reference.id && compareAddresses(reference, row).kind !== "exact");
      if (differentAddress) reasons.push("diferenças no endereço; referência do primeiro cadastro listado, confira na aba Convidados");
      if (members.some(row => /^de\s+\d+[a-z]?\s*\/\s*\d+[a-z]?\s+a\s+\d+[a-z]?\s*\/\s*\d+[a-z]?$/i.test(row.complement.trim()))) reasons.push("complemento contém faixa de numeração do ViaCEP; confira o cadastro");
      if (reference.country === "IE" && !reference.cep) reasons.push("Eircode não informado; confira o endereço postal");
      if (bucket.key.startsWith('["unresolved",')) reasons.push("número ou endereço-base não reconhecido");
      // The old schema does not distinguish cohabitation decisions from mailing decisions.
      if (members.length > 1) reasons.push("confirme que o grupo registrado deve receber um único convite");
      if (reasons.length) reviewCount++;
      for (const member of members) groupById.set(member.id, groupCode);
      const status = reasons.length ? `REVISAR: ${reasons.join("; ")}` : "Sem divergência detectada";
      const [, ...address] = invitationExportRows([reference])[1];
      groupRows.push([groupCode, status, members.map(r => r.fullName).join(" / "), members.length, ...address]);
    }
  }
  const individual = invitationExportRows(rows);
  const guestRows = [ [...individual[0], "Grupo de convite"], ...individual.slice(1).map((r,i) => [...r, groupById.get(rows[i].id)!]) ];
  // Match the dashboard's normalization and counting of cities and countries.
  const cities = new Set(overview.buckets.map(({rows:[r]}) => `${r.city}${r.state?`/${r.state}`:""} · ${COUNTRY_NAMES[r.country]}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()));
  const summary: (string | number)[][] = [
    ["Indicador", "Total / observação"],
    ["Convidados cadastrados", overview.guestCount],
    ["Endereços-base distintos", overview.addressCount],
    ["Convites estimados", overview.invitationCount],
    ["Cidades e municípios", cities.size],
    ["Países", new Set(rows.map(r => r.country)).size],
    ["Convites a conferir", reviewCount],
    ["Critério de endereço-base", "País, região, cidade, rua e número normalizados. Na Irlanda, o Eircode informado também distingue o endereço-base. Complemento e bairro não definem o agrupamento-base."],
    ["Estimativa de convites", "Um convite por grupo registrado no mesmo endereço-base; demais convidados contam individualmente."],
    ["Decisões antigas", "Decisões de coabitação antigas não são distinguíveis das novas decisões de envio. Confirme os grupos antes de enviar."],
    ["Endereço de referência", "Quando houver divergências, confira os dados individuais antes do envio. A referência não é uma validação postal."],
    ["Identificador de grupo", "Códigos C001, C002... relacionam as abas desta exportação; podem mudar em novos downloads."],
    ["Privacidade", "Arquivo contém dados pessoais. Mantenha-o privado."],
  ];
  return { summary, guestRows, groupRows };
}

export function mailingWorkbook(tables: ReturnType<typeof mailingExportTables>) {
  const sheets: WorkbookSheet[] = [
    { name:"Resumo", values:tables.summary, widths:[34,100], filter:false, wrapColumns:[1] },
    { name:"Convidados", values:tables.guestRows, widths:[34,21,26,42,16,30,24,25,24,22], wrapColumns:[0,3,5] },
    { name:"Convites para envio", values:tables.groupRows, widths:[22,70,65,12,21,26,42,16,30,24,25,24], wrapColumns:[1,2,6,8] },
  ];
  return writeWorkbook(sheets);
}
export function mailingCsv(tables: ReturnType<typeof mailingExportTables>, mode: "guests" | "groups") {
  return csvTable(mode === "groups" ? tables.groupRows : tables.guestRows);
}
