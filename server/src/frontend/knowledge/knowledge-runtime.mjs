// Compatibility entrypoint for the pre-domain-layout knowledge runtime. The
// implementation is optional in pruned Gateway builds, but the capability
// name remains stable so the frontend tool registry can still load.
export const FRONTEND_KNOWLEDGE_CAPABILITY = 'knowledge'
const runtime = await import('../../knowledge/runtime.mjs').catch(() => null)
export const FrontendKnowledgeRuntime = runtime?.FrontendKnowledgeRuntime
