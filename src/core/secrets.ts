/**
 * Refuse items that look like they carry a credential. Handover dossiers from coding sessions are the
 * likely source: env values, tokens and connection strings pasted into a "state" or "artifact" item.
 * Shapes only; a false positive costs the agent one rewrite, a false negative leaks a key.
 */

const PATTERNS: [string, RegExp][] = [
  ["a private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["an AWS access key", /\b(AKIA|ASIA)[0-9A-Z]{16}\b/],
  ["a GitHub token", /\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/],
  ["a GitLab token", /\bglpat-[A-Za-z0-9_-]{20,}\b/],
  ["a Slack token", /\bxox[abposr]-[A-Za-z0-9-]{10,}\b/],
  ["an Anthropic API key", /\bsk-ant-[A-Za-z0-9_-]{20,}\b/],
  ["an OpenAI-style API key", /\bsk-(proj-)?[A-Za-z0-9_-]{32,}\b/],
  ["a Stripe secret key", /\b[rs]k_live_[A-Za-z0-9]{16,}\b/],
  ["a Google API key", /\bAIza[0-9A-Za-z_-]{35}\b/],
  ["a Dossier token", /\bdsr_[A-Za-z0-9_-]{43}\b/],
  ["a Supabase or service secret key", /\bsb_secret_[A-Za-z0-9_-]{20,}\b/],
  ["a JSON web token", /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/],
  ["a connection string with a password", /\b[a-z][a-z0-9+.-]*:\/\/[^\s:@/]+:[^\s@/]{3,}@[^\s/]+/i],
  ["a password assignment", /\b(password|passwd|secret|api[_-]?key|access[_-]?token)\s*[:=]\s*["']?[^\s"'<>]{8,}/i],
];

export interface SecretHit { field: string; what: string }

/** The first credential-looking value in any string field of `value`, with the field's path. */
export function findSecret(value: unknown, path = ""): SecretHit | null {
  if (typeof value === "string") {
    for (const [what, re] of PATTERNS) if (re.test(value)) return { field: path || "(text)", what };
    return null;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) { const h = findSecret(value[i], `${path}[${i}]`); if (h) return h; }
    return null;
  }
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) { const h = findSecret(v, path ? `${path}.${k}` : k); if (h) return h; }
  }
  return null;
}
