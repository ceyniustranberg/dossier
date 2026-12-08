import "server-only";
import { after } from "next/server";
import { AuthServerUnavailableError } from "@neon/oauth/mcp";
import type { Holder } from "@/core/types";
import { authBypassed, emailAllowed, siteUrl } from "./env";
import { mcpAuth } from "./neon-auth";
import { agentHolder, connectionFor, findToken, findUser, getDb, touchToken, upsertUser } from "./repo";

/** Who is calling the MCP endpoint: always an agent, vouched for by the person who connected it. */
export interface Caller {
  holder: Holder;
  userId: string;
  connectionId: string;
  /** How the agent proved itself. */
  via: "oauth" | "token" | "dev";
  origin: string;
}

const DEV = /^dev:([a-z0-9][a-z0-9-]{0,30})$/i;

/**
 * Three kinds of bearer, tried in order:
 * - `dev:<name>`: local development only (`DOSSIER_AUTH=off`, never in production). Each name is
 *   its own person with one agent, so a relay between two people can be tried on one machine.
 * - `dsr_…`: a personal token from the website, for clients without OAuth. Only its hash is stored.
 * - anything else: an OAuth access token from Neon Auth. `sub` is the person, the client id
 *   (a CIMD URL for most MCP clients) names the agent.
 *
 * The connection (person + client) is the agent's identity, so the same Claude Code install keeps
 * its grants across sessions, and a second client of the same person is a different agent.
 */
export async function identify(req: Request, bearer: string | undefined): Promise<Caller | undefined> {
  if (!bearer) return undefined;
  const origin = siteUrl() || new URL(req.url).origin;
  const db = await getDb();

  const dev = DEV.exec(bearer);
  if (dev) {
    if (!authBypassed()) return undefined;
    const name = dev[1].toLowerCase();
    const userId = `dev-${name}`;
    await upsertUser(db, { id: userId, email: `${name}@dev.local`, name });
    const label = name === "you" ? "your dev agent" : `${name}'s agent`;
    const connectionId = await connectionFor(db, userId, `dev:${name}`, label, "dev");
    return { holder: agentHolder(connectionId, userId, label), userId, connectionId, via: "dev", origin };
  }

  if (bearer.startsWith("dsr_")) {
    const owner = await findToken(db, bearer);
    if (!owner || !emailAllowed(owner.email)) return undefined;
    // last_used_at is for the website's token panel; don't make the agent wait for it.
    if (!owner.lastUsedAt || Date.now() - owner.lastUsedAt > 60_000) after(() => touchToken(db, owner.tokenId));
    const connectionId = await connectionFor(db, owner.userId, `token:${owner.tokenId}`, "Agent with a personal token", "token");
    return { holder: agentHolder(connectionId, owner.userId, "agent (personal token)"), userId: owner.userId, connectionId, via: "token", origin };
  }

  const oauth = mcpAuth();
  if (!oauth) return undefined;
  const result = await oauth.verifyAccessToken(bearer); // throws AuthServerUnavailableError when Neon is down
  if (!result.ok) return undefined;
  const { sub, clientId } = result.auth;
  // The person must have signed in to the website (the consent page records them) and still be allowed.
  const user = await findUser(db, sub);
  if (!user || !emailAllowed(user.email)) return undefined;
  const client = clientId || "unknown-client";
  const connectionId = await connectionFor(db, sub, client, clientLabel(client), "oauth");
  return { holder: agentHolder(connectionId, sub, clientLabel(client)), userId: sub, connectionId, via: "oauth", origin };
}

/** A readable name for an OAuth client. CIMD client ids are URLs; show their host. */
export function clientLabel(clientId: string): string {
  try {
    const u = new URL(clientId);
    return `agent via ${u.host}`;
  } catch {
    return `agent ${clientId.slice(0, 24)}`;
  }
}

export { AuthServerUnavailableError };
