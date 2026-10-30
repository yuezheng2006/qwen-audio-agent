/** Generate platform icons from the same approved artwork before every desktop build. */
import { copyFileSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const icons = join(root, 'clients/lingora-desktop/src-tauri/icons')
const output = mkdtempSync(join(tmpdir(), 'lingora-icons-'))
try {
  const result = spawnSync('cargo', ['tauri', 'icon', join(icons, 'icon.png'), '--output', output], { cwd: root, encoding: 'utf8' })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || 'Icon generation failed')
  for (const entry of readdirSync(output, { withFileTypes: true })) {
    // Keep icon.png as the source artwork; only publish desktop derivatives.
    if (entry.isFile() && entry.name !== 'icon.png' && /\.(png|ico|icns)$/.test(entry.name)) {
      copyFileSync(join(output, entry.name), join(icons, entry.name))
    }
  }
  copyFileSync(join(icons, 'icon.png'), join(root, 'desktop/build/icon.png'))
  copyFileSync(join(icons, 'icon.icns'), join(root, 'desktop/build/icon.icns'))
  console.log('Lingora desktop icons generated from icons/icon.png (macOS, Windows and PNG).')
} finally {
  rmSync(output, { recursive: true, force: true })
}
