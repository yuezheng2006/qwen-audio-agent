import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

function srgb(channel) {
  const value = channel / 255
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

function luminance(hex) {
  const value = hex.replace('#', '')
  const n = Number.parseInt(value, 16)
  const r = srgb((n >> 16) & 255)
  const g = srgb((n >> 8) & 255)
  const b = srgb(n & 255)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a, b) {
  const left = luminance(a)
  const right = luminance(b)
  const lighter = Math.max(left, right)
  const darker = Math.min(left, right)
  return (lighter + 0.05) / (darker + 0.05)
}

function tokenHex(source, name) {
  const match = source.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`))
  assert(match, `${name} must be a hex token`)
  return match[1]
}

test('dark theme text, accent and danger pairs meet WCAG 2.2 AA', () => {
  const source = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../tokens.css'), 'utf8')
  const canvas = tokenHex(source, '--color-bg-canvas')
  const primary = tokenHex(source, '--color-text-primary')
  const secondary = tokenHex(source, '--color-text-secondary')
  const tertiary = tokenHex(source, '--color-text-tertiary')
  const accent = tokenHex(source, '--color-accent')
  const accentInk = tokenHex(source, '--color-accent-ink')
  const danger = tokenHex(source, '--color-ref-zhuhong')
  assert(contrast(primary, canvas) >= 7, 'primary text should be AAA on canvas')
  assert(contrast(secondary, canvas) >= 4.5, 'secondary text should be AA on canvas')
  assert(contrast(tertiary, canvas) >= 4.5, 'tertiary text should be AA on canvas')
  assert(contrast(accent, canvas) >= 4.5, 'accent as text should be AA on canvas')
  assert(contrast(accent, accentInk) >= 4.5, 'accent fill should be AA against ink')
  assert(contrast(tokenHex(source, '--color-primary'), tokenHex(source, '--color-primary-ink')) >= 7, 'primary action has clear foreground contrast')
  assert(contrast(danger, canvas) >= 4.5, 'danger should be AA on canvas')
})
