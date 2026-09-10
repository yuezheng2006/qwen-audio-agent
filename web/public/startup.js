// Independent of the React bundle so a failed module still has a visible recovery path.
(() => {
  const panel = document.getElementById('startup-status')
  const message = document.getElementById('startup-message')
  const retry = document.getElementById('startup-retry')
  const timer = window.setTimeout(() => {
    if (!panel?.isConnected) return
    message.textContent = '页面加载时间较长，请检查客户端是否正常启动后重试。'
    retry.hidden = false
  }, 8000)
  retry?.addEventListener('click', () => window.location.reload())
  window.lingoraStartupReady = () => {
    window.clearTimeout(timer)
    panel?.remove()
    delete window.lingoraStartupReady
  }
})()
