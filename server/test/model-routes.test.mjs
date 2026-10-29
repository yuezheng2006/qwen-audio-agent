import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { registerModelRoutes } from '../src/app/model-routes.mjs'

function listen(app) {
  return new Promise(resolve => {
    const server = app.listen(0, '127.0.0.1', () => {
      resolve({
        url: `http://127.0.0.1:${server.address().port}`,
        close: () => new Promise(done => server.close(done)),
      })
    })
  })
}

function managerFixture() {
  const calls = []
  return {
    calls,
    list: async () => [{ id: 'omnivoice-q8', status: 'available' }],
    get: async id => ({ id, status: 'available' }),
    install: async (id, options) => {
      calls.push(['install', id, options])
      return { operationId: 'op-install' }
    },
    operation: async id => ({ id, status: 'downloading', received: 10, total: 100 }),
    cancel: async id => {
      calls.push(['cancel', id])
      return { id, status: 'paused' }
    },
    verify: async id => ({ id, status: 'ready' }),
    repair: async id => ({ operationId: `repair-${id}` }),
    remove: async id => {
      calls.push(['remove', id])
      return { id, status: 'available' }
    },
    importModel: async input => {
      calls.push(['import', input])
      return { operationId: 'op-import' }
    },
    saveReference: async input => {
      calls.push(['reference', input.mime, input.bytes.toString()])
      return { path: '/models/references/ref.wav', mime: input.mime }
    },
    runtimeStatus: async id => ({ id, status: 'stopped' }),
    startRuntime: async id => ({ id, status: 'ready' }),
    stopRuntime: async id => ({ id, status: 'stopped' }),
  }
}

async function appFixture(access = 'local') {
  const manager = managerFixture()
  const app = express()
  app.use(express.json())
  app.use((req, _res, next) => {
    req.identity = { access, ownerId: 'user' }
    next()
  })
  registerModelRoutes(app, { manager })
  return { manager, http: await listen(app) }
}

test('model routes expose dynamic catalog and operation progress', async () => {
  const { http } = await appFixture()
  try {
    const models = await fetch(`${http.url}/api/models`).then(response => response.json())
    assert.deepEqual(models.models, [{ id: 'omnivoice-q8', status: 'available' }])
    const operation = await fetch(`${http.url}/api/model-operations/op-install`).then(response => response.json())
    assert.equal(operation.status, 'downloading')
  } finally {
    await http.close()
  }
})

test('model mutation routes require local identity', async () => {
  const { manager, http } = await appFixture('remote')
  try {
    const response = await fetch(`${http.url}/api/models/omnivoice-q8/install`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ source: 'modelscope' }),
    })
    assert.equal(response.status, 403)
    assert.equal(manager.calls.length, 0)
  } finally {
    await http.close()
  }
})

test('model routes start installs and remove installed models locally', async () => {
  const { manager, http } = await appFixture()
  try {
    const install = await fetch(`${http.url}/api/models/omnivoice-q8/install`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ source: 'modelscope', acceptedLicense: true }),
    }).then(async response => ({ status: response.status, body: await response.json() }))
    assert.equal(install.status, 202)
    assert.equal(install.body.operationId, 'op-install')
    assert.deepEqual(manager.calls[0], ['install', 'omnivoice-q8', {
      source: 'modelscope',
      acceptedLicense: true,
    }])

    const removed = await fetch(`${http.url}/api/models/omnivoice-q8`, {
      method: 'DELETE',
    })
    assert.equal(removed.status, 200)
    assert.deepEqual(manager.calls.at(-1), ['remove', 'omnivoice-q8'])

    const reference = await fetch(`${http.url}/api/models/reference-audio`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ dataUrl: 'data:audio/wav;base64,UklGRg==' }),
    }).then(async response => ({ status: response.status, body: await response.json() }))
    assert.equal(reference.status, 200)
    assert.equal(reference.body.path, '/models/references/ref.wav')
    assert.deepEqual(manager.calls.at(-1), ['reference', 'audio/wav', Buffer.from('UklGRg==', 'base64').toString()])
  } finally {
    await http.close()
  }
})
