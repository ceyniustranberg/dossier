import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { INSTRUCTIONS, registerTools } from "@/lib/mcp";
import { AuthServerUnavailableError, identify, type Caller } from "@/lib/mcp-auth";
import { mcpResource } from "@/lib/neon-auth";
import { RepoError } from "@/lib/repo";

// add_images and check_item fetch outside pages; everything else returns in well under a second.
export const maxDuration = 60;

const handler = createMcpHandler(registerTools, {
  serverInfo: { name: "dossier", version: "2.0.0" },
  instructions: INSTRUCTIONS,
  // Never log requests: the bearer token travels in them.
  verboseLogs: false,
});

/**
 * identify() runs before mcp-handler's own wrapper so that an outage of the auth server answers
 * 503 (try again) rather than 401, which would send a client back through sign-in for nothing.
 */
const seen = new WeakMap<Request, Caller | undefined>();

const authed = withMcpAuth(
  handler,
  (req) => {
    const c = seen.get(req);
    return c ? { token: "redacted", clientId: c.connectionId, scopes: [], extra: { ...c } } : undefined;
  },
  {
    required: true,
    // Clients find the authorization server here (RFC 9728), at the path inserted before /api/mcp.
    resourceMetadataPath: "/.well-known/oauth-protected-resource/api/mcp",
    resourceUrl: mcpResource()?.replace(/\/api\/mcp$/, ""),
  },
);

async function route(req: Request): Promise<Response> {
  const [type, token] = req.headers.get("Authorization")?.split(" ") ?? [];
  const bearer = type?.toLowerCase() === "bearer" ? token : undefined;
  try {
    seen.set(req, await identify(req, bearer));
  } catch (e) {
    if (e instanceof AuthServerUnavailableError || (e instanceof RepoError && e.status === 503))
      return Response.json({ error: "Sign-in service is unavailable. Try again shortly." }, { status: 503, headers: { "Retry-After": "10" } });
    console.error("[mcp] identify failed:", e instanceof Error ? e.message : e);
    seen.set(req, undefined);
  }
  return authed(req);
}

export { route as GET, route as POST, route as DELETE };
