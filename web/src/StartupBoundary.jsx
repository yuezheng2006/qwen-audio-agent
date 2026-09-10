import { Component } from 'react'

export default class StartupBoundary extends Component {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidMount() { window.lingoraStartupReady?.() }
  render() {
    if (!this.state.failed) return this.props.children
    return <main className="startup-recovery" role="alert"><h1>页面暂时无法显示</h1><p>请重新载入客户端。尚未保存的编辑内容可能需要重新填写。</p><button type="button" onClick={() => window.location.reload()}>重新载入</button></main>
  }
}
