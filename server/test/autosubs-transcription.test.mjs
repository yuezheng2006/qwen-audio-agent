import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAutoSubsTranscriptionAdapter, inspectAutoSubs } from '../src/media/autosubs-transcription.mjs'

async function fixture(t, code) {
  const dir = await mkdtemp(join(tmpdir(), 'autosubs-fixture-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const command = join(dir, 'autosubs')
  await writeFile(command, `#!${process.execPath}\n${code}`, { mode: 0o700 })
  return command
}
test('AutoSubs missing CLI and unverified model are explicit without downloading', async t => {
  assert.equal((await inspectAutoSubs({ command: '/missing/isolated/autosubs' })).status, 'not_installed')
  const command = await fixture(t, "console.log('AutoSubs fixture 1.0')")
  const status = await inspectAutoSubs({ command })
  assert.equal(status.installed, true)
  assert.equal(status.modelStatus, 'unverified')
  await assert.rejects(createAutoSubsTranscriptionAdapter({ command }).transcribeAligned({ audioRef: '/unused.wav' }), /明确允许/)
})
test('AutoSubs real child process preserves sentence speaker and word timestamps', async t => {
  const command = await fixture(t, `if (!process.argv.includes('--format') || !process.argv.includes('--diarize')) process.exit(2); console.log(JSON.stringify({segments:[{start:0,end:1.2,text:'你好',speaker_id:'speaker_1',words:[{word:'你好',start:0,end:1.2}]}]}))`)
  const result = await createAutoSubsTranscriptionAdapter({ command }).transcribeAligned({ audioRef: '/isolated.wav', model: 'small', language: 'zh-CN', diarize: true, allowModelDownload: true })
  assert.equal(result.segments[0].endMs, 1200)
  assert.equal(result.segments[0].speakerId, 'speaker_1')
  assert.equal(result.segments[0].words[0].word, '你好')
})
test('AutoSubs real child process cancellation and malformed output remain failures', async t => {
  const command = await fixture(t, 'setInterval(() => {}, 1000)')
  const controller = new AbortController()
  const promise = createAutoSubsTranscriptionAdapter({ command }).transcribeAligned({ audioRef: '/isolated.wav', allowModelDownload: true, signal: controller.signal })
  setTimeout(() => controller.abort(), 40)
  await assert.rejects(promise, { name: 'AbortError' })
  const malformed = await fixture(t, "console.log('invalid json')")
  await assert.rejects(createAutoSubsTranscriptionAdapter({ command: malformed }).transcribeAligned({ audioRef: '/isolated.wav', allowModelDownload: true }), /JSON 无效/)
})
