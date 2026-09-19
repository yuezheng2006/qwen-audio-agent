import test from 'node:test'
import assert from 'node:assert/strict'
import { applyVoiceDesignPreset, VOICE_DESIGN_PRESETS } from '../src/voice-design-presets.js'

test('design presets fill description and only replace an empty name', () => {
  const warm = VOICE_DESIGN_PRESETS.find(item => item.id === 'warm-story')
  assert.ok(warm.description.includes('女声'))
  assert.deepEqual(applyVoiceDesignPreset(warm, { label: '', description: '' }), {
    label: '温暖故事旁白',
    description: warm.description,
  })
  assert.equal(applyVoiceDesignPreset(warm, { label: '已有名字', description: '旧描述' }).label, '已有名字')
  assert.equal(applyVoiceDesignPreset(null, { label: 'keep' }).label, 'keep')
})
