/** Small decorative audio vignette; vector artwork stays crisp at every density. */
export default function VoiceIllustration({ variant = 'design', className = '' }) {
  const violet = variant === 'design'
  return <svg className={`voice-illustration ${className}`} viewBox="0 0 200 128" width="160" height="104" aria-hidden="true" focusable="false">
    <ellipse cx="100" cy="111" rx="68" ry="9" fill={violet ? '#eee9f7' : '#e7f1eb'} />
    <rect x="33" y="25" width="94" height="72" rx="12" fill={violet ? '#ded3f3' : '#cbe5d9'} transform="rotate(-9 80 61)" />
    <rect x="60" y="17" width="106" height="86" rx="14" fill={violet ? '#f5efff' : '#f0f8f4'} stroke={violet ? '#b49ccc' : '#8cbaa6'} strokeWidth="2" />
    <circle cx="76" cy="32" r="3" fill="#dca888" /><circle cx="87" cy="32" r="3" fill="#e2c887" /><circle cx="98" cy="32" r="3" fill="#9fbea9" />
    {[16,28,40,24,48,34,18].map((h,i) => <rect key={i} x={75+i*11} y={68-h/2} width="5" height={h} rx="2.5" fill={violet ? ['#b9a0d7','#9277b6','#d1b4dc'][i%3] : ['#91bfa8','#4c977d','#b9d8c5'][i%3]} />)}
    <circle cx="48" cy="88" r="24" fill="#f5cb99" stroke="#e7b67d" strokeWidth="2" />
    <rect x="42" y="73" width="12" height="20" rx="6" fill="#956c4d" />
    <path d="M37 85v3a11 11 0 0 0 22 0v-3M48 99v6m-7 0h14" fill="none" stroke="#956c4d" strokeWidth="2.5" strokeLinecap="round" />
    <path d="m171 10 3 8 8 3-8 3-3 8-3-8-8-3 8-3Z" fill="#e7bb74" />
    <circle cx="30" cy="42" r="4" fill="#d7b4cd" />
  </svg>
}
