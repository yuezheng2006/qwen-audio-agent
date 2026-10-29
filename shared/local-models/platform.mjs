import { homedir, platform } from 'node:os'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { LocalModelError } from './schema.mjs'

export function defaultLocalModelRoot({ home = homedir(), os = platform(), dataHome = process.env.XDG_DATA_HOME } = {}) {
  if (os === 'win32') return join(home, 'AppData', 'Local', 'qwen-audio-agent', 'models')
  if (os === 'darwin') return join(home, 'Library', 'Application Support', 'qwen-audio-agent', 'models')
  return join(dataHome && isAbsolute(dataHome) ? dataHome : join(home, '.local', 'share'), 'qwen-audio-agent', 'models')
}

export function resolveLocalModelPath(root, id, fileName = 'model.gguf') {
  if (!isAbsolute(root) || !/^[a-z0-9][a-z0-9._-]*$/.test(id) || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(fileName)) throw new LocalModelError('LOCAL_MODEL_PATH_INVALID', `invalid model path: ${id}`)
  const candidate = resolve(root, id, fileName)
  const rootResolved = resolve(root)
  if (relative(rootResolved, candidate).startsWith('..')) throw new LocalModelError('LOCAL_MODEL_PATH_INVALID', `model path escapes root: ${id}`)
  return candidate
}
