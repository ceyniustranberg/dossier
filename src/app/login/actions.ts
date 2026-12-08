"use server";

import { emailAllowed } from "@/lib/env";

/** Checked before a code is mailed, so a stranger's address never gets one. The session check
 *  in src/lib/auth.ts is what actually keeps them out. */
export async function mayEmail(email: string): Promise<boolean> {
  return emailAllowed(email.trim());
}
