import { mkdir, writeFile, stat } from 'node:fs/promises'
import { extname, join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { inspectTranscriptionReadiness } from '../media/transcription-readiness.mjs'
import { createMediaJobStore } from '../media/media-job-store.mjs'
import { inspectAutoSubs } from '../media/autosubs-transcription.mjs'
import { createSeedAudioProvider } from '../media/seed-audio-provider.mjs'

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
  cascadeConfig = {},
  inspectReadiness = inspectTranscriptionReadiness,
  mediaDirectory,
  outputDirectory,
  jobDirectory,
  inspectTranscriptionProvider = inspectAutoSubs,
  seedAudioProvider = createSeedAudioProvider(),
  maxUploadBytes = 256 * 1024 * 1024,
  ytDlpPath = process.env.YTDLP_BIN || 'yt-dlp',
  ytDlpBrowser = process.env.YTDLP_COOKIES_BROWSER || 'chrome',
  ytDlpProxy = process.env.YTDLP_PROXY || process.env.HTTPS_PROXY || process.env.https_proxy || '',
  runYtDlp = runCommand,
} = {}) {
  const root = resolve(mediaDirectory || resolve(process.cwd(), 'media-assets'))
  const outputRoot = resolve(outputDirectory || resolve(process.cwd(), 'media-output'))
  const store = createMediaJobStore({ directory: resolve(jobDirectory || join(root, '.jobs')) })
  const { jobs, outputs, owners } = store
  const controllers = new Map()
  const seedAudioOutputs = new Map()
  const seedAudioOwners = new Map()
  let closing = false
  const storageAvailable = async res => {
    try { await store.flush(); return true }
    catch { res.status(503).json({ error: '任务记录暂时无法保存或读取，请检查磁盘空间与权限后重启服务。', error_code: 'media_job_storage_unavailable' }); return false }
  }
  const saveSnapshot = (id, job, outputRef) => store.save({ ...jobs.get(id), ...job, id, updatedAt: Date.now() }, owners.get(id), outputRef || outputs.get(id))
  const owner = req => req.identity?.ownerId || 'local'
  const accessible = (req, id) => jobs.has(id) && owners.get(id) === owner(req)

  app.get('/api/media/transcription/providers', async (_req, res) => {
    try { return res.json({ providers: [{ id: 'autosubs', ...await inspectTranscriptionProvider() }] }) }
    catch { return res.status(503).json({ error: '无法检测本地转录服务，请重试。' }) }
  })

  app.post('/api/media/transcription/readiness', async (req, res) => {
    try {
      const result = await inspectReadiness(req.body || {}, { cascade: cascadeConfig, orchestratorAvailable: Boolean(mediaOrchestrator), inspectAutoSubsImpl: inspectTranscriptionProvider })
      return res.json(result)
    } catch (error) {
      return res.status(error instanceof TypeError ? 400 : 503).json({ error: error instanceof TypeError ? error.message : '环境检查失败，请重试。' })
    }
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

  app.post('/api/media/seed-audio', async (req, res) => {
    if (closing) return res.status(503).json({ error: '媒体服务正在停止，请稍后重试。', error_code: 'media_service_closing' })
    const prompt = clean(req.body?.prompt)
    if (!prompt || prompt.length > 20_000) return res.status(400).json({ error: '请填写不超过 20000 字的 Seed Audio 提示词。', error_code: 'seed_audio_prompt_invalid' })
    const outputFormat = clean(req.body?.output_format) || 'wav'
    if (!['wav', 'mp3', 'pcm', 'ogg_opus'].includes(outputFormat)) return res.status(400).json({ error: '不支持的音频格式。', error_code: 'seed_audio_format_invalid' })
    const startedAt = Date.now()
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(new Error('Seed Audio 请求超时')), 10 * 60 * 1000)
    try {
      const result = await seedAudioProvider.generate({
        prompt,
        outputFormat,
        audioConfig: req.body?.audio_config && typeof req.body.audio_config === 'object' ? req.body.audio_config : { sample_rate: 44100 },
        include: Array.isArray(req.body?.include) ? req.body.include.filter(item => ['subtitles.srt', 'subtitles.jsonl'].includes(item)) : [],
        watermark: req.body?.watermark !== false,
        signal: controller.signal,
      })
      if (!result.outputs?.length) throw Object.assign(new Error('Seed Audio 没有返回音频文件'), { code: 'seed_audio_output_missing' })
      const id = `seed_${randomUUID().replaceAll('-', '')}`
      const targetDir = join(outputRoot, 'seed-audio', id)
      await mkdir(targetDir, { recursive: true })
      const files = []
      for (const [index, output] of result.outputs.entries()) {
        const extension = outputFormat === 'ogg_opus' ? 'ogg' : outputFormat
        const filePath = join(targetDir, `track-${index + 1}.${extension}`)
        await writeFile(filePath, output.bytes)
        files.push({ type: output.type, description: output.description, name: `track-${index + 1}.${extension}`, bytes: output.bytes.length, url: `/api/media/seed-audio/${id}/output/${index}` })
        seedAudioOutputs.set(`${id}:${index}`, filePath)
      }
      seedAudioOwners.set(id, owner(req))
      return res.status(201).json({
        status: 'completed', id, model: result.model, provider: 'seed-audio', request_id: result.id,
        output_format: result.outputFormat, audio_config: result.audioConfig, usage: result.usage,
        elapsed_ms: Date.now() - startedAt, files, subtitles: result.subtitles,
      })
    } catch (error) {
      const status = error instanceof TypeError ? 400 : (error.status === 401 || error.status === 403 ? 502 : error.status || (error.code === 'ark_api_key_missing' ? 503 : 502))
      return res.status(status).json({ error: error.message || 'Seed Audio 生成失败，请检查配置后重试。', error_code: error.code || 'seed_audio_generation_failed' })
    } finally {
      clearTimeout(timeout)
    }
  })

  app.get('/api/media/seed-audio/:id/output/:index', async (req, res) => {
    const id = clean(req.params.id)
    const index = Number(req.params.index)
    const outputRef = Number.isInteger(index) && index >= 0 ? seedAudioOutputs.get(`${id}:${index}`) : null
    if (!outputRef || seedAudioOwners.get(id) !== owner(req)) return res.status(404).json({ error: 'Seed Audio 输出不存在。', error_code: 'seed_audio_output_not_found' })
    try {
      const details = await stat(outputRef)
      if (!details.isFile()) throw new Error('not a file')
      return res.sendFile(outputRef)
    } catch { return res.status(404).json({ error: 'Seed Audio 文件不可用。', error_code: 'seed_audio_output_unavailable' }) }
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

  const submitJob = async (req, res, retry = null) => {
    if (!mediaOrchestrator || closing) return unavailable(res)
    if (!await storageAvailable(res)) return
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
      filename: clean(req.body?.filename).slice(0, 240),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    jobs.set(jobId, initial)
    owners.set(jobId, owner(req))
    try { await store.save(initial, owner(req)) } catch { await storageAvailable(res); return }
    if (closing) {
      await saveSnapshot(jobId, { status: 'failed', errorCode: 'media_job_interrupted', error: '服务正在停止，请稍后重新提交。' })
      return unavailable(res)
    }
    const controller = new AbortController()
    controllers.set(jobId, controller)
    void Promise.resolve().then(() => mediaOrchestrator.execute({
      ...req.body,
      resumeArtifacts: retry?.artifacts,
      retrySegmentId: retry?.segmentId,
      retryText: retry?.text,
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
        const finalOutput = event.type === 'media.phase.completed' && event.phase === 'remux' ? outputRef : ''
        void saveSnapshot(jobId, event.type === 'media.segment.quality' ? { ...event.job, quality: event.quality } : event.phase === 'transcribe_aligned' && event.type === 'media.phase.completed' ? { ...event.job, transcript: event.artifact } : event.job, finalOutput).catch(() => controller.abort())
      },
    })).then(async result => {
      if (controller.signal.aborted) return
      const outputRef = clean(result.artifacts?.output?.outputRef)
      await saveSnapshot(jobId, outputRef ? { ...result.job, outputRef } : result.job, outputRef)
    }).catch(async error => {
      if (controller.signal.aborted) return
      await saveSnapshot(jobId, error.job || { status: 'failed', error: error.message }).catch(() => controller.abort())
    }).finally(() => controllers.delete(jobId))
    return res.status(202).json({ status: 'queued', job: initial })
  }
  app.post('/api/media/jobs', (req, res) => submitJob(req, res))

  app.post('/api/media/jobs/:id/segments/:segmentId/regenerate', async (req, res) => {
    if (!await storageAvailable(res)) return
    const id = clean(req.params.id)
    if (!accessible(req, id)) return res.status(404).json({ error: '媒体任务不存在。' })
    const job = jobs.get(id)
    if (!['completed', 'failed'].includes(job.status) || !job.review?.artifacts?.synthesis) {
      return res.status(409).json({ error: '当前任务没有可重新生成的片段。' })
    }
    const segmentId = clean(req.params.segmentId)
    const text = clean(req.body?.text)
    if (!text || text.length > 5000 || !job.review.artifacts.translation?.segments?.some(segment => segment.id === segmentId)) {
      return res.status(400).json({ error: '请选择有效片段并填写不超过 5000 字的译文。' })
    }
    // Resume only from the authenticated owner's stored artifacts. Request
    // bodies cannot supply paths, cached artifacts, or executable retry options.
    return submitJob({ identity: req.identity, body: {
      source_ref: job.sourceRef, source_language: job.sourceLanguage,
      target_language: job.targetLanguage, filename: job.filename,
      voice_profile_id: job.review.voiceProfileId,
      synthesis_options: job.review.synthesisOptions,
    } }, res, { artifacts: job.review.artifacts, segmentId, text })
  })

  app.get('/api/media/jobs', async (req, res) => {
    if (!await storageAvailable(res)) return
    const mode = clean(req.query?.mode)
    const limit = Math.min(100, Math.max(1, Number(req.query?.limit) || 20))
    const entries = [...jobs.values()].filter(job => accessible(req, job.id) && (!mode || job.mode === mode))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, limit)
      .map(({ id, status, mode, filename, createdAt, updatedAt, errorCode }) => ({ id, status, mode, filename, createdAt, updatedAt, errorCode }))
    return res.json({ status: 'ok', jobs: entries })
  })

  app.get('/api/media/jobs/:id', async (req, res) => {
    if (!await storageAvailable(res)) return
    const id = clean(req.params.id)
    const job = accessible(req, id) ? jobs.get(id) : null
    if (!job) return res.status(404).json({ error: '媒体任务不存在。', error_code: 'media_job_not_found' })
    return res.json({ status: 'ok', job })
  })

  app.get('/api/media/jobs/:id/output', async (req, res) => {
    if (!await storageAvailable(res)) return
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

  app.post('/api/media/jobs/:id/cancel', async (req, res) => {
    if (!await storageAvailable(res)) return
    const id = clean(req.params.id)
    if (!accessible(req, id)) return res.status(404).json({ error: '媒体任务不存在。' })
    const job = jobs.get(id)
    if (!['completed', 'failed', 'cancelled'].includes(job.status)) {
      controllers.get(id)?.abort()
      try { await saveSnapshot(id, { ...job, status: 'cancelled', error: null }) } catch { await storageAvailable(res); return }
    }
    return res.json({ status: 'ok', job: jobs.get(id) })
  })

  return { jobs, root, ready: store.ready, flush: store.flush, async close() {
    closing = true
    await store.ready
    for (const [id, controller] of controllers) {
      controller.abort()
      if (!['completed', 'failed', 'cancelled'].includes(jobs.get(id)?.status)) {
        await saveSnapshot(id, { status: 'failed', errorCode: 'media_job_interrupted', error: '服务已停止，任务已中断。请确认后重新提交，不会自动重试。' })
      }
    }
    await store.flush()
  } }
}
