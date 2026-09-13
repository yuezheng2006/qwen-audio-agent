import assert from 'node:assert/strict'
import test from 'node:test'
import { createVisualObservationGate } from '../src/composer/visual-observation-policy.js'

test('visual observation gate requires explicit enable and suppresses duplicate frames', () => {
  const gate = createVisualObservationGate({ minIntervalMs: 1000 })
  assert.equal(gate.accept('frame-a', 0), false)
  gate.enable()
  assert.equal(gate.accept('frame-a', 0), true)
  assert.equal(gate.accept('frame-a', 1000), false)
  assert.equal(gate.accept('frame-b', 1000), true)
  gate.disable()
  assert.equal(gate.accept('frame-c', 3000), false)
})

test('visual observation gate enforces interval before accepting changed frames', () => {
  const gate = createVisualObservationGate({ minIntervalMs: 500 })
  gate.enable()
  assert.equal(gate.accept('a', 10), true)
  assert.equal(gate.accept('b', 400), false)
  assert.equal(gate.accept('b', 510), true)
})
