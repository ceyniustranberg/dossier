import { mcpAuth } from "@/lib/neon-auth";

/**
 * RFC 9728 protected-resource metadata for /api/mcp: tells an MCP client which authorization
 * server (Neon Auth) issues tokens for it. Served for both the bare and the path-inserted URL.
 */
function serve(req: Request): Response {
  const auth = mcpAuth();
  if (!auth) return Response.json({ error: "OAuth is not configured on this server. Use a personal token instead." }, { status: 404 });
  return auth.handleMetadataRequest(req) ?? new Response("Not found", { status: 404 });
}

export { serve as GET, serve as OPTIONS };
