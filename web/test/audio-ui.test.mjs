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
import {
  VOICE_GLOW_LOBE_LAYOUT,
  voiceGlowBandPoints,
  voiceGlowLobes,
  voiceGlowSweep,
} from '../src/audio-ui/voice-glow.js'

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
  const css = [
    readFileSync(new URL('../src/audio-ui/audio-ui.css', import.meta.url), 'utf8'),
    readFileSync(new URL('../src/audio-ui/voice-glow.css', import.meta.url), 'utf8'),
  ].join('\n')
  const declared = new Set([...tokens.matchAll(/(--[\w-]+)\s*:/g)].map(match => match[1]))
  for (const [, name] of css.matchAll(/var\((--[\w-]+)/g)) {
    if (name === '--bar-level' || name === '--i' || name.startsWith('--vg-')) continue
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
  assert.match(panel, /结束通话/)
  assert.match(panel, /对话记录/)
  assert.match(panel, /role="status"/)
  assert.match(panel, /showLiveAvatarEntry/)
  assert.match(panel, /VoiceGlow/)
  assert.match(panel, /maxTilt=\{0\}/)
  assert.match(panel, /name="x"/)
  assert.match(panel, /name="listLines"/)
})

test('voice glow rises with level and sweeps while thinking', () => {
  const idle = voiceGlowLobes(0, { time: 0, processing: false, count: 5 })
  const live = voiceGlowLobes(1, { time: 0, processing: false, count: 5 })
  assert.ok(live.every((lobe, index) => lobe.height >= idle[index].height))
  assert.ok(idle[2].height < 0.12)
  assert.ok(live[2].height > idle[2].height * 4)
  assert.equal(voiceGlowSweep(0, false), 0.5)
  const left = voiceGlowLobes(0.2, { time: -Math.PI / (2 * 1.6), processing: true, count: 5 })
  const right = voiceGlowLobes(0.2, { time: Math.PI / (2 * 1.6), processing: true, count: 5 })
  assert.ok(left[0].height > left[4].height)
  assert.ok(right[4].height > right[0].height)
  const glow = readFileSync(new URL('../src/audio-ui/VoiceGlow.jsx', import.meta.url), 'utf8')
  assert.match(glow, /voice-glow-bloom/)
  assert.match(glow, /voice-glow-band/)
  assert.match(glow, /voice-glow-stroke/)
  assert.match(glow, /feTurbulence/)
  const css = readFileSync(new URL('../src/audio-ui/voice-glow.css', import.meta.url), 'utf8')
  assert.match(css, /filter:\s*blur\(/)
  assert.match(css, /mask:/)
  assert.match(css, /\.voice-glow-stroke/)
  assert.doesNotMatch(css, /mix-blend-mode:\s*screen/)
  assert.ok(VOICE_GLOW_LOBE_LAYOUT[0].h > VOICE_GLOW_LOBE_LAYOUT[0].w)
  const wide = voiceGlowBandPoints(1200, 140, { sweep: 0.5, level: 0.8 })
  const mid = wide[Math.floor(wide.length / 2)]
  const edge = wide[0]
  const other = wide[wide.length - 1]
  assert.ok(edge[0] > 300)
  assert.ok(other[0] < 900)
  assert.ok(edge[1] - mid[1] > 30)
  assert.ok(Math.abs(edge[1] - other[1]) < 8)
})

test('clone studio uses Omni clone capture, not an idle call dock', () => {
  const panel = readFileSync(new URL('../src/VoiceStudioPanel.jsx', import.meta.url), 'utf8')
  assert.match(panel, /clone-capture-tips/)
  assert.match(panel, /CLONE_PAGE_SUMMARY/)
  assert.match(panel, /clone-call-orb/)
  const orb = readFileSync(new URL('../src/audio-ui/AudioOrb.jsx', import.meta.url), 'utf8')
  assert.match(orb, /cx\('audio-orb'/)
  assert.match(orb, /filter = `blur\(/)
  assert.match(orb, /clip\(\)/)
  assert.match(orb, /--color-bg-canvas|--color-bg-raised/)
  assert.match(orb, /BLOBS/)
  assert.match(orb, /globalCompositeOperation = 'lighter'/)
  assert.doesNotMatch(orb, /addColorStop\(1, ink\)/)
  assert.doesNotMatch(orb, /drawImage/)
  assert.match(orb, /setTransform\(dpr/)
  assert.match(orb, /ResizeObserver/)
  assert.match(orb, /clientWidth/)
  assert.match(panel, /aria-label=\{showOptions \? '收起选项' : '选项'\}/)
  assert.match(panel, /开始录音/)
  assert.match(panel, /试听当前样本/)
  assert.match(panel, /VoiceGlow/)
  assert.doesNotMatch(panel, /clone-call-dock/)
  assert.doesNotMatch(panel, /maxTilt=\{0\}/)
  assert.doesNotMatch(panel, /先准备 5–15 秒样本，再提取成可复用音色/)
})

test('call-stage orb and glow follow the CSS box on resize', () => {
  const cloneCss = readFileSync(new URL('../src/clone-story.css', import.meta.url), 'utf8')
  const conversationCss = readFileSync(new URL('../src/conversation-workspace.css', import.meta.url), 'utf8')
  const orbCss = readFileSync(new URL('../src/audio-ui/audio-ui.css', import.meta.url), 'utf8')
  const glowCss = readFileSync(new URL('../src/audio-ui/voice-glow.css', import.meta.url), 'utf8')
  assert.match(cloneCss, /#root \.clone-call-orb[\s\S]*clamp\(/)
  assert.match(conversationCss, /\.conversation-call-orb[\s\S]*clamp\(/)
  assert.match(cloneCss, /#root \.clone-capture-tips/)
  assert.match(cloneCss, /grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/)
  assert.match(cloneCss, /#root \.clone-call-hero[\s\S]*min-height:\s*0/)
  assert.match(cloneCss, /@media \(max-height:/)
  assert.match(orbCss, /\.audio-orb[\s\S]*min-width:\s*0/)
  assert.match(glowCss, /\.voice-glow-band[\s\S]*min-width:\s*0/)
})
