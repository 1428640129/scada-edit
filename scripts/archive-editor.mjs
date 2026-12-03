import { access, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { zipSync } from 'fflate'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist')

/** 使用北京时间生成 yyyyMMdd，保持开发机与构建服务器的包名一致。 */
function buildDate() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date())
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type).value).join('')
}

/** 保留目录层级、空目录与文件修改时间，不将外部链接收入部署包。 */
async function readDirectory(directory) {
  const contents = Object.create(null)
  const entries = (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))
  for (const entry of entries) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) contents[entry.name] = await readDirectory(path)
    else if (entry.isFile()) contents[entry.name] = [await readFile(path), { mtime: (await stat(path)).mtime }]
    else throw new Error(`dist 包含不支持的文件类型：${path}`)
  }
  return contents
}

await access(join(dist, 'index.html'))
const filename = `editor-${buildDate()}.zip`
const output = join(root, filename)
const temporary = `${output}.${process.pid}.tmp`
try {
  const archive = zipSync({ dist: await readDirectory(dist) }, { level: 6 })
  await writeFile(temporary, archive)
  await rename(temporary, output)
  console.log(`已生成 ${filename}（${(archive.length / 1024 / 1024).toFixed(2)} MB），解压目录：dist/`)
} finally {
  await rm(temporary, { force: true })
}
