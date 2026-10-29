import { buildVoiceCapabilityManifest } from '../../../shared/voice-capability-manifest.mjs'

const CAPABILITY_IDS = new Set([
  'speech.asr',
  'speech.kws',
  'speech.vad',
  'speech.aec',
])

/**
 * Gateway-lifetime receipts for real voice-path observations.
 *
 * Receipts intentionally do not survive a restart: a previous process cannot
 * prove that the current provider, device, worker, or network path still works.
 */
export class VoiceCapabilityRuntime {
  #verification = new Map()

  constructor({ config = {}, platform = process.platform, now = () => new Date() } = {}) {
    this.config = config
    this.platform = platform
    this.now = now
  }

  record(id, { evidence, provider, model } = {}) {
    const capabilityId = String(id || '').trim()
    const safeEvidence = String(evidence || '').trim().slice(0, 240)
    if (!CAPABILITY_IDS.has(capabilityId) || !safeEvidence) return false
    const safeProvider = String(provider || (
      capabilityId === 'speech.asr' ? this.config.cascade?.stt?.provider : ''
    ) || '').trim()
    const receiptKey = capabilityId === 'speech.vad'
      ? `${capabilityId}::${safeProvider || 'unknown'}`
      : capabilityId
    if (this.#verification.has(receiptKey)) return false
    this.#verification.set(receiptKey, {
      verified: true,
      checkedAt: this.now().toISOString(),
      evidence: safeEvidence,
      provider: safeProvider || null,
      model: String(model || (
        capabilityId === 'speech.asr' ? this.config.cascade?.stt?.model : ''
      ) || '').trim() || null,
    })
    return true
  }

  verification({ activeProvider = this.config.audioProvider } = {}) {
    const result = {}
    for (const id of CAPABILITY_IDS) {
      const receipt = id === 'speech.vad'
        ? this.#verification.get(`${id}::${activeProvider || 'unknown'}`)
        : this.#verification.get(id)
      if (receipt) result[id] = receipt
    }
    return result
  }

  manifest({ activeProvider = this.config.audioProvider } = {}) {
    const verification = this.verification({ activeProvider })
    return buildVoiceCapabilityManifest({
      config: this.config,
      platform: this.platform,
      verification,
      activeProvider,
    })
  }
}
