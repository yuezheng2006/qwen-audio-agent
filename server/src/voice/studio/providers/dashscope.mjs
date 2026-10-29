import {
  normalizeCapabilities,
  normalizeProviderError,
  providerError,
  requireRemoteId,
  sanitizeDashScopePrefix,
} from './contract.mjs'

const ENDPOINT =
  'https://dashscope.aliyuncs.com/api/v1/services/audio/tts/customization'
// Beijing voice-design models, newest online first (checked 2026-10-21).
// https://help.aliyun.com/zh/model-studio/voice-design-user-guide
const DESIGN_MODELS = [
  'qwen-audio-3.1-tts-plus',
  'qwen-audio-3.1-tts-flash',
  'qwen-audio-3.0-tts-plus',
  'qwen-audio-3.0-tts-flash',
  'cosyvoice-v3.5-plus',
  'cosyvoice-v3.5-flash',
  'cosyvoice-v3-plus',
  'cosyvoice-v3-flash',
]
const DEFAULT_TARGET_MODEL = 'qwen-audio-3.0-tts-flash'

const CAPABILITIES = normalizeCapabilities({
  canEnroll: true,
  canImportId: true,
  needsPublicUrl: true,
})

async function readResponsePayload(response) {
  try {
    return await response.json()
  } catch {
    return null
  }
}

export function createDashScopeCloneProvider({
  apiKey = '',
  getApiKey,
  fetchImpl = globalThis.fetch,
  targetModel = DEFAULT_TARGET_MODEL,
  endpoint = ENDPOINT,
} = {}) {
  const configuredTargetModel = String(targetModel || DEFAULT_TARGET_MODEL)
  const resolveKey = () => String((typeof getApiKey === 'function' ? getApiKey() : apiKey) || '').trim()

  function normalizeError(error) {
    return normalizeProviderError(error, {
      errorCode: 'enroll_failed',
      userMessage: '音色克隆失败。',
      retryable: error?.status >= 500 || error?.name === 'TypeError',
    })
  }

  return {
    id: 'dashscope',

    capabilities() {
      return { ...CAPABILITIES, canDesign: true, designConfigured: Boolean(resolveKey()), designModel: DESIGN_MODELS[0], designModels: [...DESIGN_MODELS], sampleHints: { ...CAPABILITIES.sampleHints } }
    },

    async design({ label, description, previewText, targetModel = DESIGN_MODELS[0] }) {
      if (!DESIGN_MODELS.includes(targetModel)) throw providerError({ errorCode: 'design_model_invalid', userMessage: '请选择支持声音设计的模型。' })
      const key = resolveKey()
      if (!key) throw providerError({ errorCode: 'provider_unconfigured', userMessage: '请先配置北京地域的百炼 API Key。' })
      const response = await fetchImpl(endpoint, {
        method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        signal: AbortSignal.timeout(60000),
        body: JSON.stringify({ model: 'voice-enrollment', input: { action: 'create_voice', target_model: targetModel, voice_prompt: description, preview_text: previewText, prefix: sanitizeDashScopePrefix(label).slice(0, 10), language_hints: ['zh'] }, parameters: { sample_rate: 24000, response_format: 'wav' } }),
      })
      const payload = await readResponsePayload(response)
      if (!response.ok || !payload?.output?.voice_id) throw providerError({ errorCode: 'design_failed', userMessage: '声音设计失败，请检查百炼账户权限、地域和额度。', retryable: response.status >= 500 })
      return { remoteId: String(payload.output.voice_id), targetModel, providerPayload: { voice_prompt: description, preview_text: previewText, request_id: payload.request_id }, previewAudio: payload.output.preview_audio }
    },

    async designStatus(remoteId) {
      const key = resolveKey()
      if (!key) throw providerError({ errorCode: 'provider_unconfigured', userMessage: '请先配置百炼 API Key。' })
      const response = await fetchImpl(endpoint, {
        method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, signal: AbortSignal.timeout(15000),
        body: JSON.stringify({ model: 'voice-enrollment', input: { action: 'query_voice', voice_id: requireRemoteId(remoteId) } }),
      })
      const payload = await readResponsePayload(response)
      if (!response.ok) throw providerError({ errorCode: 'design_status_failed', userMessage: '暂时无法查询音色审核状态，请稍后重试。', retryable: true })
      if (!['OK', 'DEPLOYING', 'UNDEPLOYED'].includes(payload?.output?.status)) throw providerError({ errorCode: 'design_status_failed', userMessage: '供应商未返回有效审核状态，请稍后重试。', retryable: true })
      return payload?.output?.status
    },

    async enroll({
      label,
      sample,
      targetModel: requestedTargetModel,
    } = {}) {
      const key = resolveKey()
      if (!key) {
        throw providerError({
          errorCode: 'provider_unconfigured',
          userMessage: 'DashScope 未配置 API Key。',
        })
      }
      if (typeof fetchImpl !== 'function') {
        throw providerError({
          errorCode: 'provider_unconfigured',
          userMessage: 'DashScope 请求客户端不可用。',
        })
      }

      const model = String(requestedTargetModel || configuredTargetModel)
      const sampleUrl = sample?.kind === 'url' ? String(sample.url || '').trim() : ''
      if (!sampleUrl) {
        throw providerError({
          errorCode: 'sample_url_required',
          userMessage: 'DashScope 音色克隆需要可访问的音频 URL。',
        })
      }

      const body = {
        model: 'voice-enrollment',
        input: {
          action: 'create_voice',
          target_model: model,
          prefix: sanitizeDashScopePrefix(label),
          url: sampleUrl,
        },
      }

      let response
      try {
        response = await fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${key}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify(body),
        })
      } catch (error) {
        throw providerError({
          errorCode: 'enroll_failed',
          userMessage: '音色克隆失败。',
          retryable: true,
          cause: error,
        })
      }

      const payload = await readResponsePayload(response)
      if (!response.ok) {
        const detail = String(payload?.message || payload?.code || '').trim()
        const error = providerError({
          errorCode: 'enroll_failed',
          userMessage: detail
            ? `音色克隆失败：${detail}`
            : '音色克隆失败。',
          retryable: response.status >= 500,
        })
        error.status = response.status
        error.providerPayload = payload
        throw error
      }

      const remoteId = payload?.output?.voice || payload?.output?.voice_id
      if (!remoteId) {
        throw providerError({
          errorCode: 'enroll_failed',
          userMessage: '音色克隆失败。',
          retryable: false,
        })
      }

      return {
        remoteId: String(remoteId),
        targetModel: model,
        providerPayload: payload,
      }
    },

    async importId(input = {}) {
      const { remoteId, targetModel: requestedTargetModel } = input
      return {
        remoteId: requireRemoteId(remoteId),
        ...(Object.prototype.hasOwnProperty.call(input, 'targetModel')
          ? { targetModel: String(requestedTargetModel || '') }
          : {}),
        providerPayload: { imported: true },
      }
    },

    normalizeError,
  }
}
