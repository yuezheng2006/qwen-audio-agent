# Reference projects

Maintainer notes on external implementations. They are not runtime dependencies and do not prove Lingora capabilities.

Future landings are two thin apps; the core must make lookalike apps cheap:

- **Presence conversation** (Mural class)
- **Voice mutates a world** (Sketchpad class)

Product boundary: [Landing scenarios](../architecture/landing-scenarios.md). Lingora remains a Voice Agent plus Local AI Agent: borrow practices, not product shells.

| Project | Notes | Borrow | Do not borrow |
| --- | --- | --- | --- |
| [Chuloo/mural](https://github.com/Chuloo/mural) | [Mural](./mural-reference.md) | Honest limits, agent install prompt, portable memory without keys | Language course, recall bars, dual-native mobile |
| [dy-ma/sketchpad-live](https://github.com/dy-ma/sketchpad-live) | [Sketchpad Live](./sketchpad-live-reference.md) | Session envelope, stream-then-confirm, mute / PTT / end split | tldraw board, GPT-Live, lesson cards |
| [xiaochong/hi-kid](https://github.com/xiaochong/hi-kid) | [hi-kid](./hi-kid-reference.zh.md) | Local voice loop, dependency checks, listen/speak state | Child persona, default models, Electron main-process move |
| [pipecat-ai/pipecat](https://github.com/pipecat-ai/pipecat) | [Pipecat](./pipecat-reference.zh.md) | Event stream, swappable providers, TTFS | Replacing Gateway with the Python runtime |
| [pipecat-ai/peekaboo](https://github.com/pipecat-ai/peekaboo) | [Peekaboo](../reference/peekaboo-reference.zh.md) | Wake-then-listen, frame gating, separate permissions | Always-on screen capture |
| [liuzhao1225/YouDub-webui](https://github.com/liuzhao1225/YouDub-webui) | [YouDub](./youdub-webui-reference.zh.md) | Staged media jobs, resume, output intent first | Full Python media stack |
| [k2-fsa/OmniVoice](https://github.com/k2-fsa/OmniVoice) | [OmniVoice](./omnivoice-reference.zh.md) | Shared voice profile for clone and design | Default realtime TTS |
| [debpalash/VoiceStudio](https://github.com/debpalash/VoiceStudio) | [Analysis](./voicestudio-analysis.zh.md) | Voice production workflow | Turning Lingora into VoiceStudio |

Added Mural and Sketchpad Live on 2026-09-15 as the two landing archetypes. Memory backup, pagehide and speech-idle avatar release, and honest-limit copy are in the reference Web client; remaining gaps are in [Landing scenarios](../architecture/landing-scenarios.md).
