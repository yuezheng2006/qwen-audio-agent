import test from 'node:test'
import assert from 'node:assert/strict'
import { VoiceBoxSynthesizer, voiceboxWavToPcm } from '../src/voice/cascade/adapters/voicebox-tts.mjs'
import { readFile } from 'node:fs/promises'
const config = { tts: { voice: 'demo', sampleRate: 24000, voiceboxBaseUrl: 'http://localhost:17493' } }
const json = value => Response.json(value)
const aborted = signal => new Promise((_, reject) => {
  signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  if (signal.aborted) reject(signal.reason)
})

test('abort cancels active polling and requests remote cancellation once', async () => {
  let entered
  const polling = new Promise(resolve => { entered = resolve })
  const calls = []
  const synth = new VoiceBoxSynthesizer(config, { onAudio: () => assert.fail('stale audio'), fetchImpl: async (url, options) => {
    calls.push(url)
    if (url.endsWith('/speak')) return json({ id: 'job/1' })
    if (url.includes('/history/')) { entered(); return aborted(options.signal) }
    if (url.endsWith('/cancel')) return json({})
    assert.fail(url)
  } })
  synth.sendText('hello')
  const first = synth.finish()
  assert.equal(synth.finish(), first)
  await polling
  synth.abort(); synth.abort()
  await first
  assert.equal(calls.filter(url => url.endsWith('/speak')).length, 1)
  assert.equal(calls.filter(url => url.endsWith('/cancel')).length, 1)
  assert.ok(calls.at(-1).includes('job%2F1'))
})

test('one deadline covers generation polling; timeout cancels known job', async () => {
  const calls = []
  const synth = new VoiceBoxSynthesizer(config, { fetchImpl: async (url, options) => {
    calls.push(url)
    if (url.endsWith('/speak')) return json({ id: 'slow' })
    if (url.includes('/history/')) return aborted(options.signal)
    return json({})
  } })
  synth.sendText('hello')
  // Keep the test process alive while AbortSignal.timeout uses an unref timer.
  const timer = setInterval(() => {}, 100)
  try { await assert.rejects(synth.finish({ timeoutMs: 25 }), { name: 'TimeoutError' }) }
  finally { clearInterval(timer) }
  assert.ok(calls.at(-1).endsWith('/generate/slow/cancel'))
})

test('abort during POST prevents subsequent polling even if transport returns late', async () => {
  let complete
  const calls = []
  const synth = new VoiceBoxSynthesizer(config, { fetchImpl: async url => {
    calls.push(url)
    if (url.endsWith('/speak')) return new Promise(resolve => { complete = resolve })
    return json({})
  } })
  synth.sendText('hello')
  const pending = synth.finish()
  synth.abort()
  complete(json({ id: 'late' }))
  await pending
  assert.equal(calls.length, 2)
  assert.ok(calls[1].endsWith('/generate/late/cancel'))
})

test('upstream contract preserves text and converts actual WAV to mono 24 kHz PCM', async () => {
  const wav = await readFile(new URL('fixtures/audio/utterance_a.wav', import.meta.url))
  let body
  let output
  const synth = new VoiceBoxSynthesizer(config, { onAudio: pcm => { output = pcm }, fetchImpl: async (url, options) => {
    if (url.endsWith('/speak')) { body = JSON.parse(options.body); return json({ id: 'wav' }) }
    if (url.includes('/history/')) return json({ status: 'completed' })
    return new Response(wav, { headers: { 'content-type': 'audio/wav' } })
  } })
  synth.sendText('保持原文')
  await synth.finish()
  assert.deepEqual(body, { text: '保持原文', profile: 'demo', personality: false })
  assert.ok(output.length > 1000)
  assert.notEqual(output.toString('ascii', 0, 4), 'RIFF')
  // Existing fixture is 16 kHz PCM; conversion must resample, not strip its header.
  let offset = 12, dataLength
  while (offset + 8 <= wav.length) {
    const size = wav.readUInt32LE(offset + 4)
    if (wav.toString('ascii', offset, offset + 4) === 'data') { dataLength = size; break }
    offset += 8 + size + size % 2
  }
  assert.ok(Math.abs(output.length - dataLength * 1.5) <= 4)
})

test('bad polling status fails immediately instead of waiting two minutes', async () => {
  let calls = 0
  const synth = new VoiceBoxSynthesizer(config, { fetchImpl: async url => {
    calls++
    if (url.endsWith('/speak')) return json({ id: 'missing' })
    if (url.includes('/history/')) return new Response('', { status: 404 })
    return json({})
  } })
  synth.sendText('hello')
  await assert.rejects(synth.finish(), /status request failed \(404\)/)
  assert.equal(calls, 3)
})

test('rejects invalid and oversized audio before playback', async () => {
  for (const response of [new Response(new Uint8Array([1])), new Response('bad', { headers: { 'content-type': 'audio/wav' } }), new Response('', { headers: { 'content-length': String(33 * 1024 * 1024) } })]) {
    const synth = new VoiceBoxSynthesizer(config, { onAudio: () => assert.fail('bad audio'), fetchImpl: async () => response })
    synth.sendText('hello')
    await assert.rejects(synth.finish(), /PCM16|expected WAV|limit/)
  }
})
