import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { LegacyFact, ReferenceAnalysis, ReferenceContentCandidate, ReferenceOutlineItem } from './types'

type SourceBlock = {
  title: string
  level: number
  source: string
  text: string
  type: string
}

type PdfLine = {
  text: string
  size: number
  page: number
}

const headingPattern = /^(?:第[一二三四五六七八九十百零〇0-9]+[章节篇部分]|[一二三四五六七八九十]+[、.．]|\d+(?:\.\d+){0,4}[、.．\s]|[（(][一二三四五六七八九十0-9]+[）)])\s*/

export async function analyzeReferenceBid(file: File): Promise<ReferenceAnalysis> {
  const extension = file.name.split('.').pop()?.toLowerCase()
  if (extension === 'docx') return analyzeDocx(file)
  if (extension === 'pdf') return analyzePdf(file)
  if (extension === 'doc') throw new Error('旧版 DOC 暂不能在浏览器中直接解析，请先用 Word/WPS 另存为 DOCX 或 PDF。')
  throw new Error('参考标书需要是 DOCX 或 PDF 文件。')
}

async function analyzeDocx(file: File): Promise<ReferenceAnalysis> {
  const mammoth = await import('mammoth')
  const result = await mammoth.convertToHtml(
    { arrayBuffer: await file.arrayBuffer() },
    {
      styleMap: [
        "p[style-name='标题 1'] => h1:fresh",
        "p[style-name='标题 2'] => h2:fresh",
        "p[style-name='标题 3'] => h3:fresh",
        "p[style-name='Heading 1'] => h1:fresh",
        "p[style-name='Heading 2'] => h2:fresh",
        "p[style-name='Heading 3'] => h3:fresh",
      ],
    },
  )

  const document = new DOMParser().parseFromString(result.value, 'text/html')
  const elements = Array.from(document.body.children)
  const blocks: SourceBlock[] = []
  let current: SourceBlock | null = null
  let paragraphIndex = 0
  let tableCount = 0

  for (const element of elements) {
    const text = cleanText(element.textContent ?? '')
    if (!text) continue
    if (element.tagName === 'TABLE') tableCount += 1
    if (element.tagName === 'P' || /^H[1-6]$/.test(element.tagName)) paragraphIndex += 1

    const explicitLevel = /^H([1-6])$/.exec(element.tagName)?.[1]
    const inferredHeading = element.tagName === 'P' && isHeadingText(text)
    if (explicitLevel || inferredHeading) {
      if (current) blocks.push(current)
      current = {
        title: stripHeadingNumber(text),
        level: explicitLevel ? Number(explicitLevel) : inferHeadingLevel(text),
        source: `第 ${paragraphIndex} 段`,
        text: '',
        type: element.tagName === 'TABLE' ? '表格' : '方案段落',
      }
    } else if (current) {
      current.text = `${current.text}\n${text}`.trim()
      if (element.tagName === 'TABLE') current.type = '表格 + 段落'
    } else {
      current = { title: '文档开头内容', level: 1, source: `第 ${paragraphIndex || 1} 段`, text, type: '方案段落' }
    }
  }
  if (current) blocks.push(current)

  const fullText = cleanText(document.body.textContent ?? '')
  const legacyFacts = detectLegacyFacts(fullText, 'DOCX 段落')
  const warnings = result.messages
    .map((message) => message.message)
    .filter((message) => !/^Unrecognised paragraph style:/i.test(message))
  if (blocks.length <= 1) warnings.push('未识别到可靠的 Word 标题样式，当前结构主要根据标题编号推断，请人工复核。')

  return buildAnalysis({
    file,
    fileType: 'DOCX',
    paragraphCount: Math.max(paragraphIndex, elements.length),
    tableCount,
    blocks,
    legacyFacts,
    warnings,
  })
}

async function analyzePdf(file: File): Promise<ReferenceAnalysis> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
  const pdf = await loadingTask.promise
  const lines: PdfLine[] = []

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber)
    const content = await page.getTextContent()
    const items = content.items
      .filter((item): item is typeof item & { str: string; transform: number[]; width: number } => 'str' in item && Boolean(item.str.trim()))
      .map((item) => ({ text: cleanText(item.str), x: item.transform[4], y: item.transform[5], size: Math.abs(item.transform[0]) || 10 }))
      .sort((a, b) => Math.abs(b.y - a.y) > 2 ? b.y - a.y : a.x - b.x)

    const grouped: { y: number; text: string; size: number }[] = []
    for (const item of items) {
      const current = grouped[grouped.length - 1]
      if (current && Math.abs(current.y - item.y) <= 2) {
        current.text = `${current.text} ${item.text}`.trim()
        current.size = Math.max(current.size, item.size)
      } else {
        grouped.push({ y: item.y, text: item.text, size: item.size })
      }
    }
    grouped.forEach((line) => lines.push({ text: line.text, size: line.size, page: pageNumber }))
  }

  const sizes = lines.map((line) => line.size).sort((a, b) => a - b)
  const medianSize = sizes[Math.floor(sizes.length / 2)] || 10
  const blocks: SourceBlock[] = []
  let current: SourceBlock | null = null

  for (const line of lines) {
    const looksLikeHeading = isHeadingText(line.text) || (line.size >= medianSize * 1.22 && line.text.length <= 42)
    if (looksLikeHeading) {
      if (current) blocks.push(current)
      current = {
        title: stripHeadingNumber(line.text),
        level: inferHeadingLevel(line.text),
        source: `第 ${line.page} 页`,
        text: '',
        type: '方案段落',
      }
    } else if (current) {
      current.text = `${current.text}\n${line.text}`.trim()
    } else if (line.text.length > 8) {
      current = { title: '文档开头内容', level: 1, source: `第 ${line.page} 页`, text: line.text, type: '方案段落' }
    }
  }
  if (current) blocks.push(current)

  const fullText = lines.map((line) => line.text).join('\n')
  const legacyFacts = detectLegacyFacts(fullText, 'PDF 页面')
  const warnings: string[] = []
  if (lines.length < pdf.numPages * 3) warnings.push('该 PDF 可提取文字较少，可能是扫描件；需要 OCR 后才能可靠识别完整结构。')
  if (blocks.length <= 1) warnings.push('未识别到可靠标题层级，建议检查 PDF 是否包含目录或清晰标题。')

  return buildAnalysis({
    file,
    fileType: 'PDF',
    pageCount: pdf.numPages,
    paragraphCount: lines.length,
    tableCount: 0,
    blocks,
    legacyFacts,
    warnings,
  })
}

function buildAnalysis(input: {
  file: File
  fileType: 'DOCX' | 'PDF'
  pageCount?: number
  paragraphCount: number
  tableCount: number
  blocks: SourceBlock[]
  legacyFacts: LegacyFact[]
  warnings: string[]
}): ReferenceAnalysis {
  const usableBlocks = input.blocks.filter((block) => block.title.length >= 2 && block.title.length <= 80)
  const outline: ReferenceOutlineItem[] = usableBlocks.slice(0, 60).map((block, index, all) => ({
    id: index + 1,
    number: String(index + 1).padStart(2, '0'),
    title: block.title,
    source: block.source,
    level: block.level,
    children: all.slice(index + 1).findIndex((candidate) => candidate.level <= block.level) === -1
      ? all.slice(index + 1).filter((candidate) => candidate.level > block.level).length
      : all.slice(index + 1, index + 1 + all.slice(index + 1).findIndex((candidate) => candidate.level <= block.level)).filter((candidate) => candidate.level > block.level).length,
  }))

  const candidates = buildCandidates(usableBlocks, input.legacyFacts)
  const warnings = [...input.warnings]
  if (outline.length > 50) warnings.push('识别出的标题较多，可能包含正文编号；建议仅选择需要的一级、二级章节。')
  if (!candidates.length) warnings.push('没有找到足够长的可复用内容块，可只采用目录结构。')

  return {
    fileName: input.file.name,
    fileType: input.fileType,
    pageCount: input.pageCount,
    paragraphCount: input.paragraphCount,
    tableCount: input.tableCount,
    outline,
    candidates,
    legacyFacts: input.legacyFacts,
    warnings,
  }
}

function buildCandidates(blocks: SourceBlock[], legacyFacts: LegacyFact[]): ReferenceContentCandidate[] {
  return blocks
    .filter((block) => block.text.length >= 80)
    .sort((a, b) => b.text.length - a.text.length)
    .slice(0, 12)
    .map((block, index) => {
      const riskyTitle = /人员|业绩|报价|投标函|授权|承诺|资格|证书/.test(block.title)
      const localLegacyCount = legacyFacts.filter((fact) => block.text.includes(fact.value)).length
      const risk = riskyTitle || localLegacyCount > 0 ? '高' : '低'
      return {
        id: index + 1,
        title: block.title,
        source: block.source,
        type: block.type,
        risk,
        note: risk === '高' ? '包含旧项目事实或承诺，默认不采用；采用前必须替换并重新匹配证据' : '未发现明确旧项目事实，仍需按本次评分要求复核',
        preview: block.text.slice(0, 180),
      }
    })
}

function detectLegacyFacts(text: string, source: string): LegacyFact[] {
  const patterns: { type: LegacyFact['type']; regex: RegExp }[] = [
    { type: '项目名称', regex: /(?:项目名称|项目名|标段名称)\s*[：:]\s*([^\n，。；]{4,80})/g },
    { type: '采购人', regex: /(?:采购人|招标人|建设单位)\s*[：:]\s*([^\n，。；]{2,60})/g },
    { type: '金额', regex: /(?:人民币\s*)?[¥￥]?\s*\d[\d,]*(?:\.\d+)?\s*(?:万元|元)/g },
    { type: '日期', regex: /(?:20\d{2}|19\d{2})[年./-]\s*\d{1,2}[月./-]\s*\d{1,2}日?/g },
    { type: '人员', regex: /(?:项目经理|项目负责人|技术负责人|联系人)\s*[：:]\s*([\u4e00-\u9fa5·]{2,8})/g },
    { type: '承诺', regex: /(?:我方|本公司|投标人)?(?:承诺|保证)[：:]?[^。；\n]{6,100}/g },
  ]

  const facts: LegacyFact[] = []
  const seen = new Set<string>()
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern.regex)) {
      const value = cleanText(match[1] || match[0])
      const key = `${pattern.type}:${value}`
      if (!value || seen.has(key)) continue
      seen.add(key)
      facts.push({ id: facts.length + 1, type: pattern.type, value, source })
      if (facts.length >= 200) return facts
    }
  }
  return facts
}

function isHeadingText(text: string) {
  return text.length <= 80 && headingPattern.test(text)
}

function stripHeadingNumber(text: string) {
  return text.replace(headingPattern, '').trim() || text.trim()
}

function inferHeadingLevel(text: string) {
  const numeric = /^(\d+(?:\.\d+)*)/.exec(text)?.[1]
  if (numeric) return Math.min(6, numeric.split('.').length)
  if (/^第.+章/.test(text) || /^[一二三四五六七八九十]+、/.test(text)) return 1
  if (/^第.+节/.test(text) || /^[（(][一二三四五六七八九十0-9]+[）)]/.test(text)) return 2
  return 1
}

function cleanText(text: string) {
  return text.replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
}
