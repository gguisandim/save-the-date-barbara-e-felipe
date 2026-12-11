import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import {
  inspectQaIsolation,
  loadAndValidateQaEnvironment,
  qaSql,
} from "./qa_environment.mjs";

const qa = loadAndValidateQaEnvironment();
const isolationBefore = await inspectQaIsolation(qa.databaseUrl);
const sql = qaSql(qa.databaseUrl, { timeoutMs: 45_000 });
const {
  adminSessionTokenHash,
} = await import("../lib/admin-session.ts");
const {
  hashClientAddress,
  listAdminInvitationsWithDiagnostics,
  reserveAdminLoginAttempt,
} = await import("../lib/invitations-repository.ts");
const {
  decryptInvitationAddress,
  encryptInvitationAddress,
} = await import("../lib/invitation-crypto.ts");

const baseUrl = "http://localhost:3100";
const outputDirectory = ".qa-security";
const startedAt = new Date().toISOString();
const report = {
  startedAt,
  environment: qa.summary,
  isolationBefore,
  api: {},
  persistence: {},
  concurrency: {},
  cryptography: {},
  authentication: {},
  exports: {},
  cleanup: {},
};
const invitationIds = new Set();
const adminIpHashes = new Set();
const sessionHashes = new Set();
let server;
let browser;
let tampered;

function qaKey(label) {
  return `qa_${label}_${randomUUID().replaceAll("-", "")}`.slice(0, 80);
}

function invitation(country, suffix) {
  if (country === "BR") return {
    country: "BR", fullName: `QA Brasil ${suffix}`, cep: "66000000",
    street: "Avenida de Teste", number: "123", complement: "",
    neighborhood: "Centro", city: "Belém", state: "PA",
  };
  if (country === "CA") return {
    country: "CA", fullName: `QA Canada ${suffix}`, cep: "K1A 0B1",
    street: "123 Test Street", number: "", complement: "Unit 4",
    neighborhood: "", city: "Ottawa", state: "ON",
  };
  return {
    country: "US", fullName: `QA United States ${suffix}`, cep: "02108-1234",
    street: "42 Test Street", number: "", complement: "Apt 2",
    neighborhood: "", city: "Boston", state: "MA",
  };
}

async function waitForServer() {
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    if (server?.exitCode !== null) throw new Error(`QA server exited with code ${server.exitCode}.`);
    try {
      const response = await fetch(baseUrl, { signal: AbortSignal.timeout(2_000) });
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error("QA server did not become ready.");
}

async function startServer() {
  const child = spawn(process.execPath, [
    "--import", "./scripts/qa_next_preload.mjs",
    "node_modules/next/dist/bin/next", "start",
    "--hostname", "127.0.0.1", "--port", "3100",
  ], {
    cwd: process.cwd(),
    env: { ...process.env, NEXT_DIST_DIR: ".next-qa-security" },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  child.stdout.on("data", () => {});
  child.stderr.on("data", () => {});
  server = child;
  await waitForServer();
}

async function stopServer() {
  if (!server || server.exitCode !== null) return;
  const child = server;
  child.kill("SIGTERM");
  await Promise.race([
    new Promise((resolve) => child.once("exit", resolve)),
    new Promise((resolve) => setTimeout(resolve, 5_000)),
  ]);
  if (child.exitCode === null) child.kill("SIGKILL");
  server = undefined;
}

async function postInvitation(body, key, ip = "198.51.100.10", origin = baseUrl, contentType = "application/json") {
  const headers = {
    Origin: origin,
    "Content-Type": contentType,
    "Idempotency-Key": key,
    "X-Forwarded-For": ip,
  };
  return fetch(`${baseUrl}/api/invitations`, {
    method: "POST",
    headers,
    body: contentType === "application/json" ? JSON.stringify(body) : String(body),
  });
}

async function trackCreatedInvitations() {
  const rows = await sql`SELECT id FROM invitation_addresses WHERE created_at >= ${startedAt}::timestamptz`;
  for (const row of rows) invitationIds.add(String(row.id));
}

async function cleanup() {
  if (tampered) {
    await sql`UPDATE invitation_addresses SET auth_tag = ${tampered.authTag} WHERE id = ${tampered.id}::uuid`;
    tampered = undefined;
  }
  await trackCreatedInvitations();
  for (const id of invitationIds) await sql`DELETE FROM invitation_addresses WHERE id = ${id}::uuid`;
  for (const tokenHash of sessionHashes) await sql`DELETE FROM admin_sessions WHERE token_hash = ${tokenHash}`;
  for (const ipHash of adminIpHashes) await sql`DELETE FROM admin_login_attempts WHERE ip_hash = ${ipHash}`;
  await sql`DELETE FROM admin_login_attempts WHERE attempted_at >= ${startedAt}::timestamptz`;
}

try {
  await startServer();

  const securityKey = qaKey("security");
  report.api.invalid = (await postInvitation({}, securityKey)).status;
  report.api.crossOrigin = (await postInvitation({}, securityKey, "198.51.100.11", "https://invalid.example")).status;
  report.api.noOrigin = (await fetch(`${baseUrl}/api/invitations`, {
    method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": securityKey }, body: "{}",
  })).status;
  report.api.wrongType = (await postInvitation("{}", securityKey, "198.51.100.12", baseUrl, "text/plain")).status;
  report.api.oversized = (await postInvitation({ fullName: "x".repeat(17_000) }, securityKey)).status;
  report.api.get = (await fetch(`${baseUrl}/api/invitations`)).status;
  assert.deepEqual(report.api, { invalid: 422, crossOrigin: 403, noOrigin: 403, wrongType: 415, oversized: 413, get: 405 });

  const brKey = qaKey("br");
  const brResponse = await postInvitation(invitation("BR", "Persistência"), brKey, "198.51.100.20");
  assert.equal(brResponse.status, 201);

  const replayKey = qaKey("replay");
  const replayPayload = invitation("CA", "Concorrência");
  const replayResponses = await Promise.all(Array.from({ length: 12 }, () => postInvitation(replayPayload, replayKey, "198.51.100.21")));
  const replayStatuses = replayResponses.map((response) => response.status);
  assert.equal(replayStatuses.filter((status) => status === 201).length, 1);
  assert.equal(replayStatuses.filter((status) => status === 200).length, 11);
  const conflict = await postInvitation({ ...replayPayload, city: "Toronto" }, replayKey, "198.51.100.21");
  assert.equal(conflict.status, 409);
  report.concurrency.idempotency = { inserted: 1, replayed: 11, conflict: conflict.status };

  const rateIp = "198.51.100.22";
  const rateRequests = Array.from({ length: 8 }, (_, index) => {
    const key = qaKey(`rate_${index}`);
    return postInvitation(invitation("US", `Rate ${index}`), key, rateIp);
  });
  const rateStatuses = (await Promise.all(rateRequests)).map((response) => response.status);
  assert.equal(rateStatuses.filter((status) => status === 201).length, 5);
  assert.equal(rateStatuses.filter((status) => status === 429).length, 3);
  report.concurrency.rateLimit = { inserted: 5, limited: 3 };

  const usKey = qaKey("us");
  assert.equal((await postInvitation(invitation("US", "Reinício"), usKey, "198.51.100.23")).status, 201);
  await trackCreatedInvitations();
  assert.equal(invitationIds.size, 8);

  const stored = await sql`SELECT id, encrypted_payload, iv, auth_tag FROM invitation_addresses ORDER BY id`;
  assert.equal(stored.length, 8);
  assert.equal(new Set(stored.map((row) => row.iv)).size, stored.length);
  for (const row of stored) {
    assert.doesNotMatch(row.encrypted_payload, /QA |Avenida|Test Street|Belém|Ottawa|Boston/u);
    assert.equal(Buffer.from(row.iv, "base64").length, 12);
    assert.equal(Buffer.from(row.auth_tag, "base64").length, 16);
    assert.ok(decryptInvitationAddress({ encryptedPayload: row.encrypted_payload, iv: row.iv, authTag: row.auth_tag }).fullName.startsWith("QA "));
  }
  report.persistence = { records: stored.length, ciphertextOnly: true, uniqueIvs: true };
  report.cryptography = { aes256gcmRoundTrips: stored.length, ivBytes: 12, tagBytes: 16 };

  await assert.rejects(sql`INSERT INTO invitation_addresses
    (id, encrypted_payload, iv, auth_tag, ip_hash, created_at)
    VALUES (${randomUUID()}::uuid, 'AAAA', 'bad', 'bad', ${"0".repeat(64)}, NOW())`);
  report.persistence.constraintsRejectInvalidCrypto = true;

  const legacyId = randomUUID();
  const legacyAddress = invitation("BR", "Legado");
  delete legacyAddress.country;
  const legacyEncrypted = encryptInvitationAddress(legacyAddress);
  await sql`INSERT INTO invitation_addresses
    (id, encrypted_payload, iv, auth_tag, ip_hash, submission_key_hash, payload_hash, created_at)
    VALUES (${legacyId}::uuid, ${legacyEncrypted.encryptedPayload}, ${legacyEncrypted.iv}, ${legacyEncrypted.authTag}, ${"1".repeat(64)}, NULL, NULL, NOW())`;
  invitationIds.add(legacyId);
  const diagnostics = await listAdminInvitationsWithDiagnostics();
  const legacy = diagnostics.rows.find((row) => row.id === legacyId);
  assert.equal(legacy?.country, "BR");
  assert.deepEqual(diagnostics.corruptedIds, []);
  report.persistence.legacyBrazilianRecord = true;

  await stopServer();
  await startServer();
  assert.equal((await fetch(baseUrl)).status, 200);
  assert.equal((await sql`SELECT count(*)::int AS count FROM invitation_addresses`)[0].count, 9);
  report.persistence.survivedServerRestart = true;

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ baseURL: baseUrl });
  const page = await context.newPage();
  await page.goto("/admin", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Senha").fill(process.env.ADMIN_PASSWORD);
  await Promise.all([
    page.waitForURL(`${baseUrl}/admin`),
    page.getByRole("button", { name: "Entrar" }).click(),
  ]);
  await page.getByRole("heading", { name: "Endereços dos convidados" }).waitFor();
  const cookies = await context.cookies();
  const sessionCookie = cookies.find((cookie) => cookie.name === "bf_admin_session");
  assert.ok(sessionCookie);
  assert.equal(sessionCookie.httpOnly, true);
  assert.equal(sessionCookie.sameSite, "Strict");
  assert.equal(sessionCookie.secure, true);
  const sessionHash = adminSessionTokenHash(sessionCookie.value);
  sessionHashes.add(sessionHash);
  assert.equal((await sql`SELECT count(*)::int AS count FROM admin_sessions WHERE token_hash = ${sessionHash}`)[0].count, 1);
  assert.equal(await page.getByText("QA Brasil Persistência").isVisible(), true);
  report.authentication.login = true;
  report.authentication.cookie = { httpOnly: true, sameSite: "Strict", secure: true };
  report.authentication.persistedHashedSession = true;

  const csvResponse = await context.request.get("/admin/export");
  assert.equal(csvResponse.status(), 200);
  assert.match(csvResponse.headers()["content-type"], /^text\/csv/);
  const csv = await csvResponse.text();
  assert.match(csv, /QA Brasil Persistência/u);
  assert.doesNotMatch(csv, /Cadastrado em|created_at/iu);
  assert.equal(csv.trim().split("\r\n").length, 10);
  const xlsxResponse = await context.request.get("/admin/export?format=xlsx");
  assert.equal(xlsxResponse.status(), 200);
  assert.match(xlsxResponse.headers()["content-type"], /spreadsheetml/);
  const xlsx = await xlsxResponse.body();
  assert.equal(xlsx.subarray(0, 2).toString("ascii"), "PK");
  assert.match(csv.split("\r\n")[0], /Grupo de convite/u);
  const groupedResponse = await context.request.get("/admin/export?scope=groups");
  assert.equal(groupedResponse.status(), 200);
  const groupedCsv = await groupedResponse.text();
  assert.match(groupedCsv.split("\r\n")[0], /Grupo de convite.*Pessoas/u);
  assert.equal(groupedCsv.trim().split("\r\n").length, 10);
  report.exports = { csv: true, groupedCsv: true, xlsx: true, rows: 9, individualColumns: 10, noStore: csvResponse.headers()["cache-control"].includes("no-store") };

  const target = stored[0];
  const changedTag = Buffer.from(target.auth_tag, "base64");
  changedTag[0] ^= 1;
  tampered = { id: String(target.id), authTag: target.auth_tag };
  await sql`UPDATE invitation_addresses SET auth_tag = ${changedTag.toString("base64")} WHERE id = ${target.id}::uuid`;
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByText(/1 registro.*isolado/u).waitFor();
  assert.equal((await context.request.get("/admin/export")).status(), 503);
  await sql`UPDATE invitation_addresses SET auth_tag = ${target.auth_tag} WHERE id = ${target.id}::uuid`;
  tampered = undefined;
  report.cryptography.tamperDetected = true;
  report.cryptography.partialExportBlocked = true;

  await page.reload({ waitUntil: "domcontentloaded" });
  await Promise.all([
    page.waitForURL(`${baseUrl}/admin`),
    page.getByRole("button", { name: "Sair" }).click(),
  ]);
  await page.getByRole("heading", { name: "Área dos noivos" }).waitFor();
  assert.equal((await sql`SELECT count(*)::int AS count FROM admin_sessions WHERE token_hash = ${sessionHash}`)[0].count, 0);
  assert.equal((await context.request.get("/admin/export")).status(), 401);
  sessionHashes.delete(sessionHash);
  report.authentication.logoutRevokedSession = true;

  const throttleIp = "203.0.113.200";
  const throttleHash = hashClientAddress(`admin:${throttleIp}`);
  adminIpHashes.add(throttleHash);
  const throttle = [];
  for (let index = 0; index < 6; index += 1) throttle.push(await reserveAdminLoginAttempt(throttleIp));
  assert.deepEqual(throttle, [true, true, true, true, true, false]);
  report.authentication.rateLimit = { allowed: 5, blocked: 1 };

  const browserAttemptHash = hashClientAddress("admin:unknown");
  adminIpHashes.add(browserAttemptHash);
  await context.close();
  await browser.close();
  browser = undefined;
  await stopServer();

  await cleanup();
  const isolationAfter = await inspectQaIsolation(qa.databaseUrl);
  report.cleanup = { restoredSchemaOnly: true, isolationAfter };
  report.completedAt = new Date().toISOString();
  await mkdir(outputDirectory, { recursive: true });
  await writeFile(`${outputDirectory}/integration-report.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  try { if (browser) await browser.close(); } catch {}
  try { await stopServer(); } catch {}
  try {
    await cleanup();
    report.cleanup = { restoredSchemaOnly: Boolean((await inspectQaIsolation(qa.databaseUrl)).schemaOnly) };
  } catch (cleanupError) {
    report.cleanup = { restoredSchemaOnly: false, error: cleanupError?.name || "Error" };
  }
  await mkdir(outputDirectory, { recursive: true });
  await writeFile(`${outputDirectory}/integration-report.json`, JSON.stringify({ ...report, failure: error?.message || error?.name || "Error" }, null, 2));
  throw error;
}
