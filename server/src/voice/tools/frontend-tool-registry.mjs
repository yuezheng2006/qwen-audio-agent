// Compatibility entrypoint for the pre-domain-layout frontend tool registry.
export * from '../../frontend/tools/frontend-tool-registry.mjs'

export const FRONTEND_TOOL_MODES = Object.freeze([
  'inline',
  'background',
  'control',
])
