import { parentPort, workerData } from 'node:worker_threads'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { WhisperFeatureExtractor, env } from '@huggingface/transformers'
import * as ort from 'onnxruntime-node'
import { SMART_TURN_MODEL_SHA256 } from './smart-turn-model.mjs'

env.allowRemoteModels = false
const bytes = readFileSync(workerData.modelPath)
if (createHash('sha256').update(bytes).digest('hex') !== SMART_TURN_MODEL_SHA256) throw new Error('Smart Turn model checksum mismatch')
const session = await ort.InferenceSession.create(bytes, { intraOpNumThreads: 1, interOpNumThreads: 1, executionMode: 'sequential', graphOptimizationLevel: 'all' })
const extractor = new WhisperFeatureExtractor({ feature_size: 80, sampling_rate: 16000, hop_length: 160, n_fft: 400, n_samples: 128000, nb_max_frames: 800 })
parentPort.postMessage({ ready: true })
parentPort.on('message', async ({ id, pcm }) => {
  try {
    const buffer = Buffer.from(pcm)
    const audio = new Float32Array(128000)
    const samples = Math.min(128000, Math.floor(buffer.length / 2))
    for (let i = 0; i < samples; i++) audio[128000 - samples + i] = buffer.readInt16LE(buffer.length - samples * 2 + i * 2) / 32768
    // Official inference normalizes the entire left-padded eight-second window.
    const mean = audio.reduce((sum, value) => sum + value, 0) / audio.length
    const variance = audio.reduce((sum, value) => sum + (value - mean) ** 2, 0) / audio.length
    const scale = Math.sqrt(variance + 1e-7)
    for (let i = 0; i < audio.length; i++) audio[i] = (audio[i] - mean) / scale
    const { input_features } = await extractor(audio)
    const outputs = await session.run({ input_features: new ort.Tensor('float32', input_features.data, [1, 80, 800]) })
    const probability = Number(outputs[session.outputNames[0]].data[0])
    if (!Number.isFinite(probability) || probability < 0 || probability > 1) throw new Error('Invalid Smart Turn probability')
    parentPort.postMessage({ id, probability })
  } catch (error) { parentPort.postMessage({ id, error: error.message }) }
})
