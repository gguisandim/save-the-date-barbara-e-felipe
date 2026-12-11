import type { AdminInvitation } from "./invitations-repository";

export function invitationExportRows(rows: AdminInvitation[]): string[][] {
  const columns = ["Nome", "CEP", "Rua", "Número", "Complemento", "Bairro", "Cidade", "UF", "Cadastrado em"];
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Belem" });
  return [columns, ...rows.map(row => [row.fullName, row.cep, row.street, row.number, row.complement, row.neighborhood, row.city, row.state, fmt.format(new Date(row.createdAt))])];
}

function csvCell(value: unknown) {
  let text = String(value ?? "");
  if (/^[\s]*[=+@-]/u.test(text) || /^[\t\r\n]/u.test(text) || /^\d+$/u.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}
export function invitationCsv(rows: AdminInvitation[]) {
  return "\uFEFF" + invitationExportRows(rows).map(line => line.map(csvCell).join(";")).join("\r\n") + "\r\n";
}
