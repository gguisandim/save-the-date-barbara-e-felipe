import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { neon } from "@neondatabase/serverless";

export const QA_ENV_FILE = ".env.qa";
export const QA_ENV_NAMES = [
  "DATABASE_URL",
  "INVITATION_DATA_KEY",
  "ADMIN_PASSWORD",
  "NEXT_PUBLIC_SITE_URL",
];

function fingerprint(value) {
  return createHash("sha256").update(String(value)).digest("hex").slice(0, 12);
}

function declaredEnvironmentNames(contents) {
  return [...contents.matchAll(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/gm)]
    .map((match) => match[1]);
}

function canonicalBase64Key(value) {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) return false;
  const decoded = Buffer.from(value, "base64");
  return decoded.length === 32 && decoded.toString("base64") === value;
}

export function loadAndValidateQaEnvironment() {
  const stat = statSync(QA_ENV_FILE);
  assert.ok(stat.isFile() && stat.size > 0, `${QA_ENV_FILE} must be a non-empty file.`);
  const contents = readFileSync(QA_ENV_FILE, "utf8");
  const names = declaredEnvironmentNames(contents);
  assert.equal(new Set(names).size, names.length, `${QA_ENV_FILE} contains duplicate variable names.`);
  assert.deepEqual([...names].sort(), [...QA_ENV_NAMES].sort(), `${QA_ENV_FILE} must contain only the four QA variables.`);

  // process.loadEnvFile does not replace inherited values. Remove only the four
  // controlled names first so this process cannot retain a production target.
  for (const name of QA_ENV_NAMES) delete process.env[name];
  process.loadEnvFile(QA_ENV_FILE);
  for (const name of QA_ENV_NAMES) assert.ok(process.env[name], `${name} is required in ${QA_ENV_FILE}.`);

  const databaseUrl = new URL(process.env.DATABASE_URL);
  assert.ok(["postgres:", "postgresql:"].includes(databaseUrl.protocol), "DATABASE_URL must use PostgreSQL.");
  assert.match(databaseUrl.hostname, /\.neon\.tech$/i, "DATABASE_URL must target Neon QA.");
  assert.ok(["require", "verify-full"].includes(databaseUrl.searchParams.get("sslmode")), "DATABASE_URL must require TLS.");
  assert.ok(canonicalBase64Key(process.env.INVITATION_DATA_KEY), "INVITATION_DATA_KEY must be canonical Base64 for exactly 32 bytes.");
  assert.ok(process.env.ADMIN_PASSWORD.length >= 16 && process.env.ADMIN_PASSWORD.length <= 512, "ADMIN_PASSWORD must contain 16 to 512 characters.");

  const siteUrl = new URL(process.env.NEXT_PUBLIC_SITE_URL);
  const localSite = ["localhost", "127.0.0.1", "::1"].includes(siteUrl.hostname);
  assert.ok(siteUrl.protocol === "https:" || (siteUrl.protocol === "http:" && localSite), "NEXT_PUBLIC_SITE_URL must use HTTPS unless it is local QA.");
  assert.equal(siteUrl.username, "", "NEXT_PUBLIC_SITE_URL must not contain credentials.");
  assert.equal(siteUrl.password, "", "NEXT_PUBLIC_SITE_URL must not contain credentials.");

  // Prevent Next from discovering .env, .env.local, or any production file.
  process.env.__NEXT_PROCESSED_ENV = "true";
  process.env.TRUST_PROXY_HEADERS = "true";

  return {
    databaseUrl,
    siteUrl,
    summary: {
      envFile: QA_ENV_FILE,
      declaredVariables: names,
      databaseHostFingerprint: fingerprint(databaseUrl.hostname),
      siteOriginFingerprint: fingerprint(siteUrl.origin),
      neon: true,
      tls: databaseUrl.searchParams.get("sslmode"),
      encryptionKeyBytes: 32,
      adminPasswordMinimumMet: true,
    },
  };
}

export function qaSql(databaseUrl, { timeoutMs = 15_000 } = {}) {
  const connection = new URL(databaseUrl);
  return neon(connection.toString(), {
    fetchOptions: { signal: AbortSignal.timeout(timeoutMs), cache: "no-store" },
  });
}

export async function inspectQaState(databaseUrl) {
  const sql = qaSql(databaseUrl);
  const [, identityRows, tableRows, columns, indexes, constraints, neonSettings] = await sql.transaction([
    sql`SET TRANSACTION READ ONLY`,
    sql`SELECT current_database() AS database_name,
      current_user AS database_user,
      current_setting('transaction_read_only') AS read_only,
      version() AS server_version`,
    sql`SELECT
      to_regclass('public.invitation_addresses') IS NOT NULL AS invitation_addresses,
      to_regclass('public.admin_sessions') IS NOT NULL AS admin_sessions,
      to_regclass('public.admin_login_attempts') IS NOT NULL AS admin_login_attempts`,
    sql`SELECT table_name, column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name IN ('invitation_addresses', 'admin_sessions', 'admin_login_attempts')
      ORDER BY table_name, ordinal_position`,
    sql`SELECT indexname
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND tablename IN ('invitation_addresses', 'admin_sessions', 'admin_login_attempts')`,
    sql`SELECT constraint_info.conname, constraint_info.convalidated
      FROM pg_constraint AS constraint_info
      JOIN pg_class AS relation ON relation.oid = constraint_info.conrelid
      JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
      WHERE namespace.nspname = 'public' AND relation.relname = 'invitation_addresses'`,
    sql`SELECT name, setting
      FROM pg_settings
      WHERE name IN ('neon.branch_id', 'neon.endpoint_id', 'neon.project_id', 'neon.tenant_id', 'neon.timeline_id')
      ORDER BY name`,
  ], { isolationLevel: "Serializable" });
  const [identity] = identityRows;
  assert.equal(identity.read_only, "on", "QA isolation probe is not read-only.");

  const [tables] = tableRows;
  const columnNames = new Set(columns.map((row) => `${row.table_name}.${row.column_name}`));
  const requiredColumns = [
    "invitation_addresses.id",
    "invitation_addresses.encrypted_payload",
    "invitation_addresses.iv",
    "invitation_addresses.auth_tag",
    "invitation_addresses.ip_hash",
    "invitation_addresses.submission_key_hash",
    "invitation_addresses.payload_hash",
    "invitation_addresses.created_at",
    "admin_sessions.token_hash",
    "admin_sessions.expires_at",
    "admin_login_attempts.ip_hash",
    "admin_login_attempts.attempted_at",
  ];

  const indexNames = new Set(indexes.map((row) => row.indexname));
  const requiredIndexes = [
    "invitation_addresses_iv_uq",
    "invitation_addresses_submission_key_uq",
    "admin_sessions_expiry_idx",
    "admin_login_attempts_time_idx",
    "admin_login_attempts_ip_time_idx",
  ];

  const constraintNames = new Set(constraints.map((row) => row.conname));
  const requiredConstraints = [
    "invitation_iv_base64_length",
    "invitation_tag_base64_length",
    "invitation_payload_bounds",
    "invitation_ip_hash_shape",
    "invitation_submission_hash_shape",
    "invitation_payload_hash_shape",
  ];

  const counts = { invitations: null, sessions: null, login_attempts: null };
  if (tables.invitation_addresses) {
    const [, rows] = await sql.transaction([
      sql`SET TRANSACTION READ ONLY`,
      sql`SELECT count(*)::int AS count FROM invitation_addresses`,
    ], { isolationLevel: "Serializable" });
    counts.invitations = rows[0].count;
  }
  if (tables.admin_sessions) {
    const [, rows] = await sql.transaction([
      sql`SET TRANSACTION READ ONLY`,
      sql`SELECT count(*)::int AS count FROM admin_sessions`,
    ], { isolationLevel: "Serializable" });
    counts.sessions = rows[0].count;
  }
  if (tables.admin_login_attempts) {
    const [, rows] = await sql.transaction([
      sql`SET TRANSACTION READ ONLY`,
      sql`SELECT count(*)::int AS count FROM admin_login_attempts`,
    ], { isolationLevel: "Serializable" });
    counts.login_attempts = rows[0].count;
  }
  const missing = {
    tables: Object.entries(tables).filter(([, present]) => !present).map(([name]) => name),
    columns: requiredColumns.filter((name) => !columnNames.has(name)),
    indexes: requiredIndexes.filter((name) => !indexNames.has(name)),
    constraints: requiredConstraints.filter((name) => !constraintNames.has(name)),
  };
  const migration002 = Object.values(missing).every((items) => items.length === 0);
  const schemaOnly = Object.values(counts).every((count) => count === null || count === 0);
  return {
    readOnly: true,
    schemaOnly,
    migration002,
    databaseFingerprint: fingerprint(identity.database_name),
    databaseUserFingerprint: fingerprint(identity.database_user),
    server: String(identity.server_version).split(" ").slice(0, 2).join(" "),
    neonSettings: Object.fromEntries(neonSettings.map((row) => [row.name, fingerprint(row.setting)])),
    tables,
    counts,
    missing,
  };
}

export async function inspectQaIsolation(databaseUrl) {
  const state = await inspectQaState(databaseUrl);
  assert.equal(state.schemaOnly, true, "QA branch is not schema-only; refusing every write.");
  assert.equal(state.migration002, true, `Migration 002 is incomplete: ${JSON.stringify(state.missing)}`);
  return state;
}

export async function inspectQaHouseholdsMigration(databaseUrl) {
  const isolation = await inspectQaIsolation(databaseUrl);
  const sql = qaSql(databaseUrl);
  const [, readOnlyRows, tableRows, columns, indexes, constraints, counts] = await sql.transaction([
    sql`SET TRANSACTION READ ONLY`,
    sql`SELECT current_setting('transaction_read_only') AS read_only`,
    sql`SELECT to_regclass('public.admin_household_decisions') IS NOT NULL AS admin_household_decisions`,
    sql`SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'admin_household_decisions'
      ORDER BY ordinal_position`,
    sql`SELECT indexname
      FROM pg_indexes
      WHERE schemaname = 'public' AND tablename = 'admin_household_decisions'`,
    sql`SELECT constraint_info.contype, constraint_info.confdeltype, pg_get_constraintdef(constraint_info.oid) AS definition
      FROM pg_constraint AS constraint_info
      JOIN pg_class AS relation ON relation.oid = constraint_info.conrelid
      JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
      WHERE namespace.nspname = 'public' AND relation.relname = 'admin_household_decisions'`,
    sql`SELECT count(*)::int AS decisions FROM admin_household_decisions`,
  ], { isolationLevel: "Serializable" });
  assert.equal(readOnlyRows[0].read_only, "on", "Migration 003 probe is not read-only.");
  assert.equal(tableRows[0].admin_household_decisions, true, "Migration 003 table is missing.");
  assert.deepEqual(columns.map((row) => row.column_name), ["invitation_a", "invitation_b", "together", "updated_at"]);
  const indexNames = new Set(indexes.map((row) => row.indexname));
  assert.ok(indexNames.has("admin_household_decisions_pkey"), "Migration 003 primary-key index is missing.");
  assert.ok(indexNames.has("admin_household_decisions_b_idx"), "Migration 003 secondary index is missing.");
  assert.equal(constraints.filter((row) => row.contype === "p").length, 1, "Migration 003 primary key is missing.");
  assert.equal(constraints.filter((row) => row.contype === "c").length, 1, "Migration 003 ordering check is missing.");
  const foreignKeys = constraints.filter((row) => row.contype === "f");
  assert.equal(foreignKeys.length, 2, "Migration 003 must have two foreign keys.");
  assert.equal(foreignKeys.every((row) => row.confdeltype === "c"), true, "Migration 003 foreign keys must cascade on delete.");
  assert.equal(counts[0].decisions, 0, "QA household decisions are not empty; refusing every write.");
  return {
    ...isolation,
    migration003: true,
    householdDecisions: 0,
    householdConstraints: { primaryKey: true, orderedPairCheck: true, cascadingForeignKeys: 2 },
  };
}
