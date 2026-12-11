"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE, SESSION_SECONDS, adminConfigured, createAdminSession, passwordMatches } from "@/lib/admin-session";
import { reserveAdminLoginAttempt } from "@/lib/invitations-repository";

export async function login(formData: FormData) {
  if (!adminConfigured()) redirect("/admin?erro=config");
  const password = formData.get("password");
  if (typeof password !== "string" || password.length > 512) redirect("/admin?erro=senha");
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  let allowed: boolean;
  try { allowed = await reserveAdminLoginAttempt(ip); }
  catch { redirect("/admin?erro=banco"); }
  if (!allowed) redirect("/admin?erro=limite");
  if (!passwordMatches(password)) redirect("/admin?erro=senha");
  (await cookies()).set(ADMIN_COOKIE, createAdminSession(), {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/admin", maxAge: SESSION_SECONDS,
  });
  redirect("/admin");
}

export async function logout() {
  (await cookies()).set(ADMIN_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/admin", maxAge: 0 });
  redirect("/admin");
}
