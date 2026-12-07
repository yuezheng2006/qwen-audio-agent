import { Icon } from '../ui/icons.jsx'

export function HomeSection({ title, action, onAction, children, className = '' }) {
  return (
    <section className={`workspace-home-section ${className}`}>
      <div className="workspace-home-section-heading">
        <h2>{title}</h2>
        {action && <button type="button" className="workspace-home-link ui-structural-button" onClick={onAction}>{action}<span aria-hidden="true">↗</span></button>}
      </div>
      {children}
    </section>
  )
}

export function HomeDestinationCard({ entry, onOpen }) {
  return (
    <button type="button" className="workspace-home-card ui-structural-button" onClick={onOpen}>
      <span className="workspace-home-card-icon"><Icon name={entry.icon} size={20} /></span>
      <span className="workspace-home-card-copy"><strong>{entry.title}</strong><small>{entry.detail}</small></span>
      <span className="workspace-home-card-arrow" aria-hidden="true">↗</span>
    </button>
  )
}

export function HomeRecordCard({ icon, title, detail, onOpen }) {
  return (
    <button type="button" className="workspace-home-record ui-structural-button" onClick={onOpen}>
      <span className="workspace-home-record-icon"><Icon name={icon} size={17} /></span>
      <span className="workspace-home-record-copy"><strong>{title}</strong><small>{detail}</small></span>
      <span className="workspace-home-card-arrow" aria-hidden="true">→</span>
    </button>
  )
}
