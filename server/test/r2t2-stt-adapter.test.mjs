import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { WebSocketServer } from 'ws'
import {
  createRecognizer,
  createSttAudioAdapter,
  STT_CAPABILITIES,
} from '../src/voice/cascade/adapters/stt.mjs'
import {
  createR2t2Recognizer,
  r2t2PluginManifest,
} from '../src/plugins/builtin/r2t2.mjs'
import { speechReadiness } from '../src/app/studio-readiness.mjs'
import {
  ASR_EOS,
  FRAME_BYTES,
  TAIL_SILENCE_MS,
} from '../../shared/r2t2-protocol.mjs'

async function startFakeR2t2(script) {
  const server = createServer()
  const wss = new WebSocketServer({ server })
  const state = { sockets: [], binaries: [], texts: [] }
  wss.on('connection', ws => {
    state.sockets.push(ws)
    ws.on('message', (raw, isBinary) => {
      if (isBinary) {
        state.binaries.push(Buffer.from(raw))
        script('binary', Buffer.from(raw), reply(ws))
        return
      }
      const text = raw.toString()
      state.texts.push(text)
      if (text === ASR_EOS) script('eos', text, reply(ws))
      else script('header', JSON.parse(text), reply(ws))
    })
  })
  const reply = ws => ({
    json: payload => ws.send(JSON.stringify(payload)),
    close: () => ws.close(),
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return {
    url: `ws://127.0.0.1:${server.address().port}/asr_stream_api_v1`,
    relayUrl: `ws://127.0.0.1:${server.address().port}/asr`,
    state,
    close: () => new Promise(resolve => {
      for (const ws of state.sockets) ws.terminate()
      server.close(resolve)
    }),
  }
}

test('R2T2 streams 160ms PCM, concatenates incremental text, and only emits committed prefixes', async () => {
  const fake = await startFakeR2t2((kind, payload, reply) => {
    if (kind === 'header') {
      assert.equal(payload.language, 'Chinese')
      assert.equal(payload.context, '发送,先别发送')
      assert.equal(payload.secret_key, undefined)
    }
    if (kind === 'eos') {
      reply.json({ status: 'success', msg: { text: '先' } })
      reply.json({ status: 'success', msg: { text: '别发送', reset: true } })
      reply.close()
    }
  })
  const partials = []
  const recognizer = createRecognizer({
    stt: {
      provider: 'r2t2',
      url: fake.url,
      language: 'Chinese',
      context: '发送,先别发送',
    },
  }, { onPartial: text => partials.push(text) })
  await recognizer.start()
  recognizer.sendAudio(Buffer.alloc(FRAME_BYTES, 1))
  recognizer.sendAudio(Buffer.alloc(FRAME_BYTES / 2, 2))
  const finalText = await recognizer.finish()
  assert.equal(finalText, '先别发送')
  assert.deepEqual(partials, ['先', '先别发送'])
  assert.ok(fake.state.binaries.length >= 2)
  assert.equal(fake.state.binaries[0].length, FRAME_BYTES)
  assert.equal(fake.state.texts.at(-1), ASR_EOS)
  const silenceBytes = fake.state.binaries.slice(1).reduce((sum, chunk) => sum + chunk.length, 0)
  assert.ok(silenceBytes >= Math.round(16000 * TAIL_SILENCE_MS / 1000) * 2)
  await fake.close()
})

test('R2T2 plugin is registered through the STT boundary with local-first data', () => {
  assert.equal(r2t2PluginManifest.id, 'qwaudio.stt.r2t2')
  assert.equal(r2t2PluginManifest.runtime, 'local-sidecar')
  assert.equal(r2t2PluginManifest.dataBoundary, 'local-first')
  assert.deepEqual(r2t2PluginManifest.platformCapabilities, ['speech.transcribe'])
  assert.equal(STT_CAPABILITIES.r2t2.stream, true)
  assert.equal(STT_CAPABILITIES.r2t2.stablePrefix, true)
})

test('R2T2 does not inherit the shared DashScope key and reports loopback versus remote', async () => {
  const missing = createR2t2Recognizer({ stt: { provider: 'r2t2', url: '' } }, {})
  assert.throws(() => missing.start(), /缺少 R2T2/)
  const local = createSttAudioAdapter({
    stt: { provider: 'r2t2', url: 'ws://127.0.0.1:8272/asr_stream_api_v1' },
  })
  assert.deepEqual(local.provenance(), { provider: 'r2t2', runtime: 'local-or-sidecar' })
  const remote = createSttAudioAdapter({
    stt: { provider: 'r2t2', url: 'wss://r2t2.youdao.com/asr' },
  })
  assert.deepEqual(remote.provenance(), { provider: 'r2t2', runtime: 'remote' })
  const ready = speechReadiness({
    cascade: { stt: { provider: 'r2t2', url: 'ws://localhost:8272/asr_stream_api_v1' } },
  })
  assert.equal(ready[0].provider, 'r2t2')
  assert.equal(ready[0].location, 'local')
  assert.equal(ready[0].status, 'configured')
})

test('relay dialect wraps NAS2 frames and keeps the full prefix as committed text', async () => {
  const fake = await startFakeR2t2((kind, payload, reply) => {
    if (kind === 'header') {
      assert.equal(payload.protocol_version, 2)
      assert.equal(payload.system_prompt, '待办')
    }
    if (kind === 'binary') {
      assert.equal(payload.toString('ascii', 0, 4), 'NAS2')
      reply.json({ status: 'success', msg: { text: '发送', partial: '吗' } })
    }
    if (kind === 'eos') reply.close()
  })
  const partials = []
  const recognizer = createR2t2Recognizer({
    stt: { provider: 'r2t2', url: fake.relayUrl, context: '待办', language: 'Chinese' },
  }, { onPartial: text => partials.push(text) })
  await recognizer.start()
  recognizer.sendAudio(Buffer.alloc(FRAME_BYTES, 3))
  assert.equal(await recognizer.finish(), '发送')
  assert.deepEqual(partials, ['发送'])
  await fake.close()
})
