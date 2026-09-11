import { mkdir, writeFile, stat } from 'node:fs/promises'
import { extname, join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { inspectAutoSubs } from '../media/autosubs-transcription.mjs'

const ALLOWED_EXTENSIONS = new Set([
  '.mp4', '.mov', '.mkv', '.webm', '.avi', '.mp3', '.wav', '.m4a', '.ogg',
])
const runCommand = promisify(execFile)

function clean(value) {
  return String(value || '').trim()
}

function unavailable(res) {
  return res.status(503).json({
    error: '媒体工作区尚未装配可用的本地媒体编排器。',
    error_code: 'media_orchestrator_unavailable',
  })
}

export function registerMediaRoutes(app, {
  mediaOrchestrator = null,
  mediaDirectory,
  outputDirectory,
  inspectTranscriptionProvider = inspectAutoSubs,
  maxUploadBytes = 256 * 1024 * 1024,
  ytDlpPath = process.env.YTDLP_BIN || 'yt-dlp',
  ytDlpBrowser = process.env.YTDLP_COOKIES_BROWSER || 'chrome',
  ytDlpProxy = process.env.YTDLP_PROXY || process.env.HTTPS_PROXY || process.env.https_proxy || '',
  runYtDlp = runCommand,
} = {}) {
  const root = resolve(mediaDirectory || resolve(process.cwd(), 'media-assets'))
  const outputRoot = resolve(outputDirectory || resolve(process.cwd(), 'media-output'))
  const jobs = new Map()
  const outputs = new Map()
  const controllers = new Map()
  const owners = new Map()
  const owner = req => req.identity?.ownerId || 'local'
  const accessible = (req, id) => jobs.has(id) && owners.get(id) === owner(req)

  app.get('/api/media/transcription/providers', async (_req, res) => {
    try { return res.json({ providers: [{ id: 'autosubs', ...await inspectTranscriptionProvider() }] }) }
    catch { return res.status(503).json({ error: '无法检测本地转录服务，请重试。' }) }
  })

  app.post('/api/media/assets', async (req, res) => {
    const filename = clean(req.headers['x-media-filename']) || 'media.bin'
    const extension = extname(filename).toLowerCase()
    if (!ALLOWED_EXTENSIONS.has(extension)) {
      return res.status(415).json({ error: '不支持的媒体格式。', error_code: 'media_type_unsupported' })
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ error: '媒体内容为空。', error_code: 'media_empty' })
    }
    if (req.body.length > maxUploadBytes) {
      return res.status(413).json({ error: '媒体文件过大。', error_code: 'media_too_large' })
    }
    const assetId = `asset_${randomUUID().replaceAll('-', '')}`
    const filePath = join(root, `${assetId}${extension}`)
    await mkdir(root, { recursive: true })
    await writeFile(filePath, req.body)
    return res.status(201).json({
      status: 'ok',
      asset_id: assetId,
      filename,
      bytes: req.body.length,
      source_ref: filePath,
    })
  })

  app.post('/api/media/assets/from-url', async (req, res) => {
    const raw = clean(req.body?.url)
    const startSeconds = Number.isFinite(Number(req.body?.start_seconds)) ? Math.max(0, Number(req.body.start_seconds)) : null
    const endSeconds = Number.isFinite(Number(req.body?.end_seconds)) ? Math.max(0, Number(req.body.end_seconds)) : null
    let parsed
    try { parsed = new URL(raw) } catch { return res.status(400).json({ error: '请输入有效的视频链接。', error_code: 'media_url_invalid' }) }
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '')
    if (!['youtube.com', 'm.youtube.com', 'youtu.be'].includes(host)) {
      return res.status(400).json({ error: '当前仅支持 YouTube 视频链接。', error_code: 'media_url_host_unsupported' })
    }
    const assetId = `asset_${randomUUID().replaceAll('-', '')}`
    const targetDir = join(root, assetId)
    const template = join(targetDir, 'source.%(ext)s')
    try {
      await mkdir(targetDir, { recursive: true })
      const downloadArgs = ['--no-playlist', '--no-part', '--max-filesize', `${maxUploadBytes}`, '-f', 'bestaudio[ext=m4a]/best[ext=mp4]/best', '-o', template]
      if (ytDlpProxy) downloadArgs.push('--proxy', ytDlpProxy)
      if (startSeconds !== null && endSeconds !== null && endSeconds > startSeconds) downloadArgs.push('--download-sections', `*${startSeconds}-${endSeconds}`)
      // YouTube may return 403 for anonymous DASH URLs while the desktop browser
      // can access the same video. Reuse the local browser session when enabled.
      if (ytDlpBrowser && ytDlpBrowser !== 'none') downloadArgs.push('--cookies-from-browser', ytDlpBrowser)
      downloadArgs.push(raw)
      await runYtDlp(ytDlpPath, downloadArgs, { timeout: 120_000, maxBuffer: 2 * 1024 * 1024 })
      const files = (await import('node:fs/promises')).readdir(targetDir)
      const entries = await files
      const filename = entries.find(name => ALLOWED_EXTENSIONS.has(extname(name).toLowerCase()))
      if (!filename) throw new Error('下载结果不是支持的音视频格式')
      const sourceRef = join(targetDir, filename)
      const details = await stat(sourceRef)
      if (!details.isFile() || details.size === 0 || details.size > maxUploadBytes) throw new Error('下载的媒体文件大小不符合限制')
      return res.status(201).json({ status: 'ok', asset_id: assetId, filename, bytes: details.size, source_ref: sourceRef, source_url: raw })
    } catch (error) {
      await (await import('node:fs/promises')).rm(targetDir, { recursive: true, force: true }).catch(() => {})
      const detail = String(error?.stderr || error?.message || '').slice(0, 240)
      return res.status(error?.code === 'ENOENT' ? 503 : 502).json({ error: error?.code === 'ENOENT' ? '未找到 yt-dlp，请在设置中检查本机环境。' : `视频下载失败：${detail}`, error_code: error?.code === 'ENOENT' ? 'yt_dlp_missing' : 'media_url_download_failed' })
    }
  })

  app.post('/api/media/jobs', async (req, res) => {
    if (!mediaOrchestrator) return unavailable(res)
    const sourceRef = clean(req.body?.source_ref)
    const mode = clean(req.body?.mode) || 'dub'
    if (!['dub', 'transcribe'].includes(mode)) return res.status(400).json({ error: '不支持的媒体任务类型。' })
    const targetLanguage = clean(req.body?.target_language)
    const voiceProfileId = clean(req.body?.voice_profile_id)
    if (!sourceRef || (mode === 'dub' && (!targetLanguage || !voiceProfileId))) {
      return res.status(400).json({
        error: mode === 'transcribe' ? '请先选择需要转录的媒体。' : '请先选择媒体、目标语言和声音。',
        error_code: 'media_job_input_missing',
      })
    }
    const jobId = `media_${randomUUID().replaceAll('-', '')}`
    const initial = {
      id: jobId,
      status: 'queued',
      mode,
      currentPhase: null,
      sourceRef,
      targetLanguage,
    }
    jobs.set(jobId, initial)
    owners.set(jobId, owner(req))
    const controller = new AbortController()
    controllers.set(jobId, controller)
    void mediaOrchestrator.execute({
      ...req.body,
      jobId,
      mode,
      ownerId: req.identity?.ownerId || 'local',
      sourceRef,
      sourceLanguage: clean(req.body?.source_language || req.body?.sourceLanguage, 'auto'),
      targetLanguage,
      voiceProfileId,
      outputDir: join(outputRoot, jobId),
      signal: controller.signal,
      transcriptionOptions: { ...req.body?.transcription_options, signal: controller.signal },
      ...(req.body?.translation_options ? { translationOptions: req.body.translation_options } : {}),
      ...(req.body?.synthesis_options ? { synthesisOptions: req.body.synthesis_options } : {}),
      onEvent: event => {
        if (controller.signal.aborted) return
        const outputRef = clean(event.artifact?.outputRef)
        jobs.set(jobId, outputRef ? { ...event.job, outputRef } : event.job)
        if (event.type === 'media.phase.completed' && event.phase === 'remux' && outputRef) {
          outputs.set(jobId, outputRef)
        }
      },
    }).then(result => {
      if (controller.signal.aborted) return
      const outputRef = clean(result.artifacts?.output?.outputRef)
      jobs.set(jobId, outputRef ? { ...result.job, outputRef } : result.job)
      if (outputRef) outputs.set(jobId, outputRef)
    }).catch(error => {
      if (controller.signal.aborted) return
      if (error.job) jobs.set(jobId, error.job)
      else jobs.set(jobId, { ...initial, status: 'failed', error: error.message })
    }).finally(() => controllers.delete(jobId))
    return res.status(202).json({ status: 'queued', job: initial })
  })

  app.get('/api/media/jobs/:id', (req, res) => {
    const id = clean(req.params.id)
    const job = accessible(req, id) ? jobs.get(id) : null
    if (!job) return res.status(404).json({ error: '媒体任务不存在。', error_code: 'media_job_not_found' })
    return res.json({ status: 'ok', job })
  })

  app.get('/api/media/jobs/:id/output', async (req, res) => {
    const id = clean(req.params.id)
    if (!accessible(req, id)) return res.status(404).json({ error: '媒体任务不存在。' })
    const outputRef = outputs.get(id) || clean(jobs.get(id)?.outputRef)
    if (!outputRef) return res.status(404).json({ error: '媒体输出尚未生成。', error_code: 'media_output_not_found' })
    try {
      const details = await stat(outputRef)
      if (!details.isFile()) throw new Error('output is not a file')
      return res.sendFile(outputRef)
    } catch {
      return res.status(404).json({ error: '媒体输出文件不可用。', error_code: 'media_output_unavailable' })
    }
  })

  app.post('/api/media/jobs/:id/cancel', (req, res) => {
    const id = clean(req.params.id)
    if (!accessible(req, id)) return res.status(404).json({ error: '媒体任务不存在。' })
    const job = jobs.get(id)
    if (!['completed', 'failed', 'cancelled'].includes(job.status)) {
      controllers.get(id)?.abort()
      jobs.set(id, { ...job, status: 'cancelled', error: null })
    }
    return res.json({ status: 'ok', job: jobs.get(id) })
  })

  return { jobs, root }
}
