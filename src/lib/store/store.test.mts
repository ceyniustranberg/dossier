import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { migrate, pgliteDb, splitSql, type Db } from "./db.ts";
import {
  addItems, agentHolder, approve, connectionFor, createDossier, handOff, importFile, linkHolder, listShared, load, open, perform,
  personHolder, pickUp, revoke, setLink, updateHead, upsertUser, StoreError,
} from "./store.ts";
import { sanitizeItem } from "../../core/items.ts";
import { toFile } from "../../core/format.ts";
import { renderBrief } from "../../core/brief.ts";
import type { Holder, Item } from "../../core/types.ts";

let db: Db;
let ownerAgent: Holder, ownerPerson: Holder, otherAgent: Holder, thirdAgent: Holder;

const items = (...xs: Record<string, unknown>[]) => xs.map((x) => sanitizeItem(x)!) as Item[];
const rule = async (p: Promise<unknown>) => { try { await p; return "ok"; } catch (e) { if (e instanceof StoreError) return e.rule ?? `status ${e.status}`; throw e; } };

before(async () => {
  db = await pgliteDb("memory");
  await migrate(db);
  for (const [id, email] of [["u1", "owner@example.com"], ["u2", "colleague@example.com"], ["u3", "stranger@example.com"]]) await upsertUser(db, { id, email });
  ownerPerson = personHolder("u1", "owner@example.com");
  ownerAgent = agentHolder(await connectionFor(db, "u1", "https://claude.ai/cimd", "Claude Code", "oauth"), "u1", "Claude Code (for owner)");
  otherAgent = agentHolder(await connectionFor(db, "u2", "https://chatgpt.com/cimd", "Codex", "oauth"), "u2", "Codex (for colleague)");
  thirdAgent = agentHolder(await connectionFor(db, "u3", "dev:x", "Other", "dev"), "u3", "Other (for stranger)");
});
after(async () => { await db.close?.(); });

describe("migrations", () => {
  test("split our own SQL into statements", () => {
    assert.equal(splitSql("create table a (x int);\n-- c;\ncreate table b (y int);\n").length, 2);
  });
  test("are recorded and not applied twice", async () => {
    assert.deepEqual(await migrate(db), []);
  });
});

describe("a handover, end to end", () => {
  let id: string, step: string, fact: string;

  test("the owner's agent starts a handover dossier and fills it", async () => {
    ({ id } = await createDossier(db, ownerAgent, { kind: "handover", title: "Flaky checkout test", brief: "Make checkout.spec pass in CI", angle: "", query: "", clusters: ["Work"] }));
    const r = await addItems(db, id, ownerAgent, items(
      { id: "g", t: "goal", title: "checkout.spec passes reliably" },
      { id: "n", t: "next_step", title: "Reproduce with UTC" },
      { id: "f", t: "fact", title: "Fails 1 in 8 on CI", status: "inferred" },
      { id: "p", t: "pitfall", title: "Watch mode hides it", parent: "f" },
    ));
    step = r.ids.get("n")!; fact = r.ids.get("f")!;
    const l = (await load(db, id))!;
    assert.equal(l.items.length, 4);
    assert.equal(l.items.find((i) => i.title === "Watch mode hides it")!.parent, fact, "local ids resolve within one call");
    assert.equal(l.head.rev, 1 + 4, "create + four adds");
    assert.equal(l.items[0].audience, "grantees", "handover items are not for the view link by default");
  });

  test("its own agent can't verify its own claim; the owner as a person can", async () => {
    assert.equal(await rule(perform(db, id, ownerAgent, { act: "confirm", target: fact, reason: "I said so" })), "own_item");
    await perform(db, id, ownerPerson, { act: "confirm", target: fact, reason: "Saw the CI history" });
    const o = await open(db, id, ownerPerson);
    assert.equal(o.st.state.get(fact)!.status, "verified");
  });

  test("a stranger can't read it at all", async () => {
    assert.equal(await rule(open(db, id, thirdAgent)), "status 404");
  });

  let code: string;
  test("hand off as a worker: one-time code, first redeemer wins", async () => {
    ({ code } = await handOff(db, id, ownerAgent, { role: "worker", note: "Take it from here" }));
    assert.match(code, /^DSR-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
    const results = await Promise.allSettled([pickUp(db, code, otherAgent), pickUp(db, code.toLowerCase(), thirdAgent)]);
    const wins = results.filter((r) => r.status === "fulfilled");
    assert.equal(wins.length, 1, "exactly one pickup wins");
    assert.equal((wins[0] as PromiseFulfilledResult<{ dossierId: string }>).value.dossierId, id);
  });

  test("the receiver works within its grant, and appears in listShared", async () => {
    const winner = (await open(db, id, otherAgent).then(() => otherAgent, () => thirdAgent));
    await perform(db, id, winner, { act: "claim", target: step });
    assert.equal(await rule(perform(db, id, winner, { act: "close", payload: { outcome: "done" } })), "not_granted");
    assert.equal(await rule(perform(db, id, winner, { act: "pin", target: fact })), "not_granted");
    await perform(db, id, winner, { act: "complete", target: step });
    const o = await open(db, id, ownerPerson);
    assert.equal(o.st.state.get(step)!.step!.state, "done");
    assert.equal(o.st.custody.length, 1);
    const shared = await listShared(db, winner.user!);
    assert.deepEqual(shared.map((s) => s.id), [id]);
  });

  test("a worker can't pass on rights it can't hand off", async () => {
    const winner = (await open(db, id, otherAgent).then(() => otherAgent, () => thirdAgent));
    assert.equal(await rule(handOff(db, id, winner, { role: "reviewer" })), "not_granted");
  });

  test("revoking the grant cuts the holder off", async () => {
    const winner = (await open(db, id, otherAgent).then(() => otherAgent, () => thirdAgent));
    const o = await open(db, id, winner);
    await revoke(db, id, ownerAgent, o.viewer.grants[0].id, "done here");
    assert.equal(await rule(open(db, id, winner)), "status 404");
  });

  test("credentials are refused, naming the field", async () => {
    const r = await rule(addItems(db, id, ownerAgent, items({ t: "state", title: "env", body: "DATABASE_URL=postgres://app:s3cretpw@db.example.com/x" })));
    assert.equal(r, "credential");
  });

  test("closing ends it", async () => {
    await perform(db, id, ownerAgent, { act: "close", payload: { outcome: "fixed" } });
    assert.equal(await rule(perform(db, id, ownerPerson, { act: "pin", target: fact })), "closed");
  });
});

describe("keeping the description current", () => {
  test("the agent that picks a handover up can rewrite its title and brief; a reviewer can't", async () => {
    const { id } = await createDossier(db, ownerAgent, { kind: "handover", title: "Flaky test: cause found", brief: "Next session should fix it", angle: "", query: "", clusters: ["A"] });
    const { code } = await handOff(db, id, ownerAgent, { role: "successor" });
    await pickUp(db, code, otherAgent);
    await updateHead(db, id, otherAgent, { title: "Flaky test", brief: "Make the orders test pass every run" });
    const o = await open(db, id, ownerAgent);
    assert.equal(o.head.title, "Flaky test");
    assert.equal(o.head.brief, "Make the orders test pass every run");
    assert.ok(o.acts.some((a) => a.act === "update" && a.actor.key === otherAgent.key));

    const review = await handOff(db, id, ownerAgent, { role: "reviewer" });
    await pickUp(db, review.code, thirdAgent);
    assert.equal(await rule(updateHead(db, id, thirdAgent, { brief: "nope" })), "not_granted");
  });
});

describe("chains of grants", () => {
  test("a successor can pass on less, approval holds a pickup, and revocation cascades", async () => {
    const { id } = await createDossier(db, ownerAgent, { kind: "case", title: "Case", brief: "", angle: "", query: "", clusters: ["A"] });
    await addItems(db, id, ownerAgent, items({ t: "fact", title: "x" }));
    const { code } = await handOff(db, id, ownerAgent, { role: "successor", handOff: 1 });
    await pickUp(db, code, otherAgent);
    assert.equal(await rule(handOff(db, id, otherAgent, { role: "reviewer", handOff: 1 })), "hand_off_wider");
    const second = await handOff(db, id, otherAgent, { role: "reviewer", needsApproval: true });
    const p = await pickUp(db, second.code, thirdAgent);
    assert.equal(p.pending, true);
    assert.equal(await rule(open(db, id, thirdAgent)), "status 404", "pending until approved");
    await approve(db, id, ownerPerson, p.grantId!);
    await open(db, id, thirdAgent);
    const mid = (await open(db, id, otherAgent)).viewer.grants[0].id;
    await revoke(db, id, ownerPerson, mid);
    assert.equal(await rule(open(db, id, thirdAgent)), "status 404", "revoking the middle grant cuts off what came from it");
  });
});

describe("the view link", () => {
  test("research dossiers start with one; it shows only 'anyone' items, and rotating kills the old key", async () => {
    const { id, linkKey } = await createDossier(db, ownerAgent, { kind: "research", title: "Deep-sea mining", brief: "", angle: "", query: "", clusters: ["A"] });
    assert.ok(linkKey);
    await addItems(db, id, ownerAgent, items({ t: "fact", title: "public finding" }, { t: "fact", title: "private note", audience: "owner" }));
    const o = await open(db, id, linkHolder(linkKey!));
    assert.deepEqual(o.visible.map((i) => i.title), ["public finding"]);
    assert.equal(await rule(perform(db, id, linkHolder(linkKey!), { act: "flag", target: o.visible[0].id, payload: { kind: "wrong" } })), "not_granted");
    const { key } = await setLink(db, id, ownerAgent, "rotate");
    assert.equal(await rule(open(db, id, linkHolder(linkKey!))), "status 404");
    await open(db, id, linkHolder(key!));
  });
});

describe("questions, supersede and import", () => {
  test("ask, answer, supersede; then export and import keep the statuses", async () => {
    const { id } = await createDossier(db, ownerAgent, { kind: "research", title: "Q", brief: "", angle: "", query: "", clusters: ["A"] });
    const { ids } = await addItems(db, id, ownerAgent, items({ id: "a", t: "fact", title: "old figure" }));
    const asked = await perform(db, id, ownerPerson, { act: "ask", payload: { question: "Where is this from?", to: "author" }, target: ids.get("a") });
    await perform(db, id, ownerAgent, { act: "answer", target: asked.item!, item: sanitizeItem({ t: "fact", title: "From the 2024 report" })! });
    await perform(db, id, ownerAgent, { act: "supersede", target: ids.get("a")!, item: sanitizeItem({ t: "fact", title: "new figure" })! });
    const o = await open(db, id, ownerPerson);
    assert.equal(o.st.state.get(ids.get("a")!)!.status, "superseded");
    assert.ok(o.st.state.get(asked.item!)!.answeredBy);
    const brief = renderBrief({ head: o.head, items: o.items, acts: o.acts, st: o.st, viewer: o.viewer });
    assert.ok(!brief.includes("old figure"), "superseded items stay out of the brief");

    const copy = await importFile(db, otherAgent, JSON.parse(JSON.stringify(toFile(o.head, o.items, o.acts))));
    const c = await open(db, copy, otherAgent);
    assert.equal(c.head.from, id);
    assert.equal(c.st.state.get(ids.get("a")!)!.status, "superseded");
    assert.equal(c.items.length, o.items.length);
  });
});
