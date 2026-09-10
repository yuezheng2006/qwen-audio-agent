// Desktop clients expose the domain library as a first-class tab. Other hosts
// retain the existing opt-in default. Any explicit non-empty value wins.
export function resolveDomainLibraryEnabled(env = process.env) {
  const explicit = String(env.QWEN_AUDIO_DOMAIN_LIBRARY ?? '').trim().toLowerCase()
  if (explicit) return explicit === 'on'
  return String(env.QWEN_AUDIO_AGENT_DESKTOP ?? '').trim() === '1'
}
