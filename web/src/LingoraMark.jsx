import logo from './brand/home.png'

export const LINGORA_NAME = '聆界'
export const LINGORA_LATIN_NAME = 'Lingora'
export const LINGORA_SLOGAN = '听见你，也替你行动'
export const LINGORA_IP_NAME = '聆芽'

/** Brand mark only. Entry icons stay as interface glyphs. */
export default function LingoraMark({ compact = false, showWordmark = false }) {
  return <span
    className={`lingora-mark${compact ? ' lingora-mark-compact' : ''}`}
    aria-label={`${LINGORA_NAME} ${LINGORA_LATIN_NAME}`}
    title={LINGORA_SLOGAN}
  >
    <img src={logo} alt="" draggable="false" />
    {showWordmark && <span className="lingora-wordmark">
      <b>{LINGORA_NAME}</b><em>{LINGORA_LATIN_NAME}</em>
    </span>}
  </span>
}
