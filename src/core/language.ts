/**
 * The vocabulary of the dossier language: kinds of dossier, item types (content codes), statuses,
 * and acts (interaction codes). Pure data, shared by the server, the board, the tests and the spec.
 * See spec/dossier-v0.md.
 */

export const KINDS = ["research", "handover", "brief", "report", "case"] as const;
export type Kind = (typeof KINDS)[number];

/** Item types an author can write. `summary` and `gallery` are made by the server. */
export const RESEARCH_TYPES = ["fact", "stat", "timeline", "player", "article", "lead", "debate", "question", "chart", "picture"] as const;
export const HANDOVER_TYPES = ["goal", "state", "decision", "attempt", "next_step", "constraint", "pitfall", "artifact", "entity"] as const;
export const ITEM_TYPES = [...RESEARCH_TYPES, ...HANDOVER_TYPES] as const;
export type ItemType = (typeof ITEM_TYPES)[number] | "summary" | "gallery";

export const TYPE_LABELS: Record<Exclude<ItemType, "summary">, string> = {
  fact: "Finding", stat: "Figure", timeline: "Timeline", player: "Player", article: "Article", lead: "Coverage lead",
  debate: "Debate", question: "Open question", chart: "Chart", picture: "Picture lead", gallery: "Images",
  goal: "Goal", state: "State", decision: "Decision", attempt: "Attempt", next_step: "Next step", constraint: "Constraint",
  pitfall: "Pitfall", artifact: "Artifact", entity: "Entity",
};

/** What a writer may say about its own claim. */
export const WRITER_STATUSES = ["reported", "inferred", "assumed"] as const;
export type WriterStatus = (typeof WRITER_STATUSES)[number];

/** What an item's acts can add up to. `verified` and `disputed` only come from someone else's act. */
export const STATUSES = ["verified", "reported", "inferred", "assumed", "disputed", "superseded", "stale"] as const;
export type Status = (typeof STATUSES)[number];

/** Who may see an item: anyone with the view link, any grant holder, or only the owner and the owner's own agents. */
export const AUDIENCES = ["anyone", "grantees", "owner"] as const;
export type Audience = (typeof AUDIENCES)[number];

export const OUTCOMES = ["worked", "failed", "partial"] as const;
export const FLAG_KINDS = ["wrong", "outdated", "sensitive", "important", "check_failed"] as const;
export type FlagKind = (typeof FLAG_KINDS)[number];
export const STEP_STATES = ["open", "claimed", "blocked", "done"] as const;
export type StepState = (typeof STEP_STATES)[number];

/**
 * Acts anyone with the right may perform. The first group is the language people and agents use;
 * `hand_off`, `pick_up` and `close` act on the dossier itself.
 */
export const ACTS = [
  "add", "confirm", "challenge", "supersede", "ask", "answer",
  "claim", "release", "complete", "block", "flag", "pin", "unpin",
  "hand_off", "pick_up", "close",
] as const;
export type ActName = (typeof ACTS)[number];

/** Acts the server writes for its own bookkeeping; they appear in the log but cannot be granted. */
export const SYSTEM_ACTS = ["create", "update", "check", "approve", "revoke", "set_link", "import"] as const;
export type SystemActName = (typeof SYSTEM_ACTS)[number];
export type AnyAct = ActName | SystemActName;

export const ACT_HELP: Record<ActName, string> = {
  add: "add a new item",
  confirm: "I checked this item; here is how (status becomes verified)",
  challenge: "I think this item is wrong; here is why (status becomes disputed)",
  supersede: "this new item replaces that one (the old one is kept, marked superseded)",
  ask: "open a question, addressed to an item's author, the owner or anyone",
  answer: "answer an open question with a new item",
  claim: "take an open next step",
  release: "give a claimed step back",
  complete: "mark a claimed step done",
  block: "say a claimed step is stuck, and why",
  flag: "mark an item for the next reader: wrong, outdated, sensitive or important",
  pin: "raise an item into the brief",
  unpin: "take an item back out of the pinned set",
  hand_off: "pass rights on: returns a one-time pairing code",
  pick_up: "redeem a pairing code and take the grant",
  close: "end the dossier: done, abandoned, or continued elsewhere",
};

/** Roles are presets of acts, used by hand_off. */
export const ROLES = {
  reader: [] as ActName[],
  reviewer: ["confirm", "challenge", "ask", "flag"] as ActName[],
  worker: ["add", "claim", "release", "complete", "block", "ask", "answer", "flag"] as ActName[],
  successor: ACTS.filter((a) => a !== "close") as ActName[],
} as const;
export type Role = keyof typeof ROLES;

/** The default audience of a new item: research boards are made to be shared; handovers are not. */
export const defaultAudience = (kind: Kind): Audience => (kind === "research" ? "anyone" : "grantees");
