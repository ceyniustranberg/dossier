import { neonAuth } from "@/lib/neon-auth";

/** Neon Auth's API, proxied so its cookies live on this site. Includes the OAuth consent endpoints. */
type Ctx = { params: Promise<{ path: string[] }> };

function proxy(method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH") {
  return (req: Request, ctx: Ctx) => {
    const auth = neonAuth();
    if (!auth) return Response.json({ error: "Sign-in is not configured on this server." }, { status: 503 });
    return auth.handler()[method](req, ctx);
  };
}

export const GET = proxy("GET");
export const POST = proxy("POST");
export const PUT = proxy("PUT");
export const DELETE = proxy("DELETE");
export const PATCH = proxy("PATCH");
