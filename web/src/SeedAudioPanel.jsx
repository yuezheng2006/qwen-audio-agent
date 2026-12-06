import { useRef, useState } from 'react'
import { apiUrl } from './app-paths.js'
import { SEED_AUDIO_BENCHMARKS } from '../../shared/seed-audio-benchmarks.mjs'
import './seed-audio-panel.css'

function readJson(response) {
  return response.json().catch(() => ({})).then(payload => {
    if (!response.ok) throw new Error(payload.error || `请求失败（${response.status}）`)
    return payload
  })
}

export default function SeedAudioPanel({ open }) {
  const [results, setResults] = useState({})
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const requestLock = useRef(false)

  if (!open) return null

  const runCase = async item => {
    if (requestLock.current) return null
    requestLock.current = true
    setBusyId(item.id)
    setError('')
    setResults(current => ({ ...current, [item.id]: { status: 'running' } }))
    const started = performance.now()
    try {
      const response = await fetch(apiUrl('media/seed-audio'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(10 * 60 * 1000),
        body: JSON.stringify({ prompt: item.prompt, output_format: 'wav', audio_config: { sample_rate: 44100 }, watermark: true }),
      })
      const result = await readJson(response)
      const normalized = { ...result, status: 'passed', elapsed_ms: Math.round(performance.now() - started) }
      setResults(current => ({ ...current, [item.id]: normalized }))
      return normalized
    } catch (reason) {
      const failed = { status: 'failed', error: reason.message, elapsed_ms: Math.round(performance.now() - started) }
      setResults(current => ({ ...current, [item.id]: failed }))
      setError(reason.message)
      return failed
    } finally { requestLock.current = false; setBusyId('') }
  }

  const runSuite = async () => {
    if (busyId) return
    for (const item of SEED_AUDIO_BENCHMARKS) {
      const result = await runCase(item)
      if (result?.status !== 'passed') break
    }
  }

  const passed = Object.values(results).filter(result => result.status === 'passed').length

  return (
    <div className="seed-audio-panel">
      <header className="seed-audio-heading">
        <div>
          <p className="seed-audio-kicker">VOLCENGINE · SEED AUDIO 1.5</p>
          <h2>音频生成评测</h2>
          <p>基于公开评测维度设计的可复测用例：提示词遵循、多语言生成与时间轴控制。</p>
        </div>
        <button type="button" className="voice-primary-btn" disabled={Boolean(busyId)} onClick={runSuite}>
          {busyId ? '正在生成…' : `运行全部用例（${passed}/${SEED_AUDIO_BENCHMARKS.length}）`}
        </button>
      </header>
      <p className="seed-audio-cost-note">每个用例都会调用云端生成并消耗方舟额度。生成文件会保存到本机媒体输出目录。</p>
      {error && <p className="settings-error" role="alert">{error}</p>}
      <div className="seed-audio-cases">
        {SEED_AUDIO_BENCHMARKS.map(item => {
          const result = results[item.id]
          return <article className="seed-audio-case" key={item.id}>
            <header><div><span className="seed-audio-dimension">{item.dimension}</span><h3>{item.title}</h3></div>
              <button type="button" className="studio-quiet-button" disabled={Boolean(busyId)} onClick={() => runCase(item)}>
                {busyId === item.id ? '生成中…' : result?.status === 'passed' ? '重新测试' : '运行测试'}
              </button>
            </header>
            <p className="seed-audio-expected"><strong>检查点</strong> {item.expected}</p>
            {item.verifiedRun && <p className="seed-audio-baseline">已验证基线 · {item.verifiedRun.date} · 接口成功 · {item.verifiedRun.sampleRate / 1000} kHz / {item.verifiedRun.channels} 声道 / {(item.verifiedRun.durationMs / 1000).toFixed(2)} 秒 · {(item.verifiedRun.elapsedMs / 1000).toFixed(1)} 秒返回</p>}
            <details><summary>测试提示词</summary><p>{item.prompt}</p></details>
            {result?.status === 'running' && <p role="status">已提交 Seed Audio 1.5，等待同步生成结果…</p>}
            {result?.status === 'failed' && <p className="settings-error" role="alert">失败 · {result.error}</p>}
            {result?.status === 'passed' && <div className="seed-audio-result">
              <div><span className="seed-audio-pass">接口成功</span><span>{(result.elapsed_ms / 1000).toFixed(1)} 秒</span><span>{result.files?.length || 0} 条音轨</span>
                {result.usage && <span>用量已返回</span>}</div>
              {(result.files || []).map((file, index) => <section key={`${file.url}-${index}`}>
                <p>{file.description || file.name} · {(file.bytes / 1024 / 1024).toFixed(2)} MB</p>
                <audio controls preload="none" src={apiUrl(file.url)} />
                <a href={apiUrl(file.url)} download={file.name || 'seed-audio.wav'}>下载 WAV</a>
              </section>)}
              <p className="seed-audio-subjective">客观检查仅确认 API 成功和音频文件可用；台词准确度、音色自然度与混音效果请试听评分。</p>
            </div>}
          </article>
        })}
      </div>
    </div>
  )
}
