function headers(options, body = false) {
  return {
    ...(body ? { 'content-type': 'application/json' } : {}),
    ...(options.accessToken ? { authorization: `Bearer ${options.accessToken}` } : {}),
  }
}

async function request(options, path, init = {}, fetchImpl = fetch) {
  const response = await fetchImpl(`${options.url}/api/${path}`, {
    ...init,
    headers: { ...headers(options, Boolean(init.body)), ...init.headers },
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(payload.error || `Gateway 请求失败（${response.status}）`)
    error.code = payload.error_code
    throw error
  }
  return payload
}

export async function runModelsCommand(options, {
  stdout = process.stdout,
  stderr = process.stderr,
  fetchImpl = fetch,
} = {}) {
  const id = encodeURIComponent(options.modelTarget || '')
  let result
  switch (options.modelAction) {
    case 'list':
      result = await request(options, 'models', {}, fetchImpl)
      break
    case 'info':
      result = await request(options, `models/${id}`, {}, fetchImpl)
      break
    case 'install':
      stderr.write(`开始安装 ${options.modelTarget}…\n`)
      result = await request(options, `models/${id}/install`, {
        method: 'POST',
        body: JSON.stringify({ acceptedLicense: Boolean(options.yes) }),
      }, fetchImpl)
      break
    case 'pause':
      result = await request(options, `model-operations/${id}/cancel`, {
        method: 'POST',
      }, fetchImpl)
      break
    case 'verify':
      stderr.write(`正在校验 ${options.modelTarget}…\n`)
      result = await request(options, `models/${id}/verify`, { method: 'POST' }, fetchImpl)
      break
    case 'import':
      stderr.write(`正在导入 ${options.modelTarget}…\n`)
      result = await request(options, 'models/import', {
        method: 'POST',
        body: JSON.stringify({ path: options.modelTarget, acceptedLicense: Boolean(options.yes) }),
      }, fetchImpl)
      break
    case 'remove':
      result = await request(options, `models/${id}`, { method: 'DELETE' }, fetchImpl)
      break
    case 'prune':
      result = await request(options, 'models/prune', { method: 'POST' }, fetchImpl)
      break
    case 'doctor': {
      const catalog = await request(options, 'models', {}, fetchImpl)
      const models = Array.isArray(catalog.models) ? catalog.models : []
      result = {
        ok: !models.some(model => ['corrupt', 'missing'].includes(model.state || model.status)),
        count: models.length,
        installed: models.filter(model => ['installed', 'ready', 'running'].includes(model.state || model.status)).length,
        problems: models.filter(model => ['corrupt', 'missing'].includes(model.state || model.status)),
      }
      break
    }
  }
    stdout.write(`${JSON.stringify(result, null, options.json ? 2 : 0)}\n`)
    return result?.ok === false ? 1 : 0
}

