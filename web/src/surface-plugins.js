/**
 * Surface plugins. Each capability stays registered here; the shell only
 * mounts the ones the current focus selection enables.
 *
 * Home, conversation, and settings are the shell. They are not plugins.
 * Add a capability by registering it, then render its panel behind the same id.
 */

const STORAGE_KEY = 'lingora.surface.plugins'
const plugins = new Map()

const BUILTIN_SURFACE_PLUGINS = [
  { id: 'gallery', label: '声音库', description: '已有音色。', icon: 'books', placement: 'rail', view: 'gallery', defaultEnabled: true },
  { id: 'design', label: '声音设计', description: '用描述生成一种声音。', icon: 'wand', placement: 'rail', view: 'design', defaultEnabled: true },
  { id: 'clone', label: '声音克隆', description: '用一段参考声音复刻。', icon: 'fingerprint', placement: 'rail', view: 'clone', defaultEnabled: true },
  { id: 'catalogue', label: '模型与配置', description: '本机模型与服务。', icon: 'faders', placement: 'rail', view: 'catalogue', defaultEnabled: true },
  { id: 'podcast', label: '播客', description: '单人、栏目和有声内容。', icon: 'waveform', placement: 'rail', view: 'podcast', defaultEnabled: true },
  { id: 'transcribe', label: '转录', description: '音频转文字。', icon: 'file', placement: 'rail', view: 'transcribe', defaultEnabled: false },
  { id: 'idea-inbox', label: '口喷需求', description: '从语音整理开发需求卡。', icon: 'notes', placement: 'rail', view: 'idea-inbox', defaultEnabled: true },
  { id: 'translate', label: '翻译', description: '实时翻译。', icon: 'translate', placement: 'rail', view: 'translate', defaultEnabled: false },
  { id: 'singing', label: '音乐创作', description: '从灵感、歌词到歌曲。', icon: 'music', placement: 'rail', view: 'singing', defaultEnabled: true },
  { id: 'library', label: '资料', description: '知识与人格资料。', icon: 'list', placement: 'footer', view: null, defaultEnabled: true },
]

export function registerSurfacePlugin(plugin) {
  const id = String(plugin?.id || '').trim()
  if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new Error(`界面插件 id 无效：${id || '(empty)'}`)
  if (plugins.has(id)) throw new Error(`界面插件已注册：${id}`)
  if (!plugin.label) throw new Error(`界面插件 ${id} 缺少 label`)
  plugins.set(id, Object.freeze({
    id,
    label: plugin.label,
    description: String(plugin.description || ''),
    icon: plugin.icon || 'gear',
    placement: plugin.placement === 'footer' ? 'footer' : 'rail',
    view: plugin.view || id,
    defaultEnabled: plugin.defaultEnabled !== false,
  }))
  return plugins.get(id)
}

for (const plugin of BUILTIN_SURFACE_PLUGINS) registerSurfacePlugin(plugin)

export function listSurfacePlugins() {
  return [...plugins.values()]
}

function storedSelection() {
  try {
    const parsed = JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) || 'null')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

export function readSurfaceEnabled() {
  const stored = storedSelection()
  const enabled = new Set()
  for (const plugin of plugins.values()) {
    const value = stored[plugin.id]
    if (typeof value === 'boolean' ? value : plugin.defaultEnabled) enabled.add(plugin.id)
  }
  return enabled
}

export function writeSurfaceEnabled(id, on, current = readSurfaceEnabled()) {
  if (!plugins.has(id)) throw new Error(`界面插件未注册：${id}`)
  const next = new Set(current)
  if (on) next.add(id)
  else next.delete(id)
  const record = {}
  for (const plugin of plugins.values()) record[plugin.id] = next.has(plugin.id)
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(record))
  } catch {
    // private mode
  }
  return next
}

export function surfacePluginEnabled(id, enabled = readSurfaceEnabled()) {
  if (id === 'overview' || id === 'home' || id === 'conversation' || id === 'settings' || id === 'coverage') return true
  return enabled.has(id)
}
