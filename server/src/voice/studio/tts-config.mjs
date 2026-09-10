/** Studio narration currently uses the DashScope adapter, independently of the conversation provider. */
export function studioTtsConfig(config = {}) {
  const current = config.cascade?.tts || {}
  const selected = current.provider === 'dashscope' ? current : {}
  return {
    provider: 'dashscope',
    apiKey: selected.apiKey || config.dashscopeApiKey || '',
    model: selected.model || 'qwen-audio-3.0-tts-flash',
    voice: selected.voice || '',
    sampleRate: selected.sampleRate || 24000,
    dashscopeWsUrl: selected.dashscopeWsUrl,
  }
}
