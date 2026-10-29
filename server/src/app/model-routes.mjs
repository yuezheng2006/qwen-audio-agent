function localOnly(req, res, next) {
  if (req.identity?.access !== 'local') {
    return res.status(403).json({
      error: '本地模型管理只能从本机执行。',
      error_code: 'local_access_required',
    })
  }
  return next()
}

function sendError(res, error) {
  const status = Number(error?.status) || (
    error?.code === 'model_not_found' ? 404
      : error?.code === 'model_in_use' || error?.code === 'operation_busy' ? 409
        : 400
  )
  return res.status(status).json({
    error: error?.message || '本地模型操作失败。',
    error_code: error?.code || 'local_model_error',
    retryable: Boolean(error?.retryable),
  })
}

function route(handler) {
  return async (req, res) => {
    try {
      await handler(req, res)
    } catch (error) {
      sendError(res, error)
    }
  }
}

export function registerModelRoutes(app, { manager } = {}) {
  if (!manager) return

  app.get('/api/models', route(async (_req, res) => {
    res.json({ status: 'ok', models: await manager.list() })
  }))

  app.get('/api/models/:id', route(async (req, res) => {
    const model = await manager.get(String(req.params.id || ''))
    if (!model) return res.status(404).json({ error: '未找到模型。', error_code: 'model_not_found' })
    return res.json({ status: 'ok', model })
  }))

  app.get('/api/model-operations/:id', route(async (req, res) => {
    const operation = await manager.operation(String(req.params.id || ''))
    if (!operation) {
      return res.status(404).json({
        error: '未找到模型操作。',
        error_code: 'model_operation_not_found',
      })
    }
    return res.json(operation)
  }))

  app.post('/api/models/:id/install', localOnly, route(async (req, res) => {
    const result = await manager.install(String(req.params.id || ''), {
      source: req.body?.source,
      acceptedLicense: req.body?.acceptedLicense === true,
      ...(req.body?.backend ? { backend: req.body.backend } : {}),
    })
    return res.status(202).json(result)
  }))

  app.post('/api/model-operations/:id/cancel', localOnly, route(async (req, res) => {
    res.json(await manager.cancel(String(req.params.id || '')))
  }))

  app.post('/api/models/:id/verify', localOnly, route(async (req, res) => {
    res.json(await manager.verify(String(req.params.id || '')))
  }))

  app.post('/api/models/:id/repair', localOnly, route(async (req, res) => {
    res.status(202).json(await manager.repair(String(req.params.id || '')))
  }))

  app.post('/api/models/import', localOnly, route(async (req, res) => {
    const path = String(req.body?.path || '').trim()
    if (!path) {
      return res.status(400).json({
        error: '导入模型需要本机绝对路径。',
        error_code: 'model_import_path_required',
      })
    }
    return res.status(202).json(await manager.importModel({
      path,
      acceptedLicense: req.body?.acceptedLicense === true,
    }))
  }))

  app.post('/api/models/prune', localOnly, route(async (_req, res) => {
    if (typeof manager.prune !== 'function') {
      return res.status(501).json({
        error: '当前模型管理器不支持清理缓存。',
        error_code: 'model_prune_unsupported',
      })
    }
    return res.json(await manager.prune())
  }))

  app.delete('/api/models/:id', localOnly, route(async (req, res) => {
    res.json(await manager.remove(String(req.params.id || '')))
  }))

  app.get('/api/models/:id/runtime', route(async (req, res) => {
    res.json(await manager.runtimeStatus(String(req.params.id || '')))
  }))

  app.post('/api/models/:id/runtime/start', localOnly, route(async (req, res) => {
    res.json(await manager.startRuntime(String(req.params.id || ''), {
      backend: req.body?.backend,
    }))
  }))

  app.post('/api/models/:id/runtime/stop', localOnly, route(async (req, res) => {
    res.json(await manager.stopRuntime(String(req.params.id || '')))
  }))

  app.post('/api/models/reference-audio', localOnly, route(async (req, res) => {
    const match = String(req.body?.dataUrl || '').trim().match(
      /^data:(audio\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i,
    )
    if (!match) {
      return res.status(400).json({
        error: '参考音频必须是受支持的音频 data URL。',
        error_code: 'reference_audio_invalid',
      })
    }
    if (typeof manager.saveReference !== 'function') {
      return res.status(501).json({
        error: '当前模型管理器不支持保存参考音频。',
        error_code: 'reference_audio_unsupported',
      })
    }
    return res.json(await manager.saveReference({
      mime: match[1].toLowerCase(),
      bytes: Buffer.from(match[2], 'base64'),
    }))
  }))

  app.post('/api/models/:id/generate', localOnly, route(async (req, res) => {
    if (!manager.runtime?.synthesize) {
      return res.status(503).json({
        error: '本地语音运行时不可用。',
        error_code: 'local_runtime_unavailable',
      })
    }
    const result = await manager.runtime.synthesize({
      ...req.body,
      modelId: String(req.params.id || ''),
    })
    res.setHeader('Content-Type', 'audio/wav')
    res.setHeader('Cache-Control', 'no-store')
    return res.send(result.audio)
  }))
}

export { localOnly as requireLocalModelAccess }

