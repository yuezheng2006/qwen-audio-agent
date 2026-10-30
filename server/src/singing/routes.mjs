import { generateYue } from './yue.mjs'
import { createMusicLibraryStore, musicDraft } from './library-store.mjs'
import { writeSongDraft } from './songwriter.mjs'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { resolve, extname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { singingConfig, singingCapabilities, generateSong, convertSong, generateMinimaxSong, generateMurekaSong } from './providers.mjs'

export function registerSingingRoutes(app, { directory, config = null, generate = generateSong, convert = convertSong, minimax = generateMinimaxSong, mureka = generateMurekaSong, yue = generateYue, writer = writeSongDraft, readCapabilities = singingCapabilities } = {}) {
  if (!directory) throw new Error('Singing directory required')
  const currentConfig = () => config || singingConfig()
  const root = resolve(directory)
  const jobs = new Map()
  const assets = new Map()
  const library = createMusicLibraryStore(resolve(root, 'library'))
  for (const record of library.list('job')) jobs.set(record.id, { ...record, controller: new AbortController(), outputs: (record.outputs || []).map((output, index) => ({ ...output, path: resolve(root, 'jobs', record.id, `result-${index}.${output.ext}`) })) })
  const persistJob = job => library.put('job', { id: job.id, owner: job.owner, projectId: job.projectId, createdAt: job.createdAt, mode: job.mode, provider: job.provider, status: job.status, error: job.error || null, input: job.input, outputs: (job.outputs || []).map(({ ext, mime, title }) => ({ ext, mime, title })) })
  const publicProject = ({ owner, ...project }) => project
  const publicJob = job => ({ id: job.id, projectId: job.projectId, createdAt: job.createdAt, input: job.input, mode: job.mode, provider: job.provider, status: job.status, error: job.error || null, ...(job.status === 'completed' ? { output_url: `/api/singing/jobs/${job.id}/output`, outputs: (job.outputs || []).map((output, index) => ({ index, title: output.title || `歌曲 ${index + 1}`, ext: output.ext, mime: output.mime, output_url: `/api/singing/jobs/${job.id}/output?index=${index}` })) } : {}), ...(job.status === 'cancelled' && job.mode === 'generate' ? { notice: job.provider === 'yue-mlx' ? '已停止本地 YuE2 生成进程。' : job.provider === 'ace-step' ? '已停止等待；ACE-Step 本机引擎可能仍在生成。' : '已停止本地等待；在线服务可能继续生成并计费，请在服务控制台确认。' } : {}) })
  const owned = req => { const job = jobs.get(req.params.id); return job?.owner === req.identity.ownerId ? job : null }
  app.get('/api/singing/projects', (req, res) => res.json({ projects: library.list('project', req.identity.ownerId).map(publicProject) }))
  app.post('/api/singing/projects', (req, res) => {
    try {
      const draft = musicDraft(req.body)
      const existing = req.body?.id ? library.get('project', req.body.id, req.identity.ownerId) : null
      if (req.body?.id && !existing) return res.status(404).json({ error: '作品不存在。' })
      const project = library.put('project', { id: existing?.id || randomUUID(), owner: req.identity.ownerId, createdAt: existing?.createdAt || Date.now(), updatedAt: Date.now(), draft })
      return res.json({ project: publicProject(project) })
    } catch (error) { return res.status(400).json({ error: `作品保存失败：${error.message}` }) }
  })
  app.get('/api/singing/jobs', (req, res) => res.json({ jobs: [...jobs.values()].filter(job => job.owner === req.identity.ownerId && (!req.query.project_id || job.projectId === req.query.project_id)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).map(publicJob) }))
  app.get('/api/singing/capabilities', async (_req, res) => res.json(await readCapabilities(currentConfig())))
  app.post('/api/singing/draft', async (req, res) => {
    const activeConfig = currentConfig()
    if (!activeConfig.writerKey) return res.status(503).json({ error: '请先配置百炼 API Key。' })
    try { return res.json({ draft: await writer(activeConfig, req.body || {}) }) }
    catch (error) { return res.status(400).json({ error: error.message || '写歌失败。' }) }
  })
  app.post('/api/singing/assets', async (req, res) => {
    const extension = extname(String(req.headers['x-media-filename'] || '')).toLowerCase()
    if (!['.wav', '.mp3', '.flac', '.m4a', '.ogg'].includes(extension) || !Buffer.isBuffer(req.body) || !req.body.length || req.body.length > 64 * 1024 * 1024) return res.status(400).json({ error: '请选择不超过 64 MB 的非空音频文件。' })
    const id = randomUUID()
    const path = resolve(root, 'assets', id + extension)
    await mkdir(resolve(root, 'assets'), { recursive: true, mode: 0o700 })
    await writeFile(path, req.body, { mode: 0o600 })
    assets.set(id, { owner: req.identity.ownerId, path })
    res.status(201).json({ asset_id: id })
  })
  app.post('/api/singing/jobs', async (req, res) => {
    const input = req.body || {}
    if (!['generate', 'convert'].includes(input.mode)) return res.status(400).json({ error: '请选择歌曲生成或歌声转换。' })
    if (input.mode === 'convert' && input.provider && input.provider !== 'seed-vc') return res.status(400).json({ error: '歌声转换仅支持 Seed-VC。' })
    const provider = input.mode === 'convert' ? 'seed-vc' : input.provider
    if (input.mode === 'generate' && !['ace-step', 'yue-mlx', 'minimax-music', 'mureka'].includes(provider)) return res.status(400).json({ error: '请明确选择歌曲生成服务。' })
    const activeConfig = currentConfig()
    const capabilities = await readCapabilities(activeConfig)
    if (!capabilities.providers.find(item => item.id === provider)?.configured) return res.status(503).json({ error: ['minimax-music', 'mureka'].includes(provider) ? '在线歌曲服务未配置，请检查密钥与服务区域。' : '此歌曲引擎未配置，请先完成本机安装和设置。' })
    const readiness = capabilities.providers.find(item => item.id === provider)?.preflight
    if (readiness && !readiness.ready) return res.status(409).json({ error: '启动前检测未通过，请查看检测结果并重新检测。', preflight: readiness })
    let normalized
    if (input.mode === 'generate') {
      const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : ''
      const instrumental = input.instrumental === true
      if (instrumental && provider !== 'ace-step') return res.status(400).json({ error: '纯音乐模式当前仅接入 ACE-Step，请切换服务。' })
      const lyrics = instrumental ? '[Instrumental]' : typeof input.lyrics === 'string' ? input.lyrics.trim() : ''
      const models = capabilities.providers.find(item => item.id === provider)?.models || []
      if (input.model && !models.some(item => item.id === input.model)) return res.status(400).json({ error: '当前服务不支持所选音乐模型。' })
      const duration = Number(input.duration ?? 30)
      if (!prompt || prompt.length > (provider === 'mureka' ? 1024 : 2000) || !lyrics || lyrics.length > (provider === 'minimax-music' ? 3500 : provider === 'mureka' ? 5000 : 10000) || (provider === 'ace-step' && (!Number.isFinite(duration) || duration < 5 || duration > 180))) return res.status(400).json({ error: provider === 'ace-step' ? '请填写风格、歌词及 5–180 秒的时长。' : `请检查风格与歌词长度：${provider === 'mureka' ? '风格最多 1024、歌词最多 5000' : '风格最多 2000、歌词最多 3500'} 字符。` })
      const n = Number(input.n ?? 1)
      if (!Number.isInteger(n) || n < 1 || n > (provider === 'mureka' ? 3 : 1)) return res.status(400).json({ error: '生成首数无效；Mureka 可选 1–3 首并按首计费。' })
      normalized = { prompt, lyrics, duration, n, instrumental, model: input.model || models[0]?.id }
    } else {
      const source = assets.get(input.source_asset_id)
      const reference = assets.get(input.reference_asset_id)
      if (!source || !reference || source.owner !== req.identity.ownerId || reference.owner !== req.identity.ownerId) return res.status(404).json({ error: '未找到当前用户上传的音频。' })
      const semitone_shift = Number(input.semitone_shift ?? 0)
      if (!Number.isInteger(semitone_shift) || Math.abs(semitone_shift) > 12) return res.status(400).json({ error: '变调范围为 -12 到 12 个半音。' })
      normalized = { source: source.path, reference: reference.path, semitone_shift }
    }
    if ([...jobs.values()].some(job => job.owner === req.identity.ownerId && ['queued', 'running'].includes(job.status))) return res.status(409).json({ error: '请等待当前歌曲任务完成或取消后重试。' })
    const project = input.project_id ? library.get('project', input.project_id, req.identity.ownerId) : null
    if (input.project_id && !project) return res.status(404).json({ error: '作品不存在。' })
    const job = { id: randomUUID(), owner: req.identity.ownerId, projectId: project?.id || null, createdAt: Date.now(), input: input.mode === 'generate' ? { ...normalized, title: project?.draft.title || '' } : { source_asset_id: input.source_asset_id, reference_asset_id: input.reference_asset_id, semitone_shift: normalized.semitone_shift }, mode: input.mode, provider, status: 'queued', controller: new AbortController() }
    try { persistJob(job) } catch { return res.status(503).json({ error: '任务记录无法保存，尚未提交生成。请检查磁盘空间与权限。' }) }
    jobs.set(job.id, job)
    res.status(202).json({ job: publicJob(job) })
    const taskDirectory = resolve(root, 'jobs', job.id)
    job.work = (async () => {
      const timeout = setTimeout(() => job.controller.abort(new Error('歌曲任务超时')), 20 * 60 * 1000)
      timeout.unref?.()
      try {
        await mkdir(taskDirectory, { recursive: true, mode: 0o700 })
        job.controller.signal.throwIfAborted()
        job.status = 'running'
        persistJob(job)
        const result = await ({ 'ace-step': generate, 'yue-mlx': yue, 'seed-vc': convert, 'minimax-music': minimax, mureka }[provider])(activeConfig, normalized, { signal: job.controller.signal, directory: taskDirectory })
        job.controller.signal.throwIfAborted()
        const outputs = Buffer.isBuffer(result) ? [{ bytes: result, mime: 'audio/wav', ext: 'wav' }] : result
        if (!Array.isArray(outputs) || !outputs.length || outputs.length > 3) throw new Error('歌曲引擎未返回有效输出')
        job.outputs = []
        for (const [index, output] of outputs.entries()) {
          if (!['mp3', 'wav'].includes(output.ext)) throw new Error('无效歌曲输出格式')
          const path = resolve(taskDirectory, `result-${index}.${output.ext}`)
          await writeFile(path, output.bytes, { mode: 0o600 })
          job.outputs.push({ path, ext: output.ext, mime: output.mime, title: output.title })
        }
        job.controller.signal.throwIfAborted()
        job.status = 'completed'
      } catch (error) {
        if (job.status !== 'cancelled') { job.status = 'failed'; job.error = error.message || '歌曲任务失败' }
      } finally {
        clearTimeout(timeout)
        try { persistJob(job) } catch { job.error = '结果仍保留在本次运行中，但任务落盘失败，请立即下载并检查磁盘。' }
      }
    })()
  })
  app.get('/api/singing/jobs/:id', (req, res) => { const job = owned(req); return job ? res.json({ job: publicJob(job) }) : res.status(404).json({ error: '任务不存在。' }) })
  app.post('/api/singing/jobs/:id/cancel', (req, res) => {
    const job = owned(req)
    if (!job) return res.status(404).json({ error: '任务不存在。' })
    if (['queued', 'running'].includes(job.status)) { job.status = 'cancelled'; job.controller.abort(new Error('已取消')) }
    try { persistJob(job) } catch { return res.status(503).json({ error: '已停止等待，但取消状态保存失败，请检查磁盘。' }) }
    return res.json({ job: publicJob(job) })
  })
  app.get('/api/singing/jobs/:id/output', async (req, res) => {
    const job = owned(req)
    if (!job) return res.status(404).json({ error: '任务不存在。' })
    if (job.status !== 'completed') return res.status(409).json({ error: '歌曲结果尚未就绪。' })
    const index = Number(req.query.index ?? 0)
    if (!Number.isInteger(index) || index < 0 || !job.outputs[index]) return res.status(404).json({ error: '歌曲输出不存在。' })
    const output = job.outputs[index]
    res.setHeader('Content-Type', output.mime)
    if (req.query.download === '1') res.setHeader('Content-Disposition', `attachment; filename="song-${index + 1}.${output.ext}"`)
    res.send(await readFile(output.path))
  })
  return { close: async () => { for (const job of jobs.values()) if (['queued', 'running'].includes(job.status)) job.controller.abort(new Error('Gateway 已关闭')); await Promise.all([...jobs.values()].map(job => job.work)) } }
}
