"use client";

import { useState } from "react";

/** The command that connects an agent to this server. Nothing to sign in to, so nothing to fill in. */
export function Connect({ origin }: { origin: string }) {
  const [copied, setCopied] = useState<string | null>(null);

  const url = `${origin}/api/mcp`;
  const cli = `claude mcp add --transport http dossier ${url}`;
  const json = JSON.stringify({ mcpServers: { dossier: { type: "http", url } } }, null, 2);

  const copy = async (what: string, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(null), 1500); } catch { /* clipboard blocked */ }
  };

  return (
    <div className="connect-panel">
      <p className="label">Claude Code</p>
      <div className="cmd-row">
        <pre className="cmd">{cli}</pre>
        <button className="btn" type="button" onClick={() => copy("cli", cli)}>{copied === "cli" ? "Copied" : "Copy"}</button>
      </div>
      <details>
        <summary>Other agents (JSON config)</summary>
        <div className="cmd-row">
          <pre className="cmd">{json}</pre>
          <button className="btn" type="button" onClick={() => copy("json", json)}>{copied === "json" ? "Copied" : "Copy"}</button>
        </div>
      </details>
      <p className="note">No token and no account. The agent can connect while this server is running on your machine.</p>
    </div>
  );
}
