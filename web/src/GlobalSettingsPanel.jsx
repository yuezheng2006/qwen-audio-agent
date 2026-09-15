import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AudioLines,
  Bookmark,
  Bot,
  HardDrive,
  Headphones,
  Info,
  KeyRound,
  Layers,
  Lock,
  Palette,
  RefreshCw,
  ScrollText,
  Shield,
  Wifi,
} from 'lucide-react'
import { localAgentStatus } from './local-agent-status.js'
import VoiceDiagnosticsPanel from './VoiceDiagnosticsPanel.jsx'
import LocalResourcesPanel from './LocalResourcesPanel.jsx'
import LocalMediaSettingsPanel from './LocalMediaSettingsPanel.jsx'
import EnvironmentPanel from './EnvironmentPanel.jsx'
import AppUpdateSettings from './AppUpdateSettings.jsx'
import AudioDeviceSettings from './AudioDeviceSettings.jsx'
import AppearanceSettings from './AppearanceSettings.jsx'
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
import './settings-shell.css'

const PAGE_ICONS = {
  palette: Palette,
  bookmark: Bookmark,
  audio: AudioLines,
  layers: Layers,
  headphones: Headphones,
  bot: Bot,
  key: KeyRound,
  shield: Shield,
  storage: HardDrive,
  network: Wifi,
  refresh: RefreshCw,
  lock: Lock,
  scroll: ScrollText,
  info: Info,
}

function ConnectionSettings({ active, providers, selected, runtime, onSelectProvider }) {
  const choice = providerOptions(providers, selected, runtime?.realtimeProvider)
  return (
    <div className="settings-page">
      <section className="settings-card">
        <h2>前台模式</h2>
        {choice.options.length ? (
          <label className="voice-field">
            <span>前台模式</span>
            <select
              aria-label="设置前台语音引擎"
              value={choice.effectiveSelected}
              onChange={event => onSelectProvider?.(event.target.value)}
            >
              {choice.options.map(option => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
        ) : (
          <p>连接服务后可在此选择级联对话或实时对话。</p>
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
        <h2>聆界 Lingora</h2>
        <div className="settings-row">
          <div>
            <strong>版本</strong>
            <small>桌面壳走 client_info；网页预览显示应用版本。</small>
          </div>
          <span>{version}</span>
        </div>
        <div className="settings-row">
          <div>
            <strong>客户端</strong>
            <small>{info?.product || 'Lingora'} · {client}</small>
          </div>
          <span>{info?.platform ? `${info.platform}/${info.architecture || ''}` : '浏览器'}</span>
        </div>
      </section>
    </div>
  )
}

export default function GlobalSettingsPanel({
  active,
  environment,
  onEnvironmentChange,
  runtime,
  onOpenVoices,
  providers,
  selected,
  onSelectProvider,
  onLanguageChange,
}) {
  const [page, setPage] = useState(DEFAULT_SETTINGS_PAGE)
  const [query, setQuery] = useState('')
  const searchRef = useRef(null)
  const panelRef = useRef(null)
  const [loaded, setLoaded] = useState(false)
  const [draft, setDraft] = useState({ agent: 'none', workspace: '' })
  const [snapshot, setSnapshot] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [revision, setRevision] = useState(0)
  const [stopped, setStopped] = useState(false)
  const workspaceDrafts = useRef({})
  const groups = useMemo(() => filterSettingsGroups(query), [query])
  const visibleItems = useMemo(() => flattenSettingsItems(groups), [groups])
  const current = flattenSettingsItems().find(item => item.id === page)
  const PageIcon = PAGE_ICONS[current?.icon] || Palette
  const shortcut = settingsSearchShortcut()
  const running = localAgentStatus(runtime)
  const savedWorkspace = draft.agent === 'claude' ? snapshot?.agent?.claudeWorkspace : snapshot?.agent?.codexWorkspace
  const dirty = loaded && (draft.agent !== snapshot?.agent?.protocol || (draft.agent !== 'none' && draft.workspace.trim() !== (savedWorkspace || '')))
  const runningProtocol = runtime?.backend?.protocol || runtime?.backend?.kind
  const needsRestart = ['claude', 'codex', 'none'].includes(runningProtocol) && snapshot?.agent?.protocol !== runningProtocol
  const configDirectory = environment?.dataDirectory || environment?.configDirectory || snapshot?.dataDirectory || snapshot?.configDirectory
  const gatewayOrigin = nativeGatewayOrigin() || 'http://127.0.0.1:3101'
  const currentVoiceRaw = runtime?.cascade?.voiceLabel || runtime?.realtimeVoiceLabel || ''
  const currentVoiceName = currentVoiceRaw ? friendlyVoiceName({ label: currentVoiceRaw }) : '尚未获取音色'
  useEffect(() => {
    if (!active || loaded) return undefined
    const abort = new AbortController()
    readNativeEnvironment().then(data => {
      if (!data) throw new Error('请在桌面客户端管理本机 Agent 设置。')
      if (!abort.signal.aborted) {
        setSnapshot(data)
        setDraft({
          agent: data.agent?.protocol || 'none',
          workspace: data.agent?.protocol === 'claude' ? data.agent?.claudeWorkspace || '' : data.agent?.codexWorkspace || '',
        })
        setLoaded(true)
        setError('')
      }
    }).catch(reason => {
      if (!abort.signal.aborted) setError(reason.message)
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
  const save = async withRestart => {
    const settings = {
      AGENT_PROTOCOL: draft.agent,
      ...(draft.agent === 'claude' ? { CLAUDE_WORKSPACE: draft.workspace } : draft.agent === 'codex' ? { CODEX_WORKSPACE: draft.workspace } : {}),
    }
    const data = await configureNativeServices(settings)
    setSnapshot(data)
    onEnvironmentChange?.(data)
    setNotice(data.saved === false ? '没有需要保存的更改。' : data.restartRequired ? '设置已保存，重启本机服务后生效。' : '设置已保存。')
    if (withRestart) await restart()
  }
  return (
    <section ref={panelRef} hidden={!active} className="global-settings-panel" aria-label="全局设置">
      <nav className="settings-nav" aria-label="设置分类">
        <div className="settings-search">
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="搜索设置..."
            aria-label="搜索设置"
          />
          <kbd>{shortcut}</kbd>
        </div>
        <div className="settings-nav-list">
          {groups.map(group => (
            <section key={group.id} className="settings-nav-group" aria-label={group.label}>
              <h2>{group.label}</h2>
              {group.items.map(item => {
                const Icon = PAGE_ICONS[item.icon] || Palette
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
                    <Icon size={16} strokeWidth={1.8} aria-hidden="true" />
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
          <PageIcon size={28} strokeWidth={1.6} aria-hidden="true" />
          <h1>{current?.label || '设置'}</h1>
        </header>

        <div hidden={page !== 'appearance'} className="settings-page-slot">
          <AppearanceSettings onLanguageChange={onLanguageChange} />
        </div>

        <div hidden={page !== 'memory'} className="settings-page-slot">
          <div className="settings-page">
            <section className="settings-card">
              <MemoryControlPanel active={active && page === 'memory'} />
            </section>
          </div>
        </div>

        <div hidden={page !== 'voices'} className="settings-page-slot">
          <div className="settings-page">
            <section className="settings-card">
              <h2>对话音色</h2>
              <div className="settings-voice-now">
                {showVoiceAvatar(currentVoiceName) && <VoiceAvatar name={currentVoiceName} />}
                {voiceIdentityText(currentVoiceName) ? <strong title={currentVoiceName}>{voiceIdentityText(currentVoiceName)}</strong> : null}
              </div>
              <div className="settings-actions">
                <button type="button" onClick={onOpenVoices}>更换</button>
              </div>
            </section>
          </div>
        </div>

        <div hidden={page !== 'connection'} className="settings-page-slot">
          <ConnectionSettings
            active={active}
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
              <h2>执行端</h2>
              <span role="status">{dirty ? '未保存' : loaded ? '已保存' : '待读取'}</span>
              <p>选择执行任务的客户端，登录与授权由对应程序完成。</p>
              <label className="voice-field">
                <span>执行端</span>
                <select
                  aria-label="本地 Agent"
                  value={draft.agent}
                  disabled={busy || !loaded}
                  onChange={event => {
                    workspaceDrafts.current[draft.agent] = draft.workspace
                    const agent = event.target.value
                    setDraft({
                      ...draft,
                      agent,
                      workspace: workspaceDrafts.current[agent] ?? (agent === 'claude' ? snapshot?.agent?.claudeWorkspace || '' : snapshot?.agent?.codexWorkspace || ''),
                    })
                  }}
                >
                  {!['claude', 'codex', 'none'].includes(draft.agent) && <option value={draft.agent} disabled>保留现有执行端：{draft.agent}</option>}
                  <option value="claude">Claude Code</option>
                  <option value="codex">Codex</option>
                  <option value="none">关闭</option>
                </select>
              </label>
              <label className="voice-field">
                <span>工作目录</span>
                <input
                  aria-label="Agent 工作目录"
                  value={draft.workspace}
                  disabled={busy || !loaded}
                  onChange={event => setDraft({ ...draft, workspace: event.target.value })}
                  placeholder="本机项目文件夹绝对路径；留空使用默认"
                />
              </label>
              {needsRestart && <p>已保存的执行端与当前运行不同，重启后生效。</p>}
              <p>当前运行：{runtime?.backend?.label || '尚未获取'} · {running.label}</p>
              {snapshot?.agent?.executables && (
                <p>Claude Code：{snapshot.agent.executables.claude?.installed ? '已安装' : '未安装'} · Codex：{snapshot.agent.executables.codex?.installed ? '已安装' : '未安装'}</p>
              )}
              <div className="settings-actions">
                <button disabled={busy || !loaded || !['claude', 'codex', 'none'].includes(draft.agent)} onClick={() => run(() => save(false))}>保存 Agent 设置</button>
                <button disabled={busy || !loaded || !['claude', 'codex', 'none'].includes(draft.agent)} onClick={() => run(() => save(true))}>保存并重启</button>
                <button disabled={busy} onClick={() => run(restart)}>{stopped ? '重试启动服务' : '重启本机服务'}</button>
                {!loaded && <button disabled={busy} onClick={() => setRevision(value => value + 1)}>重试读取设置</button>}
              </div>
            </section>
            <section className="settings-card">
              <h2>技能与记忆</h2>
              <p>技能由所选执行端原生加载，工作目录影响项目级技能。记忆在「一般 → 记忆」或对话页查看、修改和忘记；切换执行端不会自动复制其配置。</p>
            </section>
          </div>
        </div>

        <div hidden={page !== 'keys'} className="settings-page-slot">
          <div className="settings-page">
            <section className="settings-card">
              <h2>本机密钥</h2>
              <p>密钥只写在本机配置里。网页版请用桌面客户端保存。</p>
              {(active || loaded) && (
                <EnvironmentPanel
                  environment={environment}
                  onEnvironmentChange={onEnvironmentChange}
                  healthRevision={runtime?.gatewayInstanceId || (runtime?.ok ? 'ready' : 'offline')}
                />
              )}
            </section>
          </div>
        </div>

        <div hidden={page !== 'resources'} className="settings-page-slot"><div className="settings-page"><section className="settings-card"><LocalResourcesPanel active={active && page === 'resources'} /></section></div></div>

        <div hidden={page !== 'permissions'} className="settings-page-slot">
          <div className="settings-page">
            <section className="settings-card">
              <h2>麦克风</h2>
              <p>对话听写与克隆录音需要麦克风。系统拒绝后，本应用不能自行打开权限开关。</p>
              <p className="settings-next">下一步：打开系统设置 → 隐私与安全性 → 麦克风，允许聆界，然后重启客户端。</p>
            </section>
          </div>
        </div>

        <div hidden={page !== 'storage'} className="settings-page-slot">
          <div className="settings-page">
            <section className="settings-card">
              <h2>本机数据</h2>
              <p>用户档案、记忆、任务和配置默认保存在 ~/.config/qwaudio/。卸载不会自动删除该目录。记忆备份只含 USER/MEMORY 正文，不含 config.env 里的密钥。</p>
              {configDirectory ? (
                <p className="settings-code">{configDirectory}</p>
              ) : (
                <p>连接桌面客户端后显示实际配置目录。</p>
              )}
            </section>
          </div>
        </div>

        <div hidden={page !== 'network'} className="settings-page-slot">
          <div className="settings-page">
            <section className="settings-card">
              <h2>本机 Gateway</h2>
              <p>应用通过本机网关连接语音与任务后台。没有独立的远程工作机或代理设置。</p>
              <div className="settings-row">
                <div>
                  <strong>服务地址</strong>
                  <small>桌面客户端默认回环地址；网页预览走同源 /api。</small>
                </div>
                <span className="settings-code">{isNativeClient() ? gatewayOrigin : '/api'}</span>
              </div>
              <div className="settings-row">
                <div>
                  <strong>连接</strong>
                  <small>状态来自当前运行时，不是探测外网。</small>
                </div>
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
              <h2>隐私与数据</h2>
              <p>聆界是本地运行的语音前台，不含内置遥测或广告分析。对话音频与任务会发往你选择的语音服务和后台 Agent；供应商可能留存。全双工尚未做硬件验收。用量与额度以供应商控制台为准，本应用显示的是估算。</p>
              <p>API Key 不要写入仓库、对话或记忆备份。配置目录见「存储」。</p>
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
