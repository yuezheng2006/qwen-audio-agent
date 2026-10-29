const STATUS_LABEL = {
  ready: '将执行',
  needs_slot: '还缺信息',
  chat: '对话',
  unavailable: '没有这项能力',
  paused: '先停一下',
  cancelled: '已取消',
}

export default function TurnPlanList({ plan }) {
  const intents = Array.isArray(plan?.intents) ? plan.intents : []
  const commands = Array.isArray(plan?.commands) ? plan.commands : []
  if (!intents.length && !commands.length) return null
  return (
    <div className="turn-plan" role="group" aria-label="这一轮的意图和指令">
      {intents.length > 0 && (
        <>
          <p>听懂了</p>
          <ul>
            {intents.map(intent => (
              <li key={intent.id || intent.name}>
                <span>{intent.summary || intent.name}</span>
                <small>{STATUS_LABEL[intent.status] || intent.status}</small>
              </li>
            ))}
          </ul>
        </>
      )}
      {commands.length > 0 && (
        <>
          <p>要做的</p>
          <ul>
            {commands.map(command => (
              <li key={command.id || command.tool}>
                <span>{command.tool}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
