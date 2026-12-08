import type { ItemType, Kind, Status, StepState } from "@/core/language";
import type { ArtifactRef, Evidence } from "@/core/types";
export { TYPE_LABELS as CARD_LABELS } from "@/core/language";

/** An item on the board. The board was built for research cards; handover items use the same frame. */
export type CardType = ItemType;

export interface Source { title: string; url: string }

/** An image found on a real web page: `src` is the page's own preview image, `page` is where it came from. */
export interface FoundImage { src: string; page: string; title: string; alt?: string }

export interface Card {
  id: string;
  t: CardType;
  /** zero-based cluster index */
  c: number;
  x: number;
  y: number;
  /** true once the user has dragged the card; auto-layout then leaves it alone */
  moved?: boolean;
  /** set on "dig deeper" cards: the card they branch from, and (if one was saved) where the branch column starts */
  parent?: string;
  ax?: number;
  ay?: number;
  /** id of a related card in another cluster */
  rel?: string;
  title?: string;
  body?: string;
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
  /** search query for lead / picture cards */
  q?: string;
  /** article cards: the URL of the page the agent read */
  url?: string;
  outlet?: string;
  date?: string;
  sources?: Source[];
  /** gallery cards: images found for the parent card */
  images?: FoundImage[];
  /** "agent" when the user's own agent wrote the card over MCP, so its links are the agent's citations */
  via?: "agent";
  /** summary only: no summary is coming (handovers need none), so don't say one is being written */
  quiet?: boolean;

  // ---- what the act log says about it (worked out on the server) ----
  status?: Status;
  author?: string;
  flags?: { kind: string; by: string; reason?: string }[];
  pinned?: boolean;
  confirmations?: number;
  challenges?: number;
  /** `mine`: the person looking at the board holds the claim. */
  step?: { state: StepState; claimant?: string; reason?: string; mine?: boolean };
  supersededBy?: string;
  answeredBy?: string;
  priority?: number;
  evidence?: Evidence[];
  valid_until?: string;

  // ---- handover fields ----
  criteria?: string[];
  alternatives?: string[];
  decided_by?: string;
  outcome?: "worked" | "failed" | "partial";
  source?: string;
  avoid?: string;
  ref?: ArtifactRef;
  aliases?: string[];
  to?: string;
}

/** One line of the act log, as the board shows it. */
export interface LogLine { rev: number; act: string; target?: string; actor: string; reason?: string; at: number; kind?: string }

/** A grant, as the owner's side sees it on the board. */
export interface GrantView { id: string; holder: string; kind: string; state: "active" | "pending" | "revoked" | "expired"; rights: string; parent?: string }

/** What the person looking at the board may do. */
export interface Me {
  signedIn: boolean;
  owner: boolean;
  /** Acts this viewer may perform from the board. */
  acts: string[];
  /** How the viewer got in: owner, a grant, or the view link. */
  via: "owner" | "grant" | "link" | "example";
}

export interface Tab { x: number; y: number; top: boolean }

export interface Dossier {
  id: string;
  query: string;
  brief: string;
  title: string;
  createdAt: number;
  clusters: string[];
  tabs: Tab[];
  cards: Card[];
  example?: boolean;
  kind?: Kind;
  rev?: number;
  closed?: { outcome: string; successor?: string };
  log?: LogLine[];
  me?: Me;
  /** Owner's side only. */
  grants?: GrantView[];
  hasLink?: boolean;
}

export type Size = { w: number; h: number };
export type Sizes = Record<string, Size>;

export const fileNo = (d: Pick<Dossier, "example" | "createdAt">) =>
  d.example ? "DOS-0000" : "DOS-" + String(d.createdAt % 10000).padStart(4, "0");

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const fmtDate = (ms: number) => {
  const d = new Date(ms);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
