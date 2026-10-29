import test from 'node:test'
import assert from 'node:assert/strict'
import { SPEECH_MODEL_CATALOG } from '../src/speech-model-catalog.js'
import { selectModels } from '../src/model-selection-guide.js'

test('dialect recognition and dialect synthesis are separate selections', () => {
  const recognition = selectModels(SPEECH_MODEL_CATALOG, { scenario: 'dialect-asr' })
  assert(recognition.some(model => model.id === 'asr:qwen3'))
  assert(recognition.every(model => model.category === 'asr'))
  const synthesis = selectModels(SPEECH_MODEL_CATALOG, { scenario: 'dialect-tts' })
  assert(synthesis.some(model => model.id === 'tts:qwen3-local'))
  assert(synthesis.every(model => model.category === 'tts'))
})

test('Audio8 deployment formats are searchable variants, not duplicate models', () => {
  const all = selectModels(SPEECH_MODEL_CATALOG, { category: 'asr', query: 'Audio8/' })
  assert.equal(all.filter(model => model.category === 'asr').length, 3)
  assert.equal(all.filter(model => model.category === 'audio').length, 2)
  const ane = selectModels(SPEECH_MODEL_CATALOG, { query: '  ios ane  ' })
  assert.equal(ane.length, 1)
  assert.equal(ane[0].id, 'asr:audio8-01')
  assert.equal(ane[0].integrated, false)
})

test('scene, category and text filters intersect without promoting candidates', () => {
  assert.equal(selectModels(SPEECH_MODEL_CATALOG, { category: 'tts', scenario: 'dialect-asr' }).length, 0)
  const mlx = selectModels(SPEECH_MODEL_CATALOG, { category: 'llm', scenario: 'edge', query: 'MLX' })
  assert.equal(mlx.length, 1)
  assert.equal(mlx[0].integrated, false)
  assert(!selectModels(SPEECH_MODEL_CATALOG, { scenario: 'realtime' }).some(model => model.id === 'asr:whisper'))
})

test('voice memory and audiobook workflow do not duplicate speech models', () => {
  assert.equal(SPEECH_MODEL_CATALOG.find(model => model.id === 'memory:voicemem').category, 'memory')
  assert.equal(SPEECH_MODEL_CATALOG.find(model => model.id === 'workflow:audiobook').category, 'workflow')
  assert.equal(new Set(SPEECH_MODEL_CATALOG.map(model => model.id)).size, SPEECH_MODEL_CATALOG.length)
  for (const model of SPEECH_MODEL_CATALOG) {
    assert(model.realtime && model.deployment && model.dialect && model.limitation && model.evidence, model.id)
  }
})

test('YuE2 is listed as a local singing candidate without being promoted as integrated', () => {
  const yue = SPEECH_MODEL_CATALOG.find(model => model.id === 'music:yue2-3b')
  assert(yue)
  assert.equal(yue.category, 'music')
  assert.equal(yue.integrated, false)
  assert.equal(yue.local, true)
  assert(yue.scenarios.includes('music'))
  assert.match(yue.deployment, /24GB GPU/)
  assert.match(yue.limitation, /CC BY-NC 4.0/)
})

test('OmniVoice is listed as a local multilingual cloning candidate without promotion', () => {
  const omnivoice = SPEECH_MODEL_CATALOG.find(model => model.id === 'tts:omnivoice')
  assert(omnivoice)
  assert.equal(omnivoice.category, 'tts')
  assert.equal(omnivoice.integrated, false)
  assert.equal(omnivoice.local, true)
  assert(omnivoice.scenarios.includes('dialect-tts'))
  assert.match(omnivoice.dialect, /600\+ 语言/)
  assert.match(omnivoice.deployment, /MPS/)
  assert.match(omnivoice.limitation, /未接入/)
})

test('Nemotron diarization is explicit and not confused with ASR or voice cloning', () => {
  const diarization = selectModels(SPEECH_MODEL_CATALOG, { category: 'diarization', scenario: 'diarization' })
  assert.equal(diarization.length, 1)
  assert.equal(diarization[0].id, 'diarization:nemotron-3')
  assert.equal(diarization[0].integrated, false)
  assert.match(diarization[0].detail, /谁在什么时候说话/)
  assert.match(diarization[0].limitation, /匿名标签/)
  assert(!selectModels(SPEECH_MODEL_CATALOG, { category: 'asr' }).some(model => model.id === 'diarization:nemotron-3'))
})


test('R2T2 is a true-streaming Agent input option without becoming the default engine', () => {
  const r2t2 = SPEECH_MODEL_CATALOG.find(model => model.id === 'asr:r2t2')
  assert(r2t2)
  assert.equal(r2t2.integrated, true)
  assert.equal(r2t2.local, true)
  assert.equal(r2t2.model, 'netease-youdao/Confucius4-R2T2')
  assert(r2t2.scenarios.includes('realtime'))
  assert.match(r2t2.realtime, /已提交前缀/)
  assert.match(r2t2.deployment, /vLLM/)
  assert.match(r2t2.limitation, /不替换默认/)
  assert(selectModels(SPEECH_MODEL_CATALOG, { scenario: 'realtime' }).some(model => model.id === 'asr:r2t2'))
  assert(!selectModels(SPEECH_MODEL_CATALOG, { scenario: 'dialect-asr' }).some(model => model.id === 'asr:r2t2'))
})

test('unified audio models keep one identity across ASR and TTS filters', () => {
  const asr = selectModels(SPEECH_MODEL_CATALOG, { category: 'asr', query: 'GPA-v1.5' })
  const tts = selectModels(SPEECH_MODEL_CATALOG, { category: 'tts', query: 'GPA-v1.5' })
  assert.equal(asr.length, 1)
  assert.equal(tts.length, 1)
  assert.equal(asr[0], tts[0])
  assert.equal(asr[0].category, 'audio')
})

test('Ming-3.0 five open-weight models and Fish Audio Drama 3 are indexed across ASR, TTS, and unified audio', () => {
  const mingTts = SPEECH_MODEL_CATALOG.find(model => model.id === 'tts:ming')
  assert(mingTts)
  assert.equal(mingTts.integrated, true)
  assert.equal(mingTts.local, true)
  assert.equal(mingTts.model, 'inclusionAI/Ming-3.0-tts-0.5B')
  assert(mingTts.scenarios.includes('dialect-tts'))
  assert.match(mingTts.limitation, /0\.800%/)
  assert.match(mingTts.limitation, /1\.584%/)
  assert.match(mingTts.deployment, /Qwen2\.5-0\.5B/)
  assert.match(mingTts.deployment, /1\.3B/)

  const mingAsr = SPEECH_MODEL_CATALOG.find(model => model.id === 'asr:ming')
  assert(mingAsr)
  assert.equal(mingAsr.integrated, true)
  assert.equal(mingAsr.local, true)
  assert.equal(mingAsr.model, 'inclusionAI/Ming-3.0-asr-tiny')
  assert(mingAsr.scenarios.includes('dialect-asr'))
  assert.match(mingAsr.deployment, /8\.6B/)
  assert.match(mingAsr.limitation, /3\.55/)
  assert.doesNotMatch(mingAsr.detail, /Whisper/)
  assert.doesNotMatch(mingAsr.deployment, /约 9B/)

  const mingAudio = SPEECH_MODEL_CATALOG.find(model => model.id === 'audio:ming-3')
  assert(mingAudio)
  assert.equal(mingAudio.category, 'audio')
  assert.equal(mingAudio.integrated, false)
  assert.deepEqual(mingAudio.categories, ['asr', 'tts'])
  assert.match(mingAudio.detail, /82\.00/)
  assert.match(mingAudio.detail, /86\.74/)
  assert.doesNotMatch(mingAudio.deployment, /21GB|单卡可跑/)

  const fishCloud = SPEECH_MODEL_CATALOG.find(model => model.id === 'tts:fish')
  assert(fishCloud)
  assert.equal(fishCloud.integrated, true)
  assert.equal(fishCloud.model, 'drama-3')
  assert.match(fishCloud.limitation, /previous_takes/)

  const fishLocal = SPEECH_MODEL_CATALOG.find(model => model.id === 'tts:fish-local')
  assert(fishLocal)
  assert.match(fishLocal.detail, /35B-A3B/)
  assert.match(fishLocal.realtime, /88\.9ms/)

  const tensorfold = SPEECH_MODEL_CATALOG.find(model => model.id === 'tts:drama-tensorfold')
  assert(tensorfold)
  assert.equal(tensorfold.integrated, true)
  assert.equal(tensorfold.local, true)
  assert.equal(tensorfold.model, 'fishaudio/drama-3')
  assert.match(tensorfold.limitation, /vq_codes/)
  assert.match(tensorfold.deployment, /Apple Silicon/)

  const asrNext = SPEECH_MODEL_CATALOG.find(model => model.id === 'asr:qwen-audio-3.1-next')
  assert(asrNext)
  assert.equal(asrNext.integrated, false)
  assert.equal(asrNext.model.includes('filetrans'), false)

  const filetrans = SPEECH_MODEL_CATALOG.find(model => model.id === 'asr:qwen-audio-3.1-filetrans')
  assert(filetrans)
  assert.equal(filetrans.integrated, true)
  assert.equal(filetrans.model, 'qwen-audio-3.1-asr-flash-filetrans')

  const ttsNext = SPEECH_MODEL_CATALOG.find(model => model.id === 'tts:qwen-audio-3.1-next')
  assert(ttsNext)
  assert.equal(ttsNext.integrated, true)
  assert.equal(ttsNext.model, 'qwen-audio-3.1-tts-next')
})
