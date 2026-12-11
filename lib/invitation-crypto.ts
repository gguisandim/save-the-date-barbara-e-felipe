import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import type { InvitationAddress } from "./invitation.ts";

export type EncryptedInvitation = {
  encryptedPayload: string;
  iv: string;
  authTag: string;
};

function strictBase64(value: string, expectedBytes?: number) {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error("Invalid base64 data.");
  }
  const decoded = Buffer.from(value, "base64");
  if (decoded.toString("base64") !== value || (expectedBytes !== undefined && decoded.length !== expectedBytes)) {
    throw new Error("Invalid base64 data length.");
  }
  return decoded;
}

export function getInvitationEncryptionKey() {
  const configuredKey = process.env.INVITATION_DATA_KEY?.trim();
  if (!configuredKey) throw new Error("INVITATION_DATA_KEY is required.");
  try {
    return strictBase64(configuredKey, 32);
  } catch {
    throw new Error("INVITATION_DATA_KEY must be a canonical 32-byte base64 value.");
  }
}

export function encryptInvitationAddress(address: InvitationAddress): EncryptedInvitation {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getInvitationEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(address), "utf8"), cipher.final()]);
  return {
    encryptedPayload: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
  };
}

export function decryptInvitationAddress(encrypted: EncryptedInvitation): InvitationAddress {
  const iv = strictBase64(encrypted.iv, 12);
  const authTag = strictBase64(encrypted.authTag, 16);
  const payload = strictBase64(encrypted.encryptedPayload);
  const decipher = createDecipheriv("aes-256-gcm", getInvitationEncryptionKey(), iv);
  decipher.setAuthTag(authTag);
  const cleartext = Buffer.concat([decipher.update(payload), decipher.final()]).toString("utf8");
  const parsed: unknown = JSON.parse(cleartext);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Invalid encrypted invitation payload.");
  return parsed as InvitationAddress;
}

export function keyedInvitationHash(purpose: string, value: string) {
  return createHmac("sha256", getInvitationEncryptionKey()).update(`${purpose}:`).update(value).digest("hex");
}
