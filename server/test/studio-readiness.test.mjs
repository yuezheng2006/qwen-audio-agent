import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { once } from 'node:events'
import { speechReadiness, studioProfileReadiness, studioReadiness, registerStudioReadinessRoutes } from '../src/app/studio-readiness.mjs'

test('studio readiness distinguishes configured speech from verified binaries without exposing secrets', async () => {
  const calls = []
  const result = await studioReadiness({ env: {}, platform: 'darwin', config: { cascade: { stt: { provider: 'dashscope', apiKey: 'private-fixture', model: 'model' }, tts: { provider: 'macos-say' } } }, run: async (command, args) => { calls.push([command, args]); return { stdout: command === '/usr/bin/say' ? 'Tingting zh_CN' : `${command} version fixture` } } })
  assert.deepEqual(result.items.slice(0, 4).map(item => item.id), ['ffmpeg', 'ffprobe', 'asr', 'tts'])
  assert.deepEqual(result.items.slice(0, 4).map(item => item.status), ['ready', 'ready', 'configured', 'configured'])
  assert.ok(result.items.slice(5).every(item => item.status === 'missing'))
  assert.equal(JSON.stringify(result).includes('private-fixture'), false)
  assert.ok(calls.every(([, args]) => args[0] === '-version' || args.join(' ') === '-v ?'))
})

test('studio speech dependency checks preserve unknown providers and distinguish local versus remote endpoints', () => {
  const local = speechReadiness({ cascade: { stt: { provider: 'faster-whisper', url: 'http://localhost:9999' }, tts: { provider: 'breeze', breezeBaseUrl: 'https://remote.example' } } })
  assert.equal(local[0].location, 'local'); assert.equal(local[1].location, 'remote')
  assert.ok(local.every(item => item.status === 'configured'))
  assert.ok(speechReadiness().every(item => item.status === 'unverified'))
  assert.equal(speechReadiness({ cascade: { stt: { provider: 'dashscope', model: 'only-name' } } })[0].status, 'missing')
})

test('OmniVoice readiness is explicit local sidecar configuration', () => {
  const items = speechReadiness({ cascade: { stt: { provider: 'dashscope', apiKey: 'key', model: 'asr' }, tts: { provider: 'omnivoice', model: 'k2-fsa/OmniVoice' } } })
  assert.equal(items[1].provider, 'omnivoice')
  assert.equal(items[1].location, 'local')
  assert.equal(items[1].status, 'configured')
  assert.match(items[1].detail, /Worker/)
})

test('studio readiness preflights OmniVoice CLI without loading model weights', async () => {
  const calls = []
  const result = await studioReadiness({
    env: { OMNIVOICE_BIN: '/opt/omnivoice-infer' },
    config: { cascade: { stt: { provider: 'dashscope', apiKey: 'key', model: 'asr' }, tts: { provider: 'omnivoice', model: 'k2-fsa/OmniVoice' } } },
    run: async (command, args) => { calls.push([command, args]); return { stdout: 'omnivoice-infer help' } },
    checkSinging: async () => ({ providers: [] }),
  })
  const item = result.items.find(entry => entry.id === 'tts')
  assert.equal(item.status, 'configured')
  assert.match(item.detail, /CLI 检查通过/)
  assert.deepEqual(calls.filter(([command]) => command === '/opt/omnivoice-infer'), [['/opt/omnivoice-infer', ['--help']]])
})

test('readiness HTTP reports missing and failed checks without running inference or leaking process errors', async t => {
  const app = express()
  registerStudioReadinessRoutes(app, { config: {}, env: {}, run: async command => { const error = new Error('private-process-content'); error.code = command === 'ffmpeg' ? 'ENOENT' : 'ETIMEDOUT'; throw error } })
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening')
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve) }))
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/studio/readiness`)
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.items[0].status, 'missing'); assert.equal(body.items[1].status, 'unverified')
  assert.equal(JSON.stringify(body).includes('private-process-content'), false)
})

test('studio readiness treats cloud music keys as configuration only and local singing as optional', async () => {
  const result = await studioReadiness({ env: {}, run: async command => ({ stdout: `${command} version fixture` }), checkSinging: async () => ({ providers: [
    { id: 'minimax-music', mode: 'generate', location: 'cloud', configured: true, reason: 'private-fixture-key' },
    { id: 'mureka', mode: 'generate', location: 'cloud', configured: false },
    { id: 'ace-step', mode: 'generate', location: 'local', configured: false, reason: '未配置本地服务' },
    { id: 'seed-vc', mode: 'convert', location: 'local', configured: false, reason: '未安装可选模型' },
  ] }) })
  const music = result.items.find(item => item.id === 'minimax-music')
  assert.equal(music.status, 'configured'); assert.equal(music.location, 'cloud')
  assert.match(music.detail, /未请求生成/)
  assert.equal(result.items.find(item => item.id === 'mureka').status, 'missing')
  assert.ok(result.items.filter(item => ['ace-step', 'seed-vc'].includes(item.id)).every(item => item.optional))
  assert.equal(JSON.stringify(result).includes('private-fixture-key'), false)
})

const voice = (provider, extra = {}) => ({ id: provider, label: provider, provider, status: 'ready', remote_voice_id: 'voice-id', target_model: 'local-model', ...extra })
test('local profiles check installed models without cloud credentials or starting inference', async () => {
  const checked = []
  const result = await studioProfileReadiness({
    config: { cascade: { localModelRuntime: { synthesize() { assert.fail('must not infer') } } } },
    profiles: [voice('local-audiocpp')],
    checkLocalModel: async id => checked.push(id),
  })
  assert.equal(result.status, 'configured')
  assert.equal(result.profiles[0].status, 'configured')
  assert.match(result.profiles[0].detail, /无需云端密钥/)
  assert.deepEqual(checked, ['local-model'])
})
test('each studio voice uses only its own provider credentials', async () => {
  const result = await studioProfileReadiness({
    config: { listenhubApiKey: 'private-listenhub', cascade: {} },
    profiles: [voice('listenhub'), voice('dashscope'), voice('local-audiocpp'), voice('unsupported')],
  })
  assert.deepEqual(result.profiles.map(x => x.status), ['configured', 'missing', 'missing', 'unverified'])
  assert.equal(JSON.stringify(result).includes('private-listenhub'), false)
  const gemini = await studioProfileReadiness({ config: { googleApiKey: 'private-gemini' }, profiles: [voice('gemini')] })
  assert.equal(gemini.profiles[0].status, 'configured')
})
test('incomplete voices and local model failures report actionable safe status', async () => {
  const config = { cascade: { localModelRuntime: { synthesize() { assert.fail('must not infer') } } } }
  for (const [code, expected] of [['model_not_installed', 'missing'], ['model_not_found', 'missing'], ['EACCES', 'unverified']]) {
    const result = await studioProfileReadiness({ config, profiles: [voice('local-audiocpp')], checkLocalModel: async () => { throw Object.assign(new Error('private-path'), { code }) } })
    assert.equal(result.profiles[0].status, expected)
    assert.equal(JSON.stringify(result).includes('private-path'), false)
  }
  const result = await studioProfileReadiness({ config, profiles: [voice('local-audiocpp', { status: 'pending' }), voice('local-audiocpp', { target_model: '' }), voice('local-audiocpp')] })
  assert.deepEqual(result.profiles.map(x => x.status), ['missing', 'missing', 'unverified'])
  const empty = await studioProfileReadiness()
  assert.equal(empty.status, 'unverified')
  assert.match(empty.detail, /先在音色库添加/)
})
test('readiness HTTP only lists authenticated owner voices and ignores query owner', async t => {
  const app = express()
  app.use((req, _res, next) => { req.identity = { ownerId: 'alice' }; next() })
  registerStudioReadinessRoutes(app, {
    config: { listenhubApiKey: 'private-key' }, env: {},
    getProfiles: owner => { assert.equal(owner, 'alice'); return [voice('listenhub', { label: 'Alice voice' })] },
    checkSinging: async () => ({ providers: [] }), run: async command => ({ stdout: `${command} version fixture` }),
  })
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening')
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve) }))
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/studio/readiness?ownerId=bob`)
  const body = await response.json()
  assert.equal(response.status, 200)
  assert.equal(body.items.find(x => x.id === 'studio-tts').profiles[0].label, 'Alice voice')
  assert.equal(JSON.stringify(body).includes('private-key'), false)
})
