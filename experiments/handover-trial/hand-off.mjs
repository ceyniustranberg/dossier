// Hand a dossier on as a dev identity and print the server's answer (with the pairing code).
//   node hand-off.mjs <dossier-id> [who=you] [role=successor]
const [id, who = "you", role = "successor"] = process.argv.slice(2);
const url = `${process.env.DOSSIER_URL ?? "http://localhost:3000"}/api/mcp`;
let n = 1;
async function rpc(method, params) {
  const res = await fetch(url, { method: "POST",
    headers: { Authorization: `Bearer dev:${who}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: n++, method, params }) });
  const t = await res.text();
  return JSON.parse(t.startsWith("{") ? t : t.split("\n").filter((l) => l.startsWith("data: ")).map((l) => l.slice(6)).pop()).result;
}
await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "hand-off", version: "0" } });
const r = await rpc("tools/call", { name: "hand_off", arguments: { dossier_id: id, role } });
console.log(r.content.map((c) => c.text).join("\n"));
