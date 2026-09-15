# Cascade input audio fixtures

16 kHz mono PCM16 WAV used by automated cascade session tests.

| File | Purpose |
| --- | --- |
| `utterance_a.wav` | One voiced turn + trailing silence (VAD commit) |
| `utterance_b.wav` | Second turn / barge-in |
| `near_silence.wav` | Below VAD threshold — must not start a turn |
| `soft_onset.wav` | Quiet lead-in then speech — preroll must reach STT |

Generated synthetically (tones + silence), not real speech recordings.

Automated tests feed these files as 20 ms PCM frames into the cascade session
(in-process) and the loopback WebSocket (see
`cascade-input-audio-fixture.test.mjs` and
`core-capability-integration.test.mjs`). No microphone is required. Set
`CASCADE_REFERENCE_PACE_MS=20` to pace frames in wall-clock time; the default
dumps frames immediately so VAD silence is sample duration, not clock time.

The WAV energy drives VAD / barge-in. Fixture ASR still returns scripted text,
so these tests do not score recognition quality of the waveform.

To verify with real Mandarin speech (not committed):

```sh
node scripts/verify-zh-reference-audio.mjs
```

That uses local yt-dlp (Chrome cookies if YouTube returns 403), writes clips
under `runtime/zh-audio/`, and reports VAD plus DashScope ASR to
`.test-results/lingora/zh-reference-audio.md`.
