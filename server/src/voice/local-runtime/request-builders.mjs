const QWEN_LANGUAGES = Object.freeze({
  zh: 'Chinese',
  en: 'English',
  ja: 'Japanese',
  ko: 'Korean',
  de: 'German',
  fr: 'French',
  ru: 'Russian',
  pt: 'Portuguese',
  es: 'Spanish',
  it: 'Italian',
})

const QWEN_SPEAKERS = new Set([
  'Vivian',
  'Serena',
  'Uncle_Fu',
  'Dylan',
  'Eric',
  'Ryan',
  'Aiden',
  'Ono_Anna',
  'Sohee',
])

const FAMILY_OPTIONS = Object.freeze({
  index_tts2: new Set([
    'text_chunk_size',
    'text_chunk_mode',
    'temperature',
    'top_p',
    'top_k',
    'repetition_penalty',
    'max_tokens',
    'interval_silence_ms',
    'do_sample',
    'num_beams',
    'length_penalty',
    'seed',
  ]),
  voxcpm2: new Set([
    'text_chunk_size',
    'text_chunk_mode',
    'max_tokens',
    'min_tokens',
    'retry_badcase',
    'retry_badcase_max_times',
    'retry_badcase_ratio_threshold',
    'voxcpm2.chunk_strategy',
    'seed',
  ]),
  omnivoice: new Set([
    'text_chunk_size',
    'text_chunk_mode',
    'num_inference_steps',
    'guidance_scale',
    'audio_chunk_duration',
    'audio_chunk_threshold',
    'duration',
    'denoise',
    'preprocess_prompt',
    'postprocess_output',
    't_shift',
    'layer_penalty_factor',
    'position_temperature',
    'class_temperature',
    'seed',
  ]),
  qwen3_tts: new Set([
    'text_chunk_size',
    'text_chunk_mode',
    'max_tokens',
    'do_sample',
    'temperature',
    'top_k',
    'top_p',
    'repetition_penalty',
    'subtalker_do_sample',
    'subtalker_temperature',
    'subtalker_top_k',
    'subtalker_top_p',
    'seed',
  ]),
})

export class LocalModelInputError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'LocalModelInputError'
    this.code = code
  }
}

function clean(value) {
  return String(value || '').trim()
}

function requiredText(value) {
  const text = clean(value)
  if (!text) throw new LocalModelInputError('text_required', '生成文本不能为空。')
  if (text.length > 12000) {
    throw new LocalModelInputError('text_too_long', '生成文本不能超过 12000 个字符。')
  }
  return text
}

function numberInRange(value, min, max, code) {
  const number = Number(value)
  if (!Number.isFinite(number) || number < min || number > max) {
    throw new LocalModelInputError(code, `参数必须位于 ${min}–${max}。`)
  }
  return number
}

function copyOptions(family, input = {}) {
  const allowed = FAMILY_OPTIONS[family]
  if (!allowed) throw new LocalModelInputError('model_family_unsupported', `不支持模型家族：${family}`)
  const output = {}
  for (const [key, value] of Object.entries(input || {})) {
    if (!allowed.has(key)) {
      throw new LocalModelInputError('option_unsupported', `${family} 不支持参数 ${key}。`)
    }
    output[key] = value
  }
  return output
}

function referencePath(input) {
  return clean(input.referenceAudio || input.voiceRef)
}

function qwenRequest(input, text, model) {
  const variant = clean(model.variant || 'base').toLowerCase()
  const options = copyOptions('qwen3_tts', input.options)
  if (input.seed !== undefined) {
    options.seed = numberInRange(input.seed, 0, 2147483647, 'seed_invalid')
  }
  const request = { text, options }
  const language = clean(input.language)
  if (language && language !== 'auto') {
    if (!QWEN_LANGUAGES[language]) {
      throw new LocalModelInputError('language_unsupported', `Qwen3-TTS 不支持语言 ${language}。`)
    }
    request.language = QWEN_LANGUAGES[language]
  }
  const instruction = clean(input.instruction || input.voiceDescription)
  if (variant === 'base') {
    const referenceAudio = referencePath(input)
    if (!referenceAudio) {
      throw new LocalModelInputError('reference_audio_required', 'Qwen3-TTS Base 需要参考音频。')
    }
    request.voice_ref = referenceAudio
    const referenceText = clean(input.referenceText)
    if (referenceText) options.reference_text = referenceText
    options.x_vector_only_mode = !referenceText
  } else if (variant === 'customvoice') {
    const speaker = clean(input.speaker) || 'Vivian'
    if (!QWEN_SPEAKERS.has(speaker)) {
      throw new LocalModelInputError('speaker_invalid', `未知 Qwen3-TTS 内置音色：${speaker}`)
    }
    options.speaker = speaker
    if (instruction) options.instruct = instruction
  } else if (variant === 'voicedesign') {
    if (!instruction) {
      throw new LocalModelInputError('voice_description_required', 'VoiceDesign 需要声音描述。')
    }
    options.instruct = instruction
  } else {
    throw new LocalModelInputError('model_variant_unsupported', `不支持 Qwen3-TTS 变体：${variant}`)
  }
  return { model: 'index', request }
}

function omniVoiceRequest(input, text) {
  const mode = clean(input.mode) || (referencePath(input) ? 'clone' : 'design')
  if (!['clone', 'design'].includes(mode)) {
    throw new LocalModelInputError('mode_invalid', `OmniVoice 不支持模式：${mode}`)
  }
  const options = copyOptions('omnivoice', input.options)
  if (input.seed !== undefined) {
    options.seed = numberInRange(input.seed, 0, 2147483647, 'seed_invalid')
  }
  if (input.speed !== undefined) {
    options.speed = numberInRange(input.speed, 0.5, 2, 'speed_invalid')
  }
  const request = { text, options }
  const language = clean(input.language)
  if (language && language !== 'auto') request.language = language
  if (mode === 'clone') {
    const referenceAudio = referencePath(input)
    const referenceText = clean(input.referenceText)
    if (!referenceAudio) {
      throw new LocalModelInputError('reference_audio_required', 'OmniVoice 克隆需要参考音频。')
    }
    if (!referenceText) {
      throw new LocalModelInputError('reference_text_required', 'OmniVoice 克隆需要参考音频原文。')
    }
    request.voice_ref = referenceAudio
    options.reference_text = referenceText
  } else {
    const instruction = clean(input.instruction || input.voiceDescription)
    if (instruction) options.instruct = instruction
  }
  return { model: 'index', request }
}

function voxCpmRequest(input, text) {
  const mode = clean(input.mode) || (referencePath(input) ? 'clone' : 'design')
  if (!['design', 'clone', 'continuation'].includes(mode)) {
    throw new LocalModelInputError('mode_invalid', `VoxCPM2 不支持模式：${mode}`)
  }
  const options = copyOptions('voxcpm2', input.options)
  options.guidance_scale = input.guidanceScale === undefined
    ? 2
    : numberInRange(input.guidanceScale, 0.5, 5, 'guidance_scale_invalid')
  options.num_inference_steps = input.inferenceSteps === undefined
    ? 10
    : numberInRange(input.inferenceSteps, 1, 50, 'inference_steps_invalid')
  if (input.seed !== undefined) {
    options.seed = numberInRange(input.seed, 0, 2147483647, 'seed_invalid')
  }
  const instruction = clean(input.instruction || input.voiceDescription)
  const request = {
    text: instruction && mode !== 'continuation' ? `(${instruction})${text}` : text,
    options,
  }
  if (mode !== 'design') {
    const referenceAudio = referencePath(input)
    if (!referenceAudio) {
      throw new LocalModelInputError('reference_audio_required', 'VoxCPM2 克隆需要参考音频。')
    }
    request.voice_ref = referenceAudio
  }
  if (mode === 'continuation') {
    const referenceText = clean(input.referenceText)
    if (!referenceText) {
      throw new LocalModelInputError('reference_text_required', 'VoxCPM2 精细克隆需要参考音频原文。')
    }
    request.reference_text = referenceText
  }
  return { model: 'index', request }
}

function indexTtsRequest(input, text, model) {
  const referenceAudio = referencePath(input)
  if (!referenceAudio) {
    throw new LocalModelInputError('reference_audio_required', 'IndexTTS 需要参考音频。')
  }
  const language = clean(input.language || 'zh')
  const supported = String(model.version || '') === '2'
    ? new Set(['zh', 'en'])
    : new Set(['zh', 'en', 'ja', 'es', 'ar'])
  if (!supported.has(language)) {
    throw new LocalModelInputError('language_unsupported', `IndexTTS ${model.version || ''} 不支持语言 ${language}。`)
  }
  const speed = input.speed === undefined ? 1 : numberInRange(input.speed, 0.5, 2, 'speed_invalid')
  const options = {
    language,
    duration_factor: 1 / speed,
    ...copyOptions('index_tts2', input.options),
  }
  if (input.seed !== undefined) {
    options.seed = numberInRange(input.seed, 0, 2147483647, 'seed_invalid')
  }
  const request = { text, voice_ref: referenceAudio, options }
  const emotion = input.emotion || null
  if (emotion) {
    const strength = emotion.strength === undefined
      ? 0.6
      : numberInRange(emotion.strength, 0, 1, 'emotion_strength_invalid')
    if (emotion.mode === 'text') {
      const emotionText = clean(emotion.text)
      options.use_emotion_text = true
      if (emotionText) options.emotion_text = emotionText
      options.emotion_alpha = strength
      options.use_random_emotion = Boolean(emotion.random)
    } else if (emotion.mode === 'reference') {
      const audio = clean(emotion.referenceAudio)
      if (!audio) {
        throw new LocalModelInputError('emotion_audio_required', '参考演绎模式需要情绪参考音频。')
      }
      request.audio = audio
      options.emotion_alpha = strength
    } else if (emotion.mode === 'vector') {
      const values = Array.isArray(emotion.vector) ? emotion.vector : []
      if (values.length !== 8) {
        throw new LocalModelInputError('emotion_vector_invalid', '情绪向量必须包含 8 个值。')
      }
      options.emotion_vector = values
        .map(value => numberInRange(value, 0, 1, 'emotion_vector_invalid'))
        .join(',')
      options.emotion_alpha = strength
      options.use_random_emotion = Boolean(emotion.random)
    } else if (emotion.mode !== 'speaker') {
      throw new LocalModelInputError('emotion_mode_invalid', `未知情绪模式：${emotion.mode}`)
    }
  }
  return { model: 'index', request }
}

export function buildAudioCppRequest(input = {}) {
  const model = input.model || {}
  const family = clean(model.family)
  const text = requiredText(input.text)
  if (family === 'qwen3_tts') return qwenRequest(input, text, model)
  if (family === 'omnivoice') return omniVoiceRequest(input, text)
  if (family === 'voxcpm2') return voxCpmRequest(input, text)
  if (family === 'index_tts2') return indexTtsRequest(input, text, model)
  throw new LocalModelInputError('model_family_unsupported', `不支持模型家族：${family || '未指定'}`)
}

