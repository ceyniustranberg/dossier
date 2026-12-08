import { DEV_USER, repoFail, requireUser } from "@/lib/auth";
import { getDb, issueToken, revokeTokens } from "@/lib/repo";

/**
 * A personal token, for MCP clients that cannot do OAuth. The agent that uses it is its own
 * connection, like an OAuth client, and loses access when the token is revoked here.
 */
async function signedIn() {
  const user = await requireUser("token");
  if (user instanceof Response) return user;
  if (user.id === DEV_USER.id)
    return Response.json({ error: "Sign-in is off locally, so use `Authorization: Bearer dev:<name>` instead of a token." }, { status: 400 });
  if (!user.email) return Response.json({ error: "Your account has no email address." }, { status: 400 });
  return user;
}

/** Issue a new token, revoking the previous one. The response is the only time the token is visible. */
export async function POST() {
  const user = await signedIn();
  if (user instanceof Response) return user;
  try {
    return Response.json({ token: await issueToken(await getDb(), user.id, user.email!) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return repoFail(e);
  }
}

export async function DELETE() {
  const user = await signedIn();
  if (user instanceof Response) return user;
  try {
    await revokeTokens(await getDb(), user.id);
    return new Response(null, { status: 204 });
  } catch (e) {
    return repoFail(e);
  }
}
