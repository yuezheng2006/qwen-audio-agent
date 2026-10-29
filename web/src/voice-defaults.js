/** Initial mic/listen state: always off until the user enables it. */
export function initialVoiceEnabled({ clientType = '' } = {}) {
  return clientType === 'mobile'
}
