// Shared memory document scopes retained for legacy server imports.
export const MEMORY_SCOPES = {
  user: { kind: 'directive', label: '用户偏好', maxEntries: 32, maxChars: 500 },
  memory: { kind: 'data', label: '长期记忆', maxEntries: 32, maxChars: 500 },
}
const SCOPE_ALIASES = { profile: 'user', rules: 'user', facts: 'memory', long_term: 'memory' }
export function canonicalScope(value) { const scope = String(value || '').trim().toLowerCase(); return SCOPE_ALIASES[scope] || scope }
export const ALL_SCOPE = 'all'
export const MEMORY_DOCUMENTS = Object.keys(MEMORY_SCOPES)
export const TOOL_SCOPES = Object.freeze([...MEMORY_DOCUMENTS, ...Object.keys(SCOPE_ALIASES), ALL_SCOPE])
export function isToolScope(scope) { return TOOL_SCOPES.includes(String(scope || '').trim().toLowerCase()) }
export function isMemoryDocument(scope) { return MEMORY_DOCUMENTS.includes(canonicalScope(scope)) }
export function isDirectiveScope(scope) { return MEMORY_SCOPES[canonicalScope(scope)]?.kind === 'directive' }
