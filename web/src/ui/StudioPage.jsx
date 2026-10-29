/** Shared content inset and header/action alignment for studio tool pages. */
export function StudioPage({ as: Component = 'section', className = '', children, ...props }) {
  return <Component {...props} className={`voice-studio-body studio-tool-page ${className}`}>{children}</Component>
}
