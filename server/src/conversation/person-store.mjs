import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import {
  createPersonBundle,
  parsePersonBundle,
  voiceMarkdownFromTraits,
} from '../../../shared/person-bundle.mjs'
import { loadPersonaBody, personaDisplayName } from './persona.mjs'

export function savePersonBundle(personsDir, bundle) {
  if (!personsDir) throw new Error('personsDir is required')
  const parsed = parsePersonBundle(bundle)
  const dir = join(personsDir, parsed.person.id)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  writeFileSync(join(dir, 'PERSON.json'), `${JSON.stringify(parsed, null, 2)}\n`, 'utf8')
  writeFileSync(join(dir, 'VOICE.md'), voiceMarkdownFromTraits(parsed), 'utf8')
  return parsed
}

export function loadStoredPerson(personsDir, id) {
  const path = join(String(personsDir || ''), String(id || ''), 'PERSON.json')
  if (!existsSync(path)) return null
  return parsePersonBundle(readFileSync(path, 'utf8'))
}

export function loadPersonBundle(id, {
  personsDir,
  bundledDir,
} = {}) {
  const stored = loadStoredPerson(personsDir, id)
  if (stored) return stored
  const markdown = loadPersonaBody(id, {
    dir: bundledDir,
    extraDirs: personsDir ? [personsDir] : [],
  })
  return createPersonBundle({
    person: { id, displayName: personaDisplayName(id) },
    markdown,
    voice: { personaId: id, label: personaDisplayName(id) },
  })
}

export function listImportedPersons(personsDir) {
  if (!personsDir || !existsSync(personsDir)) return []
  return readdirSync(personsDir, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && /^[a-z0-9_-]+$/.test(entry.name))
    .map(entry => loadStoredPerson(personsDir, entry.name))
    .filter(Boolean)
}
