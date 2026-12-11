"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE, SESSION_SECONDS, adminConfigured, adminSessionExpiresAt, adminSessionTokenHash, createAdminSession, passwordMatches } from "@/lib/admin-session";
import { reserveAdminLoginAttempt, revokeAdminSession, storeAdminSession } from "@/lib/invitations-repository";
import { getTrustedClientAddress, hasAllowedActionOrigin } from "@/lib/request-security";

export async function login(formData: FormData) {
  if (!adminConfigured()) redirect("/admin?erro=config");
  const password = formData.get("password");
  if (typeof password !== "string" || password.length > 512) redirect("/admin?erro=senha");
  const h = await headers();
  if (!hasAllowedActionOrigin(h)) redirect("/admin?erro=origem");
  const ip = getTrustedClientAddress(h);
  let allowed: boolean;
  try { allowed = await reserveAdminLoginAttempt(ip); }
  catch { redirect("/admin?erro=banco"); }
  if (!allowed) redirect("/admin?erro=limite");
  if (!passwordMatches(password)) redirect("/admin?erro=senha");
  const token = createAdminSession();
  const expiresAt = adminSessionExpiresAt(token);
  if (!expiresAt) redirect("/admin?erro=config");
  try { await storeAdminSession(adminSessionTokenHash(token), expiresAt); }
  catch { redirect("/admin?erro=banco"); }
  (await cookies()).set(ADMIN_COOKIE, token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/admin", maxAge: SESSION_SECONDS,
    priority: "high",
  });
  redirect("/admin");
}

export async function logout() {
  const h = await headers();
  if (!hasAllowedActionOrigin(h)) redirect("/admin?erro=origem");
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE)?.value;
  if (token) {
    try { await revokeAdminSession(adminSessionTokenHash(token)); }
    catch { redirect("/admin?erro=banco"); }
  }
  cookieStore.set(ADMIN_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/admin", maxAge: 0, priority: "high" });
  redirect("/admin");
}
