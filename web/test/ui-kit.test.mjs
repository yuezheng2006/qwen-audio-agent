import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cx } from '../src/ui/cx.js'

test('ui kit joins class names and vendors React Bits as tokenized copies', () => {
  assert.equal(cx('a', false, 'b', '', null, ['c']), 'a b c')
  const workbench = readFileSync(new URL('../src/studio/StudioWorkbench.jsx', import.meta.url), 'utf8')
  assert.match(workbench, /from '\.\.\/ui\/index\.js'/)
  assert.match(workbench, /SpotlightCard/)
  assert.match(workbench, /ShinyText/)
  assert.match(workbench, /HistoryList/)
  assert.match(workbench, /DialogRoot/)
  assert.match(workbench, /DropdownMenuRoot/)
  assert.match(workbench, /PopoverRoot/)
  assert.match(workbench, /<Button/)
  assert.match(workbench, /variant="primary"/)
  assert.match(readFileSync(new URL('../src/ui/button.jsx', import.meta.url), 'utf8'), /ui-button--primary/)
  assert.match(readFileSync(new URL('../src/main.jsx', import.meta.url), 'utf8'), /ui\/layout\.css/)
  const spotlight = readFileSync(new URL('../src/ui/bits/SpotlightCard.jsx', import.meta.url), 'utf8')
  assert.match(spotlight, /React Bits SpotlightCard/)
  const shiny = readFileSync(new URL('../src/ui/bits/ShinyText.css', import.meta.url), 'utf8')
  assert.match(shiny, /var\(--color-text-secondary\)/)
  assert.match(shiny, /prefers-reduced-motion/)
})
