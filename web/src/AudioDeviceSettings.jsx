import { useEffect, useState } from 'react'
import { persistAudioDevice, storedAudioInputId, storedAudioOutputId } from './audio-devices.js'
import { Icon } from './ui/icons.jsx'

function deviceLabel(device, fallback) {
  return String(device.label || '').trim() || fallback
}

export default function AudioDeviceSettings({ active }) {
  const [inputs, setInputs] = useState([])
  const [outputs, setOutputs] = useState([])
  const [inputId, setInputId] = useState(() => storedAudioInputId())
  const [outputId, setOutputId] = useState(() => storedAudioOutputId())
  const [error, setError] = useState('')
  useEffect(() => {
    if (!active) return undefined
    let cancelled = false
    const media = navigator.mediaDevices
    if (!media?.enumerateDevices) {
      setError('当前环境不能枚举音频设备。对话使用系统默认麦克风。')
      return undefined
    }
    media.enumerateDevices().then(devices => {
      if (cancelled) return
      setInputs(devices.filter(item => item.kind === 'audioinput'))
      setOutputs(devices.filter(item => item.kind === 'audiooutput'))
      setError('')
    }).catch(() => {
      if (!cancelled) setError('无法读取音频设备列表。对话仍可使用系统默认麦克风。')
    })
    return () => {
      cancelled = true
    }
  }, [active])
  const choose = (kind, value) => {
    persistAudioDevice(kind, value)
    if (kind === 'output') setOutputId(value)
    else setInputId(value)
  }
  return (
    <div className="settings-page">
      <section className="settings-card">
        {error && <p role="status">{error}</p>}
        <label className="voice-field">
          <span><Icon name="mic" size={16} /> 输入</span>
          <select aria-label="输入设备" value={inputId} onChange={event => choose('input', event.target.value)}>
            <option value="">系统默认麦克风</option>
            {inputs.map((device, index) => (
              <option key={device.deviceId || index} value={device.deviceId}>
                {deviceLabel(device, `麦克风 ${index + 1}`)}
              </option>
            ))}
          </select>
        </label>
        <p className="studio-form-hint">播放内容转写在实时翻译里选「播放内容」。本页输入仍是麦克风。macOS 需要你自己准备虚拟声卡；这里不会安装 BlackHole，也没有 ScreenCaptureKit、WASAPI 或 Pulse 采集。</p>
        <label className="voice-field">
          <span><Icon name="speaker" size={16} /> 输出</span>
          <select aria-label="输出设备" value={outputId} onChange={event => choose('output', event.target.value)}>
            <option value="">系统默认扬声器</option>
            {outputs.map((device, index) => (
              <option key={device.deviceId || index} value={device.deviceId}>
                {deviceLabel(device, `扬声器 ${index + 1}`)}
              </option>
            ))}
          </select>
        </label>
      </section>
    </div>
  )
}
