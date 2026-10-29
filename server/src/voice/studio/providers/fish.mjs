import { DEFAULT_FISH_TTS_MODEL } from '../../../../../shared/cascade-tts-plugins.mjs'
import {
  normalizeCapabilities,
  normalizeProviderError,
  providerError,
  requireRemoteId,
} from './contract.mjs'

const CAPABILITIES = normalizeCapabilities({
  canEnroll: false,
  canImportId: true,
  needsPublicUrl: true,
})

export function createFishCloneProvider({ apiKey = '', getApiKey, fetchImpl = globalThis.fetch } = {}) {
  const key = () => String((getApiKey ? getApiKey() : apiKey) || '').trim()
  const request = async (path, options = {}) => {
    if (!key()) throw providerError({ errorCode: 'provider_unconfigured', userMessage: '请先在设置中配置 Fish Audio API Key。' })
    const response = await fetchImpl(`https://api.fish.audio${path}`, { ...options, headers: { Authorization: `Bearer ${key()}`, ...options.headers }, signal: AbortSignal.timeout(60000) })
    const payload = await response.json().catch(() => null)
    if (!response.ok) throw providerError({ errorCode: 'fish_design_failed', userMessage: `Fish Audio 请求失败（${response.status}），请检查权限和额度。`, retryable: response.status >= 500 })
    return payload
  }

  return {
    id: 'fish',

    capabilities() {
      return { ...CAPABILITIES, canDesign: true, designConfigured: Boolean(key()), designModel: 'voice-design-1', designModels: ['voice-design-1'], sampleHints: { ...CAPABILITIES.sampleHints } }
    },

    async design({ description, previewText, targetModel = 'voice-design-1' }) {
      if (targetModel !== 'voice-design-1') throw providerError({ errorCode: 'design_model_invalid', userMessage: '请选择 Fish Voice Design 1。' })
      const result = await request('/v1/voice-design', { method: 'POST', headers: { 'content-type': 'application/json', model: targetModel }, body: JSON.stringify({ instruction: description, reference_text: previewText, language: /[\u3400-\u9fff]/u.test(previewText) ? 'zh' : 'en', n: 2 }) })
      const candidates = result?.candidates
      if (!Array.isArray(candidates) || !candidates.length || candidates.length > 2) throw providerError({ errorCode: 'design_failed', userMessage: 'Fish 未返回候选音色。' })
      for (const item of candidates) {
        if (typeof item.audio_base64 !== 'string' || item.audio_base64.length > 7 * 1024 * 1024 || !/^[A-Za-z0-9+/=]+$/.test(item.audio_base64)) throw providerError({ errorCode: 'design_failed', userMessage: '候选音频格式无效。' })
        const bytes = Buffer.from(item.audio_base64, 'base64')
        if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') throw providerError({ errorCode: 'design_failed', userMessage: '候选音频不是 WAV。' })
      }
      return { candidates }
    },
    async saveDesign({ candidate, label, description, previewText }) {
      const body = new FormData()
      body.set('type', 'tts'); body.set('title', label); body.set('train_mode', 'fast'); body.set('visibility', 'private')
      body.set('description', description); body.set('generate_sample', 'false')
      body.append('voices', new Blob([Buffer.from(candidate.audio_base64, 'base64')], { type: 'audio/wav' }), 'designed-voice.wav')
      body.append('texts', previewText)
      if (candidate.voice_design_signature || candidate.signature) body.append('voice_design_signatures', candidate.voice_design_signature || candidate.signature)
      const result = await request('/model', { method: 'POST', body })
      if (!result?._id) throw providerError({ errorCode: 'missing_remote_id', userMessage: 'Fish 未返回保存的音色 ID，请检查控制台后重试。' })
      return { remoteId: result._id, targetModel: DEFAULT_FISH_TTS_MODEL, providerPayload: { voice_prompt: description, preview_text: previewText, design_model: 'voice-design-1' } }
    },
    async designStatus(remoteId) {
      const result = await request(`/model/${encodeURIComponent(requireRemoteId(remoteId))}`)
      if (result?.state === 'trained') return 'OK'
      if (result?.state === 'failed') return 'UNDEPLOYED'
      if (['created', 'training'].includes(result?.state)) return 'DEPLOYING'
      throw providerError({ errorCode: 'design_status_failed', userMessage: 'Fish 未返回有效音色状态。' })
    },

    async enroll() {
      throw providerError({
        errorCode: 'enroll_unsupported',
        userMessage: 'enroll_unsupported: Fish 不支持当前音色克隆，请导入已有音色 ID。',
      })
    },

    async importId({ remoteId, targetModel } = {}) {
      return {
        remoteId: requireRemoteId(remoteId),
        ...(targetModel ? { targetModel: String(targetModel) } : {}),
        providerPayload: { imported: true },
      }
    },

    normalizeError(error) {
      return normalizeProviderError(error, {
        errorCode: 'enroll_failed',
        userMessage: 'Fish 音色操作失败。',
      })
    },
  }
}
