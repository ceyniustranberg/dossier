import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { LIMITS, StoreError, addCards, createDossier, dataDir, deleteDossier, listDossiers, loadDossier, meta, updateDossier } from "./store.ts";
import type { CardContent } from "./cards.ts";

let dir: string;
before(async () => { dir = await mkdtemp(path.join(tmpdir(), "dossier-test-")); process.env.DOSSIER_DIR = dir; });
after(async () => { await rm(dir, { recursive: true, force: true }); });

const start = (title = "Deep-sea mining") => createDossier({ query: "deep-sea mining", brief: "What it is", title, angle: "Regulation", clusters: ["History", "Players"] });
const card = (id: string, title = id): CardContent => ({ id, t: "fact", c: 0, title, body: "A finding." });

describe("a dossier is one file", () => {
  test("it is written to the folder DOSSIER_DIR names, as readable JSON", async () => {
    const id = await start();
    assert.equal(dataDir(), dir);
    const saved = JSON.parse(await readFile(path.join(dir, `${id}.json`), "utf8"));
    assert.equal(saved.title, "Deep-sea mining");
    assert.deepEqual(saved.clusters, ["History", "Players"]);
    assert.equal(saved.rev, 1);
  });

  test("it loads in the board's shape, with the summary as the first card", async () => {
    const id = await start();
    await updateDossier(id, { summary: { body: "Two paragraphs.", takeaways: ["One", "Two"] } });
    await addCards(id, [card("k1"), card("k2")]);
    const d = (await loadDossier(id))!.dossier;
    assert.deepEqual(d.cards.map((c) => c.id), ["root", "k1", "k2"]);
    assert.equal(d.cards[0].t, "summary");
    assert.equal(d.cards[0].body, "Two paragraphs.");
    assert.deepEqual(d.cards[0].takeaways, ["One", "Two"]);
    assert.equal(d.cards[0].title, "Deep-sea mining");
  });

  test("nothing is left behind but the dossier files themselves", async () => {
    const id = await start();
    await addCards(id, [card("k1")]);
    for (const name of await readdir(dir)) assert.match(name, /^[0-9A-Za-z]{22}\.json$/);
  });

  test("deleting removes the file, and deleting twice is fine", async () => {
    const id = await start();
    await deleteDossier(id);
    assert.equal(await loadDossier(id), null);
    assert.equal(await meta(id), null);
    await deleteDossier(id);
  });
});

describe("revisions", () => {
  test("every change raises the revision by one, so a polling board sees it", async () => {
    const id = await start();
    assert.equal((await meta(id))!.rev, 1);
    assert.equal(await addCards(id, [card("k1")]), 2);
    assert.equal(await updateDossier(id, { title: "New title" }), 3);
    const m = (await meta(id))!;
    assert.equal(m.rev, 3);
    assert.equal((await loadDossier(id))!.dossier.title, "New title");
  });

  test("writes that arrive together are all kept", async () => {
    const id = await start();
    await Promise.all(Array.from({ length: 20 }, (_, i) => addCards(id, [card(`k${i}`)])));
    const d = (await loadDossier(id))!;
    assert.equal(d.dossier.cards.length, 21);
    assert.equal(d.rev, 21);
  });

  test("a failed write does not block the next one", async () => {
    const id = await start();
    const tooMany = Array.from({ length: LIMITS.cardsPerDossier + 1 }, (_, i) => card(`x${i}`));
    await assert.rejects(addCards(id, tooMany), StoreError);
    assert.equal(await addCards(id, [card("k1")]), 2);
  });
});

describe("cards", () => {
  test("a card with an id already on the board replaces it in place", async () => {
    const id = await start();
    await addCards(id, [card("k1", "Old"), card("k2")]);
    await addCards(id, [card("k1", "New")]);
    const cards = (await loadDossier(id))!.dossier.cards;
    assert.deepEqual(cards.map((c) => c.id), ["root", "k1", "k2"]);
    assert.equal(cards[1].title, "New");
  });

  test("the card limit counts new cards only, and names the numbers", async () => {
    const id = await start();
    await addCards(id, Array.from({ length: LIMITS.cardsPerDossier }, (_, i) => card(`k${i}`)));
    await addCards(id, [card("k0", "Replaced")]);
    await assert.rejects(addCards(id, [card("extra")]), (e: Error) => e instanceof StoreError && e.status === 409 && e.message.includes(String(LIMITS.cardsPerDossier)));
  });
});

describe("what isn't a dossier", () => {
  test("an id that is not a plain id never becomes a path", async () => {
    await writeFile(path.join(dir, "secret.json"), "{}");
    for (const id of ["../secret", "secret", "..", "a/b", ""]) {
      assert.equal(await loadDossier(id), null, id);
      assert.equal(await meta(id), null, id);
    }
    await deleteDossier("../secret");
    assert.ok((await readdir(dir)).includes("secret.json"));
    await rm(path.join(dir, "secret.json"));
  });

  test("changing a dossier that doesn't exist is a 404 that says where to look", async () => {
    await assert.rejects(addCards("A".repeat(22), [card("k1")]), (e: Error) => e instanceof StoreError && e.status === 404 && e.message.includes("list_dossiers"));
  });

  test("the list is newest first, counts cards, and skips files it can't read", async () => {
    const fresh = await mkdtemp(path.join(tmpdir(), "dossier-list-"));
    const keep = process.env.DOSSIER_DIR;
    process.env.DOSSIER_DIR = fresh;
    try {
      assert.deepEqual(await listDossiers(), []);
      const a = await start("First");
      await new Promise((r) => setTimeout(r, 5));
      const b = await start("Second");
      await addCards(a, [card("k1"), card("k2")]);
      await writeFile(path.join(fresh, "B".repeat(22) + ".json"), "not json");
      await writeFile(path.join(fresh, "notes.txt"), "hello");
      const list = await listDossiers();
      assert.deepEqual(list.map((d) => d.id), [b, a]);
      assert.deepEqual(list.map((d) => d.cards), [0, 2]);
    } finally { process.env.DOSSIER_DIR = keep; await rm(fresh, { recursive: true, force: true }); }
  });

  test("a folder that doesn't exist yet lists as empty", async () => {
    const keep = process.env.DOSSIER_DIR;
    process.env.DOSSIER_DIR = path.join(dir, "not-made-yet");
    try { assert.deepEqual(await listDossiers(), []); } finally { process.env.DOSSIER_DIR = keep; }
  });
});
