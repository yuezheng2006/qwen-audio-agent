import { useEffect, useMemo, useRef, useState } from 'react'
import { localAgentStatus } from './local-agent-status.js'
import VoiceDiagnosticsPanel from './VoiceDiagnosticsPanel.jsx'
import LocalResourcesPanel from './LocalResourcesPanel.jsx'
import LocalMediaSettingsPanel from './LocalMediaSettingsPanel.jsx'
import EnvironmentPanel from './EnvironmentPanel.jsx'
import LocalAgentStatusPanel from './LocalAgentStatusPanel.jsx'
import LocalAgentRoster from './LocalAgentRoster.jsx'
import { agentProtocolLabel, backendsFromExecutables, isAllowedAgentProtocol } from './local-agent-roster.js'
import AppUpdateSettings from './AppUpdateSettings.jsx'
import AudioDeviceSettings from './AudioDeviceSettings.jsx'
import AppearanceSettings from './AppearanceSettings.jsx'
import CapabilityCheckPanel from './CapabilityCheckPanel.jsx'
import FocusSettings from './FocusSettings.jsx'
import MemoryControlPanel from './MemoryControlPanel.jsx'
import { apiUrl } from './app-paths.js'
import { WEB_APP_VERSION } from './app-version.js'
import { providerOptions } from './header-voice-state.js'
import { friendlyVoiceName } from './voice-gallery.js'
import VoiceAvatar, { showVoiceAvatar, voiceIdentityText } from './VoiceAvatar.jsx'
import {
  isNativeClient,
  nativeGatewayOrigin,
  readNativeClientInfo,
  readNativeEnvironment,
  configureNativeServices,
  startNativeGateway,
  stopNativeGateway,
} from './desktop-bridge.js'
import {
  DEFAULT_SETTINGS_PAGE,
  adjacentSettingsId,
  filterSettingsGroups,
  flattenSettingsItems,
  settingsSearchShortcut,
} from './settings-catalog.js'
import { Icon } from './ui/icons.jsx'
import './settings-shell.css'

const SETTINGS_ICONS = {
  palette: 'palette',
  bookmark: 'bookmark',
  audio: 'waveform',
  layers: 'stack',
  headphones: 'headphones',
  bot: 'robot',
  key: 'key',
  shield: 'shield',
  storage: 'hardDrives',
  network: 'wifiHigh',
  refresh: 'refresh',
  lock: 'lock',
  scroll: 'file',
  info: 'info',
  check: 'checkCircle',
  focus: 'faders',
}

function ConnectionSettings({ active, providers, selected, runtime, onSelectProvider }) {
  const choice = providerOptions(providers, selected, runtime?.realtimeProvider)
  return (
    <div className="settings-page">
      <section className="settings-card">
        <h2><Icon name="stack" size={16} /> 前台模式</h2>
        {choice.options.length ? (
          <select
            aria-label="设置前台语音引擎"
            value={choice.effectiveSelected}
            onChange={event => onSelectProvider?.(event.target.value)}
          >
            {choice.options.map(option => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        ) : (
          <p>连接服务后可选择级联、通义实时，或本机 MiniCPM-o / Speech-to-Speech。</p>
        )}
      </section>
      <LocalMediaSettingsPanel active={active} />
    </div>
  )
}

function AboutSettings({ active }) {
  const [info, setInfo] = useState(null)
  useEffect(() => {
    if (!active) return undefined
    let cancelled = false
    readNativeClientInfo().then(next => {
      if (!cancelled) setInfo(next)
    }).catch(() => {
      if (!cancelled) setInfo(null)
    })
    return () => {
      cancelled = true
    }
  }, [active])
  const version = info?.version || WEB_APP_VERSION
  const client = info?.client || (isNativeClient() ? 'tauri' : 'web')
  return (
    <div className="settings-page">
      <section className="settings-card">
        <div className="settings-row">
          <strong><Icon name="info" size={16} /> 版本</strong>
          <span>{version}</span>
        </div>
        <div className="settings-row">
          <strong><Icon name="cpu" size={16} /> 客户端</strong>
          <span>{info?.platform ? `${info.platform}/${info.architecture || ''}` : '浏览器'} · {client}</span>
        </div>
      </section>
    </div>
  )
}

export default function GlobalSettingsPanel({
  active,
  onClose,
  environment,
  onEnvironmentChange,
  runtime,
  onOpenVoices,
  onOpenModels,
  providers,
  selected,
  onSelectProvider,
  onLanguageChange,
  onOpenDemos,
  onOpenOnboarding,
  enabledSurfaces,
  onToggleSurface,
  initialPage = DEFAULT_SETTINGS_PAGE,
  onInitialPageConsumed,
}) {
  const [page, setPage] = useState(initialPage || DEFAULT_SETTINGS_PAGE)
  const [query, setQuery] = useState('')
  const searchRef = useRef(null)
  const panelRef = useRef(null)
  const [loaded, setLoaded] = useState(false)
  const [draft, setDraft] = useState({ agent: 'none', workspace: '' })
  const [snapshot, setSnapshot] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [revision] = useState(0)
  const [stopped, setStopped] = useState(false)
  const [healthTick, setHealthTick] = useState(0)
  const [restartRequired, setRestartRequired] = useState(false)
  const [scanning, setScanning] = useState(false)
  const workspaceDrafts = useRef({})
  const groups = useMemo(() => filterSettingsGroups(query), [query])
  const visibleItems = useMemo(() => flattenSettingsItems(groups), [groups])
  const current = flattenSettingsItems().find(item => item.id === page)
  const pageIcon = SETTINGS_ICONS[current?.icon] || 'gear'
  const shortcut = settingsSearchShortcut()
  const running = localAgentStatus(runtime)
  const savedWorkspace = draft.agent === 'claude' ? snapshot?.agent?.claudeWorkspace : snapshot?.agent?.codexWorkspace
  const dirty = loaded && (draft.agent !== snapshot?.agent?.protocol || (draft.agent !== 'none' && draft.workspace.trim() !== (savedWorkspace || '')))
  const runningProtocol = snapshot?.agent?.protocol || runtime?.backend?.protocol || 'none'
  const runningAgentLabel = agentProtocolLabel(runningProtocol)
  const configDirectory = environment?.dataDirectory || environment?.configDirectory || snapshot?.dataDirectory || snapshot?.configDirectory
  const gatewayOrigin = nativeGatewayOrigin() || 'http://127.0.0.1:3101'
  const currentVoiceRaw = runtime?.cascade?.voiceLabel || runtime?.realtimeVoiceLabel || ''
  const currentVoiceName = currentVoiceRaw ? friendlyVoiceName({ label: currentVoiceRaw }) : '尚未获取音色'
  useEffect(() => {
    if (!active || !flattenSettingsItems().some(item => item.id === initialPage)) return undefined
    setPage(initialPage)
    setQuery('')
    onInitialPageConsumed?.()
  }, [active, initialPage, onInitialPageConsumed])
  useEffect(() => {
    if (!active || loaded) return undefined
    const abort = new AbortController()
    setScanning(true)
    readNativeEnvironment().then(async data => {
      if (abort.signal.aborted) return null
      if (!data) {
        if (isNativeClient()) throw new Error('无法读取本机 Agent 设置。')
        const response = await fetch(apiUrl('environment/agent'), { cache: 'no-store', signal: abort.signal })
        const payload = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(payload.error || '无法读取执行端。')
        return { agent: { protocol: payload.protocol || 'none', backends: payload.backends || [] } }
      }
      let backends = backendsFromExecutables(data.agent?.executables)
      try {
        const response = await fetch(apiUrl('environment/agent'), { cache: 'no-store', signal: abort.signal })
        const payload = await response.json().catch(() => ({}))
        if (response.ok && Array.isArray(payload.backends)) backends = payload.backends
      } catch {
        if (abort.signal.aborted) return null
      }
      return { ...data, agent: { ...(data.agent || {}), backends } }
    }).then(data => {
      if (!data || abort.signal.aborted) return
      setSnapshot(data)
      setDraft({
        agent: data.agent?.protocol || 'none',
        workspace: data.agent?.protocol === 'claude' ? data.agent?.claudeWorkspace || '' : data.agent?.codexWorkspace || '',
      })
      setLoaded(true)
      setError('')
    }).catch(reason => {
      if (!abort.signal.aborted) setError(reason.message)
    }).finally(() => {
      if (!abort.signal.aborted) setScanning(false)
    })
    return () => abort.abort()
  }, [active, loaded, revision])
  useEffect(() => {
    if (!active) return undefined
    const onKey = event => {
      const meta = event.metaKey || event.ctrlKey
      if (meta && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchRef.current?.focus()
        return
      }
      const inSearch = event.target === searchRef.current
      const inNav = event.target?.classList?.contains('settings-nav-item')
      if (!inSearch && !inNav) return
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        const nextId = adjacentSettingsId(visibleItems, page, event.key === 'ArrowDown' ? 1 : -1)
        setPage(nextId)
        panelRef.current?.querySelector(`[data-settings-page="${nextId}"]`)?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, page, visibleItems])
  const restart = async () => {
    if (!isNativeClient()) throw new Error('请在桌面客户端重启本机服务。')
    if (!stopped) {
      const response = await fetch(apiUrl('tasks?limit=100'), { cache: 'no-store' })
      if (!response.ok) throw new Error('无法核验运行中任务，暂不重启。')
      const data = await response.json()
      if (!Array.isArray(data.tasks)) throw new Error('任务状态格式异常，暂不重启。')
      if (data.tasks.some(task => !['completed', 'failed', 'cancelled'].includes(task.status))) {
        throw new Error('仍有活动任务，请完成或取消后再重启。')
      }
      const result = await stopNativeGateway()
      if (result?.ok === false) throw new Error(result.error || '停止服务失败')
      setStopped(true)
    }
    const started = await startNativeGateway()
    if (!started?.ok) throw new Error(started?.error || '启动失败，可重试启动服务。')
    setStopped(false)
    setNotice('本机服务已重新启动。')
  }
  const run = async action => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
    } catch (reason) {
      setError(reason.message)
    } finally {
      setBusy(false)
    }
  }
  const save = async (withRestart, protocol = draft.agent) => {
    if (!isNativeClient()) {
      const response = await fetch(apiUrl('environment/agent'), {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ protocol }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || '无法切换执行端')
      setSnapshot(current => ({
        ...(current || {}),
        agent: {
          ...(current?.agent || {}),
          protocol: data.protocol,
          backends: data.backends || current?.agent?.backends,
        },
      }))
      setNotice(data.restartRequired ? '已切换，重启本机服务后生效。' : '已切换执行端。')
      setRestartRequired(Boolean(data.restartRequired))
      setHealthTick(value => value + 1)
      return
    }
    const settings = {
      AGENT_PROTOCOL: protocol,
      ...(protocol === 'claude' ? { CLAUDE_WORKSPACE: draft.workspace } : protocol === 'codex' ? { CODEX_WORKSPACE: draft.workspace } : {}),
    }
    const data = await configureNativeServices(settings)
    setSnapshot(current => ({
      ...data,
      agent: {
        ...(data.agent || {}),
        backends: data.agent?.backends || current?.agent?.backends,
      },
    }))
    onEnvironmentChange?.(data)
    setNotice(data.saved === false ? '没有需要保存的更改。' : data.restartRequired ? '设置已保存，重启本机服务后生效。' : '设置已保存。')
    setRestartRequired(Boolean(data.restartRequired))
    setHealthTick(value => value + 1)
    if (withRestart) await restart()
  }
  const scanAgents = async () => {
    setScanning(true)
    try {
      const response = await fetch(apiUrl('environment/agent'), { cache: 'no-store' })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || '无法扫描本机运行时。')
      setSnapshot(current => ({
        ...(current || {}),
        agent: {
          ...(current?.agent || {}),
          protocol: current?.agent?.protocol || payload.protocol || 'none',
          backends: payload.backends || [],
        },
      }))
      const count = (payload.backends || []).filter(item => item.installed).length
      setNotice(count ? `扫描到 ${count} 个已安装运行时。` : '未扫描到已安装的运行时。')
    } finally {
      setScanning(false)
    }
  }
  return (
    <section ref={panelRef} hidden={!active} className="global-settings-panel" aria-label="全局设置">
      <nav className="settings-nav" aria-label="设置分类">
        <div className="settings-nav-header">
          <button type="button" className="settings-back-button" onClick={onClose} aria-label="返回工作区">
            <span aria-hidden="true">←</span>
            <strong>设置</strong>
          </button>
        </div>
        <div className="settings-search">
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="搜索设置..."
            aria-label="搜索设置"
          />
          <Icon name="search" className="settings-search-icon" size={16} />
          <kbd>{shortcut}</kbd>
        </div>
        <div className="settings-nav-list">
          {groups.map(group => (
            <section key={group.id} className="settings-nav-group" aria-label={group.label}>
              <h2>{group.label}</h2>
              {group.items.map(item => {
                const icon = SETTINGS_ICONS[item.icon] || 'gear'
                const selected = item.id === page
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="settings-nav-item"
                    data-settings-page={item.id}
                    aria-current={selected ? 'page' : undefined}
                    onClick={() => setPage(item.id)}
                  >
                    <Icon name={icon} size={16} />
                    <span>{item.label}</span>
                  </button>
                )
              })}
            </section>
          ))}
          {!groups.length && <p className="settings-nav-empty">没有匹配的设置项。</p>}
        </div>
      </nav>
      <div className="settings-content">
        <header className="settings-page-header">
          <Icon name={pageIcon} size={20} />
          <h1>{current?.label || '设置'}</h1>
        </header>

        <div hidden={page !== 'models'} className="settings-page-slot"><div className="settings-page"><section className="settings-card"><h2>本地模型与运行时</h2><p>在模型中心搜索模型、安装权重、检查运行状态并试听。账号密钥与服务地址在全局设置中管理。</p><button type="button" onClick={onOpenModels}>打开模型中心</button></section></div></div>
        <div hidden={page !== 'appearance'} className="settings-page-slot">
          <AppearanceSettings onLanguageChange={onLanguageChange} />
        </div>

        <div hidden={page !== 'focus'} className="settings-page-slot">
          <FocusSettings enabled={enabledSurfaces} onToggle={onToggleSurface} />
        </div>

        <div hidden={page !== 'memory'} className="settings-page-slot">
          <div className="settings-page">
            <section className="settings-card">
              <MemoryControlPanel active={active && page === 'memory'} runtime={runtime?.frontendMemory} />
            </section>
          </div>
        </div>

        <div hidden={page !== 'voices'} className="settings-page-slot">
          <div className="settings-page">
            <section className="settings-card">
              <div className="settings-voice-now">
                {showVoiceAvatar(currentVoiceName) && <VoiceAvatar name={currentVoiceName} />}
                {voiceIdentityText(currentVoiceName) ? <strong title={currentVoiceName}>{voiceIdentityText(currentVoiceName)}</strong> : null}
              </div>
              <div className="settings-actions">
                <button type="button" onClick={onOpenVoices}><Icon name="books" size={16} /> 更换</button>
              </div>
            </section>
          </div>
        </div>

        <div hidden={page !== 'connection'} className="settings-page-slot">
          <ConnectionSettings
            active={active && page === 'connection'}
            providers={providers}
            selected={selected}
            runtime={runtime}
            onSelectProvider={onSelectProvider}
          />
        </div>

        <div hidden={page !== 'audio'} className="settings-page-slot">
          <AudioDeviceSettings active={active && page === 'audio'} />
        </div>

        <div hidden={page !== 'agent'} className="settings-page-slot">
          <div className="settings-page">
            {error && <p role="alert">{error}</p>}
            {notice && <p role="status">{notice}</p>}
            <section className="settings-card">
              <header className="settings-card-toolbar">
                <div>
                  <strong>执行端</strong>
                  <small>已安装的运行时会自动出现</small>
                </div>
                <span role="status">{dirty ? '未保存' : loaded ? '已保存' : '读取中'}</span>
              </header>
              <LocalAgentRoster
                value={draft.agent}
                runningProtocol={runningProtocol}
                busy={busy}
                scanning={scanning}
                backends={snapshot?.agent?.backends}
                onSelect={agent => {
                  workspaceDrafts.current[draft.agent] = draft.workspace
                  setDraft({
                    ...draft,
                    agent,
                    workspace: workspaceDrafts.current[agent] ?? (agent === 'claude' ? snapshot?.agent?.claudeWorkspace || '' : snapshot?.agent?.codexWorkspace || ''),
                  })
                  if (!isNativeClient() && agent !== draft.agent) run(() => save(false, agent))
                }}
              />
              {isNativeClient() && (
                <label className="voice-field">
                  <span>工作目录</span>
                  <input
                    aria-label="Agent 工作目录"
                    value={draft.workspace}
                    disabled={busy}
                    onChange={event => setDraft({ ...draft, workspace: event.target.value })}
                    placeholder="本机项目文件夹；留空使用默认"
                  />
                </label>
              )}
              {restartRequired && <p>已保存，重启后生效。</p>}
              <p>当前运行：{runningAgentLabel || runtime?.backend?.label || '尚未获取'} · {running.label}</p>
              {snapshot?.agent?.executables && (
                <p>Claude Code：{snapshot.agent.executables.claude?.installed ? '已安装' : '未安装'} · Codex：{snapshot.agent.executables.codex?.installed ? '已安装' : '未安装'}</p>
              )}
              <div className="settings-actions">
                <button type="button" disabled={busy || scanning} onClick={() => run(scanAgents)}>
                  <Icon name="search" size={16} /> {scanning ? '扫描中…' : '扫描'}
                </button>
                <button disabled={busy || !isAllowedAgentProtocol(draft.agent)} onClick={() => run(() => save(false))}>
                  <Icon name="check" size={16} /> 保存 Agent 设置
                </button>
                {isNativeClient() && (
                  <>
                    <button disabled={busy || !isAllowedAgentProtocol(draft.agent)} onClick={() => run(() => save(true))}>
                      <Icon name="refresh" size={16} /> 保存并重启
                    </button>
                    <button disabled={busy} onClick={() => run(restart)}>
                      <Icon name="cpu" size={16} /> {stopped ? '重试启动服务' : '重启本机服务'}
                    </button>
                  </>
                )}
              </div>
            </section>
            <LocalAgentStatusPanel healthRevision={`${runtime?.gatewayInstanceId || (runtime?.ok ? 'ready' : 'offline')}:${healthTick}`} configDirectory={configDirectory} />
          </div>
        </div>

        <div hidden={page !== 'keys'} className="settings-page-slot">
          <div className="settings-page">
            {(active || loaded) && (
              <EnvironmentPanel
                environment={environment}
                onEnvironmentChange={onEnvironmentChange}
              />
            )}
          </div>
        </div>

        <div hidden={page !== 'check'} className="settings-page-slot">
          <div className="settings-page">
            {onOpenOnboarding && <section className="settings-card">
              <h2>开始使用聆界</h2>
              <p>检查这台电脑，了解本地模型、隐私和听写。已保存的配置会保留。</p>
              <button type="button" onClick={onOpenOnboarding}>重新打开使用引导</button>
            </section>}
            <section className="settings-card">
              <h2>能力</h2>
              <CapabilityCheckPanel active={active && page === 'check'} environment={environment} onOpenDemos={onOpenDemos} />
            </section>
          </div>
        </div>

        <div hidden={page !== 'resources'} className="settings-page-slot"><div className="settings-page"><section className="settings-card"><LocalResourcesPanel active={active && page === 'resources'} /></section></div></div>

        <div hidden={page !== 'permissions'} className="settings-page-slot">
          <div className="settings-page">
            <section className="settings-card">
              <h2><Icon name="mic" size={16} /> 麦克风</h2>
              <p>对话和克隆需要麦克风。请在系统设置里允许聆界后重启客户端。</p>
            </section>
          </div>
        </div>

        <div hidden={page !== 'storage'} className="settings-page-slot">
          <div className="settings-page">
            <section className="settings-card">
              <h2><Icon name="hardDrives" size={16} /> 本机数据</h2>
              <p>档案、记忆和配置在 ~/.config/qwaudio/，卸载不会自动删除。</p>
              {configDirectory ? (
                <p className="settings-code">{configDirectory}</p>
              ) : (
                <p>连接桌面客户端后显示实际路径。</p>
              )}
            </section>
          </div>
        </div>

        <div hidden={page !== 'network'} className="settings-page-slot">
          <div className="settings-page">
            <section className="settings-card">
              <div className="settings-row">
                <strong><Icon name="wifiHigh" size={16} /> 服务地址</strong>
                <span className="settings-code">{isNativeClient() ? gatewayOrigin : '/api'}</span>
              </div>
              <div className="settings-row">
                <strong><Icon name={runtime?.ok ? 'checkCircle' : 'xCircle'} size={16} /> 连接</strong>
                <span>{runtime?.ok ? '已连接' : '未连接'}</span>
              </div>
            </section>
          </div>
        </div>

        <div hidden={page !== 'updates'} className="settings-page-slot">
          <AppUpdateSettings active={active && page === 'updates'} />
        </div>

        <div hidden={page !== 'privacy'} className="settings-page-slot">
          <div className="settings-page">
            <section className="settings-card">
              <p>本地运行，无内置遥测。音频会发往你选择的语音服务。</p>
              <p>API 密钥只在「账号与密钥」填写，状态接口只返回是否已配置。不要写入对话或记忆备份。</p>
            </section>
          </div>
        </div>

        <div hidden={page !== 'logs'} className="settings-page-slot"><div className="settings-page"><section className="settings-card"><VoiceDiagnosticsPanel active={active && page === 'logs'} /></section></div></div>

        <div hidden={page !== 'about'} className="settings-page-slot">
          <AboutSettings active={active && page === 'about'} />
        </div>
      </div>
    </section>
  )
}
