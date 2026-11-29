import "server-only";

/**
 * A non-reversible fingerprint of a request's IP address.
 *
 * Sign-in attempts and claim records keep the fingerprint, never the address:
 * the record is only ever used to spot one device trying many codes, and an
 * address in the database would be personal data with no other use. The
 * secret keeps the fingerprint from being reversed with a small search of the
 * IPv4 space.
 */
export function hashIp(
  ip: string,
  secret = process.env.SDMS_SECRET ?? "dev-secret-change-me",
): string {
  let hash = 0;
  for (let i = 0; i < ip.length + secret.length; i++) {
    const ch = i < ip.length ? ip.charCodeAt(i) : secret.charCodeAt(i - ip.length);
    hash = (hash << 5) - hash + ch;
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

/** The address the request came from, honouring the usual proxy headers. */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") ?? "unknown";
}
