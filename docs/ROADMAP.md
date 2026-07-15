# Doc Suite — Product Roadmap & Build Log

> **What this file is.** The living plan for Doc Suite: where we are, where we're
> going, the agent architecture, the roles model, a typical usage flow, and a
> dated checklist of what's been done. This is the app's *own* roadmap —
> distinct from [`documentation.md`](documentation.md), which is the **baseline
> product-documentation seed** that Doc Suite checks pull requests against. Don't
> conflate the two; edits here don't affect analysis behaviour.
>
> **Convention.** Every time we ship something, tick the box, add the date, and
> (if the plan changed) note why. Keep entries terse. Dates are `YYYY-MM-DD`.
>
> Last updated: **2026-07-15**

---

## 1. The aim

Keep documentation **clear, relevant, and up to date** through a **streamlined,
automated-where-possible** process. When code changes, the docs should follow —
with as little manual chasing as possible.

Concretely, Doc Suite should:

1. **Notify** the right people when a PR is **merged** (the trigger — merged
   code is what makes docs stale).
2. **Make sense of the PR** for a human: its relevance, scope, and relation to
   the actual application.
3. **Connect it to context** — related PRs and a knowledge graph for a
   birds-eye view — so no PR is read in isolation.
4. **Locate it in the docs** and propose the specific edit needed, in the right
   place.
5. **Route the work to the right person** under a **roles/permissions** model,
   across **multiple, unrelated repos**.
6. **Let people talk to PR authors** when context is missing — and let authors
   help steer the AI to a more accurate documentation change.
7. **Get the change published** — reviewed and pushed to Confluence — with
   outward actions always explicit.

**North star:** a PR merges → the right admin is notified → they (or the author)
see what it means, where it lands in the docs, and a ready-to-refine edit → it's
approved and pushed to Confluence, with a clear audit trail.

---

## 2. Personas & roles

The app is **multi-tenant across repos**: one person may administer several
**unrelated** repositories/PRs, and a repo may have several people with
different responsibilities. Roles are **per-repo** (a user can hold different
roles in different repos).

### Personas

- **Documentation Admin** — owns doc quality across one or more projects. Needs
  to understand the context of every project they can read; can **read, update,
  and approve** changes to the original documentation. Can **communicate with PR
  authors** to get full understanding. The default "power" role.
- **PR Author** — wrote the code. Knows *why* and *what*. Can be **delegated**
  specific actions (review a suggestion, refine it, choose the nature of the
  edit, push to Confluence) because they can guide the AI to a more
  comprehensive, contextually appropriate change.
- **Reviewer / Approver** — can approve or reject a proposed doc change without
  necessarily authoring it.
- **Viewer** — read-only visibility into PRs, context, and proposed changes.

### Delegatable actions

Actions are **assignable per PR/change**, not hard-wired to a role:

- **Review** the AI's suggestion.
- **Refine** — provide context / edit the suggestion (author-led improvement).
- **Approve / reject** the change.
- **Choose the nature of the edit** (add / rewrite / correct / deprecate).
- **Push to Confluence** (publish).
- **Message the PR author** (request context).

> Example: a Documentation Admin with read/approve rights on five unrelated
> repos gets notified of a merge in repo C, doesn't have full context, so
> **delegates the refine step to the PR author**, reviews the author-guided
> suggestion, then approves and pushes to Confluence.

### Permissions model (to design)

- Per-repo role assignment; a user ↔ repo ↔ role(s) mapping.
- Action-level delegation (assign a specific action on a specific change to a
  specific user).
- Least privilege; every outward action gated by an explicit permission.
- Full **audit trail** — who was notified, who refined, who approved, who
  published, when.

---

## 3. Agent architecture

The reasoning runs on **Bedrock AgentCore**. We use a **multi-agent** design: a
small set of specialized agents behind an orchestrator, each with a narrow role
and a scoped toolset. All of it sits behind the existing `analyzeDocGaps` seam
in [`lib/analyzer.ts`](../lib/analyzer.ts) so the UI doesn't change when we swap
the heuristic for agents.

**Count: 1 orchestrator + 5 specialist agents (6 total).** Start by implementing
the specialists behind the seam; add the orchestrator once ≥2 run together.

### 3.1 Orchestrator agent
- **Role:** sequence the specialists for a merged PR, pass state between them,
  decide when human input (author context / approval) is required, and assemble
  the final proposed change + routing decision.
- **Tools:** invoke sub-agents; read/write the run state; read the
  roles/permissions map; emit notifications.
- **Guardrails:** never publish; never message externally without an explicit
  human-triggered action.

### 3.2 Intel agent
- **Role:** turn a merged PR into a structured **intel record** — what it does,
  scope, files/subsystems touched, size, linked issues, in plain language.
- **Tools:** GitHub read (PR, diff, commits, comments).
- **Output:** intel record (persisted; S3-shaped).

### 3.3 Context / graph agent
- **Role:** find **related PRs** and position this PR in the **knowledge graph**
  for the birds-eye view (predecessors, follow-ups, same-subsystem work).
- **Tools:** graph query (Neptune-shaped), GitHub search (file overlap / refs),
  intel-record store.
- **Output:** related-PR set + graph position.

### 3.4 Doc-positioning agent
- **Role:** answer *where in the docs does this land?* — map the PR to the
  relevant doc sections / Confluence pages and flag likely **staleness**.
- **Tools:** docs store (local), Confluence read, graph query.
- **Output:** target locations + staleness signals.

### 3.5 Doc-gap / drafting agent
- **Role:** decide **what** to change and **where**, and draft the concrete
  documentation edit (the suggestion the human reviews/refines).
- **Tools:** docs store, Confluence read, intel + context + positioning outputs.
- **Output:** a proposed edit (nature: add / rewrite / correct / deprecate) with
  target location.

### 3.6 Communication agent
- **Role:** draft messages to PR authors when context is missing, and fold the
  author's reply back into the suggestion. **Drafts only** — a human sends.
- **Tools:** GitHub comment (draft), notification emitter, run state.
- **Guardrails:** outward messages require an explicit human action + preview.

### Agent-to-tool matrix (summary)

| Agent | GitHub read | GitHub write (draft) | Docs store | Confluence read | Graph query | Notify | Sub-agents |
|---|---|---|---|---|---|---|---|
| Orchestrator | – | – | – | – | r | ✓ | ✓ |
| Intel | ✓ | – | – | – | – | – | – |
| Context/graph | ✓ | – | r | – | ✓ | – | – |
| Doc-positioning | – | – | r | ✓ | r | – | – |
| Doc-gap/drafting | – | – | r | ✓ | r | – | – |
| Communication | ✓ | draft | – | – | – | ✓ | – |

> **Publishing to Confluence is not an agent action.** It's a human-triggered,
> permissioned, preview-first step (Phase 4/5), consistent with the existing
> "posting a comment is never automatic" rule.

### Design constraints
- Every agent hides behind a `lib/*` seam; no AgentCore/Neptune specifics leak
  into the UI.
- Deterministic **evaluation harness** for agent outputs (borrow the
  `eval_queries.json` pattern from `~/house-of-ai-knowledge-graph`).
- Region `eu-west-2` (matches the existing KG/GraphRAG work), pending review.

---

## 4. Typical usage flow

The end-to-end path once the platform is built:

1. **Merge → notify.** A PR is merged in one of the connected repos. Doc Suite
   detects the merge and **notifies** the responsible Documentation Admin(s) for
   that repo.
2. **Make sense of it.** The admin opens the PR in Doc Suite. The **Intel agent**
   has already summarized what it does, its scope, and the files/subsystems it
   touches; the **Context agent** shows **related PRs** and the PR's place in the
   knowledge graph (birds-eye view).
3. **Locate in docs.** The **Doc-positioning agent** shows where the PR lands in
   the documentation and flags sections likely made stale. A **Confluence
   browser** deep-links straight to the relevant page.
4. **Draft the change.** The **Doc-gap agent** presents a proposed edit — nature
   (add/rewrite/correct/deprecate), target location, and text.
5. **Get context if needed.** Missing the "why"? The admin **delegates the
   refine step to the PR author** (or messages them via a human-sent, preview-
   first message). The author guides the AI to a more accurate change.
6. **Review & approve.** The assigned Reviewer/Approver (could be the admin)
   reviews the refined suggestion and approves or rejects.
7. **Publish.** On explicit click, the change is **pushed to Confluence** by
   whoever holds that action, with a full preview first.
8. **Audit.** The run is logged end-to-end: notified → refined → approved →
   published, with who and when.

> Delegation makes the flow flexible: an admin managing many unrelated repos can
> hand the context-heavy steps (refine, choose edit nature, publish) to the PR
> author, and keep only approval — or run the whole flow themselves for repos
> they know well.

---

## 5. Where we are today (2026-07-15)

**Phase 1 — the tool — is working end-to-end.** (Details in
[`README.md`](../README.md).)

- Next.js app (Next 16, React 19, Tailwind 4).
- GitHub integration: read a PR + diff + comments, post a comment.
- In-app configuration (no `.env` secrets; token stored under `.doc-suite/`).
- Baseline documentation store: local **or** Confluence Cloud page.
- Analyze → suggest → comment flow, with preview before posting.
- Activity logging.
- Doc-gap analysis is a **deterministic heuristic** behind the `analyzeDocGaps`
  seam in [`lib/analyzer.ts`](../lib/analyzer.ts).

Backends are isolated behind `lib/store`, `lib/docs`, and `lib/logger` so cloud
swaps stay localized.

**Not built yet:** merge notifications, the roles/permissions & delegation
model, related-PR discovery, the knowledge graph, the doc-positioning locator,
the in-app Confluence browser, author-communication, and the AgentCore agents.
Those are what this roadmap plans.

---

## 6. The plan (phased)

Each phase is a shippable increment. Ordering de-risks the unknowns early: the
**graph model**, the **AgentCore runtime**, and the **multi-repo roles model**.

### Phase 2 — PR intel, merge notifications & related-PR discovery
- PR intel extraction (files, subsystems, links, size, plain-language summary).
- **Merge detection + notifications** to responsible users.
- Related-PR discovery v1 (file overlap + references).
- Persist intel records (local, S3-shaped).
- "Related PRs" in the Analyze screen.

### Phase 3 — The knowledge graph
- Graph schema: nodes = `PR`, `File`, `Subsystem`, `DocSection`,
  `ConfluencePage`, `Author`, `Repo`; edges = `touches`, `relates-to`,
  `documents`, `authored-by`, `supersedes`.
- Ingestion from intel + docs.
- Local storage, **Neptune Analytics**-shaped (mirrors the
  `house-of-ai-knowledge-graph` GraphRAG path).
- Birds-eye / overview view in the app.

### Phase 4 — Documentation positioning & Confluence browser
- Doc locator: PR → doc sections / Confluence pages.
- Staleness signal.
- **In-app Confluence browser** (deep-link/embed, read-only).
- "Where & what to change" panel.

### Phase 5 — Roles, permissions & delegation
- Per-repo role assignment (Admin / Author / Reviewer / Viewer).
- Action-level delegation (assign review/refine/approve/publish/message per
  change).
- Author-communication flow (human-sent, preview-first messages).
- Full audit trail.

### Phase 6 — AgentCore agents (replace the heuristic)
- Implement the 5 specialists + orchestrator from §3, behind `analyzeDocGaps`.
- Runtime, per-agent scoped tools, guardrails.
- Evaluation harness.

### Phase 7 — AWS hardening
- SSM / Secrets Manager for config & tokens.
- S3 for docs & intel records.
- CloudWatch for logs.
- Neptune Analytics for the graph.
- IAM least-privilege, region `eu-west-2`.

---

## 7. Cross-cutting principles

- **Streamline, but keep humans in control.** Automate detection, sense-making,
  and drafting; keep approval and publishing explicit and permissioned.
- **No secrets in `.env`.** Config in-app now; SSM/Secrets Manager later.
- **Outward actions stay explicit.** Posting to a PR, messaging an author, and
  publishing to Confluence are never automatic — always preview + explicit
  click, gated by permission.
- **Keep the seams.** New backends and agents hide behind `lib/*` interfaces.
- **Everything auditable.** Notifications, delegations, approvals, and
  publishes are logged with who + when.
- **Read the bundled Next.js docs first** (`node_modules/next/dist/docs/`, per
  `AGENTS.md`) — this Next.js has breaking changes.

---

## 8. Open questions / decisions to make

- **Notification channel** — in-app only, email, Slack, or webhook? (Start
  in-app; design pluggable.)
- **Multi-repo identity** — how are users & roles stored across unrelated repos?
  App-managed accounts vs. GitHub identity vs. SSO?
- **Graph store for local dev** — embedded JSON vs. local graph DB before
  Neptune? (Leaning JSON, Neptune-shaped.)
- **Confluence browser** — embedded iframe vs. deep-link + server-rendered read
  view? (CSP / Atlassian embedding constraints to check.)
- **AgentCore topology** — orchestrated multi-agent (chosen: §3) vs. single
  agent with tools; confirm during the Phase 6 spike.
- **Related-PR signal quality** — file overlap is noisy; do we need embeddings /
  commit-message linking in v1?
- **Write-back to Confluence** — publishing is in scope (Phase 4/5) but must stay
  human-triggered and permissioned.

---

## 9. Build log / checklist

> Tick when shipped; add the date and a one-line note.

### Phase 1 — the tool
- [x] Next.js app scaffold — 2026-07-15
- [x] GitHub read (PR, diff, comments) — 2026-07-15
- [x] Post-comment flow with preview — 2026-07-15
- [x] In-app config + token storage (`.doc-suite/`, 0600) — 2026-07-15
- [x] Baseline docs store: local + Confluence Cloud read — 2026-07-15
- [x] Deterministic doc-gap heuristic behind `analyzeDocGaps` — 2026-07-15
- [x] Activity logging — 2026-07-15

### Phase 2 — PR intel, notifications & related PRs
- [ ] PR intel extraction (files, subsystems, links, size, summary)
- [ ] Merge detection + notifications
- [ ] Related-PR discovery v1 (file overlap + references)
- [ ] Persist intel records (local, S3-shaped)
- [ ] "Related PRs" in Analyze screen

### Phase 3 — knowledge graph
- [ ] Graph schema defined
- [ ] Graph ingestion from intel + docs
- [ ] Local graph storage (Neptune-shaped)
- [ ] Birds-eye / overview view

### Phase 4 — documentation positioning & Confluence browser
- [ ] Doc locator (PR → sections/pages)
- [ ] Staleness signal
- [ ] In-app Confluence browser (deep-link/embed, read-only)
- [ ] "Where & what to change" panel

### Phase 5 — roles, permissions & delegation
- [ ] Per-repo role assignment (Admin/Author/Reviewer/Viewer)
- [ ] Action-level delegation (review/refine/approve/publish/message)
- [ ] Author-communication flow (human-sent, preview-first)
- [ ] Audit trail

### Phase 6 — AgentCore agents
- [ ] Orchestrator agent
- [ ] Intel agent
- [ ] Context / graph agent
- [ ] Doc-positioning agent
- [ ] Doc-gap / drafting agent
- [ ] Communication agent
- [ ] Wired behind `analyzeDocGaps` seam
- [ ] Runtime, scoped tools & guardrails
- [ ] Evaluation harness

### Phase 7 — AWS hardening
- [ ] SSM / Secrets Manager for config & tokens
- [ ] S3 for docs & intel
- [ ] CloudWatch logs
- [ ] Neptune Analytics graph
- [ ] IAM least-privilege, `eu-west-2`

---

## 10. Changelog of this plan

- **2026-07-15 (rev 2)** — Reframed around the aim: streamlined, automated doc
  upkeep. Added **merge notifications**, a **personas/roles model** (Documentation
  Admin, PR Author, Reviewer, Viewer) with **action-level delegation** across
  multiple unrelated repos, a detailed **agent architecture** (1 orchestrator +
  5 specialists, with roles + a tool matrix), and a **typical usage flow**.
  Re-phased into Phases 2–7 (added Roles/permissions as Phase 5). Planning only.
- **2026-07-15 (rev 1)** — Initial roadmap: full vision, Phases 2–6, Phase 1
  logged complete.
