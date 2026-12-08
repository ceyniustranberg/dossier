import { FLAG_KINDS, type ActName } from "./language.ts";
import { inScope, type Viewer } from "./grants.ts";
import type { DossierState } from "./state.ts";
import type { Holder, Item } from "./types.ts";

/**
 * The rules of the language: who may perform which act on what. Checked by the server inside the
 * transaction that writes the act, so the answer is final. A refusal names its rule, so an agent can
 * read what to fix, the same way a schema error names the field.
 */

export interface ActRequest {
  act: ActName;
  target?: string;
  reason?: string;
  evidence?: unknown[];
  payload?: Record<string, unknown>;
}

export type RuleResult = { ok: true } | { ok: false; rule: string; message: string };

const no = (rule: string, message: string): RuleResult => ({ ok: false, rule, message });
const yes: RuleResult = { ok: true };

/** Two holders are the same writer if they share a key. A person and their own agent are different writers. */
export const sameHolder = (a?: Holder, b?: Holder) => !!a && !!b && a.key === b.key;

const NEEDS_TARGET: ActName[] = ["confirm", "challenge", "supersede", "answer", "claim", "release", "complete", "block", "flag", "pin", "unpin"];
const STEP_ACTS: ActName[] = ["claim", "release", "complete", "block"];

export function checkAct(st: DossierState, req: ActRequest, v: Viewer): RuleResult {
  const { act } = req;
  if (st.closed) return no("closed", `This dossier is closed (${st.closed.outcome})${st.closed.successor ? `; it continues in ${st.closed.successor}` : ""}. It takes no more acts.`);
  if (!v.owner && !v.rights.acts.includes(act))
    return no("not_granted", `Your grant doesn't include "${act}". It allows: ${v.rights.acts.join(", ") || "reading only"}.`);

  let item: Item | undefined;
  if (NEEDS_TARGET.includes(act)) {
    if (!req.target) return no("target_required", `"${act}" needs a target: the id of an item.`);
    item = st.items.get(req.target);
    if (!item || item.t === "summary") return no("no_such_item", `No item "${req.target}" on this dossier.`);
    if (!v.owner && !inScope(item, v.rights, st.items)) return no("out_of_scope", `Item "${req.target}" is outside your grant.`);
  }
  const s = item ? st.state.get(item.id) : undefined;

  switch (act) {
    case "confirm":
      if (s?.status === "superseded") return no("superseded", "That item was superseded; confirm its replacement instead.");
      if (sameHolder(item!.author, v.holder)) return no("own_item", "You wrote this item, so you can't confirm it. Someone else, a person or the server's check, has to.");
      if (!req.reason && !req.evidence?.length) return no("evidence_required", "Say how you checked: give a reason or evidence.");
      return yes;
    case "challenge":
      if (s?.status === "superseded") return no("superseded", "That item was already superseded.");
      if (!req.reason) return no("reason_required", "Say why you think it's wrong.");
      return yes;
    case "supersede":
      if (s?.status === "superseded") return no("superseded", `That item was already superseded by ${s.supersededBy ?? "another item"}.`);
      if (!v.owner && !v.rights.acts.includes("add")) return no("not_granted", 'Superseding adds an item, so it needs "add" as well.');
      return yes;
    case "answer":
      if (item!.t !== "question") return no("not_a_question", `Item "${item!.id}" is a ${item!.t}, not a question.`);
      if (s?.answeredBy) return no("already_answered", `That question was already answered by ${s.answeredBy}.`);
      return yes;
    case "flag": {
      const kind = req.payload?.kind;
      if (typeof kind !== "string" || !(FLAG_KINDS as readonly string[]).includes(kind) || kind === "check_failed")
        return no("flag_kind", `A flag needs a kind: ${FLAG_KINDS.filter((k) => k !== "check_failed").join(", ")}.`);
      return yes;
    }
    case "ask":
      if (typeof req.payload?.question !== "string" || !req.payload.question.trim()) return no("question_required", "Write the question.");
      if (req.target && !st.items.get(req.target)) return no("no_such_item", `No item "${req.target}" on this dossier.`);
      return yes;
    case "close":
      if (!v.owner) return no("owner_only", "Only the owner or the owner's agents can close a dossier.");
      return yes;
  }

  if (STEP_ACTS.includes(act)) {
    if (item!.t !== "next_step") return no("not_a_step", `Item "${item!.id}" is a ${item!.t}; only next steps can be ${act}ed.`);
    const step = s!.step!;
    const mine = sameHolder(step.claimant, v.holder);
    switch (act) {
      case "claim":
        if (step.state === "done") return no("step_done", "That step is already done.");
        if (step.state !== "open") return no("step_taken", `That step is ${step.state} by ${step.claimant?.label ?? "someone else"}.`);
        return yes;
      case "release":
        if (step.state !== "claimed" && step.state !== "blocked") return no("step_not_claimed", "That step isn't claimed.");
        if (!mine && !v.owner) return no("not_claimant", "Only whoever claimed the step, or the owner, can release it.");
        return yes;
      case "complete":
        if (step.state === "done") return no("step_done", "That step is already done.");
        if (step.state === "open") return no("claim_first", "Claim the step before completing it.");
        if (!mine && !v.owner) return no("not_claimant", "Only whoever claimed the step, or the owner, can complete it.");
        return yes;
      case "block":
        if (step.state !== "claimed") return no("step_not_claimed", "Only a claimed step can be blocked.");
        if (!mine) return no("not_claimant", "Only whoever claimed the step can say it's blocked.");
        if (!req.reason) return no("reason_required", "Say what it's stuck on.");
        return yes;
    }
  }
  return yes;
}
