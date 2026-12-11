import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const ADMIN_COOKIE = "bf_admin_session";
export const SESSION_SECONDS = 8 * 60 * 60;

function configuredPassword() {
  const password = process.env.ADMIN_PASSWORD;
  return password && password.length >= 16 ? password : null;
}
export function adminConfigured() { return configuredPassword() !== null; }
export function passwordMatches(value: string) {
  const password = configuredPassword();
  if (!password || value.length > 512) return false;
  return timingSafeEqual(createHash("sha256").update(value).digest(), createHash("sha256").update(password).digest());
}
function sign(payload: string, password: string) {
  return createHmac("sha256", password).update("bf-admin-session:v1:" + payload).digest("hex");
}
export function createAdminSession(now = Date.now()) {
  const password = configuredPassword();
  if (!password) throw new Error("Admin not configured");
  const payload = `${Math.floor(now / 1000) + SESSION_SECONDS}.${randomBytes(24).toString("hex")}`;
  return `${payload}.${sign(payload, password)}`;
}
export function verifyAdminSession(token: string | undefined, now = Date.now()) {
  const password = configuredPassword();
  if (!password || !token || !/^\d{1,12}\.[a-f0-9]{48}\.[a-f0-9]{64}$/.test(token)) return false;
  const [expiry, nonce, signature] = token.split(".");
  const current = Math.floor(now / 1000);
  const expiration = Number(expiry);
  if (expiration <= current || expiration > current + SESSION_SECONDS) return false;
  return timingSafeEqual(Buffer.from(signature, "hex"), Buffer.from(sign(`${expiry}.${nonce}`, password), "hex"));
}

export function adminSessionExpiresAt(token: string) {
  if (!/^\d{1,12}\./.test(token)) return null;
  const expiry = Number(token.split(".", 1)[0]);
  return Number.isSafeInteger(expiry) ? new Date(expiry * 1000).toISOString() : null;
}

export function adminSessionTokenHash(token: string) {
  return createHash("sha256").update("bf-admin-session-store:v1:").update(token).digest("hex");
}
