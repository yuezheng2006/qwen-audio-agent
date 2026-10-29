import assert from 'node:assert/strict'
import test from 'node:test'
import { runModelsCommand } from '../src/models-command.mjs'

function writer() {
  let value = ''
  return { write: chunk => { value += chunk }, value: () => value }
}

test('models install uses the Gateway manager API and separates progress', async () => {
  const stdout = writer()
  const stderr = writer()
  const calls = []
  const code = await runModelsCommand({
    url: 'http://127.0.0.1:3101',
    accessToken: '',
    modelAction: 'install',
    modelTarget: 'qwen/3',
    yes: true,
    json: true,
  }, {
    stdout,
    stderr,
    fetchImpl: async (url, options) => {
      calls.push([url, options])
      return {
        ok: true,
        status: 202,
        json: async () => ({ operationId: 'op-1' }),
      }
    },
  })
  assert.equal(code, 0)
  assert.match(calls[0][0], /\/api\/models\/qwen%2F3\/install$/)
  assert.deepEqual(JSON.parse(calls[0][1].body), { acceptedLicense: true })
  assert.match(stdout.value(), /"operationId": "op-1"/)
  assert.match(stderr.value(), /开始安装/)
})

