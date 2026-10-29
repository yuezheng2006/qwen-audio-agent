/** Opt-in switch for the local spectrum avatar. Off leaves the conversation unchanged. */
export function digitalHumanMockEnabled({ search = '', stored = '', env = '' } = {}) {
  if (env === '1' || env === 'mock') return true
  const query = search.startsWith('?') ? search.slice(1) : search
  if (new URLSearchParams(query).get('digitalHuman') === 'mock') return true
  return stored === 'mock'
}
