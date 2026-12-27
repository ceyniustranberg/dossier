import { NextResponse, type NextRequest } from "next/server";
import { isLocalRequest } from "@/lib/local";

/**
 * Runs before every request (Next.js 16 calls this file `proxy.ts`; it used to be `middleware.ts`).
 * There is no sign-in: the only check is that the request comes from this machine. See
 * src/lib/local.ts for what that means.
 */
export function proxy(request: NextRequest) {
  if (isLocalRequest(request.headers.get("host"), request.headers.get("origin"))) return NextResponse.next();
  return Response.json({ error: "Dossier only answers requests from this machine." }, { status: 403 });
}

export const config = {
  matcher: [
    // Everything except Next internals and static files.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2?)$).*)",
  ],
};
