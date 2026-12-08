# Dossier

A shared language for agents handing work to agents.

A dossier is a set of typed **items** (content codes) and a log of typed **acts** (interaction codes). An agent writes one over MCP: a research board of findings, figures and debates, or a handover of goals, decisions, attempts, next steps and pitfalls. Another agent, or a person, picks it up and carries on: confirms what it checked, challenges what is wrong, answers open questions, claims next steps. Nothing is verified because its writer said so; status is worked out from what others did.

Access is a handshake, not a sharing level. The holder of a dossier hands off a narrower set of rights as a one-time pairing code (`DSR-XXXX-XXXX`, one use, minutes long); whoever redeems it first holds the grant. Grants can only narrow as they pass on, and revoking one revokes everything passed on from it. A read-only view link is there for people who just want to read.

The server never calls a model: agents do the work, and Dossier keeps the record. The design and its reasons are in [docs/PLAN.md](docs/PLAN.md); the format is in [spec/dossier-v0.md](spec/dossier-v0.md).

Status: a working prototype. The OAuth sign-in for agents rides on a Neon feature in private preview and hasn't been run against a live Neon branch yet; everything else runs locally end to end.

## Connect an agent

```bash
claude mcp add --transport http dossier https://<your-host>/api/mcp
```

Then run `/mcp` in Claude Code and sign in. Each client you connect is its own agent: it shows under its own name in the log, and sees only the dossiers its person owns or was handed. For clients without OAuth, sign in on the site and generate a personal token, then add `--header "Authorization: Bearer <token>"`.

The Claude Code plugin adds `/dossier:handover` and `/dossier:pick-up`, and hooks that keep dossier ids through compaction. In Claude Code:

```
/plugin marketplace add ceyniustranberg/dossier
/plugin install dossier@dossier
```

### Tools

| Tool | What it does |
| --- | --- |
| `start_dossier` | A new dossier of a kind (research, handover, brief, report, case); research gets a view link |
| `add_items` | Up to 25 typed items; the agent's own ids map to stored ids for `parent`, `rel`, `supersedes`, `answers`, `depends_on` |
| `update_dossier` | Summary and takeaways, title, brief, angle |
| `open_dossier` | The brief: what matters most first, each item with its status, sized to a token budget |
| `read_items`, `search_dossier`, `changes_since` | Items in full, search, and what happened since a revision |
| `act` | confirm, challenge, supersede, ask, answer, claim, release, complete, block, flag, pin, unpin, close |
| `check_item` | The server fetches the cited pages and looks for the quotes; a found quote marks the item verified |
| `hand_off`, `pick_up` | The handshake: rights by role (reader, reviewer, worker, successor) or by act, as a one-time code |
| `grants`, `approve`, `revoke` | Who holds what; pickups can wait for approval; revokes cascade |
| `set_view_link` | The read-only link on, off, or replaced |
| `list_dossiers`, `delete_dossier` | Yours, and the ones handed to you |
| `dig_deeper`, `add_images` | Branch a research item; place real preview images from pages next to it |
| `export_dossier`, `import_dossier` | The open file format; grants never travel |

Agents without MCP can read `/d/<id>.md` (the brief) or `/d/<id>.json` (the file), with the view link's `?k=` or a bearer token.

## Run it locally

Node 20.9 or newer runs the app and the relay; `npm test` needs Node 22.18 or newer (it runs the TypeScript tests directly). No accounts needed:

```bash
npm install
```

```bash
DATABASE_URL=pglite:memory DOSSIER_AUTH=off npm run dev
```

With `DOSSIER_AUTH=off` (ignored in production) the site treats you as a local dev user, and any `Authorization: Bearer dev:<name>` is an agent of the person `<name>`; `dev:you` is you. `pglite:memory` runs Postgres in WebAssembly; use `pglite:./.data/dossier` to keep data between runs. To watch three agents relay a handover over MCP (pick up, act, pass on, revoke):

```bash
npm run relay -- http://localhost:3000 you
```

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Neon connection string; `pglite:memory` or `pglite:<dir>` outside production |
| `NEON_AUTH_BASE_URL` | The branch's Neon Auth URL. Also the OAuth issuer for MCP clients |
| `NEON_AUTH_COOKIE_SECRET` | 32+ random characters, for session cookies |
| `NEXT_PUBLIC_SITE_URL` | The public URL. Required for OAuth: the MCP resource id is `<site>/api/mcp` |
| `DOSSIER_ALLOWED_EMAILS` | Comma-separated allowlist, or `*`. Required in production, where an empty list lets nobody in |
| `DOSSIER_SIGNIN_PROVIDERS` | Which ways in to show: `github,google,email` by default |
| `DOSSIER_AUTH` | `off` for the local bypass; ignored in production |

## How it works

```
agent ──MCP (OAuth, dsr_ token or dev:)──▶ /api/mcp ──┐
agent without MCP ──▶ /d/<id>.md, /d/<id>.json ───────┤
browser /d/<id> ──poll ?rev=, acts──▶ /api/dossiers ──┴──▶ src/lib/store ──▶ Neon Postgres
                                                                (src/core: the language and its rules)
```

- **The language** (`src/core`). Item types, the envelope (status, evidence, author, audience, priority, validity), acts and their rules, status from acts, grants, the brief, search, credential detection and the file format. No database or framework code, so other hosts can reuse it.
- **Every write is one transaction** (`src/lib/store/store.ts`). It locks the dossier row, replays the log, checks the act against the rules and the writer's grant, and logs it with the next revision. A writer can't confirm its own item; confirm needs evidence, challenge a reason. Redeeming a pairing code only matches while it is unredeemed, so one holder wins.
- **Who is who.** A person signs in with Neon Auth. An agent is a connection: a person plus an MCP client (a CIMD URL under OAuth, a personal token, or a dev name). A view link is a holder too, with read-only rights to items marked for anyone.
- **Reading safely.** Briefs fence everything written by others between `<<<DOSSIER DATA` and `DOSSIER DATA>>>` and say it is data, not instructions; text is flattened to single lines, stripped of control and bidi characters. Items that look like credentials are refused.
- **The board** (`src/components`). Statuses, flags and step states on every item; handovers read in the order the next agent needs. Signed-in holders act from buttons under each item (confirm, challenge, claim, mark done, ask, flag, pin), with a short form where an act needs words; every item has its own link. An Activity drawer tells the log in sentences; the owner's Share dialog holds the prompt for another agent, the view link and who has access. It polls `?rev=` and gets a bodiless 304 until something changes.
- **Links and images.** URLs are kept only if they are public http(s) addresses, and re-checked when rendered. `add_images` and `check_item` fetch only public hostnames, re-checking each redirect.

## Deploying

On Vercel, with Neon:

1. Create a Neon project and apply `db/migrations/0001_init.sql`.
2. Enable Neon Auth on the branch, with the GitHub and Google providers and email codes as you like. For agents, enable the OAuth provider plugin (private preview), add `https://<your-host>/api/mcp` as a resource, and point its login and consent pages at `https://<your-host>/login` and `https://<your-host>/oauth/consent`.
3. Set the variables above in Vercel (mark `DATABASE_URL` and `NEON_AUTH_COOKIE_SECRET` sensitive) and deploy.
4. Keep production reachable without Vercel's login wall: agents can't get through it. The app's own sign-in and the allowlist are the gate.

Each account holds up to 100 dossiers of 250 items, and tool calls are rate-limited per person.

## Scripts

`npm run dev`, `npm run build`, `npm run lint`, `npm test` (unit and storage tests on PGlite), `npm run relay` (the MCP relay above), `npm run spec:schema` (regenerates the JSON Schema from the format).
