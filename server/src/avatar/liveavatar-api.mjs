// LITE uses our existing voice stack. Only the room's subscriber credentials
// cross the Gateway; the API key, session JWT and media socket stay here.
export class LiveAvatarApi {
  constructor(config, { fetchImpl = fetch, baseUrl = 'https://api.liveavatar.com' } = {}) {
    this.config = config
    this.fetch = fetchImpl
    this.baseUrl = baseUrl
  }

  async post(path, body, headers) {
    const response = await this.fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
      redirect: 'error',
    })
    if (!response.ok) {
      // Upstream bodies can contain account details or credentials.
      throw new Error(`LiveAvatar request failed (${response.status})`)
    }
    return response.status === 204 ? {} : (await response.json()).data || {}
  }

  createToken() {
    return this.post('/v1/sessions/token', {
      mode: 'LITE',
      avatar_id: this.config.avatarId,
      is_sandbox: this.config.sandbox,
      max_session_duration: this.config.maxSessionSeconds,
    }, { 'X-API-KEY': this.config.apiKey })
  }

  start(token) {
    return this.post('/v1/sessions/start', {}, { Authorization: `Bearer ${token}` })
  }

  stop(sessionId) {
    return this.post('/v1/sessions/stop', { session_id: sessionId }, {
      'X-API-KEY': this.config.apiKey,
    })
  }
}
