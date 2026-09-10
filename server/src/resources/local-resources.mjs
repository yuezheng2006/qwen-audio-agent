import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'

const MAX_BYTES = 64 * 1024
function fail(message, status = 400) { throw Object.assign(new Error(message), { status }) }
function owner(value) { if (typeof value !== 'string' || !value.trim()) fail('需要已认证身份', 401); return value }
function fingerprint(stat) { return `${stat.dev}:${stat.ino}` }
function publicResource({ id, path, kind, duration }) { return { id, name: basename(path), path, kind, duration, readOnly: true } }

/** Gateway-only grants. Native Agent shell and filesystem tools remain outside this boundary. */
export class LocalResources {
  constructor({ directory }) {
    this.file = join(directory, 'local-resources.json')
    this.resources = new Map()
    this.loadError = null
    try {
      if (fs.existsSync(this.file)) {
        if (fs.statSync(this.file).size > 4 * 1024 * 1024) throw new Error('store too large')
        const data = JSON.parse(fs.readFileSync(this.file, 'utf8'))
        if (data.version !== 1 || !Array.isArray(data.resources)) throw new Error('invalid store')
        for (const item of data.resources) {
          if (!item.id || !item.ownerId || !isAbsolute(item.path || '') || !['file', 'directory'].includes(item.kind) || item.duration !== 'persistent' || !item.fingerprint) throw new Error('invalid grant')
          this.resources.set(item.id, item)
        }
      }
    } catch { this.resources.clear(); this.loadError = '本机资源授权记录无法读取，已停止授权访问' }
  }
  check() { if (this.loadError) fail(this.loadError, 503) }
  save(next) {
    const items = [...next.values()].filter(item => item.duration === 'persistent')
    fs.mkdirSync(dirname(this.file), { recursive: true, mode: 0o700 })
    const temporary = `${this.file}.${randomUUID()}.tmp`
    try {
      fs.writeFileSync(temporary, JSON.stringify({ version: 1, resources: items }), { flag: 'wx', mode: 0o600 })
      fs.renameSync(temporary, this.file)
    } catch { try { fs.unlinkSync(temporary) } catch { /* best effort temporary cleanup */ } fail('授权记录保存失败，变更未生效', 503) }
  }
  list(ownerId) {
    this.check(); owner(ownerId)
    return [...this.resources.values()].filter(item => item.ownerId === ownerId).map(publicResource)
  }
  grant(ownerId, { path, kind, duration } = {}) {
    this.check(); owner(ownerId)
    if (typeof path !== 'string' || path.includes('\0') || !isAbsolute(path) || !['file', 'directory'].includes(kind) || !['runtime', 'persistent'].includes(duration)) fail('需要绝对路径、file/directory 类型及 runtime/persistent 有效期')
    let canonical, stat
    try { canonical = fs.realpathSync(path); stat = fs.lstatSync(canonical) } catch { fail('路径不存在或无法访问') }
    if (!(kind === 'file' ? stat.isFile() : stat.isDirectory())) fail('资源类型与实际路径不符')
    if (dirname(canonical) === canonical) fail('请授权具体文件或目录，不支持整个文件系统根目录')
    const existing = [...this.resources.values()].find(item => item.ownerId === ownerId && item.path === canonical)
    if (!existing && this.list(ownerId).length >= 100) fail('最多保留 100 项授权，请先撤销不再需要的资源')
    const item = { id: existing?.id || randomUUID(), ownerId, path: canonical, kind, duration, fingerprint: fingerprint(stat) }
    const next = new Map(this.resources).set(item.id, item)
    if (duration === 'persistent' || existing?.duration === 'persistent') this.save(next)
    this.resources = next
    return publicResource(item)
  }
  revoke(ownerId, id) {
    this.check(); owner(ownerId)
    const item = this.resources.get(id)
    if (!item || item.ownerId !== ownerId) fail('资源不存在或授权已撤销', 404)
    const next = new Map(this.resources); next.delete(id)
    if (item.duration === 'persistent') this.save(next)
    this.resources = next
    return { deleted: true, id }
  }
  target(ownerId, id, child = '') {
    this.check(); owner(ownerId)
    const item = this.resources.get(id)
    if (!item || item.ownerId !== ownerId) fail('资源不存在或授权已撤销', 404)
    if (typeof child !== 'string' || child.includes('\0') || isAbsolute(child) || child.split(/[\\/]/).includes('..')) fail('只允许资源内相对路径')
    if (item.kind === 'file' && child) fail('文件授权不允许子路径')
    const target = resolve(item.path, child)
    if (target !== item.path && !target.startsWith(`${item.path}${sep}`)) fail('路径越过授权范围')
    try {
      const root = fs.lstatSync(item.path)
      if (root.isSymbolicLink() || fingerprint(root) !== item.fingerprint || fs.realpathSync(item.path) !== item.path) fail('授权根路径已改变，请重新授权', 403)
      let cursor = item.path
      for (const part of relative(item.path, target).split(sep).filter(Boolean)) {
        cursor = join(cursor, part)
        if (fs.lstatSync(cursor).isSymbolicLink()) fail('不允许通过符号链接访问', 403)
      }
      if (fs.realpathSync(target) !== target) fail('路径已改变', 403)
      return { item, target, stat: fs.lstatSync(target) }
    } catch (error) { if (error.status) throw error; fail('资源已移动或不可访问', 404) }
  }
  entries(ownerId, { resource_id, relative_path = '' } = {}) {
    const { target, stat } = this.target(ownerId, resource_id, relative_path)
    if (!stat.isDirectory()) fail('此资源不是目录')
    const directory = fs.opendirSync(target)
    const entries = []
    let truncated = false
    let scanned = 0
    try {
      for (let entry; (entry = directory.readSync());) {
        if (++scanned > 1000 || entries.length >= 200) { truncated = true; break }
        if (entry.isSymbolicLink() || (!entry.isFile() && !entry.isDirectory())) continue
        entries.push({ name: entry.name, relative_path: join(relative_path, entry.name), kind: entry.isDirectory() ? 'directory' : 'file' })
      }
      const current = this.target(ownerId, resource_id, relative_path)
      if (fingerprint(current.stat) !== fingerprint(stat)) fail('列举期间目录已改变', 403)
    } finally { directory.closeSync() }
    return { resource_id, entries, truncated }
  }
  read(ownerId, { resource_id, relative_path = '' } = {}) {
    const { target, stat } = this.target(ownerId, resource_id, relative_path)
    if (!stat.isFile()) fail('只支持读取普通文本文件')
    if (['.pdf', '.xlsx', '.xls', '.doc', '.docx', '.zip', '.png', '.jpg', '.mp3', '.wav', '.mp4'].includes(extname(target).toLowerCase())) fail('当前仅支持 UTF-8 文本；请使用对应文档或媒体导入功能', 415)
    const fd = fs.openSync(target, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
    try {
      if (fingerprint(fs.fstatSync(fd)) !== fingerprint(stat)) fail('读取期间文件已改变', 403)
      const bytes = Buffer.alloc(MAX_BYTES + 4)
      const count = fs.readSync(fd, bytes, 0, bytes.length, 0)
      const current = this.target(ownerId, resource_id, relative_path)
      if (fingerprint(current.stat) !== fingerprint(stat)) fail('读取期间文件已改变', 403)
      const sample = bytes.subarray(0, Math.min(count, MAX_BYTES))
      if (sample.includes(0)) fail('当前仅支持 UTF-8 文本；PDF、表格、音视频请使用对应导入功能', 415)
      let text
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(sample, { stream: count > MAX_BYTES }) } catch { fail('当前仅支持 UTF-8 文本文件', 415) }
      if (/[\x01-\x08\x0b\x0c\x0e-\x1f]/.test(text)) fail('当前不支持二进制文件', 415)
      return { resource_id, relative_path, text: text.slice(0, MAX_BYTES), truncated: stat.size > MAX_BYTES, max_bytes: MAX_BYTES }
    } finally { fs.closeSync(fd) }
  }
}
