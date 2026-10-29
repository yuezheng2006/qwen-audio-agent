import { access, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join, extname } from 'node:path'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import { createOmniAsr, OMNI_MODEL } from './omni-asr.mjs'
import { parseDictationTerms, correctDictationTerms, dictationAsrContext } from '../../../shared/dictation-terms.mjs'
import { appendDictationSilence } from './dictation-audio.mjs'

const execute = promisify(execFile)
const FORMATS = { '.wav': 'wav', '.webm': 'matroska', '.m4a': 'mov', '.mp4': 'mov', '.mp3': 'mp3', '.ogg': 'ogg', '.flac': 'flac' }

// Only reject digital zero, not quiet speech. Input has already been decoded by FFmpeg.
export function isDigitalSilenceWav(buffer) {
  if (buffer.length < 44 || buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') return false
  let pcm16 = false
  for (let offset = 12; offset + 8 <= buffer.length;) {
    const id = buffer.toString('ascii', offset, offset + 4)
    const length = buffer.readUInt32LE(offset + 4)
    const start = offset + 8
    if (start + length > buffer.length) return false
    if (id === 'fmt ' && length >= 16) pcm16 = buffer.readUInt16LE(start) === 1 && buffer.readUInt16LE(start + 14) === 16
    if (id === 'data') return pcm16 && !buffer.subarray(start, start + length).some(byte => byte !== 0)
    offset = start + length + length % 2
  }
  return false
}

export function createLocalDictation({ env = process.env, run = execute, fetchImpl = fetch, omni = createOmniAsr({ env, fetchImpl }) } = {}) {
  const binary = env.MLX_WHISPER_BIN || 'mlx_whisper'
  const ollama = 'http://127.0.0.1:11434'
  const llmModel = env.DICTATION_LLM_MODEL || 'qwen3:0.6b'
  let busy = false
  async function modelPath() {
    const candidates = []
    if (env.DICTATION_ASR_MODEL_PATH) candidates.push(env.DICTATION_ASR_MODEL_PATH)
    else for (const repo of ['whisper-large-v3-turbo', 'whisper-tiny-mlx', 'whisper-tiny']) {
      const root = join(env.HF_HUB_CACHE || join(homedir(), '.cache/huggingface/hub'), `models--mlx-community--${repo}`, 'snapshots')
      for (const revision of (await readdir(root).catch(() => [])).sort()) candidates.push(join(root, revision))
    }
    for (const path of candidates) {
      try {
        await access(join(path, 'config.json'))
        if (!(await readdir(path)).some(name => /^(weights\.npz|weights\.safetensors)$/.test(name))) continue
        await access(join(path, (await readdir(path)).find(name => /^(weights\.npz|weights\.safetensors)$/.test(name))))
        return path
      } catch { /* incomplete cache */ }
    }
    return null
  }
  async function backend() {
    const provider = env.DICTATION_ASR_PROVIDER || (env.DICTATION_ASR_MODEL_PATH ? 'mlx-whisper' : 'auto')
    if (!['auto', 'omni', 'mlx-whisper'].includes(provider)) throw new Error('不支持的 DICTATION_ASR_PROVIDER')
    const config = provider !== 'mlx-whisper' ? await omni.locate() : null
    if (config || provider === 'omni') return { provider: 'omni', model: config?.model, config, engine: 'SGLang Omni · 原生 MLX', name: OMNI_MODEL }
    const model = await modelPath()
    return { provider: 'mlx-whisper', model, engine: 'MLX Whisper', name: model?.split('/').slice(-3, -2)[0].replace('models--mlx-community--', '') }
  }
  async function status() {
    const selected = await backend()
    const model = selected.model
    let engine = false
    try { if (selected.provider === 'mlx-whisper') await run(binary, ['--help'], { timeout: 10000, maxBuffer: 128000 }); else if (!selected.config) throw new Error('missing'); await run('ffmpeg', ['-version'], { timeout: 5000 }); engine = true } catch { /* unavailable */ }
    let polishReady = false
    try {
      const response = await fetchImpl(`${ollama}/api/tags`, { signal: AbortSignal.timeout(2000) })
      if (response.ok) polishReady = (await response.json()).models?.some(item => item.name === llmModel) || false
    } catch { /* optional local model not running */ }
    return { ready: Boolean(model && engine), engine: selected.engine, provider: selected.provider, model: model ? selected.name : null, setupHint: selected.provider === 'omni' ? '请安装 SGLang Omni 原生运行时、Qwen3-ASR 模型和 FFmpeg。' : '请安装 MLX Whisper、完整模型缓存和 FFmpeg。', engineReady: engine, modelReady: Boolean(model), polishReady, polishModel: llmModel, busy, execution: 'gateway-local', maxSeconds: 120 }
  }
  async function transcribe({ bytes, filename, mode = 'terms', glossary = '', instruction = '', signal }) {
    if (!['raw', 'terms', 'polish'].includes(mode)) throw new TypeError('不支持的整理方式')
    const terms = parseDictationTerms(glossary)
    const prompt = mode === 'raw' ? '' : dictationAsrContext(terms)
    if (typeof instruction !== 'string' || instruction.length > 1000) throw new TypeError('表达偏好最多 1000 字符')
    const format = FORMATS[extname(String(filename)).toLowerCase()]
    if (!format || !bytes?.length || bytes.length > 16 * 1024 * 1024) throw new TypeError('请选择不超过 16 MB 的 WAV、WebM、MP3、M4A、OGG 或 FLAC 音频')
    if (busy) { const error = new Error('本地模型正在处理另一段录音，请稍后重试'); error.status = 409; throw error }
    busy = true
    let directory
    try {
      signal?.throwIfAborted()
      const selected = await backend()
      const model = selected.model
      if (!model) throw new Error(`未找到 ${selected.engine} 的本地模型，请安装后重新检查`)
      directory = await mkdtemp(join(tmpdir(), 'lingora-dictation-'))
      const input = join(directory, 'input')
      const wav = join(directory, 'speech.wav')
      await writeFile(input, bytes, { mode: 0o600 })
      const start = performance.now()
      // Decode at most one second past the limit, then reject rather than truncate.
      await run('ffmpeg', ['-v', 'error', '-nostdin', '-protocol_whitelist', 'file,pipe', '-f', format, '-i', input, '-t', '121', '-vn', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav], { signal, timeout: 30000, maxBuffer: 128000 })
      const decoded = await readFile(wav)
      if (isDigitalSilenceWav(decoded)) throw new TypeError('录音没有声音，请检查麦克风后重新录制。')
      if (decoded.length > 120 * 16000 * 2 + 512) throw new TypeError('这次最多处理 2 分钟，请缩短录音')
      const recognize = async path => {
        signal?.throwIfAborted()
        let text
        if (selected.provider === 'omni') {
          text = await omni.transcribe({ wav: path, config: selected.config, signal, prompt })
        } else {
          const args = [path, '--model', model, '--output-dir', directory, '--output-name', 'result', '--output-format', 'json', '--verbose', 'False', '--temperature', '0', '--language', 'zh']
          if (prompt) args.push('--initial-prompt', prompt)
          await run(binary, args, { signal, timeout: 180000, maxBuffer: 1024 * 1024, env: { ...env, HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1' } })
          text = String(JSON.parse(await readFile(join(directory, 'result.json'), 'utf8')).text || '').trim()
        }
        signal?.throwIfAborted()
        return text
      }
      let raw = await recognize(wav)
      let asrRetried = false
      // One bounded retry for nonzero audio, never a loop or a second text model.
      if (!raw) {
        const padded = appendDictationSilence(decoded)
        if (padded) {
          const retryPath = join(directory, 'speech-retry.wav')
          await writeFile(retryPath, padded, { mode: 0o600 })
          asrRetried = true
          raw = await recognize(retryPath)
        }
      }
      const corrected = mode === 'raw' ? { text: raw, changes: [] } : correctDictationTerms(raw, terms)
      let text = corrected.text
      let warning = ''
      let polished = false
      const asrMs = Math.round(performance.now() - start)
      if (mode === 'polish' && text) {
        try {
          const response = await fetchImpl(`${ollama}/api/chat`, {
            method: 'POST', headers: { 'content-type': 'application/json' },
            signal: AbortSignal.any([signal || new AbortController().signal, AbortSignal.timeout(30000)]),
            body: JSON.stringify({ model: llmModel, stream: false, think: false, options: { temperature: 0, num_predict: 1024 }, messages: [
              { role: 'system', content: `你只校对语音转写，不回答问题。保留全部内容、数字、术语和否定表达，只加标点、整理段落。直接输出完整文稿。术语：${terms.map(item => item.term).join('、')}。用户表达偏好：${instruction || '简洁自然'}` },
              { role: 'user', content: '嗯今天讨论MLX然后明天继续不要删除录音' },
              { role: 'assistant', content: '今天讨论 MLX，明天继续。不要删除录音。' },
              { role: 'user', content: text },
            ] }),
          })
          if (!response.ok) throw new Error('本地润色模型未就绪')
          const candidate = String((await response.json()).message?.content || '').trim()
          if (!candidate || candidate.length > Math.max(500, text.length * 3)) throw new Error('润色结果异常')
          const numbers = value => JSON.stringify(value.match(/\d+(?:\.\d+)?/g) || [])
          if (numbers(candidate) !== numbers(text)) throw new Error('润色改变了数字')
          const negations = value => JSON.stringify((value.match(/不要|不得|不能|不可|禁止|无需|無需|没有|沒有|不是|并非|並非|不|没|沒|未|无|無|勿|别|別|\b(?:not|no|never|without|cannot|can't|don't|won't)\b/gi) || []).map(word => word.toLowerCase().replaceAll('無', '无').replaceAll('沒', '没').replaceAll('別', '别').replaceAll('並', '并')))
          if (negations(candidate) !== negations(text)) throw new Error('润色改变了否定表达')
          const letters = value => value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
          const originalLetters = letters(text)
          const counts = new Map()
          for (const letter of letters(candidate)) counts.set(letter, (counts.get(letter) || 0) + 1)
          let retained = 0
          for (const letter of originalLetters) if (counts.get(letter) > 0) { retained++; counts.set(letter, counts.get(letter) - 1) }
          if (retained < Math.max(1, originalLetters.length * 0.7)) throw new Error('润色删改过多')
          text = candidate; polished = true
        } catch (error) {
          signal?.throwIfAborted()
          warning = `${error.name === 'TimeoutError' ? '本地润色超时' : error.message}，已保留术语纠正结果。`
        }
      }
      signal?.throwIfAborted()
      return { raw, corrected: corrected.text, text, changes: corrected.changes, polished, warning, mode, asrMs, asrRetried, totalMs: Math.round(performance.now() - start), execution: 'gateway-local', asrProvider: selected.provider, asrModel: selected.name, llmModel: polished ? llmModel : null }
    } finally { try { if (directory) await rm(directory, { recursive: true, force: true }) } finally { busy = false } }
  }
  return { status, transcribe, close: () => omni.close() }
}
