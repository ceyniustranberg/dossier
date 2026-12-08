"use client";
import { createAuthClient } from "@neondatabase/auth/next";

/** Browser side of Neon Auth. Talks to /api/auth, which proxies to the Neon Auth server. */
export const authClient = createAuthClient();
