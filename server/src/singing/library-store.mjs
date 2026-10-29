import { mkdirSync, readdirSync, readFileSync, openSync, writeFileSync, fsyncSync, closeSync, renameSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
const ID = /^[a-f0-9-]{36}$/

// Atomic per-record storage. Never persist API credentials or executable retry input.
export function createMusicLibraryStore(directory) {
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const records = new Map()
  const key = (kind, id) => `${kind}-${id}`
  function put(kind, record) {
    if (!['project', 'job'].includes(kind) || !ID.test(record.id) || typeof record.owner !== 'string') throw new Error('无效音乐记录')
    const value = structuredClone(record)
    const path = join(directory, `${key(kind, record.id)}.json`)
    const temp = `${path}.${randomUUID()}.tmp`
    try {
      const fd = openSync(temp, 'wx', 0o600)
      try { writeFileSync(fd, JSON.stringify({ version: 1, kind, value })); fsyncSync(fd) } finally { closeSync(fd) }
      renameSync(temp, path)
      if (process.platform !== 'win32') {
        const parent = openSync(directory, 'r')
        try { fsyncSync(parent) } finally { closeSync(parent) }
      }
    } finally { try { unlinkSync(temp) } catch (error) { if (error.code !== 'ENOENT') throw error } }
    records.set(key(kind, record.id), value)
    return structuredClone(value)
  }
  for (const file of readdirSync(directory)) {
    if (!/^(project|job)-[a-f0-9-]{36}\.json$/.test(file)) continue
    const record = JSON.parse(readFileSync(join(directory, file), 'utf8'))
    if (record.version !== 1 || !['job', 'project'].includes(record.kind) || !ID.test(record.value?.id) || typeof record.value.owner !== 'string' || `${key(record.kind, record.value.id)}.json` !== file) throw new Error(`音乐记录损坏，原件已保留：${file}`)
    if (record.kind === 'job' && (!['queued', 'running', 'completed', 'failed', 'cancelled'].includes(record.value.status) || !Array.isArray(record.value.outputs) || record.value.outputs.some(output => !['wav', 'mp3'].includes(output.ext)))) throw new Error(`音乐结果记录无效，原件已保留：${file}`)
    if (record.kind === 'job' && ['queued', 'running'].includes(record.value.status)) {
      record.value.status = 'failed'
      record.value.error = '服务已重启，任务已中断；云端可能仍在处理，请核对后再提交。不会自动重复生成。'
      put('job', record.value)
    } else records.set(key(record.kind, record.value.id), record.value)
  }
  return {
    put,
    get(kind, id, owner) { const value = records.get(key(kind, id)); return value?.owner === owner ? structuredClone(value) : null },
    list(kind, owner) { return [...records.entries()].filter(([k, v]) => k.startsWith(`${kind}-`) && (owner === undefined || v.owner === owner)).map(([, v]) => structuredClone(v)).sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0)) },
  }
}

export function musicDraft(input = {}) {
  const result = {}
  for (const [key, max] of [['title', 80], ['brief', 2000], ['prompt', 2000], ['lyrics', 10000], ['provider', 80], ['model', 160]]) {
    if (input[key] !== undefined && (typeof input[key] !== 'string' || input[key].length > max)) throw new Error(`作品字段长度无效：${key}`)
    result[key] = input[key] || ''
  }
  result.instrumental = input.instrumental === true
  result.duration = Number(input.duration ?? 30)
  if (!Number.isFinite(result.duration) || result.duration < 5 || result.duration > 180) throw new Error('歌曲时长需为 5–180 秒')
  return result
}
