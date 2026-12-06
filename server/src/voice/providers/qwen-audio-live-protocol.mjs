import { randomUUID } from 'node:crypto'

const id = prefix => `${prefix}_${randomUUID().replaceAll('-', '')}`

export function createQwenAudioLiveProtocol({ emit, send } = {}) {
  let activeResponse = ''
  let outputTimer = null
  let inputItem = ''
  const endResponse = () => {
    if (!activeResponse) return
    const response_id = activeResponse
    activeResponse = ''
    emit?.({ type: 'response.done', response: { id: response_id, status: 'completed' }, response_id })
  }
  const startResponse = () => {
    if (activeResponse) return activeResponse
    activeResponse = id('qwen-live')
    emit?.({ type: 'response.created', response: { id: activeResponse, status: 'in_progress' }, response_id: activeResponse })
    return activeResponse
  }
  const activity = () => {
    clearTimeout(outputTimer)
    outputTimer = setTimeout(endResponse, 1400)
    outputTimer.unref?.()
  }
  return Object.freeze({
    encodeOutgoing: payload => payload == null ? null : ({ event_id: id('event'), ...payload }),
    normalizeIncoming(event) {
      switch (event?.type) {
        case 'session.created': return { type: 'session.created', session: event.session }
        case 'session.updated': return { type: 'session.updated', session: event.session }
        case 'session.input_transcript.delta':
          if (!inputItem) inputItem = id('input')
          return { type: 'conversation.item.input_audio_transcription.delta', item_id: inputItem, delta: event.delta || '', text: event.text || '' }
        case 'session.input_transcript.done': {
          const item_id = inputItem || id('input')
          inputItem = ''
          return { type: 'conversation.item.input_audio_transcription.completed', item_id, transcript: event.transcript || event.text || '' }
        }
        case 'session.output_transcript.delta':
          activity()
          return { type: 'response.output_audio_transcript.delta', response_id: startResponse(), delta: event.delta || '' }
        case 'session.output_audio.delta':
          activity()
          return { type: 'response.output_audio.delta', response_id: startResponse(), delta: event.delta || '' }
        case 'session.event': {
          const data = event.event || event
          if (data.type === 'function_call' || data.type === 'tool_call') {
            return { type: 'response.function_call_arguments.done', response_id: data.response_id || activeResponse || startResponse(), call_id: data.call_id || data.id || id('call'), name: data.name || data.function?.name, arguments: typeof data.arguments === 'string' ? data.arguments : JSON.stringify(data.arguments || {}) }
          }
          return []
        }
        case 'session.usage.updated': return []
        case 'session.closed':
          clearTimeout(outputTimer)
          endResponse()
          return { type: 'session.closed', reason: event.reason }
        case 'error': return { type: 'error', error: event.error || event }
        default: return []
      }
    },
    sessionUpdate: session => ({ type: 'session.update', session }),
    audioAppend: audio => ({ type: 'session.input_audio.append', audio }),
    imageAppend: () => null,
    conversationItemId: () => id('item'),
    conversationItemCreate: item => ({ type: 'session.item.create', item }),
    responseCreate: () => null,
    correlateResponseCreate: payload => payload,
    responseCorrelationId: () => '',
    responseCancel: () => null,
    userTextItem: text => ({ type: 'message', role: 'user', content: [{ type: 'input_text', text }] }),
    functionOutputItem: (callId, output) => ({ type: 'function_call_output', call_id: callId, output: JSON.stringify(output) }),
    inputMute: () => ({ type: 'session.input_audio.mute' }),
    inputUnmute: () => ({ type: 'session.input_audio.unmute' }),
    sessionClose: () => ({ type: 'session.close' }),
  })
}
