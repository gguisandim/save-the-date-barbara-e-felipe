import type { AdminInvitation } from "./invitations-repository";

function csvCell(value: unknown) {
  let text = String(value ?? "");
  if (/^[\s]*[=+@-]/u.test(text) || /^[\t\r\n]/u.test(text) || /^\d+$/u.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}
export function invitationCsv(rows: AdminInvitation[]) {
  const columns = ["Nome", "CEP", "Rua", "Número", "Complemento", "Bairro", "Cidade", "UF", "Solicitado em", "Situação", "Recebido em"];
  const lines = [columns, ...rows.map(row => [row.fullName, row.cep, row.street, row.number, row.complement, row.neighborhood, row.city, row.state, row.createdAt, row.receivedAt ? "Recebido" : "Pendente", row.receivedAt || ""])];
  return "\uFEFF" + lines.map(line => line.map(csvCell).join(";")).join("\r\n") + "\r\n";
}
