import { run } from 'node:test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadLingoraManifest } from './lingora-test-manifest.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const mode = process.argv[2] || 'all'
if (!['unit', 'integration', 'all', '--list'].includes(mode)) throw new Error('用法: node scripts/test-lingora.mjs [unit|integration|all|--list]')
const manifest = loadLingoraManifest(root)
const phases = mode === 'unit' || mode === 'integration' ? [mode] : ['unit', 'integration']
const filesFor = phase => [...new Set(manifest.flatMap(entry => entry[phase].map(ref => ref.file)))].sort()
if (mode === '--list') {
  console.log(JSON.stringify({ capabilities: manifest.length, files: Object.fromEntries(phases.map(phase => [phase, filesFor(phase)])), manifest }, null, 2))
} else {
  const started = new Date().toISOString()
  const events = []
  for (const phase of phases) {
    const files = filesFor(phase)
    console.log(`[${phase}] ${files.length} 测试文件；按实际 node:test 事件核对精确标题`)
    // Coverage includes optional workspaces, independent of the simplified default sidebar.
    if (phase === 'integration') process.env.LINGORA_QA_ALL_SURFACES ??= '1'
    const stream = run({ files: files.map(file => resolve(root, file)), concurrency: phase === 'integration' ? 1 : 4, isolation: 'process', execArgv: ['--import', resolve(root, 'scripts/test-runtime-isolation.mjs')] })
    for await (const event of stream) {
      if (!['test:pass', 'test:fail'].includes(event.type)) continue
      const data = event.data
      const record = { phase, file: data.file ? relative(root, data.file).replaceAll('\\', '/') : null, test: data.name, status: event.type === 'test:pass' && !data.skip && !data.todo ? 'passed' : data.skip ? 'skipped' : data.todo ? 'todo' : 'failed', durationMs: data.details?.duration_ms || 0, ...(data.details?.error ? { error: data.details.error.message || String(data.details.error) } : {}) }
      events.push(record)
      if (record.status !== 'passed' || phase === 'integration') console.log(`${record.status}: ${record.file} :: ${record.test}${record.error ? ` — ${record.error}` : ''}`)
    }
  }
  const capabilities = manifest.map(entry => {
    const results = Object.fromEntries(phases.map(phase => [phase, entry[phase].map(ref => {
      const matches = events.filter(event => event.phase === phase && event.file === ref.file && event.test === ref.test)
      return { ...ref, status: matches.length === 1 ? matches[0].status : matches.length ? 'ambiguous' : 'missing' }
    })]))
    return { id: entry.id, label: entry.label, ...results, boundary: entry.boundary, status: Object.values(results).flat().every(ref => ref.status === 'passed') ? 'passed' : 'failed' }
  })
  const failed = events.some(event => !['passed', 'skipped', 'todo'].includes(event.status))
    || capabilities.some(entry => entry.status !== 'passed')
  const report = { started, completed: new Date().toISOString(), mode, status: failed ? 'failed' : 'passed', capabilityCount: capabilities.length, testEventCount: events.length, passedTestEvents: events.filter(event => event.status === 'passed').length, capabilities, events, boundary: '映射能力测试；仅当前运行阶段有效。未调用真实云模型，不证明所有程序路径无误。HTTP/WS/浏览器及模型fixture具体边界见每条能力。' }
  const output = resolve(root, '.test-results/lingora')
  mkdirSync(output, { recursive: true })
  writeFileSync(resolve(output, `${mode}.json`), `${JSON.stringify(report, null, 2)}\n`)
  const markdown = [`# 聆界能力测试 · ${mode}`, '', `${report.status} · ${capabilities.length} 项能力 · ${report.passedTestEvents}/${events.length} 个通过事件`, '', report.boundary, '', '| 能力 | 状态 | 单元 | 集成 |', '|---|---|---|---|', ...capabilities.map(entry => `| ${entry.id} · ${entry.label} | ${entry.status} | ${entry.unit?.map(ref => ref.status).join(', ') || '本次未运行'} | ${entry.integration?.map(ref => ref.status).join(', ') || '本次未运行'} |`), '', ...capabilities.flatMap(entry => [`## ${entry.id}`, '', entry.boundary, '', ...phases.flatMap(phase => entry[phase].map(ref => `- ${phase} · ${ref.status} · ${ref.file} :: ${ref.test}`)), ''])].join('\n')
  writeFileSync(resolve(output, `${mode}.md`), markdown)
  console.log(`${report.status}: ${report.passedTestEvents}/${events.length} 测试事件；${capabilities.filter(entry => entry.status === 'passed').length}/${capabilities.length} 能力映射通过。报告 .test-results/lingora/${mode}.{json,md}`)
  process.exitCode = failed ? 1 : 0
}
