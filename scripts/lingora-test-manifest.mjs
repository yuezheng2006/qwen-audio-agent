import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

export function loadLingoraManifest(root) {
  const entries = ['core', 'studio', 'ui'].flatMap(name => JSON.parse(readFileSync(resolve(root, `docs/research/testing/${name}-map.json`), 'utf8')))
  const media = [
    { id: 'media.transcription', label: '音视频转录与字幕', unit: [{ file: 'server/test/media-transcription.test.mjs', test: 'aligned transcription adapter normalizes timed segments' }, { file: 'web/test/transcription-export.test.mjs', test: 'subtitle layout wraps sentence-only text without inventing cue timestamps' }, { file: 'web/test/transcription-export.test.mjs', test: 'subtitle layout splits only at actual word times and retains speaker and text' }], integration: [{ file: 'test/integration/media.test.mjs', test: 'media.transcription HTTP upload uses real FFmpeg and returns text without LLM or TTS' }] },
    { id: 'media.dubbing', label: '视频配音、混流与失败恢复', unit: [{ file: 'server/test/media-synthesis.test.mjs', test: 'segment synthesis options cannot replace task output paths or segment text' }, { file: 'server/test/media-remux.test.mjs', test: 'remux adapter maps original video and synthesized audio safely' }, { file: 'server/test/media-job.test.mjs', test: 'MediaJob supports skipping optional phases and resuming failed phases' }], integration: [{ file: 'test/integration/media.test.mjs', test: 'media.dubbing HTTP pipeline downloads a playable remux and recovers after ASR failure' }] },
  ]
  entries.push(...media.map(entry => ({ ...entry, boundary: '真实HTTP上传、FFmpeg与ffprobe处理临时媒体，生产编排器和产物下载；ASR/翻译/TTS供应商使用fixture，不代表真实模型质量。' })))
  const additionalBrowserCoverage = [
    ['studio.design', 'web/integration/design.test.mjs', 'studio design: approval gates workbench use and shares the created voice with library'],
    ['studio.reading', 'web/integration/reading.test.mjs', 'studio reading: import, chapter playback, completion and late-response cancellation'],
    ['media.transcription', 'web/integration/transcription.test.mjs', 'studio transcription: upload, poll, export TXT and SRT, retain results and recover failure'],
    ['media.transcription', 'web/integration/studio-workflows.test.mjs', 'studio transcription: dropping and removing a local sample never uploads before explicit submission'],
    ['media.dubbing', 'web/integration/media-providers.test.mjs', 'studio dubbing: provider selection excludes incompatible and draft voices'],
    ['media.dubbing', 'web/integration/media-providers.test.mjs', 'studio dubbing: result fetch recovers and exports a local blob instead of relative API media URLs'],
    ['media.dubbing', 'web/integration/vertical-mounted.test.mjs', 'studio mounted dubbing: selected media and primary action fit four short viewports without automatic uploads'],
    ['media.dubbing', 'web/integration/vertical-mounted.test.mjs', 'studio mounted dubbing: completed output survives a failed replacement and late polling cannot revive cancellation'],
  ]
  for (const [id, file, test] of additionalBrowserCoverage) {
    const entry = entries.find(candidate => candidate.id === id)
    if (!entry) throw new Error(`浏览器测试能力不存在: ${id}`)
    entry.integration.push({ file, test })
  }
  const ids = new Set()
  for (const entry of entries) {
    if (!entry.id || ids.has(entry.id)) throw new Error(`能力 ID 缺失或重复: ${entry.id}`)
    ids.add(entry.id)
    for (const phase of ['unit', 'integration']) {
      if (!entry[phase]?.length) throw new Error(`${entry.id} 缺少 ${phase} 测试映射`)
      for (const ref of entry[phase]) {
        if (!ref.file || !ref.test || !resolve(root, ref.file).startsWith(`${root}/`)) throw new Error(`${entry.id} 测试引用无效`)
      }
    }
  }
  return entries
}
