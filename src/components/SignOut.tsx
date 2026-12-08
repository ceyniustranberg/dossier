"use client";

import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

/** Small fixed control. The server renders it only for a real signed-in person. */
export function SignOutButton({ label }: { label: string }) {
  const router = useRouter();
  return (
    <div className="signout">
      <span title={label}>{label}</span>
      <button type="button" onClick={async () => { await authClient.signOut(); router.push("/login"); router.refresh(); }}>Sign out</button>
    </div>
  );
}
