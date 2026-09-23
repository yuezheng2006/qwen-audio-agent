// Confucius4-R2T2 WebSocket dialects, shared by the Gateway adapter and tests.
//
// native — official Sanic sidecar (`run_start_server.sh`):
//   path /asr_stream_api_v1, raw 16 kHz PCM16 frames, incremental `msg.text`.
//
// relay — Youdao hosted demo (`r2t2.youdao.com`):
//   NAS2 audio frames, `msg.text` is the full committed prefix, ~30s cap.
//
// Upper layers always see an append-only full prefix. Partial/mutable suffixes
// stay in the protocol object and are not mixed into committed text.

export const ASR_EOS = 'YOUDAO_ONETIME_ASR_STREAM_EOS'
export const CHUNK_MS = 160
export const SAMPLE_RATE = 16000
export const FRAME_SAMPLES = Math.round(SAMPLE_RATE * (CHUNK_MS / 1000))
export const FRAME_BYTES = FRAME_SAMPLES * 2
export const TAIL_SILENCE_MS = 500

export function detectR2t2Dialect(url) {
  return /asr_stream_api/.test(String(url || '')) ? 'native' : 'relay'
}

export function buildR2t2Header(dialect, {
  requestId,
  language = 'Chinese',
  context = '',
  secretKey = '',
} = {}) {
  if (dialect === 'native') {
    const header = {
      requestId,
      channels: 1,
      sample_rate: SAMPLE_RATE,
      language,
      use_vad: false,
    }
    if (secretKey) header.secret_key = secretKey
    if (context) header.context = context
    return header
  }
  const header = {
    requestId,
    protocol_version: 2,
    language,
    sample_rate: SAMPLE_RATE,
    channels: 1,
    use_vad: false,
    traffic_class: 'interactive',
    postprocess: false,
    show_partial: true,
    detect: false,
  }
  if (context) header.system_prompt = context
  return header
}

export function encodeR2t2Frame(dialect, pcm, seq = 0) {
  const samples = Buffer.from(pcm)
  if (dialect === 'native') return samples
  const header = Buffer.alloc(12)
  header.write('NAS2', 0)
  header.writeUInt32LE(seq >>> 0, 4)
  header.writeUInt32LE(Math.floor(samples.length / 2), 8)
  return Buffer.concat([header, samples])
}

export function silenceR2t2Pcm(durationMs = TAIL_SILENCE_MS) {
  const samples = Math.max(0, Math.round(SAMPLE_RATE * Number(durationMs) / 1000))
  return Buffer.alloc(samples * 2)
}

// Normalize one server message into a committed prefix. Native deltas are
// concatenated here; relay already sends the full prefix. `reset: true` marks
// an utterance boundary and must not wipe already committed text.
export function readR2t2Reply(dialect, raw, state) {
  let payload
  try {
    payload = typeof raw === 'string' || Buffer.isBuffer(raw) || raw instanceof ArrayBuffer
      ? JSON.parse(Buffer.from(raw).toString())
      : raw
  } catch {
    return null
  }
  if (!payload || typeof payload !== 'object') return null
  if (payload.status === 'error') {
    const detail = payload.msg?.msg ?? payload.msg ?? payload.error
    throw new Error(typeof detail === 'string' && detail ? detail : 'R2T2 出错')
  }
  const msg = payload.msg && typeof payload.msg === 'object' ? payload.msg : null
  if (!msg) return null

  const partial = typeof msg.partial === 'string' ? msg.partial : ''
  const final = payload.is_final === true || msg.reset === true
  if (dialect === 'native') {
    const delta = typeof msg.text === 'string' ? msg.text : ''
    if (delta) state.text += delta
    if (!state.text && !final) return null
    return { text: state.text, partial: '', final, committed: true }
  }
  if (typeof msg.text === 'string' && msg.text) state.text = msg.text
  return {
    text: state.text,
    partial,
    final,
    committed: true,
  }
}
