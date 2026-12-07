import { mkdir, readdir, readFile, open, rename, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

const TERMINAL = new Set(['completed', 'failed', 'cancelled'])
const STATUSES = new Set([...TERMINAL, 'queued', 'running', 'paused'])
const ID = /^media_[a-zA-Z0-9_-]+$/
const FIELDS = ['id', 'status', 'mode', 'currentPhase', 'sourceRef', 'sourceLanguage', 'targetLanguage', 'phases', 'artifacts', 'error', 'errorCode', 'createdAt', 'updatedAt', 'transcript', 'outputRef', 'filename', 'quality', 'review']

// Persist results and ownership, never credentials or arbitrary request options.
function snapshot(job) {
  return JSON.parse(JSON.stringify(Object.fromEntries(FIELDS.filter(key => job[key] !== undefined).map(key => [key, job[key]]))))
}

export function createMediaJobStore({ directory, now = Date.now, warn = message => console.warn(message) }) {
  const jobs = new Map(), owners = new Map(), outputs = new Map()
  let failure = null
  let tail = Promise.resolve()
  const warnings = []

  async function write(record) {
    const target = join(directory, `${record.job.id}.json`)
    const temporary = `${target}.${randomUUID()}.tmp`
    try {
      const handle = await open(temporary, 'wx', 0o600)
      try { await handle.writeFile(JSON.stringify(record)); await handle.sync() }
      finally { await handle.close() }
      await rename(temporary, target)
      if (process.platform !== 'win32') {
        const parent = await open(directory, 'r')
        try { await parent.sync() } finally { await parent.close() }
      }
    } finally { await unlink(temporary).catch(() => {}) }
  }

  function remember(record) {
    jobs.set(record.job.id, record.job)
    owners.set(record.job.id, record.ownerId)
    if (record.outputRef) outputs.set(record.job.id, record.outputRef)
  }

  const ready = (async () => {
    await mkdir(directory, { recursive: true, mode: 0o700 })
    for (const file of await readdir(directory)) {
      if (!file.endsWith('.json')) continue // Interrupted atomic writes are never replayed.
      let record
      try {
        record = JSON.parse(await readFile(join(directory, file), 'utf8'))
        if (record.version !== 1 || !ID.test(record.job?.id) || file !== `${record.job.id}.json`
          || typeof record.ownerId !== 'string' || !record.ownerId.trim() || !STATUSES.has(record.job.status)
          || (record.outputRef !== undefined && typeof record.outputRef !== 'string')) throw new Error('Invalid record')
        record.job = snapshot(record.job)
      } catch (error) {
        if (error.code && error.code !== 'ENOENT') throw error // I/O failure is not treated as corruption.
        warnings.push(file)
        warn(`Media task record unavailable: ${file}; original file retained`)
        continue
      }
      if (!TERMINAL.has(record.job.status)) {
        const message = '服务已重启，任务已中断。已保存现有结果；请确认后重新提交，不会自动重试。'
        record.job = { ...record.job, status: 'failed', errorCode: 'media_job_interrupted', error: message, updatedAt: now() }
        if (Array.isArray(record.job.phases)) record.job.phases = record.job.phases.map(phase => phase.status === 'running' ? { ...phase, status: 'failed', error: message } : phase)
        await write(record)
      }
      remember(record)
    }
  })()
  ready.catch(error => { failure = error })

  function save(job, ownerId, outputRef) {
    if (!ID.test(job?.id) || !STATUSES.has(job.status) || typeof ownerId !== 'string' || !ownerId.trim()) throw new TypeError('Invalid media task record')
    const record = { version: 1, ownerId, job: snapshot(job), ...(outputRef ? { outputRef } : {}) }
    remember(record)
    const pending = tail.then(async () => {
      await ready
      if (failure) throw failure
      await write(record)
    })
    tail = pending.catch(error => { failure = error })
    return pending
  }

  async function flush() {
    await ready
    let pending
    do { pending = tail; await pending } while (pending !== tail)
    if (failure) throw failure
  }
  return { jobs, owners, outputs, ready, save, flush, warnings }
}
