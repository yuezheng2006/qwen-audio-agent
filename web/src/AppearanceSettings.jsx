import { useState } from 'react'
import { setRuntimeLanguage } from './i18n.js'
import { Icon } from './ui/icons.jsx'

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

function Choice({ value, selected, label, icon, onSelect }) {
  return (
    <button
      type="button"
      className="ui-structural-button settings-choice"
      aria-pressed={selected}
      aria-label={label}
      onClick={() => onSelect(value)}
    >
      {icon ? <Icon name={icon} size={16} /> : null}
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
        <h2><Icon name="moon" size={16} /> 主题</h2>
        <div className="settings-choice-row">
          <Choice value="dark" selected={theme === 'dark'} icon="moon" label="深色" onSelect={changeTheme} />
          <Choice value="light" selected={theme === 'light'} icon="sun" label="浅色" onSelect={changeTheme} />
        </div>
        <h2><Icon name="rows" size={16} /> 密度</h2>
        <div className="settings-choice-row">
          <Choice value="compact" selected={density === 'compact'} icon="rows" label="紧凑" onSelect={changeDensity} />
          <Choice value="comfortable" selected={density === 'comfortable'} icon="squaresFour" label="标准" onSelect={changeDensity} />
          <Choice value="roomy" selected={density === 'roomy'} icon="stack" label="宽松" onSelect={changeDensity} />
        </div>
        <h2><Icon name="textAa" size={16} /> 字体</h2>
        <div className="settings-choice-row">
          <Choice value="sans" selected={font === 'sans'} icon="textAa" label="系统" onSelect={changeFont} />
          <Choice value="mono" selected={font === 'mono'} icon="code" label="等宽" onSelect={changeFont} />
        </div>
        <div className="settings-row">
          <strong><Icon name="translate" size={16} /> 语言</strong>
          <select aria-label="界面语言" value={language} onChange={event => changeLanguage(event.target.value)}>
            <option value="zh-CN">简体中文</option>
            <option value="en">English</option>
          </select>
        </div>
      </section>
    </div>
  )
}
