import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  conversationMessageLabel,
  conversationSpeakerName,
  showConversationSpeaker,
  speakerTalksOnMessage,
  speakerTalkVars,
} from '../src/conversation-speaker.js'

test('conversation speaker only appears while the companion is talking and live avatar is off', () => {
  assert.equal(showConversationSpeaker({ chrome: 'speaking' }), true)
  assert.equal(showConversationSpeaker({ chrome: 'speaking', avatarOpen: true }), false)
  assert.equal(showConversationSpeaker({ chrome: 'listening' }), false)
  assert.equal(showConversationSpeaker({ chrome: 'thinking' }), false)
})

test('speaker talk vars clamp measured energy for the portrait ring', () => {
  assert.deepEqual(speakerTalkVars(0.42), { '--talk': '0.420' })
  assert.equal(speakerTalkVars(2)['--talk'], '1.000')
  assert.equal(speakerTalkVars(-1)['--talk'], '0.000')
  assert.equal(speakerTalkVars()['--talk'], '0.000')
})

test('speaker name uses the character, not the full clone label', () => {
  assert.equal(conversationSpeakerName({ cascade: { voiceLabel: '刘震云·北大·降噪' } }), '刘震云')
  assert.equal(conversationSpeakerName({ realtimeVoiceLabel: '峰哥' }), '峰哥')
  assert.equal(conversationSpeakerName({ cascade: { voiceLabel: '清朗中文旁白' } }), '清朗中文旁白')
  assert.equal(conversationSpeakerName({}), '')
  assert.equal(conversationSpeakerName({ cascade: { voiceLabel: '刘震云·北大·降噪' } }, '马云·降噪'), '马云')
  assert.equal(conversationSpeakerName({ cascade: { voiceLabel: '刘震云·北大·降噪' } }, '雷军'), '雷军')
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  assert.match(app, /conversationSpeakerName\(runtimeSnapshot, speakerIdentity\)/)
  assert.match(app, /onSpeakerIdentity=\{setSpeakerIdentity\}/)
})

test('assistant bubbles use the voice name, never the product name', () => {
  assert.equal(conversationMessageLabel({ role: 'user' }), '你')
  assert.equal(conversationMessageLabel({ companion: true, title: '杭州天气' }), '杭州天气')
  assert.equal(conversationMessageLabel({ role: 'assistant', speakerName: '赵本山' }), '赵本山')
  assert.equal(conversationMessageLabel({ role: 'assistant', speakerName: '聆界' }), '助手')
  assert.equal(conversationMessageLabel({ role: 'assistant', speakerName: 'Lingora' }), '助手')
  assert.equal(conversationMessageLabel({ role: 'assistant' }), '助手')
  assert.doesNotMatch(readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8'), /: '聆界'/)
})

test('voice motion attaches to the live or latest assistant turn', () => {
  assert.equal(speakerTalksOnMessage({ talking: true, live: true, messageId: 'a' }), true)
  assert.equal(speakerTalksOnMessage({ talking: true, live: false, messageId: 'a', lastAssistantId: 'a' }), true)
  assert.equal(speakerTalksOnMessage({ talking: true, live: false, messageId: 'a', lastAssistantId: 'b' }), false)
  assert.equal(speakerTalksOnMessage({ talking: false, live: true, messageId: 'a' }), false)
  const css = readFileSync(new URL('../src/conversation-workspace.css', import.meta.url), 'utf8')
  assert.match(css, /conversation-speaker-voice/)
  assert.match(css, /--color-voice-out/)
  assert.match(css, /\.messages \{[^}]*padding: var\(--space-3\)/s)
  assert.match(css, /\.conversation-speaker \{[^}]*overflow: visible/s)
  assert.doesNotMatch(css, /padding: 0 4px 4px 0/)
  assert.doesNotMatch(css, /conversation-speaker-bob/)
})
