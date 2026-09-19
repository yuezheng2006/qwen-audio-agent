import assert from 'node:assert/strict'
import test from 'node:test'
import { once } from 'node:events'
import { createServer } from 'node:http'
import WebSocket from 'ws'
import { handleLiveTranslateUpgrade } from '../src/voice/translate/gateway.mjs'

test('live translate upgrade opens a session over /api/translate', async () => {
  const server = createServer()
  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url, 'http://127.0.0.1')
    handleLiveTranslateUpgrade({
      request,
      socket,
      head,
      url,
      identityManager: { resolveUpgrade: () => ({ ownerId: 'owner-translate' }) },
      cascadeConfig: { llm: {}, tts: { sampleRate: 24000 }, vad: {} },
      adapters: {
        createVad: () => ({ push() {}, reset() {} }),
        createRecognizer: () => ({
          async start() {},
          sendAudio() {},
          async finish() { return '' },
          abort() {},
        }),
        streamChat: async () => ({ text: '', toolCalls: [], finishReason: 'stop' }),
        createSynthesizer: () => ({
          async start() {},
          sendText() {},
          async finish() {},
          abort() {},
        }),
      },
    })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  try {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/api/translate`)
    const [raw] = await once(ws, 'message')
    const created = JSON.parse(raw.toString())
    assert.equal(created.type, 'session.created')
    assert.equal(created.session.mode, 'one-way')
    ws.close()
    await once(ws, 'close')
  } finally {
    server.close()
  }
})
