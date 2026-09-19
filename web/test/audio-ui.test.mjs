import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { waveformBars } from '../src/conversation-status.js'
import {
  audioStageControls,
  barDisplayLevel,
  barLevelsFromSamples,
  connectingSequence,
  headerMicAgentState,
  headerSessionVoice,
  listeningHighlightSequence,
  sampleRms,
  visualizerState,
} from '../src/audio-ui/visualizer.js'

test('header session voice never duplicates a 3-character avatar name as text', () => {
  assert.deepEqual(headerSessionVoice({ label: '刘震云' }), {
    showAvatar: true,
    avatarName: '刘震云',
    textLabel: '',
  })
  assert.equal(headerSessionVoice({ label: '清朗中文旁白' }).textLabel, '')
  assert.equal(headerSessionVoice({ label: '清朗中文旁白' }).showAvatar, true)
  assert.equal(headerSessionVoice({ label: '自定义音色' }).showAvatar, false)
  assert.equal(headerSessionVoice({ label: '自定义音色' }).textLabel, '自定义音色')
})

test('audio stage keeps a single mic control in chrome and stop-playback only while speaking', () => {
  assert.deepEqual(audioStageControls({ outputActive: false }), {
    showInputMicButton: false,
    showStopPlayback: false,
  })
  assert.equal(audioStageControls({ outputActive: true }).showStopPlayback, true)
  assert.equal(audioStageControls({ outputActive: true, outputMuted: true }).showStopPlayback, false)
})

test('header mic maps conversation phases to ElevenLabs-style orb states', () => {
  assert.equal(headerMicAgentState('idle'), 'idle')
  assert.equal(headerMicAgentState('muted'), 'idle')
  assert.equal(headerMicAgentState('listening'), 'listening')
  assert.equal(headerMicAgentState('starting'), 'listening')
  assert.equal(headerMicAgentState('speaking'), 'talking')
  assert.equal(headerMicAgentState('thinking'), 'thinking')
  assert.equal(headerMicAgentState('processing'), 'thinking')
  assert.equal(headerMicAgentState('connecting'), 'thinking')
})

test('visualizer states and bar sequences match ElevenLabs mapping', () => {
  assert.equal(visualizerState({ active: false }), 'idle')
  assert.equal(visualizerState({ active: true, channel: 'input' }), 'listening')
  assert.equal(visualizerState({ active: true, channel: 'output' }), 'speaking')
  assert.equal(visualizerState({ active: false, processing: true }), 'thinking')
  assert.deepEqual(connectingSequence(4)[0], [0, 3])
  assert.deepEqual(listeningHighlightSequence(5)[0], [2])
})

test('audio-ui stylesheet consumes only declared tokens', () => {
  const tokens = readFileSync(new URL('../../tokens.css', import.meta.url), 'utf8')
  const css = readFileSync(new URL('../src/audio-ui/audio-ui.css', import.meta.url), 'utf8')
  const declared = new Set([...tokens.matchAll(/(--[\w-]+)\s*:/g)].map(match => match[1]))
  for (const [, name] of css.matchAll(/var\((--[\w-]+)/g)) {
    if (name === '--bar-level' || name === '--i') continue
    assert.ok(declared.has(name), name)
  }
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}/i)
})

test('bar display keeps a quiet field when idle and only grows from measured samples', () => {
  assert.equal(barDisplayLevel(0.8, { active: false, min: 0.14 }), 0.14)
  assert.equal(barDisplayLevel(0, { active: true, min: 0.14 }), 0.14)
  assert.equal(barDisplayLevel(1, { active: true, min: 0.14, max: 1 }), 1)
  assert.deepEqual(barLevelsFromSamples(null, 4), waveformBars(null, 4))
  assert.equal(sampleRms(new Float32Array(8)), 0)
  assert.ok(sampleRms([0.5, -0.5]) > 0)
})

test('conversation audio panel owns visualizers not a second mic CTA', () => {
  const panel = readFileSync(new URL('../src/ConversationAudioPanel.jsx', import.meta.url), 'utf8')
  assert.doesNotMatch(panel, /开启麦克风|关闭麦克风|onToggleMicrophone/)
  assert.match(panel, /停止播报/)
  assert.match(panel, /showStopPlayback/)
  assert.match(panel, /showLiveAvatarEntry/)
})
