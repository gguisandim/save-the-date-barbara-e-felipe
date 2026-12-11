import { createCipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import type { InvitationAddress } from "@/lib/invitation";

type StoredInvitation = { id: string; createdAt: string };

function getDatabase() {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) throw new Error("DATABASE_URL is required.");
  return neon(connectionString);
}

function getEncryptionKey() {
  const configuredKey = process.env.INVITATION_DATA_KEY?.trim();
  if (!configuredKey) throw new Error("INVITATION_DATA_KEY is required.");
  const decoded = Buffer.from(configuredKey, "base64");
  if (decoded.length !== 32) throw new Error("INVITATION_DATA_KEY must be a 32-byte base64 value.");
  return decoded;
}

function encryptAddress(address: InvitationAddress) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(address), "utf8"), cipher.final()]);
  return {
    encryptedPayload: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
  };
}

export function hashClientAddress(value: string) {
  return createHash("sha256").update(getEncryptionKey()).update(value || "unknown").digest("hex");
}

/** Serialize submissions for the same IP hash, even across Vercel instances.
 * Separate statements under Read Committed ensure the count sees the previous
 * lock holder's committed insert. The advisory lock ends with the transaction.
 */
export async function saveInvitationWithRateLimit(
  address: InvitationAddress,
  ipHash: string,
  sinceIso: string,
  maximum: number,
): Promise<StoredInvitation | null> {
  const sql = getDatabase();
  const id = randomUUID();
  const createdAt = new Date().toISOString();
  const encrypted = encryptAddress(address);
  const [, inserted] = await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(hashtextextended(${ipHash}::text, 0::bigint))`,
    sql`INSERT INTO invitation_addresses (id, encrypted_payload, iv, auth_tag, ip_hash, created_at)
        SELECT ${id}::uuid, ${encrypted.encryptedPayload}, ${encrypted.iv}, ${encrypted.authTag}, ${ipHash}, ${createdAt}::timestamptz
        WHERE (SELECT COUNT(*) FROM invitation_addresses
               WHERE ip_hash = ${ipHash} AND created_at >= ${sinceIso}::timestamptz) < ${maximum}::bigint
        RETURNING id`,
  ], { isolationLevel: "ReadCommitted" });
  return inserted.length ? { id, createdAt } : null;
}
