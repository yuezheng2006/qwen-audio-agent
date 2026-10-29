// Stable release versions only. Unknown/development builds must not pass a release gate.
export function releaseVersion(value) {
  const match = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(String(value || ''))
  if (!match) return null
  const parts = match.slice(1).map(Number)
  return parts.every(Number.isSafeInteger) ? parts : null
}

export function runtimeCompatibility(version, minimum) {
  const actual = releaseVersion(version)
  const required = releaseVersion(minimum)
  if (!actual || !required) return 'unknown'
  for (let i = 0; i < 3; i++) {
    if (actual[i] !== required[i]) return actual[i] > required[i] ? 'compatible' : 'incompatible'
  }
  return 'compatible'
}

export function assertRuntimeCompatibility(version, minimum) {
  if (!minimum) return
  const compatibility = runtimeCompatibility(version, minimum)
  if (compatibility === 'compatible') return
  const error = new Error(compatibility === 'incompatible'
    ? `本地运行时 ${version} 低于模型要求的 ${minimum}，请更新运行时后重试。`
    : '无法确认本地运行时版本，请使用受管理的 audio.cpp 运行时后重试。')
  error.code = compatibility === 'incompatible' ? 'local_runtime_upgrade_required' : 'local_runtime_version_unknown'
  throw error
}

export function requiredRuntimeVersion(modelMinimum, engineMinimum) {
  if (!modelMinimum) return engineMinimum
  if (!engineMinimum) return modelMinimum
  if (!releaseVersion(modelMinimum) || !releaseVersion(engineMinimum)) return 'unknown'
  return runtimeCompatibility(modelMinimum, engineMinimum) === 'compatible' ? modelMinimum : engineMinimum
}
