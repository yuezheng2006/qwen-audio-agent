import { COVERAGE_STATUSES, featureAtoms } from './capability-matrix.js'
import './capability-matrix.css'

export default function CapabilityAtoms({ feature }) {
  const atoms = featureAtoms(feature)
  if (!atoms.length) return null
  return (
    <ul className={`capability-atoms capability-atoms-${feature}`} aria-label="这项功能覆盖的能力">
      {atoms.map(atom => (
        <li key={atom.id} title={atom.note}>
          <span className={`capability-status is-${atom.status}`}>{COVERAGE_STATUSES[atom.status]}</span>
          <span>{atom.name}</span>
        </li>
      ))}
    </ul>
  )
}
