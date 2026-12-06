import { apiProfile, defineProviderModels } from './profile.mjs'

export const QWEN_AUDIO_LIVE_MODEL = 'qwen-audio-3.1-live'
export const QWEN_AUDIO_LIVE_FRONTEND_MODEL = 'qwen-audio-4.0-realtime-preview'
export const qwenAudioLiveModels = defineProviderModels(QWEN_AUDIO_LIVE_MODEL, {
  live: apiProfile('live', 'duplex'),
}, {
  [QWEN_AUDIO_LIVE_MODEL]: {
    label: 'Qwen Audio 3.1 Live · 全双工前台 4.0 Preview',
    api: 'live', voice: null,
  },
})
