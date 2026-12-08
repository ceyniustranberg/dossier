import Link from "next/link";
import { verifySession } from "@/lib/auth";

export default async function NotHere() {
  const s = await verifySession();
  return (
    <main className="login">
      <div className="login-card">
        <h1>Not here</h1>
        <p className="login-sub">
          There is no dossier at this address that you can open. It may have been deleted, its view link replaced, or your access revoked.
          {!s.user && " If it was handed to you, sign in first."}
        </p>
        <p className="login-sub">{s.user ? <Link href="/">Your dossiers</Link> : <Link href="/login">Sign in</Link>}</p>
      </div>
    </main>
  );
}
