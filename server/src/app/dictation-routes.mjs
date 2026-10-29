import express from 'express'
import { createLocalDictation } from '../media/local-dictation.mjs'

export function registerDictationRoutes(app, { runtime = createLocalDictation() } = {}) {
  app.get('/api/dictation/status', async (_req, res) => {
    try { res.json(await runtime.status()) } catch { res.status(503).json({ error: '本地环境检查失败，请重试' }) }
  })
  app.post('/api/dictation/transcribe', express.raw({ type: 'multipart/form-data', limit: '17mb' }), async (req, res) => {
    const controller = new AbortController()
    const close = () => { if (!res.writableEnded) controller.abort() }
    res.on('close', close)
    try {
      if (!Buffer.isBuffer(req.body)) throw new TypeError('请上传录音')
      const form = await new Response(req.body, { headers: { 'content-type': req.headers['content-type'] } }).formData()
      const audio = form.get('audio')
      if (!audio || typeof audio.arrayBuffer !== 'function') throw new TypeError('请上传录音')
      const result = await runtime.transcribe({ bytes: Buffer.from(await audio.arrayBuffer()), filename: audio.name, mode: form.get('mode') || 'terms', glossary: form.get('glossary') || '', instruction: form.get('instruction') || '', signal: controller.signal })
      if (!controller.signal.aborted) res.json(result)
    } catch (error) {
      if (!controller.signal.aborted) res.status(error instanceof TypeError ? 400 : error.status || 503).json({ error: error.code === 'ENOENT' ? '本地识别程序不可用，请检查识别运行时和 FFmpeg' : error.message.slice(0, 300) })
    } finally { res.off('close', close) }
  })
  return runtime
}
