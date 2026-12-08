"use client";

import { authClient } from "@/lib/auth-client";

/** Small fixed control. The server renders it only for a real signed-in person. */
export function SignOutButton({ label }: { label: string }) {
  return (
    <div className="signout">
      <span title={label}>{label}</span>
      <button type="button" onClick={async () => { await authClient.signOut(); window.location.assign("/login"); }}>Sign out</button>
    </div>
  );
}
