import { createDecipheriv } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { neon } from "@neondatabase/serverless";

// Local, private execution only. Shell environment takes precedence over .env.local.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const url = process.env.DATABASE_URL?.trim();
const key = Buffer.from(process.env.INVITATION_DATA_KEY?.trim() || "", "base64");
if (!url || key.length !== 32) throw new Error("Configure DATABASE_URL and the original INVITATION_DATA_KEY.");
const fields = ["fullName", "country", "cep", "street", "number", "complement", "neighborhood", "city", "state"];
function csvCell(value) {
  let text = String(value ?? "");
  // Protect spreadsheet applications from formula injection.
  if (/^[\s]*[=+@-]/u.test(text) || /^[\t\r\n]/u.test(text) || /^\d+$/u.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}
async function main() {
  const sql = neon(url);
  const rows = await sql`SELECT id, encrypted_payload, iv, auth_tag, created_at FROM invitation_addresses ORDER BY created_at, id`;
  const lines = [["id", "created_at", ...fields].map(csvCell).join(";")];
  for (const row of rows) {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(row.iv, "base64"));
    decipher.setAuthTag(Buffer.from(row.auth_tag, "base64"));
    const address = JSON.parse(Buffer.concat([decipher.update(Buffer.from(row.encrypted_payload, "base64")), decipher.final()]).toString("utf8"));
    lines.push([row.id, new Date(row.created_at).toISOString(), ...fields.map(field => field === "country" ? (address.country ?? "BR") : address[field])].map(csvCell).join(";"));
  }
  mkdirSync(".data", { recursive: true, mode: 0o700 });
  const filename = `.data/convidados-${new Date().toISOString().replace(/[:.]/g, "-")}.csv`;
  writeFileSync(filename, "\uFEFF" + lines.join("\r\n") + "\r\n", { flag: "wx", mode: 0o600 });
  console.log(`Exportados ${rows.length} registros para ${filename}. Arquivo privado: não compartilhe nem publique.`);
}
try { await main(); } catch { console.error("Exportação falhou. Confira a conexão e a chave original. Nenhum dado pessoal foi exibido."); process.exitCode = 1; }
