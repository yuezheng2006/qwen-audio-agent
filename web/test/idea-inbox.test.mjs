import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { CURATED_MODELS } from '../src/model-selection-guide.js'
import { listSurfacePlugins } from '../src/surface-plugins.js'
import { APP_RAIL_VERTICALS } from '../src/app-rail.js'
import { resolveVoiceStudioView } from '../src/voice-studio-launchpad.js'

test('Ming audio is listed as an integrated hosted provider, not a local model', () => {
  const ming = CURATED_MODELS.find(model => model.id === 'audio:ming-3')
  assert.equal(ming.integrated, true)
  assert.equal(ming.local, false)
  assert.equal(ming.serviceKey, 'LING_STUDIO_API_KEY')
})

test('idea inbox is enabled in the GUI and discloses hosted audio processing', async () => {
  assert.equal(listSurfacePlugins().find(plugin => plugin.id === 'idea-inbox')?.defaultEnabled, true)
  assert.ok(APP_RAIL_VERTICALS.some(item => item.id === 'idea-inbox' && item.view === 'idea-inbox'))
  assert.equal(resolveVoiceStudioView('idea-inbox'), 'idea-inbox')
  const component = await readFile(new URL('../src/IdeaInboxPanel.jsx', import.meta.url), 'utf8')
  assert.match(component, /音频会发送至 Ling Studio/)
  assert.match(component, /复制需求卡/)
})
