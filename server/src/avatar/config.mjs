const SANDBOX_AVATAR_ID = 'dd73ea75-1218-4ef3-92ce-606d5f7fbc0a'

function boundedSeconds(value, fallback, min, max) {
  const parsed = Math.floor(Number(value))
  const seconds = Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
  return Math.max(min, Math.min(max, seconds))
}

export function resolveLiveAvatarConfig(env = process.env) {
  const sandbox = String(env.LIVEAVATAR_SANDBOX || 'true').trim().toLowerCase() !== 'false'
  const maxSessionSeconds = sandbox ? 60 : boundedSeconds(
    env.LIVEAVATAR_MAX_SESSION_SECONDS, 300, 60, 3600,
  )
  return {
    apiKey: String(env.LIVEAVATAR_API_KEY || '').trim(),
    avatarId: sandbox ? SANDBOX_AVATAR_ID : String(env.LIVEAVATAR_AVATAR_ID || '').trim(),
    sandbox,
    maxSessionSeconds,
    // Silence stop is independent of the hard cap. Sandbox defaults shorter so
    // walk-away ends the demo before the one-minute ceiling.
    idleSeconds: boundedSeconds(
      env.LIVEAVATAR_IDLE_SECONDS, sandbox ? 20 : 60, 5, maxSessionSeconds,
    ),
  }
}
