import { backendDefinitions } from './catalog.mjs'

export function allowedAgentProtocols() {
  return ['none', ...backendDefinitions().map(item => item.id)]
}

export function isAllowedAgentProtocol(value) {
  return allowedAgentProtocols().includes(String(value || '').trim().toLowerCase())
}

export function agentProtocolLabel(id) {
  return localAgentRoster().find(item => item.id === id)?.label || id
}

export function localAgentRoster() {
  const items = backendDefinitions()
    .filter(item => item.id !== 'acp')
    .map(item => ({
      id: item.id,
      label: item.label,
    }))
  items.sort((left, right) => left.label.localeCompare(right.label, 'en'))
  return [
    ...items,
    { id: 'acp', label: 'ACP Agent' },
    { id: 'none', label: '不使用后台 Agent' },
  ]
}

export function backendsFromExecutables(executables = {}) {
  return Object.entries(executables).map(([id, info]) => ({
    id,
    label: agentProtocolLabel(id),
    installed: info?.installed === true,
  }))
}

export function scannedAgentRoster({ protocol = 'none', backends = [] } = {}) {
  const installed = backends
    .filter(item => item.id && item.id !== 'acp' && item.id !== 'none' && item.installed)
    .map(item => ({
      id: item.id,
      label: item.label || agentProtocolLabel(item.id),
      installed: true,
    }))
  installed.sort((left, right) => left.label.localeCompare(right.label, 'en'))
  const currentId = String(protocol || 'none').trim() || 'none'
  const current = currentId !== 'none' && !installed.some(item => item.id === currentId)
    ? [{ id: currentId, label: agentProtocolLabel(currentId), installed: false }]
    : []
  return {
    installed,
    current,
    none: { id: 'none', label: agentProtocolLabel('none'), installed: true },
  }
}
