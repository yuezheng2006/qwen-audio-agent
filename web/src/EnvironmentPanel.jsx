import { useRef, useState } from 'react'
import { configureNativeServices, isNativeClient, readNativeEnvironment } from './desktop-bridge.js'
import { Icon } from './ui/icons.jsx'
import {
  SERVICE_CREDENTIALS,
  loadServiceFlags,
  saveServiceCredentials,
} from './service-credentials.js'
import { serviceCredentialGroups } from '../../shared/service-credentials.mjs'

export default function EnvironmentPanel({ environment, onEnvironmentChange, onRefresh, children }) {
  const environmentSection = useRef(null)
  const [draft, setDraft] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const native = isNativeClient()
  const revealRuntime = () => {
    const el = environmentSection.current
    if (!el) return
    el.open = true
    const scroller = el.closest('.settings-content')
    if (scroller) {
      const top = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
      scroller.scrollTo({ top: Math.max(0, top - 12) })
    } else {
      el.scrollIntoView({ block: 'start' })
    }
  }
  const refresh = async () => {
    setBusy(true); setError('')
    try {
      if (native) onEnvironmentChange?.(await readNativeEnvironment())
      else onEnvironmentChange?.({ ...(environment || {}), services: await loadServiceFlags() })
      onRefresh?.()
    }
    catch (reason) { setError(String(reason?.message || reason)) }
    finally { setBusy(false) }
  }
  const save = async event => {
    event.preventDefault(); setBusy(true); setError(''); setMessage('')
    try {
      if (native) {
        const next = await configureNativeServices(draft)
        onEnvironmentChange?.(next); setDraft({})
        setMessage('配置已保存在本机。正在运行的服务需重启后生效。')
      } else {
        const result = await saveServiceCredentials(draft)
        onEnvironmentChange?.({ ...(environment || {}), services: result.services })
        setDraft({})
        if (result.gatewayError) setError(`已保存在此浏览器。${result.gatewayError}`)
        else setMessage(result.gateway ? '已保存到浏览器和本机网关。' : '已保存在此浏览器。')
      }
    } catch (reason) { setError(String(reason?.message || reason)) }
    finally { setBusy(false) }
  }
  const canSave = Object.values(draft).some(value => String(value || '').trim())
  return <div className="environment-panel">
    {error && <p className="settings-error" role="alert">{error}</p>}
    {message && <p className="studio-success" role="status">{message}</p>}
    <form className="settings-card environment-services" onSubmit={save}>
      <header className="settings-card-toolbar">
        <div>
          <strong>第三方服务</strong>
          <small>{native ? '保存在本机，接口不回传明文' : '保存在此浏览器，接口不回传明文'}</small>
        </div>
        <div className="settings-actions">
          <button className="catalogue-refresh" type="button" onClick={revealRuntime}><Icon name="caretDown" size={14} /> 本机与服务配置 ↓</button>
          <button className="catalogue-refresh" type="button" disabled={busy} onClick={refresh}><Icon name="refresh" size={14} /> {busy ? '检查中…' : '重新检查'}</button>
        </div>
      </header>
      <details className="environment-runtime" ref={environmentSection}>
        <summary>本机运行环境</summary>
        <div className="environment-checks">
          {[
            ['运行时与服务依赖', environment?.runtimeReady],
            ['中文系统朗读', environment?.localSpeech],
            ['音视频处理', environment?.ffmpeg && environment?.ffprobe],
            ['在线视频导入', environment?.ytDlp && environment?.python],
          ].map(([label, ready]) => <div className="environment-check" key={label}><strong><Icon name={ready ? 'checkCircle' : 'xCircle'} size={16} /> {label}</strong><span className={`catalogue-badge${ready ? ' available' : ''}`}>{!native || !environment ? '未检查' : ready ? '已就绪' : '未就绪'}</span></div>)}
        </div>
      </details>
      <div className="environment-fields">
        {serviceCredentialGroups(SERVICE_CREDENTIALS).map(group => (
          <section className="environment-group" key={group.label} aria-label={group.label}>
            <h3>{group.label}</h3>
            {group.items.map(service => {
              const configured = environment?.services?.[service.key] === true
              return <label className="voice-field" key={service.key}>
                <span className="service-field-label">
                  <span><Icon name={configured ? 'checkCircle' : 'key'} size={16} /> {service.label} · {configured ? '已配置' : '未配置'}</span>
                  {service.applyUrl ? <a className="service-apply-link" href={service.applyUrl} target="_blank" rel="noreferrer"><Icon name="arrowSquareOut" size={14} /> {service.applyLabel}</a> : null}
                </span>
                <small>{service.detail}</small>
                <input
                  type={service.input === 'url' ? 'text' : 'password'}
                  inputMode={service.input === 'url' ? 'url' : undefined}
                  autoComplete={service.input === 'url' ? 'off' : 'new-password'}
                  spellCheck={false}
                  disabled={busy}
                  aria-label={service.input === 'url' ? `${service.label} 服务地址` : `${service.label} API 密钥`}
                  value={draft[service.key] || ''}
                  onChange={event => setDraft(current => ({ ...current, [service.key]: event.target.value }))}
                  placeholder={configured
                    ? (service.input === 'url' ? '已配置，留空保持原地址' : '已配置，留空保持原密钥')
                    : (service.placeholder || (service.input === 'url' ? `填写 ${service.label} 服务地址` : `填写 ${service.label} API 密钥`))}
                />
              </label>
            })}
          </section>
        ))}
        <button type="submit" className="voice-primary-btn" disabled={busy || !canSave}><Icon name="check" size={16} /> {busy ? '保存中…' : '保存服务配置'}</button>
      </div>
    </form>
    {children}
  </div>
}
