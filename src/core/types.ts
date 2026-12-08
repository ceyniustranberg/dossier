import type { ActName, AnyAct, Audience, FlagKind, ItemType, Kind, Status, StepState, WriterStatus } from "./language.ts";

/**
 * Who did something. `key` is unique and stable: `person:<user>`, `agent:<connection>`, `link:<grant>`,
 * `server`, or `imported:<label>`. `label` is for display only and is never trusted for a decision.
 */
export interface Holder {
  kind: "person" | "agent" | "link" | "server" | "imported";
  key: string;
  /** The person behind it: the signed-in user, or the user who vouches for an agent connection. */
  user?: string;
  /** e.g. "Claude Code (for ana@example.com)". */
  label?: string;
}

export interface Source { title: string; url: string }

/** An image found on a real web page: `src` is the page's own preview image, `page` is where it came from. */
export interface FoundImage { src: string; page: string; title: string; alt?: string }

/** What backs a claim. `check` is the server's own record of having looked. */
export interface Evidence {
  kind: "url" | "quote" | "artifact" | "note";
  value: string;
  title?: string;
  /** For a url: a sentence that should appear on the page. */
  quote?: string;
  check?: { at: number; ok: boolean; detail: string };
}

export interface ArtifactRef { kind: "file" | "commit" | "pr" | "url" | "dossier" | "other"; value: string }

/**
 * One item of a dossier. Research fields are as they were on cards; handover fields and the common
 * envelope are new. Everything optional except id, type and cluster.
 */
export interface Item {
  id: string;
  t: ItemType;
  /** zero-based cluster (section) index */
  c: number;
  title?: string;
  body?: string;

  // ---- envelope ----
  /** What the writer says about its own claim; acts by others move the derived status. */
  status?: WriterStatus;
  evidence?: Evidence[];
  author?: Holder;
  /** Revision and time the item was added. */
  rev?: number;
  at?: number;
  /** ISO date after which the item is stale. */
  valid_until?: string;
  /** 0 (default) to 3 (the next reader must see it). */
  priority?: number;
  audience?: Audience;
  parent?: string;
  rel?: string;
  supersedes?: string;
  answers?: string;
  depends_on?: string[];
  /** "<dossier id>#<item id>": an item in another dossier this one relies on. */
  cites?: string;

  // ---- research fields ----
  angle?: string;
  takeaways?: string[];
  num?: string;
  role?: string;
  items?: { when: string; what: string }[];
  pro?: string[];
  con?: string[];
  unit?: string;
  note?: string;
  bars?: { label: string; value: number }[];
  q?: string;
  url?: string;
  outlet?: string;
  date?: string;
  sources?: Source[];
  images?: FoundImage[];
  /** "agent" when an agent wrote it over MCP, so its links are the agent's citations. */
  via?: "agent";

  // ---- handover fields ----
  /** goal: what "done" means */
  criteria?: string[];
  /** decision: what else was considered, and who decided */
  alternatives?: string[];
  decided_by?: string;
  /** attempt: how it went */
  outcome?: "worked" | "failed" | "partial";
  /** constraint: where it comes from (the user, the system, the environment) */
  source?: string;
  /** pitfall: how to avoid it */
  avoid?: string;
  /** artifact: what it points at */
  ref?: ArtifactRef;
  /** entity: other names */
  aliases?: string[];
  /** question: who it is addressed to: "author", "owner", "anyone" or a holder label */
  to?: string;
}

/** One entry of the log. Every change to a dossier is an act. */
export interface Act {
  rev: number;
  act: AnyAct;
  /** Item id, when the act is about one item. */
  target?: string;
  /** A quoted passage inside the target: exact text plus a little context either side. */
  anchor?: { exact: string; prefix?: string; suffix?: string };
  actor: Holder;
  reason?: string;
  evidence?: Evidence[];
  payload?: Record<string, unknown>;
  at: number;
}

/** What a grant allows. Owner rights are every act on every item. */
export interface Rights {
  /** "all": everything the audience rules let a grant holder see. "anyone": only what the view link shows. */
  read: "all" | "anyone";
  acts: ActName[];
  /** Limit to these items (and their branches) ... */
  items?: string[];
  /** ... or to these clusters. */
  clusters?: number[];
  /** How many more times these rights may be passed on. 0: not at all. */
  handOff: number;
}

export interface DossierHead {
  id: string;
  owner: string;
  kind: Kind;
  title: string;
  brief: string;
  angle: string;
  query: string;
  clusters: string[];
  summary: { body?: string; takeaways?: string[] };
  rev: number;
  createdAt: number;
  updatedAt: number;
  closed?: { outcome: string; successor?: string; at: number };
  /** Lineage: the dossier this one was forked or continued from. */
  from?: string;
}

export interface Flag { kind: FlagKind; by: Holder; reason?: string; rev: number }

/** What an item's acts add up to. */
export interface ItemState {
  status: Status;
  /** The status before staleness was applied, for display. */
  base: Status;
  flags: Flag[];
  pinned: boolean;
  confirmations: number;
  challenges: number;
  supersededBy?: string;
  answeredBy?: string;
  step?: { state: StepState; claimant?: Holder; reason?: string };
  lastRev: number;
}
