import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  writeFileSync,
} from 'node:fs'
import { resolve } from 'node:path'

const SHARED_ASSET_FILES = [
  'config.env',
  'state.env',
  'ASSISTANT.md',
  'USER.md',
  'MEMORY.md',
  'frontend-memory.json',
  'frontend-notes.json',
]
const BACKFILL_MARKER = 'shared-assets-backfill.json'

export function resolveDesktopConfigDirectory({ env, userDataDirectory }) {
  if (env.QWAUDIO_CONFIG_DIR) return resolve(env.QWAUDIO_CONFIG_DIR)
  return resolve(userDataDirectory)
}

export function backfillSharedAssets({ desktopDir, dataDir }) {
  if (!desktopDir || !dataDir) return { backfilled: false, reason: 'missing-directories' }
  const source = resolve(desktopDir)
  const target = resolve(dataDir)
  if (source === target) return { backfilled: false, reason: 'same-directory' }
  const markerPath = resolve(source, BACKFILL_MARKER)
  if (existsSync(markerPath)) return { backfilled: false, reason: 'already-backfilled' }

  mkdirSync(target, { recursive: true, mode: 0o700 })
  const copied = []
  const skipped = []
  for (const name of SHARED_ASSET_FILES) {
    const from = resolve(source, name)
    if (!existsSync(from)) continue
    const to = resolve(target, name)
    if (existsSync(to)) {
      skipped.push(name)
      continue
    }
    copyFileSync(from, to)
    chmodSync(to, 0o600)
    copied.push(name)
  }

  const workspaceFrom = resolve(source, 'workspace')
  const workspaceTo = resolve(target, 'workspace')
  if (existsSync(workspaceFrom)) {
    if (existsSync(workspaceTo)) skipped.push('workspace')
    else {
      cpSync(workspaceFrom, workspaceTo, { recursive: true, preserveTimestamps: true })
      copied.push('workspace')
    }
  }
  mkdirSync(source, { recursive: true, mode: 0o700 })
  writeFileSync(markerPath, `${JSON.stringify({
    dataDir: target,
    backfilledAt: new Date().toISOString(),
    copied,
    skipped,
  }, null, 2)}\n`, 'utf8')
  return { backfilled: copied.length > 0, copied, skipped }
}

// Legacy profile storage was removed from the current desktop layout. Keep the
// startup hook idempotent so older installations can launch while profiles are
// managed by the shared voice-profile store.
export function seedVoiceProfilesFromLegacy() {
  return { seeded: false, reason: 'legacy-profile-store-unavailable' }
}
