import { NextRequest, NextResponse } from "next/server";
import { hasUnexpectedInvitationFields, validateInvitationAddress } from "@/lib/invitation";
import { hashClientAddress, hashInvitationPayload, hashSubmissionKey, saveInvitationWithRateLimit } from "@/lib/invitations-repository";
import { getTranslations, localeFromLanguageHeader } from "@/lib/i18n";
import { getTrustedClientAddress, hasAllowedActionOrigin } from "@/lib/request-security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_REQUEST_BYTES = 16_000;
const MAX_SUBMISSIONS_PER_HOUR = 5;

function errorResponse(message: string, status: number, fields?: object) {
  return NextResponse.json({ ok: false, message, fields }, {
    status,
    headers: { "Cache-Control": "no-store", Vary: "Origin, Accept-Language" },
  });
}

export async function POST(request: NextRequest) {
  const locale = localeFromLanguageHeader(request.headers.get("accept-language"));
  const messages = getTranslations(locale).api;
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (!Number.isFinite(contentLength) || contentLength < 0 || contentLength > MAX_REQUEST_BYTES) return errorResponse(messages.tooLarge, 413);
  const mediaType = request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") {
    return errorResponse(messages.invalidFormat, 415);
  }
  if (!hasAllowedActionOrigin(request.headers)) {
    return errorResponse(messages.invalidOrigin, 403);
  }
  const idempotencyKey = request.headers.get("idempotency-key")?.trim();
  if (!idempotencyKey || !/^[A-Za-z0-9_-]{20,80}$/.test(idempotencyKey)) {
    return errorResponse(messages.invalidFormat, 400);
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

  if (hasUnexpectedInvitationFields(payload)) {
    return errorResponse(messages.invalidFormat, 400);
  }

  // Campo-isca: pessoas nunca o veem, robôs costumam preenchê-lo.
  if (typeof payload.company === "string" && payload.company.trim()) {
    return errorResponse(messages.couldNotSubmit, 400);
  }

  const validation = validateInvitationAddress(payload, locale);
  if (!validation.success) {
    return errorResponse(messages.reviewFields, 422, validation.errors);
  }

  try {
    const ipHash = hashClientAddress(getTrustedClientAddress(request.headers));
    const submissionKeyHash = hashSubmissionKey(idempotencyKey);
    const payloadHash = hashInvitationPayload(validation.data);
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const saved = await saveInvitationWithRateLimit(
      validation.data,
      ipHash,
      submissionKeyHash,
      payloadHash,
      oneHourAgo,
      MAX_SUBMISSIONS_PER_HOUR,
    );
    if (saved === "rate-limited") return errorResponse(messages.rateLimit, 429);
    if (saved === "conflict") return errorResponse(messages.idempotencyConflict, 409);
    return NextResponse.json({ ok: true, replayed: saved === "duplicate" }, {
      status: saved === "inserted" ? 201 : 200,
      headers: { "Cache-Control": "no-store", Vary: "Origin, Accept-Language" },
    });
  } catch {
    // Never log personal data, query parameters or connection credentials.
    console.error("Invitation persistence failed");
    return errorResponse(messages.persistence, 500);
  }
}
