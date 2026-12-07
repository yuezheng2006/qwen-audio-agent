import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { CASCADE_STABLE_STT, DICTATION_STABLE_ASR, stableTranscription, transcriptionComparison } from '../../shared/transcription-stability.mjs'

test('transcription picks stay on the lanes that are already locked', () => {
  const lanes = transcriptionComparison()
  assert.deepEqual(lanes.map(item => item.id), ['cascade', 'dictation', 'file'])
  assert.equal(stableTranscription('cascade').pick, CASCADE_STABLE_STT)
  assert.equal(stableTranscription('dictation').pick, DICTATION_STABLE_ASR)
  assert.equal(stableTranscription('file').pick, 'configured')
  assert.match(stableTranscription('cascade').held, /qwen3-asr-flash-realtime 不是这条协议/)
  assert.match(stableTranscription('dictation').held, /MLX Whisper 只做兼容回退/)
  assert.match(stableTranscription('file').held, /预检通过还不等于/)
  assert.equal(lanes.some(item => item.pick === 'autosubs'), false)
})

test('transcription page shows the comparison', () => {
  const page = readFileSync(new URL('../src/TranscriptionPanel.jsx', import.meta.url), 'utf8')
  assert.match(page, /<TranscriptionComparison \/>/)
})
