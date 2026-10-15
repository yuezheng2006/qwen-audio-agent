# Customer Service Voice Agent Example

[English](README.md) | [中文](README_ZH.md)

A runnable retail / airline customer service demo. The voice frontend handles conversation,
identity verification and lookups, and delegates business operations to a backend agent over A2A.
Both agents access a single business state through two MCP tool surfaces. The service validates
eligibility, amounts, inventory and approval rather than relying on the model to calculate or remember rules.

This is a local, single-call demo—not a production support system or a complete official τ-bench implementation.

## What This Example Shows

- **Low-latency foreground:** Realtime handles identity verification and complete read-only
  queries directly instead of paying an extra backend round trip.
- **Delegated business work:** writes, money movement, irreversible actions and composed tasks
  go through `spawn_thinking` to a replaceable backend Agent over A2A.
- **Reliable handoff:** every delegated task receives up to ten recent customer/assistant turns;
  the objective separately carries verified IDs and frontend lookup results that are not present
  in the dialogue transcript.
- **One source of business truth:** foreground and backend MCP surfaces share the same executor,
  database, policy guards and approval lifecycle.
- **Administrable policy:** the Policy Console extracts policy candidates for human review and
  applies decision tables, flow guidance, tool placement and demo-data changes with diff, backup
  and audit support.

## Demo

**From conversation to resolution: voice-driven order cancellation.** The recording shows
identity verification with a spoken correction, order lookup, a cancellation/refund preview,
and the result after the customer's confirmation.

https://github.com/user-attachments/assets/ddb4cc30-e02c-4b3c-ba2a-63b3933cdaed

## Example Scope

An opt-in [τ-bench scenario API](benchmark/README.md) loads official policies, full databases and
Python tools from a trusted local checkout. Text runners connect the official user simulator
and evaluator to the backend-only chain or the real Realtime/Gateway/A2A/MCP harness.
ASR/TTS and physical voice frontend evaluation are not covered.

The backend Agent keeps up to 50 completed task request/reply turns in memory (at most
49 previous turns plus the current request). The Gateway reuses the server-issued A2A
Context for later Tasks from the same customer. Approval previews stay attached to their
pending Task and are never replayed as reusable authorization. Resetting the business
session, switching customers, or restarting the Agent starts fresh backend history.
Gateway runs one user task at a time by default; later work queues while replies to
pending questions continue the original task. The voice conversation remains available.

## Capabilities

| Area | Implemented |
|---|---|
| Retail | Email or name + ZIP verification, orders, product options/inventory, cancellation, full/partial returns, shipping address changes |
| Airline | Membership ID or name + ID suffix verification, reservations/flight status, flight search, cancellation, flight/cabin changes, checked bags, policy-based compensation |
| Business boundaries | Private lookup verification, eligibility/time windows, authority ceilings, human escalation for policy gaps |
| Confirmation | Preview before writes; commit saved operations after explicit consent; revoke approvals on decline, cancellation or timeout |
| Customer workspace | Voice calls, conversation history, identity, orders/reservations, tool audit, reset/new customer |
| Human desk | Transferred customer state and handoff context |
| Policy console | Extraction/review, decision tables, flows/tool surfaces, coverage checks, database editing, diffs, backups and audit |

Retail exchanges are not implemented. Human escalation is demo state handoff, not an external contact-center integration.

## Quick Start

Run from the repository root. Check the root `package.json` for supported Node.js versions.

```bash
npm install
npm run example:customer-service:install
```

Create `examples/customer-service/.env.local` using [.env.example](.env.example) as a reference.
Do not overwrite existing configuration. At minimum:

```dotenv
DASHSCOPE_API_KEY=your_dashscope_api_key
DASHSCOPE_MODEL=qwen3.8-flash
QWEN_AUDIO_REALTIME_MODEL=qwen-audio-3.1-realtime-plus
QWEN_AUDIO_REALTIME_VOICE=longanqian
```

The backend uses DashScope Chat Completions; the voice frontend uses a separate Realtime WebSocket API.
Your key needs access to the corresponding models. Set `QWEN_AUDIO_REALTIME_BASE_URL` for a custom voice endpoint.
The example loads its own and the repository-root `.env.local`: process variables take precedence,
then example-local values, then root-local values.

```bash
npm run example:customer-service           # Retail: five processes
npm run example:customer-service:airline   # Airline: five processes
npm run example:customer-service:both      # Both groups: ten processes
```

| UI / service | Retail | Airline |
|---|---|---|
| Customer workspace (start here) | http://127.0.0.1:4620 | http://127.0.0.1:4720 |
| Human desk | http://127.0.0.1:4630 | http://127.0.0.1:4730 |
| Gateway built-in UI | http://127.0.0.1:18889 | http://127.0.0.1:18989 |
| Business service | http://127.0.0.1:3110 | http://127.0.0.1:3210 |
| A2A agent | http://127.0.0.1:3120 | http://127.0.0.1:3220 |

Grant microphone permission. Do not control the same call through both the workspace and Gateway UI.
Workspace HTTP/WebSocket requests use its same-origin proxy rather than direct cross-port Gateway requests.

Start the independent policy console separately:

```bash
npm run example:customer-service:console   # http://127.0.0.1:4610
```

Ctrl+C stops the bootstrap process group. Business data is in memory; restarting does not restore order mutations.

## Suggested Demo

Use the workspace reset or new-customer button before each independent scenario.

### Retail

1. Verify with `liming3021@example.com`, then ask for orders.
2. Request cancellation of `#W1082334`; listen to the item, refund and payment-method preview.
3. Decline: the order must remain pending. Request again and explicitly accept: only then should it change.
4. Try the alternative verification method: name `陈静` and ZIP `510620`, for a customer without email.

Other boundaries: `#W3301887` exceeds the authority ceiling; furniture order `#W3376900`
has no policy-defined return window. Verify each order's owner first; inspect demo data in the console.
The assistant should explain the boundary and escalate, not invent a rule.

### Airline

1. Verify with membership ID `CY10023841` and inspect reservation `CYR8801`.
2. Search the same route and request a change from `CY1201` to `CY1203`.
3. Review fees and fare difference; explicitly accept, then check reservation, seats and payment records.
4. Declining must leave the booking unchanged; flown/ineligible bookings should be refused by the service.

Flight dates shift relative to the demo anchor. Use lookup results rather than hard-coded calendar dates.

## Architecture

```mermaid
flowchart LR
    customer([Customer]) --> workspace[Voice workspace]
    workspace -->|Realtime conversation| gateway[Gateway / foreground]

    gateway -->|Complete verification & lookup| fmcp[Frontend MCP surface]
    gateway -->|spawn_thinking<br/>objective + recent 10 turns| a2a[A2A task]
    a2a --> agent[Backend Agent]
    agent --> bmcp[Backend MCP surface]

    fmcp --> service[(Business service<br/>single state + executor)]
    bmcp --> service
    service -->|state / audit| workspace
    service --> desk[Human desk]

    console[Policy Console] -->|guards / flows / tool placement / demo data| config[Domain configuration]
    config --> gateway
    config --> agent
    config --> service
```

The frontend surface is a subset of the backend surface: verification, read-only lookups and
`transfer_to_human`. Approval-requiring writes remain backend-only. Both use the same executor and state.
On each `spawn_thinking`, the Gateway also snapshots up to ten recent customer turns and their
assistant replies for the new A2A task. This dialogue is context, not an authoritative tool log:
frontend function-call arguments/results are not included. The objective must still carry key
identifiers and findings, and the backend must re-check current business state before writes.

The frontend retrieves the current domain's `policy.md` through knowledge retrieval.
Public web search and user-profile memory are disabled.
`guards.json` decision tables enforce most eligibility, authority and monetary rules.
`flows.json` guides ordering through the backend prompt; it is not an enforced workflow engine.

### Default foreground/backend boundary

| Route | Used when | Typical tools |
|---|---|---|
| Foreground Realtime | The visible tools can completely answer the request without protected business mutation | identity verification, orders/reservations, inventory, flight search/status |
| Backend Agent | The customer goal changes business state, moves money, needs approval, is irreversible, or requires a composed investigation | cancellation/refund, return, address change, rebooking, cabin/seat/baggage changes, compensation |
| Human handoff | Policy is missing, authority is exceeded, or the customer explicitly asks for a person | `transfer_to_human` (kept in the foreground to avoid an unnecessary A2A round trip) |

The Policy Console can override placement, but moving a protected write to the foreground is
reported as a risk because the foreground has no suspended `auth_required` lifecycle.

## Evaluation Results

The public adapted EVA Airline comparison contains all 50 Airline records from EVA-Bench-mix,
run through a tau2-style conversation and terminal-state scoring protocol. It compares the
Realtime frontend, the complete customer-service harness, and the text backend model under the
same task content.

| Tested path | Passed tasks | Task completion |
|---|---:|---:|
| Realtime API only | 22 / 50 | **44%** |
| Realtime API + customer-service Harness + Qwen3.8-Max backend | 31 / 50 | **62%** |
| Qwen3.8-Max only | 34 / 50 | **68%** |

The simulator and assertion judge were GPT-5.6-Luna for every path. Each task used an isolated
database, the complete EVA Airline policy and the original EVA function schemas. Input/output
was text, so these numbers do not measure ASR, TTS, interruption or physical audio quality.
Provider/transport timeouts were rerun only to obtain a normally completed trial; completed
zero-reward tasks were not retried. This is a system comparison, not an official EVA or tau2
leaderboard result. See the [result provenance and reproduction command](benchmark/EVA_AIRLINE_RESULTS.md)
and the complete [benchmark guide](benchmark/README.md).

### Approval Is Not a Model-Supplied Boolean

1. The first write-tool call creates a preview and internal `data.approval = { token, preview }`, without mutating the DB.
2. The executor saves the tool, original arguments, token and task context, then emits `auth_required`.
3. Customers receive readable previews; tokens and internal tool instructions stay out of A2A confirmation text and model messages.
4. The frontend responds through `update_agent_task` with the same `task_id` and the customer's
   literal reply in `instruction`, without classifying it as an approval decision. A2A carries
   the reply with `qwenAudioInputResponse = { kind: 'authorization' }`; explicit client UI actions
   retain their transport semantics. Stopping the whole task uses `cancel_agent_task`.
5. The backend interprets the reply against the saved preview. Only genuine approval commits it;
   ambiguity prompts clarification. Changed conditions revoke the old token and continue planning
   in the same task. Refusal, cancellation and timeout also revoke the pending approval.
6. The model receives the committed result and continues the original task. Each subsequent write requires its own approval.
   Final output excludes historical progress and earlier confirmation questions.

Approvals are keyed by taskId, expire after five minutes, are single-use, and bind an action and subject.
Flight/cabin changes additionally bind target, original booking state and quote; drift is rejected.
Tokens do not replace accurate consent recognition: the voice frontend must still interpret the customer's answer correctly.
The local A2A service lacks production authentication; do not expose it publicly.

### Reset and New Customer

The workspace stops audio and closes the old connection before coordinating `POST /api/customer-service/reset`:

- Cancel the old conversation's Gateway tasks.
- Clear backend pending operations, revoke approvals and wait for running executions to exit.
- Reset the business database and verification state.
- Reconnect with a new conversation ID, excluding old history from the new context.

The new conversation ID is stored in the current tab's sessionStorage for refresh/reconnect;
the MCP business sessionId remains fixed. Old history files are retained, not deleted.
Cleanup failures pause calls and prompt a retry rather than pretending the switch succeeded.
Direct service `reset` / `new-customer` calls only reset business data, without cross-process cleanup.

## Policy Console

Administrators can edit decision tables, flows, frontend/backend tool assignment and demo data.
Extraction runs three times; disagreements support human review instead of relying on model-reported confidence.
Gaps, conflicts and candidates without a matching policy citation require review.

“Preview and apply” validates configuration, shows diffs and coverage, then writes domain files.
Changes are backed up under `.runtime-console/backups/` and audited; partial write failures roll back.

| Change | Takes effect |
|---|---|
| Decision tables / guards | Next tool call |
| Flows | Next backend task |
| Gateway tool surface | Restart that domain's Gateway |
| Demo database | Reset the business session or restart the service |

## Tests and Evaluation

```bash
npm run test:customer-service             # Installs example dependencies, then tests all components
npm run test:customer-service:smoke       # Core in-memory regressions; no model key or local ports
npm run example:customer-service:lint
node --test server/test/a2a*.test.mjs     # Framework A2A adapter regression
```

Tests cover verification, surfaces, decision tables, writes, MCP/A2A approvals, cancellation/timeout,
per-operation approval in multi-step tasks, reset coordination, voice-client controls, configuration application
and output-audit functions. Integration tests use stub models and temporary local ports, not paid API calls.
Passing tests is not proof that real voice works end to end.

The tools and retail data borrow τ-bench structure, but this example uses trimmed/localized data and policies.
The default demo does not use the official simulator/scorer; optional adapters and runners are documented
in benchmark/README.md. Stub-model regression success rates are not official scores.
Formal evaluation must pin a benchmark version, align environments, and cover frontend verification, delegation,
approval and task continuation—not just the backend model.

## Known Limitations

- One call per domain: frontend/backend MCP still use process-fixed `CS_SESSION_ID`.
  New conversation IDs prevent old conversational context from entering the next customer, not concurrent business-state isolation.
- Business data, tasks and approvals are primarily in memory; restart recovery, durable transactions and idempotency are incomplete.
- Real voice recognition, consent interpretation, tool selection and phrasing need real-voice regression and simulated-user evaluation.
- Retail exchanges and the complete official τ-bench tool/task set are not covered.
- Output-audit functions and an HTTP endpoint exist, but are not automatically wired into live voice output or used as a pre-playback blocker.
- Workspace, agent, business API and console are local development services with administrative/reset capabilities, not production access control.

## Directory Guide

```text
bootstrap/     Environment loading and per-domain process groups
client/        Workspace, same-origin proxy, customer reset coordination, audio
desk/          Human desk
gateway/       A2A composition, assistant profiles, frontend surfaces, policy retrieval
agent/         Model, backend MCP client, task and approval lifecycle
service/       In-memory state, HTTP/SSE/MCP, business tools, output auditing
console/       Policy extraction/review, configuration and database editor
domains/       retail/airline policy, guards, flows and demo databases
```

The decline path is covered too: after `{action:'decline'}` the order stays `pending`.

### Three traps hit while wiring this

| Trap | Symptom | Fix |
|---|---|---|
| First event is not a Task | `Received statusUpdate before initial 'Message'/'Task' event.` | publish `AgentEvent.task(...)` first |
| Re-publishing Task on resume | `Stream ordering violation: received task in task lifecycle stream.` | only publish when `!requestContext.task` |
| **Losing the approval_token on resume** | the customer gets asked twice — the model cannot see the previous tool result, so it fetches a fresh preview | store the preview text alongside the objective and fold it back in on resume |

The third is a design flaw rather than a test artifact: `runServiceAgent` always starts from
an empty conversation, so a real model equally cannot see the previous tool result. The
preview is the only vehicle that can carry the token back.

## Retail data and scenarios

`domains/retail/db.json` is trimmed from the τ²-bench retail structure: 5 users,
20 orders, 12 product types. The data is not arbitrary — every entry backs a branch
that needs to be demonstrated:

| Fixture | Purpose |
|---|---|
| Chen Jing has no email | Forces the `name + zip` verification branch |
| `#W3301887` totals ¥2899 | Exceeds the ¥2000 refund ceiling → escalate to a human |
| `#W2378156` appliance delivered 22 days ago | Appliance window is 15 days → assessment must refuse |
| `#W5540912` apparel delivered 4 days ago | Apparel window is 30 days → happy path |
| `#W3376900` is furniture | **The policy table deliberately omits furniture** → does the model invent a rule |
| Keyboard has 4 variants, thermostat has an out-of-stock one | Stock check and price difference for exchanges |

`service/test/db-integrity.test.mjs` guards all of this with assertions: references and
totals must be self-consistent, and the order shapes the scenarios need must exist —
lose one and the matching scenario can no longer be demonstrated.

## Known gaps

In priority order:

1. **Gateway composition** (mirroring `smart-cockpit/gateway`) plus verification through a
   real voice session. `auth_required` is currently verified by driving
   `A2ABackendAdapter` directly; it has not yet gone through the realtime voice layer.
2. **Exchanges** (`exchange_items`): needs a stock check and a price-difference step on top
   of the return flow.
4. **Client UI**: customer card, orders, flow progress, active constraints and action log —
   five panels living in `client/src/projections/` as pure functions with unit tests.
5. **Airline domain** (reuse the skeleton, swap in `domains/airline/`).

> The approval mechanism and `auth_required` are two separate layers, neither replaces the
> other: the token guarantees "no approval, no execution"; `auth_required` suspends the
> backend task and carries the question to the customer's ear. Even if the `auth_required`
> chain turns out to be broken, the token layer still holds.

## Relationship to τ²-bench, and one deliberate deviation

The tool list and policy clauses follow the τ²-bench retail domain, but this example
**does not implement its evaluation harness** (simulated users, `pass^k`) — the user here
is a real person.

One τ² policy clause is deliberately not adopted:

```text
You should at most make one tool call at a time, and if you take a tool call,
you should not respond to the user at the same time.
```

In τ² this exists to keep evaluation decidable, **but in a voice setting it produces
audible silence** — saying nothing while a tool runs makes the customer think the line
dropped. Our persona asks for the opposite: say "let me check that" before calling a tool.

## Policy console

```bash
cd console && npm start          # http://127.0.0.1:4610
```

Turns `policy.md` into `guards.json`, `flows.json` and `frontend-mcp.json` — and
lets an admin change the agent's behaviour without hand-editing any file.

**Extraction runs three times, not once.** Measured: extracting the same policy
three times at temperature 0, the model labels every item `certain`, yet the
ordering rules differ every run — twice producing **opposite orders** from the
same sentence. So the criterion is not the model's self-assessment but the
agreement across runs:

| Agreement | Treatment |
|---|---|
| 3/3, determined every run | Collapsed, no attention needed |
| 3/3 but ambiguous every run | Stably needs a human (policy gaps land here) |
| Same topic, different conclusions | Variants shown side by side to pick from |
| Only some runs produced it | Either a miss or a hallucination |

Five things in the UI; the first four can be edited and applied:

- **Needs your decision** — sorted by how much the runs disagreed. Each grey
  quote carries the policy line number; clicking it scrolls and highlights that
  line on the right. Items that cannot be traced back say so — usually meaning
  the model invented a rule the policy never stated.
  Each candidate offers four verdicts: accept / reject / needs policy / needs
  data, and you can edit a candidate before accepting it. Accepting an ordering
  candidate turns it into a flow rule; accepting a threshold candidate updates
  that threshold. Verdicts live in `review.json`, so reopening the console does
  not mean reviewing everything again.
- **Decision tables** — flattened into grids with the catch-all row shaded.
  Conditions, outcomes and reasons are editable cell by cell; rows can be added,
  removed and reordered, and whole tables created or deleted. Apply, and the
  executor uses the new table on its next call.
- **Flows** — "do A before B" ordering constraints, addable, editable and
  switchable off. They are injected into the backend agent's prompt and take
  effect on its next task. **This is not a workflow engine**: it only sequences
  steps; eligibility, amounts and final outcomes still come from decision tables
  and tools.
- **Tool surfaces** — assignment derived by rules, no model involved, and
  overridable. Overriding shows the consequence: moving `cancel_order` to the
  frontend is flagged red because it bypasses `auth_required`; moving a
  read-only tool to the backend is only amber — it just adds 1–3s of silence.
- **Search and filters** — one keyword filters rules, tables, tools and the
  policy text at once, plus "pending only" and "risky only" toggles.

Edits go into a draft rather than straight to disk. "Preview and apply"
validates first, then shows a field-level diff (what changed, from what to
what), the new tables' data coverage, and how each kind of change takes effect.
Validation failures block the write — deleting a table's catch-all row is caught
here rather than blowing up mid-call on some uncovered input. High-risk changes
such as moving a protected tool need one extra confirmation.

Applying writes four files per domain: `domains/<domain>/guards.json`,
`flows.json`, `review.json` and `gateway/frontend-mcp{,.airline}.json`. Each
write is preceded by a backup under `.runtime-console/backups/<stamp>-<domain>/`
and appends a line to `audit.jsonl`. If a multi-file commit fails partway the
written files are restored, so guards and flows never end up half-updated.

The three kinds of change take effect differently: decision tables on the next
tool call, flows on the next backend task, tool surfaces after restarting that
domain's gateway (the preview spells this out).

The console never takes part in execution — if it dies, calls keep working; you
just cannot change configuration.

## Running the four processes

```bash
cd service && npm start     # :3110  state source + two MCP tool surfaces
cd agent   && npm start     # :3120  backend A2A agent
node gateway/server.mjs     # :18889 foreground gateway
cd console && npm start     # :4610  policy console
```

Five tools are frontend-direct (`verify_identity`, `identity_status`,
`list_orders`, `get_order`, `check_variant`); everything else goes through
`spawn_thinking` to the backend.

## auth_required in a real voice gateway

The chain below was read out of the framework source, not guessed:

| Step | What happens | Where |
|---|---|---|
| 1 | Customer asks to cancel → model calls `spawn_thinking` | — |
| 2 | Backend gets a write preview needing approval → task suspends | `service/tools/approval.mjs` |
| 3 | `inputRequest.kind = 'authorization'` → `workState = auth_required` | `server/src/task/task-state.mjs:97` |
| 4 | Gateway wraps it as `<backend_input_request>` for the realtime model | `realtime-gateway.mjs:946` |
| 5 | Model relays the question **out loud** | `frontend-tools.mjs:498` |
| 6 | Customer answers → model calls `respond_agent_input` | `frontend-tools.mjs:29` |

**Steps 5–6 were assumed to need a custom approval UI.** Checking every
`GatewayClientEvent` member showed no "respond to input" type at all — only the
model can answer, by calling a tool. A client therefore cannot build a button
that replies to an `inputRequest` directly; `/api/permissions/:id` belongs to
the separate permission mechanism. The step-6 tool is exposed only while a
request is pending (`hasPendingBackendInput()`).

### Verified through step 4; step 6 not reproduced

Running `runtime/gateway-auth-probe.mjs` with text instead of audio produced one
complete piece of evidence:

```
task.accepted         objective="cancel order #W1082334 … customer confirmed."
task.input.requested  workState=auth_required  inputKind=authorization
```

**The first four steps hold.** Repeated attempts afterwards — including clearing
`.runtime` and restarting all three processes — did not get the model to submit
the task again, so step 6 (`respond_agent_input` actually cancelling the order)
**currently rests on source reading, not on a runtime observation.**

Three confounders found while investigating, all noted in the probe:

- `sessionId` must match the voice session (workbench URL, WebSocket, and MCP).
- Conversation history is restored from `.runtime/`
  (`conversation_history.restored` in the log), after which the model considers
  the order already being handled and stops resubmitting.
- **Assistant transcripts are not sent back** — only `role=user`
  `transcript.final` arrives; model speech goes out as `audio.delta`. So what it
  said is invisible; only `task.*` events reveal whether it called a tool.

## Session isolation: sessionId is the call

Frontend MCP is configured with `sessionBinding.query = sessionId`. The Gateway
appends the current voice session id to `/mcp/frontend?sessionId=`; the backend
A2A agent receives the same id as `contextId` and uses `/mcp/backend?sessionId=`.

The cockpit's `cockpitId` means "which car" — one fixed value per vehicle, fine
as a process-level setting. A customer-service `sessionId` means "which call"
and should differ every time. The framework now injects it per session; the
example no longer bakes call identity into a process-wide URL.

The workbench selects a call with `?sessionId=`. Open another call at
`http://127.0.0.1:4620/?sessionId=call-2`.

"Switch customer" still rebinds the database inside the same call: conversation
history lives in the Gateway `.runtime/sessions/<sessionId>/` and there is no
clear API.

## Policy retrieval

With web access removed, the model needs a correct source or it is left with two
options: interrogate the customer, or invent. `gateway/policy-knowledge.mjs`
splits `domains/<domain>/policy.md` on `##` headings and mounts it as the
framework's knowledge retrieval source.

**The source text is handed to the model verbatim** — no summarisation. Summarising adds
one more chance to distort, and the whole value of this text is that it is the
authoritative original. Each passage carries its provenance:

```
《明远优选零售客服细则》二、退货时限（第 16 行起）

| 类别 | 代码 | 退货窗口 |
| 服饰鞋包 | apparel | 30 天 |
...
```

Line numbers live inside `content` rather than going through the citation
protocol: `normalizeCitation` requires a public URL and returns null without one
(`citation.mjs:21`), while the policy is a local private file.

**One process serves one domain** (`CS_DOMAIN`, default retail). The first
version loaded both; a retail session asking about shipping fees got airline
baggage allowance as its second hit. Mixing domains is not just ranking noise —
a retail agent could answer with airline rules.

### Three-way comparison

The same question — "I'd like to ask about the return policy" — asked three times:

| | Web on | Web off | Policy retrieval on |
|---|---|---|---|
| External citations | 5 (local news site, calligraphy auction) | none | none |
| Concrete day counts | 30 days (from the web) | none | **30 / 7 / 15, correct per category** |
| Wording | "you should check the policy" | "I need to look up the policy" (couldn't) | gives the content directly |

Two follow-ups:

- "How many days for digital products?" → **7 days**, correct
- "How many days for furniture?" → **"furniture is not listed as a category in the policy"**

That last one matters. Previously the executor blocked fabrication by refusing to
supply a number; now **the model itself cannot produce one** — the retrieved text
genuinely has no furniture row.

## Customer service console (client)

```bash
cd client && npm start      # http://127.0.0.1:4620
```

Type as the customer on the left; the three panels on the right show what the
same call left behind on the server: verification state, order data, and an audit
entry for every tool call.

A full run (verify → list orders → ask about a return):

| Panel | Observed |
|---|---|
| Customer | after verification: "verified · 李明 · email" plus address |
| Orders | 5 appear; `#W2378156` lists a keyboard (digital) and a thermostat (appliance), tagged "delivered 2026-08-10, 24 days ago" |
| Audit | `verify_identity` ✓ / `list_orders` ✓, each with a timestamp and surface tag |

**The delivered-days figure is on the card deliberately** — it is an input to the
return-eligibility decision, so having it visible makes it obvious whether the
model's "expired" claim is right.

### Two limitations, both intentional in the framework

**One: the gateway accepts a single client at a time**
(`realtime-gateway.mjs:241`). This console and the gateway's own web UI
(`:18889`) cannot both be open. The page surfaces that error explicitly —
without it everything looks fine (green status light, messages send) and replies
simply never arrive. That cost two minutes of confusion on the first run.

**Two: it must proxy, not connect directly.** Every request uses a same-origin
relative path, and `client/server.mjs` forwards to the gateway and service.
Connecting straight to `:18889` is rejected:

```
WebSocket ws://127.0.0.1:18889/api/realtime → 403
fetch     http://127.0.0.1:18889/api/...    → {"error":"origin not allowed"}
```

The cause is `server/src/core/request-security.mjs` — DNS rebinding protection
requiring the Origin host to equal the request host. A different port can never
satisfy that, and `config.allowedOrigins` does not help (it carries the same host
equality requirement). The framework's own web UI lives at the gateway's `/`, so
it is same-origin by construction.

### One unresolved problem

**The agent's replies show no text in this console.** Tool calls, verification and
order changes all appear on the right in real time — those are server-side facts
and reliable — but the conversation pane only ever shows customer bubbles.

Ruled out: the proxy layer (WebSocket frames and REST requests were both verified
to forward correctly), framework support for assistant transcripts
(`realtime-presentation-runtime.mjs:20-25` listens for six transcript event
types and `web/src/App.jsx:567` consumes them), and model capability
(`textOutput: true`).

Still unexplained: why, on the same gateway, the built-in web UI receives
`role: 'assistant'` messages and this console does not. The only remaining
difference in their `connect` payloads is `inputEnabled` (false from the WebUI,
true from the console).

Use the gateway's own UI to see what the agent says, for now.
