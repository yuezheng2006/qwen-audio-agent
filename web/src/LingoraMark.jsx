export const LINGORA_NAME = '聆界'
export const LINGORA_LATIN_NAME = 'Lingora'
export const LINGORA_SLOGAN = '听见你，也替你行动'
export const LINGORA_IP_NAME = '聆芽'

/**
 * A compact listening-brain mark: paired ear arcs frame a two-lobed brain,
 * while the center wave turns incoming sound into an agent response. Keeping
 * it inline SVG makes the identity identical in the web and native shells.
 */
export default function LingoraMark({ compact = false, showWordmark = false }) {
  return <span
    className={`lingora-mark${compact ? ' lingora-mark-compact' : ''}`}
    aria-label={`${LINGORA_NAME} ${LINGORA_LATIN_NAME}`}
    title={LINGORA_SLOGAN}
  >
    <svg viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <rect x="2" y="2" width="36" height="36" rx="12" fill="var(--color-bg-raised)" stroke="var(--color-border-strong)" />
      <path d="M10 17.4c-2.15-1.75-4.8-.35-4.8 2.45s2.35 4.15 4.8 3.15M30 17.4c2.15-1.75 4.8-.35 4.8 2.45s-2.35 4.15-4.8 3.15" fill="none" stroke="var(--color-accent)" strokeWidth="1.65" strokeLinecap="round" />
      <path d="M20 11.2c-2.35-2.3-7.15-.8-7.15 3.25 0 .65.1 1.25.32 1.82-1.05.58-1.77 1.7-1.77 3 0 1.42.87 2.62 2.1 3.12-.05.3-.08.6-.08.9 0 2.65 2.2 4.5 4.63 4.08.62 1.02 1.72 1.7 2.95 1.7s2.33-.68 2.95-1.7c2.43.42 4.63-1.43 4.63-4.08 0-.3-.03-.6-.08-.9 1.23-.5 2.1-1.7 2.1-3.12 0-1.3-.72-2.42-1.77-3 .22-.57.32-1.17.32-1.82 0-4.05-4.8-5.55-7.15-3.25Z" fill="var(--color-accent-muted)" stroke="var(--color-accent)" strokeWidth="1.15" strokeLinejoin="round" />
      <path d="M20 13.3v15.25M16.8 18.2c.95-.55 1.4-1.5 1.4-2.65M23.2 18.2c-.95-.55-1.4-1.5-1.4-2.65" fill="none" stroke="var(--color-focus-ring)" strokeWidth="1.05" strokeLinecap="round" />
      <path d="M15.2 23.3c1.45-1.4 2.8-1.4 4.05 0s2.6 1.4 4.05 0 2.6-1.4 3.5-.45" fill="none" stroke="var(--color-primary)" strokeWidth="1.55" strokeLinecap="round" />
      <circle cx="20" cy="31.15" r="1.1" fill="var(--color-primary)" />
    </svg>
    {showWordmark && <span className="lingora-wordmark">
      <b>{LINGORA_NAME}</b><em>{LINGORA_LATIN_NAME}</em>
    </span>}
  </span>
}
