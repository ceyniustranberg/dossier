/**
 * Dossier has no sign-in, so the one rule is: only this machine may talk to it.
 *
 * The server listens on 127.0.0.1 only. That still leaves web pages open in the user's own
 * browser, which can send requests to localhost. A page on another site gives itself away in one
 * of two ways: its `Origin` header names that site, or (after pointing its own domain name at
 * 127.0.0.1) the `Host` header does. Both must name this machine.
 */

const LOCAL_NAME = /^(localhost|127\.0\.0\.1|\[::1\])$/i;
/** A Host header is a name and an optional port, nothing else. */
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/i;

export function isLocalRequest(host: string | null, origin: string | null): boolean {
  if (!host || !LOCAL_HOST.test(host)) return false;
  // Ordinary page loads and command-line clients send no Origin header.
  if (origin === null) return true;
  try { return LOCAL_NAME.test(new URL(origin).hostname); } catch { return false; }
}
