import type { BidSection, EditorDocument } from './types'
import { nextSectionId, refreshDocumentToc, renumberOutline } from './documentOutline'

export type WordSection = {
  title: string
  number?: string
  level: number
  html: string
}

export type WordPayload = {
  sourceName: string
  html: string
  sections: WordSection[]
  warnings: string[]
}

export type WordApplyMode = 'insert' | 'split' | 'replace'

const headingPattern = /^(?:第[一二三四五六七八九十百零〇0-9]+[章节篇部分]|[一二三四五六七八九十]+[、.．]|\d+(?:\.\d+){0,4}[、.．\s]|[（(][一二三四五六七八九十0-9]+[）)])\s*/

const allowedTags = new Set([
  'P', 'BR', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'SUB', 'SUP',
  'H1', 'H2', 'H3', 'H4',
  'UL', 'OL', 'LI',
  'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TH', 'TD',
  'BLOCKQUOTE', 'IMG', 'A', 'SPAN', 'DIV',
])

const allowedAttrs: Record<string, Set<string>> = {
  A: new Set(['href']),
  IMG: new Set(['src', 'alt']),
  TD: new Set(['colspan', 'rowspan']),
  TH: new Set(['colspan', 'rowspan']),
}

const docxStyleMap = [
  "p[style-name='标题 1'] => h1:fresh",
  "p[style-name='标题 2'] => h2:fresh",
  "p[style-name='标题 3'] => h3:fresh",
  "p[style-name='Heading 1'] => h1:fresh",
  "p[style-name='Heading 2'] => h2:fresh",
  "p[style-name='Heading 3'] => h3:fresh",
]

export function looksLikeHtml(value: string) {
  return /<\/?[a-z][\s\S]*>/i.test(value)
}

export function isWordClipboard(html: string) {
  return /xmlns:o=|urn:schemas-microsoft-com:office|class=["']?Mso|mso-|w:WordDocument|Microsoft Word/i.test(html)
}

export function htmlToPlainText(value: string) {
  if (!value.trim()) return ''
  const source = looksLikeHtml(value) ? value : plainTextToHtml(value)
  const document = new DOMParser().parseFromString(source, 'text/html')
  return cleanText(document.body.innerText || document.body.textContent || '')
}

export function estimateTextLength(value?: string) {
  if (!value) return 0
  return value.replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/gi, ' ').replace(/\s+/g, ' ').trim().length
}

export function draftHasContent(value?: string) {
  return estimateTextLength(value) > 0
}

const htmlCache = new Map<string, string>()

export function plainTextToHtml(text: string) {
  const blocks = text.replace(/\r\n/g, '\n').split(/\n{2,}/).map((block) => block.trim()).filter(Boolean)
  if (!blocks.length) return ''
  return blocks.map((block) => `<p>${escapeHtml(block).replace(/\n/g, '<br>')}</p>`).join('')
}

export function draftToHtml(value?: string) {
  const raw = value ?? ''
  if (!raw.trim()) return ''
  const cached = htmlCache.get(raw)
  if (cached !== undefined) return cached
  const next = looksLikeHtml(raw) ? sanitizeWordHtml(raw) : plainTextToHtml(raw)
  if (htmlCache.size > 240) htmlCache.clear()
  htmlCache.set(raw, next)
  return next
}

export function joinHtml(existing: string | undefined, incoming: string) {
  const left = draftToHtml(existing)
  const right = sanitizeWordHtml(incoming)
  if (!left) return right
  if (!right) return left
  return `${left}${right}`
}

export function sanitizeWordHtml(dirty: string) {
  if (!dirty.trim()) return ''
  const stripped = dirty
    .replace(/<!--\[if[\s\S]*?<!\[endif\]-->/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<\/?(?:xml|meta|link|o:[a-z0-9]+|v:[a-z0-9]+|w:[a-z0-9]+)[^>]*>/gi, '')
  const document = new DOMParser().parseFromString(stripped, 'text/html')
  unwrapWordSpans(document.body)
  convertListParagraphs(document.body)
  const cleaned = serializeAllowed(document.body)
  return cleaned.replace(/(<p>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>)/gi, '').trim()
}

export function splitHtmlByHeadings(html: string): WordSection[] {
  const sanitized = sanitizeWordHtml(html)
  if (!sanitized) return []
  const document = new DOMParser().parseFromString(sanitized, 'text/html')
  const sections: WordSection[] = []
  let current: WordSection | null = null

  const pushCurrent = () => {
    if (!current) return
    current.html = current.html.trim()
    sections.push(current)
    current = null
  }

  const startSection = (title: string, level: number) => {
    pushCurrent()
    const parts = headingParts(title)
    current = { title: parts.title || '未命名章节', number: parts.number, level: Math.min(3, Math.max(1, level || parts.level)), html: '' }
  }

  Array.from(document.body.childNodes).forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = cleanText(node.textContent ?? '')
      if (!text) return
      if (!current) startSection('导入内容', 1)
      current!.html += `<p>${escapeHtml(text)}</p>`
      return
    }
    if (!(node instanceof Element)) return
    const text = cleanText(node.textContent ?? '')
    const headingLevel = headingLevelOf(node, text)
    if (headingLevel && text) {
      if (isTocHeading(text)) {
        current = null
        return
      }
      startSection(text, headingLevel)
      return
    }
    if (!current) startSection(text.slice(0, 24) || '导入内容', 1)
    current!.html += node.outerHTML
  })
  pushCurrent()
  return sections.filter((section) => section.title || draftHasContent(section.html))
}

export function payloadFromHtml(html: string, sourceName = '剪贴板'): WordPayload {
  const sanitized = sanitizeWordHtml(html)
  const sections = splitOversizedSections(splitHtmlByHeadings(sanitized))
  const chars = sections.reduce((sum, section) => sum + estimateTextLength(section.html), 0)
  const warnings: string[] = []
  if (sections.length <= 1) warnings.push('未识别到多个标题，将按当前章节内容处理。')
  if (sections.length >= 30 || chars >= 20000) {
    warnings.push(`文档较大：约 ${sections.length} 个章节、${Math.max(1, Math.round(chars / 10000) / 2)} 万字。已按标题拆开，预览时只加载可见章节。`)
  }
  return {
    sourceName,
    html: chars > 160000 && sections.length > 1 ? '' : sanitized,
    sections,
    warnings,
  }
}

export function describeWordPayload(payload: WordPayload) {
  const chars = payload.sections.reduce((sum, section) => sum + estimateTextLength(section.html), 0)
  return {
    chapters: payload.sections.length,
    chars,
    large: payload.sections.length >= 30 || chars >= 20000,
  }
}

export function combinedPayloadHtml(payload: WordPayload) {
  return payload.html || payload.sections.map((section) => section.html).join('')
}

const MAX_SECTION_CHARS = 9000

export function splitOversizedSections(sections: WordSection[]): WordSection[] {
  return sections.flatMap((section) => {
    if (estimateTextLength(section.html) <= MAX_SECTION_CHARS) return [section]
    const nested = splitHtmlByHeadings(section.html)
    if (nested.length > 1) {
      return nested.map((item, index) => ({
        title: index === 0 ? section.title : item.title,
        level: Math.min(3, index === 0 ? section.level : Math.max(section.level + 1, item.level)),
        html: item.html,
      }))
    }
    return chunkHtmlByBlocks(section)
  })
}

export async function importDocxFile(file: File): Promise<WordPayload> {
  const extension = file.name.split('.').pop()?.toLowerCase()
  if (extension === 'doc') {
    throw new Error('旧版 DOC 请先用 Word 或 WPS 另存为 DOCX，再导入。')
  }
  if (extension !== 'docx') {
    throw new Error('请导入 Word 文档（.docx）。也可以直接从 Word / WPS 复制后粘贴。')
  }
  if (file.size > 40 * 1024 * 1024) {
    throw new Error('这份 Word 超过 40 MB。请先在 Word/WPS 里另存为压缩后的 DOCX，或拆成几个文件再导入。')
  }

  const mammoth = await import('mammoth')
  let imageCount = 0
  let skippedImages = 0
  const result = await mammoth.convertToHtml(
    { arrayBuffer: await file.arrayBuffer() },
    {
      styleMap: docxStyleMap,
      convertImage: mammoth.images.imgElement(async (image) => {
        imageCount += 1
        if (imageCount > 60) {
          skippedImages += 1
          return { src: '' }
        }
        const data = await image.readAsBase64String()
        if (data.length > 500_000) {
          skippedImages += 1
          return { src: '' }
        }
        return { src: `data:${image.contentType};base64,${data}` }
      }),
    },
  )
  const payload = payloadFromHtml(result.value, file.name)
  const extra = result.messages
    .map((message) => message.message)
    .filter((message) => !/^Unrecognised paragraph style:/i.test(message))
  if (skippedImages) extra.push(`有 ${skippedImages} 张过大或过多的图片未载入，以免拖慢编辑和预览。`)
  if (file.size > 8 * 1024 * 1024) extra.push(`源文件约 ${Math.round(file.size / 1024 / 1024)} MB，已按章节拆开后加载。`)
  return { ...payload, warnings: [...payload.warnings, ...extra] }
}

export function applyWordPayload(
  document: EditorDocument,
  activeSectionId: string,
  payload: WordPayload,
  mode: WordApplyMode,
): { document: EditorDocument; focusId: string } {
  if (mode === 'insert') {
    return {
      document: refreshDocumentToc({
        ...document,
        drafts: { ...document.drafts, [activeSectionId]: joinHtml(document.drafts[activeSectionId], combinedPayloadHtml(payload)) },
      }),
      focusId: activeSectionId,
    }
  }

  const imported = (payload.sections.length ? payload.sections : [{ title: '导入内容', level: 1, html: payload.html }])
    .filter((section) => !isTocHeading(section.title) && (section.title || draftHasContent(section.html)))
  if (!imported.length) return { document, focusId: activeSectionId }

  if (mode === 'replace') {
    const outline = imported.map((section, index) => ({
      id: String(index + 1),
      number: section.number || '',
      title: section.title,
      level: section.level,
      source: payload.sourceName,
    }))
    const drafts = Object.fromEntries(outline.map((section, index) => [section.id, imported[index]?.html ?? '']))
    return { document: refreshDocumentToc({ ...document, outline, drafts }), focusId: outline[0]?.id ?? activeSectionId }
  }

  const outline = [...document.outline]
  const drafts = { ...document.drafts }
  const activeIndex = Math.max(0, outline.findIndex((section) => section.id === activeSectionId))
  const active = outline[activeIndex]
  const canReuseActive = active && !draftHasContent(drafts[active.id])
  let insertAt = canReuseActive ? activeIndex : activeIndex + 1
  let focusId = active?.id ?? activeSectionId

  const importedIds = new Set<string>()
  imported.forEach((section, index) => {
    if (index === 0 && canReuseActive && active) {
      outline[activeIndex] = { ...active, title: section.title, number: section.number || active.number, level: section.level, source: payload.sourceName }
      drafts[active.id] = section.html
      importedIds.add(active.id)
      focusId = active.id
      insertAt = activeIndex + 1
      return
    }
    const id = nextSectionId([...outline])
    outline.splice(insertAt, 0, { id, number: section.number || '', title: section.title, level: section.level, source: payload.sourceName })
    drafts[id] = section.html
    importedIds.add(id)
    if (index === 0) focusId = id
    insertAt += 1
  })

  const kept = outline.filter((section) => importedIds.has(section.id) || draftHasContent(drafts[section.id]))
  const nextOutline = kept.length ? kept : outline
  const nextDrafts = Object.fromEntries(Object.entries(drafts).filter(([id]) => nextOutline.some((section) => section.id === id)))

  return {
    document: refreshDocumentToc({ ...document, outline: renumberOutline(nextOutline), drafts: nextDrafts }),
    focusId: nextOutline.some((section) => section.id === focusId) ? focusId : nextOutline[0]?.id ?? activeSectionId,
  }
}

export function draftToPlainParagraphs(value?: string) {
  const html = draftToHtml(value)
  if (!html) return []
  const document = new DOMParser().parseFromString(html, 'text/html')
  const blocks: string[] = []

  const visit = (element: Element) => {
    if (element.tagName === 'TABLE') {
      const text = tableToPlainText(element)
      if (text) blocks.push(text)
      return
    }
    if (['P', 'LI', 'H1', 'H2', 'H3', 'H4', 'BLOCKQUOTE'].includes(element.tagName)) {
      const text = cleanText(element.textContent ?? '')
      if (text) blocks.push(text)
      return
    }
    Array.from(element.children).forEach(visit)
  }

  visit(document.body)
  if (!blocks.length) {
    const fallback = cleanText(document.body.textContent ?? '')
    return fallback ? [fallback] : []
  }
  return blocks
}

function chunkHtmlByBlocks(section: WordSection): WordSection[] {
  const document = new DOMParser().parseFromString(sanitizeWordHtml(section.html) || `<p></p>`, 'text/html')
  const chunks: WordSection[] = []
  let buffer = ''
  let chars = 0
  let part = 1
  const flush = () => {
    if (!buffer.trim()) return
    chunks.push({
      title: part === 1 ? section.title : `${section.title}（${part}）`,
      level: Math.min(3, part === 1 ? section.level : section.level + 1),
      html: buffer,
    })
    buffer = ''
    chars = 0
    part += 1
  }
  Array.from(document.body.children).forEach((element) => {
    const piece = element.outerHTML
    const size = estimateTextLength(piece)
    if (buffer && chars + size > MAX_SECTION_CHARS) flush()
    buffer += piece
    chars += size
  })
  flush()
  return chunks.length ? chunks : [section]
}

function headingLevelOf(element: Element, text: string) {
  const match = /^H([1-4])$/.exec(element.tagName)
  if (match) return Number(match[1])
  if ((element.tagName === 'P' || element.tagName === 'DIV') && text.length <= 80 && headingPattern.test(text)) {
    return inferHeadingLevel(text)
  }
  return 0
}

export function isTocHeading(title: string) {
  return /^(?:目\s*录|文档目录|tableofcontents|contents)$/i.test(title.replace(/[\s　]/g, ''))
}

export function headingParts(text: string) {
  const trimmed = text.trim()
  const match = headingPattern.exec(trimmed)
  if (!match) return { number: '', title: trimmed || '未命名章节', level: 1 }
  return {
    number: match[0].replace(/[、.．\s]+$/g, '').trim(),
    title: trimmed.slice(match[0].length).trim() || trimmed,
    level: inferHeadingLevel(trimmed),
  }
}

function inferHeadingLevel(text: string) {
  const numeric = /^(\d+(?:\.\d+)*)/.exec(text)?.[1]
  if (numeric) return Math.min(3, numeric.split('.').length)
  if (/^第.+章/.test(text) || /^[一二三四五六七八九十]+、/.test(text)) return 1
  if (/^第.+节/.test(text) || /^[（(][一二三四五六七八九十0-9]+[）)]/.test(text)) return 2
  return 1
}

function serializeAllowed(root: Element) {
  const pieces: string[] = []
  Array.from(root.childNodes).forEach((node) => {
    pieces.push(serializeNode(node))
  })
  return pieces.join('').trim()
}

function serializeNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return escapeHtml(node.textContent ?? '')
  if (!(node instanceof Element)) return ''
  const tag = node.tagName
  if (tag === 'BR') return '<br>'
  if (!allowedTags.has(tag)) {
    return Array.from(node.childNodes).map(serializeNode).join('')
  }
  if (tag === 'SPAN' || tag === 'DIV') {
    return Array.from(node.childNodes).map(serializeNode).join('')
  }
  const mapped = tag === 'B' ? 'STRONG' : tag === 'I' ? 'EM' : tag
  const attrs = serializeAttrs(node, mapped)
  const inner = Array.from(node.childNodes).map(serializeNode).join('')
  if (mapped === 'IMG') {
    const src = node.getAttribute('src') ?? ''
    if (!isSafeImageSrc(src)) return ''
    return `<img${attrs} loading="lazy">`
  }
  if (mapped === 'A') {
    const href = node.getAttribute('href') ?? ''
    if (!/^https?:|^mailto:/i.test(href)) return inner
  }
  return `<${mapped.toLowerCase()}${attrs}>${inner}</${mapped.toLowerCase()}>`
}

function serializeAttrs(element: Element, tag: string) {
  const allowed = allowedAttrs[tag]
  if (!allowed) return ''
  return Array.from(element.attributes).reduce((attrs, attribute) => {
    if (!allowed.has(attribute.name.toLowerCase())) return attrs
    if (tag === 'IMG' && attribute.name === 'src' && !isSafeImageSrc(attribute.value)) return attrs
    if (tag === 'A' && attribute.name === 'href' && !/^https?:|^mailto:/i.test(attribute.value)) return attrs
    return `${attrs} ${attribute.name}="${escapeHtml(attribute.value)}"`
  }, '')
}

function unwrapWordSpans(root: Element) {
  Array.from(root.querySelectorAll('span')).forEach((span) => {
    const parent = span.parentNode
    if (!parent) return
    while (span.firstChild) parent.insertBefore(span.firstChild, span)
    parent.removeChild(span)
  })
}

function convertListParagraphs(root: Element) {
  const paragraphs = Array.from(root.querySelectorAll('p'))
  paragraphs.forEach((paragraph) => {
    const className = paragraph.getAttribute('class') ?? ''
    const style = paragraph.getAttribute('style') ?? ''
    if (!/MsoListParagraph|mso-list/i.test(`${className} ${style}`)) return
    const listItem = root.ownerDocument.createElement('li')
    listItem.innerHTML = paragraph.innerHTML.replace(/^<!--[\s\S]*?-->/, '').replace(/^[\s\u00a0·•○●\-–—]+/, '')
    const list = root.ownerDocument.createElement(/mso-level-number|lfo/i.test(style) ? 'ol' : 'ul')
    list.appendChild(listItem)
    paragraph.replaceWith(list)
  })
}

function tableToPlainText(table: Element) {
  return Array.from(table.querySelectorAll('tr')).map((row) => (
    Array.from(row.querySelectorAll('th,td')).map((cell) => cleanText(cell.textContent ?? '')).filter(Boolean).join(' / ')
  )).filter(Boolean).join('\n')
}

function isSafeImageSrc(src: string) {
  return /^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(src)
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function cleanText(value: string) {
  return value.replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
}
