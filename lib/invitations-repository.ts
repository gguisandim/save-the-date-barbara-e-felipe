import { randomUUID } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import type { InvitationAddress } from "./invitation.ts";
import { addressRevision, validateAddressEdit } from "./admin-address-edit.ts";
import type { HouseholdDecision } from "./household-matching.ts";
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
  revision?: string;
};

export type AdminInvitationList = {
  rows: AdminInvitation[];
  corruptedIds: string[];
};

export async function listAdminInvitationsWithDiagnostics(): Promise<AdminInvitationList> {
  const sql = getDatabase();
  const stored = await sql`SELECT id, encrypted_payload, iv, auth_tag, created_at
    FROM invitation_addresses ORDER BY created_at DESC, id`;
  return decodeAdminInvitations(stored);
}

function decodeAdminInvitations(stored: Record<string, unknown>[]): AdminInvitationList {
  const rows: AdminInvitation[] = [];
  const corruptedIds: string[] = [];
  for (const row of stored) {
    try {
      const address = decryptInvitationAddress({
        encryptedPayload: String(row.encrypted_payload),
        iv: String(row.iv),
        authTag: String(row.auth_tag),
      });
      rows.push({ ...address, country: address.country ?? "BR", id: String(row.id), revision: addressRevision(String(row.id), String(row.iv)), createdAt: (row.created_at instanceof Date ? row.created_at : new Date(String(row.created_at))).toISOString() });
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

// Read the guest list and saved decisions from the same read-only snapshot.
// Both data queries are gated by the current session, including concurrent revocation.
export async function listAdminMailingSnapshot(tokenHash: string): Promise<{ rows: AdminInvitation[]; decisions: HouseholdDecision[] } | null> {
  const sql = getDatabase();
  const [sessions, stored, decisions] = await sql.transaction([
    sql`SELECT 1 FROM admin_sessions WHERE token_hash=${tokenHash} AND expires_at>NOW() LIMIT 1`,
    sql`SELECT id, encrypted_payload, iv, auth_tag, created_at FROM invitation_addresses
      WHERE EXISTS (SELECT 1 FROM admin_sessions WHERE token_hash=${tokenHash} AND expires_at>NOW())
      ORDER BY created_at DESC, id`,
    sql`SELECT invitation_a, invitation_b, together FROM admin_household_decisions
      WHERE EXISTS (SELECT 1 FROM admin_sessions WHERE token_hash=${tokenHash} AND expires_at>NOW())
      ORDER BY invitation_a, invitation_b`,
  ], { isolationLevel: "RepeatableRead", readOnly: true });
  if (sessions.length !== 1) return null;
  const result = decodeAdminInvitations(stored);
  if (result.corruptedIds.length) throw new Error("Corrupted invitation records detected.");
  return { rows: result.rows, decisions: decisions.map(row => ({ a: String(row.invitation_a), b: String(row.invitation_b), together: row.together === true })) };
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

// Address-only update: preserve the original submission hash (it identifies the
// original request, not the current edited address), rate-limit metadata, UUID,
// created_at and saved grouping decisions. A replay must never overwrite an edit.
export async function editAdminInvitationAddress(id: string, revision: string, input: Record<string, unknown>, tokenHash: string): Promise<"saved" | "invalid" | "stale"> {
  const sql = getDatabase();
  const rows = await sql`SELECT encrypted_payload, iv, auth_tag FROM invitation_addresses
    WHERE id=${id}::uuid AND EXISTS (SELECT 1 FROM admin_sessions WHERE token_hash=${tokenHash} AND expires_at>NOW())`;
  if (rows.length !== 1 || addressRevision(id, String(rows[0].iv)) !== revision) return "stale";
  const previous = rows[0];
  const original = decryptInvitationAddress({ encryptedPayload: String(previous.encrypted_payload), iv: String(previous.iv), authTag: String(previous.auth_tag) });
  const validation = validateAddressEdit(original, input);
  if (!validation.success) return "invalid";
  const encrypted = encryptInvitationAddress(validation.data);
  // Optimistic compare-and-swap: reject concurrent edits/deletions or revocation.
  const saved = await sql`UPDATE invitation_addresses SET encrypted_payload=${encrypted.encryptedPayload}, iv=${encrypted.iv}, auth_tag=${encrypted.authTag}
    WHERE id=${id}::uuid AND iv=${String(previous.iv)}
      AND EXISTS (SELECT 1 FROM admin_sessions WHERE token_hash=${tokenHash} AND expires_at>NOW())
    RETURNING id`;
  return saved.length === 1 ? "saved" : "stale";
}
