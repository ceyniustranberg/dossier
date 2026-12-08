import "server-only";
import { createNeonAuth, type NeonAuth } from "@neondatabase/auth/next/server";
import { createMcpAuth, type McpAuth } from "@neon/oauth/mcp";
import { neonAuthEnv, siteUrl } from "./env";

/**
 * Neon Auth, created on first use: building it at import time would throw during `next build`
 * whenever the variables are absent, and the dev bypass needs no Neon at all.
 */
let people: NeonAuth | null | undefined;
export function neonAuth(): NeonAuth | null {
  if (people !== undefined) return people;
  const env = neonAuthEnv();
  people = env.configured ? createNeonAuth({ baseUrl: env.baseUrl!, cookies: { secret: env.secret! }, logLevel: "warn" }) : null;
  return people;
}

/** The MCP endpoint's resource id: the token's `aud`, and the path its metadata is served under. */
export function mcpResource(): string | undefined {
  const site = siteUrl();
  return site ? `${site}/api/mcp` : undefined;
}

/**
 * Verifies the OAuth access tokens Neon Auth issues to MCP clients (EdDSA JWTs, `aud` = the
 * resource above). Needs the Neon Auth URL and a fixed public site URL.
 */
let agents: McpAuth | null | undefined;
export function mcpAuth(): McpAuth | null {
  if (agents !== undefined) return agents;
  const { baseUrl } = neonAuthEnv();
  const resource = mcpResource();
  agents = baseUrl && resource ? createMcpAuth({ baseUrl, resource, scopesSupported: ["openid", "profile", "email", "offline_access"] }) : null;
  return agents;
}
