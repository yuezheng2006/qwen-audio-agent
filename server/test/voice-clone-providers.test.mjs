import assert from 'node:assert/strict'
import test from 'node:test'

import {
  createDashScopeCloneProvider,
} from '../src/voice/studio/providers/dashscope.mjs'
import {
  createListenHubCloneProvider,
} from '../src/voice/studio/providers/listenhub.mjs'
import {
  createFishCloneProvider,
} from '../src/voice/studio/providers/fish.mjs'
import {
  createMinimaxCloneProvider,
} from '../src/voice/studio/providers/minimax.mjs'
import {
  createVoiceCloneProviders,
} from '../src/voice/studio/providers/registry.mjs'
import { requireRemoteId } from '../src/voice/studio/providers/contract.mjs'

test('listenhub cannot enroll but can import id', async () => {
  const p = createListenHubCloneProvider()

  assert.equal(p.id, 'listenhub')
  assert.equal(p.capabilities().canEnroll, false)
  assert.equal(p.capabilities().canImportId, true)
  await assert.rejects(
    () => p.enroll({ label: 'x', sample: { kind: 'url', url: 'https://x' } }),
    /enroll_unsupported|cannot enroll/i,
  )
  const imported = await p.importId({ label: 'x', remoteId: 'speaker-1' })
  assert.equal(imported.remoteId, 'speaker-1')
})

test('dashscope enroll posts customization and returns remoteId', async () => {
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({
      url,
      headers: init.headers,
      body: JSON.parse(init.body),
    })
    return {
      ok: true,
      status: 200,
      json: async () => ({ output: { voice: 'fenggetts-demo-001' } }),
    }
  }
  const p = createDashScopeCloneProvider({
    apiKey: 'sk-test',
    fetchImpl,
    targetModel: 'qwen-audio-3.0-tts-flash',
  })

  const out = await p.enroll({
    label: 'smoke-calm',
    sample: { kind: 'url', url: 'https://example.com/a.wav' },
  })

  assert.equal(out.remoteId, 'fenggetts-demo-001')
  assert.equal(out.targetModel, 'qwen-audio-3.0-tts-flash')
  assert.equal(calls.length, 1)
  assert.ok(String(calls[0].url).includes('customization'))
  assert.equal(calls[0].headers.authorization, 'Bearer sk-test')
  assert.deepEqual(calls[0].body, {
    model: 'voice-enrollment',
    input: {
      action: 'create_voice',
      target_model: 'qwen-audio-3.0-tts-flash',
      // DashScope rejects hyphens in prefix
      prefix: 'smokecalm',
      url: 'https://example.com/a.wav',
    },
  })
})

test('dashscope rereads live api keys after configuration', async () => {
  const state = { key: '' }
  const p = createDashScopeCloneProvider({
    getApiKey: () => state.key,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ output: { voice: 'live-voice' } }),
    }),
  })
  assert.equal(p.capabilities().designConfigured, false)
  await assert.rejects(
    () => p.enroll({ label: 'demo', sample: { kind: 'url', url: 'https://example.com/a.wav' } }),
    /未配置 API Key/,
  )
  state.key = 'sk-live'
  assert.equal(p.capabilities().designConfigured, true)
  const enrolled = await p.enroll({ label: 'demo', sample: { kind: 'url', url: 'https://example.com/a.wav' } })
  assert.equal(enrolled.remoteId, 'live-voice')
})

test('dashscope importId validates and echoes remoteId', async () => {
  const p = createDashScopeCloneProvider({ apiKey: 'sk-test' })

  assert.deepEqual(
    await p.importId({
      label: 'demo',
      remoteId: 'voice-123',
      targetModel: 'custom-model',
    }),
    {
      remoteId: 'voice-123',
      targetModel: 'custom-model',
      providerPayload: { imported: true },
    },
  )
  await assert.rejects(
    () => p.importId({ label: 'demo', remoteId: ' ' }),
    /remoteId|required/i,
  )
})

test('requireRemoteId preserves opaque whitespace after validation', () => {
  const remoteId = '  voice id with spaces  '

  assert.equal(requireRemoteId(remoteId), remoteId)
})

test('dashscope importId omits targetModel when caller does not provide it', async () => {
  const p = createDashScopeCloneProvider({
    apiKey: 'sk-test',
    targetModel: 'configured-model',
  })

  assert.deepEqual(
    await p.importId({ label: 'demo', remoteId: 'voice-123' }),
    {
      remoteId: 'voice-123',
      providerPayload: { imported: true },
    },
  )
})

test('dashscope normalizes HTTP errors as retryable enrollment failures', async () => {
  const p = createDashScopeCloneProvider({
    apiKey: 'sk-test',
    fetchImpl: async () => ({
      ok: false,
      status: 503,
      json: async () => ({ code: 'ServiceUnavailable' }),
    }),
  })

  await assert.rejects(
    () => p.enroll({
      label: 'demo',
      sample: { kind: 'url', url: 'https://example.com/a.wav' },
    }),
    error => {
      assert.deepEqual(error.normalized, {
        error_code: 'enroll_failed',
        user_message: '音色克隆失败：ServiceUnavailable',
        retryable: true,
      })
      return true
    },
  )
})

test('fish importId works; enroll unsupported when disabled', async () => {
  const p = createFishCloneProvider({ apiKey: 'k', enrollEnabled: false })

  assert.equal(p.id, 'fish')
  assert.equal(p.capabilities().canEnroll, false)
  assert.equal(p.capabilities().canImportId, true)
  await assert.rejects(
    () => p.enroll({ label: 'f', sample: { kind: 'url', url: 'https://x' } }),
    /enroll_unsupported/i,
  )
  const imported = await p.importId({ label: 'f', remoteId: 'ref-1' })
  assert.equal(imported.remoteId, 'ref-1')
})

test('minimax importId works; enroll unsupported when disabled', async () => {
  const p = createMinimaxCloneProvider({ apiKey: 'k', enrollEnabled: false })

  assert.equal(p.id, 'minimax')
  assert.equal(p.capabilities().canEnroll, false)
  assert.equal(p.capabilities().canDesign, true)
  assert.equal(p.capabilities().designModel, 'speech-2.8-hd')
  assert.equal(p.capabilities().canImportId, true)
  await assert.rejects(
    () => p.enroll({ label: 'm', sample: { kind: 'url', url: 'https://x' } }),
    /enroll_unsupported/i,
  )
  const imported = await p.importId({ label: 'm', remoteId: 'voice-1' })
  assert.equal(imported.remoteId, 'voice-1')
})

test('minimax voice design uses the latest speech model and keeps a ready voice', async () => {
  const calls = []
  const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(16, 1)]).toString('hex')
  const p = createMinimaxCloneProvider({
    apiKey: 'k',
    baseUrl: 'https://api.minimaxi.com',
    groupId: '',
    fetchImpl: async (url, options) => {
      calls.push({ url, body: JSON.parse(options.body) })
      return { ok: true, json: async () => ({ voice_id: 'ttv-voice-1', trial_audio: mp3, base_resp: { status_code: 0, status_msg: 'success' } }) }
    },
  })
  const created = await p.design({ description: '温暖女声', previewText: '欢迎来到聆界，一起听一个新的故事。' })
  assert.equal(calls[0].url, 'https://api.minimaxi.com/v1/voice_design')
  assert.equal(calls[0].body.prompt, '温暖女声')
  assert.equal(created.remoteId, 'ttv-voice-1')
  assert.equal(created.targetModel, 'speech-2.8-hd')
  assert.equal(created.ready, true)
  assert.equal(created.previewAudio.response_format, 'mp3')
  assert.equal(await p.designStatus(created.remoteId), 'OK')
  const before = calls.length
  await assert.rejects(
    () => p.design({ description: '温暖女声', previewText: '欢迎来到聆界，一起听一个新的故事。', targetModel: 'speech-01-turbo' }),
    /合成模型/,
  )
  assert.equal(calls.length, before)
})

test('registry exposes dashscope fish minimax listenhub', () => {
  const map = createVoiceCloneProviders({
    dashscopeApiKey: 'k',
    fishApiKey: 'k',
    minimaxApiKey: 'k',
  })

  for (const id of ['dashscope', 'fish', 'minimax', 'listenhub']) {
    assert.ok(map.get(id))
  }
})
