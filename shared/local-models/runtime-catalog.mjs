const VERSION = 'v0.7.4'
const BASE = `https://github.com/0xShug0/audio.cpp/releases/download/${VERSION}/`

const ARTIFACTS = Object.freeze({
  'macos-arm64-metal': [
    ['audio-v0.7.4-bin-macos-arm64-metal.tar.gz', '639926715b1cb537f82aa31656aabbae5d9a85ac36568c402026968f3072e2b3'],
  ],
  'windows-x64-cpu': [
    ['audio-v0.7.4-bin-windows-x64-cpu-portable.zip', 'd241c56ba78fd3c1b28bf289792fb8ec258d36586b4e0c8d667080ec248c0d2f'],
  ],
  'windows-x64-vulkan': [
    ['audio-v0.7.4-bin-windows-x64-vulkan.zip', '057332f9e3fb37706a8ecb5075ac1797efcd85fdccd739f7b65761a5920f2828'],
  ],
  'windows-x64-cuda': [
    ['audio-v0.7.4-bin-windows-x64-cuda12.4.zip', '83fdd5b6e7bd4362604c10cc88d7d3564ef82030dc1d21c693a62cdcbe2e5e38'],
    ['audio-v0.7.4-cudart-windows-x64-cuda12.4.zip', '88d8943a2a8011f02c2a4efa7dbbe258608362615cce51e7f0e0e3a0c62f5a43'],
  ],
})

export function resolveAudioCppRuntime({
  platform = process.platform,
  arch = process.arch,
  backend = platform === 'darwin' ? 'metal' : 'cpu',
} = {}) {
  const os = platform === 'darwin' ? 'macos' : platform === 'win32' ? 'windows' : platform
  const cpu = arch === 'x64' ? 'x64' : arch
  const key = `${os}-${cpu}-${backend}`
  const artifacts = ARTIFACTS[key]
  if (!artifacts) {
    const error = new Error(`audio.cpp 不支持当前平台：${key}`)
    error.code = 'LOCAL_RUNTIME_PLATFORM_UNSUPPORTED'
    throw error
  }
  return {
    id: key,
    version: VERSION,
    backend,
    executable: platform === 'win32' ? 'audiocpp_server.exe' : 'audiocpp_server',
    license: { spdx: 'Apache-2.0', url: 'https://github.com/0xShug0/audio.cpp/blob/main/LICENSE' },
    artifacts: artifacts.map(([name, sha256]) => ({ name, sha256, url: `${BASE}${name}` })),
  }
}

