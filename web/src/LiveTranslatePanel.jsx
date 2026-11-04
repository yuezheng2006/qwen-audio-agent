import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  LIVE_TRANSLATE_ENGINES,
  LIVE_TRANSLATE_PACING_IDS,
  LIVE_TRANSLATE_SCENARIOS,
  isNativeLiveTranslateEngine,
  resolveLiveTranslateScenario,
  sourceLanguages,
  speakerCaption,
  targetLanguages,
} from '../../shared/live-translate.mjs'
import {
  CAPTURE_MICROPHONE,
  CAPTURE_SYSTEM_PLAYBACK,
  detectClientPlatform,
  isLikelyLoopbackInput,
  planSystemPlaybackCapture,
  systemPlaybackGuidance,
} from '../../shared/system-playback.mjs'
import { apiUrl } from './app-paths.js'
import { t } from './i18n.js'
import {
  pacingCaption,
  speakTranslation,
  translationLines,
  translationScript,
} from './live-translate.js'
import CapabilityAtoms from './CapabilityAtoms.jsx'
import { Button, Icon, Select, ToggleGroupItem, ToggleGroupRoot, CollapsibleRoot, CollapsibleTrigger, CollapsibleContent } from './ui/index.js'
import { useLiveTranslate } from './use-live-translate.js'
import './live-translate.css'

const PIPELINE = [
  ['mic', '麦克风'],
  ['stt', '识别'],
  ['chunker', '切句'],
  ['llm', '翻译'],
  ['tts', '朗读'],
]

const PACING_LABEL = { fast: '更快', balanced: '均衡', whole: '整句' }

function ChipGroup({ label, value, onChange, items, disabled }) {
  return (
    <div className="live-translate-field">
      <span>{label}</span>
      <ToggleGroupRoot type="single" value={value} onValueChange={next => next && onChange(next)} aria-label={label} disabled={disabled}>
        {items.map(item => (
          <ToggleGroupItem key={item.value} value={item.value} disabled={disabled}>{item.label}</ToggleGroupItem>
        ))}
      </ToggleGroupRoot>
    </div>
  )
}

export default function LiveTranslatePanel({ open }) {
  const [mode, setMode] = useState('one-way')
  const [engine, setEngine] = useState('qwen3.8')
  const [scenario, setScenario] = useState('bilingual')
  const [sourceLanguage, setSourceLanguage] = useState('en')
  const [targetLanguage, setTargetLanguage] = useState('zh-CN')
  const [pacing, setPacing] = useState('balanced')
  const [output, setOutput] = useState('voice')
  const [listen, setListen] = useState('always')
  const [speakingId, setSpeakingId] = useState('')
  const [speakError, setSpeakError] = useState('')
  const [showDemo, setShowDemo] = useState(false)
  const [showOptions, setShowOptions] = useState(false)
  const [capture, setCapture] = useState(CAPTURE_MICROPHONE)
  const [playbackDeviceId, setPlaybackDeviceId] = useState('')
  const [playbackInputs, setPlaybackInputs] = useState([])
  const [playbackReady, setPlaybackReady] = useState(false)
  const [playbackNote, setPlaybackNote] = useState('')
  const [revealingDevices, setRevealingDevices] = useState(false)
  const platform = useMemo(() => detectClientPlatform(), [])
  const audioRef = useRef(null)
  const speakTokenRef = useRef(0)
  const session = useLiveTranslate({ open })
  const live = session.status === 'live' || session.status === 'connecting'
  const preset = resolveLiveTranslateScenario(scenario)
  const log = session.log
  const lines = translationLines(log)
  const script = translationScript(log)

  const refreshPlaybackInputs = useCallback(async () => {
    const media = navigator.mediaDevices
    if (!media?.enumerateDevices) {
      setPlaybackInputs([])
      setPlaybackNote('')
      setPlaybackReady(true)
      return
    }
    try {
      const devices = await media.enumerateDevices()
      setPlaybackInputs(devices.filter(item => item.kind === 'audioinput'))
      setPlaybackNote('')
    } catch {
      setPlaybackInputs([])
      setPlaybackNote('无法读取音频设备列表。没有回环输入时不会开始播放内容转写。')
    } finally {
      setPlaybackReady(true)
    }
  }, [])

  useEffect(() => {
    if (!open || capture !== CAPTURE_SYSTEM_PLAYBACK) return undefined
    let cancelled = false
    refreshPlaybackInputs().catch(() => {
      if (!cancelled) setPlaybackNote(systemPlaybackGuidance(platform))
    })
    return () => { cancelled = true }
  }, [open, capture, platform, refreshPlaybackInputs])

  const revealPlaybackLabels = useCallback(async () => {
    const media = navigator.mediaDevices
    if (!media?.getUserMedia) {
      setPlaybackNote(systemPlaybackGuidance(platform))
      return
    }
    setRevealingDevices(true)
    try {
      const stream = await media.getUserMedia({ audio: true })
      stream.getTracks().forEach(track => track.stop())
      await refreshPlaybackInputs()
    } catch (reason) {
      setPlaybackNote(reason?.message || systemPlaybackGuidance(platform))
    } finally {
      setRevealingDevices(false)
    }
  }, [platform, refreshPlaybackInputs])

  const chooseCapture = next => {
    setCapture(next)
    if (next === CAPTURE_SYSTEM_PLAYBACK) {
      setMode('one-way')
      setListen('always')
      setOutput('text')
    }
  }

  const stopSpeak = useCallback(() => {
    speakTokenRef.current += 1
    const audio = audioRef.current
    audioRef.current = null
    if (audio) {
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
    }
    setSpeakingId('')
  }, [])

  useEffect(() => () => stopSpeak(), [stopSpeak])

  useEffect(() => {
    if (!open || session.status === 'connecting' || live) {
      stopSpeak()
      setShowDemo(false)
    }
  }, [open, session.status, live, stopSpeak])

  const speak = useCallback(async (text, id) => {
    if (speakingId === id) {
      stopSpeak()
      return
    }
    stopSpeak()
    setSpeakError('')
    const token = speakTokenRef.current
    setSpeakingId(id)
    try {
      const blob = await speakTranslation({
        text,
        fetchImpl: fetch,
        url: apiUrl('translate/speak'),
      })
      if (token !== speakTokenRef.current) return
      const href = URL.createObjectURL(blob)
      const audio = new Audio(href)
      audioRef.current = audio
      audio.onended = () => {
        URL.revokeObjectURL(href)
        if (audioRef.current === audio) {
          audioRef.current = null
          setSpeakingId('')
        }
      }
      audio.onerror = () => {
        URL.revokeObjectURL(href)
        if (audioRef.current === audio) {
          audioRef.current = null
          setSpeakingId('')
          setSpeakError(t('朗读失败'))
        }
      }
      await audio.play()
    } catch (err) {
      if (token !== speakTokenRef.current) return
      setSpeakingId('')
      setSpeakError(err?.message || t('朗读失败'))
    }
  }, [speakingId, stopSpeak])

  if (!open) return null

  const sourceOptions = sourceLanguages().map(item => ({ value: item.id, label: t(item.label) }))
  const targetOptions = targetLanguages().map(item => ({ value: item.id, label: t(item.label) }))
  const sourceLabel = sourceOptions.find(item => item.value === sourceLanguage)?.label || t('自动识别')
  const targetLabel = targetOptions.find(item => item.value === targetLanguage)?.label || t('中文')
  const applyScenario = id => {
    const next = resolveLiveTranslateScenario(id)
    setScenario(next.id)
    setEngine(next.engine)
    setMode(capture === CAPTURE_SYSTEM_PLAYBACK ? 'one-way' : next.mode)
    setListen(capture === CAPTURE_SYSTEM_PLAYBACK ? 'always' : next.listen)
    setOutput(capture === CAPTURE_SYSTEM_PLAYBACK ? 'text' : next.output)
    setSourceLanguage(next.sourceLanguage)
    setTargetLanguage(next.targetLanguage)
  }
  const swap = () => {
    if (sourceLanguage === 'auto') return
    const nextSource = targetLanguage
    setSourceLanguage(nextSource)
    setTargetLanguage(sourceLanguage)
  }
  const settings = {
    engine,
    scenario: preset.id,
    clone: preset.clone,
    phrases: preset.phrases,
    mode,
    sourceLanguage,
    targetLanguage,
    pacing,
    output,
    listen: mode === 'conversation' ? 'tap' : listen,
    capture,
    playbackDeviceId,
    platform,
  }
  const playbackPlan = capture === CAPTURE_SYSTEM_PLAYBACK
    ? (playbackReady
      ? planSystemPlaybackCapture({ devices: playbackInputs, selectedDeviceId: playbackDeviceId, platform })
      : { status: 'loading', guidance: systemPlaybackGuidance(platform) })
    : null
  const playbackBlocked = Boolean(playbackPlan && playbackPlan.status !== 'ready')
  const native = isNativeLiveTranslateEngine(engine)
  const scenarioLabel = t(preset.label)
  const engineLabel = t(LIVE_TRANSLATE_ENGINES.find(item => item.id === engine)?.label || engine)
  const outputLabel = output === 'text' ? t('只显示文字') : t('语音加字幕')
  const optionsSummary = [
    scenarioLabel,
    engineLabel,
    !native ? t(PACING_LABEL[pacing] || pacing) : '',
    outputLabel,
    mode === 'one-way' && listen === 'tap' ? t('按住说话') : '',
  ].filter(Boolean).join(' · ')

  return (
    <section className="voice-studio-body live-translate-panel">
      <header className="live-translate-heading">
        <div>
          <h2>{t('实时翻译')}</h2>
          <p>{capture === CAPTURE_SYSTEM_PLAYBACK
            ? t('转写正在播放的会议、播客或无字幕视频。只听所选回环输入，不会把麦克风当成系统声音。')
            : mode === 'conversation'
              ? t('两个人不共享一种语言时，按住各自一侧说话。')
              : t(preset.caption)}</p>
        </div>
        <div className="live-translate-modes" role="group" aria-label={t('翻译方式')}>
          <button type="button" className="live-translate-mode ui-structural-button" aria-label={t('单向听译')} aria-pressed={mode === 'one-way'} disabled={live} onClick={() => setMode('one-way')}>
            <Icon name="headphones" size={16} />
            <strong>{t('单向听译')}</strong>
          </button>
          <button type="button" className="live-translate-mode ui-structural-button" aria-label={t('双向对话')} aria-pressed={mode === 'conversation'} disabled={live} onClick={() => {
            setCapture(CAPTURE_MICROPHONE)
            setMode('conversation')
            setListen('tap')
            if (sourceLanguage === 'auto') setSourceLanguage(targetLanguage === 'zh-CN' ? 'en' : 'zh-CN')
          }}>
            <Icon name="users" size={16} />
            <strong>{t('双向对话')}</strong>
          </button>
        </div>
        {live ? (
          <Button variant="danger" onClick={session.stop}>{capture === CAPTURE_SYSTEM_PLAYBACK ? t('停止转写') : t('停止翻译')}</Button>
        ) : (
          <Button variant="primary" className="voice-primary-btn" disabled={session.status === 'connecting' || playbackBlocked} onClick={() => session.start(settings)}>
            {session.status === 'connecting' ? t('正在接通…') : capture === CAPTURE_SYSTEM_PLAYBACK ? t('开始转写') : t('开始翻译')}
          </Button>
        )}
      </header>
      <CapabilityAtoms feature="translate" />

      {session.error && <p className="settings-error" role="alert">{session.error}</p>}

      <div className="live-translate-playback">
        <ChipGroup
          label={t('音源')}
          value={capture}
          onChange={chooseCapture}
          disabled={live}
          items={[
            { value: CAPTURE_MICROPHONE, label: t('麦克风') },
            { value: CAPTURE_SYSTEM_PLAYBACK, label: t('播放内容') },
          ]}
        />
        {capture === CAPTURE_SYSTEM_PLAYBACK && (
          <>
            <p className="studio-form-hint">{t(playbackPlan?.guidance || systemPlaybackGuidance(platform))}</p>
            <p className="studio-form-hint">{t('默认只出字幕，避免朗读声被回环再次送进识别。')}</p>
            <label className="live-translate-field">
              <span>{t('回环输入')}</span>
              <select
                aria-label={t('回环输入')}
                value={playbackDeviceId}
                disabled={live}
                onChange={event => setPlaybackDeviceId(event.target.value)}
              >
                <option value="">{t('自动选择回环输入')}</option>
                {playbackInputs.map((device, index) => {
                  const name = String(device.label || '').trim() || t('输入 {index}', { index: index + 1 })
                  const label = isLikelyLoopbackInput(device) ? t('回环 · {label}', { label: name }) : name
                  return <option key={device.deviceId || index} value={device.deviceId}>{label}</option>
                })}
              </select>
            </label>
            {playbackPlan?.status === 'ready' && playbackPlan.explicit && !playbackPlan.loopback && (
              <p className="studio-form-hint" role="status">{t('所选设备名称不像回环输入。开始后只听这个输入。')}</p>
            )}
            {playbackPlan?.status === 'choose' && (
              <p role="status">{t('有多个回环输入，请先选定一个再开始播放内容转写。')}</p>
            )}
            {playbackPlan?.status === 'needs-labels' && (
              <Button variant="quiet" disabled={revealingDevices} onClick={revealPlaybackLabels}>
                {revealingDevices ? t('正在检查输入设备…') : t('读取设备名称')}
              </Button>
            )}
            {playbackPlan?.status === 'loading' && <p role="status">{t('正在检查输入设备…')}</p>}
            {playbackNote && <p className="settings-error" role="alert">{t(playbackNote)}</p>}
          </>
        )}
      </div>

      <CollapsibleRoot className="live-translate-setup" open={showOptions} onOpenChange={setShowOptions}>
        <div className="live-translate-setup-primary">
          <div className="live-translate-languages">
            <label className="live-translate-field">
              <span>{t('源语言')}</span>
              <Select aria-label={t('源语言')} value={sourceLanguage} disabled={live} onValueChange={setSourceLanguage} options={sourceOptions} />
            </label>
            <button type="button" className="ui-button--icon" aria-label={t('交换语言')} disabled={live || sourceLanguage === 'auto'} onClick={swap}>
              <Icon name="refresh" size={16} />
            </button>
            <label className="live-translate-field">
              <span>{t('目标语言')}</span>
              <Select aria-label={t('目标语言')} value={targetLanguage} disabled={live} onValueChange={setTargetLanguage} options={targetOptions} />
            </label>
          </div>
          {!showOptions && <p className="live-translate-options-summary">{optionsSummary}</p>}
          <CollapsibleTrigger className="live-translate-options-toggle ui-structural-button" aria-expanded={showOptions} aria-label={showOptions ? t('收起选项') : t('选项')}>
            <span>{showOptions ? t('收起选项') : t('选项')}</span>
            <Icon name={showOptions ? 'caretUp' : 'caretDown'} size={14} />
          </CollapsibleTrigger>
        </div>
        <CollapsibleContent className="live-translate-options">
          <ChipGroup
            label={t('翻译场景')}
            value={scenario}
            onChange={applyScenario}
            disabled={live}
            items={LIVE_TRANSLATE_SCENARIOS.map(item => ({ value: item.id, label: t(item.label) }))}
          />
          <ChipGroup
            label={t('同传模型')}
            value={engine}
            onChange={setEngine}
            disabled={live}
            items={LIVE_TRANSLATE_ENGINES.map(item => ({ value: item.id, label: t(item.label) }))}
          />
          {!native && (
            <ChipGroup
              label={t('语速')}
              value={pacing}
              onChange={setPacing}
              disabled={live}
              items={LIVE_TRANSLATE_PACING_IDS.map(id => ({ value: id, label: t(PACING_LABEL[id]) }))}
            />
          )}
          <ChipGroup
            label={t('输出')}
            value={output}
            onChange={setOutput}
            disabled={live}
            items={[{ value: 'voice', label: t('语音加字幕') }, { value: 'text', label: t('只显示文字') }]}
          />
          {mode === 'one-way' && (
            <ChipGroup
              label={t('收音')}
              value={listen}
              onChange={setListen}
              disabled={live}
              items={[{ value: 'always', label: t('一直听') }, { value: 'tap', label: t('按住说话') }]}
            />
          )}
        </CollapsibleContent>
      </CollapsibleRoot>

      <div className="live-translate-meta">
        <ol className="live-translate-pipeline" aria-label={t('翻译管线')}>
          {PIPELINE.map(([id, label], index) => {
            const step = capture === CAPTURE_SYSTEM_PLAYBACK && id === 'mic' ? '播放内容' : label
            return (
              <li key={id} data-active={log.pipeline === id || (!live && id === 'mic') ? 'true' : undefined}>
                {index > 0 && <span aria-hidden="true">→</span>}
                <strong>{t(step)}</strong>
              </li>
            )
          })}
        </ol>
        <p className="studio-form-hint">
          {showDemo && !live
            ? t('官方精彩演示，不会打开麦克风。')
            : session.knobs
              ? pacingCaption(
                session.knobs,
                t('{chunking} · 切句 {words} · 等待 {delay} ms · {speed}×'),
                { chunking: session.knobs.chunking === 'live' ? t('边说边译') : t('整句再译') },
              )
              : native
                ? scenario === 'speakers'
                  ? t('端到端同传，多人发言时译文尽量保留原声。')
                  : scenario === 'context'
                    ? t('端到端同传，人名和术语按热词翻译。')
                    : t('端到端同传，源语识别和译文由同一个模型给出。')
                : t('切句按标点和字数上限，同一句原文永远在同一处切开。译什么由模型决定。')}
        </p>
        {!live && (
          <button
            type="button"
            className="live-translate-speak ui-structural-button"
            aria-pressed={showDemo}
            onClick={() => {
              stopSpeak()
              setShowDemo(visible => !visible)
            }}
          >
            <Icon name="play" size={14} />
            {showDemo ? t('关闭示例') : t('加载官方示例')}
          </button>
        )}
      </div>

      {showDemo && !live ? (
        <figure className="live-translate-official">
          <video
            key={preset.demoVideo}
            src={preset.demoVideo}
            controls
            playsInline
            autoPlay
            aria-label={t(preset.demoTitle)}
          />
          <figcaption>{t('官方精彩演示')} · {t(preset.demoTitle)}</figcaption>
        </figure>
      ) : (
      <div className="live-translate-stage">
        <section className="live-translate-column" aria-label={sourceLabel}>
          <h3>{sourceLabel}</h3>
          <div className="live-translate-script">
            {log.turns.map(turn => (
              <p key={`${turn.id}-src`} data-side={turn.side}>
                {speakerCaption(turn.speaker) && <span className="live-translate-speaker">{speakerCaption(turn.speaker)}</span>}
                <span>{turn.source}</span>
              </p>
            ))}
            {log.sourceDraft && <p className="is-draft">{log.sourceDraft}</p>}
            {!log.turns.length && !log.sourceDraft && (
              <p className="is-empty">{live ? t('正在听…') : capture === CAPTURE_SYSTEM_PLAYBACK ? t('开始后，播放内容的原文会出现在这里。') : scenario === 'speakers' ? t('开始后，每句话会标出说话人。') : scenario === 'context' ? t('先说人名或术语，后面的同音词会按前文来译。') : t('开始后，原文会出现在这里。')}</p>
            )}
          </div>
        </section>
        <section className="live-translate-column is-target" aria-label={targetLabel}>
          <div className="live-translate-column-head">
            <h3>{targetLabel}</h3>
            <button
              type="button"
              className="live-translate-speak ui-structural-button"
              aria-pressed={speakingId === 'all'}
              disabled={!script && speakingId !== 'all'}
              onClick={() => speak(script, 'all')}
            >
              <Icon name={speakingId === 'all' ? 'pause' : 'play'} size={14} />
              {speakingId === 'all' ? t('停止朗读') : t('朗读译文')}
            </button>
          </div>
          <div className="live-translate-script">
            {log.turns.map(turn => (
              <div key={`${turn.id}-tgt`} className="live-translate-line" data-side={turn.side}>
                <p>
                  {speakerCaption(turn.speaker) && <span className="live-translate-speaker">{speakerCaption(turn.speaker)}</span>}
                  <span>{turn.translation}</span>
                </p>
                {String(turn.translation || '').trim() && (
                  <button
                    type="button"
                    className={`live-translate-speak-line ui-structural-button${speakingId === turn.id ? ' is-active' : ''}`}
                    aria-label={speakingId === turn.id ? t('停止朗读') : t('朗读这句')}
                    aria-pressed={speakingId === turn.id}
                    onClick={() => speak(turn.translation, turn.id)}
                  >
                    <Icon name={speakingId === turn.id ? 'pause' : 'play'} size={14} />
                  </button>
                )}
              </div>
            ))}
            {!lines.length && (
              <p className="is-empty">{live ? t('译文会紧跟着切开。') : t('点「朗读译文」读出来。')}</p>
            )}
            {speakError && <p className="settings-error" role="alert">{speakError}</p>}
          </div>
        </section>
      </div>
      )}

      {live && settings.listen === 'tap' && (
        <div className="live-translate-talk" role="group" aria-label={t('按住说话')}>
          <button
            type="button"
            className="live-translate-hold ui-structural-button"
            onPointerDown={() => session.hold('source')}
            onPointerUp={session.release}
            onPointerLeave={session.release}
          >
            <Icon name="mic" size={20} />
            {sourceLabel}
          </button>
          {mode === 'conversation' && (
            <button
              type="button"
              className="live-translate-hold ui-structural-button"
              onPointerDown={() => session.hold('target')}
              onPointerUp={session.release}
              onPointerLeave={session.release}
            >
              <Icon name="mic" size={20} />
              {targetLabel}
            </button>
          )}
        </div>
      )}
    </section>
  )
}
