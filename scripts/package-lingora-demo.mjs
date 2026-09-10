import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const target = resolve(root, 'web/public/demos/lingora')
await mkdir(target, { recursive: true })
await writeFile(resolve(target, 'README.zh.md'), await readFile(resolve(root, 'examples/lingora-demo/README.zh.md')))
// A fixed list prevents accidentally packaging files outside the demo directory.
const files = ['README.zh.md']
for (const dir of ['text', 'media']) for (const entry of await readdir(resolve(target, dir), { withFileTypes: true })) {
  if (entry.isFile()) files.push(`${dir}/${entry.name}`)
}
// Python stdlib avoids a new archiver dependency and works with macOS/Linux toolchains.
execFileSync('python3', ['-c', 'import json,sys,zipfile; p=sys.argv[1]; files=json.loads(sys.argv[2]); z=zipfile.ZipFile(p+"/lingora-demo-kit.zip","w",zipfile.ZIP_DEFLATED); [z.write(p+"/"+f,"lingora-demo/"+f) for f in files]; z.close()', target, JSON.stringify(files)], { stdio: 'inherit' })
console.log(`已打包 ${files.length} 个演示文件：web/public/demos/lingora/lingora-demo-kit.zip`)
