import {
  createDashScopeCloneProvider,
} from './dashscope.mjs'
import { createFishCloneProvider } from './fish.mjs'
import {
  createListenHubCloneProvider,
} from './listenhub.mjs'
import { createMinimaxCloneProvider } from './minimax.mjs'
import { createGeminiCloneProvider } from './gemini.mjs'

export function createVoiceCloneProviders(config = {}, options = {}) {
  const fetchImpl = options.fetchImpl || config.fetchImpl

  return new Map([
    [
      'dashscope',
      createDashScopeCloneProvider({
        apiKey: config.dashscopeApiKey,
        getApiKey: config.getDashscopeApiKey,
        fetchImpl,
        targetModel: config.dashscopeTargetModel,
        endpoint: config.dashscopeEndpoint,
      }),
    ],
    [
      'fish',
      createFishCloneProvider({
        apiKey: config.fishApiKey,
        fetchImpl,
        enrollEnabled: config.fishEnrollEnabled,
      }),
    ],
    [
      'minimax',
      createMinimaxCloneProvider({
        apiKey: config.minimaxApiKey,
        fetchImpl,
        enrollEnabled: config.minimaxEnrollEnabled,
      }),
    ],
    ['listenhub', createListenHubCloneProvider()],
    ['gemini', createGeminiCloneProvider({
      apiKey: config.googleApiKey || config.geminiApiKey,
      getApiKey: () => process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY || config.googleApiKey || config.geminiApiKey,
      fetchImpl,
      targetModel: config.geminiTargetModel,
    })],
  ])
}
