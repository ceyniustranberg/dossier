# Dossier

A local board your agent fills in.

Dossier is an MCP server with a board attached, and it runs on your own machine. You connect it to Claude Code, Cursor or any agent that speaks MCP, then ask for research the way you normally would ("make me a dossier on deep-sea mining"). The agent files what it finds as cards on a board you open in your browser: findings, figures, timelines, players, articles, debates and open questions.

There is no account, no sign-in, no database and no hosting. Each dossier is one JSON file in a folder on your disk. The server never calls a model; your agent does the research.

## Run it

Requires Node 20.9 or newer.

```bash
npm install
npm run build
npm start        # http://localhost:4747
```

`npm run dev` runs the same thing with live reload, for working on Dossier itself.

The server has to be running for your agent to reach it and for boards to open.

## Connect an agent

```bash
claude mcp add --transport http dossier http://localhost:4747/api/mcp
```

Other agents take the same URL as JSON; the home page at `http://localhost:4747` shows it.

### Tools

| Tool | What it does |
| --- | --- |
| `start_dossier` | Creates an empty board with a title, brief, angle and 5–6 clusters; returns its link |
| `add_cards` | Files up to 25 cards. The agent's own ids (`c1`…) map to stored ids for `rel` / `parent` links |
| `update_dossier` | Writes the summary card and takeaways, or changes the title or angle |
| `get_dossier` | Lists a dossier's cards, to avoid repeats or pick one to dig into |
| `dig_deeper` | Returns one card in full plus what's already on the board; the agent researches and files branches with `add_cards` |
| `list_dossiers` | The dossiers on this machine, with links |
| `delete_dossier` | Deletes a dossier and its file; the agent confirms with you first |
| `add_images` | The agent passes up to 10 page URLs it found; the server takes each page's preview image and places them next to a card |

The server's MCP `instructions` give the agent the workflow and the card shapes.

## Where your dossiers are

In `~/.dossier`, one file per dossier, named `<id>.json`. The files are plain, indented JSON: you can read them, back them up, or delete them by hand. Set `DOSSIER_DIR` to keep them somewhere else:

```bash
DOSSIER_DIR=~/Documents/dossiers npm start
```

## How it works

```
your agent ──MCP──▶ /api/mcp ──────────────────────┐
                                                   ▼
browser /d/<id> ──poll ?rev=──▶ /api/dossiers/<id> ◀── ~/.dossier/<id>.json
```

- **Storage** (`src/lib/store.ts`). A write reads the file, changes it, raises its `rev` by one and writes it back by renaming a temporary file over it, so a reader never sees half a file. Writes to the same dossier wait for each other.
- **Live boards.** A board polls `GET /api/dossiers/<id>?rev=N` every 2 seconds while the dossier changed in the last 10 minutes, then every 15. It gets a bodiless 304 until something changes.
- **Only this machine** (`src/lib/local.ts`, `src/proxy.ts`). The server listens on `127.0.0.1`, so other devices on your network can't reach it. It also refuses any request whose `Host` or `Origin` header names something other than this machine, which is what stops a web page open in your browser from quietly calling it.
- **What goes over the network.** Nothing about your dossiers. The two exceptions are web content: `add_images` fetches the pages the agent names to find their preview images, and your browser then loads those images from the sites they are on.
- **Links.** Cards from the agent keep a URL only if it's an ordinary public http(s) address (`sanitizeAgentCard` in `src/lib/cards.ts`). The server never saw the agent's searches, so those links are labelled "agent-cited". An article card without a usable URL becomes a coverage lead.
- **Images.** `add_images` fetches the start of each page and takes its Open Graph or Twitter preview image (`src/lib/og.ts`), skipping logos and placeholders. Page fetches go only to public hostnames, and every redirect is checked again.
- **Views.** A board opens as a reading page (`src/components/ReadingView.tsx`): the summary, then one section per cluster, with "dig deeper" branches folded under their parent card. **Map** (`?view=map`) shows the same cards on a pan-and-zoom canvas (`src/components/Board.tsx`). The board is read-only; every change goes through your agent.
- **Layout.** `src/lib/layout.ts` is a pure function: measured card sizes in, positions out.
- **Prompts.** The agent's playbook is `INSTRUCTIONS` in `src/lib/mcp.ts`, plus each tool's description.

## Scripts

`npm run dev`, `npm run build`, `npm start`, `npm run lint`, `npm test`

`npm test` runs the unit tests on Node's built-in runner, which executes the TypeScript directly, so it needs Node 22.18 or newer. They cover the file store, the this-machine-only check, card sanitizing and agent links, ids, preview-image extraction and the private-address filter, and the layout.
