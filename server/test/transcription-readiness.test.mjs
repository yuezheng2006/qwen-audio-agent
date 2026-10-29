import test from 'node:test'
import assert from 'node:assert/strict'
import { inspectTranscriptionReadiness as inspect } from '../src/media/transcription-readiness.mjs'

test('preflight blocks missing tools and never reports inference verified', async () => {
  const result = await inspect({}, { cascade: { stt: { provider: 'dashscope', apiKey: 'secret' } }, run: async () => { throw new Error('missing') } })
  assert.equal(result.canSubmit, false)
  assert.equal(result.verifiedInference, false)
  assert.equal(JSON.stringify(result).includes('secret'), false)
})
test('preflight detects selected provider mismatch rather than routing to configured cloud', async () => {
  const result = await inspect({ provider: 'faster-whisper' }, { cascade: { stt: { provider: 'dashscope', apiKey: 'x' } }, run: async () => ({}) })
  assert.equal(result.canSubmit, false)
  assert.match(result.checks.find(x => x.id === 'engine').message, /不一致/)
})
test('autosubs cannot bypass its download consent contract', async () => {
  const options = { run: async () => ({}), inspectAutoSubsImpl: async () => ({ installed: true, message: 'installed' }) }
  assert.equal((await inspect({ provider: 'autosubs' }, options)).canSubmit, false)
  const allowed = await inspect({ provider: 'autosubs', allowModelDownload: true }, options)
  assert.equal(allowed.canSubmit, true)
  assert.equal(allowed.checks.find(x => x.id === 'download-consent').status, 'unverified')
})
test('local executable and URL checks do not download or run recognition', async () => {
  const calls = []
  const result = await inspect({ provider: 'mlx-whisper', sourceMode: 'url' }, { env: {}, run: async (command, args) => { calls.push([command, args]); return {} } })
  assert.equal(result.canSubmit, true)
  assert.deepEqual(calls, [['ffmpeg', ['-version']], ['ffprobe', ['-version']], ['yt-dlp', ['--version']], ['mlx_whisper', ['--help']]])
  assert.equal(result.checks.find(x => x.id === 'model').status, 'unverified')
})
test('invalid inputs fail closed before launching processes', async () => {
  await assert.rejects(inspect({ provider: 'arbitrary' }), /不支持/)
})
