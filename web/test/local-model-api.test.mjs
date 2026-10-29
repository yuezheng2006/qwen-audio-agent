import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildLocalGenerateBody,
  buildLocalInstallBody,
  buildLocalVoiceLocator,
  createLocalVoiceProfile,
  generateLocalSpeech,
  importLocalModel,
  localCloneNeedsTranscript,
  localModelState,
  mutateLocalModel,
  pickInstalledCloneModel,
  readLocalModels,
  registerRecordedLocalClone,
  uploadLocalReference,
} from '../src/local-model-api.js'

function response(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  }
}

test('local model API reads a dynamic catalog', async () => {
  const models = await readLocalModels(async (url, options) => {
    assert.match(url, /\/api\/models$/)
    assert.equal(options.cache, 'no-store')
    return response({ models: [{ id: 'qwen3-base' }] })
  })
  assert.deepEqual(models, [{ id: 'qwen3-base' }])
})

test('local model API creates a model-specific Studio voice', async () => {
  let body
  await createLocalVoiceProfile({
    id: 'qwen-custom',
    name: 'Qwen CustomVoice',
    family: 'qwen3_tts',
    variant: 'customvoice',
  }, async (_url, options) => {
    body = JSON.parse(options.body)
    return response({ status: 'ok' }, 201)
  })
  assert.equal(body.model_id, 'qwen-custom')
  assert.deepEqual(body.voice_locator, {
    type: 'preset-speaker',
    speaker: 'Vivian',
  })
})

test('local model API maps lifecycle actions to safe encoded routes', async () => {
  const calls = []
  await mutateLocalModel('qwen/3', 'install', {
    body: { acceptedLicense: true },
    fetchImpl: async (url, options) => {
      calls.push([url, options])
      return response({ operationId: 'op-1' }, 202)
    },
  })
  assert.match(calls[0][0], /\/api\/models\/qwen%2F3\/install$/)
  assert.equal(calls[0][1].method, 'POST')
  assert.deepEqual(JSON.parse(calls[0][1].body), { acceptedLicense: true })
  assert.equal(localModelState({ install: { state: 'installed' } }), 'installed')
})

test('local model install requires an accepted license and keeps the chosen source', () => {
  assert.throws(() => buildLocalInstallBody({ source: 'huggingface' }), /许可证/)
  assert.deepEqual(buildLocalInstallBody({
    source: 'huggingface',
    backend: 'metal',
    acceptedLicense: true,
  }), {
    source: 'huggingface',
    backend: 'metal',
    acceptedLicense: true,
  })
})

test('local voice setup follows the selected speaker, reference audio, and description', () => {
  assert.deepEqual(buildLocalVoiceLocator({
    family: 'qwen3_tts',
    variant: 'customvoice',
  }, { speaker: 'Serena' }), {
    type: 'preset-speaker',
    speaker: 'Serena',
  })
  assert.throws(() => buildLocalVoiceLocator({
    family: 'index_tts2',
    version: '2.5',
  }, {}), /参考音频/)
  assert.deepEqual(buildLocalVoiceLocator({
    id: 'index-2.5-q8',
    family: 'index_tts2',
    version: '2.5',
  }, {
    referencePath: '/tmp/ref.wav',
    referenceText: '原文',
  }), {
    type: 'reference-sample',
    sampleRef: '/tmp/ref.wav',
    transcript: '原文',
  })
  assert.throws(() => buildLocalGenerateBody({
    family: 'omnivoice',
  }, { text: '你好', mode: 'clone', referencePath: '/tmp/ref.wav' }), /原文/)
  assert.deepEqual(buildLocalGenerateBody({
    family: 'qwen3_tts',
    variant: 'voicedesign',
  }, {
    text: '你好',
    instruction: '温暖的女声',
    language: 'zh',
  }), {
    text: '你好',
    instruction: '温暖的女声',
    language: 'zh',
  })
})

test('recorded local clone prefers an installed reference model and keeps the sample on disk', async () => {
  const installed = [
    { id: 'qwen-design', family: 'qwen3_tts', variant: 'voicedesign', state: 'ready', size: 10 },
    { id: 'omni', family: 'omnivoice', state: 'ready', size: 5 },
    { id: 'qwen-base-large', family: 'qwen3_tts', variant: 'base', state: 'ready', size: 20 },
    { id: 'qwen-base-small', family: 'qwen3_tts', variant: 'base', name: 'Qwen Base', state: 'installed', size: 8 },
    { id: 'index-missing', family: 'index_tts2', state: 'not-installed', size: 1 },
  ]
  const picked = pickInstalledCloneModel(installed)
  assert.equal(picked.id, 'qwen-base-small')
  assert.equal(localCloneNeedsTranscript(picked), false)
  assert.equal(localCloneNeedsTranscript(installed[1]), true)
  assert.equal(pickInstalledCloneModel([{ id: 'missing', family: 'qwen3_tts', variant: 'base', state: 'missing' }]), null)

  const calls = []
  const result = await registerRecordedLocalClone({
    label: '我的声音',
    dataUrl: 'data:audio/wav;base64,UklGRg==',
    model: picked,
    transcript: '白日依山尽',
  }, async (url, options) => {
    calls.push([url, JSON.parse(options.body)])
    if (url.endsWith('/reference-audio')) return response({ path: '/models/references/ref.wav' })
    return response({ status: 'ok', profile: { id: 'local-1', label: '我的声音' } }, 201)
  })
  assert.equal(result.profile.label, '我的声音')
  assert.match(calls[0][0], /\/api\/models\/reference-audio$/)
  assert.equal(calls[0][1].dataUrl, 'data:audio/wav;base64,UklGRg==')
  assert.match(calls[1][0], /\/api\/voice\/local-profile$/)
  assert.equal(calls[1][1].label, '我的声音')
  assert.equal(calls[1][1].model_id, 'qwen-base-small')
  assert.deepEqual(calls[1][1].voice_locator, {
    type: 'reference-sample',
    sampleRef: '/models/references/ref.wav',
    transcript: '白日依山尽',
  })
})

test('local reference upload and preview use the model routes', async () => {
  const calls = []
  const saved = await uploadLocalReference('data:audio/wav;base64,UklGRg==', async (url, options) => {
    calls.push([url, options])
    return response({ path: '/models/references/ref.wav' })
  })
  assert.match(calls[0][0], /\/api\/models\/reference-audio$/)
  assert.equal(saved.path, '/models/references/ref.wav')

  const audio = await generateLocalSpeech('index-2.5-q8', { text: '你好' }, async (url, options) => {
    calls.push([url, options])
    return { ok: true, status: 200, blob: async () => 'wav-bytes' }
  })
  assert.match(calls[1][0], /\/api\/models\/index-2\.5-q8\/generate$/)
  assert.equal(audio, 'wav-bytes')

  await importLocalModel({ path: '/tmp/model.gguf', acceptedLicense: true }, async (url, options) => {
    calls.push([url, JSON.parse(options.body)])
    return response({ modelId: 'index-2.5-q8' }, 202)
  })
  assert.match(calls[2][0], /\/api\/models\/import$/)
  assert.equal(calls[2][1].acceptedLicense, true)
})


test('reference transcription uses local raw recognition and reports empty or failed recognition', async () => {
  const { transcribeLocalReference } = await import('../src/local-model-api.js')
  const file = new Blob(['audio'], { type: 'audio/wav' })
  const signal = new AbortController().signal
  const text = await transcribeLocalReference(file, { signal, fetchImpl: async (url, options) => {
    assert.match(url, /dictation\/transcribe$/)
    assert.equal(options.body.get('mode'), 'raw')
    assert.equal(options.body.get('audio').name, 'reference.wav')
    assert.equal(options.signal, signal)
    return new Response(JSON.stringify({ text: ' 原始说话内容 ' }))
  } })
  assert.equal(text, '原始说话内容')
  await assert.rejects(transcribeLocalReference(file, { fetchImpl: async () => new Response('{}') }), /未识别到原文/)
  await assert.rejects(transcribeLocalReference(file, { fetchImpl: async () => new Response('{"error":"模型未安装"}', { status: 503 }) }), /模型未安装/)
})
