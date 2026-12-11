import { COUNTRY_NAMES } from "./invitation.ts";
import type { AdminInvitation } from "./invitations-repository.ts";

export function invitationExportRows(rows: AdminInvitation[]): string[][] {
  const columns = ["Nome", "País", "CEP / Postal Code / ZIP", "Rua / Street address", "Número (BR)", "Complemento / Unit / Apt.", "Bairro (BR)", "Cidade", "Estado / Província"];
  return [columns, ...rows.map(row => [row.fullName, COUNTRY_NAMES[row.country ?? "BR"], row.cep, row.street, row.number, row.complement, row.neighborhood, row.city, row.state])];
}

function csvCell(value: unknown) {
  let text = String(value ?? "");
  if (/^[\s]*[=+@-]/u.test(text) || /^[\t\r\n]/u.test(text) || /^\d+$/u.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}
export function invitationCsv(rows: AdminInvitation[]) {
  return "\uFEFF" + invitationExportRows(rows).map(line => line.map(csvCell).join(";")).join("\r\n") + "\r\n";
}
