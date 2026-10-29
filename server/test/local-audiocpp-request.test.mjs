import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildAudioCppRequest,
  LocalModelInputError,
} from '../src/voice/local-runtime/request-builders.mjs'

test('Qwen3 Base builds reference clone requests with x-vector fallback', () => {
  const request = buildAudioCppRequest({
    model: { family: 'qwen3_tts', variant: 'base' },
    text: '你好，世界。',
    referenceAudio: '/voices/reference.wav',
    language: 'zh',
    seed: 42,
  })

  assert.deepEqual(request, {
    model: 'index',
    request: {
      text: '你好，世界。',
      language: 'Chinese',
      voice_ref: '/voices/reference.wav',
      options: {
        seed: 42,
        x_vector_only_mode: true,
      },
    },
  })
})

test('Qwen3 variants keep custom speakers and voice design separate', () => {
  assert.deepEqual(buildAudioCppRequest({
    model: { family: 'qwen3_tts', variant: 'customvoice' },
    text: '欢迎回来。',
    instruction: '温柔、从容',
  }), {
    model: 'index',
    request: {
      text: '欢迎回来。',
      options: {
        speaker: 'Vivian',
        instruct: '温柔、从容',
      },
    },
  })

  assert.throws(() => buildAudioCppRequest({
    model: { family: 'qwen3_tts', variant: 'voicedesign' },
    text: '缺少声音描述。',
  }), error => error instanceof LocalModelInputError && error.code === 'voice_description_required')
})

test('OmniVoice clone requires matching reference text', () => {
  assert.throws(() => buildAudioCppRequest({
    model: { family: 'omnivoice' },
    mode: 'clone',
    text: '目标文本',
    referenceAudio: '/voices/reference.wav',
  }), error => error instanceof LocalModelInputError && error.code === 'reference_text_required')

  assert.deepEqual(buildAudioCppRequest({
    model: { family: 'omnivoice' },
    mode: 'clone',
    text: '目标文本',
    referenceAudio: '/voices/reference.wav',
    referenceText: '参考音频原文',
    speed: 1.1,
  }), {
    model: 'index',
    request: {
      text: '目标文本',
      voice_ref: '/voices/reference.wav',
      options: {
        reference_text: '参考音频原文',
        speed: 1.1,
      },
    },
  })
})

test('VoxCPM2 continuation preserves reference performance', () => {
  assert.deepEqual(buildAudioCppRequest({
    model: { family: 'voxcpm2' },
    mode: 'continuation',
    text: '继续讲述。',
    instruction: '这段描述不应覆盖参考演绎',
    referenceAudio: '/voices/reference.wav',
    referenceText: '参考音频原文',
  }), {
    model: 'index',
    request: {
      text: '继续讲述。',
      voice_ref: '/voices/reference.wav',
      reference_text: '参考音频原文',
      options: {
        guidance_scale: 2,
        num_inference_steps: 10,
      },
    },
  })
})

test('IndexTTS maps emotion text and bounded generation controls', () => {
  assert.deepEqual(buildAudioCppRequest({
    model: { family: 'index_tts2', version: '2.5' },
    text: '今天是个好天气。',
    referenceAudio: '/voices/reference.wav',
    language: 'zh',
    speed: 1.25,
    emotion: {
      mode: 'text',
      text: '高兴但克制',
      strength: 0.6,
    },
    options: {
      temperature: 0.8,
      top_p: 0.9,
    },
  }), {
    model: 'index',
    request: {
      text: '今天是个好天气。',
      voice_ref: '/voices/reference.wav',
      options: {
        language: 'zh',
        duration_factor: 0.8,
        temperature: 0.8,
        top_p: 0.9,
        use_emotion_text: true,
        emotion_text: '高兴但克制',
        emotion_alpha: 0.6,
        use_random_emotion: false,
      },
    },
  })
})
