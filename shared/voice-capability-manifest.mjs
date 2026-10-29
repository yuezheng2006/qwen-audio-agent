const STT_PROVIDERS = new Set([
  'dashscope',
  'faster-whisper',
  'firered',
  'hojo',
  'ming',
  'r2t2',
])

function clean(value) {
  return String(value || '').trim()
}

function lifecycle({ supported = true, integrated = true, configured = false, verified = false } = {}) {
  const isVerified = verified === true
  const isConfigured = configured === true || isVerified
  const isIntegrated = integrated === true || isConfigured
  return {
    supported: supported === true || isIntegrated,
    integrated: isIntegrated,
    configured: isConfigured,
    verified: isVerified,
  }
}

function lifecycleState(value, fallback = '') {
  if (value.verified) return 'verified'
  if (value.configured) return 'configured'
  if (value.integrated) return fallback || 'integrated'
  if (value.supported) return fallback || 'supported'
  return 'unavailable'
}

function capability(input) {
  const progress = lifecycle(input.lifecycle)
  return Object.freeze({
    ...input,
    lifecycle: Object.freeze(progress),
    state: lifecycleState(progress),
  })
}

function verificationFor(id, verification = {}) {
  const proof = verification?.[id] || {}
  const checkedAt = clean(proof.checkedAt)
  const evidence = clean(proof.evidence).slice(0, 240)
  const validTimestamp = checkedAt && !Number.isNaN(Date.parse(checkedAt))
  const verified = proof.verified === true && Boolean(validTimestamp && evidence)
  return {
    verified,
    verifiedAt: verified ? new Date(checkedAt).toISOString() : null,
    evidence: verified ? evidence : null,
    verifiedProvider: verified ? clean(proof.provider) || null : null,
    verifiedModel: verified ? clean(proof.model) || null : null,
  }
}

function sttConfigured(stt) {
  const provider = clean(stt.provider).toLowerCase()
  if (!STT_PROVIDERS.has(provider)) return false
  if (provider === 'dashscope') return Boolean(clean(stt.apiKey) && clean(stt.model))
  return Boolean(clean(stt.url))
}

/**
 * Canonical product-facing truth for foundational voice capabilities.
 *
 * `configured` is intentionally weaker than `verified`: configuration and
 * dependency presence never claim that real audio has crossed the complete
 * path successfully. Consumers should preserve that distinction in UI and
 * model context.
 */
export function buildVoiceCapabilityManifest({
  config = {},
  verification = {},
  activeProvider = '',
} = {}) {
  const stt = config.cascade?.stt || {}
  const sttProvider = clean(stt.provider).toLowerCase() || 'none'
  const knownSttProvider = STT_PROVIDERS.has(sttProvider)
  const voiceFrontend = clean(
    activeProvider || config.frontendMode || config.realtimeProvider || config.audioProvider,
  ).toLowerCase()
  const cascade = voiceFrontend === 'cascade'

  const asrProof = verificationFor('speech.asr', verification)
  const kwsProof = verificationFor('speech.kws', verification)
  const vadProof = verificationFor('speech.vad', verification)
  const aecProof = verificationFor('speech.aec', verification)

  const asrLifecycle = lifecycle({
    supported: true,
    integrated: knownSttProvider,
    configured: knownSttProvider && sttConfigured(stt),
    verified: asrProof.verified,
  })
  const kwsLifecycle = lifecycle({
    supported: true,
    integrated: true,
    // Wake-word preference and worker readiness live in the Desktop Client.
    // The Gateway deliberately removes those settings from its child process.
    configured: false,
    verified: kwsProof.verified,
  })
  const vadLifecycle = lifecycle({
    supported: true,
    integrated: true,
    configured: true,
    verified: vadProof.verified,
  })
  const aecLifecycle = lifecycle({
    supported: true,
    integrated: true,
    // AEC is selected by the capture client, not by the Gateway host OS.
    configured: false,
    verified: aecProof.verified,
  })

  return [
    capability({
      id: 'speech.asr',
      label: '语音转文字',
      terms: ['STT', 'ASR'],
      stage: 'input',
      provider: sttProvider,
      model: clean(stt.model) || null,
      dataBoundary: sttProvider === 'dashscope' ? 'remote-explicit' : 'local-or-sidecar',
      lifecycle: asrLifecycle,
      availability: cascade ? 'active' : 'inactive',
      verifiedAt: asrProof.verifiedAt,
      evidence: asrProof.evidence,
      verifiedProvider: asrProof.verifiedProvider,
      verifiedModel: asrProof.verifiedModel,
      summary: '把用户语音转换为可供对话、检索和工具调用使用的文本。',
      limitation: cascade
        ? '已配置不代表账号、模型、网络、方言质量或真实音频链路已经验证。'
        : '当前端到端实时通道不使用独立 ASR；这里仅表示级联链路的备用配置。',
    }),
    capability({
      id: 'speech.kws',
      label: '关键词唤醒',
      terms: ['KWS', 'Wake Word'],
      stage: 'capture',
      provider: 'sherpa-onnx',
      model: null,
      dataBoundary: 'local',
      lifecycle: kwsLifecycle,
      availability: 'client-dependent',
      verifiedAt: kwsProof.verifiedAt,
      evidence: kwsProof.evidence,
      verifiedProvider: kwsProof.verifiedProvider,
      verifiedModel: kwsProof.verifiedModel,
      summary: '桌面休眠时在本机识别自定义中英文唤醒词，支持多个词与阈值调节，命中后恢复语音会话。',
      limitation: '仅桌面客户端提供；Gateway 无法据此判断客户端是否开启、模型是否下载或 Worker 是否就绪。',
    }),
    capability({
      id: 'speech.vad',
      label: '语音活动与端点检测',
      terms: ['VAD', 'Endpointing'],
      stage: 'capture',
      provider: cascade ? (['silero', 'auto'].includes(config.cascade?.vad?.provider) ? 'silero-or-energy-vad' : 'energy-vad') : 'provider-vad',
      model: null,
      dataBoundary: 'local-or-provider',
      lifecycle: vadLifecycle,
      availability: 'active',
      verifiedAt: vadProof.verifiedAt,
      evidence: vadProof.evidence,
      verifiedProvider: vadProof.verifiedProvider,
      verifiedModel: vadProof.verifiedModel,
      summary: '判断用户何时开始和停止说话，为转写、轮次和打断提供边界。',
      limitation: '级联可使用本地 Silero，模型未就绪时回退能量检测；实际引擎以会话 vad.provider 为准。安装 Smart Turn 后可在停顿时追加本地语义轮次判断，超时回退 VAD。噪声、轻声、长停顿下的误切与漏切仍需按设备实测。',
    }),
    capability({
      id: 'speech.aec',
      label: '回声消除',
      terms: ['AEC', 'Echo Cancellation'],
      stage: 'capture',
      provider: 'client-dependent',
      model: null,
      dataBoundary: 'local',
      lifecycle: aecLifecycle,
      availability: 'client-dependent',
      verifiedAt: aecProof.verifiedAt,
      evidence: aecProof.evidence,
      verifiedProvider: aecProof.verifiedProvider,
      verifiedModel: aecProof.verifiedModel,
      summary: '降低扬声器回放被麦克风再次收录造成的回声与误打断。',
      limitation: '是否可用取决于采集客户端和平台；macOS CoreAudio 路径已接入，PortAudio 全双工路径不自带 AEC。',
    }),
  ]
}

export function voiceCapabilitySummary(capabilities = []) {
  return capabilities.map(item => ({
    id: item.id,
    label: item.label,
    terms: [...(item.terms || [])],
    state: item.state,
    availability: item.availability,
    provider: item.provider,
    configured: item.lifecycle?.configured === true,
    verified: item.lifecycle?.verified === true,
    verifiedAt: item.verifiedAt || null,
    evidence: item.evidence || null,
    verifiedProvider: item.verifiedProvider || null,
    verifiedModel: item.verifiedModel || null,
    limitation: item.limitation,
  }))
}
