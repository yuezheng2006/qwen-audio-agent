import { useState } from 'react'
import { setRuntimeLanguage } from './i18n.js'

const THEME_KEY = 'lingora.theme'
const DENSITY_KEY = 'lingora.density'
const FONT_KEY = 'lingora.font'
const LANG_KEY = 'qwen-audio-lang'

function storedTheme() {
  try {
    return globalThis.localStorage?.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

function storedDensity() {
  try {
    const value = globalThis.localStorage?.getItem(DENSITY_KEY)
    return value === 'compact' || value === 'roomy' ? value : 'comfortable'
  } catch {
    return 'comfortable'
  }
}

function storedFont() {
  try {
    return globalThis.localStorage?.getItem(FONT_KEY) === 'mono' ? 'mono' : 'sans'
  } catch {
    return 'sans'
  }
}

function storedLanguage() {
  try {
    const value = globalThis.localStorage?.getItem(LANG_KEY)
    return value === 'en' ? 'en' : 'zh-CN'
  } catch {
    return 'zh-CN'
  }
}

function writeStore(key, value) {
  try {
    if (value) globalThis.localStorage?.setItem(key, value)
    else globalThis.localStorage?.removeItem(key)
  } catch {
    // ignore
  }
}

export function applyStoredTheme() {
  const theme = storedTheme()
  if (typeof document === 'undefined') return
  if (theme === 'light') document.documentElement.dataset.theme = 'light'
  else delete document.documentElement.dataset.theme
}

export function applyStoredDensity() {
  if (typeof document === 'undefined') return
  const density = storedDensity()
  if (density === 'comfortable') delete document.documentElement.dataset.density
  else document.documentElement.dataset.density = density
}

export function applyStoredFont() {
  if (typeof document === 'undefined') return
  const font = storedFont()
  if (font === 'sans') delete document.documentElement.dataset.font
  else document.documentElement.dataset.font = font
}

export function applyStoredAppearance() {
  applyStoredTheme()
  applyStoredDensity()
  applyStoredFont()
}

function Choice({ value, selected, label, preview, onSelect }) {
  return (
    <button
      type="button"
      className="ui-structural-button settings-choice"
      aria-pressed={selected}
      aria-label={label}
      onClick={() => onSelect(value)}
    >
      {preview}
      <span>{label}</span>
    </button>
  )
}

export default function AppearanceSettings({ onLanguageChange }) {
  const [theme, setTheme] = useState(storedTheme)
  const [density, setDensity] = useState(storedDensity)
  const [font, setFont] = useState(storedFont)
  const [language, setLanguage] = useState(storedLanguage)
  const changeTheme = value => {
    setTheme(value)
    writeStore(THEME_KEY, value === 'light' ? 'light' : '')
    applyStoredTheme()
  }
  const changeDensity = value => {
    setDensity(value)
    writeStore(DENSITY_KEY, value === 'comfortable' ? '' : value)
    applyStoredDensity()
  }
  const changeFont = value => {
    setFont(value)
    writeStore(FONT_KEY, value === 'sans' ? '' : value)
    applyStoredFont()
  }
  const changeLanguage = value => {
    setLanguage(value)
    writeStore(LANG_KEY, value)
    setRuntimeLanguage(value)
    onLanguageChange?.()
  }
  return (
    <div className="settings-page">
      <section className="settings-card">
        <h2>工作区</h2>
        <p>聆界使用左侧图标栏进入各工作区。标题栏标签尚未接入。</p>
        <div className="settings-choice-row">
          <div className="settings-choice" aria-current="true">
            <span className="settings-choice-preview" data-kind="sidebar" aria-hidden="true"><i /><i /><i /></span>
            <span>侧栏导航</span>
          </div>
        </div>
      </section>
      <section className="settings-card">
        <h2>主题</h2>
        <p>深色为产品默认。浅色走 tokens 里已有的映射。</p>
        <div className="settings-choice-row">
          <Choice value="dark" selected={theme === 'dark'} label="深色" onSelect={changeTheme} />
          <Choice value="light" selected={theme === 'light'} label="浅色" onSelect={changeTheme} />
        </div>
      </section>
      <section className="settings-card">
        <h2>密度</h2>
        <p>控件高度来自现有 density token，不另做一套尺寸。</p>
        <div className="settings-choice-row">
          <Choice value="compact" selected={density === 'compact'} label="紧凑" onSelect={changeDensity} />
          <Choice value="comfortable" selected={density === 'comfortable'} label="标准" onSelect={changeDensity} />
          <Choice value="roomy" selected={density === 'roomy'} label="宽松" onSelect={changeDensity} />
        </div>
      </section>
      <section className="settings-card">
        <h2>字体</h2>
        <p>仅切换已有的系统无衬线和等宽 token。</p>
        <div className="settings-choice-row">
          <Choice value="sans" selected={font === 'sans'} label="系统" onSelect={changeFont} />
          <Choice value="mono" selected={font === 'mono'} label="等宽" onSelect={changeFont} />
        </div>
      </section>
      <section className="settings-card" aria-label="通用">
        <h2>通用</h2>
        <div className="settings-row">
          <div>
            <strong>语言</strong>
            <small>界面文案。语音识别语言由对话引擎单独决定。</small>
          </div>
          <select aria-label="界面语言" value={language} onChange={event => changeLanguage(event.target.value)}>
            <option value="zh-CN">简体中文</option>
            <option value="en">English</option>
          </select>
        </div>
      </section>
    </div>
  )
}
