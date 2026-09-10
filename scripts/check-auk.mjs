#!/usr/bin/env node

import { stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const root = resolve(process.env.AUK_ROOT || join(process.cwd(), 'third_party', 'AuK'))
const checkpoints = resolve(process.env.AUK_CHECKPOINTS || join(root, 'ckpts'))
const required = ['AuK', 'Qwen2.5-Omni-3B']
const optional = ['AuK-Flash']

async function command(name, args, options = {}) {
  try {
    const result = await exec(name, args, { timeout: 5000, maxBuffer: 1024 * 1024, ...options })
    return { available: true, output: `${result.stdout || ''}${result.stderr || ''}`.trim() }
  } catch (error) {
    return { available: false, error: error.code || error.message, output: `${error.stdout || ''}${error.stderr || ''}`.trim() }
  }
}

async function directoryInfo(path) {
  try {
    const info = await stat(path)
    const entries = info.isDirectory() ? (await (await import('node:fs/promises')).readdir(path)).length : 0
    return { path, exists: info.isDirectory(), entries }
  } catch {
    return { path, exists: false, entries: 0 }
  }
}

const python = await command(process.env.PYTHON || 'python3', ['-c', [
  'import json, platform, sys',
  'result = {"python": sys.version.split()[0], "platform": platform.platform()}',
  'try:',
  ' import torch',
  ' result.update({"torch": torch.__version__, "cuda": bool(torch.cuda.is_available()), "cuda_version": torch.version.cuda, "mps": bool(getattr(torch.backends, "mps", None) and torch.backends.mps.is_available())})',
  'except Exception as error:',
  ' result.update({"torch_error": str(error)})',
  'print(json.dumps(result, ensure_ascii=False))',
].join('\n')])
const aukCli = await command(process.env.AUK_BIN || 'auk-infer', ['--help'])
const pythonImport = await command(process.env.PYTHON || 'python3', ['-c', 'import auk; print("auk-python-import=ok")'])
const paths = Object.fromEntries(await Promise.all([
  ...required.map(async name => [name, await directoryInfo(join(checkpoints, name))]),
  ...optional.map(async name => [name, await directoryInfo(join(checkpoints, name))]),
]))

let pythonInfo = null
try { pythonInfo = JSON.parse(python.output.split('\n').at(-1) || '{}') } catch { pythonInfo = { raw: python.output } }

const result = {
  engine: 'AuK',
  checkedAt: new Date().toISOString(),
  host: { platform: process.platform, arch: process.arch, home: homedir() },
  root,
  checkpoints,
  python: { ...pythonInfo, executable: process.env.PYTHON || 'python3', available: python.available },
  cli: { available: aukCli.available, command: process.env.AUK_BIN || 'auk-infer', detail: aukCli.output || aukCli.error },
  pythonPackage: { available: pythonImport.available, detail: pythonImport.output || pythonImport.error },
  checkpoints: paths,
}
const ready = python.available && pythonInfo?.torch && (pythonInfo.cuda || pythonInfo.mps) && paths.AuK.exists && paths['Qwen2.5-Omni-3B'].exists && (aukCli.available || pythonImport.available)
result.status = ready ? 'ready-for-smoke-test' : 'not-ready'
result.next = ready
  ? '可运行 AuK-Flash 四步中文指令 TTS smoke test。'
  : '先安装 Python 依赖并准备 AuK/AuK-Flash、Qwen2.5-Omni-3B 权重；此检查不会自动下载。'
console.log(JSON.stringify(result, null, 2))
if (process.argv.includes('--strict') && !ready) process.exitCode = 1
