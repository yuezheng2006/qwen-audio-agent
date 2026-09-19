# LiveAvatar output

The Web conversation **does not currently expose an avatar button**. Lip-sync, Chinese performance, and full-duplex are unverified; the protocol and Gateway adapter remain, and the UI will stay hidden until those land.

Your Gateway still owns the voice provider, backend agent, tools and memory. GPT-Live and an OpenAI key are not required.

Add this to the project's `.env.local` / `.env` or the user's `config.env` (normally `~/.config/qwaudio/config.env`), then restart the Gateway:

```dotenv
LIVEAVATAR_API_KEY=your-key
LIVEAVATAR_SANDBOX=true
```

When the entry is re-enabled: open the Web conversation and click the avatar button in the audio controls. Sessions start only on an explicit click. Sandbox uses Wayne, lasts approximately one minute and consumes no LiveAvatar credits. Muting the microphone does not end the avatar session; closing the page does. If autoplay is blocked, click the playback button on the video. Ordinary audio remains available until both media tracks can play.

For a paid session, set `LIVEAVATAR_SANDBOX=false`, `LIVEAVATAR_AVATAR_ID` to your avatar UUID, and optionally `LIVEAVATAR_MAX_SESSION_SECONDS=300` and `LIVEAVATAR_IDLE_SECONDS=60`. The hard cap defaults to 300 seconds (60–3600). Idle defaults to 60 seconds in paid mode and 20 seconds in sandbox, bounded from 5 seconds to the hard cap. Muting the microphone neither extends idle nor ends the session. The API key and media socket remain server-side; the browser receives room subscriber credentials only.

Each response has its own utterance ID and end marker. PCM16 mono audio is converted to 24 kHz when necessary. Interruption clears queued avatar audio; closing the browser, losing voice ownership, sleeping, speech-idle, hitting the hard cap or losing media connectivity releases the session. Failures cancel the incomplete response and route subsequent responses to ordinary audio. Reconnection does not automatically start another paid session.

This version supports the Web conversation, including text-driven replies. Desktop orb rendering, tool-driven overlay cards and a GPT-Live provider are outside this feature. Media speaking events are not exact browser playback timestamps; real network latency, lip sync and account limits still require a live account test.

See the [Chinese setup and protocol reference](liveavatar.zh.md) for event details and verification commands, [LiveAvatar documentation](https://docs.liveavatar.com/docs/lite-mode/events) for upstream events, and [Sketchpad Live](../research/sketchpad-live-reference.md) for the session envelope (start / confirm / idle-end).
