import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { validateCatalog } from './schema.mjs'

const catalogPath = fileURLToPath(new URL('../../config/local-models/catalog.json', import.meta.url))

export async function loadLocalModelCatalog({ path = catalogPath } = {}) {
  const catalog = JSON.parse(await readFile(path, 'utf8'))
  return validateCatalog(catalog)
}
