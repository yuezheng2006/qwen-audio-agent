import { readFileSync } from 'node:fs'
import { normalizeCapabilities, normalizeProviderError, providerError, requireRemoteId } from './contract.mjs'

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/voices'
const DEFAULT_MODEL = 'gemini-3.8-flash-tts'
const CAPABILITIES = normalizeCapabilities({
  canEnroll: true, canImportId: true, needsConsent: true, dataBoundary: 'remote-explicit',
  sampleHints: { minSec: 10, maxSec: 30, formats: ['wav'] },
})

function audioPayload(sample, name) {
  if (!sample) throw providerError({ errorCode: 'sample_missing', userMessage: `${name}不能为空。` })
  if (sample.kind === 'file') return { mime_type: 'audio/wav', data: readFileSync(sample.path).toString('base64') }
  const match = String(sample.url || '').trim().match(/^data:(audio\/[a-z0-9.+-]+)(?:;[^,]*)?;base64,([a-z0-9+/=]+)$/i)
  if (match) return { mime_type: match[1], data: match[2] }
  throw providerError({ errorCode: 'sample_invalid', userMessage: `${name}必须是本地 WAV 或 base64 音频。` })
}

export function createGeminiCloneProvider({ apiKey = '', getApiKey, fetchImpl = globalThis.fetch, endpoint = ENDPOINT, targetModel = DEFAULT_MODEL } = {}) {
  const resolveKey = () => String((typeof getApiKey === 'function' ? getApiKey() : apiKey) || '').trim()
  function normalizeError(error) {
    return normalizeProviderError(error, { errorCode: 'enroll_failed', userMessage: 'Gemini 声音复制失败。', retryable: error?.status >= 500 || error?.name === 'TypeError' })
  }
  return {
    id: 'gemini',
    capabilities() { return { ...CAPABILITIES, sampleHints: { ...CAPABILITIES.sampleHints } } },
    async enroll({ label, sample, consent, targetModel: requestedTargetModel } = {}) {
      const key = resolveKey()
      if (!key) throw providerError({ errorCode: 'provider_unconfigured', userMessage: 'Gemini 未配置 API Key。' })
      if (!consent) throw providerError({ errorCode: 'consent_required', userMessage: 'Gemini 声音复制需要同一说话人的 consent 音频。' })
      const model = String(requestedTargetModel || targetModel || DEFAULT_MODEL)
      let response
      try {
        response = await fetchImpl(endpoint, {
          method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({ store: true, voice: { model, type: 'replicated', display_name: String(label || 'Gemini 复制音色').trim(), replicated: { source_audio: audioPayload(sample, '参考音频'), consent_audio: audioPayload(consent, 'Consent 音频') } } }),
        })
      } catch (error) {
        throw providerError({ errorCode: 'enroll_failed', userMessage: 'Gemini 声音复制请求失败。', retryable: true, cause: error })
      }
      const payload = await response.json().catch(() => null)
      if (!response.ok) {
        const detail = String(payload?.error?.message || payload?.message || '').trim()
        const error = providerError({ errorCode: 'enroll_failed', userMessage: detail ? `Gemini 声音复制失败：${detail}` : 'Gemini 声音复制失败。', retryable: response.status >= 500 })
        error.status = response.status
        throw error
      }
      const remoteId = payload?.id || payload?.voice?.id || payload?.key || payload?.voice?.key
      if (!remoteId) throw providerError({ errorCode: 'missing_remote_id', userMessage: 'Gemini 没有返回 voice ID。' })
      return { remoteId: String(remoteId), targetModel: model, providerPayload: payload }
    },
    async importId({ remoteId, targetModel: requestedTargetModel } = {}) {
      return { remoteId: requireRemoteId(remoteId), targetModel: String(requestedTargetModel || targetModel || DEFAULT_MODEL), providerPayload: { imported: true } }
    },
    normalizeError,
  }
}
