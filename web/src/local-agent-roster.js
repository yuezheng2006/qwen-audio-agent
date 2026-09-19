export {
  agentProtocolLabel,
  backendsFromExecutables,
  isAllowedAgentProtocol,
  localAgentRoster,
  scannedAgentRoster,
} from '../../shared/backend/roster.mjs'

export const AGENT_ICONS = {
  claude: 'robot',
  codex: 'terminalWindow',
  hermes: 'lightning',
  kimi: 'moonStars',
  opencode: 'terminalWindow',
  openclaw: 'puzzlePiece',
  qoder: 'code',
  qwen: 'sparkle',
  minimax: 'squaresFour',
  codebuddy: 'users',
  deepseek: 'fish',
  pi: 'mathOperations',
  acp: 'plugs',
  none: 'prohibit',
}

export function agentIconName(id) {
  return AGENT_ICONS[id] || 'cpu'
}
