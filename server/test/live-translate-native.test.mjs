import { EventEmitter } from 'node:events'
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  LIVE_TRANSLATE_ENGINES,
  isNativeLiveTranslateEngine,
  liveTranslateLanguageCode,
  resolveLiveTranslateEngine,
  resolveLiveTranslateScenario,
  speakerCaption,
} from '../../shared/live-translate.mjs'
import {
  buildLiveTranslateSessionUpdate,
  mapNativeTranslateEvent,
} from '../src/voice/translate/native.mjs'
import { LiveTranslateSession } from '../src/voice/translate/session.mjs'

test('live translate catalog names both DashScope simultaneous models', () => {
  assert.deepEqual(LIVE_TRANSLATE_ENGINES.map(item => item.id), ['qwen3.8', 'qwen3.5', 'cascade'])
  assert.equal(resolveLiveTranslateEngine('qwen3.8').model, 'qwen3.8-livetranslate-flash-realtime')
  assert.equal(resolveLiveTranslateEngine('qwen3.5').model, 'qwen3.5-livetranslate-flash-realtime')
  assert.equal(resolveLiveTranslateEngine('').id, 'cascade')
  assert.equal(isNativeLiveTranslateEngine('qwen3.8'), true)
  assert.equal(isNativeLiveTranslateEngine('cascade'), false)
  assert.equal(liveTranslateLanguageCode('zh-CN'), 'zh')
  assert.equal(liveTranslateLanguageCode('en'), 'en')
  assert.equal(liveTranslateLanguageCode('auto'), '')
})

test('live translate scenarios follow the Qwen3.8 speaker, bilingual, and term cases', () => {
  assert.deepEqual(
    ['speakers', 'bilingual', 'context'].map(id => resolveLiveTranslateScenario(id).id),
    ['speakers', 'bilingual', 'context'],
  )
  assert.equal(resolveLiveTranslateScenario('').id, 'bilingual')
  const speakers = resolveLiveTranslateScenario('speakers')
  assert.equal(speakers.engine, 'qwen3.8')
  assert.equal(speakers.clone, 'always')
  assert.equal(speakers.phrases.悟空, 'Wukong')
  const context = resolveLiveTranslateScenario('context')
  assert.equal(context.phrases.齐天大圣, 'Great Sage Equal to Heaven')
  assert.equal(speakerCaption('spk_0'), '说话人 1')
  assert.equal(speakerCaption('悟空'), '悟空')
  assert.match(speakers.demoVideo, /demo_speaker_clone_v3\.mp4$/)
  assert.match(resolveLiveTranslateScenario('bilingual').demoVideo, /demo_long_context_v3\.mp4$/)
  assert.match(context.demoVideo, /demo_visual_disambiguation_v3\.mp4$/)
  assert.equal(speakers.demoTitle, '说话人归属与音色克隆')
})

test('qwen3.8 session.update uses output_modalities and a DashScope language code', () => {
  const session = buildLiveTranslateSessionUpdate({
    engine: 'qwen3.8',
    sourceLanguage: 'en',
    targetLanguage: 'zh-CN',
    output: 'voice',
  })
  assert.deepEqual(session.output_modalities, ['text', 'audio'])
  assert.equal(session.modalities, undefined)
  assert.equal(session.translation.language, 'zh')
  assert.equal(session.voice, 'Tina')
  assert.equal(session.input_audio_transcription.language, 'en')
  assert.equal(session.input_audio_transcription.model, undefined)
})

test('qwen3.8 speakers clone each talker and context injects Journey to the West terms', () => {
  const speakers = buildLiveTranslateSessionUpdate({
    engine: 'qwen3.8',
    scenario: 'speakers',
    sourceLanguage: 'zh-CN',
    targetLanguage: 'en',
    output: 'voice',
  })
  assert.equal(speakers.enable_voice_clone, true)
  assert.equal(speakers.voice, 'default')
  assert.equal(speakers.voice_clone_options.frequency, 'always')
  assert.equal(speakers.translation.corpus.phrases.悟空, 'Wukong')

  const bilingual = buildLiveTranslateSessionUpdate({
    engine: 'qwen3.8',
    scenario: 'bilingual',
    sourceLanguage: 'en',
    targetLanguage: 'zh-CN',
    output: 'voice',
  })
  assert.equal(bilingual.enable_voice_clone, undefined)
  assert.equal(bilingual.voice, 'Tina')
  assert.equal(bilingual.translation.corpus, undefined)

  const context = buildLiveTranslateSessionUpdate({
    engine: 'qwen3.8',
    scenario: 'context',
    sourceLanguage: 'zh-CN',
    targetLanguage: 'en',
    output: 'text',
  })
  assert.equal(context.voice, undefined)
  assert.equal(context.enable_voice_clone, undefined)
  assert.equal(context.translation.corpus.phrases.齐天大圣, 'Great Sage Equal to Heaven')
})

test('qwen3.5 session.update enables ASR and switches to manual commit when tapping', () => {
  const always = buildLiveTranslateSessionUpdate({
    engine: 'qwen3.5',
    sourceLanguage: 'auto',
    targetLanguage: 'en',
    output: 'text',
    listen: 'always',
  })
  assert.deepEqual(always.modalities, ['text'])
  assert.equal(always.output_modalities, undefined)
  assert.equal(always.input_audio_transcription.model, 'qwen3-asr-flash-realtime')
  assert.equal(always.input_audio_transcription.language, undefined)
  assert.equal(always.translation.language, 'en')

  const tap = buildLiveTranslateSessionUpdate({
    engine: 'qwen3.5',
    targetLanguage: 'zh-CN',
    output: 'voice',
    listen: 'tap',
  })
  assert.equal(tap.turn_detection, null)
  assert.deepEqual(tap.modalities, ['text', 'audio'])
})

test('native events map source transcript and translation onto the frontend log protocol', () => {
  const mapper = { sourceId: '', source: '', translation: '' }
  const sourcePartial = mapNativeTranslateEvent({
    type: 'conversation.item.input_audio_transcription.delta',
    item_id: 'item_1',
    delta: 'Hello',
  }, mapper)
  assert.deepEqual(sourcePartial.find(item => item.type === 'source.partial'), {
    type: 'source.partial',
    text: 'Hello',
    side: 'source',
  })
  const sourceDone = mapNativeTranslateEvent({
    type: 'conversation.item.input_audio_transcription.completed',
    item_id: 'item_1',
    transcript: 'Hello there.',
  }, mapper)
  assert.equal(sourceDone.find(item => item.type === 'source.committed').id, 'item_1')
  assert.equal(sourceDone.find(item => item.type === 'source.committed').text, 'Hello there.')

  const withSpeaker = mapNativeTranslateEvent({
    type: 'conversation.item.input_audio_transcription.completed',
    item_id: 'item_spk',
    transcript: '大师兄，我们走吧。',
    speaker: 'spk_1',
  }, { sourceId: '', source: '', translation: '' })
  assert.equal(withSpeaker.find(item => item.type === 'source.committed').speaker, 'spk_1')

  const translated = mapNativeTranslateEvent({
    type: 'response.audio_transcript.delta',
    item_id: 'item_1',
    delta: '你好。',
  }, mapper)
  assert.deepEqual(translated.find(item => item.type === 'translation.partial'), {
    type: 'translation.partial',
    sourceId: 'item_1',
    text: '你好。',
    side: 'source',
  })
  const done = mapNativeTranslateEvent({ type: 'response.done' }, mapper)
  assert.equal(done.find(item => item.type === 'translation.committed').text, '你好。')
})

class FakeSocket extends EventEmitter {
  constructor() {
    super()
    this.readyState = 1
    this.sent = []
  }

  send(data) {
    this.sent.push(JSON.parse(String(data)))
  }

  close() {
    this.readyState = 3
    this.emit('close')
  }
}

class FakeUpstream extends EventEmitter {
  constructor() {
    super()
    this.readyState = 1
    this.sent = []
  }

  send(data) {
    this.sent.push(JSON.parse(String(data)))
  }

  close() {
    this.readyState = 3
    this.emit('close')
  }
}

function events(ws, type) {
  return ws.sent.filter(item => item.type === type)
}

test('native session forwards pcm to DashScope and returns bilingual captions', async () => {
  const ws = new FakeSocket()
  const upstream = new FakeUpstream()
  const connects = []
  const session = new LiveTranslateSession(ws, {
    cascadeConfig: { llm: {}, tts: { sampleRate: 24000 }, vad: {}, translateEchoGuardMs: 0 },
    dashscope: { apiKey: 'dash-key', baseUrl: 'wss://dashscope.example/realtime' },
    adapters: {
      createVad: () => ({ push() {}, reset() {} }),
      connectLiveTranslate: options => {
        connects.push(options)
        queueMicrotask(() => {
          upstream.emit('message', JSON.stringify({
            type: 'session.created',
            session: { model: 'qwen3.8-livetranslate-flash-realtime' },
          }))
        })
        return upstream
      },
    },
    log: () => {},
  })
  ws.emit('message', JSON.stringify({
    type: 'session.update',
    session: { engine: 'qwen3.8', sourceLanguage: 'en', targetLanguage: 'zh-CN', output: 'voice' },
  }))
  await session.work
  await new Promise(resolve => setImmediate(resolve))
  await session.work
  assert.equal(connects[0].headers.Authorization, 'Bearer dash-key')
  assert.equal(connects[0].url, 'wss://dashscope.example/realtime?model=qwen3.8-livetranslate-flash-realtime')
  assert.deepEqual(upstream.sent[0], {
    type: 'session.update',
    session: buildLiveTranslateSessionUpdate({
      engine: 'qwen3.8',
      sourceLanguage: 'en',
      targetLanguage: 'zh-CN',
      output: 'voice',
    }),
  })

  ws.emit('message', JSON.stringify({ type: 'audio.append', audio: Buffer.from([1, 0, 2, 0]).toString('base64') }))
  assert.equal(upstream.sent.at(-1).type, 'input_audio_buffer.append')

  upstream.emit('message', JSON.stringify({
    type: 'conversation.item.input_audio_transcription.completed',
    item_id: 'utt_1',
    transcript: 'Hello.',
  }))
  upstream.emit('message', JSON.stringify({
    type: 'response.audio_transcript.delta',
    item_id: 'utt_1',
    delta: '你好。',
  }))
  upstream.emit('message', JSON.stringify({
    type: 'response.audio.delta',
    delta: Buffer.from([3, 0]).toString('base64'),
  }))
  upstream.emit('message', JSON.stringify({ type: 'response.done' }))

  assert.equal(events(ws, 'source.committed')[0].text, 'Hello.')
  assert.equal(events(ws, 'translation.committed')[0].text, '你好。')
  assert.equal(events(ws, 'audio.delta')[0].sampleRate, 24000)

  const whileSpeaking = Buffer.from([9, 0, 8, 0])
  ws.emit('message', JSON.stringify({ type: 'audio.append', audio: whileSpeaking.toString('base64') }))
  const held = upstream.sent.at(-1)
  assert.equal(held.type, 'input_audio_buffer.append')
  assert.equal(Buffer.from(held.audio, 'base64').equals(Buffer.alloc(4)), true)

  await session.work
  const next = Buffer.from([5, 0, 6, 0])
  ws.emit('message', JSON.stringify({ type: 'audio.append', audio: next.toString('base64') }))
  assert.equal(upstream.sent.at(-1).audio, next.toString('base64'))
})
