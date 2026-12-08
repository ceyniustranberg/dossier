import "server-only";
import { cache } from "react";
import { authBypassed, emailAllowed, neonAuthEnv } from "./env";
import { neonAuth } from "./neon-auth";
import { LIMITS, check, type Bucket } from "./ratelimit";
import { RepoError, getDb, personHolder, upsertUser } from "./repo";
import type { Holder } from "@/core/types";

export interface User { id: string; email: string | null; name: string | null }

/** The person the local bypass signs in as. Their agents connect with `Bearer dev:you`. */
export const DEV_USER: User = { id: "dev-you", email: "you@dev.local", name: "You (dev)" };

export type AuthState =
  /** Dev build with Neon Auth unconfigured or `DOSSIER_AUTH=off`: everyone is the dev user. */
  | { mode: "off"; user: User }
  /** Neon Auth is not configured but this is a production build: deny everything. */
  | { mode: "misconfigured"; user: null }
  | { mode: "on"; user: User | null };

async function remember(u: User) {
  try { await upsertUser(await getDb(), u); } catch (e) { console.error("[auth] could not record user:", e instanceof Error ? e.message : e); }
}

/**
 * The one place that decides who is asking. Memoised per render pass so a page and its
 * children share a single session lookup.
 *
 * Failing closed in production is deliberate: deploying without the Neon Auth variables
 * should lock the app, not ship a wide-open prototype.
 */
export const verifySession = cache(async (): Promise<AuthState> => {
  const auth = neonAuth();
  if (authBypassed() || (!auth && process.env.NODE_ENV !== "production")) {
    await remember(DEV_USER);
    return { mode: "off", user: DEV_USER };
  }
  if (!auth) return { mode: "misconfigured", user: null };

  let session;
  try {
    ({ data: session } = await auth.getSession());
  } catch (e) {
    console.error("[auth] session lookup failed:", e instanceof Error ? e.message : e);
    return { mode: "on", user: null };
  }
  const u = session?.user;
  if (!u?.id || !emailAllowed(u.email)) return { mode: "on", user: null };
  const user: User = { id: u.id, email: u.email ?? null, name: u.name ?? null };
  await remember(user);
  return { mode: "on", user };
});

/** Who is looking at a page, if anyone. `bypass` is the dev-only mode. */
export async function viewer(): Promise<{ user: User | null; bypass: boolean }> {
  const s = await verifySession();
  return { user: s.user, bypass: s.mode === "off" };
}

export const holderOf = (u: User): Holder => personHolder(u.id, u.name || u.email);

/**
 * Guard for route handlers: the signed-in person, or a Response to send back.
 * Pass a bucket to apply a per-user rate limit as well.
 */
export async function requireUser(bucket?: Bucket): Promise<User | Response> {
  const s = await verifySession();
  if (s.mode === "misconfigured")
    return Response.json({ error: "Server is missing its Neon Auth configuration, so it is refusing requests." }, { status: 503 });
  if (!s.user) return Response.json({ error: "Not signed in." }, { status: 401 });
  if (bucket) {
    const retry = check(`${bucket}:${s.user.id}`, LIMITS[bucket]);
    if (retry)
      return Response.json({ error: `Too many requests. Try again in ${retry}s.` }, { status: 429, headers: { "Retry-After": String(retry) } });
  }
  return s.user;
}

/** A RepoError as a JSON response; anything else is logged and reported generically. */
export function repoFail(e: unknown): Response {
  if (e instanceof RepoError) return Response.json({ error: e.message, rule: e.rule }, { status: e.status });
  console.error(e);
  return Response.json({ error: "Something went wrong on the server." }, { status: 500 });
}

export const signInConfigured = () => neonAuthEnv().configured;
