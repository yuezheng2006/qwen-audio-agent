# Landing scenarios: the core must make lookalike apps cheap

Lingora is not a language course and not a whiteboard. The apps we intend to ship look like the reference projects:

1. **Presence conversation** ([Mural](https://github.com/Chuloo/mural) class) — talk to something that is present; records stay on device; the user can inspect, edit, and take them away.
2. **Voice mutates a world** ([Sketchpad Live](https://github.com/dy-ma/sketchpad-live) class) — speech stays continuous; the client owns a mutable world (canvas, cockpit, screen, avatar room); mutations apply as they stream; the voice may confirm only after success.

Both are a thin client on the Lingora agent core. The core must treat the capabilities below as contract so a new UI can become a similar app quickly. Curriculum, tldraw, and a particular orb skin are not core.

See [Reference projects](../research/reference-projects.md). Swapping a scenario means swapping client and backend, not the Gateway: [Architecture overview](./overview.md).

## Core shared by both classes

| Core capability | Contract | App layer only |
| --- | --- | --- |
| Session envelope: start, barge-in, end, idle stop | `session.*`; click-to-start output sessions (`avatar.start` / `avatar.stop`) | Labels and billing copy |
| Full-duplex listen / speak / interrupt | Realtime or Cascade voice | Mic permission, speakers |
| One face, two engines | Frontend speaks; `spawn_thinking` works; routing has no extra LLM | Never expose “the other agent” |
| Client owns the mutable world | Client sends evidence (transcript, structured state, `image.append`); Gateway does not guess the board | Rendering and local persistence |
| Apply, then speak | Confirm only after tool / PATCH / `avatar.ready` | Failure UI |
| Memory inspect / edit / forget / export | `frontend.memory-control`: `GET/PATCH /api/memory` | List and backup; keys stay out of the archive |
| Visible text is canonical | `USER.md` / `MEMORY.md`, transcripts, task cards | Speech may paraphrase; it is not proof |
| Split controls | Input mute ≠ end output session ≠ end voice session | PTT, avatar toggle, hang up |
| Honest limits | Health and capability bits, not product versions | “Duplex unverified”, “usage is an estimate” |

Smart cockpit is already “voice mutates a world”. Language learning, a whiteboard, or a screen assistant must reuse this core instead of growing a second voice stack.

## Extra core for presence apps

Mural-class apps also need: pluggable presence (`avatar.output` on Web, orb skin on desktop), correctable memory that explicit edits do not resurrect (#424), and local-first BYOK with keys excluded from backups. Themes, recall-bar heuristics, and pinyin stay in the app.

## Extra core for world-mutating apps

Sketchpad-class apps also need the equivalent of client delegation (the voice model does not edit the world), streamed mutations with one undo boundary, an optional repair pass that must not roll back the first apply, and a confirmation event before the frontend says it worked. The tldraw schema stays in the app. The core only understands create / update / delete plus an evidence pack.

## “We could build a similar app quickly” means

A Mural-class or Sketchpad-class demo should add a client surface that speaks GCP, optional persona / memory templates / world schema, and scene-specific content. It must not add another realtime voice stack, another memory store, another barge-in state machine, or another billing/session envelope.

If a change makes listen / speak / remember / confirm unusable after swapping the client, that is an architecture change. See the [deep dive](./deep-dive.md).

## Core gaps still open

Closed: Web memory export/import (USER/MEMORY body only; key fields rejected); mic mute is `input.mute`; stop-playback and the avatar toggle are separate; LiveAvatar is click-to-start, holds output until `avatar.ready`, releases on `pagehide` or speech-idle, and falls back to ordinary audio.

Still open:

1. Memory tools and `avatar.ready` already gate speech; Sketchpad-class world mutations still lack a generic confirm event.
2. The reference Web client has no PTT or hang-up distinct from New session.

Synthetic reference-audio CI does not replace hardware duplex. Home, Settings, and the avatar control now state that duplex is unverified, sessions are billed, and lip sync is not guaranteed.
