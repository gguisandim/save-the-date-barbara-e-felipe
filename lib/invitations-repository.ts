import { randomUUID } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import type { InvitationAddress } from "./invitation.ts";
import {
  decryptInvitationAddress,
  encryptInvitationAddress,
  keyedInvitationHash,
} from "./invitation-crypto.ts";

const DATABASE_TIMEOUT_MS = 10_000;

function getDatabase() {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) throw new Error("DATABASE_URL is required.");
  return neon(connectionString, {
    fetchOptions: { signal: AbortSignal.timeout(DATABASE_TIMEOUT_MS), cache: "no-store" },
  });
}

export function hashClientAddress(value: string) {
  return keyedInvitationHash("client-address", value || "unknown");
}

export function hashSubmissionKey(value: string) {
  return keyedInvitationHash("submission-key", value);
}

export function hashInvitationPayload(address: InvitationAddress) {
  return keyedInvitationHash("invitation-payload", JSON.stringify(address));
}

export type InvitationSaveResult = "inserted" | "duplicate" | "conflict" | "rate-limited";

/** The ordered pair of transaction-scoped advisory locks serializes both the
 * per-IP counter and replays of the same idempotency key across serverless instances. */
export async function saveInvitationWithRateLimit(
  address: InvitationAddress,
  ipHash: string,
  submissionKeyHash: string,
  payloadHash: string,
  sinceIso: string,
  maximum: number,
): Promise<InvitationSaveResult> {
  const sql = getDatabase();
  const id = randomUUID();
  const createdAt = new Date().toISOString();
  const encrypted = encryptInvitationAddress(address);
  const [, existing, inserted] = await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(lock_key)
        FROM (SELECT DISTINCT unnest(ARRAY[
          hashtextextended(${ipHash}::text, 0::bigint),
          hashtextextended(${submissionKeyHash}::text, 1::bigint)
        ]) AS lock_key ORDER BY lock_key) AS ordered_locks`,
    sql`SELECT payload_hash FROM invitation_addresses
        WHERE submission_key_hash = ${submissionKeyHash} LIMIT 1`,
    sql`INSERT INTO invitation_addresses
          (id, encrypted_payload, iv, auth_tag, ip_hash, submission_key_hash, payload_hash, created_at)
        SELECT ${id}::uuid, ${encrypted.encryptedPayload}, ${encrypted.iv}, ${encrypted.authTag},
          ${ipHash}, ${submissionKeyHash}, ${payloadHash}, ${createdAt}::timestamptz
        WHERE NOT EXISTS (
          SELECT 1 FROM invitation_addresses WHERE submission_key_hash = ${submissionKeyHash}
        ) AND (
          SELECT COUNT(*) FROM invitation_addresses
          WHERE ip_hash = ${ipHash} AND created_at >= ${sinceIso}::timestamptz
        ) < ${maximum}::bigint
        ON CONFLICT (submission_key_hash) WHERE submission_key_hash IS NOT NULL DO NOTHING
        RETURNING id`,
  ], { isolationLevel: "ReadCommitted" });

  if (existing.length) {
    return existing[0].payload_hash === payloadHash ? "duplicate" : "conflict";
  }
  return inserted.length ? "inserted" : "rate-limited";
}

export type AdminInvitation = InvitationAddress & {
  id: string;
  createdAt: string;
};

export type AdminInvitationList = {
  rows: AdminInvitation[];
  corruptedIds: string[];
};

export async function listAdminInvitationsWithDiagnostics(): Promise<AdminInvitationList> {
  const sql = getDatabase();
  const stored = await sql`SELECT id, encrypted_payload, iv, auth_tag, created_at
    FROM invitation_addresses ORDER BY created_at DESC, id`;
  const rows: AdminInvitation[] = [];
  const corruptedIds: string[] = [];
  for (const row of stored) {
    try {
      const address = decryptInvitationAddress({
        encryptedPayload: row.encrypted_payload,
        iv: row.iv,
        authTag: row.auth_tag,
      });
      rows.push({ ...address, country: address.country ?? "BR", id: row.id, createdAt: new Date(row.created_at).toISOString() });
    } catch {
      corruptedIds.push(String(row.id));
    }
  }
  return { rows, corruptedIds };
}

export async function listAdminInvitations(): Promise<AdminInvitation[]> {
  const result = await listAdminInvitationsWithDiagnostics();
  if (result.corruptedIds.length) throw new Error("Corrupted invitation records detected.");
  return result.rows;
}

// Shared, durable login throttling across serverless instances. Store hashed IPs only.
export async function reserveAdminLoginAttempt(ip: string): Promise<boolean> {
  const sql = getDatabase();
  const ipHash = hashClientAddress("admin:" + ip);
  const [, , attempts] = await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(842381692773::bigint)`,
    sql`DELETE FROM admin_login_attempts WHERE attempted_at < NOW() - INTERVAL '15 minutes'`,
    sql`INSERT INTO admin_login_attempts (ip_hash)
      SELECT ${ipHash} WHERE (SELECT COUNT(*) FROM admin_login_attempts WHERE ip_hash = ${ipHash}) < 5
      AND (SELECT COUNT(*) FROM admin_login_attempts) < 40 RETURNING id`,
  ], { isolationLevel: "ReadCommitted" });
  return attempts.length > 0;
}

export async function storeAdminSession(tokenHash: string, expiresAt: string) {
  const sql = getDatabase();
  await sql.transaction([
    sql`DELETE FROM admin_sessions WHERE expires_at <= NOW()`,
    sql`INSERT INTO admin_sessions (token_hash, expires_at) VALUES (${tokenHash}, ${expiresAt}::timestamptz)`,
  ]);
}

export async function adminSessionIsActive(tokenHash: string) {
  const sql = getDatabase();
  const rows = await sql`SELECT 1 FROM admin_sessions
    WHERE token_hash = ${tokenHash} AND expires_at > NOW() LIMIT 1`;
  return rows.length === 1;
}

export async function revokeAdminSession(tokenHash: string) {
  const sql = getDatabase();
  await sql`DELETE FROM admin_sessions WHERE token_hash = ${tokenHash}`;
}
