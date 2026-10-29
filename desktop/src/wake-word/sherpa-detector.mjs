import { createWakeWordStreamDetector } from './stream-detector.mjs'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { compileWakeWordKeywords } from './keywords.mjs'
import { DEFAULT_WAKE_WORD_PHRASES, normalizeWakeWordThreshold, normalizeWakeWordKeywordThresholds, normalizeWakeWordMaxActivePaths } from '../../../shared/wake-word-config.mjs'
import { ensureWakeWordModel, WAKE_WORD_MODEL_FILES } from './model-manager.mjs'

const require = createRequire(import.meta.url)
const engines = new Map()

function pcm16Base64ToFloat32(audio) {
  const bytes = Buffer.from(audio, 'base64')
  const sampleCount = Math.floor(bytes.length / 2)
  const samples = new Float32Array(sampleCount)
  for (let index = 0; index < sampleCount; index += 1) {
    samples[index] = bytes.readInt16LE(index * 2) / 32768
  }
  return samples
}

async function createEngine({ modelRoot, phrases, threshold, keywordThresholds, maxActivePaths }) {
  const modelDirectory = await ensureWakeWordModel(modelRoot)
  const { createKws } = require('sherpa-onnx')
  const keywords = compileWakeWordKeywords(phrases, {
    keywordThresholds,
    tokens: readFileSync(resolve(modelDirectory, WAKE_WORD_MODEL_FILES.tokens), 'utf8'),
    lexicon: readFileSync(resolve(modelDirectory, WAKE_WORD_MODEL_FILES.lexicon), 'utf8'),
  })
  const keywordSpotter = createKws({
    featConfig: { samplingRate: 16000, featureDim: 80 },
    modelConfig: {
      transducer: {
        encoder: resolve(modelDirectory, WAKE_WORD_MODEL_FILES.encoder),
        decoder: resolve(modelDirectory, WAKE_WORD_MODEL_FILES.decoder),
        joiner: resolve(modelDirectory, WAKE_WORD_MODEL_FILES.joiner),
      },
      tokens: resolve(modelDirectory, WAKE_WORD_MODEL_FILES.tokens),
      numThreads: 1,
      provider: 'cpu',
      debug: 0,
      modelingUnit: 'cjkchar',
    },
    maxActivePaths,
    numTrailingBlanks: 1,
    keywordsScore: 1.0,
    keywordsThreshold: normalizeWakeWordThreshold(threshold),
    // WASM cannot pass a host path through the native keywords_file field.
    // Supplying the verified local file as a buffer keeps keyword loading
    // independent of the WASM virtual filesystem.
    keywords: '',
    keywordsBuf: keywords,
    keywordsBufSize: Buffer.byteLength(keywords),
  })
  return keywordSpotter
}

async function engineFor(options) {
  const key = JSON.stringify([resolve(options.modelRoot), options.phrases, options.threshold, options.keywordThresholds, options.maxActivePaths])
  if (!engines.has(key)) {
    engines.set(key, createEngine(options).catch(error => {
      engines.delete(key)
      throw error
    }))
  }
  return engines.get(key)
}

export async function createSherpaWakeWordDetector({ modelRoot, phrases = DEFAULT_WAKE_WORD_PHRASES, threshold = 0.25, keywordThresholds = '', maxActivePaths = 4, dualStream = false }) {
  const keywordSpotter = await engineFor({
    modelRoot, phrases, threshold: normalizeWakeWordThreshold(threshold),
    keywordThresholds: normalizeWakeWordKeywordThresholds(keywordThresholds, phrases),
    maxActivePaths: normalizeWakeWordMaxActivePaths(maxActivePaths),
  })
  const detector = createWakeWordStreamDetector(keywordSpotter, { dualStream })
  return {
    accept(audio, sampleRate = 16000) {
      const samples = pcm16Base64ToFloat32(audio)
      return samples.length ? detector.accept(samples, sampleRate) : false
    },
    reset: detector.reset,
  }
}

export { pcm16Base64ToFloat32 }
