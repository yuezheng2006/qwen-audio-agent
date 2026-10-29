import { apiUrl } from './app-paths.js'

const SOURCES = new Set(['modelscope', 'huggingface', 'mirror'])
const BACKENDS = new Set(['', 'metal', 'cpu', 'vulkan', 'cuda'])

export const LOCAL_MODEL_SOURCES = [
  ['modelscope', 'ModelScope'],
  ['huggingface', 'Hugging Face'],
  ['mirror', 'Hugging Face 镜像'],
]

export const LOCAL_MODEL_BACKENDS = [
  ['', '自动选择后端'],
  ['metal', 'Metal'],
  ['cpu', 'CPU'],
  ['vulkan', 'Vulkan'],
  ['cuda', 'CUDA 12.4'],
]

export const QWEN_SPEAKERS = [
  ['Vivian', 'Vivian'],
  ['Serena', 'Serena'],
  ['Uncle_Fu', 'Uncle Fu'],
  ['Dylan', 'Dylan'],
  ['Eric', 'Eric'],
  ['Ryan', 'Ryan'],
  ['Aiden', 'Aiden'],
  ['Ono_Anna', 'Ono Anna'],
  ['Sohee', 'Sohee'],
]

export const INDEX_EMOTIONS = ['喜', '怒', '哀', '惧', '厌', '低落', '惊讶', '平静']

const QWEN_LANGUAGES = [
  ['auto', '自动'],
  ['zh', '中文'],
  ['en', '英语'],
  ['ja', '日语'],
  ['ko', '韩语'],
  ['de', '德语'],
  ['fr', '法语'],
  ['ru', '俄语'],
  ['pt', '葡萄牙语'],
  ['es', '西班牙语'],
  ['it', '意大利语'],
]

const STATE_LABELS = {
  'not-installed': '未安装',
  queued: '排队中',
  downloading: '下载中',
  installing: '安装中',
  verifying: '校验中',
  repairing: '修复中',
  installed: '已安装',
  ready: '已就绪',
  running: '运行中',
  paused: '已暂停',
  failed: '失败',
  corrupt: '已损坏',
  missing: '文件缺失',
}

const FAMILY_LABELS = {
  index_tts2: 'IndexTTS',
  voxcpm2: 'VoxCPM2',
  omnivoice: 'OmniVoice',
  qwen3_tts: 'Qwen3-TTS',
}

function clean(value) {
  return String(value ?? '').trim()
}

async function json(response) {
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(payload.error || `请求失败（${response.status}）`)
    error.code = payload.error_code || 'local_model_request_failed'
    throw error
  }
  return payload
}

export async function readLocalModels(fetchImpl = fetch) {
  const payload = await json(await fetchImpl(apiUrl('models'), { cache: 'no-store' }))
  return Array.isArray(payload.models) ? payload.models : []
}

export async function mutateLocalModel(id, action, {
  body,
  fetchImpl = fetch,
} = {}) {
  const encoded = encodeURIComponent(String(id || ''))
  const paths = {
    install: [`models/${encoded}/install`, 'POST'],
    cancel: [`model-operations/${encoded}/cancel`, 'POST'],
    verify: [`models/${encoded}/verify`, 'POST'],
    repair: [`models/${encoded}/repair`, 'POST'],
    remove: [`models/${encoded}`, 'DELETE'],
    start: [`models/${encoded}/runtime/start`, 'POST'],
    stop: [`models/${encoded}/runtime/stop`, 'POST'],
  }
  const target = paths[action]
  if (!target) throw new Error(`未知本地模型操作：${action}`)
  return json(await fetchImpl(apiUrl(target[0]), {
    method: target[1],
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  }))
}

export function localModelState(model = {}) {
  return String(
    model.state
    || model.installState
    || model.install?.state
    || model.status
    || 'not-installed',
  )
}

export function localModelStateLabel(state) {
  return STATE_LABELS[state] || state || '未知'
}

export function localModelFamilyLabel(family) {
  return FAMILY_LABELS[family] || family || '本地语音'
}

export function formatModelSize(bytes) {
  const value = Number(bytes)
  if (!Number.isFinite(value) || value <= 0) return ''
  const gigabytes = value / 1024 / 1024 / 1024
  return `${gigabytes >= 10 ? gigabytes.toFixed(1) : gigabytes.toFixed(2)} GB`
}

export function localModelVoiceFields(model = {}, form = {}) {
  const family = String(model.family || '')
  const variant = String(model.variant || '').toLowerCase()
  const mode = clean(form.mode) || (family === 'omnivoice' || family === 'voxcpm2' ? 'design' : '')
  const indexLanguages = String(model.version || '') === '2'
    ? [['zh', '中文'], ['en', '英语']]
    : [['zh', '中文'], ['en', '英语'], ['ja', '日语'], ['es', '西班牙语'], ['ar', '阿拉伯语']]
  return {
    modes: family === 'omnivoice'
      ? [['design', '声音设计'], ['clone', '参考克隆']]
      : family === 'voxcpm2'
        ? [['design', '声音设计'], ['clone', '参考克隆'], ['continuation', '精细续写']]
        : null,
    speaker: family === 'qwen3_tts' && variant === 'customvoice',
    instruction: (family === 'qwen3_tts' && variant !== 'base')
      || (family === 'omnivoice' && mode === 'design')
      || (family === 'voxcpm2' && mode !== 'continuation'),
    instructionRequired: family === 'qwen3_tts' && variant === 'voicedesign',
    reference: (family === 'qwen3_tts' && variant === 'base')
      || family === 'index_tts2'
      || (family === 'omnivoice' && mode === 'clone')
      || (family === 'voxcpm2' && mode !== 'design'),
    referenceText: (family === 'qwen3_tts' && variant === 'base')
      || (family === 'omnivoice' && mode === 'clone')
      || (family === 'voxcpm2' && mode === 'continuation'),
    referenceTextRequired: (family === 'omnivoice' && mode === 'clone')
      || (family === 'voxcpm2' && mode === 'continuation'),
    languages: family === 'index_tts2'
      ? indexLanguages
      : family === 'qwen3_tts'
        ? QWEN_LANGUAGES
        : family === 'omnivoice'
          ? QWEN_LANGUAGES.slice(0, 5)
          : null,
    speed: family === 'index_tts2' || family === 'omnivoice',
    emotion: family === 'index_tts2',
    sampling: family === 'voxcpm2',
    mode,
  }
}

export function defaultLocalVoiceDraft(model = {}) {
  const fields = localModelVoiceFields(model)
  return {
    text: '你好，这是本地语音试听。',
    speaker: 'Vivian',
    instruction: '',
    language: fields.languages?.[0]?.[0] || 'zh',
    speed: '1',
    mode: fields.modes?.[0]?.[0] || 'design',
    referenceText: '',
    referencePath: '',
    referenceName: '',
    emotionMode: 'none',
    emotionText: '',
    emotionStrength: '0.6',
    emotionVector: INDEX_EMOTIONS.map(() => '0'),
    guidanceScale: '2',
    inferenceSteps: '10',
  }
}

function numberInRange(value, min, max, message) {
  const number = Number(value)
  if (!Number.isFinite(number) || number < min || number > max) {
    throw new Error(message)
  }
  return number
}

export function localVoiceIssue(model = {}, form = {}, { forProfile = false } = {}) {
  const fields = localModelVoiceFields(model, form)
  if (!forProfile && !clean(form.text)) return '请填写试听文本。'
  if (fields.speaker && !QWEN_SPEAKERS.some(([id]) => id === clean(form.speaker || 'Vivian'))) {
    return '请选择 Qwen3-TTS 内置音色。'
  }
  if (fields.reference && !clean(form.referencePath)) return '请先选择参考音频。'
  if (fields.referenceTextRequired && !clean(form.referenceText)) return '请填写参考音频原文。'
  if ((fields.instructionRequired || (forProfile && fields.instruction && !fields.speaker && !fields.reference)) && !clean(form.instruction)) {
    return '请填写声音描述。'
  }
  return ''
}

export function buildLocalInstallBody({
  source = 'modelscope',
  backend = '',
  acceptedLicense = false,
} = {}) {
  if (!acceptedLicense) throw new Error('安装前需要确认模型许可证。')
  if (!SOURCES.has(source)) throw new Error('请选择下载源。')
  if (!BACKENDS.has(backend)) throw new Error('请选择推理后端。')
  return {
    source,
    acceptedLicense: true,
    ...(backend ? { backend } : {}),
  }
}

export function buildLocalGenerateBody(model = {}, form = {}) {
  const issue = localVoiceIssue(model, form)
  if (issue) throw new Error(issue)
  const fields = localModelVoiceFields(model, form)
  const body = { text: clean(form.text) }
  if (fields.modes) body.mode = fields.mode
  if (fields.speaker) body.speaker = clean(form.speaker) || 'Vivian'
  if (fields.instruction && clean(form.instruction)) body.instruction = clean(form.instruction)
  if (fields.reference) body.referenceAudio = clean(form.referencePath)
  if (fields.referenceText && clean(form.referenceText)) body.referenceText = clean(form.referenceText)
  if (fields.languages) {
    const language = clean(form.language) || fields.languages[0][0]
    if (language !== 'auto') body.language = language
  }
  if (fields.speed && clean(form.speed)) {
    body.speed = numberInRange(form.speed, 0.5, 2, '语速需要在 0.5 到 2 之间。')
  }
  if (fields.sampling) {
    body.guidanceScale = numberInRange(form.guidanceScale || 2, 0.5, 5, '引导强度需要在 0.5 到 5 之间。')
    body.inferenceSteps = numberInRange(form.inferenceSteps || 10, 1, 50, '采样步数需要在 1 到 50 之间。')
  }
  if (fields.emotion && form.emotionMode === 'text') {
    body.emotion = {
      mode: 'text',
      text: clean(form.emotionText),
      strength: numberInRange(form.emotionStrength || 0.6, 0, 1, '情绪强度需要在 0 到 1 之间。'),
    }
  }
  if (fields.emotion && form.emotionMode === 'vector') {
    const vector = Array.isArray(form.emotionVector) ? form.emotionVector : []
    if (vector.length !== 8) throw new Error('情绪向量需要 8 个值。')
    body.emotion = {
      mode: 'vector',
      vector: vector.map(value => numberInRange(value, 0, 1, '情绪向量的每个值需要在 0 到 1 之间。')),
      strength: numberInRange(form.emotionStrength || 0.6, 0, 1, '情绪强度需要在 0 到 1 之间。'),
    }
  }
  return body
}

export function buildLocalVoiceLocator(model = {}, form = {}) {
  const issue = localVoiceIssue(model, form, { forProfile: true })
  if (issue) throw new Error(issue)
  const fields = localModelVoiceFields(model, form)
  if (fields.speaker) return { type: 'preset-speaker', speaker: clean(form.speaker) || 'Vivian' }
  if (fields.reference) {
    return {
      type: 'reference-sample',
      sampleRef: clean(form.referencePath),
      transcript: clean(form.referenceText),
    }
  }
  return { type: 'designed-voice', description: clean(form.instruction) }
}

const READY_LOCAL_STATES = new Set(['installed', 'ready', 'running'])
const CLONE_FAMILY_RANK = { qwen3_tts: 0, index_tts2: 1, omnivoice: 2, voxcpm2: 3 }

export function pickInstalledCloneModel(models = []) {
  const ready = (Array.isArray(models) ? models : []).filter(model => (
    READY_LOCAL_STATES.has(localModelState(model))
    && localModelVoiceFields(model, { mode: 'clone' }).reference
  ))
  const optionalTranscript = ready.filter(model => !localModelVoiceFields(model, { mode: 'clone' }).referenceTextRequired)
  const pool = optionalTranscript.length ? optionalTranscript : ready
  return [...pool].sort((left, right) => {
    const family = (CLONE_FAMILY_RANK[left.family] ?? 9) - (CLONE_FAMILY_RANK[right.family] ?? 9)
    if (family) return family
    const size = Number(left.size || 0) - Number(right.size || 0)
    if (size) return size
    return String(left.id).localeCompare(String(right.id))
  })[0] || null
}

export function localCloneNeedsTranscript(model) {
  return Boolean(localModelVoiceFields(model || {}, { mode: 'clone' }).referenceTextRequired)
}

export async function createLocalVoiceProfile(model, input = {}, fetchImpl = fetch) {
  if (typeof input === 'function') {
    fetchImpl = input
    input = {}
  }
  const voiceLocator = input.voiceLocator || buildLocalVoiceLocator(model, input)
  const label = clean(input.label) || `${model.name || model.label || model.id} · 本地`
  return json(await fetchImpl(apiUrl('voice/local-profile'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      label,
      model_id: model.id,
      voice_locator: voiceLocator,
    }),
  }))
}

export async function registerRecordedLocalClone({
  label,
  dataUrl,
  model,
  transcript = '',
} = {}, fetchImpl = fetch) {
  if (!model?.id) throw new Error('请先安装支持参考音频的本机语音模型。')
  const saved = await uploadLocalReference(dataUrl, fetchImpl)
  const path = clean(saved?.path)
  if (!path) throw new Error('本机没有返回参考音频路径。')
  const voiceLocator = buildLocalVoiceLocator(model, {
    mode: 'clone',
    referencePath: path,
    referenceText: transcript,
  })
  return createLocalVoiceProfile(model, {
    label,
    voiceLocator,
  }, fetchImpl)
}

export async function uploadLocalReference(dataUrl, fetchImpl = fetch) {
  return json(await fetchImpl(apiUrl('models/reference-audio'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dataUrl }),
  }))
}

export async function generateLocalSpeech(id, body, fetchImpl = fetch) {
  const response = await fetchImpl(apiUrl(`models/${encodeURIComponent(String(id || ''))}/generate`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}))
    const error = new Error(payload.error || `试听失败（${response.status}）`)
    error.code = payload.error_code || 'local_model_generate_failed'
    throw error
  }
  if (typeof response.blob === 'function') return response.blob()
  return response.arrayBuffer()
}

export async function importLocalModel({ path, acceptedLicense }, fetchImpl = fetch) {
  return json(await fetchImpl(apiUrl('models/import'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path, acceptedLicense: acceptedLicense === true }),
  }))
}

export async function pruneLocalModels(fetchImpl = fetch) {
  return json(await fetchImpl(apiUrl('models/prune'), { method: 'POST' }))
}

// Keep reference recognition local and verbatim: never run text polishing on clone prompts.
export async function transcribeLocalReference(file, { signal, fetchImpl = fetch } = {}) {
  const form = new FormData()
  form.append('audio', file, file.name || 'reference.wav')
  form.append('mode', 'raw')
  const result = await json(await fetchImpl(apiUrl('dictation/transcribe'), {
    method: 'POST', body: form, signal,
  }))
  const text = String(result.text || '').trim()
  if (!text) throw new Error('未识别到原文，请手动填写或重新识别。')
  return text
}
