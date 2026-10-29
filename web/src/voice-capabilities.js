import { apiUrl } from './app-paths.js'

export async function readVoiceCapabilities(fetchImpl = fetch) {
  const response = await fetchImpl(apiUrl('speech/capabilities'), { cache: 'no-store' })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.error || `请求失败（${response.status}）`)
  return Array.isArray(payload.foundations) ? payload.foundations : []
}

export function voiceCapabilityStateLabel(capability = {}) {
  if (
    capability.availability === 'client-dependent'
    && (capability.state === 'verified' || capability.lifecycle?.verified === true)
  ) return '已实测 · 客户端能力'
  if (capability.availability === 'client-dependent') return '取决于客户端'
  if (capability.availability === 'inactive') {
    if (capability.state === 'verified' || capability.lifecycle?.verified === true) {
      return '已实测 · 当前未启用'
    }
    return capability.state === 'configured' || capability.lifecycle?.configured === true
      ? '已配置 · 当前未启用'
      : '当前未启用'
  }
  if (capability.state === 'verified' || capability.lifecycle?.verified === true) return '已实测'
  if (capability.state === 'configured' || capability.lifecycle?.configured === true) return '已配置 · 待实测'
  if (capability.state === 'integrated' || capability.lifecycle?.integrated === true) return '已接入 · 未配置'
  if (capability.lifecycle?.supported === true) return '支持 · 未接入'
  return '不可用'
}

export function voiceCapabilityVerificationLabel(capability = {}) {
  if (!(capability.state === 'verified' || capability.lifecycle?.verified === true)) return ''
  const parts = [
    capability.verifiedAt,
    capability.evidence,
    capability.verifiedProvider,
    capability.verifiedModel,
  ].map(value => String(value || '').trim()).filter(Boolean)
  return parts.length ? `实测证据：${parts.join(' · ')}` : ''
}
