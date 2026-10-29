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

// Online speech models, newest first. Voice design itself has no model field;
// the chosen id is what later synthesis must use.
// https://platform.minimax.io/docs/api-reference/speech-t2a-http
const DESIGN_MODELS = [
  'speech-2.8-hd',
  'speech-2.8-turbo',
  'speech-2.6-hd',
  'speech-2.6-turbo',
  'speech-02-hd',
  'speech-02-turbo',
]

function hexAudio(hex) {
  const clean = String(hex || '').trim()
  if (!/^[0-9a-fA-F]+$/.test(clean) || clean.length < 24 || clean.length % 2 !== 0) return null
  if (clean.length > 12 * 1024 * 1024) return null
  const bytes = Buffer.from(clean, 'hex')
  if (bytes.length < 12 || bytes.length > 6 * 1024 * 1024) return null
  const head = bytes.toString('ascii', 0, 4)
  if (head === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WAVE') {
    return { response_format: 'wav', data: bytes.toString('base64') }
  }
  const mp3 = bytes.toString('ascii', 0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
  if (mp3) return { response_format: 'mp3', data: bytes.toString('base64') }
  return null
}

export function createMinimaxCloneProvider({
  apiKey = '',
  getApiKey,
  fetchImpl = globalThis.fetch,
  baseUrl = process.env.MINIMAX_API_BASE_URL || 'https://api.minimaxi.com',
  groupId = process.env.MINIMAX_GROUP_ID || '',
} = {}) {
  const resolveKey = () => String((typeof getApiKey === 'function' ? getApiKey() : apiKey) || '').trim()
  const origin = String(baseUrl || 'https://api.minimaxi.com').replace(/\/+$/, '')
  const group = String(groupId || '').trim()

  return {
    id: 'minimax',

    capabilities() {
      return {
        ...CAPABILITIES,
        canDesign: true,
        designConfigured: Boolean(resolveKey()),
        designModel: DESIGN_MODELS[0],
        designModels: [...DESIGN_MODELS],
        sampleHints: { ...CAPABILITIES.sampleHints },
      }
    },

    async design({ description, previewText, targetModel = DESIGN_MODELS[0] }) {
      if (!DESIGN_MODELS.includes(targetModel)) {
        throw providerError({ errorCode: 'design_model_invalid', userMessage: '请选择 MiniMax 支持的合成模型。' })
      }
      const key = resolveKey()
      if (!key) throw providerError({ errorCode: 'provider_unconfigured', userMessage: '请先配置 MiniMax API Key。' })
      const query = group ? `?GroupId=${encodeURIComponent(group)}` : ''
      const response = await fetchImpl(`${origin}/v1/voice_design${query}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        signal: AbortSignal.timeout(60000),
        body: JSON.stringify({ prompt: description, preview_text: previewText }),
      })
      const payload = await response.json().catch(() => null)
      const status = payload?.base_resp?.status_code
      if (!response.ok || status !== 0 || !payload?.voice_id) {
        throw providerError({
          errorCode: 'design_failed',
          userMessage: payload?.base_resp?.status_msg
            ? `MiniMax 声音设计失败：${payload.base_resp.status_msg}`
            : 'MiniMax 声音设计失败，请检查密钥、额度和账号权限。',
          retryable: response.status >= 500,
        })
      }
      const previewAudio = hexAudio(payload.trial_audio)
      if (payload.trial_audio && !previewAudio) {
        throw providerError({ errorCode: 'design_failed', userMessage: 'MiniMax 返回的试听音频无法播放。' })
      }
      return {
        remoteId: String(payload.voice_id),
        targetModel,
        ready: true,
        providerPayload: { voice_prompt: description, preview_text: previewText },
        previewAudio,
      }
    },

    async designStatus(remoteId) {
      requireRemoteId(remoteId)
      return 'OK'
    },

    async enroll() {
      throw providerError({
        errorCode: 'enroll_unsupported',
        userMessage: 'enroll_unsupported: MiniMax 不支持当前音色克隆，请导入已有音色 ID。',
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
        userMessage: 'MiniMax 音色操作失败。',
      })
    },
  }
}
