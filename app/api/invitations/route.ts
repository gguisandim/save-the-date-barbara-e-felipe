import { NextRequest, NextResponse } from "next/server";
import { validateInvitationAddress } from "@/lib/invitation";
import { hashClientAddress, saveInvitationWithRateLimit } from "@/lib/invitations-repository";
import { getTranslations, localeFromLanguageHeader } from "@/lib/i18n";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_REQUEST_BYTES = 16_000;
const MAX_SUBMISSIONS_PER_HOUR = 5;

function errorResponse(message: string, status: number, fields?: object) {
  return NextResponse.json({ ok: false, message, fields }, { status });
}

function isAllowedOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return request.headers.get("sec-fetch-site") !== "cross-site";

  const allowedOrigins = new Set([request.nextUrl.origin]);
  const configuredUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configuredUrl) {
    try {
      allowedOrigins.add(new URL(configuredUrl).origin);
    } catch {
      // A malformed optional public URL must not make the write endpoint permissive.
    }
  }
  return allowedOrigins.has(origin);
}

export async function POST(request: NextRequest) {
  const locale = localeFromLanguageHeader(request.headers.get("accept-language"));
  const messages = getTranslations(locale).api;
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_REQUEST_BYTES) return errorResponse(messages.tooLarge, 413);
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return errorResponse(messages.invalidFormat, 415);
  }
  if (!isAllowedOrigin(request)) {
    return errorResponse(messages.invalidOrigin, 403);
  }

  let payload: Record<string, unknown>;
  try {
    const body = await request.text();
    if (new TextEncoder().encode(body).byteLength > MAX_REQUEST_BYTES) {
      return errorResponse(messages.tooLarge, 413);
    }
    const parsed: unknown = JSON.parse(body);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return errorResponse(messages.invalidFormat, 400);
    }
    payload = parsed as Record<string, unknown>;
  } catch {
    return errorResponse(messages.unreadable, 400);
  }

  // Campo-isca: pessoas nunca o veem, robôs costumam preenchê-lo.
  if (typeof payload.company === "string" && payload.company.trim()) {
    return errorResponse(messages.couldNotSubmit, 400);
  }

  const validation = validateInvitationAddress(payload, locale);
  if (!validation.success) {
    return errorResponse(messages.reviewFields, 422, validation.errors);
  }

  const forwardedFor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const clientAddress = forwardedFor || request.headers.get("x-real-ip") || "unknown";

  try {
    const ipHash = hashClientAddress(clientAddress);
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const saved = await saveInvitationWithRateLimit(
      validation.data,
      ipHash,
      oneHourAgo,
      MAX_SUBMISSIONS_PER_HOUR,
    );
    if (!saved) {
      return errorResponse(messages.rateLimit, 429);
    }
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch {
    // Never log personal data, query parameters or connection credentials.
    console.error("Invitation persistence failed");
    return errorResponse(messages.persistence, 500);
  }
}
