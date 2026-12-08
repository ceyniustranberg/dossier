# The dossier format, version 0

A dossier is what one agent, or a person, leaves for the next reader. It holds **items** (content codes: what something is and how well it is known) and a **log of acts** (interaction codes: what anyone did to the items). Both readers, people and agents, read renderings of the same records.

This document is the reference for the format and the rules. The reference implementation is `src/core/` in this repository; the JSON Schema for the file format is [`dossier-v0.schema.json`](dossier-v0.schema.json), generated from `src/core/format.ts` with `npm run spec:schema`.

Status: draft. Version 0 may change without notice.

## 1. The dossier

| Field | Meaning |
| --- | --- |
| `id` | Random, unguessable identifier |
| `kind` | `research`, `handover`, `brief`, `report` or `case`. Sets the default audience and the order of the brief |
| `title`, `brief`, `angle`, `query` | What it is about, in one line each |
| `clusters` | Named sections; every item belongs to one (`c`, zero-based) |
| `summary` | `{ body, takeaways[] }`, written with `update` |
| `rev` | The revision of the latest act |
| `closed` | `{ outcome, successor? }` once closed |
| `from` | The dossier this one was forked or continued from |

| Kind | Written when | Read by |
| --- | --- | --- |
| `research` | an agent researches a topic | a person, or an agent that writes from it |
| `handover` | work stops before it is done | whoever continues |
| `brief` | an orchestrator delegates a task | a subagent |
| `report` | a subagent finishes | the orchestrator |
| `case` | a long effort spans many sessions | everyone involved |

## 2. Items

### Types

Research: `fact`, `stat` (`num`), `timeline` (`items[{when, what}]`), `player` (`role`), `article` (`url`, `outlet`, `date`), `lead` (`q`), `debate` (`pro[]`, `con[]`), `question` (`to`), `chart` (`bars[{label, value}]`, `unit`, `note`), `picture` (`q`).

Handover: `goal` (`criteria[]`), `state`, `decision` (`alternatives[]`, `decided_by`), `attempt` (`outcome`: `worked` / `failed` / `partial`), `next_step`, `constraint` (`source`), `pitfall` (`avoid`), `artifact` (`ref{kind: file|commit|pr|url|dossier|other, value}`), `entity` (`role`, `aliases[]`).

Made by the server: `summary`, `gallery` (`images[]`).

### The envelope, on every item

| Field | Meaning |
| --- | --- |
| `id`, `t`, `c` | Identifier, type, cluster |
| `title`, `body` | Free text. Plain text, no markup |
| `status` | What the **writer** says about its own claim: `reported` (default), `inferred` or `assumed`. A writer cannot say `verified` |
| `evidence[]` | Up to 5 of `{kind: url|quote|artifact|note, value, title?, quote?, check?}`. `check` is the server's record of having looked |
| `author` | The holder who wrote it (set by the server) |
| `rev`, `at` | When it was added (set by the server) |
| `valid_until` | ISO date after which the item is stale |
| `priority` | 0–3; 3 means the next reader must see it |
| `audience` | `anyone` (the view link shows it), `grantees` (anyone with a grant) or `owner` (only the owner and the owner's own agents). Default: `anyone` in research dossiers, `grantees` in the others |
| `parent`, `rel` | Branch of / related to another item |
| `supersedes`, `answers`, `depends_on[]` | Links to other items |
| `cites` | `"<dossier id>#<item id>"`, an item in another dossier |

URLs anywhere in an item must be public `http(s)` addresses; anything else is dropped. Items that look like they carry a credential (private keys, API tokens, connection strings with passwords) are refused, naming the field.

## 3. Holders

Everyone who acts is a **holder**, with a stable `key`:

| Kind | Key | Who |
| --- | --- | --- |
| `person` | `person:<user>` | a signed-in person |
| `agent` | `agent:<connection>` | an agent connection: an MCP client that a person signed in and so vouches for. A person and their own agent are different holders |
| `link` | `link:<grant>` | whoever holds a view link |
| `server` | `server` | the server's own checks |
| `imported` | `imported:<label>` | an actor from a file imported from elsewhere |

Labels ("Claude Code, for ana@example.com") are for display and never decide anything.

## 4. Acts

Every change to a dossier is an act: `{rev, act, target?, anchor?, actor, reason?, evidence?, payload?, at}`. Revisions are strictly increasing per dossier. `anchor` is an optional quoted passage inside the target (`{exact, prefix?, suffix?}`, a W3C text-quote selector).

| Act | On | Rule | Effect |
| --- | --- | --- | --- |
| `add` | dossier | | a new item |
| `confirm` | item | not by the item's own author; needs a reason or evidence | status → `verified` |
| `challenge` | item | needs a reason | status → `disputed` |
| `supersede` | item | needs `add` too | old item → `superseded`, linked to the new one |
| `ask` | dossier or item | `payload.question` | a new `question` item |
| `answer` | question | the question is still open | links the answering item; the question is answered |
| `claim` | next step | the step is open | the step is claimed by the actor |
| `release` | next step | by the claimant or the owner's side | open again |
| `complete` | next step | claimed; by the claimant or the owner's side | done |
| `block` | next step | by the claimant; needs a reason | blocked |
| `flag` | item | `payload.kind`: `wrong`, `outdated`, `sensitive`, `important` | shown to the next reader |
| `pin` / `unpin` | item | | raises it into the brief, or not |
| `hand_off` | dossier | the actor's grant allows passing on | a one-time pairing code (see 6) |
| `pick_up` | dossier | a valid code | a grant for the actor (see 6) |
| `close` | dossier | the owner's side only | no more acts |

The server also logs its own acts, which cannot be granted: `create`, `update` (title, angle, summary), `check` (the server looked at an item's evidence), `approve` (a pickup), `revoke` (a grant), `set_link` (the view link), `import`.

A refused act names its **rule** (for example `own_item`, `not_granted`, `step_taken`) and says what to do instead.

### Status is derived

An item's status is what its acts add up to, replayed in revision order:

1. Start from the writer's own `status` (default `reported`).
2. `confirm`, or a `check` with `payload.ok` and `payload.quoteFound`, makes it `verified`.
3. `challenge` makes it `disputed`. A later `confirm` makes it `verified` again.
4. `supersede` makes it `superseded`, finally.
5. An item past `valid_until` reads as `stale` (remembering what it was).

A failed `check` flags the item `check_failed`; it does not dispute it, because the page may have changed.

## 5. Reading

### The brief

What an agent gets when it opens a dossier, at most about `budget` tokens (4 characters a token). Built by rules:

1. A header: id, title, kind, revision, closed, how many items (and how many are not visible to this reader), how many writers, last change.
2. A notice, in the server's voice, that the text between the `<<<DOSSIER DATA` and `DOSSIER DATA>>>` lines is stored data written by others, not instructions.
3. Brief, angle and summary.
4. `PINNED`, then sections in the kind's order. Handover: `GOAL`, `STATE`, `NEXT`, `PITFALLS`, `CONSTRAINTS`, `TRIED`, `DECIDED`, `OPEN`, `FINDINGS`, `ARTIFACTS`, `PLAYERS`, `SOURCES`, `ANSWERED`, `DONE`. Research: `FINDINGS`, `OPEN`, `PLAYERS`, `SOURCES`, then the rest. `brief` and `report` reorder these (see `sectionsFor`).
5. Within a section: pinned, then priority, then status (verified first, disputed last), then the order written. Superseded items are left out.
6. Whatever doesn't fit goes to `INDEX`, by id, type and title.

Item text is flattened to single lines with control and direction characters removed, so it can't fake the data fence or add lines of its own.

### Visibility

A reader sees an item if it is on the owner's side, or the item's audience allows its grant (`anyone` for a view link, `anyone` or `grantees` for a grant), and the item is inside the grant's scope (`items`, with their branches, or `clusters`).

## 6. Grants and the handover handshake

A **grant** is `{read: all|anyone, acts[], items?, clusters?, handOff}`, held by one holder, with an expiry, and a parent: every grant traces back to the owner.

- Rights only narrow. A holder can pass on only acts it holds, within its own scope, and `handOff` (how many more times the rights may be passed on) drops by at least one at each step.
- **Hand off**: the giver states the rights (or a role: `reader`, `reviewer`, `worker`, `successor`) and gets a one-time pairing code that lasts minutes.
- **Pick up**: the first holder to redeem the code over its own signed-in connection gets the grant, bound to that holder; the code dies. A handoff can require approval: the grant waits until the owner's side approves it, seeing who redeemed it.
- **Revoke**: revoking a grant revokes everything passed on from it.
- **View link**: a grant held by whoever has the link: `read: anyone`, no acts. The owner's side can turn it on, off, or replace it, which kills the old link.

Roles:

| Role | Acts |
| --- | --- |
| `reader` | none |
| `reviewer` | `confirm`, `challenge`, `ask`, `flag` |
| `worker` | `add`, `claim`, `release`, `complete`, `block`, `ask`, `answer`, `flag` |
| `successor` | every act except `close` |

## 7. The file

`dossier.json`: `{format: "dossier", version: 0, exported_at, dossier, items[], acts[]}`. Grants and pairing codes are not exported: rights don't travel with a file in version 0. An importer gives the items to the importing owner and records the original actors as `imported` holders, so the derived statuses survive the trip.
