import JSZip, { type JSZipObject } from 'jszip'
import { recognizeImage } from './ocrEngine'

export type OfdExtractionResult = {
  text: string
  pageTexts: string[]
  sourceLabels: string[]
  pageCount: number
  usedOcr: boolean
  warnings: string[]
  signatureCount: number
}

type ProgressCallback = (progress: number, detail: string) => void

const MAX_OFD_SIZE = 300 * 1024 * 1024
const MAX_XML_SIZE = 18 * 1024 * 1024
const excludedAttribute = /^(?:id|guid|xh|type|displaytype|filelx|filecatalog|sortno|version|code|packageguid|projectguid|fileguid|platformcode)$/i
const excludedValueAttribute = /(?:base64|hash|digest|signedvalue|password|secret|token|url)$/i

function normalizePath(path: string) {
  const parts: string[] = []
  path.replace(/\\/g, '/').replace(/^\/+/, '').split('/').forEach((part) => {
    if (!part || part === '.') return
    if (part === '..') parts.pop()
    else parts.push(part)
  })
  return parts.join('/')
}

function resolvePath(baseFile: string, target: string) {
  if (target.startsWith('/')) return normalizePath(target)
  const baseParts = normalizePath(baseFile).split('/')
  baseParts.pop()
  return normalizePath([...baseParts, target].join('/'))
}

function findEntry(zip: JSZip, path: string): JSZipObject | null {
  const normalized = normalizePath(path).toLowerCase()
  return Object.values(zip.files).find((entry) => !entry.dir && normalizePath(entry.name).toLowerCase() === normalized) ?? null
}

async function readXmlEntry(entry: JSZipObject, label: string) {
  const text = await entry.async('string')
  if (text.length > MAX_XML_SIZE) throw new Error(`${label} 超过浏览器安全解析上限，请先转换为 PDF。`)
  return text
}

function parseXml(xml: string, label: string) {
  const document = new DOMParser().parseFromString(xml, 'application/xml')
  const error = document.querySelector('parsererror')
  if (error) throw new Error(`${label} XML 结构损坏，无法继续解析。`)
  return document
}

function elementsByLocalName(root: Document | Element, localName: string) {
  return Array.from(root.getElementsByTagName('*')).filter((element) => element.localName.toLowerCase() === localName.toLowerCase())
}

function firstText(root: Document | Element, localName: string) {
  return elementsByLocalName(root, localName)[0]?.textContent?.trim() ?? ''
}

function attribute(element: Element, name: string) {
  return Array.from(element.attributes).find((item) => item.localName.toLowerCase() === name.toLowerCase())?.value ?? ''
}

function splitMeaningfulValue(value: string) {
  const normalized = value
    .replace(/\r/g, '')
    .replace(/&#10;|&#xA;/gi, '\n')
    .replace(/[ \t]+/g, ' ')
    .trim()
  if (!normalized || normalized.length > 6000 || /^[A-Za-z0-9+/=\s]{160,}$/.test(normalized)) return []
  return normalized
    .split(/\n+|(?<=[。；！？])\s*/)
    .flatMap((line) => line.length <= 190 ? [line] : line.split(/(?<=[，、：:])\s*/))
    .map((line) => line.trim())
    .filter((line) => line.length >= 4 && line.length <= 220 && /[\u3400-\u9fff]/.test(line))
}

function extractStructuredXmlLines(xml: string) {
  const document = parseXml(xml, 'OFD 结构化附件')
  const lines: string[] = []
  const seen = new Set<string>()
  const append = (value: string) => {
    splitMeaningfulValue(value).forEach((line) => {
      const normalized = line.replace(/\s+/g, ' ').trim()
      if (!seen.has(normalized)) {
        seen.add(normalized)
        lines.push(normalized)
      }
    })
  }

  Array.from(document.getElementsByTagName('*')).forEach((element) => {
    Array.from(element.attributes).forEach((item) => {
      if (excludedAttribute.test(item.localName) || excludedValueAttribute.test(item.localName)) return
      append(item.value)
    })
    Array.from(element.childNodes)
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .forEach((node) => append(node.textContent ?? ''))
  })
  return lines
}

function extractPageText(xml: string) {
  const document = parseXml(xml, 'OFD 页面')
  const textCodes = elementsByLocalName(document, 'TextCode')
  const lines = textCodes
    .map((element) => element.textContent?.replace(/\s+/g, ' ').trim() ?? '')
    .filter(Boolean)
  return {
    text: lines.join('\n'),
    imageResourceIds: elementsByLocalName(document, 'ImageObject').map((element) => attribute(element, 'ResourceID')).filter(Boolean),
    hasPathText: elementsByLocalName(document, 'PathObject').length > 20 && !lines.length,
  }
}

async function buildImageResourceMap(zip: JSZip, documentPath: string, documentXml: Document) {
  const resourcePaths = ['DocumentRes', 'PublicRes']
    .flatMap((name) => elementsByLocalName(documentXml, name))
    .map((element) => element.textContent?.trim() ?? '')
    .filter(Boolean)
  const resources = new Map<string, string>()
  for (const resourcePath of resourcePaths) {
    const resolvedResourcePath = resolvePath(documentPath, resourcePath)
    const entry = findEntry(zip, resolvedResourcePath)
    if (!entry) continue
    const resourceXml = parseXml(await readXmlEntry(entry, 'OFD 资源表'), 'OFD 资源表')
    elementsByLocalName(resourceXml, 'MultiMedia').forEach((element) => {
      const id = attribute(element, 'ID')
      const mediaFile = firstText(element, 'MediaFile')
      if (id && mediaFile) resources.set(id, resolvePath(resolvedResourcePath, mediaFile))
    })
  }
  return resources
}

function imageMimeType(path: string) {
  if (/\.png$/i.test(path)) return 'image/png'
  if (/\.webp$/i.test(path)) return 'image/webp'
  if (/\.bmp$/i.test(path)) return 'image/bmp'
  return 'image/jpeg'
}

async function ocrPageImages(zip: JSZip, resourceIds: string[], resources: Map<string, string>, onProgress?: ProgressCallback) {
  const texts: string[] = []
  for (const [index, resourceId] of Array.from(new Set(resourceIds)).slice(0, 4).entries()) {
    const path = resources.get(resourceId)
    const entry = path ? findEntry(zip, path) : null
    if (!path || !entry || !/\.(?:png|jpe?g|webp|bmp)$/i.test(path)) continue
    const bytes = await entry.async('uint8array')
    const result = await recognizeImage(new Blob([bytes as BlobPart], { type: imageMimeType(path) }), (progress) => {
      onProgress?.(progress.progress, `正在 OCR 页面图片 ${index + 1}`)
    })
    if (result.text) texts.push(result.text)
  }
  return texts.join('\n')
}

export async function extractOfd(file: File, onProgress?: ProgressCallback, signal?: AbortSignal): Promise<OfdExtractionResult> {
  const assertActive = () => {
    if (signal?.aborted) throw new DOMException('任务已取消', 'AbortError')
  }
  assertActive()
  if (file.size > MAX_OFD_SIZE) throw new Error('OFD 文件超过 300 MB，请先转换为 PDF 或拆分后解析。')
  onProgress?.(0.02, `正在解包 ${file.name}`)
  let zip: JSZip
  try {
    zip = await JSZip.loadAsync(await file.arrayBuffer())
  } catch {
    throw new Error('OFD 文件无法解包，可能已损坏、加密或不是有效的 OFD。')
  }

  const ofdEntry = findEntry(zip, 'OFD.xml')
  if (!ofdEntry) throw new Error('文件中缺少 OFD.xml，不是有效的 OFD 文档。')
  const ofdXml = parseXml(await readXmlEntry(ofdEntry, 'OFD.xml'), 'OFD.xml')
  const documentRoot = firstText(ofdXml, 'DocRoot')
  const documentEntry = findEntry(zip, documentRoot || 'Doc_0/Document.xml')
  if (!documentEntry) throw new Error('OFD 文档入口不存在，文件结构不完整。')

  const documentPath = normalizePath(documentEntry.name)
  const documentXml = parseXml(await readXmlEntry(documentEntry, 'Document.xml'), 'Document.xml')
  const pages = elementsByLocalName(documentXml, 'Page').map((element, index) => ({
    id: attribute(element, 'ID'),
    path: resolvePath(documentPath, attribute(element, 'BaseLoc')),
    index,
  })).filter((page) => page.path)
  const fallbackPageEntries = Object.values(zip.files)
    .filter((entry) => !entry.dir && /\/Pages\/Page_[^/]+\/Content\.xml$/i.test(entry.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
  const pageCount = pages.length || fallbackPageEntries.length
  const signatureXmlEntries = Object.values(zip.files).filter((entry) => !entry.dir && /\/Signs\/Signatures\.xml$/i.test(entry.name))
  let signatureCount = 0
  for (const entry of signatureXmlEntries) {
    assertActive()
    const signatureXml = parseXml(await readXmlEntry(entry, 'OFD 签名清单'), 'OFD 签名清单')
    signatureCount += elementsByLocalName(signatureXml, 'Signature').length
  }

  onProgress?.(0.12, `已识别 ${pageCount || '未知'} 页，正在读取结构化数据`)
  const structuredEntries = Object.values(zip.files)
    .filter((entry) => !entry.dir && /\/(?:Attachs?|Attachments?)\/.*\.xml$/i.test(entry.name) && !/Attachments\.xml$/i.test(entry.name))
    .slice(0, 20)
  const pageTexts: string[] = []
  const sourceLabels: string[] = []
  for (const [index, entry] of structuredEntries.entries()) {
    assertActive()
    const xml = await readXmlEntry(entry, `OFD 结构化附件 ${entry.name.split('/').pop()}`)
    const lines = extractStructuredXmlLines(xml)
    if (lines.length >= 3) {
      pageTexts.push(lines.join('\n'))
      sourceLabels.push(`结构化附件 ${entry.name.split('/').pop()}`)
    }
    onProgress?.(0.12 + ((index + 1) / Math.max(1, structuredEntries.length)) * 0.2, `正在读取结构化附件 ${index + 1}/${structuredEntries.length}`)
  }

  const structuredCharacterCount = pageTexts.join('').length
  const structuredRequirementCount = pageTexts
    .flatMap((text) => text.split('\n'))
    .filter((line) => /须|应当|应|不得|不少于|不超过|得\s*\d+(?:\.\d+)?\s*分|资格|评分|评审|上传|签字|盖章/.test(line))
    .length
  const hasUsefulStructuredData = structuredCharacterCount >= 1000 && structuredRequirementCount >= 10
  let usedOcr = false
  let outlineOnlyPageCount = 0
  if (!hasUsefulStructuredData) {
    const resources = await buildImageResourceMap(zip, documentPath, documentXml)
    const pageSources = pages.length ? pages : fallbackPageEntries.map((entry, index) => ({ id: '', path: entry.name, index }))
    for (const page of pageSources) {
      assertActive()
      const entry = findEntry(zip, page.path)
      if (!entry) continue
      const extracted = extractPageText(await readXmlEntry(entry, `OFD 第 ${page.index + 1} 页`))
      let text = extracted.text
      if (text.replace(/\s/g, '').length < 20 && extracted.imageResourceIds.length) {
        text = await ocrPageImages(zip, extracted.imageResourceIds, resources, (progress, detail) => {
          onProgress?.(0.35 + ((page.index + progress) / Math.max(1, pageSources.length)) * 0.58, `${detail} · 第 ${page.index + 1}/${pageSources.length} 页`)
        })
        usedOcr ||= Boolean(text)
      }
      if (extracted.hasPathText && !text) outlineOnlyPageCount += 1
      if (text) {
        pageTexts.push(text)
        sourceLabels.push(`第 ${page.index + 1} 页`)
      }
      onProgress?.(0.35 + ((page.index + 1) / Math.max(1, pageSources.length)) * 0.58, `正在解析第 ${page.index + 1}/${pageSources.length} 页`)
      assertActive()
    }
  }

  const bookmarkNames = elementsByLocalName(documentXml, 'Bookmark')
    .map((element) => attribute(element, 'Name'))
    .filter(Boolean)
  if (bookmarkNames.length && !pageTexts.length) {
    pageTexts.push(bookmarkNames.join('\n'))
    sourceLabels.push('OFD 书签目录')
  }
  if (!pageTexts.some((text) => text.replace(/\s/g, '').length >= 20)) {
    throw new Error('这份 OFD 的正文以不可提取的矢量字形保存，且没有可读取的结构化数据或页面图片；请先用原制作工具转为 PDF 后再导入。')
  }

  const warnings: string[] = []
  if (hasUsefulStructuredData) warnings.push('已优先读取 OFD 内的结构化采购数据；要求来源标记为结构化附件，页码需人工核对。')
  if (usedOcr) warnings.push('部分 OFD 页面使用图片保存，已执行本地 OCR；低清页面需要人工复核。')
  if (outlineOnlyPageCount) warnings.push(`${outlineOnlyPageCount} 页文字以矢量轮廓保存且无法直接提取，请对照原 OFD 或转换后的 PDF 复核。`)
  if (signatureCount) warnings.push(`检测到 ${signatureCount} 个电子签章/数字签名，仅标记存在，未验证证书链和签名有效性。`)
  onProgress?.(1, `${file.name} OFD 解析完成`)
  return {
    text: pageTexts.join('\n'),
    pageTexts,
    sourceLabels,
    pageCount,
    usedOcr,
    warnings,
    signatureCount,
  }
}
