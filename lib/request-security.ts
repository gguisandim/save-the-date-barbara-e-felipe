export type HeaderReader = { get(name: string): string | null };

function firstForwardedValue(value: string | null) {
  const first = value?.split(",")[0]?.trim();
  return first && first.length <= 128 ? first : null;
}

/** Vercel overwrites these headers. Outside Vercel they are trusted only when
 * the operator explicitly confirms that a hardened reverse proxy overwrites them. */
export function getTrustedClientAddress(headers: HeaderReader) {
  if (process.env.VERCEL === "1") {
    return firstForwardedValue(headers.get("x-vercel-forwarded-for"))
      || firstForwardedValue(headers.get("x-forwarded-for"))
      || firstForwardedValue(headers.get("x-real-ip"))
      || "unknown";
  }
  if (process.env.TRUST_PROXY_HEADERS === "true") {
    return firstForwardedValue(headers.get("x-forwarded-for"))
      || firstForwardedValue(headers.get("x-real-ip"))
      || "unknown";
  }
  return "untrusted-proxy";
}

export function allowedOrigins(requestOrigin: string) {
  const origins = new Set([requestOrigin]);
  const configuredUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configuredUrl) {
    try { origins.add(new URL(configuredUrl).origin); } catch { /* fail closed */ }
  }
  return origins;
}

export function hasAllowedOrigin(headers: HeaderReader, requestOrigin: string) {
  const origin = headers.get("origin");
  return Boolean(origin && allowedOrigins(requestOrigin).has(origin));
}

export function hasAllowedActionOrigin(headers: HeaderReader) {
  const origin = headers.get("origin");
  if (!origin) return false;
  let originUrl: URL;
  try { originUrl = new URL(origin); } catch { return false; }
  const forwardedHost = headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || headers.get("host");
  const protocol = headers.get("x-forwarded-proto")?.split(",")[0]?.trim()
    || originUrl.protocol.slice(0, -1);
  if (host) {
    try { if (originUrl.origin === new URL(`${protocol}://${host}`).origin) return true; } catch { /* fail closed */ }
  }
  const configuredUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!configuredUrl) return false;
  try { return originUrl.origin === new URL(configuredUrl).origin; } catch { return false; }
}
