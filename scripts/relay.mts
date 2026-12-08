/**
 * End-to-end relay over MCP between two dev agents (needs `DOSSIER_AUTH=off`, any DATABASE_URL):
 * alice writes a handover and hands it off; bob picks it up, reads it, and acts on it.
 *   node scripts/relay.mts http://localhost:3000
 */
const base = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
/** The first agent's person: `you` makes the dossier the local dev user's, to look at on the board. */
const ALICE = process.argv[3] ?? "alice";
let nextId = 1;

async function rpc(who: string, method: string, params: unknown) {
  const res = await fetch(`${base}/api/mcp`, {
    method: "POST",
    headers: { Authorization: `Bearer dev:${who}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} → ${res.status}: ${text.slice(0, 300)}`);
  const data = text.startsWith("{") ? text : text.split("\n").filter((l) => l.startsWith("data: ")).map((l) => l.slice(6)).pop()!;
  const msg = JSON.parse(data);
  if (msg.error) throw new Error(`${method}: ${JSON.stringify(msg.error)}`);
  return msg.result;
}

async function tool(who: string, name: string, args: Record<string, unknown>) {
  const r = await rpc(who, "tools/call", { name, arguments: args });
  const text: string = r.content.map((c: { text: string }) => c.text).join("\n");
  console.log(`\n── ${who} · ${name}${r.isError ? " (refused)" : ""}\n${text}`);
  return { text, error: !!r.isError };
}

const init = { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "relay", version: "0" } };
await rpc(ALICE, "initialize", init);
const tools = await rpc(ALICE, "tools/list", {});
console.log(`tools: ${tools.tools.map((t: { name: string }) => t.name).join(", ")}`);

const start = await tool(ALICE, "start_dossier", { kind: "handover", topic: "Move billing to the new API", title: "Billing migration", brief: "Hand over the billing migration half way through.", clusters: ["code", "data"] });
const id = /dossier (\w+)/.exec(start.text)![1];

const added = await tool(ALICE, "add_items", { dossier_id: id, items: [
  { id: "g", t: "goal", c: 0, title: "All invoices go through the v2 billing API", criteria: ["no calls to v1 in logs for 7 days", "refund flow tested"] },
  { id: "s", t: "state", c: 0, title: "Invoices migrated, refunds not yet", body: "The invoice path uses v2 behind a flag set to 100%. Refunds still call v1.", status: "reported" },
  { id: "d", t: "decision", c: 0, title: "Keep the v1 client until refunds move", alternatives: ["delete v1 now and stub refunds"], decided_by: "the user" },
  { id: "a", t: "attempt", c: 1, title: "Backfill with one big transaction", outcome: "failed", body: "Timed out after 30 minutes on 2M rows." },
  { id: "p", t: "pitfall", c: 1, title: "The staging DB has stale currency codes", avoid: "Run the currency fix-up script before testing refunds.", priority: 3 },
  { id: "n", t: "next_step", c: 0, title: "Move refunds to v2", depends_on: ["d"] },
] });
const ids = Object.fromEntries([...added.text.matchAll(/(\w+)=(k\w+)/g)].map((m) => [m[1], m[2]]));

await tool(ALICE, "add_items", { dossier_id: id, items: [{ t: "fact", c: 0, title: "Leak test", body: "use sk_live_" + "51HfakeFAKEfake0000000000000000 for prod" }] });
await tool(ALICE, "act", { dossier_id: id, act: "confirm", target: ids.s, evidence: ["checked the flag dashboard"] });

const off = await tool(ALICE, "hand_off", { dossier_id: id, role: "successor", note: "Refunds are next." });
const code = /DSR-[0-9A-Z]{4}-[0-9A-Z]{4}/.exec(off.text)![0];

await tool("mallory", "open_dossier", { dossier_id: id });
await tool("bob", "pick_up", { code, budget: 1500 });
await tool("mallory", "pick_up", { code });
await tool("bob", "act", { dossier_id: id, act: "confirm", target: ids.s, evidence: [{ kind: "note", value: "flag is at 100% in the dashboard" }] });
await tool("bob", "act", { dossier_id: id, act: "claim", target: ids.n });
await tool("bob", "act", { dossier_id: id, act: "ask", target: ids.p, question: "Where does the fix-up script live?", to: "author" });
await tool(ALICE, "changes_since", { dossier_id: id, rev: 8 });
await tool(ALICE, "grants", { dossier_id: id });
await tool("bob", "list_dossiers", {});

// A second hop, then a revoke that takes both down.
const off2 = await tool("bob", "hand_off", { dossier_id: id, role: "reviewer" });
const code2 = /DSR-[0-9A-Z]{4}-[0-9A-Z]{4}/.exec(off2.text)![0];
await tool("carol", "pick_up", { code: code2, budget: 600 });
await tool("carol", "act", { dossier_id: id, act: "claim", target: ids.n });
const grants = await tool(ALICE, "grants", { dossier_id: id });
const bobGrant = grants.text.split("\n").find((l) => l.includes("bob's agent"))!.split(/\s+/)[0];
await tool(ALICE, "revoke", { dossier_id: id, grant_id: bobGrant, reason: "relay test over" });
const after = await tool("carol", "open_dossier", { dossier_id: id });
if (!after.error) throw new Error("carol can still read after the revoke");
console.log("\nrelay ok");
