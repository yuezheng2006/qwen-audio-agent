import fs from 'node:fs'
import { dirname } from 'node:path'
import { replaceFileSync, withFileTransaction } from '../../../shared/file-transaction-lock.mjs'
import { STATE_SCHEMA, validateState } from '../../../shared/local-models/schema.mjs'

const emptyState = () => ({ schema: STATE_SCHEMA, version: 1, assets: {} })

export class LocalModelStore {
  constructor({ statePath }) { this.statePath = statePath }

  async load() {
    if (!this.statePath) return emptyState()
    try {
      const state = JSON.parse(fs.readFileSync(this.statePath, 'utf8'))
      return validateState(state)
    } catch (error) {
      if (error.code === 'ENOENT') return emptyState()
      const quarantine = `${this.statePath}.corrupt-${Date.now()}`
      try { fs.renameSync(this.statePath, quarantine) } catch {}
      return emptyState()
    }
  }

  async save(update) {
    return withFileTransaction(this.statePath, () => {
      return this.#write(update)
    })
  }

  async update(mutator) {
    return withFileTransaction(this.statePath, () => {
      let state
      try { state = validateState(JSON.parse(fs.readFileSync(this.statePath, 'utf8'))) } catch { state = emptyState() }
      const next = mutator(structuredClone(state)) || state
      return this.#write(next)
    })
  }

  #write(update) {
    const state = { ...emptyState(), ...update, schema: STATE_SCHEMA, version: 1 }
    validateState(state)
    fs.mkdirSync(dirname(this.statePath), { recursive: true, mode: 0o700 })
    const temporary = `${this.statePath}.${process.pid}.tmp`
    fs.writeFileSync(temporary, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 })
    replaceFileSync(temporary, this.statePath)
    fs.chmodSync(this.statePath, 0o600)
    return state
  }
}
