import "server-only";

/** Neon Auth (people) and the MCP OAuth issuer share one base URL, the branch's Auth URL. */
export function neonAuthEnv() {
  const baseUrl = process.env.NEON_AUTH_BASE_URL?.replace(/\/$/, "");
  const secret = process.env.NEON_AUTH_COOKIE_SECRET;
  return { baseUrl, secret, configured: Boolean(baseUrl && secret && secret.length >= 32) };
}

/** The public origin, without a trailing slash. Needed for the MCP resource id, which must not depend on the request. */
export function siteUrl(): string | undefined {
  const raw = process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
  return raw ? raw.replace(/\/$/, "") : undefined;
}

/**
 * `DOSSIER_AUTH=off` skips sign-in for local testing. Ignored in production builds, so a
 * stray copy of the variable in a deployment cannot open the app.
 */
export function authBypassed(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.DOSSIER_AUTH === "off";
}

/** Emails allowed to sign in. Empty means "any authenticated user" in development only: the
 *  site is public now, so a production build with no allowlist lets nobody in. `*` opens
 *  sign-up to everyone; it has to be said explicitly, so a missing variable never opens the app. */
export function allowedEmails(): string[] {
  return (process.env.DOSSIER_ALLOWED_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/** Anyone with an email address may sign in (`DOSSIER_ALLOWED_EMAILS=*`). */
export const openSignups = () => allowedEmails().includes("*");

export function emailAllowed(email: string | undefined | null): boolean {
  const list = allowedEmails();
  if (list.includes("*")) return Boolean(email);
  if (!list.length) return process.env.NODE_ENV !== "production";
  return Boolean(email && list.includes(email.toLowerCase()));
}
