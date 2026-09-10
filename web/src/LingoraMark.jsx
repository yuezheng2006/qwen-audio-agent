export const LINGORA_NAME = '聆界'
export const LINGORA_LATIN_NAME = 'Lingora'
export const LINGORA_SLOGAN = '听见你，也替你行动'
export const LINGORA_IP_NAME = '聆芽'

/**
 * A small listening-seed mark: the inner stem is the agent listening,
 * the open ring is a voice wave becoming an action. Keeping it inline SVG
 * makes the identity identical in the web and native shells.
 */
export default function LingoraMark({ compact = false, showWordmark = false }) {
  return <span
    className={`lingora-mark${compact ? ' lingora-mark-compact' : ''}`}
    aria-label={`${LINGORA_NAME} ${LINGORA_LATIN_NAME}`}
    title={LINGORA_SLOGAN}
  >
    <svg viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="lingora-mark-gradient" x1="7" y1="4" x2="33" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#c8b5ff" />
          <stop offset=".52" stopColor="#8767f4" />
          <stop offset="1" stopColor="#5b39c9" />
        </linearGradient>
        <linearGradient id="lingora-mark-glow" x1="11" y1="7" x2="30" y2="31" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fff7ff" />
          <stop offset="1" stopColor="#d9c9ff" stopOpacity=".12" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="36" height="36" rx="12" fill="url(#lingora-mark-gradient)" />
      <path d="M20 11.5c-4.15 0-7.5 3.35-7.5 7.5v3.1c0 3.55 2.75 6.4 6.25 6.4h2.5c3.5 0 6.25-2.85 6.25-6.4V19c0-4.15-3.35-7.5-7.5-7.5Z" fill="url(#lingora-mark-glow)" opacity=".94" />
      <path d="M20 15.2v9.6M16.3 29.2c1.05.65 2.32 1 3.7 1s2.65-.35 3.7-1" stroke="#fff" strokeOpacity=".78" strokeWidth="1.35" strokeLinecap="round" />
      <path d="M8.8 19.4v2.3M31.2 19.4v2.3" stroke="#e9ddff" strokeOpacity=".7" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
    {showWordmark && <span className="lingora-wordmark">
      <b>{LINGORA_NAME}</b><em>{LINGORA_LATIN_NAME}</em>
    </span>}
  </span>
}
