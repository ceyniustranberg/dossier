import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { INSTRUCTIONS, registerTools, type Caller } from "@/lib/mcp";

// add_images fetches up to 10 outside pages; everything else returns in well under a second.
export const maxDuration = 60;

const handler = createMcpHandler(registerTools, {
  serverInfo: { name: "dossier", version: "2.0.0" },
  instructions: INSTRUCTIONS,
  verboseLogs: false,
});

/**
 * No token and no account: src/proxy.ts has already checked that the request comes from this
 * machine. This only tells the tools which address the agent reached the server at, so the links
 * they return open the same server.
 */
function local(req: Request) {
  const extra: Caller = { origin: `http://${req.headers.get("host") ?? "localhost:4747"}` };
  return { token: "local", clientId: "local", scopes: [], extra: { ...extra } };
}

const route = withMcpAuth(handler, local);

export { route as GET, route as POST, route as DELETE };
