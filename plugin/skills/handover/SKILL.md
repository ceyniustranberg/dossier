---
name: handover
description: Write a handover dossier of the current task with the Dossier MCP server and hand it off with a one-time pairing code, so another agent or session can pick the work up. Use when the user is stopping, switching tools or machines, passing work to someone else, or asks for a handover.
argument-hint: "[who it is for, or what role: reader, reviewer, worker, successor]"
---

Write down where this task stands so that an agent with none of this conversation can carry on, then hand it off.

If this session picked the task up from a dossier, continue that one instead of starting a new dossier: skip step 1, add only what is new in step 2 (with a `state` item that `supersedes` the old one), then hand it off.

1. Call `start_dossier` with `kind: "handover"`, a short title and a one-sentence brief that say what the task is (not how far it got: that goes in the `state` item), and 2 to 4 clusters for its main areas (for example the parts of the code involved).
2. Call `add_items` once with everything the next agent needs, each as its own typed item:
   - `goal`: what done means, with `criteria`.
   - `state`: where things stand now. Say `status: "reported"` for what you checked and `"inferred"` or `"assumed"` for the rest.
   - `decision`: what was decided and why, with `alternatives` and `decided_by` (the user, or you).
   - `attempt`: what was tried, with `outcome` (worked, failed, partial) and what happened.
   - `next_step`: one item per step, in order, with `depends_on` where it matters.
   - `constraint`: limits from the user, the system or the environment, with `source`.
   - `pitfall`: traps the next agent would fall into, with `avoid`. Give the worst ones `priority: 3`.
   - `artifact`: files, commits, branches, PRs, with `ref`.
   - `question`: anything still open, addressed with `to`.
   Cite evidence (files, commands, URLs with a quote) where you have it. Never include secrets: say where a secret is kept instead. Leave out what only applied to this session, such as your own tool permissions, unless the next agent will run into it too.
3. Call `hand_off` with the role the user wants ($ARGUMENTS), `successor` by default. Add a short `note`.
4. Tell the user the pairing code and the dossier link, and that the code works once, for 15 minutes: they paste it to the next agent, which runs `/dossier:pick-up <code>` or calls `pick_up`. Do not write the code anywhere else.
