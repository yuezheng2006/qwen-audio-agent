import { access, stat } from 'node:fs/promises'
import { constants } from 'node:fs'
import { isAbsolute, resolve } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
const execute = promisify(execFile)
const GiB = 1024 ** 3
// Imports the device API and package metadata only. No pipeline, model weights,
// generation, downloads, or settings changes are involved.
const probeScript = `import json, platform, subprocess, importlib.metadata as m
import psutil
import mlx.core as mx
pressure = subprocess.check_output(['/usr/sbin/sysctl','-n','kern.memorystatus_vm_pressure_level'], text=True).strip()
power = subprocess.check_output(['/usr/bin/pmset','-g','batt'], text=True)
print(json.dumps(dict(machine=platform.machine(), system=platform.system(), macos=platform.mac_ver()[0], metal=mx.metal.is_available(), chip=mx.device_info().get('device_name',''), version=m.version('mlx-yue'), total=psutil.virtual_memory().total, available=psutil.virtual_memory().available, pressure=int(pressure), ac="'AC Power'" in power)))`
export function evaluateYueResources(resource) {
  const checks = []
  const add = (id, label, ok, detail, action) => checks.push({ id, label, status: ok ? 'pass' : 'blocked', detail, ...(ok ? {} : { action }) })
  const version = String(resource.macos || '').split('.').map(Number)
  const minimum = /\bM5\b/i.test(resource.chip || '') ? [26, 2] : [14, 2]
  const osOK = version[0] > minimum[0] || (version[0] === minimum[0] && version[1] >= minimum[1])
  add('platform', '系统与加速', resource.system === 'Darwin' && resource.machine === 'arm64' && resource.metal === true && osOK,
    `${resource.chip || resource.machine} · macOS ${resource.macos} · Metal ${resource.metal ? '可用' : '不可用'}`, `当前 MLX 引擎需要原生 Apple Silicon Python 和 macOS ${minimum.join('.')} 或更新版本。`)
  add('memory-total', '物理内存', resource.total >= 20 * GiB, `${(resource.total / GiB).toFixed(1)} GiB；当前进程预算 16 GiB，系统预留 4 GiB`, '当前适配器的预算需要至少 20 GiB 物理内存；可改用其他引擎。')
  add('memory-pressure', '当前内存压力', resource.pressure === 1, ({1:'正常',2:'偏高',4:'严重'})[resource.pressure] || '无法确认', '关闭不用的大型应用或卸载闲置模型，再点重新检测。此限制来自当前 MLX 引擎，不代表设备永久不支持。')
  add('memory-available', '当前可用内存', resource.available >= 2 * GiB, `${(resource.available / GiB).toFixed(1)} GiB；启动保护下限 2 GiB`, '释放内存后重新检测。下限通过也不保证整曲运行不会触发压力保护。')
  add('power', '电源', resource.ac === true, resource.ac ? '已接电' : '未确认接电', '连接电源后重新检测。')
  return checks
}
export async function inspectYue(config, { run = execute, signal } = {}) {
  const checks = []
  for (const [key, label, files] of [
    ['yuePython', 'Python 环境', null],
    ['yueModel', 'YuE2 8bit 权重', ['config.json', 'conversion.json', 'ar-8bit.safetensors', 'nar-bf16.safetensors', 'qwen.tiktoken']],
    ['yueVae', 'VAE 权重', ['config.json', 'model.safetensors']],
  ]) {
    let detail = '文件已找到（未进行完整哈希校验）'
    let ok = true
    try {
      if (!config[key] || !isAbsolute(config[key])) throw new Error('未配置绝对路径')
      if (!files) { await access(config[key], constants.X_OK); if (!(await stat(config[key])).isFile()) throw new Error('不是可执行文件') }
      else for (const file of files) { const info = await stat(resolve(config[key], file)); if (!info.isFile() || !info.size) throw new Error(`文件为空：${file}`) }
    } catch { ok = false; detail = '路径未配置、文件缺失或不可读取' }
    checks.push({ id: key, label, status: ok ? 'pass' : 'blocked', detail, ...(ok ? {} : { action: '到「地址与区域 → 本地歌曲 · YuE2 MLX」检查路径与已安装文件。' }) })
  }
  let resources = null
  if (checks[0].status === 'pass') {
    try {
      const result = await run(config.yuePython, ['-c', probeScript], { signal, timeout: 10000, maxBuffer: 128000, env: { ...process.env, HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1' } })
      resources = JSON.parse(result.stdout)
      if (![resources.total, resources.available, resources.pressure].every(Number.isFinite)) throw new Error('invalid resource report')
      checks.push({ id: 'runtime', label: '运行时依赖', status: 'pass', detail: `mlx-Yue ${resources.version}` }, ...evaluateYueResources(resources))
    } catch {
      checks.push({ id: 'runtime', label: '运行时与资源检测', status: 'blocked', detail: '检测未完成，无法确认当前可运行', action: '检查原生 Apple Silicon Python、mlx-yue、MLX 和 psutil 依赖，然后重新检测。' })
    }
  }
  try { await run('ffmpeg', ['-version'], { signal, timeout: 5000, maxBuffer: 128000 }); checks.push({ id: 'ffmpeg', label: '音频导出', status: 'pass', detail: 'FFmpeg 可用' }) }
  catch { checks.push({ id: 'ffmpeg', label: '音频导出', status: 'blocked', detail: 'FFmpeg 不可用', action: '安装或配置 FFmpeg 后重新检测。' }) }
  const ready = checks.every(item => item.status === 'pass')
  return { ready, state: ready ? 'ready' : 'blocked', checkedAt: new Date().toISOString(), checks, resources, scope: '启动前检测；未加载模型或生成音频，不代表音质与整曲稳定性已验证。' }
}
