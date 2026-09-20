import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const tokens = read('../../tokens.css')
const controls = read('../src/ui-controls.css')

test('locked UI control tokens keep one scale and consume only defined design tokens', () => {
  for (const [name, value] of Object.entries({
    '--control-height-sm': '32px',
    '--control-height-md': '36px',
    '--control-height-primary': '44px',
    '--control-min-width': '72px',
    '--control-max-width': '100%',
    '--radius-md': '8px',
    '--control-radius': 'var(--radius-md)',
    '--layout-page-padding-inline': 'var(--space-4)',
    '--layout-header-min-height': 'var(--control-height-lg)',
    '--layout-content-gap': 'var(--space-5)',
    '--layout-icon-gap': 'var(--space-3)',
    '--studio-rail-width': '64px',
    '--studio-voices-panel-width': '12rem',
    '--icon-size-xl': '24px',
  })) assert.ok(tokens.includes(`${name}: ${value};`), name)
  const declared = new Set([...tokens.matchAll(/(--[\w-]+)\s*:/g)].map(match => match[1]))
  for (const file of [controls, read('../src/ui/layout.css'), read('../src/ui/ui.css')]) {
    for (const [, name] of file.matchAll(/var\((--[\w-]+)/g)) assert.ok(declared.has(name), `Undefined control token ${name}`)
  }
  assert.doesNotMatch(controls, /!important/)
  const composerSelector = ':is(#root, [role="dialog"], [role="alertdialog"]) .composer-row textarea, :is(#root, [role="dialog"], [role="alertdialog"]) textarea.ui-control--composer'
  for (const [, selector, declarations] of controls.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const [declaration] of declarations.matchAll(/(?:height|border-radius|font-size)\s*:\s*\d[^;]*;/g)) {
      assert.equal(selector.trim().replace(/\s+/g, ' '), composerSelector, `Unexpected literal dimension in ${selector.trim()}`)
      assert.equal(declaration, 'border-radius: 0;', 'Only the composer inner surface may remove its own radius')
    }
  }
  assert.doesNotMatch(controls, /(?:color|background|font-family)\s*:\s*(?:#[\da-f]|rgba?\(|["'])/i)
})

test('control final layer includes portals all interaction states and explicit structural exclusions', () => {
  const main = read('../src/main.jsx')
  const stylesheets = [...main.matchAll(/import\s+['"]([^'"]+\.css)['"]/g)].map(match => match[1])
  assert.equal(stylesheets.at(-1), './ui-controls.css')
  assert.ok(stylesheets.includes('./ui/layout.css'))
  assert.match(read('../src/styles.css'), /@import ['"]\.\.\/\.\.\/tokens\.css['"]/)
  for (const selector of ['[role="dialog"]', '[data-radix-popper-content-wrapper]', '.ui-structural-button', '.header-mic', '.conversation-settings-trigger', ':hover', ':focus-visible', ':active', ':disabled', '[aria-busy="true"]', '[aria-invalid="true"]', '[data-state="success"]', '[data-state="on"]', '[type="checkbox"]', '[type="range"]', '[type="file"]', 'min-width', '--color-control-active', '--color-primary-active']) assert.ok(controls.includes(selector), selector)
  assert.match(controls, /prefers-reduced-motion/)
  assert.match(controls, /textarea:not\(\.ui-control--composer\)\s*\{\s*height:\s*auto/)
})

test('studio chrome spacing stays on the 4/8pt scale', () => {
  const allowed = new Set([0, 4, 8, 12, 16, 24, 32, 48, 64])
  const property = /(?:padding(?:-block|-inline|-top|-right|-bottom|-left)?|margin(?:-block|-inline|-top|-right|-bottom|-left)?|gap|row-gap|column-gap)\s*:\s*([^;}{]+)/g
  const off = []
  for (const file of ['../src/studio-overview.css', '../src/studio-workbench.css', '../src/studio/podcast-panel.css', '../src/conversation-header.css', '../src/ui/layout.css', '../src/voice-design.css', '../src/clone-story.css']) {
    const css = read(file)
    for (const match of css.matchAll(property)) {
      for (const [, value] of match[1].matchAll(/(\d+(?:\.\d+)?)px/g)) {
        if (!allowed.has(Number(value))) off.push(`${file}: ${match[0].trim()}`)
      }
    }
  }
  assert.deepEqual(off, [])
})
