# Local speech platform protocol

The Gateway exposes one local protocol for Web, Electron, CLI, and local agents:

```text
GET  /api/speech/capabilities
POST /api/speech/transcribe
POST /api/speech/synthesize
POST /api/speech/clone
```

The current protocol is `qwen-audio-agent.speech.v1`. These routes reuse Voice Studio, voice profiles, the model catalogue, and the local runtime; clients do not depend on a specific ASR or TTS engine.

`/api/speech/capabilities` returns the available operations and `data_policy=local_gateway`. The latter means the request enters through the local Gateway; an individual provider may still send audio to a cloud service, so the UI must show the provider-specific data boundary.

Its `foundations` array is the canonical runtime view of the foundational speech
chain: STT/ASR, KWS, VAD, and AEC. Lifecycle fields are intentionally cumulative:
`supported` means the product understands the capability, `integrated` means an
implementation exists, `configured` means required settings are present, and only
`verified` means a real-audio probe passed. Clients and agents must not present a
configured capability as verified.

`availability` is separate from lifecycle: `active` means the current voice
path uses the capability, `inactive` means a configuration exists outside the
active provider path, and `client-dependent` means the capture client owns the
runtime decision. KWS and AEC are client-scoped, so the Gateway must not infer
that they are enabled from its own configuration or host operating system.
Successful probes may attach `verifiedAt` and non-secret `evidence`; without
probe evidence, `verified` remains false.
The Gateway keeps successful receipts only for its current process: a completed
real transcription verifies ASR, and realtime speech-boundary events verify
VAD. Receipts reset on restart so an old process cannot prove the current
device, network, or provider path.

`/api/speech/transcribe` accepts a local `source`, optional `language`, and optional `provider`. An unavailable ASR returns structured `asr_unavailable` rather than silently falling back to a cloud provider.

`/api/speech/synthesize` accepts text, a `profile_id`, and optional style settings. It returns WAV by default. With `Accept: application/json`, it returns `audio_base64`, `report`, and `voice_match` so a CLI or agent can save the result without knowing provider internals.

`/api/speech/clone` accepts a browser recording data URL, provider, label, and optional consent audio. It is local-only. Providers that require consent must receive an explicit recording from the same speaker. Profiles keep the existing `draft → cloning → ready / failed` lifecycle.

The routes never expose API keys, model paths, or runtime objects. They define a provider-neutral capability boundary and do not replace the Realtime protocol or turn long-running jobs into realtime turns.
