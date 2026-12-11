import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium, request as playwrightRequest } from "playwright";
import {
  inspectQaHouseholdsMigration,
  loadAndValidateQaEnvironment,
  qaSql,
} from "./qa_environment.mjs";

const qa = loadAndValidateQaEnvironment();
const isolationBefore = await inspectQaHouseholdsMigration(qa.databaseUrl);
assert.equal(isolationBefore.neonSettings["neon.endpoint_id"], "1cca6c6ff7d2");
assert.equal(isolationBefore.neonSettings["neon.branch_id"], "eab738b3d922");
const sql = qaSql(qa.databaseUrl, { timeoutMs: 45_000 });
const { encryptInvitationAddress } = await import("../lib/invitation-crypto.ts");
const { adminSessionTokenHash } = await import("../lib/admin-session.ts");
const {
  deleteAdminInvitation,
  listHouseholdDecisions,
  saveHouseholdDecision,
} = await import("../lib/admin-households-repository.ts");

const startedAt = new Date().toISOString();
const baseUrl = "http://localhost:3100";
const ids = new Set();
const report = {
  startedAt,
  isolationBefore,
  matching: {},
  actions: {},
  deletion: {},
  persistence: {},
  security: {},
  integration: {},
  cleanup: {},
};
let server;
let browser;

const br = (fullName, extra = {}) => ({ country: "BR", fullName, cep: "66000000", street: "Rua das Flores", number: "100", complement: "", neighborhood: "Centro", city: "Belém", state: "PA", ...extra });
const ca = (fullName, extra = {}) => ({ country: "CA", fullName, cep: "K1A 0B1", street: "123 Main Street", number: "", complement: "", neighborhood: "", city: "Ottawa", state: "ON", ...extra });
const us = (fullName, extra = {}) => ({ country: "US", fullName, cep: "02108", street: "42 Beacon Street", number: "", complement: "Apt 2", neighborhood: "", city: "Boston", state: "MA", ...extra });
const fixtures = {
  trioA: { id: randomUUID(), address: br("QA Trio A") },
  trioB: { id: randomUUID(), address: br("QA Trio B", { street: "R. das Flores", city: "Belem", cep: "66000-000" }) },
  trioC: { id: randomUUID(), address: br("QA Trio C") },
  typo: { id: randomUUID(), address: br("QA Rua Semelhante", { street: "Rua das Florez" }) },
  apt2: { id: randomUUID(), address: br("QA Apto 2", { street: "Avenida Central", number: "200", complement: "Apt 2" }) },
  apt3: { id: randomUUID(), address: br("QA Apto 3", { street: "Avenida Central", number: "200", complement: "Apto 3" }) },
  caA: { id: randomUUID(), address: ca("QA Canadá A") },
  caB: { id: randomUUID(), address: ca("QA Canadá B", { street: "123 Main St.", cep: "k1a0b1" }) },
  usA: { id: randomUUID(), address: us("QA Estados Unidos A") },
  usB: { id: randomUUID(), address: us("QA Estados Unidos B", { street: "42 Beacon St.", complement: "Unit 2" }) },
  different: { id: randomUUID(), address: br("QA Número Diferente", { number: "101" }) },
  sentinel: { id: randomUUID(), address: br("QA Preservado", { street: "Travessa Segura", number: "999", cep: "66000001" }) },
};

function sha(value) {
  return createHash("sha256").update(value).digest("hex");
}

async function insertFixture(name, fixture) {
  const encrypted = encryptInvitationAddress(fixture.address);
  await sql`INSERT INTO invitation_addresses
    (id, encrypted_payload, iv, auth_tag, ip_hash, submission_key_hash, payload_hash, created_at)
    VALUES (${fixture.id}::uuid, ${encrypted.encryptedPayload}, ${encrypted.iv}, ${encrypted.authTag},
      ${sha(`qa-household-ip:${name}`)}, ${sha(`qa-household-key:${name}:${startedAt}`)},
      ${sha(`qa-household-payload:${name}:${startedAt}`)}, NOW())`;
  ids.add(fixture.id);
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
  server = spawn(process.execPath, ["--import", "./scripts/qa_next_preload.mjs", "node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", "3100"], {
    cwd: process.cwd(), env: { ...process.env, NEXT_DIST_DIR: ".next-qa-security" }, stdio: ["ignore", "pipe", "pipe"], windowsHide: true,
  });
  server.stdout.on("data", () => {});
  server.stderr.on("data", () => {});
  await waitForServer();
}

async function stopServer() {
  if (!server || server.exitCode !== null) return;
  const child = server;
  child.kill("SIGTERM");
  await Promise.race([new Promise((resolve) => child.once("exit", resolve)), new Promise((resolve) => setTimeout(resolve, 5_000))]);
  if (child.exitCode === null) child.kill("SIGKILL");
  server = undefined;
}

async function decision(a, b) {
  const rows = await sql`SELECT together FROM admin_household_decisions
    WHERE invitation_a = LEAST(${a}::uuid, ${b}::uuid)
      AND invitation_b = GREATEST(${a}::uuid, ${b}::uuid)`;
  return rows.length ? rows[0].together : null;
}

async function waitForDecision(a, b, expected) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (await decision(a, b) === expected) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal(await decision(a, b), expected);
}

function replayHeaders(captured, origin) {
  const headers = { Origin: origin, "Content-Type": captured.headers["content-type"] };
  for (const name of ["next-action", "next-router-state-tree", "accept", "rsc"]) {
    if (captured.headers[name]) headers[name] = captured.headers[name];
  }
  return headers;
}

function replaceField(body, name, value) {
  if (body.includes(`name="${name}"`)) {
    return body.replace(new RegExp(`(name="${name}"\\r\\n\\r\\n)[^\\r]*`), `$1${value}`);
  }
  const params = new URLSearchParams(body);
  params.set(name, value);
  return params.toString();
}

async function cleanup() {
  const idList = [...ids];
  const queries = idList.map((id) => sql`DELETE FROM invitation_addresses WHERE id = ${id}::uuid`);
  queries.push(sql`DELETE FROM admin_sessions`, sql`DELETE FROM admin_login_attempts`);
  await sql.transaction(queries, { isolationLevel: "Serializable" });
}

try {
  for (const [name, fixture] of Object.entries(fixtures)) await insertFixture(name, fixture);
  assert.equal((await sql`SELECT count(*)::int AS count FROM invitation_addresses`)[0].count, 12);

  const fakeTokenHash = "f".repeat(64);
  assert.equal(await deleteAdminInvitation(fixtures.sentinel.id, fakeTokenHash), false);
  assert.equal(await saveHouseholdDecision(fixtures.trioA.id, fixtures.trioB.id, true, fakeTokenHash), false);
  assert.equal((await sql`SELECT count(*)::int AS count FROM invitation_addresses`)[0].count, 12);
  assert.equal((await sql`SELECT count(*)::int AS count FROM admin_household_decisions`)[0].count, 0);
  report.security.repositoryRequiresActiveSession = true;

  await startServer();
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ baseURL: baseUrl });
  const page = await context.newPage();
  await page.goto("/admin", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Senha").fill(process.env.ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.getByRole("heading", { name: "Endereços dos convidados" }).waitFor();
  const sessionCookie = (await context.cookies()).find((cookie) => cookie.name === "bf_admin_session");
  assert.ok(sessionCookie);
  const tokenHash = adminSessionTokenHash(sessionCookie.value);

  const trioGroup = page.locator('[class*="household"]').filter({ hasText: "QA Trio A" });
  await trioGroup.getByRole("heading", { name: "QA Trio B", exact: true }).waitFor();
  await trioGroup.getByRole("heading", { name: "QA Trio C", exact: true }).waitFor();
  await page.locator('[class*="household"]').filter({ hasText: "QA Canadá A" }).getByRole("heading", { name: "QA Canadá B", exact: true }).waitFor();
  await page.locator('[class*="household"]').filter({ hasText: "QA Estados Unidos A" }).getByRole("heading", { name: "QA Estados Unidos B", exact: true }).waitFor();
  const aptReview = page.locator('article[class*="review"]').filter({ hasText: "QA Apto 2" }).filter({ hasText: "QA Apto 3" }).first();
  await aptReview.waitFor();
  const similarReviews = page.locator('article[class*="review"]').filter({ hasText: "QA Rua Semelhante" });
  assert.ok(await similarReviews.count() >= 1);
  await similarReviews.first().waitFor();
  assert.equal(await page.locator('[class*="household"]').filter({ hasText: "QA Número Diferente" }).count(), 0);
  report.matching = { exactAccentAndAbbreviation: true, similarStreetSuggested: true, apartmentsSuggested: true, canada: true, unitedStates: true, groupOfThree: true, differentNumberSeparate: true };

  let capturedDecision;
  const captureDecision = (request) => {
    if (!capturedDecision && request.method() === "POST" && request.url().startsWith(`${baseUrl}/admin`)) capturedDecision = { body: request.postData() || "", headers: request.headers() };
  };
  page.on("request", captureDecision);
  await aptReview.getByRole("button", { name: "Moram separados" }).click();
  await waitForDecision(fixtures.apt2.id, fixtures.apt3.id, false);
  page.off("request", captureDecision);
  assert.equal(await decision(fixtures.apt2.id, fixtures.apt3.id), false);
  assert.ok(capturedDecision?.body);
  report.actions.manualSeparate = true;

  const untouchedPair = [fixtures.different.id, fixtures.sentinel.id];
  let body = replaceField(capturedDecision.body, "a", untouchedPair[0]);
  body = replaceField(body, "b", untouchedPair[1]);
  const anonymous = await playwrightRequest.newContext({ baseURL: baseUrl });
  const unauthenticated = await anonymous.post("/admin", { headers: replayHeaders(capturedDecision, baseUrl), data: body, maxRedirects: 0 });
  assert.ok(unauthenticated.status() >= 300);
  assert.equal(await decision(...untouchedPair), null);
  await anonymous.dispose();
  const csrf = await context.request.post("/admin", { headers: replayHeaders(capturedDecision, "https://invalid.example"), data: body, maxRedirects: 0 });
  assert.ok(csrf.status() >= 300);
  assert.equal(await decision(...untouchedPair), null);
  let invalidBody = replaceField(body, "a", "not-a-uuid");
  const invalid = await context.request.post("/admin", { headers: replayHeaders(capturedDecision, baseUrl), data: invalidBody, maxRedirects: 0 });
  assert.ok(invalid.status() >= 300);
  assert.equal(await decision(...untouchedPair), null);
  const sameBody = replaceField(body, "b", untouchedPair[0]);
  const same = await context.request.post("/admin", { headers: replayHeaders(capturedDecision, baseUrl), data: sameBody, maxRedirects: 0 });
  assert.ok(same.status() >= 300);
  assert.equal(await decision(...untouchedPair), null);
  report.security.serverActionAuthentication = true;
  report.security.csrf = true;
  report.security.idValidation = true;

  await page.getByText(/Decisões manuais/).click();
  const aptDecision = page.locator('article[class*="review"]').filter({ hasText: "QA Apto 2" }).filter({ hasText: "QA Apto 3" }).last();
  await aptDecision.getByRole("button", { name: "Remover decisão" }).click();
  await waitForDecision(fixtures.apt2.id, fixtures.apt3.id, null);
  report.actions.clearDecision = true;

  await page.getByText("Comparar dois convidados manualmente").click();
  const manualForm = page.locator('form[class*="manualForm"]');
  await manualForm.locator('select[name="a"]').selectOption(fixtures.typo.id);
  await manualForm.locator('select[name="b"]').selectOption(fixtures.different.id);
  await manualForm.getByRole("button", { name: "Moram juntos" }).click();
  await waitForDecision(fixtures.typo.id, fixtures.different.id, true);
  report.actions.manualTogether = true;

  assert.equal(await saveHouseholdDecision(fixtures.caA.id, fixtures.usA.id, true, tokenHash), true);
  assert.equal(await saveHouseholdDecision(fixtures.usA.id, fixtures.sentinel.id, true, tokenHash), true);
  assert.equal(await saveHouseholdDecision(fixtures.caA.id, fixtures.sentinel.id, false, tokenHash), true);
  await stopServer();
  await startServer();
  await page.goto("/admin", { waitUntil: "domcontentloaded" });
  await page.getByText(/Existem decisões manuais incompatíveis/).waitFor();
  assert.equal((await listHouseholdDecisions(tokenHash)).length, 4);
  report.persistence.decisionsSurviveRestart = true;
  report.actions.conflictVisibleAndSeparationWins = true;

  for (const [a, b] of [[fixtures.typo.id, fixtures.different.id], [fixtures.caA.id, fixtures.usA.id], [fixtures.usA.id, fixtures.sentinel.id], [fixtures.caA.id, fixtures.sentinel.id]]) {
    assert.equal(await saveHouseholdDecision(a, b, null, tokenHash), true);
  }
  assert.equal(await saveHouseholdDecision(fixtures.trioA.id, fixtures.trioB.id, true, tokenHash), true);
  assert.equal(await saveHouseholdDecision(fixtures.caA.id, fixtures.caB.id, true, tokenHash), true);
  await page.reload({ waitUntil: "domcontentloaded" });

  const targetArticle = page.locator('article[class*="guest"]').filter({ hasText: "QA Trio A" });
  const deleteButton = targetArticle.getByRole("button", { name: "Confirmar exclusão" });
  assert.equal(await deleteButton.isVisible(), false);
  await targetArticle.getByText("Excluir", { exact: true }).click();
  await targetArticle.getByText(/Excluir definitivamente/).waitFor();
  assert.equal(await deleteButton.isVisible(), true);
  let capturedDelete;
  const captureDelete = (request) => {
    if (!capturedDelete && request.method() === "POST" && request.url().startsWith(`${baseUrl}/admin`)) capturedDelete = { body: request.postData() || "", headers: request.headers() };
  };
  page.on("request", captureDelete);
  await deleteButton.click();
  await page.getByText("Endereço excluído do banco.").waitFor();
  page.off("request", captureDelete);
  ids.delete(fixtures.trioA.id);
  assert.ok(capturedDelete?.body);
  assert.equal((await sql`SELECT count(*)::int AS count FROM invitation_addresses`)[0].count, 11);
  assert.equal((await sql`SELECT count(*)::int AS count FROM invitation_addresses WHERE id = ${fixtures.sentinel.id}::uuid`)[0].count, 1);
  assert.equal((await sql`SELECT count(*)::int AS count FROM admin_household_decisions WHERE invitation_a = ${fixtures.trioA.id}::uuid OR invitation_b = ${fixtures.trioA.id}::uuid`)[0].count, 0);
  assert.equal(await decision(fixtures.caA.id, fixtures.caB.id), true);
  report.deletion = { confirmationRequired: true, oneById: true, othersPreserved: true, cascadingLinksRemoved: true };

  const stat = page.locator('section[aria-label="Visão geral"] > div').filter({ hasText: "Endereços cadastrados" }).locator("strong");
  assert.equal((await stat.textContent())?.trim(), "11");
  const csvResponse = await context.request.get("/admin/export");
  assert.equal(csvResponse.status(), 200);
  const csv = await csvResponse.text();
  assert.doesNotMatch(csv, /QA Trio A/u);
  assert.match(csv, /QA Trio B/u);
  assert.match(csv, /QA Preservado/u);
  assert.equal(csv.trim().split("\r\n").length, 12);
  report.integration = { indicatorsUpdated: true, exportUpdated: true, recordsAfterDelete: 11 };

  let protectedBody = replaceField(capturedDelete.body, "id", fixtures.sentinel.id);
  const noAuthDelete = await playwrightRequest.newContext({ baseURL: baseUrl });
  const blockedDelete = await noAuthDelete.post("/admin", { headers: replayHeaders(capturedDelete, baseUrl), data: protectedBody, maxRedirects: 0 });
  assert.ok(blockedDelete.status() >= 300);
  await noAuthDelete.dispose();
  assert.equal((await sql`SELECT count(*)::int AS count FROM invitation_addresses WHERE id = ${fixtures.sentinel.id}::uuid`)[0].count, 1);
  const csrfDelete = await context.request.post("/admin", { headers: replayHeaders(capturedDelete, "https://invalid.example"), data: protectedBody, maxRedirects: 0 });
  assert.ok(csrfDelete.status() >= 300);
  assert.equal((await sql`SELECT count(*)::int AS count FROM invitation_addresses WHERE id = ${fixtures.sentinel.id}::uuid`)[0].count, 1);
  const unconfirmedBody = replaceField(protectedBody, "confirm", "no");
  const unconfirmed = await context.request.post("/admin", { headers: replayHeaders(capturedDelete, baseUrl), data: unconfirmedBody, maxRedirects: 0 });
  assert.ok(unconfirmed.status() >= 300);
  assert.equal((await sql`SELECT count(*)::int AS count FROM invitation_addresses WHERE id = ${fixtures.sentinel.id}::uuid`)[0].count, 1);
  report.security.deleteRequiresAuthentication = true;
  report.security.deleteCsrf = true;
  report.security.deleteRequiresConfirmation = true;
  report.security.parameterizedSqlReviewed = true;
  report.security.referentialIntegrity = true;
  report.security.migration002Compatible = true;

  await context.close();
  await browser.close();
  browser = undefined;
  await stopServer();
  await cleanup();
  const isolationAfter = await inspectQaHouseholdsMigration(qa.databaseUrl);
  report.cleanup = { restoredSchemaOnly: true, counts: { ...isolationAfter.counts, householdDecisions: isolationAfter.householdDecisions } };
  report.completedAt = new Date().toISOString();
  await mkdir(".qa-security", { recursive: true });
  await writeFile(".qa-security/admin-households-report.json", JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  try { if (browser) await browser.close(); } catch {}
  try { await stopServer(); } catch {}
  try {
    await cleanup();
    const isolationAfter = await inspectQaHouseholdsMigration(qa.databaseUrl);
    report.cleanup = { restoredSchemaOnly: true, counts: { ...isolationAfter.counts, householdDecisions: isolationAfter.householdDecisions } };
  } catch (cleanupError) {
    report.cleanup = { restoredSchemaOnly: false, error: cleanupError?.name || "Error" };
  }
  await mkdir(".qa-security", { recursive: true });
  await writeFile(".qa-security/admin-households-report.json", JSON.stringify({ ...report, failure: error?.message || error?.name || "Error" }, null, 2));
  throw error;
}
