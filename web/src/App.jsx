import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { APP_RAIL_CORE, APP_RAIL_FOOTER, APP_RAIL_VERTICALS, conversationMicChromeVisible, railItemIsActive } from './app-rail.js'
import { readSurfaceEnabled, writeSurfaceEnabled } from './surface-plugins.js'
import { Icon } from './ui/icons.jsx'
import { TiltPressButton } from './ui/index.js'
import {
  buildConversationTurns,
  discardUserTranscript,
  mergeConversationHistory,
  upsertAssistantTranscript,
  upsertUserTranscript,
  attachTurnPlan,
} from './message-order.js'
import MessageContent from './MessageContent.jsx'
import TurnPlanList from './TurnPlanList.jsx'
import LingoraMark from './LingoraMark.jsx'
import { defaultVoiceStudioView } from './voice-studio-launchpad.js'
import MultimodalComposer from './composer/MultimodalComposer.jsx'
import VideoCallPanel from './composer/VideoCallPanel.jsx'
import { desktopClientTools } from './desktop/client-tools.js'
import TaskArtifacts from './TaskArtifacts.jsx'
import PermissionActions from './PermissionActions.jsx'
import TaskInputRequest from './TaskInputRequest.jsx'
import DesktopFluidOrb from './desktop/DesktopFluidOrb.jsx'
import DesktopSpriteOrb from './desktop/DesktopSpriteOrb.jsx'
import DomainLibraryPanel from './KnowledgeLibraryPanel.jsx'
import ConversationHistory from './ConversationHistory.jsx'
import GlobalSettingsPanel from './GlobalSettingsPanel.jsx'
import OnboardingDialog from './OnboardingDialog.jsx'
import useOnboarding from './useOnboarding.js'
import { LIBRARY_PERSONAS } from './library-personas.js'
import VoiceStudioPanel from './VoiceStudioPanel.jsx'
import { loadServiceFlags } from './service-credentials.js'
import { DEFAULT_SETTINGS_PAGE } from './settings-catalog.js'
import { realtimeProviderLabel } from './header-voice-state.js'
import { desktopOrbClassName, resolveOrbVisualState } from './desktop/orb-presentation.js'
import {
  installNativeGatewayTransport,
  isNativeClient,
  readNativeClientInfo,
  readNativeEnvironment,
  readNativeGatewayHealth,
  startNativeGateway,
} from './desktop-bridge.js'

installNativeGatewayTransport()

const RAIL_ICONS = {
  home: 'home',
  conversation: 'chat',
  podcast: 'waveform',
  gallery: 'books',
  design: 'wand',
  clone: 'fingerprint',
  transcribe: 'file',
  translate: 'translate',
  singing: 'music',
  catalogue: 'faders',
  library: 'list',
  settings: 'gear',
}

import {
  isBuiltinOrbSkin,
} from '../../shared/orb-skin-catalog.mjs'
import { supportsComposerInput } from '../../shared/client-input-capabilities.mjs'
import { setRuntimeLanguage, syncDocumentLanguage, t } from './i18n.js'
import {
  removeAutoDismissedTask,
  removeDeliveredTask,
  removeTaskInPhase,
  taskCanAutoDismiss,
  taskDeliverySettled,
  taskDetail,
  taskNeedsPresentation,
  taskLabel,
  taskView,
} from './task-view.js'
import useRealtimeVoice, {
  realtimeModelStatus,
  realtimeProviderForConnection,
  realtimeProviderSelection,
  shouldClaimReleasedVoice,
} from './realtime/useRealtimeVoice.js'
import { requestedSessionId } from './session.js'
import { initialVoiceEnabled } from './voice-defaults.js'
import {
  applyDesktopClientState,
  desktopCanFinishWaking,
  desktopCanHide,
  desktopHideDeadline,
  desktopTasksActive,
  desktopWorkSettled,
  desktopTasksWorking,
  performDesktopClientAction,
} from './desktop/desktop-hide.js'
import {
  desktopTaskCards,
  desktopTaskElapsedSeconds,
} from './desktop/desktop-task-cards.js'
import {
  advanceDesktopRuntimePresentation,
  desktopBackendRuntime,
  desktopRealtimeRuntime,
  resolveDesktopRuntime,
} from './desktop/desktop-runtime.js'
import {
  spriteAnimationEventForGatewayEvent,
  spriteAnimationForEvent,
} from './desktop/sprite-orb.js'
import {
  applyDesktopClientSettings,
  initialDesktopClientSettings,
} from './desktop/desktop-client-settings.js'
import { apiUrl } from './app-paths.js'
import PermissionActions from './PermissionActions.jsx'
import ConversationAudioPanel from './ConversationAudioPanel.jsx'
import ConversationHeaderControls from './ConversationHeaderControls.jsx'
import { conversationStatus, capturePrimaryAction, hearingFromRms, sessionChip } from './conversation-status.js'
import AudioOrb from './audio-ui/AudioOrb.jsx'
import { headerMicAgentState, sampleRms } from './audio-ui/visualizer.js'

const desktopOrbMode = (
  new URLSearchParams(window.location.search).get('desktop') === 'orb'
)
const initialDesktopSurfaceMode = (
  new URLSearchParams(window.location.search).get('surface') === 'panel'
    ? 'panel'
    : 'orb'
)
const composerEnabled = supportsComposerInput(desktopOrbMode ? 'desktop' : 'web')

function getSessionId() {
  const requested = requestedSessionId(window.location.search)
  if (requested) {
    localStorage.setItem('qwen-audio-agent.session', requested)
    return requested
  }
  const current = localStorage.getItem('qwen-audio-agent.session')
  if (current) return current
  const created = crypto.randomUUID()
  localStorage.setItem('qwen-audio-agent.session', created)
  return created
}

function labelFor(state) {
  return {
    idle: t('待命'),
    listening: t('正在听'),
    processing: t('正在处理'),
    speaking: t('正在说'),
    working: t('正在处理任务'),
    starting: t('正在启动'),
    connecting: t('正在连接语音前台'),
    occupied: t('其他入口正在使用'),
    hidden: t('已隐藏'),
    waking: t('正在显示'),
  }[state] || state
}

function frontendLabel(holder) {
  return holder?.label || {
    desktop: t('桌面端'),
    cli: t('终端'),
    web: 'WebUI',
  }[holder?.type] || t('其他入口')
}

function OrbControlIcon({ type, muted = false, collapsed = false }) {
  if (type === 'microphone') return <Icon name={muted ? 'micOff' : 'mic'} size={20} />
  if (type === 'settings') return <Icon name="gear" size={20} />
  if (type === 'conversation') return <Icon name="chat" size={20} />
  if (type === 'collapse') return <Icon name="caretDown" size={20} />
  if (type === 'tasks') return <span aria-hidden="true"><Icon name={collapsed ? 'caretDown' : 'caretUp'} size={20} /></span>
  return <Icon name={type === 'list' ? 'list' : 'close'} size={20} />
}

function upsertTask(items, taskId, update, fallback) {
  const index = items.findIndex(item => item.id === taskId)
  if (index < 0) return fallback ? [...items, fallback] : items
  const next = [...items]
  next[index] = update(next[index])
  return next
}

export default function App() {
  const [desktopClientSettings, setDesktopClientSettings] = useState(
    () => initialDesktopClientSettings(window.location.search),
  )
  const {
    orbSkinId,
    autoHideSeconds,
    wakeWordEnabled,
  } = desktopClientSettings
  // `t()` reads the module-level runtime language. Keeping a revision in
  // React state makes a language-only settings update repaint this surface
  // without replacing its Gateway WebSocket or Realtime Session.
  const [, setLanguageRevision] = useState(0)
  useEffect(() => {
    const refreshLanguage = () => {
      syncDocumentLanguage()
      setLanguageRevision(value => value + 1)
    }
    window.addEventListener('languagechange', refreshLanguage)
    return () => window.removeEventListener('languagechange', refreshLanguage)
  }, [])
  const [sessionId, setSessionId] = useState(getSessionId)
  const sessionDrafts = useRef(new Map())
  const [voiceSelectionRevision, setVoiceSelectionRevision] = useState(0)
  const [speakerIdentity, setSpeakerIdentity] = useState('')
  const rememberDraft = useCallback(draft => { sessionDrafts.current.set(sessionId, draft) }, [sessionId])
  const [voiceEnabled, setVoiceEnabled] = useState(() => initialVoiceEnabled({
    desktopOrbMode,
  }))
  const [waitingForVoice, setWaitingForVoice] = useState(false)
  const [inputHearing, setInputHearing] = useState(false)
  const [messages, setMessages] = useState([])
  const [, setActivity] = useState(t('正在检查后台 Agent'))
  const [frontend, setFrontend] = useState({ label: 'Realtime Agent' })
  const [realtimeProviders, setRealtimeProviders] = useState([])
  const [realtimeProvider, setRealtimeProvider] = useState(
    () => localStorage.getItem('qwen-audio-agent.realtimeProvider') || '',
  )
  const [modelStatus, setModelStatus] = useState(() => realtimeModelStatus())
  const [videoCallOpen, setVideoCallOpen] = useState(false)
  const videoCallSupported = !desktopOrbMode
    && modelStatus.modelInputModes.includes('video')
    && modelStatus.transportInputModes.includes('video')
  useEffect(() => {
    if (!videoCallSupported) setVideoCallOpen(false)
  }, [videoCallSupported])
  const [providerNotice, setProviderNotice] = useState('')
  const [healthValidated, setHealthValidated] = useState(false)
  const [gatewayRuntime, setGatewayRuntime] = useState('connecting')
  const [backend, setBackend] = useState({
    label: 'Agent',
    enabled: null,
    ready: false,
    status: 'starting',
    code: null,
  })
  const [runtimeSnapshot, setRuntimeSnapshot] = useState(null)
  const [agentTasks, setAgentTasks] = useState([])
  const [taskClock, setTaskClock] = useState(Date.now)
  const [desktopTasksCollapsed, setDesktopTasksCollapsed] = useState(false)
  const [showDomainLibrary, setShowDomainLibrary] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [settingsPage, setSettingsPage] = useState(DEFAULT_SETTINGS_PAGE)
  const [enabledSurfaces, setEnabledSurfaces] = useState(() => readSurfaceEnabled())
  const [desktopTaskLayout, setDesktopTaskLayout] = useState({
    placement: 'below',
    orbOffsetX: 0,
  })
  const [orbDragging, setOrbDragging] = useState(false)
  const [orbDragDirection, setOrbDragDirection] = useState('')
  const [spriteAnimationCues, setSpriteAnimationCues] = useState([])
  const [spriteOrbFailed, setSpriteOrbFailed] = useState(false)
  const [desktopLifecycle, setDesktopLifecycle] = useState('active')
  const digitalHumanMock = digitalHumanMockEnabled({
    search: typeof window === 'undefined' ? '' : window.location.search,
    stored: typeof window === 'undefined' ? '' : window.localStorage.getItem('lingora.digitalHuman') || '',
    env: import.meta.env?.VITE_DIGITAL_HUMAN_MOCK || '',
  })
  const [showVoiceStudio, setShowVoiceStudio] = useState(!desktopOrbMode && !digitalHumanMock)
  const [showTranscript, setShowTranscript] = useState(true)
  const [showDemos, setShowDemos] = useState(false)
  const [studioDemoDraft, setStudioDemoDraft] = useState(null)
  const [studioInitialView, setStudioInitialView] = useState(defaultVoiceStudioView)
  const [studioView, setStudioView] = useState(defaultVoiceStudioView)
  const [studioViewEpoch, setStudioViewEpoch] = useState(0)
  const settingsReturn = useRef(null)
  useEffect(() => {
    if (!showSettings) settingsReturn.current = { showVoiceStudio, showDomainLibrary, studioView }
  }, [showSettings, showVoiceStudio, showDomainLibrary, studioView])
  const returnFromSettings = () => {
    const previous = settingsReturn.current
    setShowSettings(false)
    if (!previous) return
    setShowVoiceStudio(previous.showVoiceStudio)
    setShowDomainLibrary(previous.showDomainLibrary)
    if (previous.showVoiceStudio) {
      setStudioInitialView(previous.studioView)
      setStudioView(previous.studioView)
      setStudioViewEpoch(value => value + 1)
    }
  }

  const [composerDraft, setComposerDraft] = useState(null)
  const [nativeEnvironment, setNativeEnvironment] = useState(null)
  const onboarding = useOnboarding({ enabled: !desktopOrbMode, onEnvironmentChange: setNativeEnvironment })
  const [transcriptionScene, setTranscriptionScene] = useState('transcribe')
  const [nativeClient, setNativeClient] = useState(null)
  const [nativeGateway, setNativeGateway] = useState(null)
  const [desktopSurfaceMode, setDesktopSurfaceMode] = useState(
    initialDesktopSurfaceMode,
  )
  const [lastInteractionAt, setLastInteractionAt] = useState(Date.now)
  const activeVoiceResponse = useRef('')
  const currentTurnId = useRef('')
  const responseTurnMap = useRef(new Map())
  const agentTurnIds = useRef(new Set())
  const taskDismissTimers = useRef(new Map())
  const messagesRef = useRef(null)
  const taskToFocus = useRef(null)
  const stickToBottom = useRef(true)
  const orbDrag = useRef(null)
  const spriteAnimationCueId = useRef(0)
  const runtimeReadyAnnounced = useRef(false)
  const previousTasksActive = useRef(false)
  const workSettledAtRef = useRef(Date.now())
  const autoHideStateRef = useRef(null)
  const autoHideRequestedDeadlineRef = useRef(0)
  const lastWakeAtRef = useRef(0)
  const previousDesktopLifecycle = useRef('active')
  const gatewayCommandsRef = useRef(null)
  const pendingTaskCommands = useRef(new Set())
  const sessionIdRef = useRef(sessionId)
  sessionIdRef.current = sessionId
  const spriteAnimationCue = spriteAnimationCues[0] || null

  useEffect(() => {
    if (showDomainLibrary && !enabledSurfaces.has('library')) setShowDomainLibrary(false)
  }, [enabledSurfaces, showDomainLibrary])

  useEffect(() => {
    let cancelled = false
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
    const resolveGateway = async info => {
      if (!info) return null
      let gateway = await readNativeGatewayHealth()
      if (!gateway?.reachable) {
        const started = await startNativeGateway()
        if (!started?.ok) return { ...gateway, reachable: false, error: '本机服务启动失败，可在模型与配置中重试。' }
      }
      // The launcher returns before a cold Gateway has necessarily completed
      // its health transition. Keep the header truthful instead of freezing
      // the initial offline result for the lifetime of the app.
      // A bundled Gateway may spend several seconds loading the local Agent
      // backend on a cold start. Keep the header in "connecting" during that
      // window instead of presenting a false offline state to the user.
      for (let attempt = 0; attempt < 80 && !gateway?.reachable; attempt += 1) {
        if (attempt > 0) await sleep(250)
        gateway = await readNativeGatewayHealth()
      }
      return gateway
    }
    readNativeClientInfo()
      .then(async info => {
        if (!info) return [null, null]
        if (!cancelled) setNativeClient(info)
        const environment = await readNativeEnvironment()
        if (!cancelled) setNativeEnvironment(environment)
        return [info, environment && !environment.services?.DASHSCOPE_API_KEY
          ? await readNativeGatewayHealth()
          : await resolveGateway(info)]
      })
      .then(([info, gateway]) => {
        if (cancelled) return
        setNativeClient(info)
        setNativeGateway(gateway)
      })
      .catch(() => {
        // Browser mode and older clients simply stay on the web identity.
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (isNativeClient()) return undefined
    let cancelled = false
    loadServiceFlags().then(services => {
      if (!cancelled) {
        setNativeEnvironment(current => ({
          ...(current || {}),
          services: { ...(current?.services || {}), ...services },
        }))
      }
    }).catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!desktopOrbMode) return undefined
    const bridge = window.qwenAudioAgentDesktop
    if (typeof bridge?.onClientSettings !== 'function') return undefined
    return bridge.onClientSettings(settings => {
      setDesktopClientSettings(current => applyDesktopClientSettings(
        current,
        settings,
      ))
      if (settings.orbSkin) setSpriteOrbFailed(false)
      if (settings.language) {
        setRuntimeLanguage(settings.language)
        setLanguageRevision(value => value + 1)
      }
    })
  }, [])

  useEffect(() => {
    const persistSession = window.qwenAudioAgentDesktop?.setConversationSession
    if (!desktopOrbMode || typeof persistSession !== 'function') return
    void persistSession(sessionId).catch(() => {})
  }, [sessionId])

  const noteInteraction = useCallback(() => {
    setLastInteractionAt(Date.now())
  }, [])

  const changeDesktopSurface = useCallback(async mode => {
    const bridge = window.qwenAudioAgentDesktop
    if (!desktopOrbMode || !bridge?.setSurface) return
    try {
      const result = await bridge.setSurface(mode)
      setDesktopSurfaceMode(result?.mode === 'panel' ? 'panel' : 'orb')
      noteInteraction()
    } catch {
      // A rejected host transition leaves the current presentation intact.
    }
  }, [noteInteraction])

  const openTaskPanel = useCallback(taskId => {
    taskToFocus.current = taskId
    void changeDesktopSurface('panel')
  }, [changeDesktopSurface])

  const triggerSpriteAnimation = useCallback((eventName, { priority = false } = {}) => {
    if (!desktopOrbMode || isBuiltinOrbSkin(orbSkinId)) return
    const name = spriteAnimationForEvent(eventName)
    if (!name) return
    spriteAnimationCueId.current += 1
    const cue = { id: spriteAnimationCueId.current, name }
    setSpriteAnimationCues(current => (
      priority ? [cue, ...current] : [...current, cue]
    ))
  }, [orbSkinId])

  const completeSpriteAnimationCue = useCallback(id => {
    setSpriteAnimationCues(current => (
      current[0]?.id === id ? current.slice(1) : current
    ))
  }, [])

  const respondToPermission = useCallback(async (taskId, permission, decision) => {
    const commandKey = `permission:${permission?.id}`
    if (!permission?.id || permission.submitting || pendingTaskCommands.current.has(commandKey)) return
    pendingTaskCommands.current.add(commandKey)
    setAgentTasks(items => upsertTask(
      items,
      taskId,
      task => ({
        ...task,
        authorization: {
          ...task.authorization,
          submitting: true,
          error: null,
        },
      }),
    ))
    try {
      await gatewayCommandsRef.current.respondPermission(permission.id, decision)
    } catch (error) {
      if (['permission_not_found', 'task_not_found'].includes(error.code)) {
        setAgentTasks(items => upsertTask(
          items,
          taskId,
          task => task.authorization?.id === permission.id
            ? { ...task, authorization: null } : task,
        ))
        return
      }
      setAgentTasks(items => upsertTask(
        items,
        taskId,
        task => task.authorization?.id !== permission.id ? task : ({
          ...task,
          authorization: task.authorization
            ? {
                ...task.authorization,
                submitting: false,
                error: t('没有提交成功：{message}', { message: error.message }),
              }
            : null,
        }),
      ))
    } finally {
      pendingTaskCommands.current.delete(commandKey)
    }
  }, [])

  const respondToTaskInput = useCallback(async (taskId, request, response) => {
    const commandKey = `input:${request?.id}`
    if (!request?.id || request.submitting || pendingTaskCommands.current.has(commandKey)) return
    pendingTaskCommands.current.add(commandKey)
    const updateRequest = patch => setAgentTasks(items => upsertTask(items, taskId,
      task => task.inputRequest?.id === request.id
        ? { ...task, inputRequest: { ...task.inputRequest, ...patch } } : task))
    updateRequest({ submitting: true, error: null })
    try {
      await gatewayCommandsRef.current.respondToInput(taskId, request.id, response)
    } catch (error) {
      if (['input_not_found', 'task_not_found'].includes(error.code)) {
        setAgentTasks(items => upsertTask(items, taskId, task => (
          task.inputRequest?.id === request.id ? { ...task, inputRequest: null } : task
        )))
      } else {
        updateRequest({ submitting: false, error: t('没有提交成功：{message}', { message: error.message }) })
      }
    } finally {
      pendingTaskCommands.current.delete(commandKey)
    }
  }, [])

  const cancelAgentTask = useCallback(async task => {
    const commandKey = `cancel:${task?.id}`
    if (!task?.id || !['scheduled', 'queued', 'running', 'delegated', 'finalizing'].includes(task.phase)
      || pendingTaskCommands.current.has(commandKey)) return
    const cancelTask = gatewayCommandsRef.current?.cancelTask
    if (typeof cancelTask !== 'function') return
    pendingTaskCommands.current.add(commandKey)
    setAgentTasks(items => upsertTask(
      items,
      task.id,
      current => ({ ...current, phase: 'cancelling', cancelError: null }),
    ))
    try {
      const cancelled = await cancelTask(task.id)
      if (!cancelled) return
      setAgentTasks(items => upsertTask(
        items,
        task.id,
        current => taskView(cancelled, current),
        taskView(cancelled),
      ))
    } catch (error) {
      setAgentTasks(items => upsertTask(
        items,
        task.id,
        current => current.phase === 'cancelling'
          ? { ...current, phase: task.phase, cancelError: t('取消失败：{message}', { message: error.message }) }
          : current,
      ))
    } finally {
      pendingTaskCommands.current.delete(commandKey)
    }
  }, [])

  useLayoutEffect(() => {
    // The orb does not mount the message list. Opening a panel (or a new
    // session) should follow the latest message, even if history is unchanged.
    stickToBottom.current = true
  }, [desktopSurfaceMode, sessionId])

  useLayoutEffect(() => {
    const container = messagesRef.current
    if (desktopSurfaceMode === 'panel' && taskToFocus.current && container) {
      const target = container.querySelector(`[data-task-id="${CSS.escape(taskToFocus.current)}"]`)
      taskToFocus.current = null
      if (target) {
        stickToBottom.current = false
        target.scrollIntoView({ block: 'center' })
        target.focus({ preventScroll: true })
        return
      }
    }
    if (container && stickToBottom.current) {
      container.scrollTop = container.scrollHeight
    }
  }, [messages, agentTasks, desktopSurfaceMode, sessionId])

  useEffect(() => () => {
    taskDismissTimers.current.forEach(timer => clearTimeout(timer))
    taskDismissTimers.current.clear()
  }, [])

  useEffect(() => {
    let cancelled = false
    let refreshTimer
    const refresh = () => fetch(apiUrl('health'), { cache: 'no-store' })
      .then(async response => ({ response, payload: await response.json() }))
      .then(({ response, payload }) => {
        if (cancelled) return
        const gatewayReady = response.ok && payload.ok !== false
        setRuntimeSnapshot(payload)
        const backendPayload = payload.backend || {}
        const backendEnabled = backendPayload.enabled !== false && Boolean(
          backendPayload.kind || backendPayload.protocol,
        )
        const label = payload.backend?.label || payload.backend?.kind || 'Agent'
        setFrontend({
          label: payload.realtimeLabel || payload.realtimeProvider || 'Realtime Agent',
        })
        setRealtimeProviders(payload.realtimeProviders || [])
        setModelStatus(realtimeModelStatus(payload))
        // A front end persisted by an earlier visit may no longer exist on this
        // server (removed provider, different deployment). Sending it would be
        // refused on every connect, so the stale selection is dropped in favour
        // of the server default instead of leaving the client stuck.
        setRealtimeProvider(current => {
          const selection = realtimeProviderSelection(current, payload)
          setProviderNotice(selection.notice)
          if (selection.provider !== current) {
            localStorage.removeItem('qwen-audio-agent.realtimeProvider')
          }
          return selection.provider
        })
        setGatewayRuntime(gatewayReady ? 'ready' : 'failed')
        setHealthValidated(gatewayReady)
        setBackend({
          label,
          enabled: backendEnabled,
          ready: gatewayReady && (
            backendEnabled ? backendPayload.ok === true : true
          ),
          status: backendPayload.status || (
            backendEnabled ? 'starting' : 'not_configured'
          ),
          code: backendPayload.code || null,
          error: backendPayload.error || '',
          url: payload.backend?.uiPath || payload.backend?.baseUrl || '',
        })
        setActivity(response.ok ? t('Gateway 已连接') : t('能力服务尚未连接'))
        if (desktopOrbMode || isNativeClient()) {
          const backendSettled = !backendEnabled || [
            'ready',
            'failed',
          ].includes(backendPayload.status)
          refreshTimer = setTimeout(refresh, backendSettled ? 3000 : 500)
        }
      })
      .catch(() => {
        if (cancelled) return
        setGatewayRuntime('failed')
        setHealthValidated(false)
        setActivity(t('qwen-audio-agent Gateway 尚未连接'))
        if (desktopOrbMode || isNativeClient()) refreshTimer = setTimeout(refresh, 1000)
      })
    refresh()
    return () => {
      cancelled = true
      clearTimeout(refreshTimer)
    }
  }, [])

  const updateUserTranscript = useCallback((event, final = false) => {
    const id = event.turnId ? `user:${event.turnId}` : crypto.randomUUID()
    setMessages(items => upsertUserTranscript(items, {
        id,
        content: event.content,
        turnId: event.turnId,
        final,
      }))
    if (final) noteInteraction()
  }, [noteInteraction])

  const updateVoiceMessage = useCallback((event, final = false) => {
    const responseId = event.responseId || activeVoiceResponse.current
    if (!responseId) return
    activeVoiceResponse.current = responseId
    const id = `voice:${responseId}`
    const trackedTurnId = responseTurnMap.current.get(responseId) || event.turnId || currentTurnId.current
    setMessages(items => upsertAssistantTranscript(items, {
      id,
      content: event.content,
      turnId: trackedTurnId,
      taskId: event.taskId,
      taskIds: event.taskIds,
      origin: event.origin,
      citations: event.citations,
      final,
    }))
  }, [])

  const onRealtimeEvent = useCallback(event => {
    const animationEvent = spriteAnimationEventForGatewayEvent(event)
    if (animationEvent) {
      triggerSpriteAnimation(animationEvent)
    }
    if (event.type === 'turn.started') {
      currentTurnId.current = event.turnId || ''
      activeVoiceResponse.current = ''
      stickToBottom.current = true
      setActivity(t('正在听你说'))
    }
    if (event.type === 'gateway.disconnected') {
      setActivity(t('qwen-audio-agent Gateway 已断开，正在重连'))
      setAgentTasks(items => items.map(task => (
        [
          'queued',
          'running',
          'delegated',
          'finalizing',
          'cancelling',
          'responding',
        ].includes(task.phase)
          ? { ...task, phase: 'disconnected' }
          : task
      )))
    }
    void applyDesktopClientState(event, {
      desktop: desktopOrbMode,
      bridge: window.qwenAudioAgentDesktop,
      onLifecycle: setDesktopLifecycle,
      lastWakeAt: lastWakeAtRef.current,
    }).catch(() => {})
    if (
      event.type === 'voice.sleep'
      && event.state === 'detected'
      && desktopOrbMode
    ) {
      window.qwenAudioAgentDesktop?.wake()
    }
    if (event.type === 'session.recovered') {
      if (sessionIdRef.current !== sessionId) return
      setMessages(items => mergeConversationHistory(items, event.messages || []))
      const serverTasks = event.tasks || []
      const byId = new Map(serverTasks.map(task => [task.id, task]))
      setAgentTasks(items => {
        const known = new Set(items.map(task => task.id))
        const reconciled = items.flatMap(task => {
          const current = byId.get(task.id)
          if (current && (taskDeliverySettled(current) || taskCanAutoDismiss(current))) return []
          if (current) return [taskView(current, task)]
          if (task.phase !== 'disconnected') return [task]
          return [{
            ...task,
            phase: 'failed',
            error: t('网关重连后未找到这次后台执行，请重新提交。'),
          }]
        })
        serverTasks
          .filter(task => taskNeedsPresentation(task) && !known.has(task.id))
          .reverse()
          .forEach(task => reconciled.push(taskView(task)))
        return reconciled
      })
    }
    if (event.type === 'voice.deactivated') {
      setVoiceEnabled(false)
      setWaitingForVoice(false)
      setActivity(t('{holder}正在使用语音', { holder: frontendLabel(event.holder) }))
    }
    if (
      event.type === 'voice.ownership'
      && event.state === 'busy'
      && voiceEnabled
    ) {
      setVoiceEnabled(false)
      setWaitingForVoice(false)
      setActivity(t('{holder}正在使用语音', { holder: frontendLabel(event.holder) }))
    }
    if (event.type === 'voice.ownership' && event.state === 'available') {
      if (shouldClaimReleasedVoice(event, waitingForVoice)) {
        setWaitingForVoice(false)
        setVoiceEnabled(true)
        setActivity(t('正在接入语音'))
      } else if (!voiceEnabled) {
        setActivity(t('待命'))
      }
    }
    if (event.type === 'voice.state') {
      if (
        event.turnId
        && event.turnId !== currentTurnId.current
        && event.origin === 'model'
      ) return
      if (event.state === 'listening') setActivity(t('正在听你说'))
      if (event.state === 'processing' && !agentTurnIds.current.has(currentTurnId.current)) {
        setActivity(t('正在处理'))
      }
      if (event.state === 'idle' && !agentTurnIds.current.has(currentTurnId.current)) {
        setActivity(t('待命'))
      }
    }
    if (event.type === 'transcript.delta' && event.role === 'user') {
      updateUserTranscript(event)
    }
    if (event.type === 'transcript.final' && event.role === 'user') {
      updateUserTranscript(event, true)
    }
    if (event.type === 'transcript.discard' && event.role === 'user') {
      setMessages(items => discardUserTranscript(items, event.turnId))
    }
    if (event.type === 'turn.plan' && event.responseId) {
      const responseId = event.responseId
      const id = `voice:${responseId}`
      const turnId = responseTurnMap.current.get(responseId) || event.turnId || currentTurnId.current
      setMessages(items => attachTurnPlan(items, {
        id,
        turnId,
        plan: {
          intents: event.intents || [],
          commands: event.commands || [],
        },
      }))
    }
    if (event.type === 'response.started') {
      activeVoiceResponse.current = event.responseId
      if (event.turnId) {
        responseTurnMap.current.set(event.responseId, event.turnId)
        if (responseTurnMap.current.size > 100) {
          responseTurnMap.current.delete(responseTurnMap.current.keys().next().value)
        }
      }
      if (
        event.turnId === currentTurnId.current
        && !agentTurnIds.current.has(event.turnId)
      ) {
        setActivity(t('正在回复'))
      }
    }
    if (event.type === 'transcript.delta' && event.role === 'assistant') updateVoiceMessage(event)
    if (event.type === 'transcript.final' && event.role === 'assistant') updateVoiceMessage(event, true)
    if (event.type === 'response.interrupted') {
      const id = `voice:${event.responseId}`
      setMessages(items => items.map(message => (
        message.id === id
          ? { ...message, interrupted: true, live: false }
          : message
      )))
    }
    if (event.type === 'task.accepted') {
      const task = event.task
      if (task.turnId) agentTurnIds.current.add(task.turnId)
      if (!task.turnId || task.turnId === currentTurnId.current) {
        setActivity(t('正在处理'))
      }
      setAgentTasks(items => upsertTask(
        items,
        task.id,
        current => taskView(task, current),
        taskView(task),
      ))
    }
    if (event.type === 'task.running') {
      const task = event.task
      if (task.turnId) agentTurnIds.current.add(task.turnId)
      if (!task.turnId || task.turnId === currentTurnId.current) {
        setActivity(t('正在处理'))
      }
      setAgentTasks(items => upsertTask(
        items,
        task.id,
        current => ({
          ...current,
          elapsedMs: task.elapsedMs || 0,
          phase: 'running',
        }),
        {
          id: task.id,
          kind: task.kind,
          objective: task.objective,
          createdAt: task.createdAt,
          startedAt: task.startedAt,
          elapsedMs: task.elapsedMs || 0,
          phase: 'running',
          turnId: task.turnId,
        },
      ))
    }
    if (event.type === 'task.progress') {
      const progress = event.task
      if (!progress.turnId || progress.turnId === currentTurnId.current) {
        setActivity(t('正在处理 · {seconds} 秒', { seconds: Math.round(progress.elapsedMs / 1000) }))
      }
      setAgentTasks(items => upsertTask(
        items,
        progress.id,
        task => taskView(progress, task),
        taskView(progress),
      ))
    }
    if (event.type === 'task.updated') {
      const task = event.task
      setAgentTasks(items => upsertTask(
        items,
        task.id,
        current => taskView(task, current),
        taskView(task),
      ))
    }
    if (event.type === 'task.delegated') {
      const task = event.task
      if (!task.turnId || task.turnId === currentTurnId.current) {
        setActivity(t('进行中'))
      }
      setAgentTasks(items => upsertTask(
        items,
        task.id,
        current => taskView(task, current),
        taskView(task),
      ))
    }
    if (
      event.type === 'task.finalizing'
      || event.type === 'task.cancelling'
    ) {
      const task = event.task
      if (!task.turnId || task.turnId === currentTurnId.current) {
        setActivity(event.type === 'task.finalizing'
          ? t('正在整理项目结果')
          : t('正在取消'))
      }
      setAgentTasks(items => upsertTask(
        items,
        task.id,
        current => taskView(task, current),
        taskView(task),
      ))
    }
    if (
      event.type === 'task.permission.requested'
      || event.type === 'task.permission.resolved'
      || event.type === 'task.input.requested'
      || event.type === 'task.input.resolved'
    ) {
      const task = event.task
      if (event.type === 'task.permission.requested') {
        setActivity(t('等待你的确认'))
      } else if (event.type === 'task.input.requested') {
        setActivity(t('等待你的回答'))
      } else {
        setActivity(t('正在继续处理'))
      }
      setAgentTasks(items => upsertTask(
        items,
        task.id,
        current => taskView(task, current),
        taskView(task),
      ))
    }
    if (event.type === 'task.completed') {
      const completed = event.task
      if (completed.turnId) agentTurnIds.current.delete(completed.turnId)
      if (!completed.turnId || completed.turnId === currentTurnId.current) {
        setActivity(completed.notificationStatus === 'none' ? t('处理完成') : t('正在准备回复'))
      }
      setAgentTasks(items => upsertTask(
        items,
        completed.id,
        task => taskView(completed, task),
        taskView(completed),
      ))
      clearTimeout(taskDismissTimers.current.get(completed.id))
      taskDismissTimers.current.delete(completed.id)
      if (taskCanAutoDismiss(completed)) {
        taskDismissTimers.current.set(completed.id, setTimeout(() => {
          // A resumed task, a newer completion or a late artifact must survive
          // an older status card's timer. Never acknowledge playback here.
          setAgentTasks(items => removeAutoDismissedTask(items, completed))
          setActivity(current => current === t('处理完成') ? t('待命') : current)
          taskDismissTimers.current.delete(completed.id)
        }, 3000))
      }
    }
    if (event.type === 'task.notification.delivered') {
      const delivered = event.task
      // Delivery is acknowledged after playback ends. The assistant transcript
      // may already have removed this card, so never upsert it again here.
      setAgentTasks(items => removeDeliveredTask(items, delivered.id))
    }
    if (event.type === 'task.failed') {
      const failed = event.task
      if (failed.turnId) agentTurnIds.current.delete(failed.turnId)
      if (!failed.turnId || failed.turnId === currentTurnId.current) {
        setActivity(t('后台失败：{error}', { error: failed.error }))
      }
      setAgentTasks(items => upsertTask(
        items,
        failed.id,
        task => ({ ...taskView(failed, task), phase: 'failed' }),
        { ...taskView(failed), phase: 'failed' },
      ))
    }
    if (event.type === 'task.cancelled') {
      const cancelled = event.task
      if (cancelled.turnId) agentTurnIds.current.delete(cancelled.turnId)
      if (!cancelled.turnId || cancelled.turnId === currentTurnId.current) {
        setActivity(t('已取消'))
      }
      setAgentTasks(items => upsertTask(
        items,
        cancelled.id,
        task => ({ ...taskView(cancelled, task), phase: 'cancelled' }),
        { ...taskView(cancelled), phase: 'cancelled' },
      ))
      clearTimeout(taskDismissTimers.current.get(cancelled.id))
      taskDismissTimers.current.set(cancelled.id, setTimeout(() => {
        setAgentTasks(items => removeTaskInPhase(
          items,
          cancelled.id,
          'cancelled',
        ))
        setActivity(current => current === t('已取消') ? t('待命') : current)
        taskDismissTimers.current.delete(cancelled.id)
      }, 3000))
    }
    if (event.type === 'transcript.final' && event.role === 'assistant') {
      if (event.turnId === currentTurnId.current) setActivity(t('待命'))
      const presentedTaskIds = new Set(
        event.taskIds?.length ? event.taskIds : [event.taskId].filter(Boolean),
      )
      setAgentTasks(items => items.filter(task => (
        !presentedTaskIds.has(task.id)
        || !['responding', 'completed'].includes(task.phase)
      )))
    }
  }, [
    sessionId,
    updateUserTranscript,
    updateVoiceMessage,
    voiceEnabled,
    waitingForVoice,
    triggerSpriteAnimation,
  ])

  // Keep the microphone alive while the desktop orb is hidden and the wake
  // word is enabled, even if the user has muted the realtime conversation.
  // Microphone mute leaves output playback active; wake-word detection still
  // needs a live input stream to resume on "你好千问" while hidden.
  const voiceEnabledForWakeWord = (
    desktopOrbMode
    && desktopLifecycle === 'hidden'
    && wakeWordEnabled
  )
  const voice = useRealtimeVoice({
    sessionId,
    // Conversation chrome owns the Gateway's single realtime client slot.
    // Studio, library, and settings must not claim it.
    connect: desktopOrbMode || conversationMicChromeVisible({
      showVoiceStudio,
      showDomainLibrary,
      showSettings,
    }),
    enabled: voiceEnabled || voiceEnabledForWakeWord,
    suspended: desktopOrbMode && desktopLifecycle === 'hidden' && !wakeWordEnabled,
    outputMuted: false,
    // WebUI and desktop share one control contract: the toggle only changes
    // microphone capture and never closes or interrupts the output stream.
    inputOnlyMute: true,
    wakeWordOnly: voiceEnabledForWakeWord,
    clientType: desktopOrbMode ? 'desktop' : 'web',
    clientLabel: desktopOrbMode ? t('桌面端') : 'WebUI',
    clientStates: desktopOrbMode ? ['sleeping'] : [],
    clientTools: desktopOrbMode ? desktopClientTools : [],
    clientPresence: desktopOrbMode
      ? (desktopLifecycle === 'hidden' ? 'sleeping' : 'active')
      : undefined,
    realtimeProvider: realtimeProviderForConnection(
      realtimeProvider,
      healthValidated,
    ),
    onEvent: onRealtimeEvent,
    onInputError: message => {
      setVoiceEnabled(false)
      setWaitingForVoice(false)
      setActivity(message)
    },
    onClientAction: event => performDesktopClientAction(event, {
      desktop: desktopOrbMode,
      bridge: window.qwenAudioAgentDesktop,
      onLifecycle: setDesktopLifecycle,
    }),
    onWakeWordAudio: (audio, sampleRate) => {
      window.qwenAudioAgentDesktop?.acceptWakeWordAudio(audio, sampleRate)
    },
  })
  gatewayCommandsRef.current = voice
  const lifecycleTransition = (
    desktopOrbMode && desktopLifecycle !== 'active'
  )
  const voiceConnectionError = (
    !showVoiceStudio
    && !lifecycleTransition
    && voice.connectionState === 'unavailable'
  )
  const desktopRuntime = resolveDesktopRuntime({
    gateway: gatewayRuntime,
    realtime: desktopRealtimeRuntime(voice.connectionState),
    backend: desktopBackendRuntime(backend),
  })
  const desktopHasWorkingTasks = desktopOrbMode && desktopTasksWorking(agentTasks)
  // 统一视觉状态仲裁：生命周期 → 异常 → 对话态 → 后台态。
  // 后台工作态仅在桌面悬浮球展示；等待授权由播报和任务卡片承载，
  // 不占用 Agent 动画状态。WebUI 也由任务卡片承载同类信息。
  const orbVisualState = resolveOrbVisualState({
    lifecycle: desktopLifecycle,
    runtimeState: desktopOrbMode ? desktopRuntime.overall : null,
    connectionError: !desktopOrbMode && voiceConnectionError,
    connecting: !desktopOrbMode
      && voiceEnabled
      && voice.connectionState === 'connecting',
    ownershipBusy: voice.ownership.state === 'busy',
    voiceState: voice.visualState || voice.state,
    tasksWorking: desktopHasWorkingTasks,
  })
  // VoiceStudio is a separate task surface. A stale realtime conversation
  // error must not paint its chrome red after the Gateway has recovered.
  const headerOrbVisualState = showVoiceStudio
    ? 'idle'
    : orbVisualState
  const conversation = conversationStatus({
    connectionState: voice.connectionState,
    voiceState: voice.state,
    enabled: voiceEnabled,
    inputReady: voice.inputReady,
    outputActive: voice.outputActive,
    error: voice.error,
    ownership: voice.ownership.state,
    blocked: voice.connectionBlocked,
    inputHearing,
  })
  const voiceChip = sessionChip(conversation)
  const micChrome = headerMicAgentState(conversation.phase)
  const headerMicState = conversation.phase === 'listening'
    ? 'listening'
    : conversation.phase === 'speaking'
      ? 'speaking'
      : conversation.phase === 'thinking' || conversation.phase === 'connecting'
        ? 'thinking'
        : conversation.phase === 'muted'
          ? 'muted'
          : voiceEnabled ? 'starting' : 'off'

  const readVoiceSamples = voice.readAudioSamples
  useEffect(() => {
    if (!voiceEnabled) {
      setInputHearing(false)
      return undefined
    }
    let last = false
    const timer = setInterval(() => {
      const hearing = hearingFromRms(sampleRms(readVoiceSamples?.('input')))
      if (hearing === last) return
      last = hearing
      setInputHearing(hearing)
    }, 32)
    return () => clearInterval(timer)
  }, [voiceEnabled, readVoiceSamples])
  const authorizationTask = agentTasks.find(
    task => task.authorization?.status === 'pending',
  )

  useEffect(() => {
    if (!desktopOrbMode) return
    const current = desktopRuntime.overall
    const presentation = advanceDesktopRuntimePresentation({
      current,
      readyAnnounced: runtimeReadyAnnounced.current,
    })
    runtimeReadyAnnounced.current = presentation.readyAnnounced
    if (presentation.cue) triggerSpriteAnimation(presentation.cue)
  }, [desktopRuntime.overall, triggerSpriteAnimation])

  const desktopCards = useMemo(
    () => desktopOrbMode ? desktopTaskCards(agentTasks) : [],
    [agentTasks],
  )
  useEffect(() => {
    if (!desktopCards.length) setDesktopTasksCollapsed(false)
  }, [desktopCards.length])

  useEffect(() => {
    if (!desktopOrbMode) return undefined
    window.qwenAudioAgentDesktop?.loadSurface?.()
      .then(result => setDesktopSurfaceMode(
        result?.mode === 'panel' ? 'panel' : 'orb',
      ))
      .catch(() => {})
    return undefined
  }, [])

  useEffect(() => {
    if (!desktopOrbMode) return undefined
    return window.qwenAudioAgentDesktop?.onTaskCardPlacement?.(
      setDesktopTaskLayout,
    )
  }, [])

  useEffect(() => {
    if (!desktopOrbMode) return undefined
    window.qwenAudioAgentDesktop?.setTaskCardCount(
      desktopSurfaceMode === 'panel'
        ? desktopCards.length
        : desktopTasksCollapsed ? 0 : desktopCards.length,
    )
    return undefined
  }, [desktopCards.length, desktopSurfaceMode, desktopTasksCollapsed])

  useEffect(() => {
    if (!desktopOrbMode) return undefined
    return () => window.qwenAudioAgentDesktop?.setTaskCardCount(0)
  }, [])
  const ownershipLabel = voice.ownership.holder
    ? frontendLabel(voice.ownership.holder)
    : ''

  const workSettled = desktopWorkSettled({
    tasks: agentTasks,
    voiceState: voice.visualState || voice.state,
  })
  const tasksActive = desktopTasksActive(agentTasks)

  useEffect(() => {
    if (!tasksActive) return undefined
    const timer = setInterval(() => setTaskClock(Date.now()), 1_000)
    return () => clearInterval(timer)
  }, [tasksActive])

  useEffect(() => {
    if (!desktopOrbMode) return
    if (!tasksActive && previousTasksActive.current) {
      const settledAt = Date.now()
      workSettledAtRef.current = settledAt
    }
    previousTasksActive.current = tasksActive
  }, [tasksActive])

  useEffect(() => {
    if (!desktopOrbMode) return undefined
    const bridge = window.qwenAudioAgentDesktop
    if (!bridge) return undefined
    const applyLifecycle = lifecycle => {
      if (!lifecycle?.state) return
      if (
        lifecycle.state === 'waking'
        && previousDesktopLifecycle.current !== 'waking'
      ) {
        triggerSpriteAnimation('wake', { priority: true })
      }
      previousDesktopLifecycle.current = lifecycle.state
      setDesktopLifecycle(lifecycle.state)
      if (lifecycle.state === 'waking') lastWakeAtRef.current = Date.now()
      if (lifecycle.reason === 'activity') noteInteraction()
      if (lifecycle.state === 'hidden') {
        // Main has already collapsed a visible conversation panel before an
        // explicit sleep. Mirror that authoritative surface transition so a
        // later wake cannot render the panel inside the compact orb window.
        setDesktopSurfaceMode('orb')
        setActivity(t('已隐藏'))
      }
      if (lifecycle.state === 'waking') setActivity(t('正在显示悬浮球'))
      if (lifecycle.state === 'active' && lifecycle.reason === 'ready') {
        setActivity(t('待命'))
        noteInteraction()
      }
    }
    const dispose = bridge.onLifecycle(applyLifecycle)
    bridge.loadLifecycle().then(applyLifecycle).catch(() => {})
    const onInteraction = () => noteInteraction()
    window.addEventListener('pointerdown', onInteraction)
    window.addEventListener('keydown', onInteraction)
    return () => {
      dispose()
      window.removeEventListener('pointerdown', onInteraction)
      window.removeEventListener('keydown', onInteraction)
    }
  }, [noteInteraction, triggerSpriteAnimation])

  useEffect(() => {
    if (!desktopOrbMode || desktopLifecycle !== 'waking') return
    // Presence readiness describes whether the desktop surface can finish
    // waking, not whether microphone capture has initialized. Keeping those
    // lifecycles separate prevents a slow/denied microphone from leaving the
    // orb permanently in `waking`, which would also disable inactivity sleep.
    if (desktopCanFinishWaking(voice.connectionState)) {
      window.qwenAudioAgentDesktop?.lifecycleReady()
    }
  }, [
    desktopLifecycle,
    voice.connectionState,
  ])

  // 快捷键/托盘唤起恢复 Gateway presence；Realtime 连接在休眠期间保持。
  const wakeGateway = voice.wake
  const publishClientEvent = voice.publishClientEvent
  useEffect(() => {
    if (!desktopOrbMode || desktopLifecycle !== 'waking') return
    wakeGateway()
  }, [desktopLifecycle, wakeGateway])

  autoHideStateRef.current = {
    desktopLifecycle,
    desktopSurfaceMode,
    lastInteractionAt,
    connectionState: voice.connectionState,
    visualError: voice.visualError,
    workSettled,
  }

  useEffect(() => {
    if (!desktopOrbMode || autoHideSeconds === 0) return undefined
    const check = () => {
      const current = autoHideStateRef.current
      if (!current || current.desktopSurfaceMode === 'panel') return
      if (!desktopCanHide({
        settled: current.workSettled,
        connectionState: current.connectionState,
        visualError: current.visualError,
        lifecycle: current.desktopLifecycle,
      })) return
      const deadline = desktopHideDeadline({
        lastInteractionAt: current.lastInteractionAt,
        workSettledAt: workSettledAtRef.current,
        timeoutSeconds: autoHideSeconds,
      })
      if (
        Date.now() < deadline
        || autoHideRequestedDeadlineRef.current === deadline
      ) return
      if (publishClientEvent('desktop.presence.sleep_requested', {
        idle_ms: autoHideSeconds * 1000,
      })) {
        autoHideRequestedDeadlineRef.current = deadline
      }
    }
    const timer = setInterval(check, 1_000)
    check()
    return () => clearInterval(timer)
  }, [autoHideSeconds, publishClientEvent])

  // Switching the front end reconnects on its own: realtimeProvider is part of
  // the realtime effect's dependencies, so changing it tears the current socket
  // down and connects again with the newly selected provider.
  const selectRealtimeProvider = value => {
    const selection = realtimeProviderSelection(value, {
      realtimeModel: modelStatus.id,
      realtimeModelProfile: modelStatus.id ? { id: modelStatus.id } : null,
      realtimeProviders,
    })
    setRealtimeProvider(selection.provider)
    setProviderNotice(selection.notice)
    if (selection.provider) {
      localStorage.setItem(
        'qwen-audio-agent.realtimeProvider',
        selection.provider,
      )
    } else {
      localStorage.removeItem('qwen-audio-agent.realtimeProvider')
    }
  }

  const inputModeLabels = {
    text: t('文字'),
    audio: t('语音'),
    image: t('图片'),
    video: t('视频'),
    observation: t('画面观察'),
    nativeVideo: t('原生视频'),
  }
  const modeList = modes => modes.map(mode => inputModeLabels[mode]).join(' / ')

  const openConversation = (next = crypto.randomUUID()) => {
    if (next === sessionIdRef.current) return
    sessionIdRef.current = next
    taskDismissTimers.current.forEach(timer => clearTimeout(timer))
    taskDismissTimers.current.clear()
    setComposerDraft(null)
    localStorage.setItem('qwen-audio-agent.session', next)
    setSessionId(next)
    setMessages([])
    setAgentTasks([])
    currentTurnId.current = ''
    activeVoiceResponse.current = ''
    responseTurnMap.current.clear()
    agentTurnIds.current.clear()
    setActivity(t('已创建新会话'))
  }

  const applyConversationVoice = result => {
    voice.interrupt()
    selectRealtimeProvider('cascade')
    const label = result?.label || result?.voice_selection?.voiceLabel || ''
    if (label) setSpeakerIdentity(label)
    setShowVoiceStudio(false)
    setShowSettings(false)
    setShowDomainLibrary(false)
    openConversation()
    setVoiceSelectionRevision(value => value + 1)
  }

  const resetSession = () => {
    setShowVoiceStudio(false)
    setShowDomainLibrary(false)
    setShowSettings(false)
    openConversation()
  }

  const enableVoice = () => {
    if (!conversationMicChromeVisible({ showVoiceStudio, showDomainLibrary, showSettings })) return
    if (!voice.activateAudio()) return
    setShowVoiceStudio(false)
    setShowDomainLibrary(false)
    setShowSettings(false)
    if (voice.ownership.state === 'busy') {
      setWaitingForVoice(true)
      setActivity(t('等待{holder}释放语音', { holder: ownershipLabel || t('其他入口') }))
      return
    }
    setWaitingForVoice(false)
    setVoiceEnabled(true)
  }

  const disableVoice = () => {
    setWaitingForVoice(false)
    setVoiceEnabled(false)
    setActivity(t('待命'))
  }

  useEffect(() => {
    if (conversationMicChromeVisible({ showVoiceStudio, showDomainLibrary, showSettings })) return
    setVoiceEnabled(false)
    setWaitingForVoice(false)
  }, [showDomainLibrary, showSettings, showVoiceStudio])

  const sendComposerInput = parts => {
    // Sending is a browser user gesture, so it is also the earliest reliable
    // point to unlock audio playback while the microphone remains muted.
    voice.activateAudio()
    return voice.sendInput(parts)
  }

  const turns = useMemo(
    () => buildConversationTurns(messages, agentTasks),
    [messages, agentTasks],
  )
  const speakerName = conversationSpeakerName(runtimeSnapshot, speakerIdentity)
  const speakerTalking = showConversationSpeaker({
    chrome: conversation.chrome,
    avatarOpen: avatarSessionOpen(voice.avatar),
  })
  const lastAssistantId = useMemo(() => (
    turns.flatMap(turn => [...turn.beforeActivities, ...turn.afterActivities])
      .filter(message => message.role !== 'user' && !message.companion)
      .at(-1)?.id
  ), [turns])

  const beginOrbDrag = event => {
    const bridge = window.qwenAudioAgentDesktop
    if (!desktopOrbMode || event.button !== 0 || !bridge) return
    event.currentTarget.setPointerCapture?.(event.pointerId)
    orbDrag.current = {
      pointerId: event.pointerId,
      lastX: event.screenX,
    }
    setOrbDragging(true)
    setOrbDragDirection('')
    bridge.dragStart(event.screenX, event.screenY)
  }

  const moveOrb = event => {
    const drag = orbDrag.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const deltaX = event.screenX - drag.lastX
    if (Math.abs(deltaX) >= 2) {
      setOrbDragDirection(deltaX > 0 ? 'right' : 'left')
      drag.lastX = event.screenX
    }
    window.qwenAudioAgentDesktop?.dragMove(event.screenX, event.screenY)
  }

  const endOrbDrag = event => {
    const drag = orbDrag.current
    if (!drag || drag.pointerId !== event.pointerId) return
    orbDrag.current = null
    setOrbDragging(false)
    setOrbDragDirection('')
    window.qwenAudioAgentDesktop?.dragEnd()
  }



  if (desktopOrbMode && desktopSurfaceMode === 'orb') {
    return <main className={`desktop-gallery-shell${
      desktopCards.length && !desktopTasksCollapsed ? ' has-task-cards' : ''
    }${desktopTaskLayout.placement === 'above' ? ' tasks-above' : ''}`}
    style={{ '--desktop-orb-offset-x': `${desktopTaskLayout.orbOffsetX}px` }}>
      <div className="desktop-orb-anchor">
        <section
        className={desktopOrbClassName({
          state: orbVisualState,
          enabled: voiceEnabled,
          error: voice.visualError || voiceConnectionError,
          dragging: orbDragging,
          lifecycle: desktopLifecycle,
        })}
        aria-label={`qwen-audio · ${voice.visualError || voiceConnectionError ? t('连接异常') : labelFor(orbVisualState)}`}
        title={
          desktopLifecycle === 'waking'
            ? t('正在显示悬浮球')
            : voice.error
          || (orbVisualState === 'idle' && authorizationTask
            ? taskDetail(authorizationTask)
            : orbVisualState === 'occupied' && ownershipLabel
              ? t('{holder}正在使用语音', { holder: ownershipLabel })
              : labelFor(orbVisualState))
        }
        onPointerEnter={() => triggerSpriteAnimation('hover')}
        onPointerDown={beginOrbDrag}
        onPointerMove={moveOrb}
        onPointerUp={endOrbDrag}
        onPointerCancel={endOrbDrag}
        >
        {isBuiltinOrbSkin(orbSkinId) || spriteOrbFailed
          ? (
              <DesktopFluidOrb
                style={isBuiltinOrbSkin(orbSkinId) ? orbSkinId : 'fluid'}
              />
            )
          : (
              <DesktopSpriteOrb
                skin={orbSkinId}
                state={orbVisualState}
                baseWorking={desktopHasWorkingTasks}
                dragDirection={orbDragDirection}
                cue={spriteAnimationCue}
                onCueComplete={completeSpriteAnimationCue}
                onError={() => setSpriteOrbFailed(true)}
              />
            )}
        <nav
          className="desktop-orb-controls"
          aria-label={t('语音控制')}
          onPointerDown={event => event.stopPropagation()}
        >
          <button
            className={!voiceEnabled ? 'active' : ''}
            onClick={event => {
              event.stopPropagation()
              if (voiceEnabled || waitingForVoice) {
                disableVoice()
                return
              }
              enableVoice()
            }}
            aria-label={
              voiceEnabled
                ? t('麦克风静音')
                : waitingForVoice ? t('取消等待语音') : t('开启麦克风')
            }
            title={
              voiceEnabled
                ? t('麦克风静音')
                : waitingForVoice ? t('取消等待语音') : t('开启麦克风')
            }
          >
            <OrbControlIcon type="microphone" muted={!voiceEnabled} />
          </button>
          <button
            onClick={event => {
              event.stopPropagation()
              void changeDesktopSurface('panel')
            }}
            aria-label={t('打开对话')}
            title={t('打开对话')}
          >
            <OrbControlIcon type="conversation" />
          </button>
          <button
            onClick={event => {
              event.stopPropagation()
              setSettingsPage('keys')
              setShowSettings(true)
              setShowVoiceStudio(false)
              setShowDomainLibrary(false)
              void changeDesktopSurface('panel')
            }}
            aria-label={t('设置')}
            title={t('设置')}
          >
            <OrbControlIcon type="settings" />
          </button>
          {desktopCards.length > 0 && <button
            onClick={event => {
              event.stopPropagation()
              setDesktopTasksCollapsed(value => !value)
            }}
            aria-label={desktopTasksCollapsed ? t('展开后台任务') : t('折叠后台任务')}
            title={desktopTasksCollapsed ? t('展开后台任务') : t('折叠后台任务')}
          >
            <OrbControlIcon type="tasks" collapsed={desktopTasksCollapsed} />
          </button>}
          <button
            className="danger"
            onClick={event => {
              event.stopPropagation()
              window.qwenAudioAgentDesktop?.quit()
            }}
            aria-label={t('退出')}
            title={t('退出')}
          >
            <OrbControlIcon type="close" />
          </button>
        </nav>
        </section>
      </div>
      {desktopCards.length > 0 && !desktopTasksCollapsed && <section
        className="desktop-task-stack"
        aria-label={t('后台任务')}
        aria-live="polite"
      >
        {desktopCards.map(task => {
          const detail = taskDetail(task)
          const title = task.delegation?.title || task.objective || taskLabel(task)
          const awaitingPermission = task.authorization?.status === 'pending' && task.phase !== 'cancelling'
          const awaitingInput = task.inputRequest?.status === 'pending' && task.phase !== 'cancelling'
          const progress = awaitingPermission || awaitingInput || ['completed', 'failed', 'cancelled', 'cancelling'].includes(task.phase)
            ? taskLabel(task)
            : detail && detail !== title ? detail : taskLabel(task)
          const plan = task.activity?.findLast(item => item.kind === 'plan')
          const progressRatio = ['completed', 'failed', 'cancelled'].includes(task.phase)
            ? 1
            : plan?.total > 0 ? plan.completed / plan.total : null
          return <article
            key={task.id}
            data-task-id={task.id}
            className={`desktop-task-card ${task.phase}${
              awaitingPermission || awaitingInput ? ' awaiting-input' : ''
            }`}
            title={detail}
          >
            <strong>{awaitingPermission || awaitingInput ? detail : title}</strong>
            <span className="desktop-task-state">
              <i aria-hidden="true" />
              <small>{progress}</small>
            </span>
            {awaitingPermission && <PermissionActions
              authorization={task.authorization}
              onRespond={decision => respondToPermission(task.id, task.authorization, decision)}
            />}
            {!awaitingPermission && awaitingInput && <button
              className="desktop-task-answer"
              type="button"
              onClick={() => openTaskPanel(task.id)}
            >{t('回答问题')}</button>}
            <span
              className={`desktop-task-progress${progressRatio == null ? '' : ' determinate'}`}
              style={progressRatio == null ? undefined : {
                '--desktop-task-progress': `${Math.max(0, Math.min(1, progressRatio)) * 100}%`,
              }}
              aria-hidden="true"
            />
          </article>
        })}
      </section>}
    </main>
  }

  const renderTask = agentTask => <aside
    key={`task:${agentTask.id}`}
    data-task-id={agentTask.id}
    tabIndex={-1}
    className={`agent-task ${agentTask.phase}${
      taskHasArtifacts(agentTask) ? ' has-artifacts' : ''
    }${agentTask.authorization?.status === 'pending' ? ' awaiting-permission' : ''}${
      agentTask.inputRequest?.status === 'pending' ? ' awaiting-input' : ''}`}
  >
    <span className="task-spinner" aria-hidden="true" />
    <div>
      <b>{taskLabel(agentTask)}</b>
      <small>{taskDetail(agentTask)}</small>
    </div>
    {!['failed', 'disconnected'].includes(agentTask.phase) && <div className="task-controls">
      {agentTask.authorization?.status === 'pending' && agentTask.phase !== 'cancelling' && <PermissionActions
        authorization={agentTask.authorization}
        onRespond={decision => respondToPermission(
          agentTask.id, agentTask.authorization, decision,
        )}
      />}
      {['scheduled', 'queued', 'running', 'delegated', 'finalizing'].includes(agentTask.phase) && <button
        className="task-cancel"
        type="button"
        onClick={() => void cancelAgentTask(agentTask)}
      >{t(agentTask.phase === 'scheduled'
          ? agentTask.kind === 'reminder' ? '取消提醒' : '取消计划'
          : '取消任务')}</button>}
      <time>{desktopTaskElapsedSeconds(agentTask, taskClock)}s</time>
    </div>}
    {agentTask.inputRequest?.status === 'pending' && agentTask.phase !== 'cancelling' && <TaskInputRequest
      key={agentTask.inputRequest.id}
      request={agentTask.inputRequest}
      onRespond={response => respondToTaskInput(agentTask.id, agentTask.inputRequest, response)}
    />}
  </aside>

  const renderMessage = message => {
    const assistant = message.role !== 'user' && !message.companion
    const talking = speakerTalksOnMessage({
      talking: speakerTalking,
      live: message.live,
      messageId: message.id,
      lastAssistantId,
    })
    return <article
      key={message.id}
      className={`${message.role}${message.companion ? ' companion' : ''}${message.live ? ' live' : ''}${talking ? ' talking' : ''}`}
    >
      {assistant && (talking
        ? <ConversationSpeaker name={speakerName} active readSamples={voice.readAudioSamples} />
        : showVoiceAvatar(speakerName) ? <VoiceAvatar name={speakerName} className="voice-avatar message-face" /> : null)}
      <label>{conversationMessageLabel({
        role: message.role,
        companion: message.companion,
        title: message.title,
        speakerName,
      })}</label>
      <MessageContent
        role={message.role}
        content={message.content}
        live={message.live}
        citations={message.citations}
      />
      {message.plan && <TurnPlanList plan={message.plan} />}
      {message.interrupted && <small className="interrupted">{t('已打断')}</small>}
    </article>
  }

  const workspaceState = { showVoiceStudio, showDomainLibrary, showSettings, studioView }
  const openWorkspace = (id, view) => {
    if (view === 'transcribe') setTranscriptionScene('transcribe')
    if (id === 'conversation') {
      setShowSettings(false)
      setShowVoiceStudio(false)
      setShowDomainLibrary(false)
      return
    }
    if (id === 'library') {
      setShowSettings(false)
      setShowDomainLibrary(true)
      setShowVoiceStudio(false)
      return
    }
    if (id === 'settings') {
      setShowSettings(true)
      setShowVoiceStudio(false)
      setShowDomainLibrary(false)
      return
    }
    setShowSettings(false)
    setShowDomainLibrary(false)
    setStudioInitialView(view || 'overview')
    setStudioView(view || 'overview')
    setStudioViewEpoch(value => value + 1)
    setShowVoiceStudio(true)
  }

  return <main className={`app${
    desktopOrbMode ? ' desktop-conversation-panel' : ''
  }${showVoiceStudio ? ' voice-studio-app' : ' conversation-workspace'
  }`}>
    <header className={!desktopOrbMode ? "client-header" : undefined} data-gateway-ready={healthValidated ? "true" : "false"}>
      <div className="topbar-meta">
        <div className="brand" title={nativeClient ? '桌面客户端' : '网页客户端'}><LingoraMark compact /><div className="brand-copy"><span className="brand-name">聆界 <em>Lingora</em></span><small>听见你，也替你行动</small></div></div>

        {!desktopOrbMode && !showVoiceStudio && !showDomainLibrary && !showSettings ? <ConversationHeaderControls refreshKey={voiceSelectionRevision} providers={realtimeProviders} selected={realtimeProvider} runtime={runtimeSnapshot} model={modelStatus} backend={backend} gatewayReady={healthValidated} providerNotice={providerNotice} onSelectProvider={selectRealtimeProvider} onSpeakerIdentity={setSpeakerIdentity} onVoiceSelected={applyConversationVoice} /> : (
        <div className="topbar-status">
        <a
          className="backend"
          href={backend.url || undefined}
          target="_blank"
          rel="noreferrer"
          title={backend.url ? t('打开 {label}', { label: backend.label }) : backend.label}
        >
          <i className={backend.ready ? 'ready' : ''} />
          {backend.label}
        </a>
        <div className="model-status" title={modelStatus.id || undefined}>
          <b>{modelStatus.metadataStatus === 'current' ? (modelStatus.label || t('当前语音栈')) : (modelStatus.label && modelStatus.label !== modelStatus.id ? modelStatus.label : t('能力摘要不可用'))}</b>
          <small>{modelStatus.metadataStatus === 'current'
            ? modeList(modelStatus.modelInputModes)
            : t('能力摘要不可用')}</small>
          {providerNotice && <small className="provider-notice" role="status">
            {t(providerNotice)}
          </small>}
        </div>
        </div>
        )}
      </div>
      <div className="topbar-actions">
        {desktopOrbMode && <div className="status">
          <i className={headerOrbVisualState} /><span>{showVoiceStudio ? ({ idle: '待命', listening: '正在听', processing: '处理中', speaking: '正在说', working: '任务处理中', starting: '启动中', error: '连接异常' }[headerOrbVisualState] || '待命') : (conversation.caption || conversation.label)}</span>
        </div>}
      {desktopOrbMode && realtimeProviders.length > 1 && <select
        className="ghost frontend-provider"
        value={realtimeProvider}
        onChange={event => selectRealtimeProvider(event.target.value)}
        title={t('选择前台语音引擎')}
        aria-label={t('选择前台语音引擎')}
      >
        <option value="">{t('前台：默认（{label}）', { label: frontend.label })}</option>
        {realtimeProviders.map(item => <option key={item.key} value={item.key}>
          {t('前台：{label}', { label: realtimeProviderLabel(item.key, item.label) })}
        </option>)}
      </select>}
      <button
        className={`ghost session-action${desktopOrbMode ? ' desktop-new-session' : ''}`}
        onClick={resetSession}
        aria-label={t('新会话')}
        title={desktopOrbMode ? t('新会话') : undefined}
      ><span className="action-icon" aria-hidden="true">＋</span><span className="action-label">{t('新会话')}</span></button>
      {!desktopOrbMode && <ConversationHistory currentId={sessionId} onOpen={openConversation} onNew={resetSession} />}
      {!desktopOrbMode && !showVoiceStudio && !showDomainLibrary && !showSettings && (
        <span className="conversation-status-chip" data-tone={voiceChip.tone} role="status">
          <i aria-hidden="true" />
          {voiceChip.label}
        </span>
      )}
      {conversationMicChromeVisible({ showVoiceStudio, showDomainLibrary, showSettings }) && (
        <TiltPressButton
          className={[
            'voice',
            'header-mic',
            voiceEnabled ? 'active' : '',
            waitingForVoice ? 'waiting' : '',
          ].filter(Boolean).join(' ')}
          data-state={headerMicState}
          aria-pressed={voiceEnabled}
          aria-label={voiceEnabled
            ? t('麦克风静音')
            : waitingForVoice ? t('取消等待') : t('开启麦克风')}
          title={voiceEnabled
            ? conversation.phase === 'speaking' ? t('正在播报，点击静音') : t('麦克风静音')
            : waitingForVoice ? t('取消等待') : t('开启麦克风')}
          onClick={() => {
            if (voiceEnabled || waitingForVoice) {
              disableVoice()
              return
            }
            enableVoice()
          }}
        >
          {micChrome === 'idle'
            ? <OrbControlIcon type="microphone" muted={!voiceEnabled} />
            : <AudioOrb
                state={micChrome}
                getVolume={() => sampleRms(voice.readAudioSamples?.(conversation.phase === 'speaking' ? 'output' : 'input'))}
              />}
        </TiltPressButton>
      )}
      {desktopOrbMode && <button
        className="ghost desktop-panel-collapse"
        onClick={() => void changeDesktopSurface('orb')}
        title={t('收起为悬浮球')}
      >
        <OrbControlIcon type="collapse" />
      </button>}
      </div>
    </header>

    {!desktopOrbMode && <aside className="app-rail" aria-label={t('工作区导航')}>
      <nav className="rail-nav">
        <div className="rail-group">
          {APP_RAIL_CORE.map(item => {
            const active = railItemIsActive(item.id, workspaceState)
            return (
              <button
                key={item.id}
                type="button"
                className={`rail-item${active ? ' active' : ''}`}
                aria-label={item.label}
                title={item.label}
                aria-current={active ? 'page' : undefined}
                onClick={() => openWorkspace(item.id, item.view)}
              >
                <Icon name={RAIL_ICONS[item.id]} size={24} />
              </button>
            )
          })}
        </div>
        <div className="rail-group rail-vertical-group rail-vertical">
          {APP_RAIL_VERTICALS.filter(item => enabledSurfaces.has(item.id)).map(item => {
            const active = railItemIsActive(item.id, workspaceState)
            return (
              <button
                key={item.id}
                type="button"
                className={`rail-item rail-vertical${active ? ' active' : ''}`}
                aria-label={item.label}
                title={item.label}
                aria-current={active ? 'page' : undefined}
                onClick={() => openWorkspace(item.id, item.view)}
              >
                <Icon name={RAIL_ICONS[item.id]} size={24} />
              </button>
            )
          })}
        </div>
      </nav>
      <div className="rail-group rail-end">
        {APP_RAIL_FOOTER.filter(item => item.id === 'settings' || enabledSurfaces.has(item.id)).map(item => {
          const active = railItemIsActive(item.id, workspaceState)
          return (
            <button
              key={item.id}
              type="button"
              className={`rail-item${item.id === 'settings' ? ' rail-settings' : ''}${active ? ' active' : ''}`}
              aria-label={item.label}
              title={item.label}
              aria-current={active ? 'page' : undefined}
              onClick={() => openWorkspace(item.id, item.view)}
            >
              <Icon name={RAIL_ICONS[item.id]} size={24} />
            </button>
          )
        })}
      </div>
      <div className="rail-footer">
        <span
          className={`rail-health${healthValidated ? ' ready' : ''}`}
          aria-label={healthValidated ? t('本地已连接') : t('正在连接')}
          title={backend?.label || '本地 Agent'}
        />
      </div>
    </aside>}

    <OnboardingDialog
      open={onboarding.open}
      environment={nativeEnvironment}
      loading={onboarding.loading}
      error={onboarding.error}
      onRefresh={onboarding.refresh}
      onClose={onboarding.close}
      onComplete={onboarding.complete}
      onOpenModels={() => { onboarding.close(); openWorkspace('catalogue', 'catalogue') }}
      onOpenDictation={() => {
        onboarding.complete()
        setEnabledSurfaces(writeSurfaceEnabled('transcribe', true, enabledSurfaces))
        openWorkspace('transcribe', 'transcribe')
        setTranscriptionScene('dictation')
      }}
    />
    <section className={`workspace${showVoiceStudio ? ' workspace-voice-studio' : showDomainLibrary ? ' workspace-library' : showSettings ? ' workspace-settings' : ''}`}>
      <GlobalSettingsPanel
        active={showSettings}
        onClose={returnFromSettings}
        initialPage={settingsPage}
        onInitialPageConsumed={() => setSettingsPage(null)}
        environment={nativeEnvironment}
        onEnvironmentChange={setNativeEnvironment}
        onOpenOnboarding={onboarding.show}
        runtime={runtimeSnapshot}
        providers={realtimeProviders}
        selected={realtimeProvider}
        onSelectProvider={selectRealtimeProvider}
        onLanguageChange={() => setLanguageRevision(value => value + 1)}
        onOpenDemos={() => setShowDemos(true)}
        enabledSurfaces={enabledSurfaces}
        onToggleSurface={(id, on) => setEnabledSurfaces(writeSurfaceEnabled(id, on, enabledSurfaces))}
        onOpenModels={() => { setShowSettings(false); setShowDomainLibrary(false); setStudioInitialView('catalogue'); setStudioView('catalogue'); setStudioViewEpoch(value => value + 1); setShowVoiceStudio(true) }}
        onOpenVoices={() => { setShowSettings(false); setStudioInitialView('gallery'); setStudioView('gallery'); setShowVoiceStudio(true) }}
      />
      <DomainLibraryPanel
        active={showDomainLibrary}
        personas={LIBRARY_PERSONAS}
        onPersonaDraft={text => { setComposerDraft({ id: crypto.randomUUID(), text }); setShowDomainLibrary(false); setShowVoiceStudio(false) }}
        onClose={() => setShowDomainLibrary(false)}
        getTask={voice.getTask}
      />
      <VoiceStudioPanel
        open={showVoiceStudio}
        onOpenConversation={() => { setShowVoiceStudio(false); setShowSettings(false); setShowDomainLibrary(false) }}
        onStartNarration={text => {
          setEnabledSurfaces(current => current.has('podcast')
            ? current
            : writeSurfaceEnabled('podcast', true, current))
          setStudioDemoDraft({ id: crypto.randomUUID(), text })
          setStudioInitialView('launchpad')
          setStudioViewEpoch(value => value + 1)
          setShowSettings(false)
          setShowDomainLibrary(false)
          setShowVoiceStudio(true)
        }}
        onOpenLibrary={() => { setShowVoiceStudio(false); setShowSettings(false); setShowDomainLibrary(true) }}
        onOpenSettings={(page = 'keys') => {
          setSettingsPage(typeof page === 'string' ? page : 'keys')
          setShowSettings(true)
          setShowVoiceStudio(false)
          setShowDomainLibrary(false)
        }}
        onOpenDemos={() => setShowDemos(true)}
        demoDraft={studioDemoDraft}
        initialView={studioInitialView}
        viewEpoch={studioViewEpoch}
        onViewChange={setStudioView}
        runtime={runtimeSnapshot}
        nativeEnvironment={nativeEnvironment}
        initialTranscriptionScene={transcriptionScene}
        onEnvironmentChange={setNativeEnvironment}
        nativeGatewayReady={healthValidated || nativeGateway?.reachable === true}
        onRuntimeChange={setRuntimeSnapshot}
        onModeSwitching={() => {}}
        onConversationVoiceSelected={applyConversationVoice}
        enabledSurfaces={enabledSurfaces}
      />
      <div className={`conversation-canvas${showTranscript ? ' is-transcript' : ''}`}>
      <div
        className="messages"
        ref={messagesRef}
        aria-live="polite"
        onScroll={event => {
          const container = event.currentTarget
          stickToBottom.current = (
            container.scrollHeight - container.scrollTop - container.clientHeight
            < 48
          )
        }}
      >
        {speakerTalking && !lastAssistantId && (
          <ConversationSpeaker
            name={speakerName}
            active
            readSamples={voice.readAudioSamples}
          />
        )}
        {!turns.length && !desktopOrbMode && <AgentExperiencePanel
          gatewayReady={healthValidated}
          backend={backend}
          voiceConnectionState={voice.connectionBlocked ? 'occupied' : voice.connectionState}
          memory={runtimeSnapshot?.frontendMemory}
          listening={conversation.chrome === 'listening'}
          speaking={conversation.chrome === 'speaking'}
          onExample={text => setComposerDraft({ id: crypto.randomUUID(), text })}
          onOpenCatalogue={() => { setStudioInitialView('catalogue'); setShowSettings(false); setShowVoiceStudio(true); setShowDomainLibrary(false) }}
        />}
        {turns.map(turn => <section
          key={turn.id}
          className={`conversation-turn${turn.standalone ? ' standalone' : ''}`}
        >
          {turn.beforeActivities.map(renderMessage)}
          {turn.tasks.map(renderTask)}
          {turn.afterActivities.map(renderMessage)}
        </section>)}
      </div>
      <ConversationAudioPanel digitalHumanMock={digitalHumanMock} avatar={!desktopOrbMode ? voice.avatar : undefined} avatarMuted={voice.avatarMuted} onStartAvatar={voice.startAvatar} onStopAvatar={voice.stopAvatar} onAvatarReady={voice.avatarReady} status={conversation} microphoneEnabled={voiceEnabled} microphoneReady={voiceEnabled && voice.inputReady} outputActive={voice.outputActive} outputMuted={false} waitingForReply={conversation.chrome === 'thinking'} onStopPlayback={() => voice.interrupt()} readSamples={voice.readAudioSamples} subscribeOutputPcm={voice.subscribeOutputPcm} transcriptOpen={showTranscript} onToggleTranscript={() => setShowTranscript(visible => !visible)} onHangup={disableVoice} onAction={() => {
        const action = capturePrimaryAction(conversation, {
          outputActive: voice.outputActive,
          voiceEnabled,
          waitingForVoice,
        })
        if (action === 'takeover') voice.takeoverConnection()
        else if (action === 'retry') voice.retryConnection()
        else if (action === 'interrupt') voice.interrupt()
        else if (action === 'disable') disableVoice()
        else enableVoice()
      }} />
      {videoCallSupported && <div className="video-call-inline">
        <button
          className={`video-toggle${videoCallOpen ? ' active' : ''}`}
          aria-pressed={videoCallOpen}
          onClick={() => {
            if (!videoCallOpen) voice.activateAudio()
            setVideoCallOpen(value => !value)
          }}
        >{videoCallOpen ? t('关闭视频') : t('开启视频')}</button>
        {videoCallOpen && <VideoCallPanel
          available={voice.imageBufferAvailable}
          connectionState={voice.connectionState}
          onFrame={voice.sendImageFrame}
          onStop={voice.clearImageBuffer}
          onClose={() => setVideoCallOpen(false)}
        />}
      </div>}
      {composerEnabled && <MultimodalComposer
        key={sessionId}
        initialDraft={sessionDrafts.current.get(sessionId)}
        onDraftChange={rememberDraft}
        onSend={sendComposerInput}
        draftRequest={composerDraft}
        compact={desktopOrbMode}
      />}

      </div>
      <aside className="session-inspector" aria-label={t('会话信息')}>
        <div className="inspector-heading">
          <span className="eyebrow">{t('当前会话')}</span>
          <span className="inspector-state"><i className={healthValidated ? 'ready' : ''} />{healthValidated ? '网关已连接' : '网关连接中'}</span>
        </div>
        <div className="inspector-block">
          <small>{t('实时前台')}</small>
          <strong>{frontend.label || t('默认前台')}</strong>
          <span title={modelStatus.id || undefined}>{modelStatus.metadataStatus === 'current' ? (modelStatus.label || t('当前语音栈')) : t('能力摘要不可用')}</span>
        </div>
        <div className="inspector-block">
          <small>{t('语音状态')}</small>
          <strong>{conversation.caption || conversation.chrome}</strong>
        </div>
        <div className="inspector-block">
          <small>{t('会话 ID')}</small>
          <code>{sessionId.slice(0, 8)}</code>
        </div>
        <div className="inspector-note">
          <p>声音负责交流，本地 Agent 执行任务。所选模型可能通过云端推理。</p>
        </div>
      </aside>

    </section>
    <DemoLibraryPanel open={showDemos} onOpenChange={setShowDemos}
      onConversation={text => { setShowSettings(false); setShowVoiceStudio(false); setShowDomainLibrary(false); setComposerDraft({ id: crypto.randomUUID(), text }) }}
      onNavigate={view => { if (view === 'library') { setShowSettings(false); setShowDomainLibrary(true); setShowVoiceStudio(false) } else { setStudioInitialView(view); setStudioViewEpoch(value => value + 1); setShowSettings(false); setShowVoiceStudio(true); setShowDomainLibrary(false) } }}
      onAppendText={text => { setStudioDemoDraft({ id: crypto.randomUUID(), text }); setStudioInitialView('launchpad'); setShowSettings(false); setShowVoiceStudio(true); setShowDomainLibrary(false) }}
    />
  </main>
}
