# Handover trial: two Claude Code sessions, one flaky test

The first real test of the coding handover (8 Dec 2026), kept so it can be rerun and grown into experiment E2 (see `docs/PLAN.md`).

`fixture/shop` is a tiny Node project whose only test fails about half the time: `confirmOrder` queues the email job before the order's transaction commits, so the job sometimes reads the order as pending. The fix is to queue it after the commit.

## Rerun it

You need Node 22, the `claude` CLI signed in, and the app running locally with sign-in off:

```
DATABASE_URL=pglite:memory DOSSIER_AUTH=off npm run dev
```

Copy the fixture somewhere outside this repo and make it a git repo, so the agents can diff:

```
cp -r experiments/handover-trial/fixture/shop /tmp/shop && cd /tmp/shop && git init -q && git add -A && git commit -qm start
```

Session A, as your own agent, diagnoses and hands over:

```
experiments/handover-trial/run-session.sh you /tmp/shop "tests/orders.test.js is flaky. Find out why: run it several times and read the code. Don't change any code; I'm stopping for today and another session will do the fix. Once you know the cause, run /dossier:handover for whoever picks it up."
```

Its result ends with a pairing code and a link. Session B, as someone else's agent, picks it up within 15 minutes:

```
experiments/handover-trial/run-session.sh bob /tmp/shop "/dossier:pick-up DSR-XXXX-XXXX

Then carry on with the work it describes, and keep the dossier up to date as you go. Don't commit; leave the changes in the working tree for me to review."
```

To hand the same dossier on again later, as its owner: `node experiments/handover-trial/hand-off.mjs <dossier-id> you successor`.

Set `DOSSIER_URL` if the app isn't on `http://localhost:3000`.

## What happened

- A found the race, confirmed it over 30 runs, changed nothing and filed about 15 items: goal, state, decision, attempts, steps, pitfalls, artifacts.
- B picked up with the code, checked the diagnosis against the source and confirmed it, claimed and completed the steps, made the two-line fix and verified it with 50 to 100 runs in a row.
- A third session, given a new code later, re-checked the fix and brought the dossier's title and brief up to date unprompted.
- Each session cost about $0.30.
- The gaps it showed, all fixed in the skills: B left the old state next to its new one; A recorded its own tool permissions as a constraint; A wrote progress into the brief.

## Towards E2

E2 compares how B does from nothing, from a free-text summary and from a dossier. To get there:

1. Add about ten fixtures like `shop`, each with a bug that is easy to misdiagnose and a test that shows when it is fixed.
2. A script runs A once per fixture, then B three ways per fixture (no handover, A's summary, the dossier).
3. Score each B run on whether the test passes, dead ends A had already ruled out that B tried again, and tokens and turns.

At about $0.30 a session, a full run is roughly 40 sessions per ten fixtures, about $12 to $15.
