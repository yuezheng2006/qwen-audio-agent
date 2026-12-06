import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import {
  GatewayClientEvent,
  GatewayServerEvent,
} from '../../../shared/realtime-events.mjs'
import {
  acceptsGatewayVoiceState,
  createGatewayClientState,
  reduceGatewayClientState,
} from '../../../shared/gateway/client-state.mjs'
import { clientInputCapabilities } from '../../../shared/client-input-capabilities.mjs'
import {
  createGatewayProtocolEventId,
  GatewayClientCapability,
  GatewayClientProtocolEvent,
} from '../../../shared/gateway-client-protocol.mjs'
import { GatewayClient } from '../../../shared/gateway-client-sdk.mjs'
import { gatewayReferenceClientCapabilities } from '../../../shared/gateway/client-profiles.mjs'
import {
  createRealtimeAudioSendController,
  createStreamingResampler,
  decodePcm,
  pcmBase64,
} from './audio.js'
import { createMicrophoneAudioWorkletNode } from './microphone-audio-worklet.js'
import { createPlaybackAudioDiagnostics } from './audio-diagnostics.js'
import {
  createMicrophoneCaptureLifecycle,
  microphoneErrorKind,
} from './microphone-capture.js'
import {
  confirmTrackedPlaybackStart,
  createPlaybackOutputFollow,
} from './playback-lifecycle.js'
import { t } from '../i18n.js'
import { isNativeClient, nativeGatewayOrigin } from '../desktop-bridge.js'
import { acquireMicrophoneStream } from '../audio-devices.js'
import { avatarSessionOpen, initialAvatarState, LIVE_AVATAR_UI_EXPOSED, reduceAvatarState } from './avatar-state.js'

const DEFAULT_INPUT_RATE = 16000
const OUTPUT_RATE = 24000
// Desktop CSP permits same-origin scripts, not inlined data: worklet URLs.
const microphoneAudioWorkletProcessorUrl = new URL(
  './microphone-audio-worklet-processor.js?no-inline',
  import.meta.url,
).href

export function socketUrl(sessionId, workspace = '', token = '') {
  const suffix = workspace
    ? `&workspace=${encodeURIComponent(workspace)}&token=${encodeURIComponent(token)}`
    : ''
  const nativeOrigin = nativeGatewayOrigin()
  if (nativeOrigin) {
    const protocol = nativeOrigin.startsWith('https:') ? 'wss:' : 'ws:'
    const host = nativeOrigin.replace(/^https?:\/\//, '')
    return protocol + '//' + host + '/api/realtime?sessionId='
      + encodeURIComponent(sessionId) + suffix
  }
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  const basePath = location.pathname.endsWith('/')
    ? location.pathname
    : location.pathname.replace(/[^/]*$/, '')
  return `${protocol}//${location.host}${basePath}api/realtime?sessionId=${encodeURIComponent(sessionId)}${suffix}`
}

export function acceptsVoiceState(event, currentTurnId) {
  return acceptsGatewayVoiceState(event, currentTurnId)
}

// The user speaking stops playback, unless the frontend's model finishes the speech it already generated.
export function stopsPlaybackOnVoiceState(event, currentTurnId, interruptionPlaysOut = false) {
  return event?.type === GatewayServerEvent.VOICE_STATE
    && acceptsVoiceState(event, currentTurnId)
    && event.state === 'listening'
    && !interruptionPlaysOut
}

// A remote Gateway, or a frontend whose speech arrives at playback speed, plays from a reserve.
export function buffersPlayback(remoteGateway, pacedOutputAudio = false) {
  return remoteGateway || pacedOutputAudio
}

// A playback cursor is a time on the AudioContext it was scheduled on: a replaced
// context, as after the desktop sleeps, starts its timeline again at zero.
export function playbackCursorOn(playback, context) {
  if (playback.context !== context) {
    playback.context = context
    playback.cursor = 0
  }
  return playback.cursor
}

export function visualVoiceState(state) {
  return state
}

export function shouldClaimReleasedVoice(event, waitingForVoice) {
  return (
    waitingForVoice === true
    && event?.type === 'voice.ownership'
    && event.state === 'available'
  )
}

export function shouldAdvertiseVoice(enabled, inputReady) {
  return enabled === true && inputReady === true
}

export function realtimeClientMode({
  enabled,
  inputReady,
  inputOnlyMute = false,
  wakeWordOnly = false,
} = {}) {
  // A fully disabled client does not participate in voice arbitration. This
  // flag never changes upstream Realtime modalities. Microphone-only mute
  // keeps the client audio-capable and leaves output playback active.
  const textOnly = enabled !== true && inputOnlyMute !== true
  const inputEnabled = shouldAdvertiseVoice(enabled, inputReady)
    && wakeWordOnly !== true
  return {
    textOnly,
    inputEnabled,
    // A non-voice client still needs output events and task notifications, but
    // it must not claim voice ownership.
    outputEnabled: textOnly || inputOnlyMute === true || inputEnabled,
  }
}

export function gatewayClientCapabilities({ clientType = 'web' } = {}) {
  return gatewayReferenceClientCapabilities(clientType)
}

// Keeps a persisted front end selection only while the server still offers it.
// A stale key would be refused on every connect, so it degrades to the empty
// value that means "use the server default".
export function retainedRealtimeProvider(selected, providers) {
  if (!selected) return ''
  const offered = (providers || []).some(provider => provider.key === selected)
  return offered ? selected : ''
}

const INPUT_CAPABILITIES = Object.freeze([
  ['textInput', 'text'],
  ['audioInput', 'audio'],
  ['imageInput', 'image'],
  ['videoInput', 'video'],
])

const TRANSPORT_INPUT_CAPABILITIES = Object.freeze([
  ['textInput', 'text'],
  ['audioInput', 'audio'],
  ['imageInput', 'image'],
  ['imageBufferInput', 'video'],
  ['observationInput', 'observation'],
  ['nativeVideoInput', 'nativeVideo'],
])

function enabledModes(capabilities, definitions) {
  return definitions
    .filter(([key]) => capabilities?.[key] === true)
    .map(([, mode]) => mode)
}

function sameCapabilities(left, right) {
  if (!left || !right) return false
  const keys = new Set([...Object.keys(left), ...Object.keys(right)])
  return [...keys].every(key => left[key] === right[key])
}

export function realtimeModelStatus(health = {}) {
  const profile = health.realtimeModelProfile
  const id = String(health.realtimeModel || profile?.id || '').trim()
  const catalogProfile = Array.isArray(health.realtimeModelCatalog)
    ? health.realtimeModelCatalog.find(item => item?.id === id)
    : null
  const hasProfile = Boolean(profile?.id)
  const current = Boolean(
    id
    && profile?.id === id
    && catalogProfile
    && catalogProfile.label === profile.label
    && catalogProfile.family === profile.family
    && sameCapabilities(
      catalogProfile.modelCapabilities,
      profile.modelCapabilities,
    )
    && sameCapabilities(
      catalogProfile.transportCapabilities,
      profile.transportCapabilities,
    )
  )
  const modelCapabilities = current ? profile.modelCapabilities : null
  const transportCapabilities = current ? profile.transportCapabilities : null

  return {
    id,
    label: current ? profile.label : id,
    metadataStatus: current ? 'current' : hasProfile ? 'stale' : 'missing',
    modelInputModes: enabledModes(modelCapabilities, INPUT_CAPABILITIES),
    transportInputModes: enabledModes(
      transportCapabilities,
      TRANSPORT_INPUT_CAPABILITIES,
    ),
    imageInputEnabled: transportCapabilities?.imageInput === true,
  }
}

export function realtimeProviderSelection(selected, health = {}) {
  if (!selected) return { provider: '', recovered: false, notice: '' }
  const advertised = Array.isArray(health.realtimeProviders)
    ? health.realtimeProviders.find(provider => provider?.key === selected)
    : null
  const activeModelId = health.realtimeModelProfile?.id
    || health.realtimeModel
    || ''
  const explicitlySupportsModel = (
    !Array.isArray(advertised?.realtimeModelIds)
    || !activeModelId
    || advertised.realtimeModelIds.includes(activeModelId)
  )
  if (advertised && explicitlySupportsModel) {
    return { provider: selected, recovered: false, notice: '' }
  }
  return {
    provider: '',
    recovered: true,
    notice: '已恢复为服务器默认前台',
  }
}

export function realtimeProviderForConnection(selected, healthValidated) {
  return healthValidated === true ? selected : ''
}

export function microphoneControlEvent({
  enabled,
  inputOnlyMute = false,
  wakeWordOnly = false,
} = {}) {
  if (wakeWordOnly) return { type: GatewayClientEvent.SLEEP }
  if (inputOnlyMute) {
    return enabled
      ? { type: GatewayClientEvent.INPUT_UNMUTE }
      : { type: GatewayClientEvent.INPUT_MUTE }
  }
  return enabled
    ? { type: GatewayClientEvent.UNMUTE }
    : { type: GatewayClientEvent.MUTE }
}

export function microphoneSamplesDuringManualInput(samples, pending = false) {
  if (pending !== true) return samples
  // Keep advancing provider-side VAD with silence so an already-open speech
  // turn can close naturally, without letting ambient sound preempt the new
  // text/image turn.
  return new Float32Array(samples.length)
}

export function releasesManualInputGuard(event, turnId = '') {
  if (!event || typeof event !== 'object') return false
  if (event.type === GatewayServerEvent.ERROR) return true
  if (event.type !== GatewayServerEvent.RESPONSE_STARTED) return false
  return Boolean(turnId) && event.turnId === turnId
}

export default function useRealtimeVoice({
  sessionId,
  enabled,
  connect = true,
  suspended = false,
  outputMuted = false,
  inputOnlyMute = false,
  wakeWordOnly = false,
  clientType = 'web',
  clientLabel = 'WebUI',
  clientStates = [],
  clientTools = [],
  clientPresence,
  realtimeProvider = '',
  connectExtras = {},
  onEvent,
  onInputError,
  onClientAction,
  additionalCapabilities = [],
  onWakeWordAudio,
}) {
  const workspace = String(connectExtras.workspace || '').trim()
  const workspaceToken = String(connectExtras.token || '')
  const [clientState, dispatchClientState] = useReducer(
    reduceGatewayClientState,
    undefined,
    createGatewayClientState,
  )
  const [inputReady, setInputReady] = useState(false)
  const [outputActive, setOutputActive] = useState(false)
  const [avatar, setAvatar] = useState(initialAvatarState)
  const [avatarMuted, setAvatarMuted] = useState(false)
  const avatarRef = useRef(initialAvatarState())
  const [connectionRevision, setConnectionRevision] = useState(0)
  const [connectionBlocked, setConnectionBlocked] = useState('')
  const takeoverRequested = useRef(false)
  const [imageBufferAvailable, setImageBufferAvailable] = useState(false)
  const additionalCapabilitiesSignature = JSON.stringify(additionalCapabilities)
  const [error, setError] = useState('')
  const [visualError, setVisualError] = useState(false)
  const {
    connectionState,
    ownership,
    voiceState: state,
    wakeWordActive,
  } = clientState
  const playbackEpoch = useRef(0)
  const eventSessionRef = useRef(sessionId)
  eventSessionRef.current = sessionId
  const eventRef = useRef(onEvent)
  const inputErrorRef = useRef(onInputError)
  const clientActionRef = useRef(onClientAction)
  const wakeWordAudioRef = useRef(onWakeWordAudio)
  const wakeWordOnlyRef = useRef(wakeWordOnly)
  const socketRef = useRef(null)
  const hasConnectedRef = useRef(false)
  const pendingManualInputsRef = useRef([])
  const audioRef = useRef(null)
  const waveformAnalysers = useRef({ input: null, output: null })
  const outputPcmListeners = useRef(new Set())
  const subscribeOutputPcm = useCallback(listener => {
    outputPcmListeners.current.add(listener)
    return () => outputPcmListeners.current.delete(listener)
  }, [])
  const readAudioSamples = useCallback(kind => {
    const analyser = waveformAnalysers.current[kind]
    if (!analyser || analyser.context.state !== 'running') return null
    const samples = new Float32Array(analyser.fftSize)
    analyser.getFloatTimeDomainData(samples)
    return samples
  }, [])
  const retryConnection = useCallback((options = {}) => {
    setConnectionBlocked('')
    setError('')
    setVisualError(false)
    takeoverRequested.current = options.takeover === true
    setConnectionRevision(value => value + 1)
  }, [])
  const takeoverConnection = useCallback(() => retryConnection({ takeover: true }), [retryConnection])
  const currentTurnId = useRef('')
  const clientInstanceId = useRef(crypto.randomUUID())
  const inputSampleRate = useRef(DEFAULT_INPUT_RATE)
  // From voice.ready: the frontend's model finishes the speech it already generated when interrupted.
  const interruptionPlaysOutRef = useRef(false)
  // From voice.ready: the frontend's speech arrives at playback speed.
  const pacedOutputAudioRef = useRef(false)
  const clientStatesSignature = [...new Set(
    (Array.isArray(clientStates) ? clientStates : [])
      .filter(state => typeof state === 'string' && state),
  )].sort().join(',')
  const clientToolsSignature = JSON.stringify(clientTools)
  const clientPresenceRef = useRef(clientPresence)
  clientPresenceRef.current = clientPresence
  const enabledRef = useRef(enabled)
  const inputReadyRef = useRef(false)
  const outputMutedRef = useRef(outputMuted)
  const mutedPlaybackResponses = useRef(new Set())
  const manualInputPendingRef = useRef(false)
  const manualInputTurnRef = useRef('')
  const manualInputTimerRef = useRef(null)
  const playbackDiagnosticsRef = useRef(null)
  if (!playbackDiagnosticsRef.current) playbackDiagnosticsRef.current = createPlaybackAudioDiagnostics()
  const playbackRef = useRef({
    cursor: 0,
    sources: [],
    startTimers: new Map(),
    endTimers: new Map(),
    responseEnds: new Map(),
    startedResponses: new Set(),
    sourceCounts: new Map(),
    doneResponses: new Set(),
    failedResponses: new Set(),
  })
  eventRef.current = onEvent
  inputErrorRef.current = onInputError
  clientActionRef.current = onClientAction
  wakeWordAudioRef.current = onWakeWordAudio
  wakeWordOnlyRef.current = wakeWordOnly
  enabledRef.current = enabled
  outputMutedRef.current = outputMuted

  const releaseManualInputGuard = useCallback(() => {
    manualInputPendingRef.current = false
    manualInputTurnRef.current = ''
    clearTimeout(manualInputTimerRef.current)
    manualInputTimerRef.current = null
  }, [])

  const holdManualInputGuard = useCallback(() => {
    manualInputPendingRef.current = true
    manualInputTurnRef.current = ''
    clearTimeout(manualInputTimerRef.current)
    manualInputTimerRef.current = setTimeout(releaseManualInputGuard, 30000)
  }, [releaseManualInputGuard])

  const activateAudio = useCallback(() => {
    const AudioContext = window.AudioContext || window.webkitAudioContext
    if (!AudioContext) {
      setError(t('当前浏览器不支持实时语音播放'))
      setVisualError(true)
      return false
    }
    if (!audioRef.current || audioRef.current.state === 'closed') {
      audioRef.current = new AudioContext()
      playbackDiagnosticsRef.current.setContext(audioRef.current)
    }
    const activationSession = eventSessionRef.current
    const activationEpoch = playbackEpoch.current
    audioRef.current.resume().catch(reason => {
      if (activationSession !== eventSessionRef.current || activationEpoch !== playbackEpoch.current) return
      setError(reason?.message || t('语音播放没有成功启用，请再点一次开启语音'))
      setVisualError(true)
    })
    return true
  }, [])

  const sendSocketEvent = useCallback(event => {
    const socket = socketRef.current
    if (socket?.readyState !== WebSocket.OPEN) return false
    try {
      // GatewayClient owns the wire envelope and supplies event_id for every
      // client event. Keeping that responsibility in the SDK prevents audio,
      // microphone, playback, and lifecycle events from drifting out of GCP.
      return socket.send(event) !== false
    } catch {
      return false
    }
  }, [])

  const sendImageFrame = useCallback((image, occurredAt = Date.now()) => (
    sendSocketEvent({
      type: GatewayClientProtocolEvent.INPUT_IMAGE_APPEND,
      media_type: 'image/jpeg',
      occurred_at: occurredAt,
      image,
    })
  ), [sendSocketEvent])
  const clearImageBuffer = useCallback(() => (
    sendSocketEvent({ type: GatewayClientProtocolEvent.INPUT_IMAGE_CLEAR })
  ), [sendSocketEvent])

  const flushPendingManualInputs = useCallback(() => {
    const pending = pendingManualInputsRef.current
    if (pending.length) holdManualInputGuard()
    while (pending.length) {
      if (!sendSocketEvent(pending[0])) return
      pending.shift()
    }
  }, [holdManualInputGuard, sendSocketEvent])

  const sendPlaybackEvent = useCallback((type, responseId, reason = '') => {
    if (responseId) {
      const audioDiagnostics = playbackDiagnosticsRef.current.snapshot(responseId, {
        started: type === GatewayClientEvent.PLAYBACK_STARTED,
        complete: type === GatewayClientEvent.PLAYBACK_ENDED || type === GatewayClientEvent.PLAYBACK_CANCELLED,
      })
      sendSocketEvent({
        type,
        responseId,
        ...(reason ? { reason } : {}),
        ...(audioDiagnostics ? { audioDiagnostics } : {}),
      })
    }
  }, [sendSocketEvent])

  const updateAvatar = useCallback(event => {
    avatarRef.current = reduceAvatarState(avatarRef.current, event)
    setAvatar(avatarRef.current)
  }, [])

  const startAvatar = useCallback(() => {
    if (!LIVE_AVATAR_UI_EXPOSED) return
    if (!avatarRef.current.available) return
    if (sendSocketEvent({ type: GatewayClientEvent.AVATAR_START })) {
      updateAvatar({ type: GatewayServerEvent.AVATAR_STATE, state: 'connecting', reason: '' })
    }
  }, [sendSocketEvent, updateAvatar])

  const stopAvatar = useCallback((reason = 'disabled') => {
    // Detach remote tracks immediately; do not wait for HTTP session cleanup.
    updateAvatar({ type: GatewayServerEvent.AVATAR_STATE, state: 'stopping', reason })
    setOutputActive(false)
    sendSocketEvent({ type: GatewayClientEvent.AVATAR_STOP, reason })
  }, [sendSocketEvent, updateAvatar])

  const avatarReady = useCallback(sessionId => (
    sendSocketEvent({ type: GatewayClientEvent.AVATAR_READY, sessionId })
  ), [sendSocketEvent])

  useEffect(() => {
    const release = () => {
      if (avatarSessionOpen(avatarRef.current)) stopAvatar('disabled')
    }
    window.addEventListener('pagehide', release)
    return () => window.removeEventListener('pagehide', release)
  }, [stopAvatar])

  const stopPlayback = useCallback((reason = '') => {
    setAvatarMuted(true)
    setOutputActive(false)
    playbackEpoch.current += 1
    const playback = playbackRef.current
    const activeResponseIds = new Set([
      ...playback.startTimers.keys(),
      ...playback.endTimers.keys(),
      ...playback.startedResponses,
      ...playback.sourceCounts.keys(),
    ])
    for (const timer of playback.startTimers.values()) {
      clearTimeout(timer)
    }
    for (const timer of playback.endTimers.values()) {
      clearTimeout(timer)
    }
    for (const responseId of activeResponseIds) {
      sendPlaybackEvent(GatewayClientEvent.PLAYBACK_CANCELLED, responseId, reason)
    }
    playbackPositions.current.clear()
    for (const listener of outputPcmListeners.current) {
      try { listener(null) } catch { /* avatar reset must not block interrupt */ }
    }
    playbackRef.current.sources.forEach(source => {
      try {
        source.stop()
      } catch {
        // Source already stopped.
      }
    })
    playback.queue?.reset?.()
    playbackDiagnosticsRef.current.reset()
    playbackRef.current = {
      cursor: 0,
      sources: [],
      startTimers: new Map(),
      endTimers: new Map(),
      responseEnds: new Map(),
      startedResponses: new Set(),
      sourceCounts: new Map(),
      doneResponses: new Set(),
      failedResponses: new Set(),
    }
  }, [sendPlaybackEvent])

  const finishPlaybackIfReady = useCallback(responseId => {
    if (!responseId) return
    const playback = playbackRef.current
    if (
      !playback.startedResponses.has(responseId)
      || !playback.doneResponses.has(responseId)
      || (playback.sourceCounts.get(responseId) || 0) > 0
    ) return
    sendPlaybackEvent(GatewayClientEvent.PLAYBACK_ENDED, responseId)
    playbackPositions.current.delete(responseId)
    const endTimer = playback.endTimers.get(responseId)
    if (endTimer !== undefined) clearTimeout(endTimer)
    playback.endTimers.delete(responseId)
    playback.responseEnds.delete(responseId)
    playback.startedResponses.delete(responseId)
    playback.sourceCounts.delete(responseId)
    playback.doneResponses.delete(responseId)
  }, [sendPlaybackEvent])

  const markAudioDone = useCallback(responseId => {
    if (!responseId) return
    const playback = playbackRef.current
    if (playback.failedResponses.delete(responseId)) return
    playback.doneResponses.add(responseId)
    finishPlaybackIfReady(responseId)
    const responseEnd = playback.responseEnds.get(responseId)
    if (
      !playback.doneResponses.has(responseId)
      || playback.endTimers.has(responseId)
      || !Number.isFinite(responseEnd)
    ) return
    const checkTimelineFinished = () => {
      const current = playbackRef.current
      if (!current.endTimers.has(responseId)) return
      const context = audioRef.current
      const responseEnd = current.responseEnds.get(responseId)
      if (
        !context
        || !Number.isFinite(responseEnd)
        || context.state !== 'running'
        || context.currentTime + 0.01 < responseEnd
      ) {
        const timer = setTimeout(checkTimelineFinished, 50)
        current.endTimers.set(responseId, timer)
        return
      }
      // AudioContext time has crossed the last scheduled sample. Treat that
      // as a reliable fallback when Electron misses AudioBufferSource.onended.
      current.sourceCounts.set(responseId, 0)
      finishPlaybackIfReady(responseId)
    }
    const delay = Math.max(
      0,
      ((responseEnd || audioRef.current?.currentTime || 0)
        - (audioRef.current?.currentTime || 0)) * 1000,
    ) + 50
    const timer = setTimeout(checkTimelineFinished, delay)
    playback.endTimers.set(responseId, timer)
  }, [finishPlaybackIfReady])

  const failPlayback = useCallback((responseId, reason) => {
    const playback = playbackRef.current
    if (responseId && !playback.failedResponses.has(responseId)) {
      playback.failedResponses.add(responseId)
      const timer = playback.startTimers.get(responseId)
      if (timer !== undefined) clearTimeout(timer)
      const endTimer = playback.endTimers.get(responseId)
      if (endTimer !== undefined) clearTimeout(endTimer)
      playback.startTimers.delete(responseId)
      playback.endTimers.delete(responseId)
      playback.responseEnds.delete(responseId)
      playback.startedResponses.delete(responseId)
      playback.sourceCounts.delete(responseId)
      playback.doneResponses.delete(responseId)
      sendPlaybackEvent(
        GatewayClientEvent.PLAYBACK_CANCELLED,
        responseId,
        'playback_error',
      )
      playbackPositions.current.delete(responseId)
    }
    setError(reason?.message || String(reason || t('语音播放失败')))
    setVisualError(true)
  }, [sendPlaybackEvent])

  const consumeMutedAudio = useCallback(responseId => {
    if (!responseId || mutedPlaybackResponses.current.has(responseId)) return
    mutedPlaybackResponses.current.add(responseId)
    sendPlaybackEvent(GatewayClientEvent.PLAYBACK_STARTED, responseId)
  }, [sendPlaybackEvent])

  const finishMutedAudio = useCallback(responseId => {
    if (!responseId || !mutedPlaybackResponses.current.has(responseId)) return
    mutedPlaybackResponses.current.delete(responseId)
    sendPlaybackEvent(GatewayClientEvent.PLAYBACK_ENDED, responseId)
  }, [sendPlaybackEvent])

  const play = useCallback((base64, sampleRate = OUTPUT_RATE, responseId = '') => {
    const context = audioRef.current
    if (!context) {
      failPlayback(responseId, t('语音播放尚未启用'))
      return
    }
    const playback = playbackRef.current
    if (responseId && playback.failedResponses.has(responseId)) return
    if (context.state === 'suspended') {
      const epoch = playbackEpoch.current
      context.resume().catch(reason => { if (epoch === playbackEpoch.current) failPlayback(responseId, reason) })
    }
    let source
    let start
    try {
      const samples = decodePcm(base64)
      const buffer = context.createBuffer(1, samples.length, sampleRate)
      buffer.copyToChannel(samples, 0)
      source = context.createBufferSource()
      source.buffer = buffer
      let analyser = waveformAnalysers.current.output
      if (!analyser || analyser.context !== context) {
        analyser = context.createAnalyser()
        analyser.fftSize = 256
        analyser.connect(context.destination)
        waveformAnalysers.current.output = analyser
      }
      source.connect(analyser)
      if (sampleRate === OUTPUT_RATE) {
        for (const listener of outputPcmListeners.current) {
          try { listener(samples) } catch { /* avatar spectrum must not stop playback */ }
        }
      }
      // Remote playback has already accumulated real PCM in its jitter queue.
      // This small Web Audio lead is only for stable source scheduling.
      const leadSeconds = audioSchedulingLeadSeconds()
      start = Math.max(context.currentTime + leadSeconds, playbackCursorOn(playback, context))
      playback.cursor = start + buffer.duration
      playback.sources.push(source)
      if (responseId) {
        playback.sourceCounts.set(
          responseId,
          (playback.sourceCounts.get(responseId) || 0) + 1,
        )
        playback.responseEnds.set(
          responseId,
          Math.max(playback.responseEnds.get(responseId) || 0, playback.cursor),
        )
      }
    } catch (reason) {
      failPlayback(responseId, reason)
      return
    }
    if (
      responseId
      && !playback.startTimers.has(responseId)
    ) {
      const checkStarted = () => {
        const current = playbackRef.current
        if (!current.startTimers.has(responseId)) return
        if (context.state !== 'running' || context.currentTime + 0.005 < start) {
          const timer = setTimeout(checkStarted, 20)
          current.startTimers.set(responseId, timer)
          return
        }
        confirmTrackedPlaybackStart(
          current,
          responseId,
          id => sendPlaybackEvent(GatewayClientEvent.PLAYBACK_STARTED, id),
        )
        // A later chunk of an already acknowledged response can start after
        // a silent gap. Its audio activity still needs a new start check.
        const timer = current.startTimers.get(responseId)
        if (timer !== undefined) clearTimeout(timer)
        current.startTimers.delete(responseId)
        setOutputActive(current.sources.length > 0)
      }
      const delay = Math.max(0, (start - context.currentTime) * 1000)
      const timer = setTimeout(checkStarted, delay)
      playback.startTimers.set(responseId, timer)
    }
    source.onended = () => {
      const current = playbackRef.current
      current.sources = current.sources.filter(item => item !== source)
      if (!current.sources.length) setOutputActive(false)
      if (responseId && current.sourceCounts.has(responseId)) {
        // Web Audio can keep rendering while Electron throttles renderer
        // timers. Reaching onended proves that this tracked source traversed
        // the playback timeline, so it is a safe fallback acknowledgement.
        confirmTrackedPlaybackStart(
          current,
          responseId,
          id => sendPlaybackEvent(GatewayClientEvent.PLAYBACK_STARTED, id),
        )
        current.sourceCounts.set(
          responseId,
          Math.max(0, (current.sourceCounts.get(responseId) || 0) - 1),
        )
        finishPlaybackIfReady(responseId)
      }
    }
    try {
      source.start(start)
      playbackDiagnosticsRef.current.scheduled(responseId, {
        start,
        end: playback.cursor,
        currentTime: context.currentTime,
      })
    } catch (reason) {
      playback.sources = playback.sources.filter(item => item !== source)
      failPlayback(responseId, reason)
    }
  }, [failPlayback, finishPlaybackIfReady, sendPlaybackEvent])

  const play = useCallback((base64, sampleRate = OUTPUT_RATE, responseId = '') => {
    const context = audioRef.current
    if (!context) {
      failPlayback(responseId, t('语音播放尚未启用'))
      return
    }
    let item
    try {
      const samples = decodePcm(base64)
      item = {
        samples,
        sampleRate,
        responseId,
        duration: samples.length / sampleRate,
      }
    } catch (reason) {
      failPlayback(responseId, reason)
      return
    }
    const playback = playbackRef.current
    playbackDiagnosticsRef.current.setContext(context)
    playbackDiagnosticsRef.current.receive(responseId, item.duration)
    if (!playback.queue) {
      playback.queue = createPcmPlaybackQueue({
        remote: buffersPlayback(gatewayTransportIsRemote(), pacedOutputAudioRef.current),
        onFlush: items => items.forEach(scheduleAudioItem),
        onUnderrun: id => playbackDiagnosticsRef.current.underrun(id),
      })
    }
    playback.queue.push(item, {
      timelineAheadSeconds: Math.max(0, playbackCursorOn(playback, context) - context.currentTime),
    })
  }, [failPlayback, scheduleAudioItem])
  useEffect(() => {
    if (!suspended) return
    dispatchClientState({
      type: GatewayServerEvent.VOICE_STATE,
      state: 'idle',
    })
    dispatchClientState({
      type: GatewayServerEvent.VOICE_CONNECTION,
      state: 'hidden',
    })
    setInputReady(false)
    setError('')
    setVisualError(false)
  }, [suspended])

  useEffect(() => {
    if (!connect) {
      dispatchClientState({
        type: GatewayServerEvent.VOICE_STATE,
        state: 'idle',
      })
      dispatchClientState({
        type: GatewayServerEvent.VOICE_CONNECTION,
        state: 'hidden',
      })
      dispatchClientState({
        type: GatewayServerEvent.VOICE_OWNERSHIP,
        state: 'available',
        holder: null,
      })
      setConnectionBlocked('')
      setInputReady(false)
      setError('')
      setVisualError(false)
      return undefined
    }
    const mutedResponses = mutedPlaybackResponses.current
    let connectionDisposed = false
    const currentConnection = () => !connectionDisposed && eventSessionRef.current === sessionId
    const handleEvent = event => {
      if (!currentConnection()) return
      dispatchClientState(event)
      if (event.type === GatewayServerEvent.AVATAR_STATE) {
        updateAvatar(event)
        if (event.state === 'ready' || event.state === 'active') setAvatarMuted(false)
        if (event.state !== 'active') setOutputActive(false)
      }
      if (event.type === GatewayServerEvent.VOICE_STATE && avatarRef.current.state === 'active') {
        setOutputActive(event.state === 'speaking')
        if (event.state === 'speaking') setAvatarMuted(false)
      }
      if (event.type === GatewayServerEvent.VOICE_READY) interruptionPlaysOutRef.current = event.interruptionPlaysOut === true
      if (event.type === GatewayServerEvent.VOICE_READY && pacedOutputAudioRef.current !== (event.pacedOutputAudio === true)) {
        pacedOutputAudioRef.current = event.pacedOutputAudio === true
        // A queue built for the other pacing plays what it holds; the next chunk builds the right one.
        playbackRef.current.queue?.finish?.()
        playbackRef.current.queue = null
      }
      if (event.type === GatewayServerEvent.VOICE_READY && event.inputSampleRate) {
        inputSampleRate.current = event.inputSampleRate
        hasConnectedRef.current = true
        setError('')
        setVisualError(false)
        flushPendingManualInputs()
      }
      if (event.type === GatewayServerEvent.VOICE_CONNECTION) {
        if (event.state === 'connected') {
          hasConnectedRef.current = true
          setError('')
          setVisualError(false)
          flushPendingManualInputs()
        } else if (event.state === 'unavailable') {
          setError(event.message || t('语音前台连接异常，正在重试'))
          setVisualError(true)
        }
      }
      if (event.type === GatewayServerEvent.TURN_STARTED) {
        currentTurnId.current = event.turnId || ''
        if (
          manualInputPendingRef.current
          && String(event.turnId || '').startsWith('text_')
        ) {
          manualInputTurnRef.current = event.turnId
        }
      }
      if (releasesManualInputGuard(event, manualInputTurnRef.current)) {
        releaseManualInputGuard()
      }
      if (stopsPlaybackOnVoiceState(event, currentTurnId.current, interruptionPlaysOutRef.current)) {
        stopPlayback('user_interruption')
      }
      if (event.type === GatewayServerEvent.PLAYBACK_CLEAR) {
        stopPlayback(event.reason || '')
      }
      if (event.type === GatewayServerEvent.AUDIO_DELTA) {
        if (outputMutedRef.current || !audioRef.current) {
          consumeMutedAudio(event.responseId)
        } else {
          play(event.audio, event.sampleRate, event.responseId)
        }
      }
      if (event.type === GatewayServerEvent.AUDIO_DONE) {
        if (mutedPlaybackResponses.current.has(event.responseId)) {
          finishMutedAudio(event.responseId)
        } else {
          markAudioDone(event.responseId)
        }
      }
      if (event.type === GatewayServerEvent.ERROR) setError(event.message)
      eventRef.current?.(event)
    }
    const client = new GatewayClient({
      url: socketUrl(sessionId, workspace, workspaceToken),
      createSocket: url => new WebSocket(url),
      clientType,
      clientLabel,
      clientInstanceId: clientInstanceId.current,
      capabilities: [...new Set([...gatewayClientCapabilities({ clientType }), ...JSON.parse(additionalCapabilitiesSignature)])],
      tools: JSON.parse(clientToolsSignature),
      presence: clientPresenceRef.current,
      takeover: takeoverRequested.current,
      locale: navigator.language,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      configure: () => {
        const mode = realtimeClientMode({
          enabled: enabledRef.current,
          inputReady: inputReadyRef.current,
          inputOnlyMute,
          wakeWordOnly: wakeWordOnlyRef.current,
        })
        return {
          type: GatewayClientEvent.CONNECT,
          ...(workspace ? { workspace } : {}),
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          locale: navigator.language,
          voiceEnabled: mode.outputEnabled,
          inputEnabled: mode.inputEnabled,
          outputEnabled: mode.outputEnabled,
          textOnly: mode.textOnly,
          wakeWordOnly: wakeWordOnlyRef.current,
          clientType,
          clientLabel,
          inputCapabilities: clientInputCapabilities(clientType),
          clientStates: clientStatesSignature
            ? clientStatesSignature.split(',')
            : [],
          tools: JSON.parse(clientToolsSignature),
          ...(clientPresenceRef.current ? { clientPresence: clientPresenceRef.current } : {}),
          clientInstanceId: clientInstanceId.current,
          // Empty means "keep the server default front end".
          ...(realtimeProvider ? { provider: realtimeProvider } : {}),
        }
      },
      onEvent: handleEvent,
      onAction: event => { if (currentConnection()) clientActionRef.current?.(event) },
      onRecovery: recovery => { if (currentConnection()) eventRef.current?.({ type: 'session.recovered', ...recovery }) },
      onStatus: status => {
        if (!currentConnection()) return
        if (status.state === 'connected') {
          setImageBufferAvailable(client.supports?.(GatewayClientCapability.INPUT_IMAGE_BUFFER) === true)
          setConnectionBlocked('')
          takeoverRequested.current = false
          setError('')
          setVisualError(false)
          const connectedEvent = { type: GatewayServerEvent.GATEWAY_CONNECTED }
          dispatchClientState(connectedEvent)
          eventRef.current?.(connectedEvent)
        } else if (status.state === 'occupied') {
          updateAvatar({ type: GatewayServerEvent.AVATAR_STATE, ...initialAvatarState() })
          releaseManualInputGuard()
          stopPlayback()
          setConnectionBlocked('client_occupied')
          dispatchClientState({ type: GatewayServerEvent.GATEWAY_DISCONNECTED })
          setError('语音被其他入口占用。点抢占，让这个窗口占用。')
          setVisualError(true)
        } else if (status.state === 'unavailable') {
          dispatchClientState({
            type: GatewayServerEvent.VOICE_CONNECTION,
            state: 'unavailable',
          })
          setError(t('实时语音连接中断，正在重连'))
          setVisualError(true)
        } else if (status.state === 'disconnected') {
          updateAvatar({ type: GatewayServerEvent.AVATAR_STATE, ...initialAvatarState() })
          releaseManualInputGuard()
          stopPlayback()
          const disconnectedEvent = {
          type: GatewayServerEvent.GATEWAY_DISCONNECTED,
        }
        dispatchClientState(disconnectedEvent)
          setError(t('实时语音连接中断，正在重连'))
          setVisualError(true)
          eventRef.current?.(disconnectedEvent)
        }
      }
    })
    socketRef.current = client
    setError('')
    dispatchClientState({
      type: GatewayServerEvent.VOICE_CONNECTION,
      state: 'connecting',
    })
    client.start()

    return () => {
      connectionDisposed = true
      updateAvatar({ type: GatewayServerEvent.AVATAR_STATE, ...initialAvatarState() })
      stopPlayback('connection_closed')
      client.stop()
      socketRef.current = null
      mutedResponses.clear()
      releaseManualInputGuard()
    }
  }, [
    connectionRevision,
    additionalCapabilitiesSignature,
    updateAvatar,
    clientLabel,
    clientStatesSignature,
    clientToolsSignature,
    clientType,
    connect,
    consumeMutedAudio,
    finishMutedAudio,
    inputOnlyMute,
    markAudioDone,
    play,
    realtimeProvider,
    releaseManualInputGuard,
    flushPendingManualInputs,
    sessionId,
    workspace,
    workspaceToken,
    stopPlayback,
  ])

  useEffect(() => {
    if (outputMuted) stopPlayback()
  }, [outputMuted, stopPlayback])

  useEffect(() => {
    const outputFollow = createPlaybackOutputFollow({
      mediaDevices: globalThis.navigator?.mediaDevices,
      getContext: () => audioRef.current,
    })
    outputFollow.start()
    return () => outputFollow.stop()
  }, [])

  useEffect(() => {
    pendingManualInputsRef.current = []
  }, [sessionId])

  useEffect(() => {
    if (!connect || !enabled || suspended) {
      inputReadyRef.current = false
      setInputReady(false)
      sendSocketEvent(microphoneControlEvent({
        enabled: false,
        inputOnlyMute,
        wakeWordOnly: false,
      }))
      return undefined
    }

    let disposed = false
    inputReadyRef.current = false
    const setCaptureReady = ready => {
      if (disposed) return
      const changed = inputReadyRef.current !== ready
      inputReadyRef.current = ready
      setInputReady(ready)
      if (!changed) return
      sendSocketEvent(microphoneControlEvent({
        enabled: ready,
        inputOnlyMute,
        wakeWordOnly: ready && wakeWordOnlyRef.current,
      }))
    }
    const failInput = reason => {
      const message = microphoneErrorMessage(reason, { native: isNativeClient() })
      inputReadyRef.current = false
      setInputReady(false)
      sendSocketEvent(microphoneControlEvent({
        enabled: false,
        inputOnlyMute,
        wakeWordOnly: false,
      }))
      setError(message)
      setVisualError(true)
      inputErrorRef.current?.(message)
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      failInput(t('无法打开麦克风'))
      return undefined
    }
    const unsupportedInput = message => {
      const error = new Error(message)
      error.name = 'NotSupportedError'
      return error
    }
    const capture = createMicrophoneCaptureLifecycle({
      mediaDevices: navigator.mediaDevices,
      acquire: async () => {
        if (!activateAudio()) {
          throw unsupportedInput(t('当前浏览器不支持实时语音播放'))
        }
        const context = audioRef.current
        if (!context) throw unsupportedInput(t('无法初始化实时语音播放'))
        if (context.state === 'suspended') await context.resume()
        const media = await acquireMicrophoneStream(navigator.mediaDevices)
        const wakeWordResampler = createStreamingResampler()
        const inputResampler = createStreamingResampler()
        let inputResamplerSocket = null
        let inputAudioSender = null
        let source
        let processor
        let closeProcessor = () => {}
        let captureClosed = false
        try {
          source = context.createMediaStreamSource(media)
          const analyser = context.createAnalyser()
          analyser.fftSize = 256
          source.connect(analyser)
          waveformAnalysers.current.input = analyser
          const worklet = await createMicrophoneAudioWorkletNode({
            context,
            moduleUrl: microphoneAudioWorkletProcessorUrl,
            onSamples: rawSamples => {
              if (captureClosed) return
              const samples = microphoneSamplesDuringManualInput(
                rawSamples,
                manualInputPendingRef.current,
              )
              if (wakeWordOnlyRef.current) {
                inputResampler.reset()
                inputResamplerSocket = null
                inputAudioSender?.reset()
                inputAudioSender = null
                const wakeAudio = wakeWordResampler.process(samples, context.sampleRate, 16_000)
                if (wakeAudio.length) wakeWordAudioRef.current?.(pcmBase64(wakeAudio), 16_000)
                return
              }
              wakeWordResampler.reset()
              const socket = socketRef.current
              if (socket?.readyState !== WebSocket.OPEN) {
                inputResampler.reset()
                inputResamplerSocket = null
                inputAudioSender?.reset()
                inputAudioSender = null
                return
              }
              if (socket !== inputResamplerSocket) {
                inputResampler.reset()
                inputResamplerSocket = socket
                inputAudioSender = createRealtimeAudioSendController({
                  send: event => socket.send(event),
                  getBufferedAmount: () => socket.bufferedAmount,
                })
              }
              const audio = inputResampler.process(
                samples,
                context.sampleRate,
                inputSampleRate.current,
              )
              if (audio.length) {
                inputAudioSender.send({
                  type: GatewayClientEvent.AUDIO_APPEND,
                  audio: pcmBase64(audio),
                })
              }
            },
          })
          processor = worklet.node
          closeProcessor = worklet.close
          source.connect(processor)
          processor.connect(context.destination)
          return {
            media,
            track: media.getAudioTracks()[0],
            close() {
              captureClosed = true
              media.getTracks().forEach(track => track.stop())
              wakeWordResampler.reset()
              inputResampler.reset()
              inputResamplerSocket = null
              inputAudioSender?.reset()
              inputAudioSender = null
              closeProcessor()
              source?.disconnect()
              if (waveformAnalysers.current.input === analyser) waveformAnalysers.current.input = null
              analyser.disconnect()
            },
          }
        } catch (error) {
          captureClosed = true
          media.getTracks().forEach(track => track.stop())
          closeProcessor()
          source?.disconnect()
          throw error
        }
      },
      onState: captureState => {
        if (captureState.state === 'ready') {
          setError('')
          setVisualError(false)
          setCaptureReady(true)
          return
        }
        setCaptureReady(false)
        if (captureState.error && captureState.recoverable) {
          setError(captureState.state === 'unavailable'
            ? t('未检测到可用麦克风，连接设备后会自动恢复')
            : t('正在切换麦克风'))
          setVisualError(true)
        }
      },
      onFatalError: failInput,
    })
    capture.start()

    return () => {
      disposed = true
      inputReadyRef.current = false
      setInputReady(false)
      capture.stop()
    }
  }, [
    activateAudio,
    connect,
    enabled,
    inputOnlyMute,
    sendSocketEvent,
    sessionId,
    suspended,
  ])

  useEffect(() => {
    if (!enabled || suspended || !inputReadyRef.current) return
    sendSocketEvent(microphoneControlEvent({
      enabled: true,
      inputOnlyMute,
      wakeWordOnly,
    }))
  }, [enabled, inputOnlyMute, sendSocketEvent, suspended, wakeWordOnly])

  useEffect(() => {
    if (!suspended) return
    const audio = audioRef.current
    audioRef.current = null
    playbackDiagnosticsRef.current.reset()
    audio?.close()
  }, [suspended])

  useEffect(() => () => {
    playbackDiagnosticsRef.current.reset()
    audioRef.current?.close()
    audioRef.current = null
  }, [])

  // A frontend whose model finishes the speech it already generated plays it out, then stops.
  const interrupt = () => {
    if (!interruptionPlaysOutRef.current) stopPlayback('user_interruption')
    sendSocketEvent({ type: 'interrupt' })
  }

  // 桌面唤起（快捷键/托盘）时显式唤醒 Gateway：唤醒词开启时 socket 在休眠
  // 期间保持连接，不会重发 connect，需要专门的事件恢复前台语音连接。
  const wake = useCallback(() => (
    sendSocketEvent({ type: GatewayClientEvent.WAKE })
  ), [sendSocketEvent])

  const publishClientEvent = useCallback((name, data = {}, deliveryHint) => (
    sendSocketEvent({
      type: GatewayClientProtocolEvent.CLIENT_EVENT_PUBLISH,
      event_id: createGatewayProtocolEventId('client'),
      name,
      data,
      ...(deliveryHint ? { delivery_hint: deliveryHint } : {}),
    })
  ), [sendSocketEvent])

  const requestGateway = useCallback((type, payload = {}) => {
    const client = socketRef.current
    if (!client?.request) {
      return Promise.reject(Object.assign(new Error('Gateway 尚未连接'), {
        code: 'client_not_ready',
      }))
    }
    return client.request(type, payload)
  }, [])
  const listTasks = useCallback(options => requestGateway(
    GatewayClientProtocolEvent.TASK_LIST,
    options,
  ).then(result => result.tasks), [requestGateway])
  const getTask = useCallback(taskId => requestGateway(
    GatewayClientProtocolEvent.TASK_GET,
    { task_id: taskId },
  ).then(result => result.task), [requestGateway])
  const cancelTask = useCallback(taskId => requestGateway(
    GatewayClientProtocolEvent.TASK_CANCEL,
    { task_id: taskId },
  ).then(result => result.task), [requestGateway])
  const respondPermission = useCallback((permissionId, decision) => requestGateway(
    GatewayClientProtocolEvent.PERMISSION_RESPOND,
    { permission_id: permissionId, decision },
  ).then(result => result.permission), [requestGateway])
  const respondToInput = useCallback((taskId, inputRequestId, response) => requestGateway(
    GatewayClientProtocolEvent.INPUT_RESPOND,
    { task_id: taskId, input_request_id: inputRequestId, ...response },
  ).then(result => result.input), [requestGateway])
  const conversationHistory = useCallback(() => requestGateway(
    GatewayClientProtocolEvent.CONVERSATION_HISTORY,
  ).then(result => result.messages), [requestGateway])

  const sendInput = useCallback(parts => {
    holdManualInputGuard()
    const event = {
      type: GatewayClientEvent.INPUT_MESSAGE,
      parts,
    }
    if (socketRef.current?.readyState === WebSocket.OPEN) {
      if (sendSocketEvent(event)) return true
      releaseManualInputGuard()
      return false
    }
    if (hasConnectedRef.current) {
      pendingManualInputsRef.current.push(event)
      return true
    }
    releaseManualInputGuard()
    return false
  }, [holdManualInputGuard, releaseManualInputGuard, sendSocketEvent])

  return {
    state,
    visualState: visualVoiceState(state),
    inputReady,
    outputActive,
    avatar,
    avatarMuted,
    startAvatar,
    stopAvatar,
    avatarReady,
    error,
    visualError,
    connectionState,
    connectionBlocked,
    wakeWordActive,
    ownership,
    activateAudio,
    readAudioSamples,
    subscribeOutputPcm,
    retryConnection,
    takeoverConnection,
    interrupt,
    wake,
    publishClientEvent,
    sendInput,
    listTasks,
    getTask,
    cancelTask,
    respondPermission,
    respondToInput,
    conversationHistory,
    imageBufferAvailable,
    sendImageFrame,
    clearImageBuffer,
  }
}
