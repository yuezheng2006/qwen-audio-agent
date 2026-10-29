# Plugin Extensions

Plugins are the open extension boundary for qwen-audio-agent. The first built-in
reference plugin is `qwaudio.tool.weather`; it validates Manifest, Plugin Host,
capability registration, and health reporting.

Plugin kinds include `agent`, `voice`, `stt`, `tts`, `memory`, `knowledge`, `reader`,
`tool`, `skill`, `persona`, and `client-extension`. Plugins must declare stable ids,
capabilities, platforms, and permissions. Failed activation is reported in health
state instead of silently disabling the Gateway.

The current plugin API version is `1`.

Published consumers can import the stable SDK entry point:

```js
import { definePluginManifest } from 'qwen-audio-agent/plugin-sdk'
```

## Local plugins

At startup the Gateway scans `plugins/` below the configured user directory. An
explicit `pluginsDir` may be supplied by an embedding host. Only direct `.js` and
`.mjs` files are loaded, in filename order. A module may default-export a plugin
object, or export `manifest`, `activate`, and optionally `deactivate` separately.

```js
export const manifest = {
  id: 'acme.tool.example',
  version: '1.0.0',
  kind: 'tool',
  label: 'Example tool',
  capabilities: ['tool.example'],
  platforms: ['server'],
  permissions: [],
}

export function activate({ registerTool, plugin }) {
  registerTool(createExampleTool(), { source: plugin.id })
}
```

Import, manifest-validation, and registration failures are exposed under
`health.plugins.loadFailures`; they do not prevent other plugins or the Gateway
from starting.

## faster-whisper

The first STT plugin is `qwaudio.stt.faster-whisper`. The Gateway does not bundle
or manage Python dependencies; it sends one 16 kHz PCM WAV utterance to a local
faster-whisper service, which returns `{ "text": "..." }`. Enable it with
`CASCADE_STT_PROVIDER=faster-whisper` and
`CASCADE_STT_URL=http://127.0.0.1:8000/transcribe`.

The same local-sidecar boundary is available for `firered`, `hojo`, and `ming`
(`Ming-3.0-asr-tiny` / `Ming-3.0-audio-flash`) ASR. Set `FIRERED_ASR_URL`,
`HOJO_ASR_URL`, or `MING_ASR_URL`; the Gateway sends a PCM16 WAV utterance (or
an OpenAI/SGLang-Omni multipart `/v1/audio/transcriptions` request with a
single-line hotword `prompt` and `language` hint when the URL ends with
`/v1/audio/transcriptions`) and accepts `{ "text": "..." }`. FireRedTTS2, the
Apple-Silicon Breeze-TTS-2 runner, and Ming-3.0-TTS (0.5B / Tiny) are available
as `firered`, `breeze`, and `ming` TTS providers using `FIRERED_TTS_URL` /
`BREEZE_TTS_URL` / `MING_TTS_URL` over `POST /v1/tts` or SGLang-Omni
`POST /v1/audio/speech`. Fish Audio Drama 3 (`fish`) supports both the cloud
`/v1/tts` API and self-hosted SGLang-Omni `/v1/audio/speech` streaming, up to
16 speaker tags (`<|speaker:0|>`…`<|speaker:15|>`), and `previous_takes`
contextual audio editing. This keeps Python/MLX/SGLang-Omni model processes
outside the Gateway and preserves the cross-platform plugin boundary.

`qwaudio.stt.r2t2` is a true-streaming sidecar, not an utterance POST.
Enable it with `CASCADE_STT_PROVIDER=r2t2` and a WebSocket URL
(`R2T2_ASR_URL` defaults to `ws://127.0.0.1:8272/asr_stream_api_v1`).
The Gateway streams 16 kHz PCM16 in 160 ms frames, concatenates
append-only prefixes, and does not send DashScope keys to R2T2.
Self-hosting needs NVIDIA + vLLM from
[netease-youdao/Confucius4-R2T2](https://github.com/netease-youdao/Confucius4-R2T2);
it does not run on Mac. Weights are on ModelScope as well as Hugging Face.
This is not the default cascade STT.

The repository includes a minimal local service:

```bash
uv run --with faster-whisper python scripts/faster-whisper-server.py
```

It defaults to the `tiny` model. Set `FASTER_WHISPER_MODEL`,
`FASTER_WHISPER_DEVICE`, and `FASTER_WHISPER_COMPUTE_TYPE` to tune the runtime.
