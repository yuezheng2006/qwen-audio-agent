import { inflateRawSync } from 'node:zlib'

function htmlToReadableMarkdown(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/h[1-6]>/gi, '\n\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

const LOCAL_SIG = 0x04034b50
const CENTRAL_SIG = 0x02014b50
const EOCD_SIG = 0x06054b50

function readU16(buffer, offset) {
  return buffer.readUInt16LE(offset)
}

function readU32(buffer, offset) {
  return buffer.readUInt32LE(offset)
}

function findEocd(buffer) {
  const min = 22
  if (buffer.length < min) throw new Error('不是有效的 EPUB（ZIP 过短）')
  const maxComment = Math.min(65535, buffer.length - min)
  for (let comment = 0; comment <= maxComment; comment += 1) {
    const offset = buffer.length - min - comment
    if (readU32(buffer, offset) === EOCD_SIG && readU16(buffer, offset + 20) === comment) {
      return offset
    }
  }
  throw new Error('不是有效的 EPUB（缺少 ZIP 目录）')
}

function decodeName(bytes, utf8) {
  if (utf8) return bytes.toString('utf8')
  return bytes.toString('binary')
}

function inflateEntry(method, data) {
  if (method === 0) return data
  if (method === 8) {
    try {
      return inflateRawSync(data)
    } catch (error) {
      throw new Error(`EPUB 条目无法解压：${error.message}`)
    }
  }
  throw new Error(`EPUB 使用了不支持的压缩方式（${method}）`)
}

export function readZipEntries(buffer) {
  const zip = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || [])
  const eocd = findEocd(zip)
  const count = readU16(zip, eocd + 10)
  const centralSize = readU32(zip, eocd + 12)
  const centralOffset = readU32(zip, eocd + 16)
  if (centralOffset + centralSize > zip.length) throw new Error('EPUB 目录损坏')
  const files = new Map()
  let cursor = centralOffset
  for (let index = 0; index < count; index += 1) {
    if (readU32(zip, cursor) !== CENTRAL_SIG) throw new Error('EPUB 目录损坏')
    const flags = readU16(zip, cursor + 8)
    const method = readU16(zip, cursor + 10)
    const compressed = readU32(zip, cursor + 20)
    const nameLen = readU16(zip, cursor + 28)
    const extraLen = readU16(zip, cursor + 30)
    const commentLen = readU16(zip, cursor + 32)
    const localOffset = readU32(zip, cursor + 42)
    const name = decodeName(zip.subarray(cursor + 46, cursor + 46 + nameLen), Boolean(flags & 0x0800))
    cursor += 46 + nameLen + extraLen + commentLen
    if (readU32(zip, localOffset) !== LOCAL_SIG) throw new Error(`EPUB 缺少文件：${name}`)
    const localNameLen = readU16(zip, localOffset + 26)
    const localExtraLen = readU16(zip, localOffset + 28)
    const dataStart = localOffset + 30 + localNameLen + localExtraLen
    const payload = zip.subarray(dataStart, dataStart + compressed)
    files.set(name.replace(/\\/g, '/'), inflateEntry(method, payload))
  }
  return files
}

function xmlAttr(source, name) {
  const match = String(source || '').match(new RegExp(`${name}="([^"]+)"`, 'i'))
  return match ? match[1] : ''
}

function resolveHref(base, href) {
  const raw = String(href || '').trim().split('#')[0]
  if (!raw) return ''
  if (raw.startsWith('/')) return raw.slice(1)
  const parts = String(base || '').replace(/\\/g, '/').split('/')
  parts.pop()
  for (const piece of raw.replace(/\\/g, '/').split('/')) {
    if (!piece || piece === '.') continue
    if (piece === '..') parts.pop()
    else parts.push(piece)
  }
  return parts.join('/')
}

function textContent(xml, tag) {
  const match = String(xml || '').match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'))
  return match ? match[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : ''
}

function htmlToChapterMarkdown(html) {
  const withHeadings = String(html || '')
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n\n# $1\n\n')
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n\n## $1\n\n')
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n\n### $1\n\n')
  return htmlToReadableMarkdown(withHeadings)
}

export function extractEpubMarkdown(buffer) {
  const files = readZipEntries(buffer)
  const container = files.get('META-INF/container.xml') || files.get('meta-inf/container.xml')
  if (!container) throw new Error('EPUB 缺少 container.xml')
  const rootfile = xmlAttr(container.toString('utf8'), 'full-path')
  const opf = files.get(rootfile)
  if (!opf) throw new Error('EPUB 缺少 OPF 清单')
  const opfText = opf.toString('utf8')
  const title = textContent(opfText, 'dc:title') || '未命名'
  const items = new Map()
  for (const match of opfText.matchAll(/<item\b([^>]*)\/?>/gi)) {
    const id = xmlAttr(match[1], 'id')
    const href = xmlAttr(match[1], 'href')
    if (id && href) items.set(id, href)
  }
  const spine = [...opfText.matchAll(/<itemref\b([^>]*)\/?>/gi)]
    .map(match => items.get(xmlAttr(match[1], 'idref')))
    .filter(Boolean)
  if (!spine.length) throw new Error('EPUB 没有可读章节')
  const chapters = []
  for (const href of spine) {
    const path = resolveHref(rootfile, href)
    const body = files.get(path)
    if (!body) continue
    const markdown = htmlToChapterMarkdown(body.toString('utf8'))
    if (markdown.replace(/\s/g, '').length < 8) continue
    chapters.push(markdown)
  }
  if (!chapters.length) throw new Error('EPUB 没有可提取的正文')
  const markdown = [`# ${title}`, '', ...chapters].join('\n\n')
  return { title, markdown, parser: 'epub' }
}
