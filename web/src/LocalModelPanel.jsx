import { Icon } from './ui/index.js'
import { localPreviewIdentity, generateCurrentPreview } from './local-preview-identity.js'
import { groupLocalModels } from './local-model-groups.js'
import { useEffect, useRef, useState } from 'react'
import {
  INDEX_EMOTIONS,
  LOCAL_MODEL_BACKENDS,
  LOCAL_MODEL_SOURCES,
  QWEN_SPEAKERS,
  buildLocalGenerateBody,
  buildLocalInstallBody,
  buildLocalVoiceLocator,
  createLocalVoiceProfile,
  defaultLocalVoiceDraft,
  formatModelSize,
  generateLocalSpeech,
  importLocalModel,
  localModelFamilyLabel,
  localModelState,
  localModelStateLabel,
  localModelVoiceFields,
  localVoiceIssue,
  mutateLocalModel,
  pruneLocalModels,
  readLocalModels,
  uploadLocalReference,
  transcribeLocalReference,
} from './local-model-api.js'

const FAMILIES = [
  ['all', '全部'],
  ['index_tts2', 'IndexTTS'],
  ['voxcpm2', 'VoxCPM2'],
  ['omnivoice', 'OmniVoice'],
  ['qwen3_tts', 'Qwen3-TTS'],
]

const ACTIVE_STATES = new Set(['queued', 'downloading', 'installing', 'verifying', 'repairing'])
const READY_STATES = new Set(['installed', 'ready', 'running'])

function readAudioDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (file.size > 5 * 1024 * 1024) {
      reject(new Error('参考音频请控制在 5 MB 以内。'))
      return
    }
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error || new Error('读取参考音频失败。'))
    reader.readAsDataURL(file)
  })
}

function progressValue(model) {
  const progress = Number(model.progress ?? model.operation?.progress)
  if (!Number.isFinite(progress)) return null
  return progress > 1 ? progress / 100 : progress
}

export default function LocalModelPanel({ query = '', purpose = '', onOpenModels }) {
  const workbench = useRef(null)
  const referenceFiles = useRef({})
  const recognition = useRef(null)
  const [recognizing, setRecognizing] = useState(false)
  const [recognitionNote, setRecognitionNote] = useState('')
  const defaultDraft = model => ({ ...defaultLocalVoiceDraft(model), ...(purpose ? { mode: purpose } : {}) })
  const supportsPurpose = model => {
    const fields = localModelVoiceFields(model, { mode: purpose })
    return !purpose || (purpose === 'clone' ? fields.reference : fields.instruction && !fields.reference && !fields.speaker)
  }
  const [models, setModels] = useState([])
  const [variantChoices, setVariantChoices] = useState({})
  const [installedOnly, setInstalledOnly] = useState(false)
  const [family, setFamily] = useState('all')
  const [source, setSource] = useState('modelscope')
  const [backend, setBackend] = useState('')
  const [importPath, setImportPath] = useState('')
  const [selectedId, setSelectedId] = useState('')
  const [drafts, setDrafts] = useState({})
  const [pending, setPending] = useState(null)
  const [licenseAccepted, setLicenseAccepted] = useState(false)
  const [previewIdentity, setPreviewIdentity] = useState('')
  const currentPreviewInput = useRef('')
  const previewRequest = useRef(0)
  const [previewUrl, setPreviewUrl] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [refreshing, setRefreshing] = useState(false)

  const refresh = async () => {
    setRefreshing(true)
    setError('')
    try {
      setModels(await readLocalModels())
    } catch (reason) {
      setError(reason?.message || '本地模型目录暂时不可用。')
    } finally {
      setRefreshing(false)
    }
  }

  useEffect(() => { refresh() }, [])
  useEffect(() => {
    if (!models.some(model => ACTIVE_STATES.has(localModelState(model)))) return undefined
    const timer = setInterval(() => {
      readLocalModels().then(setModels).catch(() => {})
    }, 1000)
    return () => clearInterval(timer)
  }, [models])
  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  useEffect(() => {
    if (selectedId) workbench.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [selectedId])

  const visible = models.filter(model => (!installedOnly || READY_STATES.has(localModelState(model))) && supportsPurpose(model) && (!purpose || READY_STATES.has(localModelState(model))) && (family === 'all' || model.family === family) && [model.name, model.id, model.family, model.precision].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  useEffect(() => {
    if (!purpose || selectedId || !visible.length) return
    setSelectedId(visible[0].id)
  }, [purpose, selectedId, visible])
  const selected = models.find(model => model.id === selectedId) || null
  const draft = selected ? (drafts[selected.id] || defaultDraft(selected)) : null
  const inputIdentity = localPreviewIdentity(selected, draft)
  currentPreviewInput.current = inputIdentity
  useEffect(() => () => {
    previewRequest.current += 1
  }, [])
  const fields = selected && draft ? localModelVoiceFields(selected, draft) : null

  useEffect(() => {
    recognition.current?.abort()
    setRecognizing(false)
    setRecognitionNote('')
    return () => recognition.current?.abort()
  }, [selectedId])

  const recognizeReference = async (file, modelId) => {
    recognition.current?.abort()
    const controller = new AbortController()
    recognition.current = controller
    setRecognizing(true)
    setRecognitionNote('正在本机识别参考音频…')
    try {
      const text = await transcribeLocalReference(file, { signal: controller.signal })
      if (controller.signal.aborted) return
      setDrafts(current => ({ ...current, [modelId]: { ...current[modelId], referenceText: text } }))
      setRecognitionNote('原文已识别，请核对后生成试听。')
    } catch (reason) {
      if (!controller.signal.aborted) setRecognitionNote(`自动识别未完成：${reason.message} 可手动填写原文。`)
    } finally {
      if (recognition.current === controller) setRecognizing(false)
    }
  }

  const updateDraft = patch => {
    setDrafts(current => ({
      ...current,
      [selected.id]: { ...(current[selected.id] || defaultDraft(selected)), ...patch },
    }))
  }

  const run = async (key, work) => {
    setBusy(key)
    setError('')
    setNotice('')
    try {
      await work()
      setModels(await readLocalModels())
    } catch (reason) {
      setError(reason?.message || '本地模型操作失败。')
    } finally {
      setBusy('')
    }
  }

  const confirmPending = () => {
    if (!licenseAccepted || !pending) return
    const action = pending
    setPending(null)
    setLicenseAccepted(false)
    if (action.type === 'import') {
      run('import', () => importLocalModel({ path: importPath.trim(), acceptedLicense: true }))
      return
    }
    setSelectedId(action.model.id)
    run(`${action.model.id}:install`, () => mutateLocalModel(action.model.id, 'install', {
      body: buildLocalInstallBody({ source, backend, acceptedLicense: true }),
    }))
  }

  const chooseReference = async event => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !selected) return
    recognition.current?.abort()
    setBusy(`${selected.id}:reference`)
    setError('')
    try {
      const saved = await uploadLocalReference(await readAudioDataUrl(file))
      referenceFiles.current[selected.id] = file
      updateDraft({ referencePath: saved.path, referenceName: file.name, referenceText: '' })
      if (fields.referenceText) void recognizeReference(file, selected.id)
      setNotice(`已保存参考音频：${file.name}`)
    } catch (reason) {
      setError(reason?.message || '参考音频上传失败。')
    } finally {
      setBusy('')
    }
  }

  const preview = (model = selected, voiceDraft = draft) => {
    const identity = localPreviewIdentity(model, voiceDraft)
    const request = ++previewRequest.current
    setPreviewUrl('')
    setPreviewIdentity('')
    return run(`${model.id}:preview`, async () => {
      const published = await generateCurrentPreview({
        identity,
        generate: () => generateLocalSpeech(model.id, buildLocalGenerateBody(model, voiceDraft)),
        isCurrent: key => request === previewRequest.current && key === currentPreviewInput.current,
        publish: blob => {
          setPreviewIdentity(identity)
          setPreviewUrl(URL.createObjectURL(blob))
        },
      })
      if (published) setNotice('试听已生成，可直接播放。')
      else if (request === previewRequest.current) setNotice('生成期间输入已变化，请按当前内容重新生成试听。')
    })
  }

  const addVoice = () => run(`${selected.id}:profile`, async () => {
    const result = await createLocalVoiceProfile(selected, { voiceLocator: buildLocalVoiceLocator(selected, draft) })
    setNotice(result.reused
      ? '该音色已在声音库中，可直接使用。'
      : '已加入声音库。打开「声音库」即可使用这个本地音色。')
  })

  const requirement = recognizing ? '请等待原文识别完成，或停止识别后手动填写。' : selected && draft ? localVoiceIssue(selected, draft) : ''

  return (
    <section className="catalogue-panel local-model-panel">
      {!purpose && <>
      <header className="catalogue-panel-header">
        <div className="model-settings-title"><h3>本地模型</h3><p>{models.filter(model => READY_STATES.has(localModelState(model))).length} 个已就绪 · 按需下载，在本机运行</p></div>
        <button type="button" className="catalogue-refresh" disabled={refreshing || busy === 'prune'} onClick={refresh}>{refreshing ? '刷新中…' : '刷新'}</button>

      </header>
      <details className="local-model-advanced"><summary>安装选项</summary>
      <div className="model-install-fields">
      <div className="local-model-toolbar">
        <label className="voice-field"><span>下载源</span>
          <select value={source} onChange={event => setSource(event.target.value)}>
            {LOCAL_MODEL_SOURCES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label className="voice-field"><span>推理后端</span>
          <select value={backend} onChange={event => setBackend(event.target.value)}>
            {LOCAL_MODEL_BACKENDS.map(([id, label]) => <option key={id || 'auto'} value={id}>{label}</option>)}
          </select>
        </label>
      </div>
      <div className="local-model-import">
        <label className="voice-field"><span>从本机文件导入</span>
          <input value={importPath} placeholder="GGUF 的本机绝对路径" onChange={event => setImportPath(event.target.value)} />
        </label>
        <button type="button" className="catalogue-refresh" disabled={!importPath.trim() || Boolean(busy)} onClick={() => { setLicenseAccepted(false); setPending({ type: 'import' }) }}>导入</button>
      </div>
      </div>
      <div className="model-install-maintenance"><p className="voice-field-hint">安装前确认模型许可；模型文件保存在本机，不随安装包分发。</p>
      <button type="button" disabled={Boolean(busy)} onClick={() => run('prune', pruneLocalModels)}><Icon name="trash" size={16} />清理未完成下载</button></div>
      </details>
      <div className="model-filter-row">
      <label className="model-installed-filter"><input type="checkbox" checked={installedOnly} onChange={event => setInstalledOnly(event.target.checked)} />仅看已安装</label>
      <div className="catalogue-filters local-model-families" role="group" aria-label="模型家族">
        {FAMILIES.map(([id, label]) => <button type="button" key={id} aria-pressed={family === id} onClick={() => setFamily(id)}>{label}</button>)}
      </div>
      </div>
      </>}
      {purpose && <><h2>{purpose === 'clone' ? '本地声音克隆' : '本地声音设计'}</h2><p>使用已安装模型在本机生成，音频不发送到云端。</p><div className="local-model-toolbar"><label className="voice-field"><span>选择模型</span><select aria-label="本地创作模型" value={selectedId} disabled={Boolean(busy)} onChange={event => setSelectedId(event.target.value)}><option value="">选择已安装模型</option>{visible.map(model => <option key={model.id} value={model.id}>{model.name} · {model.precision}</option>)}</select></label><button type="button" onClick={onOpenModels}>管理与安装模型</button></div>{!visible.length && <p role="status">尚未安装支持此能力的模型，请先到模型中心安装。</p>}</>}
      {error && <p role="alert" className="settings-error">{error}</p>}
      {notice && <p className="environment-note" role="status">{notice}</p>}
      {!purpose && <div className="catalogue-model-grid model-compact-list">
        {!visible.length && <p className="catalogue-empty">没有符合当前筛选的本地模型。</p>}
        {groupLocalModels(visible, variantChoices).map(({ key, variants, model }) => {
          const state = localModelState(model)
          const ready = READY_STATES.has(state)
          const active = ACTIVE_STATES.has(state)
          const progress = progressValue(model)
          return (
            <article className={`catalogue-model-card local-model-card${model.id === selectedId ? ' is-selected' : ''}`} key={key}>
              <div className="model-row-heading"><strong>{model.name || model.label || model.id}</strong>
              <div className="catalogue-model-meta">
                <span>{localModelFamilyLabel(model.family)}</span>
                <span className={`model-state-pill${ready ? ' is-ready' : ''}`}>{localModelStateLabel(state)}</span>
              </div>
              </div>
              <label className="model-variant-picker"><span>版本与体积</span><select aria-label={`${model.name || model.id} 版本`} value={model.id} disabled={Boolean(busy)} onChange={event => setVariantChoices(current => ({ ...current, [key]: event.target.value }))}>
                {variants.map(variant => <option key={variant.id} value={variant.id}>{variant.precision || variant.variant || '默认'} · {formatModelSize(variant.size)} · {localModelStateLabel(localModelState(variant))}</option>)}
              </select></label>
              {progress != null && <progress max="1" value={progress}>{Math.round(progress * 100)}%</progress>}
              <div className="local-model-actions">
                {!ready && !active && <button type="button" disabled={Boolean(busy)} onClick={() => { setLicenseAccepted(false); setPending({ type: 'install', model }) }}><Icon name="download" size={16} />安装模型</button>}
                {active && <button type="button" disabled={Boolean(busy)} onClick={() => run(`${model.id}:cancel`, () => mutateLocalModel(model.id, 'cancel'))}>暂停</button>}
                {state === 'corrupt' && <button type="button" disabled={Boolean(busy)} onClick={() => run(`${model.id}:repair`, () => mutateLocalModel(model.id, 'repair'))}>修复</button>}
                <button type="button" aria-pressed={model.id === selectedId} disabled={Boolean(busy)} onClick={() => setSelectedId(model.id)}><Icon name="play" size={16} />试听与音色</button>
              </div>
              <details className="model-card-management"><summary>管理</summary><code>{model.id}</code><small>许可：{model.license?.spdx || '以上游模型说明为准'}</small>
                {ready && <div className="local-model-actions"><button type="button" disabled={Boolean(busy)} onClick={() => run(`${model.id}:verify`, () => mutateLocalModel(model.id, 'verify'))}><Icon name="check" size={16} />校验文件</button><button type="button" disabled={Boolean(busy)} onClick={() => run(`${model.id}:remove`, () => mutateLocalModel(model.id, 'remove'))}><Icon name="trash" size={16} />移除模型</button></div>}
              </details>
            </article>
          )
        })}
      </div>}

      {selected && draft && fields && (
        <form ref={workbench} className="local-model-workbench" onSubmit={event => event.preventDefault()}>
          <h3>{selected.name || selected.id} · 试听与音色</h3>
          <p role="status">{ACTIVE_STATES.has(localModelState(selected)) ? '正在准备模型，完成后即可在这里试听。' : READY_STATES.has(localModelState(selected)) ? '模型已安装，填写下方必要信息即可试听。' : '请先安装此模型，再生成试听。'}</p>
          <p className="voice-field-hint">试听使用当前已安装的模型。参考音频会保存到本机模型目录，并在加入声音库时作为这个音色的声音来源。</p>
          <div className="local-model-fields">
            <label className="voice-field is-wide"><span>试听文本</span>
              <textarea rows="3" value={draft.text} onChange={event => updateDraft({ text: event.target.value })} />
            </label>
            {!purpose && fields.modes && <label className="voice-field"><span>声音方式</span>
              <select value={draft.mode} onChange={event => updateDraft({ mode: event.target.value })}>
                {fields.modes.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>}
            {fields.speaker && <label className="voice-field"><span>内置音色</span>
              <select value={draft.speaker} onChange={event => updateDraft({ speaker: event.target.value })}>
                {QWEN_SPEAKERS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>}
            {fields.languages && <label className="voice-field"><span>语言</span>
              <select value={draft.language} onChange={event => updateDraft({ language: event.target.value })}>
                {fields.languages.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>}
            {fields.speed && <label className="voice-field"><span>语速</span>
              <input type="number" min="0.5" max="2" step="0.1" value={draft.speed} onChange={event => updateDraft({ speed: event.target.value })} />
            </label>}
            {fields.instruction && <label className="voice-field is-wide"><span>{fields.instructionRequired ? '声音描述' : '声音描述（可选）'}</span>
              <textarea rows="2" value={draft.instruction} placeholder="例如：自然、清晰、温暖的中文女声" onChange={event => updateDraft({ instruction: event.target.value })} />
            </label>}
            {fields.reference && <label className="voice-field is-wide"><span>参考音频</span>
              <input type="file" accept="audio/*,.wav,.mp3,.m4a,.ogg,.webm,.flac" disabled={Boolean(busy)} onChange={chooseReference} />
              <small className="voice-field-hint">{draft.referenceName || '尚未选择参考音频'}</small>
            </label>}
            {fields.referenceText && <label className="voice-field is-wide"><span>{fields.referenceTextRequired ? '参考音频原文' : '参考音频原文（可选，填写后按原文克隆）'}</span>
              <textarea rows="2" disabled={recognizing} value={draft.referenceText} onChange={event => updateDraft({ referenceText: event.target.value })} />
            </label>}
            {fields.referenceText && <div className="voice-field is-wide">
              <div className="local-model-actions">
                <button type="button" disabled={!referenceFiles.current[selected.id] || recognizing || Boolean(busy)} onClick={() => recognizeReference(referenceFiles.current[selected.id], selected.id)}>重新识别原文</button>
                {recognizing && <button type="button" onClick={() => { recognition.current?.abort(); setRecognizing(false); setRecognitionNote('已停止识别，可手动填写原文。') }}>停止识别</button>}
              </div>
              <small role="status">{recognitionNote || '上传后自动在本机识别，不润色原文；识别失败可手动填写。'}</small>
            </div>}
          </div>
          {(fields.emotion || fields.sampling) && <details className="local-model-advanced">
            <summary>更多参数</summary>
            {fields.emotion && <div className="local-model-fields">
              <label className="voice-field"><span>情绪</span>
                <select value={draft.emotionMode} onChange={event => updateDraft({ emotionMode: event.target.value })}>
                  <option value="none">跟随参考说话人</option>
                  <option value="text">文字描述</option>
                  <option value="vector">八维向量</option>
                </select>
              </label>
              <label className="voice-field"><span>情绪强度</span>
                <input type="number" min="0" max="1" step="0.1" value={draft.emotionStrength} onChange={event => updateDraft({ emotionStrength: event.target.value })} />
              </label>
              {draft.emotionMode === 'text' && <label className="voice-field is-wide"><span>情绪描述</span>
                <input value={draft.emotionText} placeholder="例如：轻快、带着笑意" onChange={event => updateDraft({ emotionText: event.target.value })} />
              </label>}
              {draft.emotionMode === 'vector' && <div className="local-model-emotion">
                {INDEX_EMOTIONS.map((label, index) => <label className="voice-field" key={label}><span>{label}</span>
                  <input type="range" min="0" max="1" step="0.1" value={draft.emotionVector[index]} onChange={event => {
                    const emotionVector = [...draft.emotionVector]
                    emotionVector[index] = event.target.value
                    updateDraft({ emotionVector })
                  }} />
                </label>)}
              </div>}
            </div>}
            {fields.sampling && <div className="local-model-fields">
              <label className="voice-field"><span>引导强度</span>
                <input type="number" min="0.5" max="5" step="0.1" value={draft.guidanceScale} onChange={event => updateDraft({ guidanceScale: event.target.value })} />
              </label>
              <label className="voice-field"><span>采样步数</span>
                <input type="number" min="1" max="50" step="1" value={draft.inferenceSteps} onChange={event => updateDraft({ inferenceSteps: event.target.value })} />
              </label>
            </div>}
          </details>}
          {requirement && <p className="voice-field-hint">{requirement}</p>}
          <div className="local-model-actions">
            <button type="button" disabled={!READY_STATES.has(localModelState(selected)) || Boolean(busy) || Boolean(requirement)} onClick={() => preview()}>{busy.endsWith(':preview') ? '正在生成…' : '生成试听'}</button>
            <button type="button" disabled={!READY_STATES.has(localModelState(selected)) || Boolean(busy) || recognizing || Boolean(localVoiceIssue(selected, draft, { forProfile: true }))} onClick={addVoice}>加入声音库</button>
          </div>
          {previewUrl && previewIdentity === inputIdentity && <audio aria-label="本地试听结果" controls src={previewUrl} />}
        </form>
      )}

      {pending && (
        <div className="local-model-dialog" role="dialog" aria-modal="true" aria-labelledby="local-model-license-title">
          <form onSubmit={event => { event.preventDefault(); confirmPending() }}>
            <h3 id="local-model-license-title">{pending.type === 'import' ? '确认导入许可证' : '确认安装许可证'}</h3>
            <p>
              {pending.type === 'import'
                ? `即将导入本机文件 ${importPath.trim()}。`
                : `即将从${LOCAL_MODEL_SOURCES.find(([id]) => id === source)?.[1] || source}下载 ${pending.model.name || pending.model.id}（${pending.model.precision || '默认精度'}${formatModelSize(pending.model.size) ? `，约 ${formatModelSize(pending.model.size)}` : ''}）。`}
              {' '}权重只保存在本机。许可证：{pending.model?.license?.spdx || '上游模型许可证'}。
            </p>
            <label className="local-model-license">
              <input type="checkbox" checked={licenseAccepted} onChange={event => setLicenseAccepted(event.target.checked)} />
              <span>我已了解并接受该模型的上游许可证</span>
            </label>
            <div className="local-model-actions">
              <button type="button" onClick={() => { setPending(null); setLicenseAccepted(false) }}>取消</button>
              <button type="submit" disabled={!licenseAccepted}>确认并继续</button>
            </div>
          </form>
        </div>
      )}
    </section>
  )
}
