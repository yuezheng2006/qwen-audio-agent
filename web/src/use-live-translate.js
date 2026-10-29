import { useCallback, useEffect, useRef, useState } from 'react'
import { liveTranslateSocketUrl } from './app-paths.js'
import { acquireMicrophoneStream, acquireSystemPlaybackStream } from './audio-devices.js'
import {
  CAPTURE_SYSTEM_PLAYBACK,
  resolveCaptureRequest,
  systemPlaybackGuidance,
} from '../../shared/system-playback.mjs'
import {
  createPcmPlaybackQueue,
  createStreamingResampler,
  decodePcm,
  pcmBase64,
} from './realtime/audio.js'
import { createMicrophoneAudioWorkletNode } from './realtime/microphone-audio-worklet.js'
import { isNativeClient } from './desktop-bridge.js'
import { t } from './i18n.js'
import { emptyTranslateLog, reduceTranslateLog, schedulePlaybackCursor, shouldPauseMic } from './live-translate.js'
import { isNativeLiveTranslateEngine } from '../../shared/live-translate.mjs'
import { microphoneErrorMessage } from './realtime/microphone-capture.js'

const microphoneAudioWorkletProcessorUrl = new URL(
  './realtime/microphone-audio-worklet-processor.js?no-inline',
  import.meta.url,
).href

export function useLiveTranslate({ open }) {
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [log, setLog] = useState(emptyTranslateLog)
  const [knobs, setKnobs] = useState(null)
  const socketRef = useRef(null)
  const captureRef = useRef(null)
  const speedRef = useRef(1)
  const engineRef = useRef('cascade')
  const captureModeRef = useRef('microphone')

  const stop = useCallback(() => {
    const capture = captureRef.current
    captureRef.current = null
    capture?.close?.()
    const socket = socketRef.current
    socketRef.current = null
    if (socket && socket.readyState === WebSocket.OPEN) socket.close()
    setStatus('idle')
  }, [])

  useEffect(() => {
    if (!open) stop()
  }, [open, stop])

  useEffect(() => () => { stop() }, [stop])

  const send = useCallback(event => {
    const socket = socketRef.current
    if (socket?.readyState !== WebSocket.OPEN) return false
    socket.send(JSON.stringify(event))
    return true
  }, [])

  const start = useCallback(async settings => {
    if (socketRef.current) return
    setError('')
    setLog(emptyTranslateLog())
    setKnobs(null)
    setStatus('connecting')
    engineRef.current = settings?.engine || 'cascade'
    const systemPlayback = settings?.capture === CAPTURE_SYSTEM_PLAYBACK
    captureModeRef.current = systemPlayback ? CAPTURE_SYSTEM_PLAYBACK : 'microphone'
    let context
    let media
    let worklet
    let playbackCursor = 0
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext
      if (!AudioContext || !navigator.mediaDevices?.getUserMedia) {
        throw new Error(systemPlayback ? systemPlaybackGuidance(settings?.platform) : t('当前浏览器不支持实时翻译'))
      }
      let captureDecision = { kind: 'microphone' }
      if (systemPlayback) {
        if (!navigator.mediaDevices.enumerateDevices) throw new Error(systemPlaybackGuidance(settings?.platform))
        const devices = await navigator.mediaDevices.enumerateDevices()
        captureDecision = resolveCaptureRequest({
          capture: settings.capture,
          devices,
          selectedDeviceId: settings.playbackDeviceId,
          platform: settings.platform,
        })
        if (captureDecision.kind === 'reject') throw new Error(captureDecision.message)
      }
      context = new AudioContext()
      if (context.state === 'suspended') await context.resume()
      media = systemPlayback
        ? await acquireSystemPlaybackStream(navigator.mediaDevices, captureDecision.deviceId)
        : await acquireMicrophoneStream(navigator.mediaDevices)
      const source = context.createMediaStreamSource(media)
      const resampler = createStreamingResampler()
      const playback = createPcmPlaybackQueue({
        onFlush: items => {
          for (const item of items) {
            const buffer = context.createBuffer(1, item.samples.length, item.sampleRate)
            buffer.getChannelData(0).set(item.samples)
            const node = context.createBufferSource()
            node.buffer = buffer
            node.playbackRate.value = speedRef.current || 1
            node.connect(context.destination)
            const at = Math.max(context.currentTime, playbackCursor)
            node.start(at)
            playbackCursor = schedulePlaybackCursor(context.currentTime, playbackCursor, item.duration / (node.playbackRate.value || 1))
          }
        },
      })
      const socket = new WebSocket(liveTranslateSocketUrl())
      socketRef.current = socket
      await new Promise((resolve, reject) => {
        const fail = () => reject(new Error(t('实时翻译通道没有连上')))
        socket.addEventListener('open', resolve, { once: true })
        socket.addEventListener('error', fail, { once: true })
      })
      socket.addEventListener('message', event => {
        let payload
        try {
          payload = JSON.parse(event.data)
        } catch {
          return
        }
        if (payload.type === 'session.updated' && payload.session) {
          engineRef.current = payload.session.engine || engineRef.current
          if (payload.session.knobs) {
            setKnobs(payload.session.knobs)
            speedRef.current = isNativeLiveTranslateEngine(payload.session.engine)
              ? 1
              : payload.session.knobs.speed || 1
          }
        }
        if (payload.type === 'error') setError(payload.message || t('翻译失败'))
        if (payload.type === 'audio.delta' && payload.audio) {
          const samples = decodePcm(payload.audio)
          const sampleRate = payload.sampleRate || 24000
          playback.push({
            samples,
            sampleRate,
            duration: samples.length / sampleRate,
            responseId: 'translate',
          })
        }
        if (payload.type === 'audio.done') {
          playbackCursor = schedulePlaybackCursor(context.currentTime, playbackCursor, 0, 0.4)
        }
        setLog(current => reduceTranslateLog(current, payload))
      })
      socket.addEventListener('close', () => {
        if (socketRef.current === socket) setStatus('idle')
      })
      const session = { ...settings }
      delete session.capture
      delete session.playbackDeviceId
      delete session.platform
      socket.send(JSON.stringify({ type: 'session.update', session }))
      worklet = await createMicrophoneAudioWorkletNode({
        context,
        moduleUrl: microphoneAudioWorkletProcessorUrl,
        onSamples: samples => {
          if (socket.readyState !== WebSocket.OPEN) return
          if (
            captureModeRef.current !== CAPTURE_SYSTEM_PLAYBACK
            && !isNativeLiveTranslateEngine(engineRef.current)
            && shouldPauseMic(context.currentTime, playbackCursor)
          ) return
          const audio = resampler.process(samples, context.sampleRate, 16000)
          if (!audio.length) return
          socket.send(JSON.stringify({ type: 'audio.append', audio: pcmBase64(audio) }))
        },
      })
      source.connect(worklet.node)
      const mute = context.createGain()
      mute.gain.value = 0
      worklet.node.connect(mute)
      mute.connect(context.destination)
      captureRef.current = {
        close() {
          worklet.close()
          media.getTracks().forEach(track => track.stop())
          playback.reset()
          context.close().catch(() => {})
        },
      }
      setStatus('live')
    } catch (reason) {
      media?.getTracks().forEach(track => track.stop())
      worklet?.close?.()
      context?.close?.().catch(() => {})
      socketRef.current?.close?.()
      socketRef.current = null
      setStatus('idle')
      const message = systemPlayback && !reason?.name
        ? (reason?.message || systemPlaybackGuidance(settings?.platform))
        : systemPlayback && reason?.name === 'NotFoundError'
          ? '所选回环输入已经不在，请重新选择后再开始。'
          : microphoneErrorMessage(reason, { native: isNativeClient() })
      setError(t(message) || t('无法开始翻译'))
    }
  }, [])

  const hold = useCallback(side => {
    send({ type: 'input.start', side })
  }, [send])

  const release = useCallback(() => {
    send({ type: 'input.stop' })
  }, [send])

  return { status, error, log, knobs, start, stop, hold, release }
}
