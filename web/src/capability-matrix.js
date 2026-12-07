export const COVERAGE_STATUSES = Object.freeze({
  ready: '已可用',
  partial: '部分可用',
  missing: '还没有',
})

export const COVERAGE_GROUPS = Object.freeze([
  Object.freeze({
    id: 'devices',
    title: '设备',
    rows: Object.freeze([
      row('macos', 'macOS 桌面', 'ready', '有桌面安装包。对话和唤醒都在客户端里。'),
      row('windows', 'Windows 桌面', 'ready', '有安装包。播放内容转写要系统里已有的立体声混音或虚拟声卡。'),
      row('linux', 'Linux 桌面', 'partial', '可以自己打包。没有直接接 PulseAudio 或 PipeWire，播放内容转写要浏览器看得到的监听设备。'),
      row('android', 'Android', 'partial', '示例应用能连上 Gateway，按住说话、听回复、发文字、打断。不是正式客户端，没有唤醒，也不会在背后转写。'),
      row('ios', 'iOS', 'missing', '没有可安装的对话客户端。'),
      row('web', '浏览器', 'ready', '对话、播客、翻译、转录都能用。唤醒不在网页里。'),
    ]),
  }),
  Object.freeze({
    id: 'agent',
    title: '语音 Agent',
    rows: Object.freeze([
      row('wake', '唤醒', 'partial', '桌面休眠用本机关键词。Android、iOS 和浏览器没有。'),
      row('talk', '实时对话', 'ready', '网页和桌面可以级联或实时模型对话，说话时能打断。'),
      row('turn', '轮次与改口', 'partial', 'Audio 3.1 用服务端轮次检测。级联里说「等一下」会停掉还没发出的指令。停顿后补的半句，还不能稳定并进同一件事。'),
      row('memory', '记忆与人设', 'ready', '记忆能看、能改、能忘。对话可以换人设。'),
    ]),
  }),
  Object.freeze({
    id: 'scenes',
    title: '场景',
    rows: Object.freeze([
      row('translate', '实时翻译', 'ready', '对着麦克风同传：听清、切开、翻译，也可以再读出来。'),
      row('playback', '看视频或听音频时背后转写', 'partial', '要自己打开实时翻译，把音源选成「播放内容」，再点开始。打开视频时不会自动在背后转写。Mac 需要自己准备虚拟声卡。'),
      row('podcast', '播客与有声书', 'ready', '单人、对谈和 EPUB 分章都能做，能导出带章节的 M4B。对白可以按「角色：台词」拆开。'),
      row('music', '音乐', 'partial', '歌曲页能做在线创作和音色转换。本地整轨音乐还不是从下载到生成的完整闭环。'),
      row('transcribe', '文件转写与字幕', 'ready', '本地音视频或 YouTube 链接，能出文稿和字幕。这一路不听正在播放的系统声音。'),
    ]),
  }),
])

function row(id, name, status, note) {
  return Object.freeze({ id, name, status, note })
}

export function coverageRows() {
  return COVERAGE_GROUPS.flatMap(group => group.rows.map(item => ({ ...item, group: group.id })))
}

export function coverageCounts() {
  const counts = { ready: 0, partial: 0, missing: 0 }
  for (const item of coverageRows()) counts[item.status] += 1
  return counts
}

export function featureAtoms(feature) {
  const wanted = new Set(FEATURE_ATOMS[feature] || [])
  return coverageRows().filter(item => wanted.has(item.id))
}

export const FEATURE_ATOMS = Object.freeze({
  conversation: Object.freeze(['wake', 'talk', 'turn', 'memory']),
  translate: Object.freeze(['translate', 'playback']),
  podcast: Object.freeze(['podcast']),
  music: Object.freeze(['music']),
})
